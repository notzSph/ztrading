# apps/api/app/api/v1/routes_trades.py
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app.models.trade import Trade, TradeType
from app.models.user import User
from app.schemas.trade import TradeCsvImport, TradeRead
from app.services.trade_import import standardize_trades_from_csv_text

router = APIRouter(tags=["trades"])


@router.post("/trades/import", response_model=List[TradeRead])
def import_trades(
    payload: TradeCsvImport,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[TradeRead]:
    """
    Accepts raw CSV text, standardizes it, and stores trades for the current user.
    """
    try:
        df = standardize_trades_from_csv_text(
            payload.csv_data,
            std_ticker=payload.std_ticker,
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )

    # basic sanity: need id, ticker, and times
    df = df.dropna(subset=["id", "ticker", "entry_time", "exit_time"])

    # avoid duplicates: external id per user
    trade_ids = list(df["id"].dropna().astype(str).unique())
    existing_ids = {
        tid
        for (tid,) in db.query(Trade.id)
        .filter(
            Trade.user_id == current_user.id,
            Trade.id.in_(trade_ids),
        )
        .all()
    }

    created_trades: list[Trade] = []

    for row in df.to_dict(orient="records"):
        external_id = str(row["id"])
        if external_id in existing_ids:
            # skip duplicates for now
            continue

        type_str = row["type"]
        try:
            trade_type = TradeType(type_str)
        except ValueError:
            # skip rows with unknown type
            continue

        trade = Trade(
            id=external_id,
            user_id=current_user.id,
            account=row["account"],
            market=row["market"] or "Unknown",
            ticker=row["ticker"],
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

    for t in created_trades:
        db.refresh(t)

    return created_trades

@router.get("/trades", response_model=list[TradeRead])
def list_trades(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[TradeRead]:
    trades = (
        db.query(Trade)
        .filter(Trade.user_id == current_user.id)
        .order_by(Trade.entry_time.asc())
        .all()
    )
    return trades
