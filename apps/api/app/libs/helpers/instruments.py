from __future__ import annotations

import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.libs.helpers.utils import ASSET_CLASS_MAP, EXCHANGE_MAP, STD_TICKER_MAP
from app.models.instrument import Instrument


_EMPTY_TICKER_VALUES = {"", "-", "NAN", "NONE"}
_ONE_DIGIT_FUTURES_DECADE_BASE = 2020
_FUTURES_ROOTS = frozenset(
    {
        symbol
        for symbols in EXCHANGE_MAP.values()
        for symbol in symbols
    }
    | {"M2K", "MES", "MNQ", "MYM"}
)
_FUTURES_ROOTS_BY_LENGTH = tuple(sorted(_FUTURES_ROOTS, key=len, reverse=True))


@dataclass(frozen=True, slots=True)
class InstrumentResolution:
    trade_ticker: str
    symbol: str
    instrument_ticker: str | None
    market: str | None
    exchange: str | None


def normalize_trade_ticker(raw_ticker: str | None) -> str | None:
    candidate = _normalize_candidate(raw_ticker)
    if candidate is None:
        return None

    mapped = STD_TICKER_MAP.get(candidate)
    if mapped:
        return mapped

    compact_candidate = candidate.removeprefix("/")
    mapped = STD_TICKER_MAP.get(compact_candidate)
    if mapped:
        return mapped

    trimmed_candidate = compact_candidate.split(".", maxsplit=1)[0]

    futures_contract = _parse_futures_contract(trimmed_candidate)
    if futures_contract is not None:
        return futures_contract[1]

    return trimmed_candidate


def resolve_instrument(raw_ticker: str | None) -> InstrumentResolution | None:
    trade_ticker = normalize_trade_ticker(raw_ticker)
    if trade_ticker is None:
        return None

    futures_contract = _parse_futures_contract(trade_ticker)
    if futures_contract is not None:
        symbol = futures_contract[0]
        instrument_ticker = futures_contract[1]
    else:
        symbol = trade_ticker
        instrument_ticker = trade_ticker if trade_ticker not in _FUTURES_ROOTS else None

    return InstrumentResolution(
        trade_ticker=trade_ticker,
        symbol=symbol,
        instrument_ticker=instrument_ticker,
        market=_lookup_map_value(symbol, ASSET_CLASS_MAP),
        exchange=_lookup_map_value(symbol, EXCHANGE_MAP),
    )


def get_asset_class(ticker_or_symbol: str | None) -> str | None:
    symbol = extract_product_symbol(ticker_or_symbol)
    if symbol is None:
        return None

    return _lookup_map_value(symbol, ASSET_CLASS_MAP)


def get_exchange(ticker_or_symbol: str | None) -> str | None:
    symbol = extract_product_symbol(ticker_or_symbol)
    if symbol is None:
        return None

    return _lookup_map_value(symbol, EXCHANGE_MAP)


def extract_product_symbol(ticker_or_symbol: str | None) -> str | None:
    resolution = resolve_instrument(ticker_or_symbol)
    return resolution.symbol if resolution is not None else None


def is_exact_instrument_ticker(ticker_or_symbol: str | None) -> bool:
    resolution = resolve_instrument(ticker_or_symbol)
    if resolution is None:
        return False
    return resolution.instrument_ticker == resolution.trade_ticker


def resolve_instrument_scope(
    ticker_or_symbol: str | None,
) -> tuple[InstrumentResolution, str] | None:
    resolution = resolve_instrument(ticker_or_symbol)
    if resolution is None:
        return None

    scope_type = (
        "ticker"
        if resolution.instrument_ticker == resolution.trade_ticker
        else "symbol"
    )
    return resolution, scope_type


def trade_matches_instrument_scope(
    *,
    scope_type: str,
    resolution: InstrumentResolution,
    trade_ticker: str | None,
    instrument_ticker: str | None = None,
    instrument_symbol: str | None = None,
) -> bool:
    if scope_type == "ticker":
        if resolution.instrument_ticker is None:
            return False

        if instrument_ticker:
            return instrument_ticker == resolution.instrument_ticker

        return normalize_trade_ticker(trade_ticker) == resolution.instrument_ticker

    if instrument_symbol:
        return instrument_symbol == resolution.symbol

    return extract_product_symbol(trade_ticker) == resolution.symbol


def get_chart_instrument(db: Session, symbol: str | None) -> Instrument | None:
    chart_symbol = extract_product_symbol(symbol)
    if chart_symbol is None:
        return None

    root_instrument = _get_root_instrument(db, chart_symbol)
    if root_instrument is not None:
        return root_instrument

    return (
        db.execute(
            select(Instrument).where(
                Instrument.symbol == chart_symbol,
                Instrument.ticker == chart_symbol,
            )
        )
        .scalars()
        .first()
    )


def get_or_create_chart_instrument(db: Session, symbol: str) -> Instrument:
    existing = get_chart_instrument(db, symbol)
    if existing is not None:
        return existing

    resolution = resolve_instrument(symbol)
    if resolution is None:
        raise ValueError("A chart symbol is required to create an instrument.")

    instrument_ticker = resolution.instrument_ticker
    if instrument_ticker != resolution.symbol:
        instrument_ticker = None

    instrument = Instrument(
        ticker=instrument_ticker,
        symbol=resolution.symbol,
        market=resolution.market,
        exchange=resolution.exchange,
    )
    db.add(instrument)
    db.flush()
    return instrument


def get_or_create_trade_instrument(
    db: Session,
    trade_ticker: str | None,
    fallback_market: str | None = None,
) -> Instrument | None:
    resolution = resolve_instrument(trade_ticker)
    if resolution is None:
        return None

    root_instrument = _get_root_instrument(db, resolution.symbol)

    if resolution.instrument_ticker is None:
        if root_instrument is not None:
            _fill_instrument_metadata(
                root_instrument,
                market=resolution.market or fallback_market,
                exchange=resolution.exchange,
            )
            db.flush()
            return root_instrument

        instrument = Instrument(
            ticker=None,
            symbol=resolution.symbol,
            market=resolution.market or fallback_market,
            exchange=resolution.exchange,
        )
        db.add(instrument)
        db.flush()
        return instrument

    exact_instrument = (
        db.execute(
            select(Instrument).where(Instrument.ticker == resolution.instrument_ticker)
        )
        .scalars()
        .first()
    )
    if exact_instrument is not None:
        _fill_instrument_metadata(
            exact_instrument,
            symbol=resolution.symbol,
            name=root_instrument.name if root_instrument is not None else None,
            market=resolution.market or fallback_market,
            exchange=resolution.exchange,
            asset_type=root_instrument.asset_type if root_instrument is not None else None,
        )
        db.flush()
        return exact_instrument

    if resolution.instrument_ticker == resolution.symbol and root_instrument is not None:
        root_instrument.ticker = resolution.instrument_ticker
        _fill_instrument_metadata(
            root_instrument,
            market=resolution.market or fallback_market,
            exchange=resolution.exchange,
        )
        db.flush()
        return root_instrument

    instrument = Instrument(
        ticker=resolution.instrument_ticker,
        symbol=resolution.symbol,
        name=root_instrument.name if root_instrument is not None else None,
        market=(root_instrument.market if root_instrument is not None else None)
        or resolution.market
        or fallback_market,
        exchange=(root_instrument.exchange if root_instrument is not None else None)
        or resolution.exchange,
        asset_type=root_instrument.asset_type if root_instrument is not None else None,
    )
    db.add(instrument)
    db.flush()
    return instrument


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


def _lookup_map_value(symbol: str, mapping: dict[str, list[str]]) -> str | None:
    for mapped_value, symbols in mapping.items():
        if symbol in symbols:
            return mapped_value
    return None


def _fill_instrument_metadata(
    instrument: Instrument,
    *,
    symbol: str | None = None,
    name: str | None = None,
    market: str | None = None,
    exchange: str | None = None,
    asset_type: str | None = None,
) -> None:
    if symbol and not instrument.symbol:
        instrument.symbol = symbol
    if name and not instrument.name:
        instrument.name = name
    if market and not instrument.market:
        instrument.market = market
    if exchange and not instrument.exchange:
        instrument.exchange = exchange
    if asset_type and not instrument.asset_type:
        instrument.asset_type = asset_type


def _get_root_instrument(db: Session, symbol: str) -> Instrument | None:
    return (
        db.execute(
            select(Instrument).where(
                Instrument.symbol == symbol,
                Instrument.ticker.is_(None),
            )
        )
        .scalars()
        .first()
    )
