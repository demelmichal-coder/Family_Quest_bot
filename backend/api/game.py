# game.py - Herni logika: reset, schvalovani, odmeny, nakupy a progres

import asyncio
import os
import random
import unicodedata
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from api import get_current_user, require_role
from constants import ROLE_CHILD, ROLE_PARENT
from database import SessionLocal
from media_store import ProofMediaError, store_proof_media
from models import ChallengeProgress, Family, FamilyChallenge, Reward, RewardPurchase, Task, User
from notify import send_telegram_message
from push_notify import send_push_to_user_by_id
from schemas import (
    AchievementRead,
    BuyRewardResponse,
    ChestStatusRead,
    OpenChestResponse,
    ChildDailyActivity,
    ChildWeeklyStats,
    EngagementChildRead,
    EngagementSummaryRead,
    CompleteTaskResponse,
    FamilyDailyActivityRead,
    FamilyStatsRead,
    FamilyWeeklyStatsRead,
    LeaderboardEntry,
    MessageResponse,
    RewardPurchaseRead,
    SeasonProgressRead,
    TaskProofReview,
    TaskProofSubmit,
    ParentNoteCreate,
    ParentNoteRead,
    ParentNoteResponse,
    TaskReturn,
    TaskRead,
)

def _strip_html(text: str) -> str:
    return text.replace("<b>", "").replace("</b>", "")


router = APIRouter(prefix="/game", tags=["game"])
APP_TIMEZONE = ZoneInfo("Europe/Prague")

# Denni truhla: znacka v RewardPurchase (cost 0) hlida, ze se otevre jen jednou za den.
CHEST_MARKER = "__denni_truhla__"
# Vsechny interni znacky v RewardPurchase zacinaji timto prefixem a nejsou nakupem.
INTERNAL_PREFIX = "__"
NOTE_PREFIX = "__poznamka__"
CHEST_MIN_GOLD = 5
CHEST_MAX_GOLD = 20
CHEST_BONUS_XP = 10

STREAK_BONUSES = {3: 10, 7: 25, 14: 50, 30: 100}
PARENT_CHAT_ID = os.getenv("PARENT_CHAT_ID", "").strip()


def _notify_family_parents(
    db: Session,
    family_id: int | None,
    message: str,
    background_tasks: BackgroundTasks,
    push_title: str = "Čeká na schválení",
) -> None:
    if family_id:
        parents = (
            db.query(User.id, User.telegram_id)
            .filter(User.family_id == family_id, User.role == ROLE_PARENT)
            .all()
        )
        for parent_id, telegram_id in parents:
            if telegram_id:
                background_tasks.add_task(asyncio.run, send_telegram_message(telegram_id, message))
            background_tasks.add_task(send_push_to_user_by_id, parent_id, push_title, _strip_html(message), "/")
        return
    if PARENT_CHAT_ID:
        background_tasks.add_task(asyncio.run, send_telegram_message(PARENT_CHAT_ID, message))


def _grant_task_rewards(db: Session, user: User, task: Task) -> tuple[int, int, list[str]]:
    user.xp += task.xp
    user.gold += task.gold

    streak, bonus_xp = _update_streak(user)

    challenge_completed_titles: list[str] = []
    if user.family_id:
        now = datetime.now(timezone.utc)
        active_challenges = (
            db.query(FamilyChallenge)
            .filter(
                FamilyChallenge.family_id == user.family_id,
                FamilyChallenge.ends_at > now,
                FamilyChallenge.completed.is_(False),
            )
            .all()
        )
        for challenge in active_challenges:
            progress = (
                db.query(ChallengeProgress)
                .filter(
                    ChallengeProgress.challenge_id == challenge.id,
                    ChallengeProgress.user_id == user.id,
                )
                .first()
            )
            if progress is None:
                progress = ChallengeProgress(challenge_id=challenge.id, user_id=user.id, contribution=0)
                db.add(progress)
            progress.contribution += 1

            total = sum(
                (p.contribution + (1 if p.user_id == user.id else 0))
                for p in challenge.progress_entries
                if p != progress
            ) + progress.contribution
            if total >= challenge.target:
                challenge.completed = True
                family_members = db.query(User).filter(User.family_id == user.family_id).all()
                for member in family_members:
                    member.xp += challenge.bonus_xp
                    member.gold += challenge.bonus_gold
                challenge_completed_titles.append(challenge.title)

    return streak, bonus_xp, challenge_completed_titles


def _approval_detail(task: Task) -> str:
    time_suffix = f" do {task.due_time}" if task.due_time else ""
    return f"Úkol byl odeslán rodiči ke schválení{time_suffix}."


def _update_streak(user: User) -> tuple[int, int]:
    """Aktualizuje streak uzivatele. Vraci (nove_streak, bonus_xp)."""
    today = date.today()
    bonus_xp = 0

    if user.last_active_date is None or user.last_active_date < today - timedelta(days=1):
        user.current_streak = 1
    elif user.last_active_date == today - timedelta(days=1):
        user.current_streak = (user.current_streak or 0) + 1
    # elif last_active_date == today: streak se nemeni

    user.last_active_date = today
    bonus_xp = STREAK_BONUSES.get(user.current_streak, 0)
    if bonus_xp:
        user.xp += bonus_xp

    return user.current_streak, bonus_xp


SEASON_LENGTH_DAYS = 30
PASS_LEVEL_XP = 100
PASS_MAX_LEVEL = 10

SEASON_START = datetime(2026, 4, 1, tzinfo=timezone.utc)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _fold(value: str) -> str:
    """Malá písmena bez diakritiky, aby 'splněno' a 'splneno' byly při porovnání stejné."""
    decomposed = unicodedata.normalize("NFKD", value or "")
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).lower()


def _score_task_proof(task: Task, proof_text: str, proof_media_url: str | None) -> tuple[int, bool, str]:
    text = _fold((proof_text or "").strip())
    score = 0

    if len(text) >= 20:
        score += 35
    elif len(text) >= 10:
        score += 20

    keywords = [w for w in _fold(f"{task.title} {task.description or ''}").split() if len(w) >= 4]
    keyword_hits = sum(1 for kw in set(keywords[:10]) if kw in text)
    score += min(30, keyword_hits * 10)

    if proof_media_url:
        score += 20
    if any(marker in text for marker in ["hotovo", "splneno", "udelal", "dokoncil"]):
        score += 15

    flagged = score < 45
    note = (
        "AI: Důvod je dostatečný, může pokračovat."
        if not flagged
        else "AI: Důvod je slabý, vyžaduje kontrolu rodičem."
    )
    return score, flagged, note


@router.post("/reset-daily", summary="Reset dennich ukolu", response_model=MessageResponse)
def reset_daily(
    db: Session = Depends(get_db),
    current_user=Depends(require_role(ROLE_PARENT)),
):
    family_member_ids = [
        u.id for u in db.query(User.id).filter(User.family_id == current_user.family_id).all()
    ]
    updated = db.query(Task).filter(
        Task.is_daily.is_(True),
        Task.user_id.in_(family_member_ids),
    ).update(
        {
            Task.is_completed: False,
            Task.approved: False,
            Task.completed_at: None,
            Task.approval_requested_at: None,
            Task.approved_at: None,
            Task.proof_submitted_at: None,
            Task.proof_text: None,
            Task.proof_media_url: None,
            Task.ai_review_score: None,
            Task.ai_review_note: None,
            Task.ai_flagged: False,
            Task.last_reminded_at: None,
        }
    )
    db.commit()
    return {"detail": f"Resetováno {updated} denních úkolů."}


@router.post("/approve-task/{task_id}", summary="Schvalit mimoradny ukol", response_model=MessageResponse)
def approve_task(
    background_tasks: BackgroundTasks,
    task_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(ROLE_PARENT)),
):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Úkol nenalezen.")
    if task.recurrence and task.parent_task_id is None:
        raise HTTPException(status_code=400, detail="Šablonu opakujícího se úkolu nelze schválit.")
    if task.approved:
        raise HTTPException(status_code=400, detail="Úkol už je schválený.")
    if not task.is_completed:
        raise HTTPException(status_code=400, detail="Úkol ještě nebyl dítětem označen jako splněný.")

    user = db.query(User).filter(User.id == task.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Uživatel úkolu nenalezen.")
    if user.family_id != current_user.family_id:
        raise HTTPException(status_code=403, detail="Nelze schválit úkol mimo vlastní rodinu.")

    # Schválení rodičem zároveň potvrzuje důkaz, takže AI příznak spadne.
    task.ai_flagged = False
    task.approved = True
    task.approved_at = datetime.now(timezone.utc)
    streak, bonus_xp, challenge_completed_titles = _grant_task_rewards(db, user, task)
    db.commit()
    db.refresh(task)
    db.refresh(user)

    detail = f"Úkol schválen. {user.username or user.telegram_id} dostává +{task.xp} XP a +{task.gold} zlata."
    if bonus_xp:
        detail += f" Bonus za streak +{bonus_xp} XP."
    if challenge_completed_titles:
        detail += " " + " ".join(f"Rodinná výzva splněna: {title}." for title in challenge_completed_titles)

    child_message = (
        f"🎉 Rodič schválil úkol <b>{task.title}</b>. "
        f"Připsáno +{task.xp} XP a +{task.gold} zlata."
    )
    background_tasks.add_task(asyncio.run, send_telegram_message(user.telegram_id, child_message))
    background_tasks.add_task(
        send_push_to_user_by_id, user.id, "Úkol schválen!", _strip_html(child_message), "/"
    )
    return {"detail": detail}


@router.post("/return-task/{task_id}", summary="Vratit splneny ukol diteti k oprave", response_model=MessageResponse)
def return_task(
    background_tasks: BackgroundTasks,
    task_id: int,
    body: TaskReturn | None = None,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(ROLE_PARENT)),
):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Úkol nenalezen.")
    if task.recurrence and task.parent_task_id is None:
        raise HTTPException(status_code=400, detail="Šablonu opakujícího se úkolu nelze vrátit.")
    if task.approved:
        raise HTTPException(status_code=400, detail="Schválený úkol už nelze vrátit.")
    if not task.is_completed:
        raise HTTPException(status_code=400, detail="Úkol ještě nebyl dítětem označen jako splněný.")

    user = db.query(User).filter(User.id == task.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Uživatel úkolu nenalezen.")
    if user.family_id != current_user.family_id:
        raise HTTPException(status_code=403, detail="Nelze vrátit úkol mimo vlastní rodinu.")

    reason = ((body.reason if body else None) or "").strip()
    now = datetime.now(timezone.utc)
    task.is_completed = False
    task.completed_at = None
    task.approval_requested_at = None
    task.proof_submitted_at = None
    task.proof_text = None
    task.proof_media_url = None
    task.ai_review_score = None
    task.ai_review_note = None
    task.ai_flagged = False
    task.feedback = f"Vráceno: {reason}" if reason else "Vráceno k opravě."
    task.feedback_at = now
    db.commit()

    push_body = f"{task.title}: {reason}" if reason else f"{task.title} – oprav ho a splň znovu."
    child_message = f"↩️ Rodič vrátil úkol <b>{task.title}</b> k opravě." + (f" Důvod: {reason}" if reason else "")
    background_tasks.add_task(asyncio.run, send_telegram_message(user.telegram_id, child_message))
    background_tasks.add_task(send_push_to_user_by_id, user.id, "Úkol vrácen", push_body, "/")
    return {"detail": "Úkol vrácen dítěti k opravě."}


@router.post("/parent-note", summary="Pochvala nebo trest od rodice", response_model=ParentNoteResponse)
def give_parent_note(
    body: ParentNoteCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(ROLE_PARENT)),
):
    child = db.query(User).filter(User.id == body.user_id).first()
    if not child:
        raise HTTPException(status_code=404, detail="Dítě nenalezeno.")
    if child.family_id != current_user.family_id:
        raise HTTPException(status_code=403, detail="Nelze hodnotit člena jiné rodiny.")
    if child.role != ROLE_CHILD:
        raise HTTPException(status_code=400, detail="Pochvalu nebo trest lze dát jen dítěti.")

    text = " ".join((body.text or "").split())
    if body.amount == 0 and not text:
        raise HTTPException(status_code=400, detail="Napiš zprávu nebo zadej množství zlata.")

    if body.kind == "praise":
        delta = body.amount
    else:
        delta = -min(body.amount, child.gold)  # zlato nikdy nejde pod nulu
    child.gold += delta
    db.add(RewardPurchase(reward_name=f"{NOTE_PREFIX}|{body.kind}|{text}", cost=delta, user_id=child.id))
    db.commit()
    db.refresh(child)

    amount_text = f" ({'+' if delta > 0 else ''}{delta} zlata)" if delta else ""
    if body.kind == "praise":
        title, icon = "Pochvala od rodičů", "🌟"
    else:
        title, icon = "Upozornění od rodičů", "⚠️"
    message = f"{text}{amount_text}".strip() or title
    background_tasks.add_task(asyncio.run, send_telegram_message(child.telegram_id, f"{icon} {title}: {message}"))
    background_tasks.add_task(send_push_to_user_by_id, child.id, title, message, "/")
    return {"detail": "Pochvala odeslána." if body.kind == "praise" else "Upozornění odesláno.", "amount": delta, "gold": child.gold}


@router.get("/my-notes", summary="Posledni pochvaly a tresty od rodicu", response_model=list[ParentNoteRead])
def my_notes(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    rows = (
        db.query(RewardPurchase)
        .filter(RewardPurchase.user_id == current_user.id, RewardPurchase.reward_name.startswith(NOTE_PREFIX, autoescape=True))
        .order_by(RewardPurchase.purchased_at.desc(), RewardPurchase.id.desc())
        .limit(10)
        .all()
    )
    notes = []
    for row in rows:
        _, _, rest = row.reward_name.partition("|")
        kind, _, text = rest.partition("|")
        notes.append({"id": row.id, "kind": kind, "amount": row.cost, "text": text, "created_at": row.purchased_at})
    return notes


@router.post("/submit-proof/{task_id}", summary="Odeslat dukaz splneni ukolu", response_model=TaskRead)
def submit_task_proof(
    task_id: int,
    body: TaskProofSubmit,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Úkol nenalezen.")
    if task.user_id != current_user.id and current_user.role != ROLE_PARENT:
        raise HTTPException(status_code=403, detail="Nelze odeslat důkaz k cizímu úkolu.")
    if task.approved:
        raise HTTPException(status_code=400, detail="Úkol už je schválený.")
    if task.recurrence and task.parent_task_id is None:
        raise HTTPException(status_code=400, detail="Šablonu opakujícího se úkolu nelze odeslat.")

    # Dítě důkazem úkol rovnou označí jako splněný a předá ho rodiči ke schválení.
    child_completes = task.user_id == current_user.id and not task.is_completed
    if child_completes:
        today_local = datetime.now(timezone.utc).astimezone(APP_TIMEZONE).date()
        if task.due_date and task.due_date != today_local:
            raise HTTPException(
                status_code=400,
                detail="Úkol lze splnit jen v den, na který byl naplánovaný.",
            )

    score, flagged, note = _score_task_proof(task, body.proof_text, body.proof_media_url)
    try:
        stored_media = store_proof_media((body.proof_media_url or "").strip() or None, task.id)
    except ProofMediaError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    now = datetime.now(timezone.utc)
    task.proof_text = body.proof_text.strip()
    task.proof_media_url = stored_media
    task.proof_submitted_at = now
    task.ai_review_score = score
    task.ai_review_note = note
    task.ai_flagged = flagged

    if child_completes:
        task.is_completed = True
        task.completed_at = now
        task.approval_requested_at = now
        owner = db.query(User).filter(User.id == task.user_id).first()
        if owner:
            child_name = owner.username or owner.telegram_id
            parent_message = (
                f"✅ {child_name} odeslal/a důkaz u úkolu <b>{task.title}</b>. "
                f"Čeká na tvé schválení."
            )
            _notify_family_parents(db, owner.family_id, parent_message, background_tasks)

    db.commit()
    db.refresh(task)
    return task


@router.post("/review-proof/{task_id}", summary="Rodic potvrdi nebo zamitne dukaz", response_model=TaskRead)
def review_task_proof(
    task_id: int,
    body: TaskProofReview,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(ROLE_PARENT)),
):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Úkol nenalezen.")

    if not task.user_id:
        raise HTTPException(status_code=400, detail="Úkol nemá přiřazeného uživatele.")
    task_owner = db.query(User).filter(User.id == task.user_id).first()
    if not task_owner or task_owner.family_id != current_user.family_id:
        raise HTTPException(status_code=403, detail="Nelze hodnotit úkol mimo rodinu.")

    if body.approved:
        task.ai_flagged = False
        task.ai_review_note = (body.note or "Rodic dukaz schvalil.").strip()
    else:
        task.ai_flagged = True
        task.ai_review_note = (body.note or "Rodic pozaduje lepsi dukaz.").strip()

    db.commit()
    db.refresh(task)
    return task


@router.post(
    "/complete-task/{task_id}",
    summary="Dokoncit ukol a pridelit odmenu",
    response_model=CompleteTaskResponse,
)
def complete_task(
    task_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    db_user = db.query(User).filter(User.id == current_user.id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Aktuální uživatel nenalezen.")

    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Úkol nenalezen.")
    if task.recurrence and task.parent_task_id is None:
        raise HTTPException(status_code=400, detail="Šablonu opakujícího se úkolu nelze dokončit.")
    if db_user.role != ROLE_PARENT and task.user_id != db_user.id:
        raise HTTPException(status_code=403, detail="Nelze splnit cizí úkol.")
    if task.is_completed:
        raise HTTPException(status_code=400, detail="Úkol už je splněný.")
    today_local = datetime.now(timezone.utc).astimezone(APP_TIMEZONE).date()
    if task.due_date and task.due_date != today_local:
        raise HTTPException(
            status_code=400,
            detail="Úkol lze splnit jen v den, na který byl naplánovaný.",
        )
    if task.requires_proof and db_user.role != ROLE_PARENT:
        if not task.proof_submitted_at:
            raise HTTPException(status_code=400, detail="Úkol vyžaduje důkaz splnění.")
        if task.ai_flagged:
            raise HTTPException(status_code=403, detail="Důkaz čeká na schválení rodičem.")

    task.is_completed = True
    task.completed_at = datetime.now(timezone.utc)
    task.approval_requested_at = task.completed_at

    user = db.query(User).filter(User.id == task.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Uživatel úkolu nenalezen.")
    if db_user.role == ROLE_PARENT and user.family_id != db_user.family_id:
        raise HTTPException(status_code=403, detail="Nelze splnit úkol mimo vlastní rodinu.")
    if db_user.role == ROLE_PARENT and task.user_id != db_user.id:
        raise HTTPException(
            status_code=400,
            detail="Rodič nemůže úkol dítěte dokončit místo něj. Použij schválení úkolu.",
        )

    if db_user.role == ROLE_PARENT:
        task.approved = True
        task.approved_at = datetime.now(timezone.utc)
        streak, bonus_xp, challenge_completed_titles = _grant_task_rewards(db, user, task)
        db.commit()
        db.refresh(task)
        db.refresh(user)

        detail = f"Úkol splněn. +{task.xp} XP, +{task.gold} zlata."
        if bonus_xp:
            detail += f" 🔥 Streak bonus +{bonus_xp} XP!"
        if streak >= 2:
            detail += f" Serie: {streak} dni v rade!"
        for ct in challenge_completed_titles:
            detail += f" 🏆 Rodinná výzva splněna: {ct}!"

        return {
            "detail": detail,
            "task": task,
            "user": user,
            "streak": streak,
            "bonus_xp": bonus_xp,
        }

    if task.approved:
        task.approved_at = task.approved_at or task.completed_at
        streak, bonus_xp, challenge_completed_titles = _grant_task_rewards(db, user, task)
        db.commit()
        db.refresh(task)
        db.refresh(user)

        detail = f"Úkol splněn. +{task.xp} XP, +{task.gold} zlata."
        if bonus_xp:
            detail += f" 🔥 Streak bonus +{bonus_xp} XP!"
        if streak >= 2:
            detail += f" Serie: {streak} dni v rade!"
        for ct in challenge_completed_titles:
            detail += f" 🏆 Rodinná výzva splněna: {ct}!"

        return {
            "detail": detail,
            "task": task,
            "user": user,
            "streak": streak,
            "bonus_xp": bonus_xp,
        }

    db.commit()
    db.refresh(task)
    db.refresh(user)

    child_name = user.username or user.telegram_id
    parent_message = (
        f"✅ {child_name} označil/a úkol <b>{task.title}</b> jako splněný. "
        f"Čeká na tvé schválení."
    )
    _notify_family_parents(db, user.family_id, parent_message, background_tasks)

    return {
        "detail": _approval_detail(task),
        "task": task,
        "user": user,
        "streak": user.current_streak,
        "bonus_xp": 0,
    }


@router.post("/buy-reward/{reward_id}", summary="Koupit odmenu za gold", response_model=BuyRewardResponse)
def buy_reward(
    reward_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    db_user = db.query(User).filter(User.id == current_user.id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Aktuální uživatel nenalezen.")

    reward = db.query(Reward).filter(Reward.id == reward_id).first()
    if not reward:
        raise HTTPException(status_code=404, detail="Odměna nenalezena.")
    if reward.family_id != db_user.family_id:
        raise HTTPException(status_code=403, detail="Nelze koupit odměnu mimo vlastní rodinu.")
    if db_user.gold < reward.cost:
        raise HTTPException(status_code=400, detail="Nedostatek zlata.")

    db_user.gold -= reward.cost
    purchase = RewardPurchase(
        reward_id=reward.id,
        reward_name=reward.name,
        cost=reward.cost,
        user_id=db_user.id,
    )
    db.add(purchase)
    db.commit()
    db.refresh(db_user)
    db.refresh(purchase)
    return {
        "detail": f"Koupeno: {reward.name}.",
        "user": db_user,
        "purchase": purchase,
    }


@router.get("/purchase-history", summary="Historie nakupu odmen", response_model=list[RewardPurchaseRead])
def purchase_history(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if current_user.role == ROLE_PARENT:
        # Parent sees all purchases in their family
        if current_user.family_id:
            family_user_ids = [
                u.id for u in db.query(User.id).filter(User.family_id == current_user.family_id).all()
            ]
            return (
                db.query(RewardPurchase)
                .filter(RewardPurchase.user_id.in_(family_user_ids), ~RewardPurchase.reward_name.startswith(INTERNAL_PREFIX, autoescape=True))
                .order_by(RewardPurchase.purchased_at.desc())
                .all()
            )
    return (
        db.query(RewardPurchase)
        .filter(RewardPurchase.user_id == current_user.id, ~RewardPurchase.reward_name.startswith(INTERNAL_PREFIX, autoescape=True))
        .order_by(RewardPurchase.purchased_at.desc())
        .all()
    )


def _today_routine_state(db: Session, user_id: int) -> tuple[int, int]:
    """Vraci (pocet dnesnich rutin, pocet splnenych) pro dite."""
    today_local = datetime.now(timezone.utc).astimezone(APP_TIMEZONE).date()
    rows = (
        db.query(Task)
        .filter(Task.user_id == user_id, Task.parent_task_id.isnot(None), Task.due_date == today_local)
        .all()
    )
    return len(rows), sum(1 for task in rows if task.is_completed)


def _chest_opened_today(db: Session, user_id: int) -> bool:
    today_local = datetime.now(timezone.utc).astimezone(APP_TIMEZONE).date()
    marks = (
        db.query(RewardPurchase)
        .filter(RewardPurchase.user_id == user_id, RewardPurchase.reward_name == CHEST_MARKER)
        .order_by(RewardPurchase.purchased_at.desc())
        .limit(3)
        .all()
    )
    for mark in marks:
        stamp = mark.purchased_at
        if stamp is None:
            continue
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
        if stamp.astimezone(APP_TIMEZONE).date() == today_local:
            return True
    return False


@router.get("/chest-status", summary="Stav denni truhly", response_model=ChestStatusRead)
def chest_status(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    total, done = _today_routine_state(db, current_user.id)
    opened = _chest_opened_today(db, current_user.id)
    return {
        "total": total,
        "done": done,
        "available": total > 0 and done >= total and not opened,
        "opened": opened,
    }


@router.post("/open-chest", summary="Otevrit denni truhlu", response_model=OpenChestResponse)
def open_chest(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    db_user = db.query(User).filter(User.id == current_user.id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Aktuální uživatel nenalezen.")
    total, done = _today_routine_state(db, db_user.id)
    if total == 0 or done < total:
        raise HTTPException(status_code=400, detail="Truhla se otevře, až splníš všechny dnešní úkoly.")
    if _chest_opened_today(db, db_user.id):
        raise HTTPException(status_code=400, detail="Dnešní truhlu už jsi otevřel/a.")

    gold = random.randint(CHEST_MIN_GOLD, CHEST_MAX_GOLD)
    db_user.gold += gold
    db_user.xp += CHEST_BONUS_XP
    db.add(RewardPurchase(reward_name=CHEST_MARKER, cost=0, user_id=db_user.id))
    db.commit()
    db.refresh(db_user)
    return {
        "detail": f"V truhle bylo {gold} zlata a {CHEST_BONUS_XP} XP!",
        "gold": gold,
        "xp": CHEST_BONUS_XP,
        "user": db_user,
    }


@router.get("/leaderboard", summary="Zebricek clenov rodiny podle XP", response_model=list[LeaderboardEntry])
def leaderboard(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if not current_user.family_id:
        raise HTTPException(status_code=400, detail="Uživatel není členem žádné rodiny.")
    members = (
        db.query(User)
        .filter(User.family_id == current_user.family_id)
        .order_by(User.xp.desc())
        .all()
    )
    result = []
    for rank, member in enumerate(members, start=1):
        completed = db.query(func.count(Task.id)).filter(
            Task.user_id == member.id, Task.approved.is_(True)
        ).scalar() or 0
        result.append(
            LeaderboardEntry(
                rank=rank,
                id=member.id,
                telegram_id=member.telegram_id,
                username=member.username,
                role=member.role,
                xp=member.xp,
                gold=member.gold,
                avatar=member.avatar,
                completed_tasks=completed,
                is_me=(member.id == current_user.id),
            )
        )
    return result


@router.get("/family-stats", summary="Statistiky rodiny", response_model=FamilyStatsRead)
def family_stats(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if not current_user.family_id:
        raise HTTPException(status_code=400, detail="Uživatel není členem žádné rodiny.")
    family = db.query(Family).filter(Family.id == current_user.family_id).first()
    member_ids = [u.id for u in db.query(User.id).filter(User.family_id == current_user.family_id).all()]
    total_members = len(member_ids)
    children_count = db.query(func.count(User.id)).filter(
        User.family_id == current_user.family_id, User.role == "child"
    ).scalar() or 0
    total_xp = db.query(func.sum(User.xp)).filter(User.family_id == current_user.family_id).scalar() or 0
    total_gold = db.query(func.sum(User.gold)).filter(User.family_id == current_user.family_id).scalar() or 0
    total_tasks = db.query(func.count(Task.id)).filter(Task.user_id.in_(member_ids)).scalar() or 0
    completed_tasks = db.query(func.count(Task.id)).filter(
        Task.user_id.in_(member_ids), Task.approved.is_(True)
    ).scalar() or 0
    pending_approval = db.query(func.count(Task.id)).filter(
        Task.user_id.in_(member_ids), Task.is_completed.is_(True), Task.approved.is_(False)
    ).scalar() or 0
    daily_tasks = db.query(func.count(Task.id)).filter(
        Task.user_id.in_(member_ids), Task.is_daily.is_(True)
    ).scalar() or 0
    rewards_count = db.query(func.count(Reward.id)).filter(
        Reward.family_id == current_user.family_id
    ).scalar() or 0
    return FamilyStatsRead(
        family_id=family.id,
        family_name=family.name,
        members=total_members,
        children=children_count,
        total_xp=total_xp,
        total_gold=total_gold,
        total_tasks=total_tasks,
        completed_tasks=completed_tasks,
        pending_approval=pending_approval,
        daily_tasks=daily_tasks,
        rewards=rewards_count,
    )


@router.get("/season-progress", summary="Prubeh aktualni sezony", response_model=SeasonProgressRead)
def season_progress(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    db_user = db.query(User).filter(User.id == current_user.id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Aktuální uživatel nenalezen.")

    now = datetime.now(timezone.utc)
    elapsed_days = (now - SEASON_START).days
    season_day = (elapsed_days % SEASON_LENGTH_DAYS) + 1
    season_index = max(0, elapsed_days // SEASON_LENGTH_DAYS)
    season_label = f"Sezona {season_index + 1}"
    season_started_at = SEASON_START + timedelta(days=season_index * SEASON_LENGTH_DAYS)

    # XP za aktuální sezónu = součet schválených úkolů od jejího začátku (nová sezóna začíná od nuly).
    season_xp = int(
        db.query(func.coalesce(func.sum(Task.xp), 0))
        .filter(
            Task.user_id == db_user.id,
            Task.approved.is_(True),
            func.coalesce(Task.approved_at, Task.completed_at, Task.created_at) >= season_started_at,
        )
        .scalar()
        or 0
    )
    pass_level = min(PASS_MAX_LEVEL, (season_xp // PASS_LEVEL_XP) + 1)
    if pass_level >= PASS_MAX_LEVEL:
        pass_level_progress = PASS_LEVEL_XP
    else:
        pass_level_progress = season_xp - (pass_level - 1) * PASS_LEVEL_XP

    return SeasonProgressRead(
        season_label=season_label,
        season_day=season_day,
        season_length_days=SEASON_LENGTH_DAYS,
        pass_level=pass_level,
        pass_level_progress_xp=pass_level_progress,
        pass_level_target_xp=PASS_LEVEL_XP,
        season_xp=season_xp,
    )


@router.get("/achievements", summary="Seznam achievementu", response_model=list[AchievementRead])
def achievements(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    db_user = db.query(User).filter(User.id == current_user.id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Aktuální uživatel nenalezen.")

    completed_tasks = (
        db.query(func.count(Task.id))
        .filter(Task.user_id == db_user.id, Task.approved.is_(True))
        .scalar()
        or 0
    )
    daily_completed = (
        db.query(func.count(Task.id))
        .filter(Task.user_id == db_user.id, Task.approved.is_(True), Task.is_daily.is_(True))
        .scalar()
        or 0
    )

    rank = None
    if db_user.family_id:
        members = (
            db.query(User)
            .filter(User.family_id == db_user.family_id)
            .order_by(User.xp.desc(), User.gold.desc())
            .all()
        )
        for index, member in enumerate(members, start=1):
            if member.id == db_user.id:
                rank = index
                break

    items = [
        AchievementRead(
            id="first_steps",
            title="První kroky",
            description="Dokončit 1 misi.",
            unlocked=completed_tasks >= 1,
            progress=min(completed_tasks, 1),
            target=1,
            icon="⭐",
        ),
        AchievementRead(
            id="task_runner",
            title="Task runner",
            description="Dokončit 10 misí.",
            unlocked=completed_tasks >= 10,
            progress=min(completed_tasks, 10),
            target=10,
            icon="🏃",
        ),
        AchievementRead(
            id="daily_streak",
            title="Daily master",
            description="Dokončit 5 denních misí.",
            unlocked=daily_completed >= 5,
            progress=min(daily_completed, 5),
            target=5,
            icon="📅",
        ),
        AchievementRead(
            id="xp_hunter",
            title="XP Hunter",
            description="Dosáhnout 250 XP.",
            unlocked=db_user.xp >= 250,
            progress=min(db_user.xp, 250),
            target=250,
            icon="💎",
        ),
        AchievementRead(
            id="gold_hoarder",
            title="Gold Hoarder",
            description="Nasbírat 150 zlata.",
            unlocked=db_user.gold >= 150,
            progress=min(db_user.gold, 150),
            target=150,
            icon="🪙",
        ),
        AchievementRead(
            id="family_top3",
            title="Rodinná elita",
            description="Být v top 3 rodinného žebříčku.",
            unlocked=rank is not None and rank <= 3,
            progress=1 if rank is not None and rank <= 3 else 0,
            target=1,
            icon="🏆",
        ),
        AchievementRead(
            id="streak_3",
            title="Na vlne",
            description="Dosáhnout 3denní série aktivit.",
            unlocked=(db_user.current_streak or 0) >= 3,
            progress=min(db_user.current_streak or 0, 3),
            target=3,
            icon="🔥",
        ),
        AchievementRead(
            id="streak_7",
            title="Týdenní hrdina",
            description="Dosáhnout 7denní série aktivit.",
            unlocked=(db_user.current_streak or 0) >= 7,
            progress=min(db_user.current_streak or 0, 7),
            target=7,
            icon="⚡",
        ),
        AchievementRead(
            id="task_master",
            title="Task Master",
            description="Dokončit 25 misí.",
            unlocked=completed_tasks >= 25,
            progress=min(completed_tasks, 25),
            target=25,
            icon="🎯",
        ),
        AchievementRead(
            id="xp_legend",
            title="XP Legenda",
            description="Dosáhnout 500 XP.",
            unlocked=db_user.xp >= 500,
            progress=min(db_user.xp, 500),
            target=500,
            icon="👑",
        ),
    ]

    return items


@router.get("/family-weekly-stats", summary="Tydni statistiky rodiny per child", response_model=FamilyWeeklyStatsRead)
def family_weekly_stats(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if not current_user.family_id:
        raise HTTPException(status_code=400, detail="Uživatel není členem žádné rodiny.")

    children = (
        db.query(User)
        .filter(User.family_id == current_user.family_id, User.role == ROLE_CHILD)
        .all()
    )

    now = datetime.now(timezone.utc)
    week_start = now - timedelta(days=6)

    result = []
    for child in children:
        completed_all = (
            db.query(func.count(Task.id))
            .filter(Task.user_id == child.id, Task.approved.is_(True))
            .scalar()
            or 0
        )

        # 7-day activity: index 0 = 6 dni zpet, index 6 = dnes
        activity_days = []
        for day_offset in range(6, -1, -1):
            day_start = now - timedelta(days=day_offset)
            day_end = day_start + timedelta(days=1)
            count = (
                db.query(func.count(Task.id))
                .filter(
                    Task.user_id == child.id,
                    Task.approved.is_(True),
                    func.coalesce(Task.approved_at, Task.completed_at, Task.created_at) >= day_start,
                    func.coalesce(Task.approved_at, Task.completed_at, Task.created_at) < day_end,
                )
                .scalar()
                or 0
            )
            activity_days.append(count)

        result.append(
            ChildWeeklyStats(
                user_id=child.id,
                username=child.username or child.telegram_id,
                total_xp=child.xp,
                tasks_completed=completed_all,
                activity_days=activity_days,
            )
        )

    return FamilyWeeklyStatsRead(children=result)


@router.get("/daily-activity", summary="Dnesni aktivita rodiny", response_model=FamilyDailyActivityRead)
def daily_activity(
    db: Session = Depends(get_db),
    current_user=Depends(require_role(ROLE_PARENT)),
):
    if not current_user.family_id:
        raise HTTPException(status_code=400, detail="Uživatel není členem žádné rodiny.")

    children = (
        db.query(User)
        .filter(User.family_id == current_user.family_id, User.role == ROLE_CHILD)
        .all()
    )

    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    today_str = today_start.strftime("%Y-%m-%d")

    total_pending = (
        db.query(func.count(Task.id))
        .join(User, User.id == Task.user_id)
        .filter(
            User.family_id == current_user.family_id,
            Task.is_completed.is_(True),
            Task.approved.is_(False),
        )
        .scalar() or 0
    )

    result = []
    for child in children:
        today_tasks = (
            db.query(Task)
            .filter(
                Task.user_id == child.id,
                Task.approved.is_(True),
                func.coalesce(Task.approved_at, Task.completed_at) >= today_start,
            )
            .all()
        )
        xp_today = sum(t.xp for t in today_tasks)
        gold_today = sum(t.gold for t in today_tasks)
        pending = (
            db.query(func.count(Task.id))
            .filter(
                Task.user_id == child.id,
                Task.is_completed.is_(True),
                Task.approved.is_(False),
            )
            .scalar() or 0
        )
        result.append(
            ChildDailyActivity(
                user_id=child.id,
                username=child.username or child.telegram_id,
                avatar=child.avatar,
                tasks_done_today=len(today_tasks),
                xp_earned_today=xp_today,
                gold_earned_today=gold_today,
                streak=child.current_streak or 0,
                pending_approval=pending,
            )
        )

    return FamilyDailyActivityRead(
        date=today_str,
        children=result,
        total_pending_approval=total_pending,
    )


@router.get(
    "/engagement-summary",
    summary="Souhrn engagement metrik rodiny za poslednich 7 dni",
    response_model=EngagementSummaryRead,
)
def engagement_summary(
    db: Session = Depends(get_db),
    current_user=Depends(require_role(ROLE_PARENT)),
):
    if not current_user.family_id:
        raise HTTPException(status_code=400, detail="Uživatel není členem žádné rodiny.")

    period_days = 7
    now = datetime.now(timezone.utc)
    period_start = (now - timedelta(days=period_days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    period_end = now

    children = (
        db.query(User)
        .filter(User.family_id == current_user.family_id, User.role == ROLE_CHILD)
        .all()
    )
    child_ids = [child.id for child in children]

    if not child_ids:
        return EngagementSummaryRead(
            period_days=period_days,
            period_start=period_start.date().isoformat(),
            period_end=period_end.date().isoformat(),
            children_total=0,
            active_children_7d=0,
            assigned_tasks_7d=0,
            completed_tasks_7d=0,
            purchases_7d=0,
            completion_rate_7d=0.0,
            children=[],
        )

    assigned_total = (
        db.query(func.count(Task.id))
        .filter(
            Task.user_id.in_(child_ids),
            Task.created_at >= period_start,
            Task.created_at <= period_end,
        )
        .scalar()
        or 0
    )

    completed_total = (
        db.query(func.count(Task.id))
        .filter(
            Task.user_id.in_(child_ids),
            Task.approved.is_(True),
            func.coalesce(Task.approved_at, Task.completed_at, Task.created_at) >= period_start,
            func.coalesce(Task.approved_at, Task.completed_at, Task.created_at) <= period_end,
        )
        .scalar()
        or 0
    )

    purchases_total = (
        db.query(func.count(RewardPurchase.id))
        .filter(
            RewardPurchase.user_id.in_(child_ids),
            ~RewardPurchase.reward_name.startswith(INTERNAL_PREFIX, autoescape=True),
            RewardPurchase.purchased_at >= period_start,
            RewardPurchase.purchased_at <= period_end,
        )
        .scalar()
        or 0
    )

    active_children = (
        db.query(func.count(func.distinct(Task.user_id)))
        .filter(
            Task.user_id.in_(child_ids),
            Task.approved.is_(True),
            func.coalesce(Task.approved_at, Task.completed_at, Task.created_at) >= period_start,
            func.coalesce(Task.approved_at, Task.completed_at, Task.created_at) <= period_end,
        )
        .scalar()
        or 0
    )

    completion_rate_total = 0.0
    if assigned_total > 0:
        completion_rate_total = round((completed_total / assigned_total) * 100, 1)

    children_summary: list[EngagementChildRead] = []
    for child in children:
        child_assigned = (
            db.query(func.count(Task.id))
            .filter(
                Task.user_id == child.id,
                Task.created_at >= period_start,
                Task.created_at <= period_end,
            )
            .scalar()
            or 0
        )
        child_completed = (
            db.query(func.count(Task.id))
            .filter(
                Task.user_id == child.id,
                Task.approved.is_(True),
                func.coalesce(Task.approved_at, Task.completed_at, Task.created_at) >= period_start,
                func.coalesce(Task.approved_at, Task.completed_at, Task.created_at) <= period_end,
            )
            .scalar()
            or 0
        )
        child_pending = (
            db.query(func.count(Task.id))
            .filter(
                Task.user_id == child.id,
                Task.is_completed.is_(True),
                Task.approved.is_(False),
            )
            .scalar()
            or 0
        )

        child_completion_rate = 0.0
        if child_assigned > 0:
            child_completion_rate = round((child_completed / child_assigned) * 100, 1)

        children_summary.append(
            EngagementChildRead(
                user_id=child.id,
                username=child.username or child.telegram_id,
                assigned_tasks_7d=child_assigned,
                completed_tasks_7d=child_completed,
                pending_approval=child_pending,
                completion_rate_7d=child_completion_rate,
                streak=child.current_streak or 0,
            )
        )

    children_summary.sort(key=lambda item: (-item.completion_rate_7d, -item.completed_tasks_7d, item.username.lower()))

    return EngagementSummaryRead(
        period_days=period_days,
        period_start=period_start.date().isoformat(),
        period_end=period_end.date().isoformat(),
        children_total=len(children),
        active_children_7d=active_children,
        assigned_tasks_7d=assigned_total,
        completed_tasks_7d=completed_total,
        purchases_7d=purchases_total,
        completion_rate_7d=completion_rate_total,
        children=children_summary,
    )
