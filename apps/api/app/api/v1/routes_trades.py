# apps/api/app/api/v1/routes_trades.py
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, selectinload

from app.deps import get_db, get_current_user
from app.libs.helpers.accounts import (
    get_authorized_org_import_account,
    get_or_create_personal_account,
)
from app.libs.helpers.instruments import get_or_create_trade_instrument
from app.libs.helpers.users import apply_trade_scope
from app.models.trade import Trade, TradeType
from app.models.user import User
from app.schemas.trade import TradeCsvImport, TradeRead
from app.libs.helpers.tradelog import parse_trades_from_csv

router = APIRouter(tags=["trades"])


@router.post("/trades/import", response_model=List[TradeRead])
def import_trades(
    payload: TradeCsvImport,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[TradeRead]:
    """
    Accepts raw CSV text, standardizes it, and stores trades against an explicit account owner.
    """
    active_organization_id = getattr(current_user, "active_organization_id", None)
    if getattr(current_user, "active_scope", "personal") == "combined":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Switch to Personal or a Business context before importing trades",
        )
    org_account = None
    operator_user_id: int | None = current_user.id

    if payload.target_user_id is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="target_user_id is not valid for account-anchored imports",
        )

    if active_organization_id is None:
        if payload.target_account_id is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="target_account_id is only valid in organization context",
            )
    else:
        org_account, operator_user_id = get_authorized_org_import_account(
            db,
            current_user=current_user,
            target_account_id=payload.target_account_id,
        )

    try:
        df = parse_trades_from_csv(
            payload.csv_data,
            source_timezone=payload.source_timezone,
            std_ticker=payload.std_ticker,
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )

    # basic sanity: need id, ticker, and times
    df = df.dropna(subset=["id", "ticker", "entry_time", "exit_time"])

    created_trades: list[Trade] = []

    for row in df.to_dict(orient="records"):
        external_id = str(row["id"])

        type_str = row["type"]
        try:
            trade_type = TradeType(type_str)
        except ValueError:
            # skip rows with unknown type
            continue

        instrument = get_or_create_trade_instrument(
            db,
            trade_ticker=row["ticker"],
            fallback_market=row.get("market"),
        )
        account = org_account or get_or_create_personal_account(
            db,
            owner_user_id=current_user.id,
            raw_account=row.get("account"),
        )
        account_name = account.name

        existing_trade = (
            db.query(Trade.pk)
            .filter(
                Trade.account_id == account.id,
                Trade.id == external_id,
            )
            .first()
        )
        if existing_trade is not None:
            continue

        trade = Trade(
            id=external_id,
            user_id=current_user.id if account.organization_id is None else None,
            operator_user_id=operator_user_id,
            account=account_name,
            account_id=account.id,
            stored_market=row["market"] or "Unknown",
            ticker=row["ticker"],
            instrument=instrument,
            entry_time=row["entry_time"],
            entry_price=row["entry_price"],
            exit_time=row["exit_time"],
            exit_price=row["exit_price"],
            type=trade_type,
            quantity=row["quantity"],
            fees=row.get("fees") or 0,
            swap=row.get("swap") or 0,
            gross_pnl=row.get("gross_pnl") or 0,
            net_pnl=row.get("net_pnl") or 0,
            cumulative_pnl=row.get("cumulative_pnl") or 0,
        )

        db.add(trade)
        created_trades.append(trade)

    db.commit()

    if not created_trades:
        return []

    created_trade_pks = [trade.pk for trade in created_trades]
    return (
        db.query(Trade)
        .options(
            selectinload(Trade.instrument),
            selectinload(Trade.account_ref),
        )
        .filter(Trade.pk.in_(created_trade_pks))
        .order_by(Trade.entry_time.asc())
        .all()
    )

@router.get("/trades", response_model=list[TradeRead])
def list_trades(
    user_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[TradeRead]:
    trades_query = (
        db.query(Trade)
        .options(
            selectinload(Trade.instrument),
            selectinload(Trade.account_ref),
        )
    )
    trades_query, _ = apply_trade_scope(
        db,
        trades_query,
        current_user=current_user,
        selected_user_id=user_id,
    )
    trades = trades_query.order_by(Trade.entry_time.asc()).all()
    return trades
