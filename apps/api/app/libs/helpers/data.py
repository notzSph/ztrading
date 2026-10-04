import pandas as pd
import numpy as np

# GROUP KEYS
def group_keys(_df, _by):
    """
    Return a list of unique grouping keys from a DataFrame column.

    Args:
        df (pd.DataFrame): Input DataFrame containing the column to group by.
        by (str): Column name to determine group keys.

    Returns:
        keys (list): List of unique non-null values in the specified column, or ['All'] if `by` is not provided or not found in `df.columns`.
    """
    if _by and _by in _df.columns:
        return _df[_by].dropna().unique().tolist()
    
    return ['All']

# SLICE GROUP
def slice_group(_df, _by, _key, _col):
    """
    Extract the input column values for a specific group key (or all groups).

    Args:
        _df (pd.DataFrame): Input DataFrame containing a $_col column and the grouping column.
        _by (str): Column name used for grouping.
        _key (str): Specific group key to filter by. If 'All', returns all $_col values.
        _col (str): Specific group key to filter by. If 'All', returns all $_col values.

    Returns:
        series (pd.Series): Filtered 'net_pnl' series for the given key, with NaNs dropped.
    """
    if not _by or _by not in _df.columns:
        return _df[_col].dropna()

    return _df.loc[_df[_by] == _key, _col].dropna()



# DESCRIBE
def describe(_x):
    """
    Compute descriptive statistics for a pandas Series or DataFrame.

    Args:
        _x (pd.Series or pd.DataFrame): Input numeric data. If a Series, computes stats for that single series; if a DataFrame, computes stats for each numeric column.

    Returns:
        stats (dict): 
            • If `_x` is a Series, returns a dict with keys—
                Count (int): Number of non-null observations.  
                Total (float): Sum of all values.  
                Mean (float): Average of the values.  
                Std (float): Standard deviation.  
                Min (float): Minimum value.  
                25% (float): 25th percentile.  
                Median (float): 50th percentile.  
                75% (float): 75th percentile.  
                Max (float): Maximum value.  
            • If `_x` is a DataFrame, returns a dict mapping each column name to its own stats dict as described above.
    """
    _desc = _x.describe().to_dict()
    _out = {}

    if isinstance(_desc, dict) and all(isinstance(v, dict) for v in _desc.values()):
        for col, stats in _desc.items():
            _out[col] = {
                "Count":  int(stats["count"]),
                "Total":  float(_x[col].sum()),
                "Mean":   float(stats["mean"]),
                "Std":    float(stats["std"]),
                "Min":    float(stats["min"]),
                "25%":    float(stats["25%"]),
                "Median": float(stats["50%"]),
                "75%":    float(stats["75%"]),
                "Max":    float(stats["max"]),
            }
    else:
        _out = {
            "Count":  int(_desc["count"]),
            "Total":  float(_x.sum()),
            "Mean":   float(_desc["mean"]),
            "Std":    float(_desc["std"]),
            "Min":    float(_desc["min"]),
            "25%":    float(_desc["25%"]),
            "Median": float(_desc["50%"]),
            "75%":    float(_desc["75%"]),
            "Max":    float(_desc["max"]),
        }

    return _out


