import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, selectinload

from app.deps import get_current_user, get_db
from app.libs.helpers.accounts import get_visible_accounts, normalize_account_name
from app.libs.helpers.trade_overview import (
    compute_trade_overview,
    sanitize_overview_payload,
)
from app.libs.helpers.users import apply_trade_scope
from app.models.account import Account
from app.models.trade import Trade
from app.models.user import User
from app.schemas.account import AccountOverviewRead, AccountRead, AccountUpdate

router = APIRouter(prefix="/accounts", tags=["accounts"])
logger = logging.getLogger("api.accounts")


@router.get("", response_model=list[AccountRead])
def list_accounts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[AccountRead]:
    return get_visible_accounts(db, current_user=current_user)


@router.patch("/{account_id}", response_model=AccountRead)
def update_personal_account(
    account_id: int,
    payload: AccountUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AccountRead:
    account = (
        db.query(Account)
        .filter(Account.id == account_id, Account.owner_user_id == current_user.id)
        .first()
    )
    if account is None:
        raise HTTPException(status_code=404, detail="Personal account not found")

    if payload.name is not None:
        name = payload.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="Account name is required")
        account.name = name
    for field in ("starting_balance", "risk_unit_mode", "risk_unit_value"):
        if field in payload.model_fields_set:
            setattr(account, field, getattr(payload, field))

    db.add(account)
    db.commit()
    db.refresh(account)
    return account


def _resolve_trade_account_name(trade: Trade) -> str | None:
    if trade.account_ref is not None and trade.account_ref.name:
        return normalize_account_name(trade.account_ref.name)
    return normalize_account_name(getattr(trade, "account", None))


@router.get("/{identifier}", response_model=AccountOverviewRead)
def read_account_overview(
    identifier: str,
    user_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AccountOverviewRead:
    resolved_identifier = normalize_account_name(identifier)
    if resolved_identifier is None:
        raise HTTPException(status_code=404, detail="Account not found")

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
    account_record = next(
        (
            account
            for account in get_visible_accounts(db, current_user=current_user)
            if normalize_account_name(account.name).casefold() == normalized_identifier
        ),
        None,
    )
    matched_trades = []
    for trade in scoped_trades:
        trade_account = _resolve_trade_account_name(trade)
        if trade_account is None or trade_account.casefold() != normalized_identifier:
            continue
        matched_trades.append(trade)

    performance_summary: dict[str, object] = {}
    equity_curve: list[dict[str, object]] = []

    if matched_trades:
        try:
            performance_summary, equity_curve, _ = compute_trade_overview(
                matched_trades,
                include_timing=False,
            )
            resolved_identifier = _resolve_trade_account_name(matched_trades[0]) or resolved_identifier
        except Exception:
            logger.exception(
                "Account overview compute failed current_user_id=%s identifier=%s scope_mode=%s active_organization_id=%s selected_user_id=%s",
                current_user.id,
                identifier,
                scope.mode,
                scope.active_organization_id,
                scope.selected_user_id,
            )
            raise HTTPException(
                status_code=500,
                detail="Could not compute account overview",
            )

    return AccountOverviewRead(
        requested_identifier=identifier,
        resolved_identifier=resolved_identifier,
        account=resolved_identifier,
        account_id=account_record.id if account_record else None,
        organization_id=account_record.organization_id if account_record else None,
        starting_balance=account_record.starting_balance if account_record else None,
        risk_unit_mode=account_record.risk_unit_mode if account_record else "fixed",
        risk_unit_value=account_record.risk_unit_value if account_record else None,
        total_trades=len(matched_trades),
        performance_summary=sanitize_overview_payload(performance_summary),
        equity_curve=sanitize_overview_payload(equity_curve),
    )
