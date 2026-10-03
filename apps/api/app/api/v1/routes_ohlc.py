# apps/api/app/api/v1/routes_ohlc.py

from typing import List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import and_, select

from app.models.ohlc import OHLC
from app.libs.helpers.instruments import get_chart_instrument
from app.libs.helpers.ohlc import (
    clear_ohlc_datafeed,
    list_available_ohlc_feeds,
    parse_ohlc_from_csv,
)
from app.libs.helpers.timestamps import as_utc_datetime, ohlc_query_window
from app.deps import get_current_user, get_db
from app.models.user import User
from app.schemas.ohlc import OhlcFeedOption

router = APIRouter(prefix="/ohlc", tags=["ohlc"])


class OhlcCsvImport(BaseModel):
    symbol: str
    timeframe: str
    csv_data: str


class OhlcTvBar(BaseModel):
    time: int
    open: float
    high: float
    low: float
    close: float
    volume: float | None = None
    vol_delta_open: float | None = None
    vol_delta_high: float | None = None
    vol_delta_low: float | None = None
    vol_delta_close: float | None = None
    open_interest: float | None = None


class OhlcClearResponse(BaseModel):
    deleted: int


@router.post("/import-csv")
def import_ohlc_csv(
    payload: OhlcCsvImport,
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_user),
):
    try:
        inserted = parse_ohlc_from_csv(
            db=db,
            csv_text=payload.csv_data,
            symbol=payload.symbol,
            timeframe=payload.timeframe,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"inserted": inserted}


@router.delete("/datafeed", response_model=OhlcClearResponse)
def clear_current_ohlc_datafeed(
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_user),
) -> OhlcClearResponse:
    deleted = clear_ohlc_datafeed(db)
    return OhlcClearResponse(deleted=deleted)


@router.get("/available", response_model=List[OhlcFeedOption])
def get_available_ohlc_feeds(
    db: Session = Depends(get_db),
) -> List[OhlcFeedOption]:
    return [
        OhlcFeedOption.model_validate(feed)
        for feed in list_available_ohlc_feeds(db)
    ]


@router.get("", response_model=List[OhlcTvBar])
def get_ohlc(
    entry_time: int,
    exit_time: int,
    symbol: str | None = None,
    ticker: str | None = None,
    timeframe: str = "5m",
    db: Session = Depends(get_db),
):
    chart_symbol = symbol or ticker
    if not chart_symbol:
        raise HTTPException(status_code=400, detail="A chart symbol is required")

    inst = get_chart_instrument(db, chart_symbol)
    if inst is None:
        raise HTTPException(status_code=404, detail="Instrument not found")

    try:
        start, end = ohlc_query_window(entry_time, exit_time)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    rows = (
        db.execute(
            select(OHLC)
            .where(
                and_(
                    OHLC.instrument_id == inst.id,
                    OHLC.timeframe == timeframe,
                    OHLC.timestamp >= start,
                    OHLC.timestamp <= end,
                )
            )
            .order_by(OHLC.timestamp)
        )
        .scalars()
        .all()
    )

    return [
        OhlcTvBar(
            time=int(as_utc_datetime(row.timestamp).timestamp()),
            open=row.open,
            high=row.high,
            low=row.low,
            close=row.close,
            volume=row.volume,
            vol_delta_open=row.vol_delta_open,
            vol_delta_high=row.vol_delta_high,
            vol_delta_low=row.vol_delta_low,
            vol_delta_close=row.vol_delta_close,
            open_interest=row.open_interest,
        )
        for row in rows
    ]
