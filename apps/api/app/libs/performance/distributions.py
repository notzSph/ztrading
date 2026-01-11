import numpy as np
import pandas as pd

from scipy.stats import skew, kurtosis
from typing import Any, Dict, List, Optional

# GET SKEWNESS
def get_skewness(_returns):
    """
    Fisher's skewness of the return distribution.

    Args:
        _returns (pd.Series): Series of returns.

    Returns:
        _skewness (float): Fisher's skewness of the return distribution (unbiased moment estimator).
    """

    if _returns.empty:
        return 0.0

    _skewness = round(float(skew(_returns.dropna(), bias=False)), 2)

    return _skewness

# GET KURTOSIS
def get_kurtosis(_returns):
    """
    Excess kurtosis (fat-tail measure).

    Args:
        _returns (pd.Series): Series of returns.

    Returns:
        _excess_kurtosis (float): Excess kurtosis of the return distribution (unbiased, Fisher definition).
    """

    if _returns.empty:
        return 0.0

    _kurtosis = round(float(kurtosis(_returns.dropna(), fisher=True, bias=False)), 2)
    
    return _kurtosis

# GET VALUE AT RISK
def get_value_at_risk(_returns, _conditional=False, _level= 0.95):
    """
    Value at Risk (VaR) at the given confidence level.

    Args:
        _returns (pd.Series): Series of returns.
        _level (float): Confidence level for VaR (e.g., 0.95 for 95% VaR).

    Returns:
        _var (float): The (1 - _level) quantile of the return distribution.
    """

    if _returns.empty:
        return 0.0

    _q = 1.0 - _level
    _var = round(float(_returns.quantile(_q)), 2)

    if _conditional:
        _tail_losses = _returns[_returns <= _var]

        if _tail_losses.empty:
            return _var

        _var = round(float(_tail_losses.mean()), 2)

    return _var

# GET TAIL RATIO
def get_tail_ratio(_returns, _upper_q = 0.95, _lower_q = 0.05):
    """
    Ratio of the upper-quantile gain to the absolute lower-quantile loss.

    Args:
        _returns (pd.Series): Series of returns.
        _upper_q (float): Upper quantile for gains (default 0.95).
        _lower_q (float): Lower quantile for losses (default 0.05).

    Returns:
        _tail_ratio (float): Ratio of the _upper_q percentile gain to the absolute _lower_q percentile loss.
    """

    if _returns.empty:
        return 0.0
        
    _up = _returns.quantile(_upper_q)
    _lo = _returns.quantile(_lower_q)
    _denom = abs(_lo)
    
    if _denom == 0:
        return float("nan")

    _tail_ratio = round(float(_up / _denom), 2)

    return _tail_ratio


# GET QUANTILE DRAWDOWNS
def get_quantile_drawdowns(_equity, _quantiles = [0.10, 0.05]):
    """
    Drawdowns at specified quantile levels of an equity curve.

    Args:
        _equity (pd.Series): Series representing the equity curve.
        _quantiles (List[float]): List of quantile levels for drawdown computation.

    Returns:
        _drawdowns (Dict[float, float]): Mapping from each quantile to its drawdown value.
    """

    if _equity.empty:
        return {q: 0.0 for q in _quantiles}

    _dd = _equity.cummax() - _equity
    _out = {}

    for q in _quantiles:
        _out[q] = float(_dd.quantile(q))

    return _out

# GET DISTRIBUTIONS SUMMARY
def get_distributions_summary(
    _returns,
    _equity = None,
    _var__level = 0.95,
    _upper_q = 0.95,
    _lower_q = 0.05,
    _dd__quantiles = [0.10, 0.05]
):
    """
    Compute a full distribution and tail summary of returns.

    Args:
        _returns (pd.Series): Series of per-trade or per-period returns.
        _equity (Optional[pd.Series]): Optional cumulative-returns curve for drawdown metrics.
        var__level (float): Confidence level for VaR and CVaR (default 0.95).
        _upper_q (float): Upper quantile for tail ratio (default 0.95).
        _lower_q (float): Lower quantile for tail ratio (default 0.05).
        dd__quantiles (List[float]): Quantile levels for drawdown summary (default [0.10, 0.05]).

    Returns:
        _summary (Dict[str, Any]): Dictionary containing skewness, excess kurtosis, VaR, CVaR, tail ratio, and optionally drawdown metrics.
    """
    _summary: Dict[str, Any] = {
        "skewness":        round(get_skewness(_returns),2),
        "kurtosis_excess": round(get_kurtosis(_returns),2),
        "VaR":             round(get_value_at_risk(_returns, _level=_var__level),2),
        "CVaR":            round(get_value_at_risk(_returns, _conditional=True,_level=_var__level),2),
        "tail_ratio":      round(get_tail_ratio(_returns, _upper_q=_upper_q, _lower_q=_lower_q),2),
    }

    return _summary