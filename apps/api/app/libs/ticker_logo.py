from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from app.libs.helpers.utils import STD_TICKER_MAP


_WEB_TICKER_DIR = (
    Path(__file__).resolve().parents[4] / "apps" / "web" / "public" / "tickers"
)

_FOREX_LOGO_ALIASES = {
    "EUR": "EU",
}

_FOREX_PAIR_LOGO_ROOTS = {
    "EURGBP": "EUR",
    "EURJPY": "EUR",
    "GBPJPY": "GBP",
}

_SPECIAL_LOGO_ROOTS = {
    "FGBL": "EU",
    "M2K": "RTY",
    "MES": "ES",
    "MNQ": "NQ",
    "MYM": "YM",
    "WTI": "CL",
    "BRENT": "CL",
    "BZ": "CL",
    "GOLD": "GC",
    "SILVER": "SI",
}


@lru_cache(maxsize=1)
def get_ticker_logo_paths() -> dict[str, str]:
    if not _WEB_TICKER_DIR.exists():
        return {}

    return {
        path.stem.upper(): f"/tickers/{path.name}"
        for path in sorted(_WEB_TICKER_DIR.glob("*.svg"))
        if path.is_file()
    }


@lru_cache(maxsize=1)
def get_std_ticker_logo_aliases() -> dict[str, str]:
    return {
        str(source).strip().upper(): str(target).strip().upper()
        for source, target in STD_TICKER_MAP.items()
    }


def _resolve_normalized_ticker_logo(
    candidate: str,
    available_logos: dict[str, str],
) -> str | None:
    if candidate in available_logos:
        return available_logos[candidate]

    special_logo_root = _SPECIAL_LOGO_ROOTS.get(candidate)
    if special_logo_root:
        return available_logos.get(special_logo_root)

    pair_logo_root = _FOREX_PAIR_LOGO_ROOTS.get(candidate)
    if pair_logo_root:
        forex_logo_key = _FOREX_LOGO_ALIASES.get(pair_logo_root, pair_logo_root)
        return available_logos.get(forex_logo_key)

    if len(candidate) == 6 and (candidate.startswith("USD") or candidate.endswith("USD")):
        forex_root = candidate[3:] if candidate.startswith("USD") else candidate[:3]
        forex_logo_key = _FOREX_LOGO_ALIASES.get(forex_root, forex_root)
        return available_logos.get(forex_logo_key)

    return None


def resolve_ticker_logo(symbol: str | None) -> str | None:
    if not symbol:
        return None

    available_logos = get_ticker_logo_paths()
    if not available_logos:
        return None

    candidate = str(symbol).strip().upper()
    if not candidate:
        return None

    direct_logo = _resolve_normalized_ticker_logo(candidate, available_logos)
    if direct_logo:
        return direct_logo

    mapped_candidate = get_std_ticker_logo_aliases().get(candidate)
    if mapped_candidate:
        return _resolve_normalized_ticker_logo(mapped_candidate, available_logos)

    return None
