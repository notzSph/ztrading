import io
import math
import logging
from decimal import Decimal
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
from app.schemas.performance import (
    MAX_TRADES,
    PerfRequest,
    PerformanceAnalysisResponse,
    PerformanceDrilldownRequest,
    PerformanceDrilldownResponse,
    PerformanceTradeIdentity,
)



router = APIRouter(tags=["performance"])
logger = logging.getLogger("api.performance")

_DIRECT_MEMBERSHIP_DEFINITIONS = {
    "Gross PnL": ("finite_gross_pnl", "trades with a finite stored gross PnL; their exact stored values sum to the displayed gross-PnL population"),
    "Fees": ("finite_fees", "trades with a finite stored fee value; their exact stored values sum to the displayed fee population"),
    "Swap": ("finite_swap", "trades with a finite stored swap value; their exact stored values sum to the displayed swap population"),
    "Net PnL": ("finite_net_pnl", "trades with a finite stored net PnL; their exact stored values sum to the displayed net-PnL population"),
    "Won Trades": ("positive_net_pnl", "trades whose finite net PnL is strictly greater than zero"),
    "Lost Trades": ("non_positive_net_pnl", "trades whose finite net PnL is less than or equal to zero, matching the existing performance definition"),
    "Total Trades": ("finite_net_pnl", "all trades with finite net PnL used by the performance calculation"),
    "Win Rate (%)": ("finite_net_pnl", "all finite-net-PnL denominator trades; winners are the strict-positive subset"),
    "Avg Win": ("positive_net_pnl", "strict-positive net-PnL trades averaged by the displayed metric"),
    "Avg Loss": ("non_positive_net_pnl", "non-positive net-PnL trades averaged by the displayed metric"),
    "Max Win": ("maximum_positive_net_pnl", "strict-positive trades tied at the maximum net PnL"),
    "Max Loss": ("minimum_non_positive_net_pnl", "non-positive trades tied at the minimum net PnL"),
    "Profit Factor": ("finite_net_pnl", "all finite-net-PnL trades; the metric divides positive PnL by the absolute non-positive PnL sum"),
    "Expectancy": ("finite_net_pnl", "all finite-net-PnL trades used by win rate and conditional win/loss averages"),
    "Mean": ("finite_net_pnl", "all finite net-PnL observations in the displayed distribution"),
    "Std": ("finite_net_pnl", "all finite net-PnL observations in the displayed distribution"),
    "Median": ("finite_net_pnl", "all finite net-PnL observations in the displayed distribution"),
    "skewness": ("finite_net_pnl", "all finite net-PnL observations in the displayed distribution"),
    "kurtosis_excess": ("finite_net_pnl", "all finite net-PnL observations in the displayed distribution"),
    "VaR": ("finite_net_pnl", "all finite net-PnL observations used for the empirical lower quantile"),
    "CVaR": ("finite_net_pnl", "all finite net-PnL observations defining the empirical lower-tail threshold and tail mean"),
    "tail_ratio": ("finite_net_pnl", "all finite net-PnL observations defining the upper and lower empirical quantiles"),
}

_DRILLDOWN_OMISSIONS = [
    "Drawdown, recovery, ulcer, and risk-ratio metrics have no unique per-trade attribution; no contributor membership is exposed for them.",
    "Duration metrics are descriptive holding-time aggregates and are intentionally not presented as PnL attribution.",
]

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


def _scoped_trades(db: Session, current_user: User, user_id: int | None):
    query = db.query(Trade).options(
        selectinload(Trade.instrument),
        selectinload(Trade.account_ref),
    )
    query, scope = apply_trade_scope(
        db,
        query,
        current_user=current_user,
        selected_user_id=user_id,
    )
    trades = query.order_by(Trade.entry_time.asc(), Trade.pk.asc()).limit(MAX_TRADES + 1).all()
    if len(trades) > MAX_TRADES:
        raise HTTPException(status_code=413, detail=f"Performance scope exceeds the {MAX_TRADES} trade limit")
    return trades, scope


def _performance_frame(trades: list[Trade]) -> pd.DataFrame:
    columns = [
        "pk", "trade_id", "account_id", "net_pnl", "gross_pnl", "fees", "swap",
        "net_pnl_exact", "gross_pnl_exact", "fees_exact", "swap_exact",
        "realized_r",
        "entry_time", "exit_time", "type", "account", "market", "ticker", "symbol", "quantity",
        "dayofweek", "month", "hour",
    ]
    rows = []
    for trade in trades:
        rows.append({
            "pk": trade.pk,
            "trade_id": trade.id,
            "account_id": trade.account_id,
            "net_pnl": trade.net_pnl,
            "gross_pnl": getattr(trade, "gross_pnl", 0),
            "fees": getattr(trade, "fees", 0),
            "swap": getattr(trade, "swap", 0),
            "realized_r": getattr(trade, "realized_r", None),
            "net_pnl_exact": None if trade.net_pnl is None else format(trade.net_pnl, "f"),
            "gross_pnl_exact": None if trade.gross_pnl is None else format(trade.gross_pnl, "f"),
            "fees_exact": None if trade.fees is None else format(trade.fees, "f"),
            "swap_exact": None if trade.swap is None else format(trade.swap, "f"),
            "entry_time": trade.entry_time,
            "exit_time": trade.exit_time,
            "type": getattr(trade, "type", None),
            "account": getattr(trade, "account", None),
            "market": getattr(trade, "market", None),
            "ticker": getattr(trade, "ticker", None),
            "symbol": getattr(trade, "symbol", None),
            "quantity": getattr(trade, "quantity", None),
        })
    frame = pd.DataFrame(rows, columns=columns)
    if frame.empty:
        return frame
    frame["dayofweek"] = frame["entry_time"].dt.day_name()
    frame["month"] = frame["entry_time"].dt.strftime("%B")
    frame["hour"] = frame["entry_time"].dt.hour
    # Realized P&L chronology is exit-first. Stable identity tie-breakers keep
    # equal-time, equal-value trades distinct and deterministic.
    return frame.sort_values(
        ["exit_time", "entry_time", "pk"],
        kind="stable",
    ).reset_index(drop=True)


def _group_frame(frame: pd.DataFrame, by: str | None, group: str) -> pd.DataFrame:
    if not by or by == "All":
        return frame
    if by == "duration_bucket" and "duration_bucket" not in frame:
        frame = add_duration_bucket_column(frame)
    if by not in frame:
        raise HTTPException(status_code=400, detail=f"Invalid 'by' field: {by}")
    series = frame[by]
    return frame.loc[series.notna() & series.astype(str).eq(group)].copy()


def _metric_contributors(frame: pd.DataFrame, metric: str) -> tuple[pd.DataFrame, int]:
    if frame.empty:
        return frame, 0
    numeric_net = pd.to_numeric(frame.get("net_pnl"), errors="coerce")
    finite_net = pd.Series(np.isfinite(numeric_net.to_numpy(dtype=float, na_value=np.nan)), index=frame.index)
    denominator_count = int(finite_net.sum())
    if metric in {"Gross PnL", "Fees", "Swap"}:
        column = {"Gross PnL": "gross_pnl", "Fees": "fees", "Swap": "swap"}[metric]
        numeric = pd.to_numeric(frame.get(column), errors="coerce")
        finite_component = pd.Series(np.isfinite(numeric.to_numpy(dtype=float, na_value=np.nan)), index=frame.index)
        mask = finite_net & finite_component
        return frame.loc[mask], int(mask.sum())
    if metric in {"Won Trades", "Avg Win"}:
        return frame.loc[finite_net & numeric_net.gt(0)], denominator_count
    if metric in {"Lost Trades", "Avg Loss"}:
        return frame.loc[finite_net & numeric_net.le(0)], denominator_count
    if metric == "Max Win":
        eligible = frame.loc[finite_net & numeric_net.gt(0)]
        if eligible.empty:
            return eligible, denominator_count
        maximum = pd.to_numeric(eligible["net_pnl"], errors="coerce").max()
        return eligible.loc[pd.to_numeric(eligible["net_pnl"], errors="coerce").eq(maximum)], denominator_count
    if metric == "Max Loss":
        eligible = frame.loc[finite_net & numeric_net.le(0)]
        if eligible.empty:
            return eligible, denominator_count
        minimum = pd.to_numeric(eligible["net_pnl"], errors="coerce").min()
        return eligible.loc[pd.to_numeric(eligible["net_pnl"], errors="coerce").eq(minimum)], denominator_count
    return frame.loc[finite_net], denominator_count


def _exact_additive_total(frame: pd.DataFrame, metric: str) -> Decimal | None:
    column = {
        "Gross PnL": "gross_pnl_exact",
        "Fees": "fees_exact",
        "Swap": "swap_exact",
        "Net PnL": "net_pnl_exact",
    }.get(metric)
    if column is None:
        return None
    if column not in frame:
        return Decimal("0")
    return sum((Decimal(value) for value in frame[column].dropna()), Decimal("0"))


@router.post("/performance", response_model=PerformanceAnalysisResponse)
async def performance_endpoint(
    req: PerfRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    by = req.by
    compact = req.compact
    trades, scope = _scoped_trades(db, current_user, req.user_id)

    # 2) If no trades => return empty performance
    if not trades:
        return {"performance": {}}

    # 3) Convert DB rows to DF (map to what your analytics expects)
    df_src = _performance_frame(trades)
    if req.trade_type:
        requested_type = req.trade_type.strip().lower()
        df_src = df_src.loc[
            df_src["type"].map(lambda value: getattr(value, "value", value)).astype(str).str.lower().eq(requested_type)
        ].copy()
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
        df_group = _group_frame(df_src, by, grp)
        stats["equity_curve"] = get_equity_curve(df_group, None, "All")

        if not compact and "type" in df_group.columns:
            for pos in df_group["type"].dropna().unique():
                key = f"{str(pos).capitalize()}_Stats"
                if key in stats and isinstance(stats[key], dict):
                    stats[key]["equity_curve"] = get_equity_curve(df_group, "type", pos)


    return {"performance": _sanitize(raw)}


@router.post("/performance/drilldown", response_model=PerformanceDrilldownResponse)
def performance_drilldown(
    req: PerformanceDrilldownRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PerformanceDrilldownResponse:
    """Return a bounded, owner-authorized source-trade selection for one metric."""
    trades, scope = _scoped_trades(db, current_user, req.user_id)
    frame = _performance_frame(trades)
    scoped = _group_frame(frame, req.by, req.group)
    contributors, denominator_count = _metric_contributors(scoped, req.metric)
    membership, definition = _DIRECT_MEMBERSHIP_DEFINITIONS[req.metric]
    contributors = contributors.sort_values(["entry_time", "pk"], kind="stable")
    eligible_identity = contributors.loc[contributors["account_id"].notna()]
    returned = eligible_identity.iloc[:req.limit]
    members = [
        PerformanceTradeIdentity(
            pk=int(row.pk),
            account_id=int(row.account_id),
            trade_id=str(row.trade_id),
        )
        for row in returned.itertuples()
    ]
    identity_omissions = []
    missing_account_identity = len(contributors) - len(eligible_identity)
    if missing_account_identity:
        identity_omissions.append(
            f"{missing_account_identity} legacy contributor(s) without an account identity cannot be opened in the scoped tradelog."
        )
    return PerformanceDrilldownResponse(
        metric=req.metric,
        by=req.by,
        group=req.group,
        scope_mode=scope.mode,
        definition=definition,
        membership=membership,
        denominator_count=denominator_count,
        contributors_count=len(contributors),
        contributors_returned=len(members),
        truncated=len(eligible_identity) > len(members),
        exact_additive_total=_exact_additive_total(contributors, req.metric),
        exact_additive_unit="native_pnl" if req.metric in {"Gross PnL", "Fees", "Swap", "Net PnL"} else None,
        members=members,
        omissions=[*_DRILLDOWN_OMISSIONS, *identity_omissions],
    )
