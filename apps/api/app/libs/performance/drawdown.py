import numpy as np
import pandas as pd

# GET MAX DRAWDOWN
def get_max_drawdown(_equity):
    """
    Largest peak-to-trough decline in equity curve.

    Args:
        _equity (pd.Series): Series representing the equity curve.

    Returns:
        _max_drawdown (float): Largest drawdown as a positive float, rounded to two decimals.
    """

    _peak = _equity.cummax()
    _dd   = _peak - _equity

    __max_dd = round(float(_dd.max()), 2)

    return __max_dd

# GET MAX DRAWDOWN DURATION
def get_drawdown_duration(_equity):
    """
    Longest run of consecutive periods where equity is below its prior peak.

    Args:
        _equity (pd.Series): Series representing the equity curve.

    Returns:
        _duration (int): Number of consecutive periods of drawdown.
    """

    _peak  = _equity.cummax()
    _in_dd = _equity < _peak

    _max_run = _curr = 0
    for _flag in _in_dd:
        if _flag:
            _curr += 1
            _max_run = max(_max_run, _curr)
        else:
            _curr = 0

    return _max_run

def _episode_durations(_flags):
    durations = []
    current = 0
    for flag in _flags:
        if flag:
            current += 1
        elif current:
            durations.append(current)
            current = 0
    if current:
        durations.append(current)
    return durations

def get_average_drawdown_duration(_equity):
    """Average length of completed and active drawdown episodes."""
    durations = _episode_durations(_equity < _equity.cummax())
    return round(float(np.mean(durations)), 2) if durations else 0.0

# GET RECOVERY FACTOR
def get_recovery_factor(_net_profit, _max_dd):
    """
    Ratio of total net profit to absolute maximum drawdown.

    Args:
        _net_profit (float): Total net profit.
        _max_dd (float): Absolute maximum drawdown.

    Returns:
        _recovery_factor (float): Recovery factor (inf if _max_dd==0 and _net_profit>0, else NaN or rounded to two decimals).
"""

    if _max_dd == 0:
        _r_factor = float("inf") if _net_profit > 0 else float("nan")
        return _r_factor
    
    _r_factor = round(float(_net_profit / abs(_max_dd)), 2)
    
    return _r_factor 

# GET AVERAGE DRAWDOWN
def get_average_drawdown(_drawdowns):
    """
    Mean of the drawdown series (peak minus equity at each point).

    Args:
        _drawdowns (pd.Series): Series of drawdown values.

    Returns:
        _average_drawdown (float): Average drawdown, rounded to two decimals.
    """

    _avg_dd = round(float(_drawdowns.mean()), 2)

    return _avg_dd

# GET ULCER INDEX
def get_ulcer_index(_drawdowns):
    """
    Ulcer Index: root mean square of drawdowns.

    Args:
        _drawdowns (pd.Series): Series of drawdown values.

    Returns:
        _ulcer_index (float): Ulcer Index (RMS of drawdowns), rounded to two decimals.
    """

    _ulcer = round(float(np.sqrt(np.mean(np.square(_drawdowns)))), 2)
    
    return _ulcer

# GET DRAWDOWN SUMMARY
def get_drawdown_summary(_equity, _drawdowns, _net_profit):
    """
    Compute all the drawdown stats for a single group:
      - max_drawdown
      - drawdown_duration
      - average_drawdown
      - ulcer_index
      - recovery_factor
    """
    drawdown_summary = {
        "Max Drawdown":      float(round(get_max_drawdown(_equity), 2)),
        "Drawdown Duration": float(round(get_drawdown_duration(_equity), 2)),
        "Average Drawdown Duration": float(round(get_average_drawdown_duration(_equity), 2)),
        "Average Drawdown":  float(round(get_average_drawdown(_drawdowns), 2)),
        "Ulcer Index":       float(round(get_ulcer_index(_drawdowns), 2)),
        "Recovery Factor":   float(round(get_recovery_factor(_net_profit, get_max_drawdown(_equity)), 2)),
    }
    return drawdown_summary

def get_runup_summary(_equity):
    """Compute positive equity growth from troughs, or run-up, statistics."""
    trough = _equity.cummin()
    runups = _equity - trough
    durations = _episode_durations(_equity > trough)

    return {
        "Max Run-up": float(round(float(runups.max()), 2)),
        "Average Run-up": float(round(float(runups.mean()), 2)),
        "Max Run-up Duration": float(max(durations, default=0)),
        "Average Run-up Duration": float(round(float(np.mean(durations)), 2)) if durations else 0.0,
    }
