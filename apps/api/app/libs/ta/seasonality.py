from __future__ import annotations

import pandas as pd
import yfinance as yf

from app.libs.ta.correlation import SYMBOL_TO_TICKER


def build_seasonality(symbol: str) -> dict:
    ticker = SYMBOL_TO_TICKER.get(symbol.upper())
    if not ticker:
        raise ValueError(f"Unsupported seasonal symbol: {symbol}")
    raw = yf.download(ticker, period="max", interval="1d", auto_adjust=False, progress=False)
    if raw is None or raw.empty:
        raise ValueError(f"No daily history available for {symbol}")
    close = raw["Close"]
    if isinstance(close, pd.DataFrame):
        close = close.iloc[:, 0]
    close.index = pd.to_datetime(close.index, utc=True)
    frame = pd.DataFrame({"close": close}).dropna()
    frame["year"] = frame.index.year
    frame["slot"] = frame.groupby("year").cumcount()
    complete = frame[frame["year"] < frame.index.year.max()].copy()
    current = frame[frame["year"] == frame.index.year.max()].copy()
    windows = [3, 5, 10, 15, 25, 30, 50]
    models = {}
    for years in windows:
        selected_years = sorted(complete["year"].unique())[-years:]
        models[str(years)] = _path(complete[complete["year"].isin(selected_years)])
    models["all"] = _path(complete)
    monthly = {}
    for key, years in [(str(year), year) for year in windows] + [("all", 0)]:
        subset = complete if years == 0 else complete[complete["year"].isin(sorted(complete["year"].unique())[-years:])]
        month_close = subset.groupby([subset.index.year, subset.index.month])["close"].agg(["first", "last"])
        month_close["return"] = (month_close["last"] / month_close["first"] - 1) * 100
        monthly[key] = [{"month": month, "average_return": round(float(values["return"].mean()), 3), "win_rate": round(float((values["return"] > 0).mean() * 100), 1), "samples": int(len(values))} for month, values in month_close.groupby(level=1)]
    return {
        "symbol": symbol.upper(), "ticker": ticker,
        "data_start": frame.index.min().date(), "data_end": frame.index.max().date(),
        "years_available": int(complete["year"].nunique()),
        "models": models, "monthly": monthly,
        "actual": [{"slot": int(row.slot), "date": row.Index.date(), "value": round((row.close / current.iloc[0].close - 1) * 100, 3)} for row in current.itertuples()],
    }


def _path(frame: pd.DataFrame) -> list[dict]:
    if frame.empty: return []
    normalized = frame.copy()
    normalized["value"] = normalized.groupby("year")["close"].transform(lambda series: (series / series.iloc[0] - 1) * 100)
    return [{"slot": int(slot), "value": round(float(value), 3)} for slot, value in normalized.groupby("slot")["value"].mean().items()]
