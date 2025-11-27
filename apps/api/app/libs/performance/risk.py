import numpy as np
import pandas as pd
from typing import Optional

# GET SHARPE RATIO
def get_sharpe_ratio(_returns, _risk_free = 0.0):
    """
    Excess return per unit of total volatility.

    Args:
        _returns (pd.Series): Series of _returns.
        _risk_free (float): Risk-free rate to subtract from returns (default 0.0).

    Returns:
        _sharpe_ratio (float): Sharpe Ratio, or NaN if volatility is zero.
    """

    _excess = _returns - _risk_free
    _mean_exc = _excess.mean()
    _vol = _returns.std(ddof=0)

    if _vol == 0 or np.isnan(_vol):
        return float("nan")
    
    _sharpe = round(float(_mean_exc / _vol), 2)

    return _sharpe

# GET SORTINO RATIO
def get_sortino_ratio(_returns, _risk_free = 0.0):
    """
    Excess return per unit of downside volatility.

    Args:
        _returns (pd.Series): Series of returns.
        _risk_free (float): Risk-free rate to subtract from returns (default 0.0).

    Returns:
        _sortino_ratio (float): Sortino Ratio, or NaN if downside volatility is zero.
    """

    _excess = _returns - _risk_free
    _mean_exc = _excess.mean()

    _downside = _excess[_excess < 0]
    _down_vol = _downside.std(ddof=0)

    if _down_vol == 0 or np.isnan(_down_vol):
        return float("nan")
    
    _sortino = round(float(_mean_exc / _down_vol), 2)

    return _sortino

# GET CALMAR RATIO
def get_calmar_ratio(_cagr, _max_dd):
    """
    Annualized return divided by maximum drawdown.

    Args:
        _cagr (float): Compound annual growth rate.
        _max_dd (float): Maximum drawdown (absolute value).

    Returns:
        _calmar_ratio (float): Calmar Ratio, or NaN if _max_dd is zero or NaN.
    """

    if _max_dd == 0 or np.isnan(_max_dd):
        return float("nan")

    _calmar = round(float(_cagr / abs(_max_dd)), 2)

    return _calmar

# GET STERLING RATIO
def get_sterling_ratio(_cagr, _dd, _threshold = 0.10
):
    """
    Annualized return divided by the average of _dd exceeding a threshold.

    Args:
        _cagr (float): Compound annual growth rate.
        _dd (pd.Series): Series of drawdown values.
        threshold (float): Drawdown threshold to filter large _dd (default 0.10).

    Returns:
        _sterling_ratio (float): Sterling Ratio, or NaN if no Drawdown exceed threshold.
    """

    _large_dd = _dd[_dd > _threshold]
    if _large_dd.empty:
        return float("nan")
    
    _avg_large = _large_dd.mean()
    
    if _avg_large == 0 or np.isnan(_avg_large):
        return float("nan")
    
    _sterling = round(float(_cagr / _avg_large), 2)

    return _sterling

# GET OMEGA RATIO
def get_omega_ratio(_returns, _threshold = 0.0):
    """
    Ratio of gains above threshold to losses below threshold.

    Args:
        _returns (pd.Series): Series of _returns.
        threshold (float): Return threshold to define gains and losses (default 0.0).

    Returns:
        _omega_ratio (float): Omega Ratio, or NaN if losses sum to zero or is NaN.
    """

    _gains = _returns[_returns > _threshold] - _threshold
    _losses = _threshold - _returns[_returns < _threshold]

    _sum_gains = _gains.sum()
    _sum_losses = _losses.sum()
    
    if _sum_losses == 0 or np.isnan(_sum_losses):
        return float("nan")

    _omega = round(float(_sum_gains / _sum_losses), 2)

    return _omega

# GET BURKE RATIO
def get_burke_ratio(_returns, _dd, _risk_free = 0.0):
    """
    Mean excess return divided by the root-sum-of-squares of _dd.

    Args:
        _returns (pd.Series): Series of _returns.
        _dd (pd.Series): Series of drawdown values.
        _risk_free (float): Risk-free rate to subtract from _returns (default 0.0).

    Returns:
        _burke_ratio (float): Burke Ratio, or NaN if _dd RSS is zero or NaN.
    """

    _excess = _returns - _risk_free

    _mean_exc = _excess.mean()
    _rss = np.sqrt(np.square(_dd).sum())

    if _rss == 0 or np.isnan(_rss):
        return float("nan")

    _burke = round(float(_mean_exc / _rss), 2)

    return _burke

# GET RISK SUMMARY
def get_risk_summary(_returns, _dd, _cagr, _risk_free=0.0, _threshold=0.0):
    """
    Compute all risk-adjusted statistics for a group.

    Args:
        _returns (pd.Series): Series of _returns.
        _dd (pd.Series or float): Series of _dd or scalar max drawdown.
        _cagr (float): Compound annual growth rate.
        _risk_free (float): Risk-free rate to subtract from _returns (default 0.0).
        threshold (float): Threshold for Sterling and Omega ratios (default 0.0).

    Returns:
        _risk_summary (Dict[str, float]): Dictionary with Sharpe, Sortino, Calmar, Sterling, Omega, and Burke ratios.
    """

    if hasattr(_dd, "max"):
        max_dd = float(_dd.max())
    else:
        max_dd = float(_dd)

    risk_summary = {
        "Sharpe Ratio":     float(round(get_sharpe_ratio(_returns, _risk_free), 2)),
        "Sortino Ratio":    float(round(get_sortino_ratio(_returns, _risk_free), 2)),
        "Calmar Ratio":     float(round(get_calmar_ratio(_cagr, max_dd), 2)),
        "Sterling Ratio":   float(round(get_sterling_ratio(_cagr, _dd, _threshold), 2)),
        "Omega Ratio":      float(round(get_omega_ratio(_returns, _threshold), 2)),
        "Burke Ratio":      float(round(get_burke_ratio(_returns, _dd, _risk_free), 2)),
    }
    return risk_summary