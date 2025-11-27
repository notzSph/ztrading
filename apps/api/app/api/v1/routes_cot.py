from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.libs.cot import cot_summary
from app.models.user import User
from app.schemas.cot import COTOverviewRead

router = APIRouter(prefix="/cot", tags=["cot"])


@router.get("", response_model=COTOverviewRead)
def read_cot_overview(
    symbol: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> COTOverviewRead:
    return COTOverviewRead(**cot_summary(db, symbol=symbol))
