from __future__ import annotations

import math
import numpy as np
import pandas as pd
import yfinance as yf

SYMBOL_TO_TICKER: dict[str, str] = {
    # FX (your current set)
    "EU": "EURUSD=X",
    "GU": "GBPUSD=X",
    "AU": "AUDUSD=X",
    "UJ": "USDJPY=X",
    "UCAD": "USDCAD=X",
    "UCHF": "USDCHF=X",
    "DX": "DX-Y.NYB",

    # Indices (spot)
    "SPX": "^GSPC",
    "NDX": "^NDX",
    "FTSE": "^FTSE",
    "DAX": "^GDAXI",
    "N225": "^N225",
    "VIX": "^VIX",

    # Index futures
    "ES": "ES=F",
    "NQ": "NQ=F",
    "YM": "YM=F",
    "RTY": "RTY=F",

    # Commodities futures
    "CL": "CL=F",
    "BZ": "BZ=F",
    "GC": "GC=F",
    "SI": "SI=F",
    "HG": "HG=F",
    "NG": "NG=F",
}

TIMEFRAME_TO_INTERVAL: dict[str, str] = {
    "M15": "15m",
    "H1": "60m",   # yfinance supports 60m
    "H4": "4h",
    "D1": "1d",
}

def _period_from_lookback(interval: str, lookback_bars: int) -> str:
    """
    Convert bars+interval into a yfinance period string with buffer.
    yfinance accepts 'Nd' for many intervals (up to practical limits).
    """
    # approximate minutes per bar
    if interval.endswith("m"):
        minutes = int(interval[:-1])
        days = (lookback_bars * minutes) / (60 * 24)
    elif interval.endswith("h"):
        hours = int(interval[:-1])
        days = (lookback_bars * hours) / 24
    elif interval == "1d":
        days = lookback_bars
    else:
        # fallback
        days = max(30, lookback_bars)

    days = int(math.ceil(days + 5))  # buffer
    # yfinance periods like "730d" generally work; beyond that use years.
    if days <= 730:
        return f"{days}d"
    if days <= 3650:
        return "10y"
    return "max"

def fetch_close_wide(pairs: list[str], timeframe: str, lookback_bars: int) -> tuple[pd.DataFrame, list[str]]:
    interval = TIMEFRAME_TO_INTERVAL.get(timeframe)
    if not interval:
        raise ValueError(f"Unsupported timeframe: {timeframe}")

    tickers = []
    kept_pairs = []
    for p in pairs:
        t = SYMBOL_TO_TICKER.get(p)
        if t:
            tickers.append(t)
            kept_pairs.append(p)

    if len(tickers) < 2:
        raise ValueError("Need at least 2 valid pairs")

    period = _period_from_lookback(interval, lookback_bars)

    df = yf.download(
        tickers=" ".join(tickers),
        period=period,
        interval=interval,
        auto_adjust=False,
        group_by="column",
        threads=True,
        progress=False,
    )

    if df is None or df.empty:
        return pd.DataFrame(), kept_pairs

    # yfinance returns:
    # - single ticker: columns like ["Open","High","Low","Close",...]
    # - multi ticker: columns MultiIndex: (Field, Ticker)
    if isinstance(df.columns, pd.MultiIndex):
        close = df["Close"].copy()
        # close columns are tickers; rename to pair codes
        ticker_to_pair = {SYMBOL_TO_TICKER[p]: p for p in kept_pairs}
        close = close.rename(columns=ticker_to_pair)
    else:
        # single ticker case (shouldn’t happen because min_length=2), but handle anyway
        close = df[["Close"]].rename(columns={"Close": kept_pairs[0]})

    close.index = pd.to_datetime(close.index, utc=True)

    # Align by intersection: drop rows with any missing
    close = close.dropna(how="any")

    # Trim to lookback_bars from the end if we fetched extra
    if close.shape[0] > lookback_bars:
        close = close.iloc[-lookback_bars:]

    return close, kept_pairs

def corr_matrix(close: pd.DataFrame, series: str, method: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    if close.empty or close.shape[0] < 3:
        return close, pd.DataFrame()

    df = close.copy()

    if series == "pct_return":
        df = df.pct_change().dropna()
    elif series == "log_return":
        df = np.log(df).diff().dropna()
    else:
        df = df.dropna()

    c = df.corr(method=method)
    return df, c