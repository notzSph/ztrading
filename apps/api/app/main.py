from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.deps import get_db
from app.models import User
from app.api.v1.routes_auth import router as auth_router
from app.api.v1.routes_accounts import router as accounts_router
from app.api.v1.routes_organizations import router as organizations_router
from app.api.v1.routes_upload import router as upload_router 
from app.api.v1.routes_trades import router as trades_router 
from app.api.v1.routes_instruments import router as instruments_router
from app.api.v1.routes_markets import router as markets_router
from app.api.v1.routes_ohlc import router as ohlc_router
from app.api.v1.routes_performance import router as performance_router
from app.api.v1.routes_ta import router as ta_router
from app.api.v1.routes_ta_correlation import router as correlation_router
from app.api.v1.routes_agent import router as agent_router
from app.api.v1.routes_cot import router as cot_router
from app.api.v1.routes_insider import router as insider_router


app = FastAPI(title=settings.project_name)
UPLOADS_DIR = Path(__file__).resolve().parents[1] / "uploads"

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(status_code=503, detail="database unavailable") from exc

    return {"status": "ready"}


@app.post("/test-db")
def create_test_user(db: Session = Depends(get_db)):
    if not settings.enable_test_db_endpoint:
        raise HTTPException(status_code=404, detail="Not found")

    email = "test@example.com"
    username = "testuser"

    user = db.query(User).filter(User.email == email).first()
    if user is None:
        user = User(
            email=email,
            username=username,
            hashed_password="dummy",  # just for connectivity test
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    return {
        "id": user.id,
        "email": user.email,
        "username": user.username,
        "created_at": user.created_at,
    }


# Mount auth routes under /api/v1/auth/...
app.include_router(auth_router, prefix="/api/v1/auth")
app.include_router(accounts_router, prefix="/api/v1")
app.include_router(organizations_router, prefix="/api/v1")
app.include_router(upload_router, prefix="/api/v1")
app.include_router(trades_router, prefix="/api/v1")
app.include_router(instruments_router, prefix="/api/v1")
app.include_router(markets_router, prefix="/api/v1")
app.include_router(ohlc_router, prefix="/api/v1")
app.include_router(performance_router, prefix="/api/v1")
app.include_router(ta_router, prefix="/api/v1")
app.include_router(correlation_router, prefix="/api/v1")
app.include_router(agent_router, prefix="/api/v1")
app.include_router(cot_router, prefix="/api/v1")
app.include_router(insider_router, prefix="/api/v1")
