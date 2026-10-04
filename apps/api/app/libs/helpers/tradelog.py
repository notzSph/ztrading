from __future__ import annotations

from io import StringIO
from numbers import Real

import pandas as pd

from app.libs.helpers.instruments import (
    get_asset_class as resolve_asset_class,
    normalize_trade_ticker,
)
from app.libs.helpers.timestamps import (
    get_iana_timezone,
    localize_trade_wall_time,
    parse_ohlc_timestamp,
)
from app.models.trade import TradeType
from app.libs.helpers.utils import (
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
    return resolve_asset_class(ticker) or "Unknown"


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


def _parse_trade_datetime(value: object, source_timezone: str) -> pd.Timestamp:
    """Parse a broker timestamp as one instant under the import timezone contract."""
    if pd.isna(value):
        return pd.NaT

    if isinstance(value, Real) or (
        isinstance(value, str)
        and value.strip().lstrip("+-").replace(".", "", 1).isdigit()
    ):
        return pd.Timestamp(parse_ohlc_timestamp(value))

    try:
        parsed = pd.to_datetime(value, errors="raise")
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError(
            f"CSV contains an invalid trade timestamp: {value!r}"
        ) from exc

    if isinstance(parsed, pd.DatetimeIndex):
        raise ValueError(f"CSV contains an invalid trade timestamp: {value!r}")
    timestamp = pd.Timestamp(parsed)
    if timestamp.tzinfo is not None and timestamp.utcoffset() is not None:
        return timestamp.tz_convert("UTC")
    return pd.Timestamp(
        localize_trade_wall_time(timestamp.to_pydatetime(), source_timezone)
    )


def _normalize_trade_datetimes(df: pd.DataFrame, source_timezone: str) -> None:
    for column in ("entry_time", "exit_time"):
        try:
            df[column] = df[column].map(
                lambda value: _parse_trade_datetime(value, source_timezone)
            )
        except ValueError as exc:
            raise ValueError(f"Invalid {column}: {exc}") from exc


def _parse_cmc_datetime(series: pd.Series, source_timezone: str) -> pd.Series:
    italian_months = {
        "Gen": "Jan",
        "Feb": "Feb",
        "Mar": "Mar",
        "Apr": "Apr",
        "Mag": "May",
        "Giu": "Jun",
        "Lug": "Jul",
        "Ago": "Aug",
        "Set": "Sep",
        "Ott": "Oct",
        "Nov": "Nov",
        "Dic": "Dec",
    }
    normalized = series.astype(str)
    for italian, english in italian_months.items():
        normalized = normalized.str.replace(
            f" {italian} ",
            f" {english} ",
            regex=False,
        )

    return normalized.map(
        lambda value: _parse_trade_datetime(value, source_timezone)
    )


def _cmc_side(label: str):
    s = str(label).lower()
    if "vend" in s:
        return "Short"
    if "acquist" in s:
        return "Long"
    return pd.NA


def parse_cmc_markets_csv(
    src: str,
    std_ticker: bool = True,
    *,
    source_timezone: str | None = None,
) -> pd.DataFrame:
    """
    Parse CMC Markets event-log CSV into the platform standardized trade schema.

    Notes:
    - CMC export is an event stream, not a 1-row-per-closed-trade ledger.
    - Financing rows ("Costo di Mantenimento") are aggregated into swap.
    - Partial closes create multiple standardized rows.
    - Financing is prorated across partial closes by quantity.
    """
    if source_timezone is None:
        raise ValueError("source_timezone is required for broker CSV timestamps")
    get_iana_timezone(source_timezone)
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
    df["event_time"] = _parse_cmc_datetime(df["DATA/ORA"], source_timezone)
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
        trades["ticker"] = trades["ticker"].map(
            lambda ticker: normalize_trade_ticker(ticker) or ticker
        )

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
    *,
    source_timezone: str | None = None,
) -> pd.DataFrame:
    """
    Standardize broker-specific trade CSV (as text) into a common schema.

    Returns a DataFrame with columns:

    ['id', 'account', 'market', 'ticker', 'entry_time', 'entry_price',
     'exit_time', 'exit_price', 'type', 'quantity', 'fees', 'swap',
     'gross_pnl', 'net_pnl', 'cumulative_pnl']
    """
    if source_timezone is None:
        raise ValueError("source_timezone is required for broker CSV timestamps")
    get_iana_timezone(source_timezone)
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
        return parse_cmc_markets_csv(
            src,
            source_timezone=source_timezone,
            std_ticker=std_ticker,
        )[cols]

    df = pd.read_csv(StringIO(src))

    tradovate_map = TRADOVATE_MAP
    t4trade_map = T4TRADE_MAP
    topstep_map = TOPSTEP_MAP
    primexbt_map = PRIMEXBT_MAP
    bybit_map = BYBIT_MAP

    # Detect broker format
    if "Ticket" in df.columns:
        # T4Trade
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
        df_std["ticker"] = df_std["ticker"].map(
            lambda ticker: normalize_trade_ticker(ticker) or ticker
        )

    # fill market from asset class map; fallback to "Unknown"
    df_std["market"] = [get_asset_class(str(t)) for t in df_std["ticker"]]

    # Ensure all columns exist
    for c in cols:
        if c not in df_std.columns:
            df_std[c] = 0.0 if c in ["fees", "swap", "cumulative_pnl"] else pd.NA

    # Datetimes
    _normalize_trade_datetimes(df_std, source_timezone)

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
    
    # De-duplicate before aggregation so repeated broker rows cannot inflate the
    # ledger. Realized P&L is chronological by exit; entry and external ID make
    # equal-exit ordering deterministic without relying on CSV row order.
    df_std = df_std.drop_duplicates(subset=["id"], keep="last")
    df_std = df_std.sort_values(
        ["exit_time", "entry_time", "id"],
        kind="stable",
    ).copy()
    df_std["cumulative_pnl"] = df_std["net_pnl"].fillna(0.0).cumsum().round(2)
    # guarantee market is never null/NaN → DB requires NOT NULL
    df_std["market"] = df_std["market"].fillna("Unknown")

    return df_std[cols]
