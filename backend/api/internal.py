import hmac
import os

from fastapi import APIRouter, Header, HTTPException

from scheduler import run_scheduler_tick

router = APIRouter()


@router.post("/internal/scheduler-tick", summary="Probuď plánovač (volá Cloud Scheduler)")
async def scheduler_tick(x_scheduler_token: str | None = Header(default=None)):
    expected = os.getenv("SCHEDULER_TOKEN", "")
    if not expected or not x_scheduler_token or not hmac.compare_digest(x_scheduler_token, expected):
        raise HTTPException(status_code=403, detail="Forbidden")
    await run_scheduler_tick()
    return {"ok": True}
