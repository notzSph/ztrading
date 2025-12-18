import pandas as pd
import numpy as np


from app.services.utils import STD_TICKER_MAP, EXCHANGE_MAP, ASSET_CLASS_MAP

# STANDARDIZE TRADES
def standardize_trades(src, std_ticker=True):
    """
    Standardize broker-specific trade DataFrames into a common schema.

    Args:
        src (str): Raw trade data source (CSV file path).
        std_ticker (bool): Standardize Ticker to Futures Ticker (via STD_TICKER_MAP).
    
    Returns:
        df_std (pd.DataFrame): Standardized DataFrame with common columns.
    """
    df = pd.read_csv(src, parse_dates=['Open Time', 'Close Time'])
    
    t4trade_map = {
        'Ticket': 'id',
        'Instrument': 'ticker',
        'Open Time': 'entry_time',
        'Open Price': 'entry_price',
        'Close Time': 'exit_time',
        'Close Price': 'exit_price',
        'Type': 'type',
        'Lots': 'quantity',
        'Commission': 'fees',
        'Swap': 'swap',
        'Profit': 'gross_pnl',
        'Sum': 'net_pnl'
    }
    
    topstep_map = {
        'ID': 'id',
        'Symbol': 'ticker',
        'Size': 'quantity',
        'Open Time': 'entry_time',
        'Close Time': 'exit_time',
        'Open Price': 'entry_price',
        'Close Price': 'exit_price',
        'Direction': 'type',
        'P&L': 'gross_pnl',
        'Fees': 'fees',
        'Commissions': 'swap',
    
    }
    
    primexbt_map = {
        'Position ID': 'id',
        'Symbol': 'ticker',
        'Open Time': 'entry_time',
        'Open Price': 'entry_price',
        'Close Time': 'exit_time',
        'Close Price': 'exit_price',
        'Direction': 'type',
        'Size': 'quantity',
        'Profit/Loss': 'gross_pnl',
    }

    bybit_map = {
        'Contracts': 'ticker',
        'Trade Type': 'type',
        'Qty': 'quantity',
        'Open Price': 'entry_price',
        'Filled/Settlement Time(UTC+0)': 'exit_time',
        'Filled Price': 'exit_price',
        'Realized P&L': 'net_pnl'
    }

    cols = ['id', 'account', 'market', 'ticker', 'entry_time', 'entry_price', 'exit_time',
            'exit_price', 'type', 'quantity', 'fees', 'swap', 'gross_pnl', 'net_pnl', 'cumulative_pnl']
    
    if 'Ticket' in df.columns:
        df["Open Time"]  = df["Open Time"] .dt.tz_localize(
        "Europe/Athens",
        ambiguous="infer",        # try to infer in the 1-hour‐back “fall” overlap
        nonexistent="shift_forward",  # push forward for the 1-hour “spring” skip
        )
        df["Close Time"] = df["Close Time"].dt.tz_localize(
        "Europe/Athens",
        ambiguous="infer",
        nonexistent="shift_forward",
        )

        df["Open Time"]  = df["Open Time"] .dt.tz_convert("America/New_York")
        df["Close Time"] = df["Close Time"].dt.tz_convert("America/New_York")
  
        df_std = df.rename(columns=t4trade_map)
        df_std['account'] = "T4Trade"

    elif 'ID' in df.columns:
        df_std = df.rename(columns=topstep_map)
        df_std['account'] = "Topstep"
        for col in ['gross_pnl', 'swap', 'fees']:
            df_std[col] = (
                pd.to_numeric(df_std[col],  # strip commas if any
                            errors='coerce')
                .fillna(0)
            )
        df_std['net_pnl'] = df_std['gross_pnl'] + df_std['swap'] + df_std['fees']
    elif 'Position ID' in df.columns:
        df_std = df.rename(columns=primexbt_map)
        df_std['account'] = "PrimeXBT"
        df_std['net_pnl'] = df_std['gross_pnl']
    elif 'Contracts' in df.columns:
        df_std = df.rename(columns=bybit_map)
        df_std['account'] = "Bybit"
    else:
        raise ValueError("Unrecognized broker CSV format.")

    df_std["type"] = df_std["type"].replace({"BUY_LIMIT": "BUY", "SELL_LIMIT": "SELL"})
    df_std["type"] = df_std["type"].replace({"BUY": "Long", "SELL": "Short", "Long": "Long", "Short": "Short"})
    if std_ticker:
        df_std['ticker'] = df_std['ticker'].replace(STD_TICKER_MAP)
        df_std['market'] = [get_asset_class(t) for t in df_std['ticker']]

    for c in cols:
        if c not in df_std.columns:
            df_std[c] = 0.0 if c in ['fees', 'swap', 'cumulative_pnl'] else pd.NA

    df_std['entry_time'] = pd.to_datetime(df_std['entry_time'], utc=True)
    df_std['exit_time'] = pd.to_datetime(df_std['exit_time'], utc=True)
    
    df_std['cumulative_pnl'] = df_std['net_pnl'].cumsum().round(2)

    for num_col in [ 'entry_price', 'exit_price', 'quantity', 'fees', 'swap', 'net_pnl', 'cumulative_pnl']:
        df_std[num_col] = pd.to_numeric(df_std[num_col], errors='coerce')
    return df_std[cols]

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
    if _key == 'All':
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

def fetch_data(_src, _tf="15min", _freq=False, _start="2023-01-01", _end="2024-12-31"):
    """
    Load the dataset from a CSV file.

    Args:
    _src (Filepath): Import CSV File Path.
    _freq     (str): DataFrame Frequency (5m Multiples-Only).
    _start    (str): DataFrame Start.
    _end      (str): DataFrame End.

    Returns:
        _df (DataFrame): DataFrame with Clean Stats

    """
    _raw_df = pd.read_csv(
        _src, 
        dtype={
            'Datetime' : object,
            'Open' : float, 
            'High' : float, 
            'Low'  : float, 
            'Close': float  
        },
        index_col=[0],
    )

    _raw_df['Datetime'] = _raw_df.index.astype(str)
    _raw_df = _raw_df.reset_index(drop=True) 
    
    _data = {
        'time': _raw_df['Datetime'].copy(),
        'Open': _raw_df.Open.copy(),
        'High': _raw_df.High.copy(),
        'Low': _raw_df.Low.copy(),
        'Close': _raw_df.Close.copy()
    }
    
    _df = pd.DataFrame(_data)
    
    _df['time'] = pd.to_datetime(_df['time'])
    _df.set_index('time', inplace=True)
    # ensure index really is datetime
    _df.index = pd.to_datetime(_df.index, utc=True)

    if _tf != "5min":
            _ohlc_dict = {
            'Open': 'first',
            'High': 'max',
            'Low': 'min',
            'Close': 'last'
            }
            _df = _df.resample(_tf).agg(_ohlc_dict)
            _df.dropna(inplace=True)
            

    if _freq:
        _df = _df.asfreq(_tf)
        _df = _df.fillna(method='ffill')
        
    
        
    
    _df = _df.loc[_start:_end]

    _df = _df.reset_index()

    _df['time'] = (_df['time'].astype('int64') // 10**9).astype(int)

    _df = _df.rename(columns = {
            'Open': 'open',
            'High': 'high',
            'Low': 'low',
            'Close': 'close'
            })
    
    

    return _df[['time', 'open','high','low','close' ]]


# GET EXCHANGE
def get_exchange(_ticker):
    _ticker_upper = _ticker.upper()
    for exchange, tickers in EXCHANGE_MAP.items():
        if _ticker_upper in tickers:
            return exchange
    return "UNKNOWN"

# GET ASSET CLASS
def get_asset_class(_ticker):
    _ticker = _ticker.upper()
    for asset_class, tickers in ASSET_CLASS_MAP.items():
        if _ticker in tickers:
            return asset_class
    return "Crypto"



