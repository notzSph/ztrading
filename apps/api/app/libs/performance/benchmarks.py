import numpy as np
import pandas as pd
from scipy import stats
from typing import Dict, Any

# GET BETA
def get_beta(_returns, _benchmark):
    """
    Sensitivity of returns to benchmark via covariance/variance.
    
    Args:
        _returns (pd.Series):    Series of strategy returns.
        _benchmark (pd.Series):  Series of benchmark returns (same frequency).

    Returns:
        beta (float): Beta of the strategy returns with respect to the benchmark.
    """

    _ret, _bmk = _returns.align(_benchmark, join="inner")

    if _ret.empty:
        return 0.0

    _cov = np.cov(_ret, _bmk, ddof=0)[0, 1]
    _var = _bmk.var(ddof=0)

    if _var == 0 or np.isnan(_var):
        return float("nan")

    _beta = round(float(_cov / _var), 2)

    return _beta

# GET ALPHA
def get_alpha(_returns, _benchmark, _risk_free = 0.0):
    """
    Excess return not explained by beta * benchmark.
    
    Args:
        _returns (pd.Series):    Series of strategy returns.
        _benchmark (pd.Series):  Series of benchmark returns (same frequency).
        _risk_free (float): Risk-free rate to use when computing alpha.

    Returns:
        _alpha (float): Beta of the strategy returns with respect to the benchmark.
    """

    _ret, _bmk = _returns.align(_benchmark, join="inner")
    
    if _ret.empty:
        return 0.0
    
    _beta = get_beta(_ret, _bmk)

    _excess_ret = _ret.mean() - _risk_free
    _excess_bmk = _bmk.mean() - _risk_free

    _alpha = round(float(_excess_ret - _beta * _excess_bmk), 2)
    
    return _alpha

# GET R SQUARED
def get_r_squared(_returns, _benchmark):
    """
    Fraction of variance explained by benchmark (R^2 of linear regression).

    Args:
        _returns (pd.Series): Series of strategy returns.
        _benchmark (pd.Series): Series of benchmark returns (same frequency).

    Returns:
        _r_squared (float): R^2 of the strategy returns with respect to the benchmark.
    """
    _ret, _bmk = _returns.align(_benchmark, join="inner")
    
    if _ret.empty:
        return 0.0

    _lr = stats.linregress(_bmk, _ret)
    
    _r_squared = round(float(_lr.rvalue**2) , 2)
    
    return _r_squared

# GET TRACKING ERROR
def get_tracking_error(_returns, _benchmark):
    """
    Std dev of (returns - benchmark returns).

    Args:
        _returns (pd.Series): Series of strategy returns.
        _benchmark (pd.Series): Series of benchmark returns (same frequency).

    Returns:
        _tracking_error (float): Tracking Error of the strategy returns with respect to the benchmark.
    """
    
    _ret, _bmk = _returns.align(_benchmark, join="inner")
    _diff = (_ret - _bmk).dropna()
    
    if _diff.empty:
        return 0.0
    
    _tracking_error = round(float(_diff.std(ddof=0)), 2)

    return _tracking_error

# GET INFORMATION RATIO
def get_information_ratio(_returns, _benchmark):
    """
    Excess return divided by tracking error.

    Args:
        _returns (pd.Series): Series of strategy returns.
        _benchmark (pd.Series): Series of benchmark returns (same frequency).

    Returns:
        _information_ratio (float): Information Ratio wins with respect to the benchmark.
    """
    _ret, _bmk = _returns.align(_benchmark, join="inner")
    _diff = (_ret - _bmk).dropna()
    
    if _diff.empty:
        return 0.0
    
    _te = _diff.std(ddof=0)
    
    if _te == 0:
        return float("nan")
    
    _active_mean = _diff.mean()

    _information_ratio = round(float(_active_mean / _te), 2)

    return _information_ratio

# GET BENCHMARKS SUMMARY
def get_benchmarks_summary(
    _returns,
    _benchmark,
    _risk_free = 0.0
):
    """
    Compute regression-based metrics comparing your returns against a benchmark.

    Args:
        _returns (pd.Series):    Series of strategy returns.
        _benchmark (pd.Series):  Series of benchmark returns (same frequency).
        _risk_free (float): Risk-free rate to use when computing alpha.

    Returns:
        _benchmarks_summary (Dict[str, Any]): A dict with:
            - beta (float): Beta of the strategy returns with respect to the benchmark.
            - alpha (float): Beta of the strategy returns with respect to the benchmark.
            - r_squared (float): R^2 of the strategy returns with respect to the benchmark.
            - tracking_error (float): Tracking Error of the strategy returns with respect to the benchmark.
            - information_ratio (float): Information Ratio of the strategy returns with respect to the benchmark.
    """
    # Align the two series on their common dates
    _ret, _bmk = _returns.align(_benchmark, join="inner")

    # If no overlapping data, return zeros or NaNs
    if _ret.empty:
        return {
            "beta": 0.0,
            "alpha": 0.0,
            "r_squared": 0.0,
            "tracking_error": 0.0,
            "information_ratio": 0.0,
        }

    _benchmarks_summary = {
        "beta":              get_beta(_ret, _bmk),
        "alpha":             get_alpha(_ret, _bmk, _risk_free),
        "r_squared":         get_r_squared(_ret, _bmk),
        "tracking_error":    get_tracking_error(_ret, _bmk),
        "information_ratio": get_information_ratio(_ret, _bmk),
    }

    return _benchmarks_summary






