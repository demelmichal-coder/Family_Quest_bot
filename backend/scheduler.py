# scheduler.py - Pozadovy planovac pro opakujici se mise
# Spousteno pres FastAPI lifespan

import asyncio
import logging
import os
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from database import SessionLocal
from models import FamilyChallenge, Task, User
from notify import send_telegram_message
from digest import send_daily_digests, send_weekly_parent_summaries
from push_notify import send_push_to_user_by_id

logger = logging.getLogger(__name__)
APP_TIMEZONE = ZoneInfo(os.getenv("TASK_TIMEZONE", "Europe/Prague"))
# Připomínka se pošle i později, když proces během dne spal (Cloud Run). Dál už ne.
REMINDER_CATCH_UP = timedelta(hours=3)

# Mapovani: Python weekday() -> index 0=Po, 1=Ut, ... 6=Ne
# Ale ulozeno jako CSV cisel 0-6 (0=Po)


def week_index(day) -> int:
    """Cislo tydne od zacatku kalendare (kazde pondeli +1); stabilni i pres hranici roku."""
    return (day.toordinal() - 1) // 7


def _should_run_today(recurrence: str, recurrence_days: str, today_weekday: int, today_date=None) -> bool:
    """Vraci True, pokud recurring task ma byt dnes aktivni."""
    if not recurrence:
        return False
    if recurrence == "rotation":
        # 'den:pocet:pozice' napr. '3:2:1' = ve ctvrtek, kazdy 2. tyden, v tydnech s indexem % 2 == 1
        if today_date is None or not recurrence_days:
            return False
        try:
            weekday, size, position = (int(part) for part in recurrence_days.split(":"))
        except ValueError:
            return False
        if size < 1:
            return False
        return today_weekday == weekday and week_index(today_date) % size == position
    if recurrence == "daily":
        return True
    if recurrence == "weekly":
        # Vzdy v pondeli
        return today_weekday == 0
    if recurrence == "custom" and recurrence_days:
        try:
            days = [int(d.strip()) for d in recurrence_days.split(",")]
            return today_weekday in days
        except ValueError:
            return False
    return False


def reset_recurring_tasks(now_utc: datetime | None = None):
    """Projde vsechny parent recurring tasky a vytvori nove instance na dnes."""
    db: Session = SessionLocal()
    try:
        today = now_utc or datetime.now(timezone.utc)
        today_local = today.astimezone(APP_TIMEZONE)
        today_weekday = today_local.weekday()  # 0=Po, 6=Ne

        # Najdi parent recurring tasky (parent_task_id je None)
        parent_tasks = db.query(Task).filter(
            Task.recurrence.isnot(None),
            Task.parent_task_id.is_(None),
        ).all()

        # Nesplněné úkoly z minulých dnů se smažou; na dnešek se vytvoří nové.
        stale = (
            db.query(Task)
            .filter(
                Task.parent_task_id.isnot(None),
                Task.due_date < today_local.date(),
                Task.is_completed.is_(False),
            )
            .all()
        )
        for stale_task in stale:
            db.delete(stale_task)
        if stale:
            logger.info("Recurring tasks: smazano %d nesplnenych ukolu z minulych dni", len(stale))

        created_count = 0

        for parent_task in parent_tasks:
            if not _should_run_today(
                parent_task.recurrence, parent_task.recurrence_days, today_weekday, today_local.date()
            ):
                continue

            # Zkontroluj, ze na dnes jeste neni zalozena instance
            today_instance = (
                db.query(Task)
                .filter(
                    Task.parent_task_id == parent_task.id,
                    Task.due_date == today_local.date(),
                )
                .first()
            )
            if today_instance:
                continue  # Uz vytvorena instance dnes

            # Vytvor novou instanci pro dnes
            new_instance = Task(
                title=parent_task.title,
                description=parent_task.description,
                xp=parent_task.xp,
                gold=parent_task.gold,
                is_daily=parent_task.is_daily,
                is_completed=False,
                approved=False,
                requires_proof=bool(parent_task.requires_proof),
                user_id=parent_task.user_id,
                parent_task_id=parent_task.id,
                recurrence=None,  # Instance nema samu recurrence
                recurrence_days=None,
                created_at=today,
                due_date=today_local.date(),
                due_time=parent_task.due_time,
                last_reminded_at=None,
            )
            db.add(new_instance)
            created_count += 1

        if created_count or stale:
            db.commit()
        if created_count:
            logger.info("Recurring tasks: %d novych instanci vytvoreno", created_count)
    except Exception:
        logger.exception("Chyba pri vytvarani instanci recurring ukolu")
        db.rollback()
    finally:
        db.close()


def _reminder_due(task: Task, now_local: datetime) -> bool:
    if not task.due_time or task.is_completed:
        return False
    if task.due_date and task.due_date != now_local.date():
        return False
    if task.recurrence and task.parent_task_id is None:
        return False
    due_hour, _, due_minute = task.due_time.partition(":")
    if not due_hour.isdigit() or not due_minute.isdigit():
        return False
    if int(due_hour) > 23 or int(due_minute) > 59:
        return False
    due_at = now_local.replace(hour=int(due_hour), minute=int(due_minute), second=0, microsecond=0)
    if now_local < due_at or now_local - due_at > REMINDER_CATCH_UP:
        return False
    if task.last_reminded_at and task.last_reminded_at.astimezone(APP_TIMEZONE).date() == now_local.date():
        return False
    return True


async def send_due_task_reminders(now_utc: datetime | None = None):
    db: Session = SessionLocal()
    try:
        current_utc = now_utc or datetime.now(timezone.utc)
        now_local = current_utc.astimezone(APP_TIMEZONE)
        tasks = db.query(Task).filter(Task.due_time.isnot(None), Task.is_completed.is_(False)).all()

        sent_any = False
        for task in tasks:
            if not _reminder_due(task, now_local):
                continue
            user = db.query(User).filter(User.id == task.user_id).first()
            if not user:
                continue
            reminder_text = f"Připomínka: v {task.due_time} máš úkol {task.title}"
            if user.telegram_id and not user.telegram_id.startswith("pwa-"):
                await send_telegram_message(
                    user.telegram_id,
                    f"⏰ Připomínka: v {task.due_time} máš úkol <b>{task.title}</b>",
                )
            # Web Push jde i uzivatelum bez Telegramu (PWA ucty).
            await asyncio.to_thread(
                send_push_to_user_by_id, user.id, "Family Quest", reminder_text, "/"
            )
            task.last_reminded_at = current_utc
            sent_any = True

        if sent_any:
            db.commit()
    except Exception:
        logger.exception("Chyba pri odesilani pripominek ukolu")
        db.rollback()
    finally:
        db.close()


def _challenge_started_today(db: Session, family_id: int, now_utc: datetime) -> bool:
    start_local = now_utc.astimezone(APP_TIMEZONE).replace(hour=0, minute=0, second=0, microsecond=0)
    return (
        db.query(FamilyChallenge)
        .filter(
            FamilyChallenge.family_id == family_id,
            FamilyChallenge.starts_at >= start_local.astimezone(timezone.utc),
        )
        .first()
        is not None
    )


def create_weekly_challenges(now_utc: datetime | None = None):
    """Vytvori novou weekly challenge pro kazdy rodinne clan, ktery nema aktivni vyzvu."""
    db: Session = SessionLocal()
    try:
        now = now_utc or datetime.now(timezone.utc)
        week_end = now + timedelta(days=7)
        
        # Projdi vsechny rodiny
        from models import Family
        families = db.query(Family).all()
        
        for family in families:
            # Zkontroluj, ze neexistuje aktivni challenge
            active = (
                db.query(FamilyChallenge)
                .filter(
                    FamilyChallenge.family_id == family.id,
                    FamilyChallenge.ends_at > now,
                    FamilyChallenge.completed.is_(False),
                )
                .first()
            )
            
            if active:
                continue  # Uz existuje aktivni vyzva
            if _challenge_started_today(db, family.id, now):
                continue  # Dnes uz byla vytvorena; po dokonceni se nesmi hned vytvorit dalsi
            
            # Vytvor novou weekly challenge
            challenge = FamilyChallenge(
                family_id=family.id,
                title="🏆 Weekly Challenge",
                description=f"Splňte společně úkoly a získejte bonus XP! Výzva potrvá do {week_end.strftime('%a, %d.%m')}.",
                target=max(5, len(family.members) * 3),  # Cil = 3 ukoly na clena
                bonus_xp=50,  # Bonus kazdy dospely clen
                bonus_gold=0,
                starts_at=now,
                ends_at=week_end,
                completed=False,
            )
            db.add(challenge)
            logger.info("Weekly challenge vytvorena pro rodinu %d", family.id)
        
        if families:
            db.commit()
    except Exception:
        logger.exception("Chyba pri vytvarani weekly challenges")
        db.rollback()
    finally:
        db.close()


async def run_scheduler_tick(now_utc: datetime | None = None) -> None:
    """Jeden průchod plánovače. Je idempotentní, takže ho lze volat často (smyčka i externí ping)."""
    now_utc = now_utc or datetime.now(timezone.utc)
    now_local = now_utc.astimezone(APP_TIMEZONE)
    reset_recurring_tasks(now_utc)
    if now_local.weekday() == 0:  # Pondělí
        create_weekly_challenges(now_utc)
    await send_due_task_reminders(now_utc)
    await send_daily_digests(now_utc)
    await send_weekly_parent_summaries(now_utc)


async def recurring_scheduler():
    """Běží na pozadí; každou minutu dožene zmeškané úkoly a připomínky."""
    while True:
        try:
            await run_scheduler_tick()
            await asyncio.sleep(60)
        except asyncio.CancelledError:
            logger.info("Recurring scheduler zastaven.")
            break
        except Exception:
            logger.exception("Chyba v recurring_scheduler")
            await asyncio.sleep(60)
