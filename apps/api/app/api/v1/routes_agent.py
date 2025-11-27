from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.security import generate_session_token, hash_token
from app.deps import AgentPrincipal, get_current_user, get_db, require_agent_scopes
from app.models.account import Account
from app.models.agent_api_token import AgentApiToken
from app.models.organization_membership import OrganizationMembership
from app.models.trade import Trade
from app.models.trading_day import TradingDay
from app.models.user import User
from app.schemas.agent import (
    AgentTokenCreate, AgentTokenCreated, AgentTokenRead, TradingDayPlanWrite,
    TradingDayRead, TradingDayReviewWrite,
)

router = APIRouter(prefix="/agent", tags=["agent"])
ALLOWED_SCOPES = {"context:read", "journal:write", "insider:write"}


def _token_read(token: AgentApiToken) -> AgentTokenRead:
    return AgentTokenRead(
        id=token.id, name=token.name, scopes=token.scopes.split(","),
        expires_at=token.expires_at, revoked=token.revoked,
        created_at=token.created_at, last_used_at=token.last_used_at,
    )


def _trading_day(db: Session, owner_user_id: int, trade_date: date) -> TradingDay | None:
    return db.query(TradingDay).filter(
        TradingDay.owner_user_id == owner_user_id, TradingDay.trade_date == trade_date
    ).first()


@router.post("/tokens", response_model=AgentTokenCreated, status_code=status.HTTP_201_CREATED)
def create_agent_token(
    payload: AgentTokenCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AgentTokenCreated:
    requested_scopes = set(payload.scopes)
    if not requested_scopes.issubset(ALLOWED_SCOPES):
        raise HTTPException(status_code=400, detail="Unsupported agent scope")
    raw_token = generate_session_token()
    token = AgentApiToken(
        owner_user_id=current_user.id, name=payload.name,
        token_hash=hash_token(raw_token), scopes=",".join(sorted(requested_scopes)),
        expires_at=payload.expires_at,
    )
    db.add(token); db.commit(); db.refresh(token)
    return AgentTokenCreated(id=token.id, name=token.name, scopes=sorted(requested_scopes), expires_at=token.expires_at, token=raw_token)


@router.get("/tokens", response_model=list[AgentTokenRead])
def list_agent_tokens(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)) -> list[AgentTokenRead]:
    tokens = db.query(AgentApiToken).filter(AgentApiToken.owner_user_id == current_user.id).order_by(AgentApiToken.created_at.desc()).all()
    return [_token_read(token) for token in tokens]


@router.delete("/tokens/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_agent_token(token_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)) -> None:
    token = db.query(AgentApiToken).filter(AgentApiToken.id == token_id, AgentApiToken.owner_user_id == current_user.id).first()
    if token is None:
        raise HTTPException(status_code=404, detail="Agent token not found")
    token.revoked = True; db.commit()


@router.put("/days/{trade_date}/plan", response_model=TradingDayRead)
def write_plan(
    trade_date: date, payload: TradingDayPlanWrite,
    principal: AgentPrincipal = Depends(require_agent_scopes("journal:write")),
    db: Session = Depends(get_db),
) -> TradingDay:
    day = _trading_day(db, principal.user.id, trade_date)
    if day is None:
        day = TradingDay(owner_user_id=principal.user.id, trade_date=trade_date)
        db.add(day)
    day.max_daily_loss = payload.max_daily_loss; day.execution_cap = payload.execution_cap
    day.status = payload.status; day.plan = payload.plan
    db.commit(); db.refresh(day)
    return day


@router.put("/days/{trade_date}/review", response_model=TradingDayRead)
def write_review(
    trade_date: date, payload: TradingDayReviewWrite,
    principal: AgentPrincipal = Depends(require_agent_scopes("journal:write")),
    db: Session = Depends(get_db),
) -> TradingDay:
    day = _trading_day(db, principal.user.id, trade_date)
    if day is None:
        day = TradingDay(owner_user_id=principal.user.id, trade_date=trade_date)
        db.add(day)
    day.status = payload.status; day.review = payload.review
    db.commit(); db.refresh(day)
    return day


@router.get("/context/{trade_date}")
def agent_context(
    trade_date: date,
    principal: AgentPrincipal = Depends(require_agent_scopes("context:read")),
    db: Session = Depends(get_db),
) -> dict:
    account_ids = [account_id for (account_id,) in db.query(Account.id).outerjoin(
        OrganizationMembership, OrganizationMembership.organization_id == Account.organization_id
    ).filter(or_(Account.owner_user_id == principal.user.id, OrganizationMembership.user_id == principal.user.id)).distinct().all()]
    start = datetime.combine(trade_date, datetime.min.time(), tzinfo=timezone.utc)
    end = datetime.combine(trade_date, datetime.max.time(), tzinfo=timezone.utc)
    trades = db.query(Trade).filter(Trade.account_id.in_(account_ids), Trade.entry_time >= start, Trade.entry_time <= end).order_by(Trade.entry_time.asc()).all() if account_ids else []
    net_pnl = sum(float(trade.net_pnl or 0) for trade in trades)
    day = _trading_day(db, principal.user.id, trade_date)
    return {
        "trade_date": trade_date,
        "plan": TradingDayRead.model_validate(day).model_dump(mode="json") if day else None,
        "execution_count": len(trades),
        "net_pnl": net_pnl,
        "execution_cap_reached": bool(day and len(trades) >= day.execution_cap),
        "trades": [{"pk": trade.pk, "ticker": trade.ticker, "account": trade.account, "entry_time": trade.entry_time, "exit_time": trade.exit_time, "net_pnl": trade.net_pnl} for trade in trades],
    }
