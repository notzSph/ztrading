from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.libs.helpers.ohlc import get_ohlc_frame
from app.libs.regimes import build_regime_analysis, require_aware, timeframe_delta
from app.models.user import User
from app.schemas.ohlc import SYMBOL_PATTERN, TIMEFRAME_PATTERN
from app.schemas.regime import RegimeExplorerResponse

router = APIRouter(prefix="/ta/regimes", tags=["regimes"])
MAX_WINDOW = timedelta(days=366)
MAX_BARS = 50_000


def _horizons(value: str) -> list[int]:
    try:
        parsed = [int(part.strip()) for part in value.split(",") if part.strip()]
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="horizons must be comma-separated integers") from exc
    if not parsed or len(parsed) > 8 or any(item < 1 or item > 252 for item in parsed):
        raise HTTPException(status_code=422, detail="provide 1..8 horizons, each between 1 and 252 bars")
    return sorted(set(parsed))


@router.get("/explorer", response_model=RegimeExplorerResponse)
def regime_explorer(
    symbol: str = Query(min_length=1, max_length=64, pattern=SYMBOL_PATTERN),
    timeframe: str = Query(default="5m", min_length=2, max_length=8, pattern=TIMEFRAME_PATTERN),
    start: datetime = Query(...),
    end: datetime = Query(...),
    as_of: datetime | None = Query(default=None),
    timestamp_semantics: Literal["bar_open"] = Query(...),
    volatility_window: int = Query(default=20, ge=2, le=252),
    calibration_fraction: float = Query(default=.6, ge=.2, le=.8),
    horizons: str = Query(default="1,5,20", min_length=1, max_length=40),
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_user),
) -> RegimeExplorerResponse:
    """Explore deterministic regimes in a bounded shared OHLC feed.

    Authentication scopes access to the API; this endpoint is read-only and does
    not grant OHLC writer privileges or expose another user's private objects.
    """
    # The Literal is intentionally part of the public contract: callers must not
    # reinterpret stored bar-open instants as closes. Referencing it also keeps
    # strict linters from treating the validated contract field as unused.
    assert timestamp_semantics == "bar_open"
    try:
        start_utc = require_aware(start, "start")
        end_utc = require_aware(end, "end")
        as_of_utc = require_aware(as_of or datetime.now(timezone.utc), "as_of")
        bar_delta = timeframe_delta(timeframe)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if end_utc < start_utc:
        raise HTTPException(status_code=422, detail="end must not precede start")
    if end_utc - start_utc > MAX_WINDOW:
        raise HTTPException(status_code=422, detail="requested window cannot exceed 366 days")
    if as_of_utc < start_utc:
        raise HTTPException(status_code=422, detail="as_of must not precede start")
    if as_of_utc > datetime.now(timezone.utc) + timedelta(minutes=5):
        raise HTTPException(status_code=422, detail="as_of cannot be in the future")
    query_end = min(end_utc, as_of_utc)
    maximum_slots = int((query_end - start_utc) / bar_delta) + 1
    if maximum_slots > MAX_BARS:
        raise HTTPException(status_code=422, detail=f"requested timeframe/window exceeds the {MAX_BARS} bar limit")
    frame = get_ohlc_frame(db, symbol=symbol.strip(), timeframe=timeframe, start=start_utc, end=query_end)
    if frame.empty:
        raise HTTPException(status_code=404, detail="No OHLC data found for the requested range.")
    if len(frame) > MAX_BARS:
        raise HTTPException(status_code=422, detail=f"request exceeds the {MAX_BARS} bar limit")
    try:
        analysis = build_regime_analysis(
            frame,
            timeframe=timeframe,
            as_of=as_of_utc,
            calibration_fraction=calibration_fraction,
            volatility_window=volatility_window,
            horizons=_horizons(horizons),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return RegimeExplorerResponse(
        symbol=symbol.strip(),
        timeframe=timeframe,
        requested_start=start_utc.isoformat(),
        requested_end=end_utc.isoformat(),
        **analysis,
    )
