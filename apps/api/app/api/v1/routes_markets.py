import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, selectinload

from app.deps import get_current_user, get_db
from app.libs.helpers.trade_overview import (
    compute_trade_overview,
    sanitize_overview_payload,
)
from app.libs.helpers.users import apply_trade_scope
from app.models.trade import Trade
from app.models.user import User
from app.schemas.market import MarketOverviewRead

router = APIRouter(prefix="/markets", tags=["markets"])
logger = logging.getLogger("api.markets")


def _normalize_market_identifier(raw_identifier: str) -> str | None:
    identifier = str(raw_identifier).strip()
    if not identifier:
        return None
    return identifier


@router.get("/{identifier}", response_model=MarketOverviewRead)
def read_market_overview(
    identifier: str,
    user_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MarketOverviewRead:
    resolved_identifier = _normalize_market_identifier(identifier)
    if resolved_identifier is None:
        raise HTTPException(status_code=404, detail="Market not found")

    scoped_trades_query = (
        db.query(Trade)
        .options(
            selectinload(Trade.instrument),
            selectinload(Trade.account_ref),
        )
    )
    scoped_trades_query, scope = apply_trade_scope(
        db,
        scoped_trades_query,
        current_user=current_user,
        selected_user_id=user_id,
    )
    scoped_trades = scoped_trades_query.order_by(Trade.entry_time.asc()).all()

    normalized_identifier = resolved_identifier.casefold()
    matched_trades = []
    for trade in scoped_trades:
        trade_market = str(trade.market or "").strip()
        if not trade_market or trade_market.casefold() != normalized_identifier:
            continue
        matched_trades.append(trade)

    performance_summary: dict[str, object] = {}
    equity_curve: list[dict[str, object]] = []
    timing: dict[str, dict[str, dict[str, object]]] = {}

    if matched_trades:
        try:
            performance_summary, equity_curve, timing = compute_trade_overview(
                matched_trades,
                include_timing=True,
            )
            resolved_identifier = str(matched_trades[0].market or resolved_identifier).strip()
        except Exception:
            logger.exception(
                "Market overview compute failed current_user_id=%s identifier=%s scope_mode=%s active_organization_id=%s selected_user_id=%s",
                current_user.id,
                identifier,
                scope.mode,
                scope.active_organization_id,
                scope.selected_user_id,
            )
            raise HTTPException(
                status_code=500,
                detail="Could not compute market overview",
            )

    return MarketOverviewRead(
        requested_identifier=identifier,
        resolved_identifier=resolved_identifier,
        market=resolved_identifier,
        total_trades=len(matched_trades),
        performance_summary=sanitize_overview_payload(performance_summary),
        equity_curve=sanitize_overview_payload(equity_curve),
        timing=sanitize_overview_payload(timing),
    )
