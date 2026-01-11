import pandas as pd
from typing import Union
# GET AVG TRADE DURATION
def get_avg_trade_duration(_durations):
    """
    Mean holding time per trade, formatted as "Xm Ys".

    Args:
        _durations (pd.Series): Series of trade durations as timedelta64 or numeric seconds.

    Returns:
        _average_duration (str): Mean holding time formatted as "Xm Ys".
    """

    if _durations.empty:
        return "0m 0s"
    
    # Timedelta series?
    if pd.api.types.is_timedelta64_dtype(_durations):
        _avg_td = _durations.mean()
        _total_sec = int(_avg_td.total_seconds())
    else:
        # assume numeric seconds
        _total_sec = int(_durations.mean())
    
    _min, _sec = divmod(_total_sec, 60)
    _res = f"{_min}m {_sec}s"

    return _res

# GET MEDIAN TRADE DURATION
def get_median_trade_duration(_durations):
    """
    Median holding time per trade, formatted as "Xm Ys".

    Args:
        _durations (pd.Series): Series of trade durations as timedelta64 or numeric seconds.

    Returns:
        _median_duration (str): Median holding time formatted as "Xm Ys".
    """

    if _durations.empty:
        return "0m 0s"
    
    if pd.api.types.is_timedelta64_dtype(_durations):
        _med_td = _durations.median()
        _total_sec = int(_med_td.total_seconds())
    else:
        _total_sec = int(_durations.median())
    
    _min, _sec = divmod(_total_sec, 60)
    _res = f"{_min}m {_sec}s"

    return _res
