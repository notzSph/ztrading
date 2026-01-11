from __future__ import annotations

import io
from typing import Iterable

import pandas as pd
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.models.instrument import Instrument
from app.models.ohlc import OHLC
from app.libs.helpers.utils import EXCHANGE_MAP, ASSET_CLASS_MAP


def get_ticker_info(_ticker: str, _map: dict, _type: str = "") -> str:
    _ticker = _ticker.upper()
    for x, tickers in _map.items():
        if _ticker in tickers:
            return x
    return "Crypto" if _type == "Asset" else "Unknown Exchange"


def get_or_create_instrument(db: Session, symbol: str) -> Instrument:
    inst = (
        db.execute(select(Instrument).where(Instrument.symbol == symbol))
        .scalar_one_or_none()
    )
    if inst:
        return inst

    exchange = get_ticker_info(symbol, _map=EXCHANGE_MAP, _type="Exchange")
    asset_class = get_ticker_info(symbol, _map=ASSET_CLASS_MAP, _type="Asset")
    # TODO Add Name logic

    inst = Instrument(
        symbol=symbol,
        market=asset_class,
        exchange=exchange,
    )

    db.add(inst)
    db.flush()
    return inst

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

    ts = pd.to_datetime(df["Datetime"], utc=True)
    df["Timestamp"] = ts

    inserted = 0
    for _, row in df.iterrows():
        ohlc = OHLC(
            instrument_id=inst.id,
            timeframe=timeframe,              
            timestamp=row["Timestamp"],       
            open=float(row["Open"]),
            high=float(row["High"]),
            low=float(row["Low"]),
            close=float(row["Close"]),
        )
        db.add(ohlc)
        inserted += 1

    db.commit()
    return inserted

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

