import io
import math
import logging
import pandas as pd
import numpy as np
from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session, selectinload
from datetime import datetime, date


from app.deps import get_current_user, get_db
from app.libs.helpers.users import apply_trade_scope
from app.models.user import User
from app.models.trade import Trade
from app.libs.helpers.data import describe, slice_group, group_keys
from app.libs.performance.performance import compute_performance
from app.libs.performance.trade import (
    add_duration_bucket_column,
    get_avg_trade_duration,
    get_median_trade_duration,
)
from app.libs.performance.returns import get_pnl_summary, get_equity_curve
from app.libs.performance.drawdown import get_drawdown_summary
from app.libs.performance.risk import get_risk_summary
from app.libs.performance.distributions import get_distributions_summary
from app.libs.performance.benchmarks import get_benchmarks_summary
from app.schemas.performance import PerfRequest, MAX_TRADES



router = APIRouter(tags=["performance"])
logger = logging.getLogger("api.performance")

def _sanitize(obj):
    if isinstance(obj, dict):
        return {str(k): _sanitize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_sanitize(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)

    if isinstance(obj, (np.floating,)):
        v = float(obj)
        return None if (math.isnan(v) or math.isinf(v)) else v

    if isinstance(obj, float):
        return None if (math.isnan(obj) or math.isinf(obj)) else obj

    if obj is pd.NaT:
        return None
   
    if isinstance(obj, (pd.Timestamp, datetime, date)):
        return obj.isoformat()

    return obj
@router.post("/performance")
async def performance_endpoint(
    req: PerfRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    by = req.by
    compact = req.compact
    trades_query = (
        db.query(Trade)
        .options(
            selectinload(Trade.instrument),
            selectinload(Trade.account_ref),
        )
    )
    trades_query, scope = apply_trade_scope(
        db,
        trades_query,
        current_user=current_user,
        selected_user_id=req.user_id,
    )
    trades = trades_query.all()

    # 2) If no trades => return empty performance
    if not trades:
        return {"performance": {}}

    # 3) Convert DB rows to DF (map to what your analytics expects)
    rows = []

    for t in trades:
        rows.append({
            "net_pnl": t.net_pnl,
            "gross_pnl": getattr(t, "gross_pnl", 0),
            "fees": getattr(t, "fees", 0),
            "swap": getattr(t, "swap", 0),
            "entry_time": t.entry_time,
            "exit_time": t.exit_time,
            "type": getattr(t, "type", None),
            "account": getattr(t, "account", None),
            # `ticker` keeps the stored trade/import identifier,
            # while `symbol` is the canonical instrument/chart root.
            "market": getattr(t, "market", None),
            "ticker": getattr(t, "ticker", None),
            "symbol": getattr(t, "symbol", None),
        })

    df_src = pd.DataFrame(rows)
    df_src["dayofweek"] = df_src["entry_time"].dt.day_name()
    df_src["month"] = df_src["entry_time"].dt.strftime("%B")
    df_src["hour"] = df_src["entry_time"].dt.hour
    if by == "duration_bucket":
        df_src = add_duration_bucket_column(df_src)

    if df_src.empty:
        return {"performance": {}}

    # 3) Validate grouping key before compute
    if by and by != "All" and by not in df_src.columns:
        raise HTTPException(status_code=400, detail=f"Invalid 'by' field: {by}")

    try:
        raw = await run_in_threadpool(compute_performance, df_src, by, compact)
    except Exception:
        logger.exception(
            "Compute failed current_user_id=%s scope_mode=%s active_organization_id=%s selected_user_id=%s",
            current_user.id,
            scope.mode,
            scope.active_organization_id,
            scope.selected_user_id,
        )
        raise HTTPException(status_code=500, detail="Could not compute performance")

    for grp, stats in raw.items():
        df_group = df_src  # ✅ always defined

        if by and by != "All" and grp != "All":
            # ensure column exists
            if by not in df_src.columns:
                raise HTTPException(status_code=400, detail=f"Invalid 'by' field: {by}")

            # handle NaNs in grouping col (recommended)
            if pd.api.types.is_numeric_dtype(df_src[by]):
                series = df_src[by].fillna(0)
            else:
                series = df_src[by].fillna("Unknown")

            # compare against normalized series
            df_group = df_src[series == grp]

        stats["equity_curve"] = get_equity_curve(df_group, by, grp)

        if not compact and "type" in df_group.columns:
            for pos in df_group["type"].dropna().unique():
                key = f"{str(pos).capitalize()}_Stats"
                if key in stats and isinstance(stats[key], dict):
                    stats[key]["equity_curve"] = get_equity_curve(df_group, "type", pos)


    return {"performance": _sanitize(raw)}
