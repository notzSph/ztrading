"""refactor instrument canonical metadata

Revision ID: c6f9d7d3a4b2
Revises: 030a05a26333
Create Date: 2026-04-05 00:00:00.000000

"""
from __future__ import annotations

import re
from typing import Any, Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "c6f9d7d3a4b2"
down_revision: Union[str, Sequence[str], None] = "030a05a26333"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_STD_TICKER_MAP = {
    "US500_H5": "ES",
    "US500_M5": "ES",
    "/ES": "ES",
    "/MES": "MES",
    "US SPX 500 - Gui 2026": "ES",
    "/NQ": "NQ",
    "/MNQ": "MNQ",
    "US100_H5": "NQ",
    "US100_M5": "NQ",
    "NASDAQ": "NQ",
    "US NDAQ 100 - Gui 2026": "NQ",
    "/YM": "YM",
    "/MYM": "MYM",
    "US30_H5": "YM",
    "US30_M5": "YM",
    "GER30": "FDAX",
    "Germany 40 - Gui 2026": "FDAX",
    "WTICASH": "WTI",
    "USCRUDEOIL": "WTI",
    "UKCRUDEOIL": "WTI",
    "NAT.GAS_Z4": "NG",
    "ITALY40CASH": "IT",
    "BITCOIN (USD)": "BTCUSD",
}
_ASSET_CLASS_MAP = {
    "Indices": ["ES", "MES", "NQ", "MNQ", "YM", "MYM", "RTY", "FDAX", "IT", "FESX"],
    "Forex": [
        "DX",
        "6A",
        "6B",
        "6C",
        "6E",
        "6J",
        "6N",
        "EURUSD",
        "GBPUSD",
        "AUDUSD",
        "USDCHF",
        "USDCAD",
        "USDJPY",
        "EURGBP",
        "NZDUSD",
        "EURJPY",
        "GBPJPY",
    ],
    "Bonds": ["ZB", "ZN", "ZF", "FGBL", "FGBM", "FBTP", "FGBX"],
    "Commodities": [
        "GC",
        "SI",
        "HG",
        "CL",
        "RB",
        "HO",
        "PA",
        "PL",
        "NG",
        "ULS",
        "BRN",
        "ZC",
        "ZL",
        "ZM",
        "ZO",
        "ZR",
        "ZS",
        "ZW",
        "CC",
        "KC",
        "OJ",
        "SB",
        "DC",
        "GF",
        "HE",
        "LE",
        "GOLD",
        "SILVER",
        "USCRUDEOIL",
        "WTI",
    ],
    "Crypto": ["BTCUSD", "ETHUSD", "BNBUSD", "SOLUSD"],
}
_EXCHANGE_MAP = {
    "CBOT_MINI": ["YM"],
    "CME_MINI": ["ES", "NQ", "RTY"],
    "CME": ["6A", "6B", "6C", "6E", "6J", "6N", "DC", "GF", "HE", "LE"],
    "CBOT": ["ZB", "ZN", "ZF", "ZC", "ZL", "ZM", "ZO", "ZR", "ZS", "ZW"],
    "COMEX": ["GC", "SI", "HG"],
    "NYMEX": ["CL", "RB", "HO", "PA", "PL", "NG"],
    "EUREX": ["FGBL", "FGBM", "FBTP", "FDAX", "FESX", "FGBX"],
    "ICEUS": ["DX", "CC", "KC", "OJ", "SB"],
    "ICEEUR": ["ULS", "BRN"],
}
_EMPTY_TICKER_VALUES = {"", "-", "NAN", "NONE"}
_ONE_DIGIT_FUTURES_DECADE_BASE = 2020
_FUTURES_ROOTS = frozenset(
    {
        symbol
        for symbols in _EXCHANGE_MAP.values()
        for symbol in symbols
    }
    | {"MES", "MNQ", "MYM"}
)
_FUTURES_ROOTS_BY_LENGTH = tuple(sorted(_FUTURES_ROOTS, key=len, reverse=True))


def upgrade() -> None:
    op.add_column("instruments", sa.Column("ticker", sa.String(), nullable=True))
    op.drop_index(op.f("ix_instruments_symbol"), table_name="instruments")
    op.create_index("ix_instruments_symbol", "instruments", ["symbol"], unique=False)
    op.create_index("ix_instruments_ticker", "instruments", ["ticker"], unique=False)

    connection = op.get_bind()
    instruments = sa.table(
        "instruments",
        sa.column("id", sa.Integer()),
        sa.column("ticker", sa.String()),
        sa.column("symbol", sa.String()),
        sa.column("name", sa.String()),
        sa.column("market", sa.String()),
        sa.column("exchange", sa.String()),
        sa.column("asset_type", sa.String()),
    )
    trades = sa.table(
        "trades",
        sa.column("pk", sa.Integer()),
        sa.column("instrument_id", sa.Integer()),
        sa.column("ticker", sa.String()),
        sa.column("market", sa.String()),
    )

    instrument_by_ticker: dict[str, dict[str, Any]] = {}
    root_instrument_by_symbol: dict[str, dict[str, Any]] = {}

    existing_instruments = connection.execute(
        sa.select(
            instruments.c.id,
            instruments.c.ticker,
            instruments.c.symbol,
            instruments.c.name,
            instruments.c.market,
            instruments.c.exchange,
            instruments.c.asset_type,
        )
    ).mappings()

    for row in existing_instruments:
        instrument_row = dict(row)
        safe_exact_ticker = _exact_symbol_ticker(instrument_row["symbol"])
        update_values: dict[str, Any] = {}

        if safe_exact_ticker is not None:
            update_values["ticker"] = safe_exact_ticker
            instrument_row["ticker"] = safe_exact_ticker

        if not instrument_row["market"]:
            market = _lookup_map_value(instrument_row["symbol"], _ASSET_CLASS_MAP)
            if market is not None:
                update_values["market"] = market
                instrument_row["market"] = market

        if not instrument_row["exchange"]:
            exchange = _lookup_map_value(instrument_row["symbol"], _EXCHANGE_MAP)
            if exchange is not None:
                update_values["exchange"] = exchange
                instrument_row["exchange"] = exchange

        if update_values:
            connection.execute(
                sa.update(instruments)
                .where(instruments.c.id == instrument_row["id"])
                .values(**update_values)
            )

        if instrument_row["ticker"]:
            instrument_by_ticker[instrument_row["ticker"]] = instrument_row
        else:
            root_instrument_by_symbol[instrument_row["symbol"]] = instrument_row

    trade_rows = connection.execute(
        sa.select(
            trades.c.pk,
            trades.c.instrument_id,
            trades.c.ticker,
            trades.c.market,
        ).order_by(trades.c.pk)
    ).mappings()

    for trade_row in trade_rows:
        resolution = _resolve_instrument(trade_row["ticker"])
        if resolution is None:
            continue

        instrument_row = _get_or_create_trade_instrument(
            connection=connection,
            instruments=instruments,
            resolution=resolution,
            fallback_market=trade_row["market"],
            instrument_by_ticker=instrument_by_ticker,
            root_instrument_by_symbol=root_instrument_by_symbol,
        )

        if instrument_row["id"] != trade_row["instrument_id"]:
            connection.execute(
                sa.update(trades)
                .where(trades.c.pk == trade_row["pk"])
                .values(instrument_id=instrument_row["id"])
            )

    op.create_index(
        "uq_instruments_ticker_not_null",
        "instruments",
        ["ticker"],
        unique=True,
        postgresql_where=sa.text("ticker IS NOT NULL"),
    )
    op.create_index(
        "uq_instruments_symbol_root",
        "instruments",
        ["symbol"],
        unique=True,
        postgresql_where=sa.text("ticker IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_instruments_symbol_root", table_name="instruments")
    op.drop_index("uq_instruments_ticker_not_null", table_name="instruments")
    op.drop_index("ix_instruments_ticker", table_name="instruments")
    op.drop_index("ix_instruments_symbol", table_name="instruments")
    op.create_index(op.f("ix_instruments_symbol"), "instruments", ["symbol"], unique=True)
    op.drop_column("instruments", "ticker")


def _get_or_create_trade_instrument(
    *,
    connection,
    instruments,
    resolution: dict[str, Any],
    fallback_market: str | None,
    instrument_by_ticker: dict[str, dict[str, Any]],
    root_instrument_by_symbol: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    root_instrument = root_instrument_by_symbol.get(resolution["symbol"])

    if resolution["instrument_ticker"] is None:
        if root_instrument is not None:
            _fill_instrument_metadata(
                connection,
                instruments,
                root_instrument,
                market=resolution["market"] or fallback_market,
                exchange=resolution["exchange"],
            )
            return root_instrument

        instrument_row = _insert_instrument(
            connection,
            instruments,
            ticker=None,
            symbol=resolution["symbol"],
            name=None,
            market=resolution["market"] or fallback_market,
            exchange=resolution["exchange"],
            asset_type=None,
        )
        root_instrument_by_symbol[resolution["symbol"]] = instrument_row
        return instrument_row

    exact_instrument = instrument_by_ticker.get(resolution["instrument_ticker"])
    if exact_instrument is not None:
        _fill_instrument_metadata(
            connection,
            instruments,
            exact_instrument,
            market=resolution["market"] or fallback_market,
            exchange=resolution["exchange"],
            name=root_instrument["name"] if root_instrument is not None else None,
            asset_type=root_instrument["asset_type"] if root_instrument is not None else None,
        )
        return exact_instrument

    if resolution["instrument_ticker"] == resolution["symbol"] and root_instrument is not None:
        _fill_instrument_metadata(
            connection,
            instruments,
            root_instrument,
            ticker=resolution["instrument_ticker"],
            market=resolution["market"] or fallback_market,
            exchange=resolution["exchange"],
        )
        root_instrument_by_symbol.pop(resolution["symbol"], None)
        instrument_by_ticker[resolution["instrument_ticker"]] = root_instrument
        return root_instrument

    instrument_row = _insert_instrument(
        connection,
        instruments,
        ticker=resolution["instrument_ticker"],
        symbol=resolution["symbol"],
        name=root_instrument["name"] if root_instrument is not None else None,
        market=(root_instrument["market"] if root_instrument is not None else None)
        or resolution["market"]
        or fallback_market,
        exchange=(root_instrument["exchange"] if root_instrument is not None else None)
        or resolution["exchange"],
        asset_type=root_instrument["asset_type"] if root_instrument is not None else None,
    )
    instrument_by_ticker[resolution["instrument_ticker"]] = instrument_row
    return instrument_row


def _insert_instrument(
    connection,
    instruments,
    *,
    ticker: str | None,
    symbol: str,
    name: str | None,
    market: str | None,
    exchange: str | None,
    asset_type: str | None,
) -> dict[str, Any]:
    result = connection.execute(
        sa.insert(instruments).values(
            ticker=ticker,
            symbol=symbol,
            name=name,
            market=market,
            exchange=exchange,
            asset_type=asset_type,
        )
    )
    return {
        "id": result.inserted_primary_key[0],
        "ticker": ticker,
        "symbol": symbol,
        "name": name,
        "market": market,
        "exchange": exchange,
        "asset_type": asset_type,
    }


def _fill_instrument_metadata(
    connection,
    instruments,
    instrument_row: dict[str, Any],
    *,
    ticker: str | None = None,
    name: str | None = None,
    market: str | None = None,
    exchange: str | None = None,
    asset_type: str | None = None,
) -> None:
    update_values: dict[str, Any] = {}

    if ticker and not instrument_row["ticker"]:
        update_values["ticker"] = ticker
        instrument_row["ticker"] = ticker
    if name and not instrument_row["name"]:
        update_values["name"] = name
        instrument_row["name"] = name
    if market and not instrument_row["market"]:
        update_values["market"] = market
        instrument_row["market"] = market
    if exchange and not instrument_row["exchange"]:
        update_values["exchange"] = exchange
        instrument_row["exchange"] = exchange
    if asset_type and not instrument_row["asset_type"]:
        update_values["asset_type"] = asset_type
        instrument_row["asset_type"] = asset_type

    if update_values:
        connection.execute(
            sa.update(instruments)
            .where(instruments.c.id == instrument_row["id"])
            .values(**update_values)
        )


def _resolve_instrument(raw_ticker: str | None) -> dict[str, Any] | None:
    trade_ticker = _normalize_trade_ticker(raw_ticker)
    if trade_ticker is None:
        return None

    futures_contract = _parse_futures_contract(trade_ticker)
    if futures_contract is not None:
        symbol = futures_contract[0]
        instrument_ticker = futures_contract[1]
    else:
        symbol = trade_ticker
        instrument_ticker = trade_ticker if trade_ticker not in _FUTURES_ROOTS else None

    return {
        "trade_ticker": trade_ticker,
        "symbol": symbol,
        "instrument_ticker": instrument_ticker,
        "market": _lookup_map_value(symbol, _ASSET_CLASS_MAP),
        "exchange": _lookup_map_value(symbol, _EXCHANGE_MAP),
    }


def _normalize_trade_ticker(raw_ticker: str | None) -> str | None:
    candidate = _normalize_candidate(raw_ticker)
    if candidate is None:
        return None

    mapped = _STD_TICKER_MAP.get(candidate)
    if mapped:
        return mapped

    compact_candidate = candidate.removeprefix("/")
    mapped = _STD_TICKER_MAP.get(compact_candidate)
    if mapped:
        return mapped

    trimmed_candidate = compact_candidate.split(".", maxsplit=1)[0]

    futures_contract = _parse_futures_contract(trimmed_candidate)
    if futures_contract is not None:
        return futures_contract[1]

    return trimmed_candidate


def _normalize_candidate(raw_ticker: str | None) -> str | None:
    if raw_ticker is None:
        return None

    candidate = str(raw_ticker).strip().upper()
    if candidate in _EMPTY_TICKER_VALUES:
        return None
    return candidate


def _parse_futures_contract(candidate: str) -> tuple[str, str] | None:
    for root in _FUTURES_ROOTS_BY_LENGTH:
        if not candidate.startswith(root):
            continue

        remainder = candidate[len(root):]
        match = re.fullmatch(r"([FGHJKMNQUVXZ])(\d{1,4})", remainder)
        if match is None:
            continue

        year = _expand_contract_year(match.group(2))
        if year is None:
            return None

        month_code = match.group(1)
        return root, f"{root}{month_code}{year}"

    return None


def _expand_contract_year(raw_year: str) -> int | None:
    if len(raw_year) == 4:
        year = int(raw_year)
        return year if 2000 <= year <= 2099 else None

    if len(raw_year) == 2:
        return 2000 + int(raw_year)

    if len(raw_year) == 1:
        return _ONE_DIGIT_FUTURES_DECADE_BASE + int(raw_year)

    return None


def _exact_symbol_ticker(symbol: str | None) -> str | None:
    resolution = _resolve_instrument(symbol)
    if resolution is None:
        return None
    if resolution["instrument_ticker"] == resolution["symbol"]:
        return resolution["instrument_ticker"]
    return None


def _lookup_map_value(symbol: str, mapping: dict[str, list[str]]) -> str | None:
    for mapped_value, symbols in mapping.items():
        if symbol in symbols:
            return mapped_value
    return None
