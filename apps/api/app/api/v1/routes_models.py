from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.jobs.model_jobs import model_job_manager
from app.libs.helpers.ohlc import get_ohlc_frame
from app.libs.regimes import require_aware, timeframe_delta
from app.libs.statistical_models import MAX_MODEL_BARS, prepare_model_frame
from app.models.user import User
from app.schemas.statistical_model import ModelJobCreate, ModelJobResponse

router = APIRouter(prefix="/models/jobs", tags=["models"])
MAX_WINDOW = timedelta(days=366)
MAX_QUERY_SLOTS = 50_000


@router.post("", response_model=ModelJobResponse, status_code=status.HTTP_202_ACCEPTED)
def create_model_job(
    payload: ModelJobCreate,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ModelJobResponse:
    try:
        start = require_aware(payload.start, "start")
        end = require_aware(payload.end, "end")
        as_of = require_aware(payload.as_of, "as_of")
        delta = timeframe_delta(payload.timeframe)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if end < start or as_of < start:
        raise HTTPException(status_code=422, detail="end/as_of must not precede start")
    if as_of > datetime.now(timezone.utc) + timedelta(minutes=5):
        raise HTTPException(status_code=422, detail="as_of cannot be in the future")
    if end - start > MAX_WINDOW:
        raise HTTPException(status_code=422, detail="requested window cannot exceed 366 days")
    query_end = min(end, as_of)
    if int((query_end - start) / delta) + 1 > MAX_QUERY_SLOTS:
        raise HTTPException(status_code=422, detail=f"requested window exceeds the {MAX_QUERY_SLOTS} slot limit")
    frame = get_ohlc_frame(db, symbol=payload.symbol.strip(), timeframe=payload.timeframe, start=start, end=query_end)
    if frame.empty:
        raise HTTPException(status_code=404, detail="No OHLC data found for the requested range.")
    try:
        bounded = prepare_model_frame(
            frame,
            timeframe=payload.timeframe,
            as_of=as_of,
            market_calendar=payload.market_calendar,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    # Explicitly submit only the bounded, validated tail to the isolated worker.
    bounded = bounded.iloc[-MAX_MODEL_BARS:]
    try:
        job = model_job_manager.submit(
            owner_id=current_user.id, model=payload.model, frame=bounded,
            timeframe=payload.timeframe, as_of=as_of,
            market_calendar=payload.market_calendar,
            config=payload.config.model_dump(),
        )
    except OverflowError as exc:
        raise HTTPException(status_code=429, detail=str(exc), headers={"Retry-After": "5"}) from exc
    if job["cache_hit"]:
        response.status_code = status.HTTP_200_OK
    response.headers["Cache-Control"] = "no-store"
    return ModelJobResponse(**job)


@router.get("/{job_id}", response_model=ModelJobResponse)
def get_model_job(job_id: str, response: Response, current_user: User = Depends(get_current_user)) -> ModelJobResponse:
    job = model_job_manager.get(job_id, current_user.id)
    if job is None:
        raise HTTPException(status_code=404, detail="Model job is missing, expired, or not owned by this user.")
    response.headers["Cache-Control"] = "no-store"
    return ModelJobResponse(**job)


@router.delete("/{job_id}", response_model=ModelJobResponse)
def cancel_model_job(job_id: str, response: Response, current_user: User = Depends(get_current_user)) -> ModelJobResponse:
    job = model_job_manager.cancel(job_id, current_user.id)
    if job is None:
        raise HTTPException(status_code=404, detail="Model job is missing, expired, or not owned by this user.")
    response.headers["Cache-Control"] = "no-store"
    return ModelJobResponse(**job)
