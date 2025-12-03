# apps/api/app/services/ohlc_import.py

from __future__ import annotations

import io
from typing import Iterable

import pandas as pd
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.models.instrument import Instrument
from app.models.ohlc import OHLC
from app.services.instrument_meta import get_exchange, get_asset_class


def get_or_create_instrument(db: Session, symbol: str) -> Instrument:
    inst = (
        db.execute(select(Instrument).where(Instrument.symbol == symbol))
        .scalar_one_or_none()
    )
    if inst:
        return inst

    exchange = get_exchange(symbol)
    asset_class = get_asset_class(symbol)

    inst = Instrument(
        symbol=symbol,
        exchange=exchange,
        market=asset_class,     # or however you want to use this field
        asset_type=asset_class, # or "Future"/"FX"/etc if you prefer
    )

    db.add(inst)
    db.flush()
    return inst


def import_ohlc_from_csv(
    db: Session,
    csv_text: str,
    symbol: str,
    timeframe: str,   # "5m", "15m", "1h", purely a label here
) -> int:
    """
    Import OHLC rows as-is from CSV.

    IMPORTANT:
    - No resampling (freq=None behavior).
    - No asfreq(), no fillna(), no weekend/overnight smoothing.
    - We just parse the timestamp and store each row 1:1.
    """

    inst = get_or_create_instrument(db, symbol)

    buf = io.StringIO(csv_text)
    df = pd.read_csv(
        buf,
        dtype={
            "Datetime": str,
            "Open": float,
            "High": float,
            "Low": float,
            "Close": float,
        },
    )

    # ---- Timestamp handling ----
    # Adjust exactly to your feed’s format.
    # If the CSV Datetime is NY local without tz info:
    # ts = pd.to_datetime(df["Datetime"]).dt.tz_localize("America/New_York").dt.tz_convert("UTC")
    #
    # If it is already UTC / offset-aware, you can just:
    # ts = pd.to_datetime(df["Datetime"], utc=True)
    ts = pd.to_datetime(df["Datetime"], utc=True)
    df["timestamp"] = ts

    inserted = 0
    for _, row in df.iterrows():
        ohlc = OHLC(
            instrument_id=inst.id,
            timeframe=timeframe,              # stored as label only
            timestamp=row["timestamp"],       # real datetime with gaps preserved
            open=float(row["Open"]),
            high=float(row["High"]),
            low=float(row["Low"]),
            close=float(row["Close"]),
        )
        db.add(ohlc)
        inserted += 1

    db.commit()
    return inserted
