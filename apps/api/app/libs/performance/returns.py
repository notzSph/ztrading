import sys
import os
import logging
import pandas as pd
import numpy as np

from typing import Optional, Any, Dict, Union, IO
from app.libs.helpers.data import describe 
from app.libs.helpers.tradelog import parse_trades_from_csv

logger = logging.getLogger("performance.compute")

# GET WIN RATE
def get_win_rate(_n, _wins_count):
    """
    Fraction of trades with positive P&L.

    Args:
        _n (int): Total number of trades.
        _wins_count (int): Number of winning trades.

    Returns:
        _win_rate (float): Percentage of winning trades (0-100).
    """
    _win_rate = round(_wins_count / _n * 100, 2) if _n > 0 else 0.0 
    
    return _win_rate

# GET AVG WIN
def get_avg_win(_wins):

    """
    Average profit per winning trade.

    Args:
        _wins (pd.Series): Series of P&L values for winning trades.

    Returns:
        _avg_win (float): Mean P&L of winning trades.
    """
    _avg_win = _wins.mean().round(2) if len(_wins) > 0 else 0
    
    return _avg_win

# GET AVG LOSS
def get_avg_loss(_losses):
    """
    Average profit (typically negative) per losing trade.

    Args:
        _losses (pd.Series): Series of P&L values for losing trades.

    Returns:
        _avg_loss (float): Mean P&L of losing trades.
    """
    _avg_loss = _losses.mean().round(2) if len(_losses) > 0 else 0
    
    return _avg_loss



# GET MAX WIN
def get_max_win(_wins):
    """
    Maximum single trade P&L among winners.

    Args:
        _wins (pd.Series): Series of P&L values for winning trades.

    Returns:
        _max_win (float): Max Win Trade in strategy.
    """
    _max_win = round(_wins.max(), 2) if len(_wins) > 0 else 0.0
    
    return _max_win

# GET MAX LOSS
def get_max_loss(_losses):
    """
    Maximum single trade P&L among losers (i.e. the most negative P&L).

    Args:
        _losses (pd.Series): Series of P&L values for losing trades.

    Returns:
        _max_loss (float): Max Loss Trade in strategy.
    """
    _max_loss = round(_losses.min(), 2) if len(_losses) > 0 else 0.0
    
    return _max_loss

# GET CONSECUTIVE WINS
def get_consecutive_wins(_returns):
    """
    Longest streak of consecutive winning trades.

    Args:
        returns (pd.Series): Series of trade P&L values.

    Returns:
        _max_win_streak (int): Maximum number of back-to-back positive returns.
    """
    _max_streak = 0
    _current_streak = 0

    for _r in _returns:
        if _r > 0:
            _current_streak += 1
            if _current_streak > _max_streak:
                _max_streak = _current_streak
        else:
            _current_streak = 0

    return _max_streak

# GET CONSECUTIVE LOSSES
def get_consecutive_losses(_returns):
    """
    Longest streak of consecutive losing trades.

    Args:
        returns (pd.Series): Series of trade P&L values.

    Returns:
        _max_loss_streak (int): Maximum number of back-to-back negative returns.
    """
    _max_streak = 0
    _current_streak = 0

    for _r in _returns:
        if _r < 0:
            _current_streak += 1
            if _current_streak > _max_streak:
                _max_streak = _current_streak
        else:
            _current_streak = 0

    return _max_streak


#  ---------------------------------------------------
# GET PAYOFF RATIO
def get_payoff_ratio(_avg_win,_avg_loss):
    """
    Ratio of average win to average loss.

    Args:
        returns (pd.Series): Series of trade P&L values.

    Returns:
        _payoff_ratio (float): Payoff Ratio of strategy returns.
    """
    _payoff_ratio = round(_avg_win / _avg_loss, 2) if _avg_loss not in (0, np.nan) else np.nan

    return _payoff_ratio


def get_profit_factor(_n, _wins, _losses):
    """
    Sum of wins divided by absolute sum of losses.

    Args:
        _n (int): (Unused) Total number of trades -- kept for signature consistency.
        _wins (pd.Series): Series of P&L values for winning trades.
        _losses (pd.Series): Series of P&L values for losing trades.

    Returns:
        _profit_factor (float): Profit Factor of strategy returns.
    """
    _gross_profit = _wins.sum()
    
    _gross_loss = abs(_losses.sum())
    _profit_factor = round(_gross_profit / _gross_loss, 2) if _gross_loss != 0 else np.nan
    return _profit_factor

def get_expectancy(_win_rate, _avg_win, _avg_loss):
    """
    Expected P&L per trade.

    Args:
        _win_rate (float): Win rate as a percentage (0-100).
        _avg_win (float): Average P&L of winning trades.
        _avg_loss (float): Average P&L of losing trades (typically negative).

    Returns:
        _expectancy (float): Expectancy of strategy returns.
    """
    _expectancy = round((_win_rate/100 * _avg_win) + ((1 - _win_rate/100) * _avg_loss), 2)

    return _expectancy


def get_equity_curve(
    src: Union[pd.DataFrame, str, IO[str]],
    by: Optional[str] = None,
    grp: Union[str, int] = "All",
):
    """
    src: either a pre-loaded DataFrame or a file/path-like object.
    by/grp: optional slicers exactly like compute_performance.

    Returns a list of dicts:
      [
        {"trade": 1, "time": "2023-01-01 12:34:56", "value": 123.45},
        ...
      ]
    """
    # 1) Load or copy
    if isinstance(src, pd.DataFrame):
        df = src.copy()
    else:
        # your existing loader; will only happen
        # if you point this at a filename/IO
        df = standardize_trades(src)

    # 2) Filter by group if requested
    if by and grp != "All":
        df = df[df[by] == grp]

    # 3) Build cumulative PnL in deterministic realized-P&L order. Keep
    # distinct equal-time rows; only use available identity tie-breakers.
    chronology = [column for column in ("exit_time", "entry_time", "pk") if column in df]
    df = df.sort_values(chronology, kind="stable").copy()
    df["cumulative_pnl"] = df["net_pnl"].cumsum()
    df["trade_number"]  = range(1, len(df) + 1)

    # 4) Format output
    records = []
    for row in df.itertuples():
        records.append({
            "trade": int(row.trade_number),
            "time":  row.exit_time.strftime("%Y-%m-%d %H:%M:%S"),
            "value": float(row.cumulative_pnl),
        })
    return records

#  ---------------------------------------------------


# GET PNL SUMMARY
def get_pnl_summary(
    gross_pnl: pd.Series,
    fees: pd.Series,
    swap: pd.Series,
    net_pnl: pd.Series,
    df: pd.DataFrame,
    by: Optional[str] = None,
    grp: Union[str, int] = "All",
) -> Dict[str, Any]:
    """
    Compute all the PnL stats for a single group:
      - overall metrics (count, sum, mean, std, median, win_rate, avg_win, avg_loss,
        profit_factor, expectancy, plus optional win_count/loss_count/max/min)
      - per‐Position breakdown if `df` has a 'Position' column
    """
    # 1) basic splits
    logger.info(f"→ get_pnl_summary: received Series of length={len(net_pnl)}, sum={net_pnl.sum():.2f}")
    n       = len(net_pnl)

    wins    = net_pnl[net_pnl > 0]
    losses  = net_pnl[net_pnl <= 0]

    win_count  = len(wins)
    loss_count = len(losses)

    # 2) overall stats
    desc = net_pnl.describe().to_dict()

    gross_total   = round(gross_pnl.sort_values().sum(), 2)
    net_total   = round(net_pnl.sort_values().sum(), 2)


    count =  desc["count"]
    mean =   round(desc["mean"], 2)
    std =    round(desc["std"], 2)
    p25 =    round(desc["25%"], 2)
    median = round(desc["50%"], 2)
    p75 =    round(desc["75%"], 2)


    win_rate   = get_win_rate(n, win_count) if n else 0.0

    avg_win   = get_avg_win(wins) if win_count else 0.0
    avg_loss  = get_avg_loss(losses) if loss_count else 0.0

    max_win =    get_max_win(wins)   if win_count  else 0.0
    max_loss =   get_max_loss(losses)

    pf        = get_profit_factor(n, wins, losses)
    expect    = get_expectancy(win_rate, avg_win, avg_loss)
    
    equity   = net_pnl.cummax()
    drawdowns = equity.cummax() - equity

    fees_total = round(fees.sum(), 2) if 'fees' in df.columns else 0.0
    swap_total = round(swap.sum(), 2) if 'swap' in df.columns else 0.0
    realized_r = pd.to_numeric(df.get("realized_r"), errors="coerce") if "realized_r" in df.columns else pd.Series(dtype=float)
    cumulative_r = round(float(realized_r.sum()), 2) if realized_r.notna().any() else None

    max_drawdown =      0
    drawdown_duration = 0
    average_drawdown =  0
    ulcer_index =       0
    recovery_factor =   0

    out: Dict[str, Any] = {
        "Gross PnL":  gross_total,
        "Fees":  fees_total,
        "Swap":  swap_total,
        "Net PnL":  net_total,
        "Cumulative R": cumulative_r,
        "Won Trades":  win_count,
        "Lost Trades": loss_count,
        "Total Trades":  count,
        "Win Rate (%)":  win_rate,
        "Avg Win":       avg_win,
        "Avg Loss":      avg_loss,
        "Max Win":    max_win,
        "Max Loss":   max_loss,
        "Profit Factor": pf,
        "Expectancy":    expect,
        "Max Drawdown": max_drawdown,
        "Drawdown Duration": drawdown_duration,
        "Average Drawdown": average_drawdown,
        "Ulcer Index": ulcer_index,
        "Recovery Factor": recovery_factor,
        "Mean":   mean,
        "Std":    std,
        "25%":    p25,
        "Median": median,
        "75%":    p75,
    }
    

    return out
