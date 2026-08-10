from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.deps import AgentPrincipal, get_current_user, get_db, require_agent_scopes
from app.models.insider_digest import InsiderDigest
from app.models.user import User
from app.schemas.insider import InsiderDigestRead, InsiderDigestWrite, InsiderOverviewRead

router = APIRouter(prefix="/insider", tags=["insider"])


@router.post("/digests", status_code=status.HTTP_201_CREATED)
def ingest_digest(
    payload: InsiderDigestWrite,
    principal: AgentPrincipal = Depends(require_agent_scopes("insider:write")),
    db: Session = Depends(get_db),
) -> dict:
    digest = db.query(InsiderDigest).filter_by(
        owner_user_id=principal.user.id, period=payload.period, run_key=payload.run_key
    ).first()
    if digest is None:
        digest = InsiderDigest(owner_user_id=principal.user.id, period=payload.period, run_key=payload.run_key)
        db.add(digest)
    digest.generated_at = payload.generated_at
    digest.digest_text = payload.digest_text
    digest.signals = payload.signals
    digest.failures = payload.failures
    digest.bars_count = payload.bars_count
    digest.signals_count = payload.signals_count
    db.commit()
    return {"id": digest.id, "period": digest.period, "run_key": digest.run_key}


@router.get("/digests", response_model=list[InsiderDigestRead])
def list_digests(
    limit: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[InsiderDigest]:
    return (
        db.query(InsiderDigest)
        .filter(InsiderDigest.owner_user_id == current_user.id)
        .order_by(InsiderDigest.generated_at.desc(), InsiderDigest.id.desc())
        .limit(limit)
        .all()
    )


@router.get("/overview", response_model=InsiderOverviewRead)
def read_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InsiderOverviewRead:
    digests = (
        db.query(InsiderDigest)
        .filter(InsiderDigest.owner_user_id == current_user.id)
        .order_by(InsiderDigest.generated_at.desc(), InsiderDigest.id.desc())
        .all()
    )
    latest_daily = next((digest for digest in digests if digest.period == "daily"), None)
    latest_weekly = next((digest for digest in digests if digest.period == "weekly"), None)
    return InsiderOverviewRead(
        total_digests=len(digests),
        daily_digests=sum(digest.period == "daily" for digest in digests),
        weekly_digests=sum(digest.period == "weekly" for digest in digests),
        total_signals=sum(digest.signals_count for digest in digests),
        latest_daily=latest_daily,
        latest_weekly=latest_weekly,
    )
