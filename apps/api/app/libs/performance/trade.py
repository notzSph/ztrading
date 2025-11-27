import pandas as pd
from typing import Union

DURATION_BUCKETS = (
    ("0-5m", 0, 5),
    ("5-15m", 5, 15),
    ("15-30m", 15, 30),
    ("30-60m", 30, 60),
    ("1-2h", 60, 120),
    ("2h+", 120, None),
)


def add_duration_bucket_column(
    df: pd.DataFrame,
    column_name: str = "duration_bucket",
) -> pd.DataFrame:
    """
    Add canonical trade duration buckets for grouped performance analytics.

    Duration is measured as exit_time - entry_time. Null, invalid, or negative
    durations are left unbucketed so grouped analytics naturally exclude them.
    """

    out = df.copy()
    if out.empty or "entry_time" not in out.columns or "exit_time" not in out.columns:
        out[column_name] = pd.Series(pd.NA, index=out.index, dtype="object")
        return out

    entry_time = pd.to_datetime(out["entry_time"], errors="coerce", utc=True)
    exit_time = pd.to_datetime(out["exit_time"], errors="coerce", utc=True)
    duration_minutes = (exit_time - entry_time).dt.total_seconds() / 60
    labels = pd.Series(pd.NA, index=out.index, dtype="object")

    for label, lower_minutes, upper_minutes in DURATION_BUCKETS:
        mask = duration_minutes.ge(lower_minutes)
        if upper_minutes is not None:
            mask &= duration_minutes.lt(upper_minutes)
        labels.loc[mask] = label

    out[column_name] = labels
    return out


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
