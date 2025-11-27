from __future__ import annotations

import math
from datetime import date, datetime
from typing import Any

import numpy as np
import pandas as pd

from app.libs.helpers.instruments import extract_product_symbol
from app.libs.performance.performance import compute_performance
from app.libs.performance.returns import get_equity_curve
from app.models.trade import Trade


def sanitize_overview_payload(obj: Any):
    if isinstance(obj, dict):
        return {str(k): sanitize_overview_payload(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [sanitize_overview_payload(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating,)):
        value = float(obj)
        return None if (math.isnan(value) or math.isinf(value)) else value
    if isinstance(obj, float):
        return None if (math.isnan(obj) or math.isinf(obj)) else obj
    if obj is pd.NaT:
        return None
    if isinstance(obj, (pd.Timestamp, datetime, date)):
        return obj.isoformat()
    return obj


def build_trade_frame(trades: list[Trade]) -> pd.DataFrame:
    rows = []
    for trade in trades:
        rows.append(
            {
                "net_pnl": trade.net_pnl,
                "gross_pnl": getattr(trade, "gross_pnl", 0),
                "fees": getattr(trade, "fees", 0),
                "swap": getattr(trade, "swap", 0),
                "entry_time": trade.entry_time,
                "exit_time": trade.exit_time,
                "type": getattr(trade, "type", None),
                "account": getattr(trade, "account", None),
                "market": getattr(trade, "market", None),
                "ticker": getattr(trade, "ticker", None),
                "symbol": getattr(trade, "symbol", None)
                or extract_product_symbol(getattr(trade, "ticker", None)),
            }
        )

    df = pd.DataFrame(rows)
    if df.empty:
        return df

    df["dayofweek"] = df["entry_time"].dt.day_name()
    df["month"] = df["entry_time"].dt.strftime("%B")
    df["hour"] = df["entry_time"].dt.hour
    return df


def compute_trade_overview(
    trades: list[Trade],
    *,
    include_timing: bool,
) -> tuple[dict[str, object], list[dict[str, object]], dict[str, dict[str, dict[str, object]]]]:
    performance_summary: dict[str, object] = {}
    equity_curve: list[dict[str, object]] = []
    timing: dict[str, dict[str, dict[str, object]]] = {}

    if not trades:
        return performance_summary, equity_curve, timing

    df = build_trade_frame(trades)
    summary = compute_performance(df, compact=True)
    performance_summary = summary.get("All", {}) if isinstance(summary, dict) else {}
    equity_curve = get_equity_curve(df)

    if include_timing:
        timing = {
            "hour": compute_performance(df, by="hour", compact=True),
            "dayofweek": compute_performance(df, by="dayofweek", compact=True),
            "month": compute_performance(df, by="month", compact=True),
        }

    return performance_summary, equity_curve, timing
