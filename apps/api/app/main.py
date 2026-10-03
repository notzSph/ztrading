from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.http_security import (
    RateLimit,
    RequestBodyLimitMiddleware,
    SensitiveAuthRateLimitMiddleware,
)
from app.deps import get_db
from app.libs.helpers.media import MAX_UPLOAD_REQUEST_BYTES, UploadBodyLimitMiddleware
from app.models import User
from app.api.v1.routes_auth import router as auth_router
from app.api.v1.routes_accounts import router as accounts_router
from app.api.v1.routes_organizations import router as organizations_router
from app.api.v1.routes_account_security import router as account_security_router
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
from app.api.v1.routes_regimes import router as regimes_router
from app.api.v1.routes_models import router as models_router
from app.jobs.model_jobs import model_job_manager


app = FastAPI(title=settings.project_name)


@app.on_event("startup")
def recover_model_jobs() -> None:
    """Resume queued durable jobs after the required migration is present."""
    model_job_manager.recover()

app.add_middleware(
    UploadBodyLimitMiddleware,
    upload_paths={
        "/api/v1/auth/me/avatar",
        "/api/v1/organizations/me/logo",
    },
    upload_path_affixes=(("/api/v1/trades/", "/attachments"),),
    max_body_bytes=MAX_UPLOAD_REQUEST_BYTES,
)
app.add_middleware(
    RequestBodyLimitMiddleware,
    route_limits={
        ("POST", "/api/v1/trades/import/preview"): settings.trade_import_max_body_bytes,
        ("POST", "/api/v1/ohlc/import-csv"): settings.ohlc_import_max_body_bytes,
        ("POST", "/api/v1/models/jobs"): 16_384,
    },
)
app.add_middleware(
    SensitiveAuthRateLimitMiddleware,
    path_limits={
        "/api/v1/auth/login": RateLimit(
            settings.auth_login_rate_requests,
            settings.auth_login_rate_window_seconds,
        ),
        "/api/v1/auth/register": RateLimit(
            settings.auth_register_rate_requests,
            settings.auth_register_rate_window_seconds,
        ),
        "/api/v1/auth/forgot-password": RateLimit(
            settings.auth_password_rate_requests,
            settings.auth_password_rate_window_seconds,
        ),
        "/api/v1/auth/reset-password": RateLimit(
            settings.auth_password_rate_requests,
            settings.auth_password_rate_window_seconds,
        ),
    },
    max_keys=settings.auth_rate_limit_max_keys,
    trusted_proxy_cidrs=settings.trusted_proxy_cidrs,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def _origin_from_header(value: str | None) -> str | None:
    if not value:
        return None
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return None
    return f"{parsed.scheme}://{parsed.netloc}"


@app.middleware("http")
async def enforce_cookie_csrf(request: Request, call_next):
    """Reject cross-site cookie-authenticated mutations before route handling."""
    if request.method not in {"GET", "HEAD", "OPTIONS"} and request.cookies.get("session_token"):
        request_origin = _origin_from_header(request.headers.get("origin"))
        if request_origin is None:
            request_origin = _origin_from_header(request.headers.get("referer"))
        allowed_origins = {_origin_from_header(origin) for origin in settings.cors_origins}
        request_host = request.headers.get("host", "").lower()
        is_same_origin_host = bool(
            request_origin and urlsplit(request_origin).netloc.lower() == request_host
        )
        if request_origin is None or (
            request_origin not in allowed_origins and not is_same_origin_host
        ):
            return JSONResponse(status_code=403, content={"detail": "CSRF origin check failed"})
    return await call_next(request)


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
app.include_router(account_security_router, prefix="/api/v1")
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
app.include_router(regimes_router, prefix="/api/v1")
app.include_router(models_router, prefix="/api/v1")
