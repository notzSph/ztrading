# apps/api/app/services/trade_import.py
from __future__ import annotations

from io import StringIO

import pandas as pd

from app.models.trade import TradeType

STD_TICKER_MAP = {
    "US500_H5": "ES",
    "US500_M5": "ES",
    "/ES": "ES",
    "/MES": "ES",

    "/NQ": "NQ",
    "/MNQ": "NQ",
    "US100_H5": "NQ",
    "US100_M5": "NQ",
    "NASDAQ": "NQ",

    "/YM": "YM",
    "/MYM": "YM",
    "US30_H5": "YM",
    "US30_M5": "YM",

    "GER30": "FDAX",

    "WTICash": "CL",

    "EURUSD": "6E",

    "NAT.GAS_Z4": "NG",

    "Italy40Cash": "IT",
}

ASSET_CLASS_MAP = {
    "Indices": ["ES", "NQ", "YM", "RTY", "FDAX", "IT", "FESX"],
    "Forex": ["DX", "6A", "6B", "6C", "6E", "6J", "6N"],
    "Bonds": ["ZB", "ZN", "ZF", "FGBL", "FGBM", "FBTP", "FGBX"],
    "Commodities": [
        "GC", "SI", "HG", "CL", "RB", "HO", "PA", "PL",
        "NG", "ULS", "BRN", "ZC", "ZL", "ZM", "ZO", "ZR",
        "ZS", "ZW", "CC", "KC", "OJ", "SB", "DC", "GF", "HE", "LE",
    ],
}


def get_asset_class(ticker: str) -> str:
    for asset_class, symbols in ASSET_CLASS_MAP.items():
        if ticker in symbols:
            return asset_class
    return "Unknown"


def standardize_trades_from_csv_text(
    csv_text: str,
    std_ticker: bool = True,
) -> pd.DataFrame:
    """
    Standardize broker-specific trade CSV (as text) into a common schema.

    Returns a DataFrame with columns:

    ['id', 'account', 'market', 'ticker', 'entry_time', 'entry_price',
     'exit_time', 'exit_price', 'type', 'quantity', 'fees', 'swap',
     'gross_pnl', 'net_pnl', 'cumulative_pnl']
    """
    df = pd.read_csv(StringIO(csv_text))

    t4trade_map = {
        "Ticket": "id",
        "Instrument": "ticker",
        "Open Time": "entry_time",
        "Open Price": "entry_price",
        "Close Time": "exit_time",
        "Close Price": "exit_price",
        "Type": "type",
        "Lots": "quantity",
        "Commission": "fees",
        "Swap": "swap",
        "Profit": "gross_pnl",
        "Sum": "net_pnl",
    }

    topstep_map = {
        "ID": "id",
        "Symbol": "ticker",
        "Size": "quantity",
        "Open Time": "entry_time",
        "Close Time": "exit_time",
        "Open Price": "entry_price",
        "Close Price": "exit_price",
        "Direction": "type",
        "P&L": "gross_pnl",
        "Fees": "fees",
        "Commissions": "swap",
    }

    primexbt_map = {
        "Position ID": "id",
        "Symbol": "ticker",
        "Open Time": "entry_time",
        "Open Price": "entry_price",
        "Close Time": "exit_time",
        "Close Price": "exit_price",
        "Direction": "type",
        "Size": "quantity",
        "Profit/Loss": "gross_pnl",
    }

    bybit_map = {
        "Contracts": "ticker",
        "Trade Type": "type",
        "Qty": "quantity",
        "Open Price": "entry_price",
        "Filled/Settlement Time(UTC+0)": "exit_time",
        "Filled Price": "exit_price",
        "Realized P&L": "net_pnl",
    }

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

    # ---- Detect broker format ----
    if "Ticket" in df.columns:
        # T4Trade
        df["Open Time"] = pd.to_datetime(df["Open Time"], errors="coerce")
        df["Close Time"] = pd.to_datetime(df["Close Time"], errors="coerce")

        df["Open Time"] = df["Open Time"].dt.tz_localize(
            "Europe/Athens",
            ambiguous="infer",
            nonexistent="shift_forward",
        )
        df["Close Time"] = df["Close Time"].dt.tz_localize(
            "Europe/Athens",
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
        df_std["net_pnl"] = (
            df_std["gross_pnl"] + df_std["swap"] + df_std["fees"]
        )

    elif "Position ID" in df.columns:
        # PrimeXBT
        df_std = df.rename(columns=primexbt_map)
        df_std["account"] = "PrimeXBT"
        df_std["net_pnl"] = df_std["gross_pnl"]

    elif "Contracts" in df.columns:
        # Bybit
        df_std = df.rename(columns=bybit_map)
        df_std["account"] = "Bybit"

    else:
        raise ValueError("Unrecognized broker CSV format.")

    # ---- Normalize type ----
    df_std["type"] = df_std["type"].replace(
        {"BUY_LIMIT": "BUY", "SELL_LIMIT": "SELL"}
    )
    df_std["type"] = df_std["type"].replace(
        {"BUY": "Long", "SELL": "Short", "Long": "Long", "Short": "Short"}
    )

    # ---- Ticker & market ----
    if std_ticker and "ticker" in df_std.columns:
        df_std["ticker"] = df_std["ticker"].replace(STD_TICKER_MAP)

    # fill market from asset class map; fallback to "Unknown"
    df_std["market"] = [
        get_asset_class(str(t)) for t in df_std["ticker"]
    ]

    # ---- Ensure all columns exist ----
    for c in cols:
        if c not in df_std.columns:
            if c in ["fees", "swap", "cumulative_pnl"]:
                df_std[c] = 0.0
            else:
                df_std[c] = pd.NA

    # ---- Datetimes ----
    df_std["entry_time"] = pd.to_datetime(
        df_std["entry_time"], utc=True, errors="coerce"
    )
    df_std["exit_time"] = pd.to_datetime(
        df_std["exit_time"], utc=True, errors="coerce"
    )

    # ---- Cumulative PnL ----
    if "net_pnl" in df_std.columns:
        df_std["cumulative_pnl"] = df_std["net_pnl"].cumsum().round(2)

    # ---- Numeric casting ----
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
            df_std[num_col] = pd.to_numeric(
                df_std[num_col], errors="coerce"
            )

    # guarantee market is never null/NaN → DB requires NOT NULL
    df_std["market"] = df_std["market"].fillna("Unknown")

    return df_std[cols]
