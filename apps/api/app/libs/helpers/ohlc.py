from __future__ import annotations

import io
import logging
from datetime import datetime

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.instrument import Instrument
from app.models.ohlc import OHLC
from app.libs.helpers.instruments import (
    get_chart_instrument,
    get_or_create_chart_instrument,
)
from app.libs.helpers.timestamps import parse_ohlc_timestamp


OHLC_REQUIRED_COLUMNS = {"timestamp", "open", "high", "low", "close"}
OHLC_OPTIONAL_COLUMNS = {
    "volume", "vol_delta_open", "vol_delta_high", "vol_delta_low",
    "vol_delta_close", "open_interest",
}
OHLC_COLUMN_ALIASES = {
    "unix": "timestamp",
    "unix timestamp": "timestamp",
    "o": "open",
    "h": "high",
    "l": "low",
    "c": "close",
    "vol": "volume",
    "delta open": "vol_delta_open",
    "delta high": "vol_delta_high",
    "delta low": "vol_delta_low",
    "delta close": "vol_delta_close",
    "open interest": "open_interest",
}
OHLC_IMPORT_CHUNK_SIZE = 10_000
logger = logging.getLogger("api.ohlc_import")


def _normalize_ohlc_chunk(df: pd.DataFrame) -> pd.DataFrame:
    df.columns = [str(column).strip().lower() for column in df.columns]
    if "datetime" in df.columns and "timestamp" not in df.columns:
        df = df.rename(columns={"datetime": "timestamp"})
    mapped_columns = [OHLC_COLUMN_ALIASES.get(column, column) for column in df.columns]
    duplicates = sorted({column for column in mapped_columns if mapped_columns.count(column) > 1})
    if duplicates:
        raise ValueError(f"CSV contains duplicate mapped columns: {', '.join(duplicates)}")
    df.columns = mapped_columns
    missing = OHLC_REQUIRED_COLUMNS - set(df.columns)
    if missing:
        raise ValueError(f"CSV is missing required columns: {', '.join(sorted(missing))}")

    # Normalize each source value exactly once. Numeric feeds may use Unix seconds
    # or milliseconds; textual timestamps need an explicit offset or Z suffix.
    # Rejecting timezone-naive text avoids silently applying a server-local offset.
    df["timestamp"] = df["timestamp"].map(parse_ohlc_timestamp)

    numeric_columns = (OHLC_REQUIRED_COLUMNS - {"timestamp"}) | (OHLC_OPTIONAL_COLUMNS & set(df.columns))
    for column in numeric_columns:
        df[column] = pd.to_numeric(df[column], errors="coerce")
    if df[list(OHLC_REQUIRED_COLUMNS - {"timestamp"})].isna().any().any():
        raise ValueError("CSV contains invalid OHLC values")
    return df

# PARSE OHLC FROM CSV
def parse_ohlc_from_csv(
    db: Session,
    csv_text: str,
    symbol: str,
    timeframe: str,  
) -> int:
    """
    Import OHLC rows as-is from CSV.

    IMPORTANT:
    - No resampling (freq=None behavior).
    - No asfreq(), no fillna(), no weekend/overnight smoothing.
    - We just parse the timestamp and store each row 1:1.
    """

    inst = get_or_create_chart_instrument(db, symbol)

    inserted = 0
    # Chunking limits dataframe and ORM memory. bulk_insert_mappings avoids creating
    # one Python ORM object per bar, which matters at seven-figure row counts.
    for chunk in pd.read_csv(io.StringIO(csv_text), chunksize=OHLC_IMPORT_CHUNK_SIZE):
        df = _normalize_ohlc_chunk(chunk)
        rows = []
        for row in df.to_dict(orient="records"):
            rows.append(
                {
                    "instrument_id": inst.id,
                    "timeframe": timeframe,
                    "timestamp": row["timestamp"],
                    "open": float(row["open"]), "high": float(row["high"]),
                    "low": float(row["low"]), "close": float(row["close"]),
                    **{
                        column: (float(row[column]) if column in row and pd.notna(row[column]) else None)
                        for column in OHLC_OPTIONAL_COLUMNS
                    },
                }
            )
        db.bulk_insert_mappings(OHLC, rows)
        db.commit()
        inserted += len(rows)
        if inserted % 100_000 == 0:
            logger.info("OHLC import progress symbol=%s timeframe=%s inserted=%s", symbol, timeframe, inserted)
    return inserted


def clear_ohlc_datafeed(db: Session) -> int:
    """Delete imported OHLC bars without touching instruments or trading data."""
    deleted_count = db.query(OHLC).delete(synchronize_session=False)
    db.commit()
    return deleted_count


def list_available_ohlc_feeds(db: Session) -> list[dict[str, object]]:
    """
    Return the stored chart-feed combinations currently available for analytics.

    OHLC imports are written against chart/root instruments, so this list mirrors
    the DB-backed feed combinations that the XOTX route can safely query.
    """

    rows = db.execute(
        select(
            Instrument.symbol.label("symbol"),
            OHLC.timeframe.label("timeframe"),
            func.count(OHLC.id).label("bars"),
            func.min(OHLC.timestamp).label("first_bar"),
            func.max(OHLC.timestamp).label("last_bar"),
        )
        .join(Instrument, Instrument.id == OHLC.instrument_id)
        .where(Instrument.ticker.is_(None))
        .group_by(Instrument.symbol, OHLC.timeframe)
        .order_by(Instrument.symbol.asc(), OHLC.timeframe.asc())
    ).all()

    return [
        {
            "symbol": row.symbol,
            "timeframe": row.timeframe,
            "bars": int(row.bars),
            "first_bar": row.first_bar,
            "last_bar": row.last_bar,
        }
        for row in rows
    ]


def get_ohlc_frame(
    db: Session,
    *,
    symbol: str,
    timeframe: str = "5m",
    start: datetime | None = None,
    end: datetime | None = None,
    max_rows: int | None = None,
) -> pd.DataFrame:
    """
    Load stored OHLC bars into a pandas DataFrame for analytics helpers.

    The returned frame keeps the zQuant OHLC column names so the TA port can
    reuse the verified math without extra renaming.
    """

    inst = get_chart_instrument(db, symbol)
    if inst is None:
        return pd.DataFrame(columns=["Open", "High", "Low", "Close"])

    stmt = select(OHLC).where(
        OHLC.instrument_id == inst.id,
        OHLC.timeframe == timeframe,
    )
    if start is not None:
        stmt = stmt.where(OHLC.timestamp >= start)
    if end is not None:
        stmt = stmt.where(OHLC.timestamp <= end)

    stmt = stmt.order_by(OHLC.timestamp)
    if max_rows is not None:
        if max_rows < 1:
            raise ValueError("max_rows must be at least 1")
        stmt = stmt.limit(max_rows + 1)

    rows = db.execute(stmt).scalars().all()
    if not rows:
        return pd.DataFrame(columns=["Open", "High", "Low", "Close"])

    df = pd.DataFrame(
        {
            "Datetime": [row.timestamp for row in rows],
            "Open": [row.open for row in rows],
            "High": [row.high for row in rows],
            "Low": [row.low for row in rows],
            "Close": [row.close for row in rows],
            "Volume": [row.volume for row in rows],
            "VolDeltaOpen": [row.vol_delta_open for row in rows],
            "VolDeltaHigh": [row.vol_delta_high for row in rows],
            "VolDeltaLow": [row.vol_delta_low for row in rows],
            "VolDeltaClose": [row.vol_delta_close for row in rows],
            "OpenInterest": [row.open_interest for row in rows],
        }
    )
    df["Datetime"] = pd.to_datetime(df["Datetime"], utc=True)
    df.set_index("Datetime", inplace=True)
    return df

def get_htf_datafeed(_df, _tf="1h"):
    """
    Calculate the high timeframe (HTF) statistics for a given DataFrame.
    Args:
        _df (DataFrame): DataFrame containing the relevant data
        _tf (str): Timeframe for resampling (e.g., '1h', '1d', etc.)
    Returns:
        _stats_df (DataFrame): A DataFrame with the calculated statistics.
    """
    _ohlc = _df.resample(_tf).agg({
        'Open'  : 'first',
        'High'  : 'max',
        'Low'   : 'min',
        'Close' : 'last'
    })

    _pct = pd.DataFrame({
        'pctOpen' : 0.0,
        'pctHigh' : (_ohlc['High'] - _ohlc['Open']) / _ohlc['Open'] * 100, 
        'pctLow'  : (_ohlc['Low'] - _ohlc['Open']) / _ohlc['Open'] * 100, 
        'pctClose': (_ohlc['Close'] - _ohlc['Open']) / _ohlc['Open'] * 100,
    }, index=_ohlc.index)

    _tHigh  = _df['High'].resample(_tf).apply(lambda x: x.index[x.values.argmax()] - x.index[0] if len(x) else pd.NaT)
    _tLow   = _df['Low'].resample(_tf).apply(lambda x: x.index[x.values.argmin()] - x.index[0] if len(x) else pd.NaT)
    _tClose = _df['Close'].resample(_tf).apply(lambda x: x.index[-1]              - x.index[0] if len(x) else pd.NaT)


    _times = pd.concat([
            pd.Series(pd.Timedelta(0), index=_ohlc.index, name='tOpen'),
            _tHigh.rename('tHigh'),
            _tLow.rename('tLow'),
            _tClose.rename('tClose')
        ], axis=1)

    _close_type = (_ohlc['Close'] > _ohlc['Open']).astype(int).rename('xClose')

    _stats_df = pd.concat([_pct, _times, _close_type], axis=1).dropna()

    return _stats_df 
