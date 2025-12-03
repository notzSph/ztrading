# apps/api/app/api/v1/routes_ohlc.py

from typing import List
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import select, and_

from app.models.instrument import Instrument
from app.models.ohlc import OHLC
from app.services.ohlc_import import import_ohlc_from_csv
from app.deps import get_db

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


@router.post("/import-csv")
def import_ohlc_csv(payload: OhlcCsvImport, db: Session = Depends(get_db)):
    inserted = import_ohlc_from_csv(
        db=db,
        csv_text=payload.csv_data,
        symbol=payload.symbol,
        timeframe=payload.timeframe,
    )
    return {"inserted": inserted}


@router.get("", response_model=List[OhlcTvBar])
def get_ohlc(
    ticker: str,
    entry_time: int,
    exit_time: int,
    timeframe: str = "5m",
    db: Session = Depends(get_db),
):
    inst = (
        db.execute(select(Instrument).where(Instrument.symbol == ticker))
        .scalar_one_or_none()
    )
    if inst is None:
        raise HTTPException(status_code=404, detail="Instrument not found")

    entry_dt = datetime.fromtimestamp(entry_time, tz=timezone.utc)
    exit_dt = datetime.fromtimestamp(exit_time, tz=timezone.utc)

    start = entry_dt - timedelta(weeks=8)
    end = exit_dt + timedelta(weeks=8)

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
            time=int(row.timestamp.astimezone(timezone.utc).timestamp()),
            open=row.open,
            high=row.high,
            low=row.low,
            close=row.close,
        )
        for row in rows
    ]
