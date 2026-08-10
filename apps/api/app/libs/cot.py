from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

import requests
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.cot_report import COTReport


# CFTC Legacy Futures-Only contract-market codes.  These are the root contracts
# used by zTrading rather than micro or consolidated substitutes.
COT_MARKETS: dict[str, str] = {
    "ES": "13874A",
    "NQ": "209742",
    "YM": "124603",
    "RTY": "239742",
    "6A": "232741",
    "6B": "096742",
    "6C": "090741",
    "6E": "099741",
    "6J": "097741",
    "6S": "092741",
    "ZB": "020601",
    "ZN": "043602",
    "GC": "088691",
    "SI": "084691",
    "HG": "085692",
    "CL": "067651",
    "NG": "023651",
    "BTC": "133741",
}

CFTC_LEGACY_FUTURES_URL = "https://publicreporting.cftc.gov/resource/6dca-aqww.json"
CFTC_TFF_FUTURES_URL = "https://publicreporting.cftc.gov/resource/gpe5-46if.json"


def sync_cot_reports(db: Session, *, start_date: date | None = None) -> int:
    """Fetch and idempotently store tracked CFTC Legacy Futures-Only reports."""
    if start_date is None:
        start_date = date.today() - timedelta(days=10 * 365 + 7)

    # Socrata's SoQL parser expects string literals wrapped in double quotes.
    codes = ",".join(f'"{code}"' for code in COT_MARKETS.values())
    where = (
        f'report_date_as_yyyy_mm_dd >= "{start_date.isoformat()}T00:00:00.000" '
        f"AND cftc_contract_market_code IN({codes})"
    )
    response = requests.get(
        CFTC_LEGACY_FUTURES_URL,
        params={"$where": where, "$limit": 50000, "$order": "report_date_as_yyyy_mm_dd ASC"},
        timeout=60,
    )
    response.raise_for_status()

    symbol_by_code = {code: symbol for symbol, code in COT_MARKETS.items()}
    rows: list[dict[str, Any]] = []
    for item in response.json():
        code = item.get("cftc_contract_market_code")
        symbol = symbol_by_code.get(code)
        if not symbol:
            continue
        rows.append(
            {
                "symbol": symbol,
                "cftc_contract_market_code": code,
                "market_name": item["market_and_exchange_names"],
                "report_date": datetime.fromisoformat(
                    item["report_date_as_yyyy_mm_dd"].replace("Z", "+00:00")
                ).date(),
                "open_interest": _as_int(item.get("open_interest_all")),
                "commercial_long": _as_int(item.get("comm_positions_long_all")),
                "commercial_short": _as_int(item.get("comm_positions_short_all")),
                "noncommercial_long": _as_int(item.get("noncomm_positions_long_all")),
                "noncommercial_short": _as_int(item.get("noncomm_positions_short_all")),
                "position_groups": {
                    "commercial": _position(item, "comm_positions_long_all", "comm_positions_short_all"),
                    "noncommercial": _position(item, "noncomm_positions_long_all", "noncomm_positions_short_all"),
                    "total_reportable": _position(item, "tot_rept_positions_long_all", "tot_rept_positions_short"),
                    "nonreportable": _position(item, "nonrept_positions_long_all", "nonrept_positions_short_all"),
                },
                "fetched_at": datetime.now(timezone.utc),
            }
        )

    if not rows:
        return 0

    statement = insert(COTReport).values(rows)
    statement = statement.on_conflict_do_update(
        constraint="uq_cot_reports_symbol_date",
        set_={
            column: getattr(statement.excluded, column)
            for column in (
                "cftc_contract_market_code", "market_name", "open_interest",
                "commercial_long", "commercial_short", "noncommercial_long",
                "noncommercial_short", "fetched_at",
                "position_groups",
            )
        },
    )
    db.execute(statement)
    _sync_tff_groups(db, start_date)
    db.commit()
    return len(rows)


def cot_summary(db: Session, *, symbol: str | None = None) -> dict[str, Any]:
    query = select(COTReport).order_by(COTReport.symbol, COTReport.report_date)
    if symbol:
        query = query.where(COTReport.symbol == symbol.upper())
    reports = db.execute(query).scalars().all()

    grouped: dict[str, list[COTReport]] = {}
    for report in reports:
        grouped.setdefault(report.symbol, []).append(report)

    markets = [_market_summary(items) for items in grouped.values()]
    return {"markets": markets, "updated_at": max((x.fetched_at for x in reports), default=None)}


def latest_cot_report_date(db: Session) -> date | None:
    return db.execute(
        select(COTReport.report_date).order_by(COTReport.report_date.desc()).limit(1)
    ).scalar_one_or_none()


def earliest_cot_report_date(db: Session) -> date | None:
    return db.execute(
        select(COTReport.report_date).order_by(COTReport.report_date.asc()).limit(1)
    ).scalar_one_or_none()


def _market_summary(reports: list[COTReport]) -> dict[str, Any]:
    latest = reports[-1]
    nets = [item.commercial_long - item.commercial_short for item in reports]
    current_net = nets[-1]
    previous_net = nets[-2] if len(nets) > 1 else None
    lookback = nets[-156:]
    low, high = min(lookback), max(lookback)
    cot_index = 50.0 if high == low else round((current_net - low) / (high - low) * 100, 1)
    percentile = round(sum(net <= current_net for net in lookback) / len(lookback) * 100, 1)
    return {
        "symbol": latest.symbol,
        "market_name": latest.market_name,
        "report_date": latest.report_date,
        "open_interest": latest.open_interest,
        "commercial_long": latest.commercial_long,
        "commercial_short": latest.commercial_short,
        "commercial_net": current_net,
        "commercial_net_change": current_net - previous_net if previous_net is not None else None,
        "commercial_net_pct_open_interest": round(current_net / latest.open_interest * 100, 2)
        if latest.open_interest else None,
        "five_year_percentile": percentile,
        "three_year_cot_index": cot_index,
        "history": [
            {
                "report_date": item.report_date,
                "commercial_net": item.commercial_long - item.commercial_short,
                "groups": item.position_groups,
            }
            for item in reports
        ],
    }


def _as_int(value: Any) -> int:
    return int(value or 0)


def _position(item: dict[str, Any], long_key: str, short_key: str) -> dict[str, int]:
    long, short = _as_int(item.get(long_key)), _as_int(item.get(short_key))
    return {"long": long, "short": short, "net": long - short}


def _sync_tff_groups(db: Session, start_date: date) -> None:
    codes = ",".join(f'"{code}"' for code in COT_MARKETS.values())
    response = requests.get(
        CFTC_TFF_FUTURES_URL,
        params={"$where": f'report_date_as_yyyy_mm_dd >= "{start_date.isoformat()}T00:00:00.000" AND cftc_contract_market_code IN({codes})', "$limit": 50000},
        timeout=60,
    )
    response.raise_for_status()
    symbol_by_code = {code: symbol for symbol, code in COT_MARKETS.items()}
    for item in response.json():
        symbol = symbol_by_code.get(item.get("cftc_contract_market_code"))
        if not symbol:
            continue
        report_date = datetime.fromisoformat(item["report_date_as_yyyy_mm_dd"].replace("Z", "+00:00")).date()
        report = db.execute(select(COTReport).where(COTReport.symbol == symbol, COTReport.report_date == report_date)).scalar_one_or_none()
        if report is None:
            continue
        report.position_groups = {
            **report.position_groups,
            "dealer": _position(item, "dealer_positions_long_all", "dealer_positions_short_all"),
            "asset_manager": _position(item, "asset_mgr_positions_long", "asset_mgr_positions_short"),
            "leveraged_funds": _position(item, "lev_money_positions_long", "lev_money_positions_short"),
            "other_reportables": _position(item, "other_rept_positions_long", "other_rept_positions_short"),
        }
    db.commit()
