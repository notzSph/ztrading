from datetime import datetime
from fastapi import APIRouter

# adjust import to wherever your file actually lives
from app.libs.ta.fake_theory import get_last_open, get_next_open

router = APIRouter(prefix="/ta", tags=["ta"])


@router.get("/ny")
def fake_sequence_opens():
    """
    Returns Fake Sequence last/next open.
    """
    now = datetime.now()

    last_open = get_last_open(now)
    next_open = get_next_open(now)

    return {
        "now_ny": now.isoformat(sep=" "),
        "last_open_ny": last_open.isoformat(sep=" "),
        "next_open_ny": next_open.isoformat(sep=" "),
    }
