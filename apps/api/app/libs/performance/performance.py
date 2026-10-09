import logging
import pandas as pd
import numpy as np
from typing import Optional, Any, Dict, Union, IO

from app.libs.helpers.data import describe, slice_group, group_keys
from app.libs.performance.trade import get_avg_trade_duration, get_median_trade_duration
from app.libs.performance.returns import get_pnl_summary
from app.libs.performance.drawdown import get_drawdown_summary, get_runup_summary
from app.libs.performance.risk import get_risk_summary
from app.libs.performance.distributions import get_distributions_summary
from app.libs.performance.benchmarks import get_benchmarks_summary

from app.libs.helpers.tradelog import parse_trades_from_csv

logger = logging.getLogger("performance.compute")

def compute_performance(
    src: Union[str, IO[str], pd.DataFrame],
    by: Optional[str] = None,
    compact: bool = True
) -> Dict[str, Any]:
    # 1) Load
    if isinstance(src, pd.DataFrame):
        df = src.copy()
    else:
        df = parse_trades_from_csv(src)

    if df.empty:
        return {"error": "No trades after standardization."}

    # 2) Clean & enrich
    df['gross_pnl'] = pd.to_numeric(df.get('gross_pnl', 0), errors='coerce')
    df['net_pnl']   = pd.to_numeric(df['net_pnl'], errors='coerce')
    df['fees']      = pd.to_numeric(df.get('fees', 0), errors='coerce')
    df['swap']      = pd.to_numeric(df.get('swap', 0), errors='coerce')
    df = df.dropna(subset=['net_pnl'])
    df['duration'] = df['exit_time'] - df['entry_time']

    avg_dur = get_avg_trade_duration(df['duration'])
    med_dur = get_median_trade_duration(df['duration'])

    result: Dict[str, Any] = {}
    keys = group_keys(df, by)

    for grp in keys:
        # slice out each series
        gross_sub = slice_group(df, by, grp, 'gross_pnl').dropna()
        net_sub   = slice_group(df, by, grp, 'net_pnl').dropna()
        fees_sub  = slice_group(df, by, grp, 'fees').dropna()
        swap_sub  = slice_group(df, by, grp, 'swap').dropna()

        # 3) — **FIXED**: pass df, by, grp to match signature
        stats = get_pnl_summary(
            gross_sub,
            fees_sub,
            swap_sub,
            net_sub,
            df,        # ← this was missing
            by,
            grp
        )

        # drawdown & risk
        equity   = net_sub.cumsum()
        dd_series = equity.cummax() - equity
        stats.update(get_drawdown_summary(equity, dd_series, net_sub.sum()))
        stats.update(get_runup_summary(equity))
        stats.update(get_risk_summary(net_sub, dd_series, net_sub.sum()))

        # durations
        stats["Avg Trade Duration"]    = avg_dur
        stats["Median Trade Duration"] = med_dur

        # distributions
        stats.update(get_distributions_summary(net_sub, equity))

        # optional per-position breakdown
        if not compact and "type" in df.columns:
            for pos in df["type"].unique():
                mask = (
                    (df["type"] == pos)
                    if grp == "All"
                    else ((df[by] == grp) & (df["type"] == pos))
                )
                sub_df = df.loc[mask]
                pos_pnl  = sub_df['net_pnl'].dropna()
                pos_fees = sub_df.get('fees', pd.Series()).dropna()
                pos_swap = sub_df.get('swap', pd.Series()).dropna()

                pos_stats = get_pnl_summary(
                    sub_df['gross_pnl'].dropna(),
                    pos_fees,
                    pos_swap,
                    pos_pnl,
                    df,        # still passing the full df
                    by,
                    grp
                )
                # add drawdown/risk for the position
                pos_eq  = pos_pnl.cumsum()
                pos_dd  = pos_eq.cummax() - pos_eq
                pos_stats.update(get_drawdown_summary(pos_eq, pos_dd, pos_pnl.sum()))
                pos_stats.update(get_runup_summary(pos_eq))
                pos_stats.update(get_risk_summary(pos_pnl, pos_dd, pos_pnl.sum()))

                stats[f"{pos}_Stats"] = pos_stats

        result[str(grp)] = stats

    return result
