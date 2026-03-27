from __future__ import annotations

from io import StringIO

import re
import pandas as pd

from app.models.trade import TradeType
from app.libs.helpers.utils import (
    STD_TICKER_MAP,
    ASSET_CLASS_MAP,
    TOPSTEP_MAP,
    T4TRADE_MAP,
    PRIMEXBT_MAP,
    BYBIT_MAP,
    TRADOVATE_MAP,
    CMC_PRODUCT_MAP,
    CMC_ENTRY_TYPES,
    CMC_EXIT_TYPES,
)


def get_asset_class(ticker: str) -> str:
    """
    Map a ticker/symbol to an asset class using ASSET_CLASS_MAP.

    Handles common futures prefixes (e.g. ES, NQ) with contract suffixes like
    'ESH6', 'ESU2026', 'NQH26', 'CLM6', etc. Also handles separators
    (e.g. 'ESZ6.CME').
    """
    if not ticker:
        return "Unknown"

    t = str(ticker).strip().upper()

    # Special handling for non-futures FX pairs / crypto labels that may come from CMC
    if "/" in t:
        fx_roots = {"EUR/USD", "GBP/USD", "AUD/USD", "USD/CAD", "USD/CHF", "EUR/GBP", "EUR/JPY"}
        if t in fx_roots:
            return "Forex"

    if t in {"BTC", "BITCOIN", "BITCOIN (USD)"}:
        return "Commodities"

    # Remove common suffixes like ".CME", "-PERP", etc (keep left side)
    t = re.split(r"[.\-/_ ]", t, maxsplit=1)[0]

    # Extract leading alpha+digits root (e.g. ES from ESH6, CL from CLM2026, 6E from 6EH6)
    m = re.match(r"^([A-Z]+|\d[A-Z])", t)
    root = m.group(1) if m else t

    for asset_class, roots in ASSET_CLASS_MAP.items():
        if root in roots:
            return asset_class

    return "Unknown"


def _parse_cmc_number(x) -> float | pd.NA:
    if pd.isna(x):
        return pd.NA

    s = str(x).strip().replace('"', "")
    if s in {"", "-", "nan", "None"}:
        return pd.NA

    s = s.replace(".", "").replace(",", ".")
    return pd.to_numeric(s, errors="coerce")


def _parse_cmc_qty(x) -> float | pd.NA:
    if pd.isna(x):
        return pd.NA

    s = str(x).strip().replace('"', "")
    if s in {"", "-", "nan", "None"}:
        return pd.NA

    s = s.replace(" Unità", "").replace(" Importo", "")
    s = s.replace(".", "").replace(",", ".")
    return pd.to_numeric(s, errors="coerce")


def _parse_cmc_datetime(series: pd.Series) -> pd.Series:
    dt = pd.to_datetime(series, format="%d %b %Y %H:%M:%S", errors="coerce")
    dt = dt.dt.tz_localize(
        "Europe/Rome",
        ambiguous="infer",
        nonexistent="shift_forward",
    )
    return dt.dt.tz_convert("UTC")


def _cmc_side(label: str):
    s = str(label).lower()
    if "vend" in s:
        return "Short"
    if "acquist" in s:
        return "Long"
    return pd.NA


def parse_cmc_markets_csv(src: str, std_ticker: bool = True) -> pd.DataFrame:
    """
    Parse CMC Markets event-log CSV into the platform standardized trade schema.

    Notes:
    - CMC export is an event stream, not a 1-row-per-closed-trade ledger.
    - Financing rows ("Costo di Mantenimento") are aggregated into swap.
    - Partial closes create multiple standardized rows.
    - Financing is prorated across partial closes by quantity.
    """
    df = pd.read_csv(
        StringIO(src),
        sep=";",
        dtype=str,
        encoding="utf-8-sig",
    )

    df = df.copy()
    df.columns = [c.strip() for c in df.columns]
    df = df.fillna("-")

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

    # Parse raw fields
    df["event_time"] = _parse_cmc_datetime(df["DATA/ORA"])
    df["price_num"] = df["PREZZO"].map(_parse_cmc_number)
    df["qty_num"] = df["UNITÀ/IMPORTO"].map(_parse_cmc_qty)
    df["amount_eur_num"] = df["IMPORTO (EUR)"].map(_parse_cmc_number)
    df["financing_eur_num"] = df["COSTO DI MANTENIMENTO (EUR)"].map(_parse_cmc_number)

    is_executed = df["NEGOZIAZIONE#"].ne("-")
    is_financing = df["TIPO"].eq("Costo di Mantenimento")
    is_exit = df["TIPO"].isin(CMC_EXIT_TYPES)

    # Entry rows can be direct market executions or executed pending orders
    is_entry = (
        df["TIPO"].isin(CMC_ENTRY_TYPES)
        | (
            is_executed
            & df["TIPO"].str.contains("Ordine", na=False)
            & ~is_exit
            & ~is_financing
        )
    )

    entries = df[is_entry].copy()
    exits = df[is_exit].copy()
    financing = df[is_financing & df["PRODOTTO"].ne("Conto")].copy()

    # Position key = the opening order id
    entries["position_id"] = entries["ORDINE #"]
    exits["position_id"] = exits["ORDINE REL.#"].where(
        exits["ORDINE REL.#"].ne("-"),
        exits["ORDINE #"],
    )
    financing["position_id"] = financing["ORDINE #"]

    entries["type"] = entries["TIPO"].map(_cmc_side)

    # Keep one canonical opening row per position_id
    entries = (
        entries.sort_values(["position_id", "event_time"])
        .drop_duplicates(subset=["position_id"], keep="last")
    )

    financing_sum = (
        financing.groupby("position_id", dropna=False)["financing_eur_num"]
        .sum(min_count=1)
        .rename("swap_total")
        .reset_index()
    )

    trades = exits.merge(
        entries[
            [
                "position_id",
                "PRODOTTO",
                "event_time",
                "price_num",
                "qty_num",
                "type",
            ]
        ].rename(
            columns={
                "PRODOTTO": "entry_product",
                "event_time": "entry_time",
                "price_num": "entry_price",
                "qty_num": "entry_qty",
            }
        ),
        on="position_id",
        how="left",
    )

    trades = trades.merge(financing_sum, on="position_id", how="left")

    trades["ticker"] = trades["entry_product"].replace(CMC_PRODUCT_MAP)

    if std_ticker:
        trades["ticker"] = trades["ticker"].replace(STD_TICKER_MAP)

    trades["id"] = trades["NEGOZIAZIONE#"].where(
        trades["NEGOZIAZIONE#"].ne("-"),
        trades["ORDINE #"],
    )
    trades["account"] = "CMC Markets"
    trades["exit_time"] = trades["event_time"]
    trades["exit_price"] = trades["price_num"]

    # close quantity for the current standardized row
    trades["quantity"] = trades["qty_num"]

    # Realized pnl appears in IMPORTO (EUR) on exit rows
    trades["gross_pnl"] = trades["amount_eur_num"]
    trades["fees"] = 0.0

    # Financing aggregated per position and prorated across partial closes
    total_closed_qty = trades.groupby("position_id")["quantity"].transform("sum")
    trades["swap"] = (
        trades["swap_total"].fillna(0) * trades["quantity"] / total_closed_qty
    )

    # Keep swap as positive cost
    trades["net_pnl"] = (
        trades["gross_pnl"].fillna(0)
        - trades["fees"].fillna(0)
        - trades["swap"].fillna(0)
    )

    trades["market"] = trades["ticker"].map(get_asset_class).fillna("Unknown")
    trades["cumulative_pnl"] = trades["net_pnl"].cumsum().round(2)

    df_std = trades[
        [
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
    ].copy()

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
        df_std[num_col] = pd.to_numeric(df_std[num_col], errors="coerce")

    # guarantee market is never null/NaN → DB requires NOT NULL
    df_std["market"] = df_std["market"].fillna("Unknown")

    # prefer keeping one row per realized close execution
    df_std = df_std.drop_duplicates(subset=["id"], keep="last")

    return df_std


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

    # CMC must be detected before generic pd.read_csv() because it uses ';'
    src_head = src[:1000]
    if "DATA/ORA" in src_head and "ORDINE #" in src_head and "PRODOTTO" in src_head:
        return parse_cmc_markets_csv(src, std_ticker=std_ticker)[cols]

    df = pd.read_csv(StringIO(src))

    tradovate_map = TRADOVATE_MAP
    t4trade_map = T4TRADE_MAP
    topstep_map = TOPSTEP_MAP
    primexbt_map = PRIMEXBT_MAP
    bybit_map = BYBIT_MAP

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
            df_std[col] = pd.to_numeric(df_std[col], errors="coerce").fillna(0)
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

    elif "orderId" in df.columns:
        # Tradovate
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
    df_std["market"] = [get_asset_class(str(t)) for t in df_std["ticker"]]

    # Ensure all columns exist
    for c in cols:
        if c not in df_std.columns:
            df_std[c] = 0.0 if c in ["fees", "swap", "cumulative_pnl"] else pd.NA

    # Datetimes
    df_std["entry_time"] = pd.to_datetime(
        df_std["entry_time"], utc=True, errors="coerce"
    )
    df_std["exit_time"] = pd.to_datetime(
        df_std["exit_time"], utc=True, errors="coerce"
    )

    # Numeric casting
    for num_col in [
        "entry_price",
        "exit_price",
        "quantity",
        "fees",
        "swap",
        "gross_pnl",
        "net_pnl",
    ]:
        if num_col in df_std.columns:
            df_std[num_col] = pd.to_numeric(df_std[num_col], errors="coerce")
    
    # force finite numeric values for response model compatibility
    for num_col in ["fees", "swap", "gross_pnl", "net_pnl"]:
        if num_col in df_std.columns:
            df_std[num_col] = df_std[num_col].fillna(0.0)
    
    # Cumulative PnL must be computed from finite net_pnl
    df_std["cumulative_pnl"] = df_std["net_pnl"].fillna(0.0).cumsum().round(2)
    # guarantee market is never null/NaN → DB requires NOT NULL
    df_std["market"] = df_std["market"].fillna("Unknown")

    df_std = df_std.drop_duplicates(subset=["id"], keep="last")

    return df_std[cols]