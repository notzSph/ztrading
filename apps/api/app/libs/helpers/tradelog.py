from __future__ import annotations

from io import StringIO

import re
import pandas as pd

from app.models.trade import TradeType
from app.libs.helpers.utils import STD_TICKER_MAP, ASSET_CLASS_MAP, TOPSTEP_MAP, T4TRADE_MAP, PRIMEXBT_MAP, BYBIT_MAP, TRADOVATE_MAP

def get_asset_class(ticker: str) -> str:
    """
    Map a ticker/symbol to an asset class using ASSET_CLASS_MAP.

    Handles common futures prefixes (e.g. ES, NQ) with contract suffixes like
    'ESH6', 'ESU2026', 'NQH26', 'CLM6', etc. Also handles separators (e.g. 'ESZ6.CME').
    """
    if not ticker:
        return "Unknown"

    t = str(ticker).strip().upper()

    # Remove common suffixes like ".CME", "-PERP", etc (keep left side)
    t = re.split(r"[.\-/_ ]", t, maxsplit=1)[0]

    # Extract leading alpha+digits root (e.g. ES from ESH6, CL from CLM2026, 6E from 6EH6)
    m = re.match(r"^([A-Z]+|\d[A-Z])", t)
    root = m.group(1) if m else t

    for asset_class, roots in ASSET_CLASS_MAP.items():
        if root in roots:
            return asset_class

    return "Unknown"

# PARSE TRADES FROM CSV
def parse_trades_from_csv(
    src: str,
    std_ticker: bool = True,
) -> pd.DataFrame:
    """
    Standardize broker-specific trade CSV (as text) into a common schema.

    Returns a DataFrame with columns:

    ['id', 'account', 'market', 'ticker', 'entry_time', 'entry_price',
     'exit_time', 'exit_price', 'type', 'quantity', 'fees', 'swap',
     'gross_pnl', 'net_pnl', 'cumulative_pnl']
    """
    df = pd.read_csv(StringIO(src))

    tradovate_map = TRADOVATE_MAP
    t4trade_map = T4TRADE_MAP
    topstep_map = TOPSTEP_MAP
    primexbt_map = PRIMEXBT_MAP
    bybit_map = BYBIT_MAP   

    cols = [
        "id",
        "account",
        "market",
        "ticker",
        "entry_time",
        "entry_price",
        "exit_time",
        "exit_price",
        "type",
        "quantity",
        "fees",
        "swap",
        "gross_pnl",
        "net_pnl",
        "cumulative_pnl",
    ]

    # Detect broker format
    if "Ticket" in df.columns:
        # T4Trade
        df["Open Time"] = pd.to_datetime(df["Open Time"], errors="coerce")
        df["Close Time"] = pd.to_datetime(df["Close Time"], errors="coerce")

        df["Open Time"] = df["Open Time"].dt.tz_localize(
            "Europe/Rome",
            ambiguous="infer",
            nonexistent="shift_forward",
        )
        df["Close Time"] = df["Close Time"].dt.tz_localize(
            "Europe/Rome",
            ambiguous="infer",
            nonexistent="shift_forward",
        )

        df["Open Time"] = df["Open Time"].dt.tz_convert("America/New_York")
        df["Close Time"] = df["Close Time"].dt.tz_convert("America/New_York")

        df_std = df.rename(columns=t4trade_map)
        df_std["account"] = "T4Trade"

    elif "ID" in df.columns:
        # Topstep
        df_std = df.rename(columns=topstep_map)
        df_std["account"] = "Topstep"
        for col in ["gross_pnl", "swap", "fees"]:
            df_std[col] = (
                pd.to_numeric(df_std[col], errors="coerce").fillna(0)
            )
        df_std["net_pnl"] = (df_std["gross_pnl"] + df_std["swap"] + df_std["fees"])

    elif "Position ID" in df.columns:
        # PrimeXBT
        df_std = df.rename(columns=primexbt_map)
        df_std["account"] = "PrimeXBT"
        df_std["net_pnl"] = df_std["gross_pnl"]

    elif "Contracts" in df.columns:
        # Bybit
        df_std = df.rename(columns=bybit_map)
        df_std["account"] = "Bybit"
    elif "orderId" in df.columns:
        df_std = df.rename(columns=tradovate_map)
        df_std["account"] = "Tradovate"

    else:
        raise ValueError("Unrecognized broker CSV format.")

    # Normalize type
    df_std["type"] = df_std["type"].replace(
        {"BUY_LIMIT": "BUY", "SELL_LIMIT": "SELL"}
    )
    df_std["type"] = df_std["type"].replace(
        {"BUY": "Long", "SELL": "Short", "Long": "Long", "Short": "Short"}
    )

    # Ticker & market
    if std_ticker and "ticker" in df_std.columns:
        df_std["ticker"] = df_std["ticker"].replace(STD_TICKER_MAP)

    # fill market from asset class map; fallback to "Unknown"
    df_std["market"] = [
        get_asset_class(str(t)) for t in df_std["ticker"]
    ]

    # Ensure all columns exist
    for c in cols:
        if c not in df_std.columns:
            df_std[c] = 0.0 if c in ["fees", "swap", "cumulative_pnl"] else pd.NA

    # Datetimes
    df_std["entry_time"] = pd.to_datetime(df_std["entry_time"], utc=True, errors="coerce"
)
    df_std["exit_time"] = pd.to_datetime(df_std["exit_time"], utc=True, errors="coerce")

    # Cumulative PnL
    if "net_pnl" in df_std.columns:
        df_std["cumulative_pnl"] = df_std["net_pnl"].cumsum().round(2)

    # Numeric casting
    for num_col in [
        "entry_price",
        "exit_price",
        "quantity",
        "fees",
        "swap",
        "gross_pnl",
        "net_pnl",
        "cumulative_pnl",
    ]:
        if num_col in df_std.columns:
            df_std[num_col] = pd.to_numeric(df_std[num_col], errors="coerce")

    # guarantee market is never null/NaN → DB requires NOT NULL
    df_std["market"] = df_std["market"].fillna("Unknown")

    df_std = df_std.drop_duplicates(subset=["id"], keep="last")


    return df_std[cols]

