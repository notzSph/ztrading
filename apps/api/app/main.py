from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app.deps import get_db
from app.models import User
from app.api.v1.routes_auth import router as auth_router
from app.api.v1.routes_upload import router as upload_router 
from app.api.v1.routes_trades import router as trades_router 
from app.api.v1.routes_ohlc import router as ohlc_router
from app.api.v1.routes_performance import router as performance_router
from app.api.v1.routes_ta import router as ta_router
from app.api.v1.routes_ta_correlation import router as correlation_router


app = FastAPI(title="zTrading API")

origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/test-db")
def create_test_user(db: Session = Depends(get_db)):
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
app.include_router(upload_router, prefix="/api/v1")
app.include_router(trades_router, prefix="/api/v1")
app.include_router(ohlc_router, prefix="/api/v1")
app.include_router(performance_router, prefix="/api/v1")
app.include_router(ta_router, prefix="/api/v1")
app.include_router(correlation_router, prefix="/api/v1")