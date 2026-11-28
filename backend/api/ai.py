import random
import time
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from api import get_current_user, get_db, require_role
from ai import groq_client
from ai.groq_client import (
    DEFAULT_REWRITE_STYLE,
    STYLE_PROMPTS,
    rewrite_reward_to_shop_item,
    rewrite_task_to_game,
)
from constants import ROLE_CHILD, ROLE_PARENT
from messages import AI_RATE_LIMITED, REWARD_TEXT_MISSING, TASK_TEXT_MISSING
from models import Task, User
from schemas import FamilyDailyPlanRequest

try:
    from core.ai import generate_ai_comment
except ModuleNotFoundError:
    generate_ai_comment = None

router = APIRouter(prefix="/ai", tags=["ai"])
AI_RATE_LIMIT_SECONDS = 1.5
_ai_request_timestamps = {}


def _check_ai_rate_limit(telegram_id: str):
    now = time.monotonic()
    last_request = _ai_request_timestamps.get(telegram_id)
    if last_request and now - last_request < AI_RATE_LIMIT_SECONDS:
        raise HTTPException(status_code=429, detail=AI_RATE_LIMITED)
    _ai_request_timestamps[telegram_id] = now


@router.post("/comment", summary="Vygeneruj AI komentar k situaci")
async def ai_comment(data: dict, current_user=Depends(get_current_user)):
    if generate_ai_comment is None:
        raise HTTPException(status_code=501, detail="AI komentáře nejsou v tomto nasazení dostupné.")
    _check_ai_rate_limit(current_user.telegram_id)
    context = data.get("context", "")
    prompt = data.get("prompt")
    comment = generate_ai_comment(context, prompt)
    return {"comment": comment}


@router.post("/rewrite-task", summary="Prepis ukol do herniho jazyka")
async def rewrite_task(data: dict, current_user=Depends(require_role(ROLE_PARENT))):
    task_text = data.get("text")
    style = data.get("style") or DEFAULT_REWRITE_STYLE
    if not task_text:
        raise HTTPException(status_code=400, detail=TASK_TEXT_MISSING)
    if style not in STYLE_PROMPTS:
        style = DEFAULT_REWRITE_STYLE

    _check_ai_rate_limit(current_user.telegram_id)

    try:
        name, xp = await rewrite_task_to_game(task_text, style=style)
        return {"herni_nazev": name, "xp": xp, "style": style}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/rewrite-reward", summary="Prepis odmenu do podoby pro obchod")
async def rewrite_reward(data: dict, current_user=Depends(require_role(ROLE_PARENT))):
    reward_text = data.get("text")
    style = data.get("style") or DEFAULT_REWRITE_STYLE
    if not reward_text:
        raise HTTPException(status_code=400, detail=REWARD_TEXT_MISSING)
    if style not in STYLE_PROMPTS:
        style = DEFAULT_REWRITE_STYLE

    _check_ai_rate_limit(current_user.telegram_id)

    try:
        name, cost = await rewrite_reward_to_shop_item(reward_text, style=style)
        return {"nazev_odmeny": name, "cost": cost, "style": style}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/plan-weekly", summary="Vytvor AI plan misi na tyden")
async def plan_weekly(data: dict, current_user=Depends(require_role(ROLE_PARENT))):
    goal = str(data.get("goal") or "zodpovednost").strip()
    child_name = str(data.get("child_name") or "Dite").strip()
    mode = str(data.get("mode") or "skola").strip().lower()
    style = data.get("style") or DEFAULT_REWRITE_STYLE

    if style not in STYLE_PROMPTS:
        style = DEFAULT_REWRITE_STYLE

    _check_ai_rate_limit(current_user.telegram_id)

    if mode not in {"skola", "vikend"}:
        mode = "skola"

    templates = [
        f"{child_name}: ranni priprava a samostatnost ({goal})",
        f"{child_name}: pomoc doma po skole ({goal})",
        f"{child_name}: poriadek v pokoji ({goal})",
        f"{child_name}: pohyb nebo kreativni aktivita ({goal})",
        f"{child_name}: vecerni rutina bez pripominek ({goal})",
    ]

    if mode == "vikend":
        templates = [
            f"{child_name}: sobotni domaci mise ({goal})",
            f"{child_name}: venkovni aktivita nebo sport ({goal})",
            f"{child_name}: pomoc s varenim nebo pecenim ({goal})",
            f"{child_name}: velky uklid zony ({goal})",
            f"{child_name}: nedele - priprava na dalsi tyden ({goal})",
        ]

    planned = []
    for idx, base_text in enumerate(templates, start=1):
        try:
            title, xp = await rewrite_task_to_game(base_text, style=style)
        except Exception:
            title = f"Mise {idx}: {base_text}"
            xp = 20 + idx * 5

        planned.append(
            {
                "title": title,
                "description": base_text,
                "xp": int(max(10, min(80, xp))),
                "gold": int(max(5, min(40, xp // 2))),
                "is_daily": idx in (1, 5),
            }
        )

    return {
        "child_name": child_name,
        "goal": goal,
        "mode": mode,
        "style": style,
        "tasks": planned,
    }


ALL_CHORE_CATEGORIES = ["domacnost", "samostatnost", "pohyb", "skola"]
DEFAULT_CHORE_CATEGORIES = ["domacnost", "samostatnost", "pohyb"]

# Konkrétní úkoly podle věkové skupiny a kategorie. Školní úkoly jsou jen při výslovné volbě rodiče.
FAMILY_CHORE_POOLS = {
    "young": {
        "domacnost": [
            "Uklidit hračky do krabice",
            "Vynést malý koš na papír",
            "Prostřít stůl na večeři",
            "Utřít stůl po jídle",
            "Založit špinavé prádlo do koše",
            "Pomoct zalít květiny",
            "Uklidit boty na botník",
        ],
        "samostatnost": [
            "Ustlat postel",
            "Samostatně se obléct",
            "Umýt si ruce a obličej bez připomínání",
            "Vyčistit si zuby ráno i večer",
            "Uklidit si talíř po jídle",
        ],
        "pohyb": [
            "Zaskákat si nebo si hrát venku 20 minut",
            "Jít s rodinou na krátkou procházku",
            "Zacvičit si 10 minut",
        ],
        "skola": [
            "Přečíst si pohádku nebo knížku",
            "Procvičit si písmena nebo čísla 10 minut",
        ],
    },
    "middle": {
        "domacnost": [
            "Umýt nádobí po večeři",
            "Vysát svůj pokoj",
            "Utřít prach na nábytku",
            "Vynést a vyprázdnit odpadkový koš",
            "Složit čisté prádlo do skříně",
            "Vytřít podlahu v koupelně",
            "Naložit pračku a pověsit prádlo",
            "Vyluxovat chodbu",
            "Připravit a uklidit stůl na snídani",
        ],
        "samostatnost": [
            "Ráno se samostatně připravit do školy",
            "Uklidit si pokoj a věci na místo",
            "Sbalit si batoh na zítřek",
            "Naplánovat si den v sešitu",
        ],
        "pohyb": [
            "Zaběhat nebo jet na kole aspoň 30 minut",
            "Zahrát si sport s rodinou",
            "Venčit psa 20 minut",
        ],
        "skola": [
            "Udělat domácí úkol bez připomínání",
            "Přečíst kapitolu z knihy na zítřek",
            "Procvičit si násobilku 10 minut",
        ],
    },
    "older": {
        "domacnost": [
            "Umýt nádobí a uklidit kuchyň",
            "Vysát celý byt",
            "Vyvěsit a složit prádlo",
            "Vynést odpadky včetně třídění",
            "Uvařit jednoduchou večeři pro celou rodinu",
            "Vytřít podlahu a vyčistit koupelnu",
            "Vyžehlit košile nebo trika",
            "Nakoupit podle seznamu",
        ],
        "samostatnost": [
            "Samostatně uvařit snídani nebo svačinu",
            "Naplánovat si týdenní rozpočet",
            "Nastavit si budík a vstát bez připomínání",
            "Uklidit si pokoj a ustlat postel",
        ],
        "pohyb": [
            "Zaběhat nebo jet na kole aspoň 30 minut",
            "Zacvičit si 20 minut doma",
            "Jít s rodinou na výlet na kole nebo pěšky",
        ],
        "skola": [
            "Udělat domácí úkol a zkontrolovat ho",
            "Připravit se na test (30 minut učení)",
            "Přečíst kapitolu z knihy na zítřek",
        ],
    },
}
FAMILY_BASE_XP = {"young": 15, "middle": 20, "older": 25}


def _age_band(age: int | None) -> str:
    if age is None:
        return "middle"
    if age <= 8:
        return "young"
    if age <= 12:
        return "middle"
    return "older"


def _normalize_categories(raw):
    if not raw:
        return list(DEFAULT_CHORE_CATEGORIES)
    chosen = [c for c in ALL_CHORE_CATEGORIES if c in raw]
    return chosen or list(DEFAULT_CHORE_CATEGORIES)


def _pick_chores(pool, categories, count, seed):
    """Střídá kategorie a vybírá náhodně, ale stabilně pro daný den, dítě a cíl."""
    rng = random.Random(seed)
    buckets = []
    for category in categories:
        items = list(pool.get(category, []))
        rng.shuffle(items)
        buckets.append(items)
    picked = []
    i = 0
    while len(picked) < count and any(buckets):
        bucket = buckets[i % len(buckets)]
        if bucket:
            picked.append(bucket.pop(0))
        i += 1
    return picked


@router.post("/plan-family-daily", summary="AI denni plan pro celou rodinu")
async def plan_family_daily(
    body: FamilyDailyPlanRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_role(ROLE_PARENT)),
):
    if not current_user.family_id:
        raise HTTPException(status_code=400, detail="Uživatel není členem rodiny.")

    style = body.style if body.style in STYLE_PROMPTS else DEFAULT_REWRITE_STYLE
    tasks_per_child = max(1, min(5, int(body.tasks_per_child or 3)))
    age_overrides = body.age_hints or {}
    now = datetime.now(timezone.utc)
    two_weeks_ago = now - timedelta(days=14)
    ai_enabled = bool(groq_client.GROQ_API_KEY)
    categories = _normalize_categories(body.categories)
    today_key = now.date().isoformat()

    _check_ai_rate_limit(current_user.telegram_id)

    children = (
        db.query(User)
        .filter(User.family_id == current_user.family_id, User.role == ROLE_CHILD)
        .all()
    )
    if not children:
        return {
            "goal": body.goal,
            "style": style,
            "tasks_per_child": tasks_per_child,
            "ai_enabled": ai_enabled,
            "children": [],
        }

    result_children = []
    for child in children:
        completed_14d = (
            db.query(func.count(Task.id))
            .filter(
                Task.user_id == child.id,
                Task.is_completed.is_(True),
                Task.created_at >= two_weeks_ago,
            )
            .scalar()
            or 0
        )

        # Věk se bere z profilu dítěte (nebo z hodnoty zadané v plánovači), nikdy se nevymýšlí.
        age = age_overrides.get(str(child.id), child.age)
        band = _age_band(age)
        pool = FAMILY_CHORE_POOLS[band]

        history_weight = 1.0
        if completed_14d >= 24:
            history_weight = 1.35
        elif completed_14d >= 14:
            history_weight = 1.2
        elif completed_14d <= 5:
            history_weight = 0.85

        picked = _pick_chores(pool, categories, tasks_per_child, f"{today_key}:{child.id}:{body.goal}")
        generated_tasks = []
        for idx, template in enumerate(picked):
            difficulty_hint = "lehci" if history_weight < 1 else "stredni" if history_weight < 1.3 else "narocnejsi"
            plain_title = template[:1].upper() + template[1:]
            xp = FAMILY_BASE_XP[band]
            title = plain_title
            base_text = (
                f"{child.username or 'Dítě'} ({age} let): {template}; "
                f"cíl: {body.goal}; obtížnost: {difficulty_hint}."
                if age is not None
                else f"{child.username or 'Dítě'}: {template}; cíl: {body.goal}; obtížnost: {difficulty_hint}."
            )

            if ai_enabled:
                try:
                    ai_text = template if style == "konkretne" else base_text
                    title, xp = await rewrite_task_to_game(ai_text, style=style)
                except Exception:
                    title, xp = plain_title, FAMILY_BASE_XP[band]

            xp_scaled = int(max(8, min(80, round(xp * history_weight))))
            generated_tasks.append(
                {
                    "title": title,
                    "description": base_text,
                    "xp": xp_scaled,
                    "gold": int(max(4, min(40, xp_scaled // 2))),
                    "is_daily": idx == 0,
                    "requires_proof": xp_scaled >= 35,
                    "user_id": child.id,
                }
            )

        result_children.append(
            {
                "user_id": child.id,
                "child_name": child.username or child.telegram_id,
                "age": age,
                "age_known": age is not None,
                "history": {
                    "completed_last_14_days": int(completed_14d),
                    "current_streak": int(child.current_streak or 0),
                    "xp_total": int(child.xp or 0),
                },
                "tasks": generated_tasks,
            }
        )

    return {
        "goal": body.goal,
        "style": style,
        "tasks_per_child": tasks_per_child,
        "ai_enabled": ai_enabled,
        "categories": categories,
        "children": result_children,
    }
