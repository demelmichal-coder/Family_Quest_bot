import asyncio
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

from alembic import command
from alembic.config import Config

os.environ.setdefault("DB_URL", f"sqlite:///{Path(tempfile.gettempdir()) / 'test_scheduler_catchup.db'}")
os.environ.setdefault("TELEGRAM_TOKEN", "test-telegram-token")
os.environ.setdefault("JWT_SECRET", "test-jwt-secret-very-long")

BACKEND_DIR = Path(__file__).resolve().parents[1]

import scheduler
from database import SessionLocal
from models import Family, FamilyChallenge, PushSubscription, Task, User

alembic_config = Config(str(BACKEND_DIR / "alembic.ini"))
alembic_config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
PRAGUE = ZoneInfo("Europe/Prague")


def _reset():
    command.upgrade(alembic_config, "head")
    db = SessionLocal()
    try:
        for model in (PushSubscription, FamilyChallenge, Task, User, Family):
            db.query(model).delete()
        db.commit()
    finally:
        db.close()


def _seed_child(due_time=None, recurrence=None, recurrence_days=None):
    db = SessionLocal()
    try:
        family = Family(name="C", invite_code="CATCH01")
        db.add(family)
        db.flush()
        child = User(telegram_id="pwa-catchup", username="Filip", role="child", family_id=family.id)
        db.add(child)
        db.flush()
        db.add(
            Task(
                title="Rutina",
                xp=10,
                gold=5,
                user_id=child.id,
                due_time=due_time,
                recurrence=recurrence,
                recurrence_days=recurrence_days,
            )
        )
        db.commit()
        return child.id
    finally:
        db.close()


def test_missed_midnight_reset_is_caught_up_once_and_not_duplicated():
    _reset()
    _seed_child(recurrence="daily")
    # Proces spal přes 00:01; první průchod až v poledne musí instanci vytvořit.
    noon = datetime(2026, 11, 28, 12, 0, tzinfo=PRAGUE).astimezone(timezone.utc)
    with patch.object(scheduler, "send_telegram_message"), patch.object(scheduler, "send_push_to_user_by_id"):
        asyncio.run(scheduler.run_scheduler_tick(noon))
        asyncio.run(scheduler.run_scheduler_tick(noon))

    db = SessionLocal()
    try:
        instances = db.query(Task).filter(Task.parent_task_id.isnot(None)).all()
        assert len(instances) == 1
        assert instances[0].due_date.isoformat() == "2026-11-28"
    finally:
        db.close()


def test_weekday_routine_is_not_created_on_weekend():
    _reset()
    _seed_child(recurrence="custom", recurrence_days="0,1,2,3,4")
    saturday = datetime(2026, 11, 28, 12, 0, tzinfo=PRAGUE).astimezone(timezone.utc)
    with patch.object(scheduler, "send_telegram_message"), patch.object(scheduler, "send_push_to_user_by_id"):
        asyncio.run(scheduler.run_scheduler_tick(saturday))

    db = SessionLocal()
    try:
        assert db.query(Task).filter(Task.parent_task_id.isnot(None)).count() == 0
    finally:
        db.close()


def test_reminder_is_sent_late_within_window_but_not_after_it():
    _reset()
    _seed_child(due_time="08:30")

    # Proces spal a probudil se v 11:15 – připomínka do 3 hodin po čase se ještě pošle.
    late_ok = datetime(2026, 11, 28, 11, 15, tzinfo=PRAGUE).astimezone(timezone.utc)
    with patch.object(scheduler, "send_telegram_message") as tg, \
         patch.object(scheduler, "send_push_to_user_by_id") as push:
        asyncio.run(scheduler.send_due_task_reminders(late_ok))
    push.assert_called_once()
    tg.assert_not_called()  # PWA účet bez Telegramu

    # Po třech hodinách od času splnění už se nic neposílá.
    too_late = datetime(2026, 11, 28, 12, 0, tzinfo=PRAGUE).astimezone(timezone.utc)
    with patch.object(scheduler, "send_telegram_message"), \
         patch.object(scheduler, "send_push_to_user_by_id") as push2:
        asyncio.run(scheduler.send_due_task_reminders(too_late))
    push2.assert_not_called()


def test_weekly_challenge_is_not_recreated_after_completion_on_same_day():
    _reset()
    db = SessionLocal()
    try:
        family = Family(name="W", invite_code="WEEK0001")
        db.add(family)
        db.flush()
        family_id = family.id
        db.commit()
    finally:
        db.close()

    monday = datetime(2026, 11, 30, 10, 0, tzinfo=PRAGUE).astimezone(timezone.utc)
    db = SessionLocal()
    try:
        db.add(
            FamilyChallenge(
                family_id=family_id,
                title="Weekly",
                description="",
                target=5,
                bonus_xp=50,
                bonus_gold=0,
                starts_at=monday,
                ends_at=monday,
                completed=True,
            )
        )
        db.commit()
    finally:
        db.close()
    scheduler.create_weekly_challenges(monday)

    db = SessionLocal()
    try:
        # Dnes už jedna vznikla (ta dokončená), nová se nemá vytvořit.
        assert db.query(FamilyChallenge).filter(FamilyChallenge.family_id == family_id).count() == 1
    finally:
        db.close()


def test_unfinished_instances_from_previous_days_are_removed_and_proof_is_copied():
    _reset()
    child_id = _seed_child(recurrence="daily")
    db = SessionLocal()
    try:
        template = db.query(Task).filter(Task.user_id == child_id, Task.recurrence.isnot(None)).first()
        template.requires_proof = True
        yesterday = datetime(2026, 11, 27, 9, 0, tzinfo=timezone.utc).date()
        db.add(Task(title="Vcera nesplneno", xp=5, gold=1, user_id=child_id, parent_task_id=template.id,
                    due_date=yesterday, is_completed=False, approved=False))
        db.add(Task(title="Vcera hotovo", xp=5, gold=1, user_id=child_id, parent_task_id=template.id,
                    due_date=yesterday, is_completed=True, approved=False))
        db.commit()
    finally:
        db.close()

    scheduler.reset_recurring_tasks(datetime(2026, 11, 28, 9, 0, tzinfo=timezone.utc))

    db = SessionLocal()
    try:
        titles = {t.title for t in db.query(Task).filter(Task.user_id == child_id).all()}
        assert "Vcera nesplneno" not in titles
        assert "Vcera hotovo" in titles
        today = db.query(Task).filter(Task.user_id == child_id, Task.parent_task_id.isnot(None),
                                      Task.due_date == datetime(2026, 11, 28).date()).one()
        assert today.requires_proof is True
    finally:
        db.close()
