from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.deps import get_current_user, get_db
from app.libs.helpers.instruments import (
    resolve_instrument_scope,
    trade_matches_instrument_scope,
)
from app.libs.helpers.trade_overview import (
    compute_trade_overview,
    sanitize_overview_payload,
)
from app.libs.helpers.users import apply_trade_scope
from app.libs.ticker_logo import resolve_ticker_logo
from app.models.instrument import Instrument
from app.models.trade import Trade
from app.models.user import User
from app.schemas.instrument import InstrumentOverviewRead

router = APIRouter(prefix="/instruments", tags=["instruments"])
logger = logging.getLogger("api.instruments")


def _resolve_metadata_instrument(
    db: Session,
    *,
    scope_type: str,
    resolved_identifier: str,
    symbol: str,
) -> Instrument | None:
    if scope_type == "ticker":
        exact = (
            db.execute(
                select(Instrument).where(Instrument.ticker == resolved_identifier)
            )
            .scalars()
            .first()
        )
        if exact is not None:
            return exact

    root = (
        db.execute(
            select(Instrument).where(
                Instrument.symbol == symbol,
                Instrument.ticker.is_(None),
            )
        )
        .scalars()
        .first()
    )
    if root is not None:
        return root

    return (
        db.execute(select(Instrument).where(Instrument.symbol == symbol))
        .scalars()
        .first()
    )


def _first_non_empty(values):
    for value in values:
        if value not in (None, ""):
            return value
    return None


@router.get("/{identifier}", response_model=InstrumentOverviewRead)
def read_instrument_overview(
    identifier: str,
    user_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InstrumentOverviewRead:
    resolved_scope = resolve_instrument_scope(identifier)
    if resolved_scope is None:
        raise HTTPException(status_code=404, detail="Instrument not found")

    resolution, scope_type = resolved_scope
    resolved_identifier = (
        resolution.instrument_ticker
        if scope_type == "ticker"
        else resolution.symbol
    )
    if resolved_identifier is None:
        raise HTTPException(status_code=404, detail="Instrument not found")

    scoped_trades_query = (
        db.query(Trade)
        .options(selectinload(Trade.instrument))
    )
    scoped_trades_query, scope = apply_trade_scope(
        db,
        scoped_trades_query,
        current_user=current_user,
        selected_user_id=user_id,
    )
    scoped_trades = scoped_trades_query.order_by(Trade.entry_time.asc()).all()

    matched_trades = [
        trade
        for trade in scoped_trades
        if trade_matches_instrument_scope(
            scope_type=scope_type,
            resolution=resolution,
            trade_ticker=trade.ticker,
            instrument_ticker=trade.instrument.ticker if trade.instrument else None,
            instrument_symbol=trade.instrument.symbol if trade.instrument else None,
        )
    ]

    metadata_instrument = _resolve_metadata_instrument(
        db,
        scope_type=scope_type,
        resolved_identifier=resolved_identifier,
        symbol=resolution.symbol,
    )
    matched_instruments = [
        trade.instrument
        for trade in matched_trades
        if trade.instrument is not None
    ]

    name = (
        (metadata_instrument.name if metadata_instrument is not None else None)
        or _first_non_empty(instrument.name for instrument in matched_instruments)
    )
    market = (
        (metadata_instrument.market if metadata_instrument is not None else None)
        or resolution.market
        or _first_non_empty(trade.market for trade in matched_trades)
    )
    exchange = (
        (metadata_instrument.exchange if metadata_instrument is not None else None)
        or resolution.exchange
        or _first_non_empty(instrument.exchange for instrument in matched_instruments)
    )
    asset_type = (
        metadata_instrument.asset_type
        if metadata_instrument is not None
        else _first_non_empty(instrument.asset_type for instrument in matched_instruments)
    )

    performance_summary: dict[str, object] = {}
    equity_curve: list[dict[str, object]] = []
    timing: dict[str, dict[str, dict[str, object]]] = {}

    if matched_trades:
        try:
            performance_summary, equity_curve, timing = compute_trade_overview(
                matched_trades,
                include_timing=True,
            )
        except Exception:
            logger.exception(
                "Instrument overview compute failed current_user_id=%s identifier=%s scope_type=%s scope_mode=%s active_organization_id=%s selected_user_id=%s",
                current_user.id,
                identifier,
                scope_type,
                scope.mode,
                scope.active_organization_id,
                scope.selected_user_id,
            )
            raise HTTPException(
                status_code=500,
                detail="Could not compute instrument overview",
            )

    return InstrumentOverviewRead(
        requested_identifier=identifier,
        resolved_identifier=resolved_identifier,
        scope_type=scope_type,
        ticker=resolution.instrument_ticker,
        symbol=resolution.symbol,
        name=name,
        market=market,
        exchange=exchange,
        asset_type=asset_type,
        logo_url=resolve_ticker_logo(resolution.symbol),
        total_trades=len(matched_trades),
        performance_summary=sanitize_overview_payload(performance_summary),
        equity_curve=sanitize_overview_payload(equity_curve),
        timing=sanitize_overview_payload(timing),
    )
