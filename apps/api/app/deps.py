from datetime import datetime, timezone
from dataclasses import dataclass
from typing import Callable, Generator

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session, selectinload

from app.core.db import SessionLocal
from app.core.security import hash_token
from app.models.organization import Organization
from app.models.organization_membership import OrganizationMembership
from app.models.user import User
from app.models.session import UserSession
from app.models.agent_api_token import AgentApiToken
from app.libs.helpers.users import (
    attach_active_context,
    get_active_organization_membership_or_404,
    get_active_organization_or_404,
)


SESSION_COOKIE_NAME = "session_token"
agent_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AgentPrincipal:
    user: User
    token: AgentApiToken
    scopes: set[str]


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )

    token_hash = hash_token(raw_token)

    session = (
        db.query(UserSession)
        .options(selectinload(UserSession.active_organization))
        .filter(UserSession.session_token == token_hash)
        .first()
    )

    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session",
        )

    now = datetime.now(timezone.utc)
    if session.expires_at and _as_utc(session.expires_at) < now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired",
        )

    user = (
        db.query(User)
        .options(
            selectinload(User.memberships).selectinload(OrganizationMembership.organization),
        )
        .filter(User.id == session.user_id)
        .first()
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )

    if (
        session.active_organization_id is not None
        and not any(
            membership.organization_id == session.active_organization_id
            for membership in user.memberships
        )
    ):
        session.active_organization_id = None
        session.active_scope = "personal"
        db.add(session)
        db.commit()
        db.refresh(session)

    return attach_active_context(user=user, session=session)


def get_current_user_session(
    request: Request,
    db: Session = Depends(get_db),
) -> UserSession:
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )

    token_hash = hash_token(raw_token)
    session = (
        db.query(UserSession)
        .options(selectinload(UserSession.active_organization))
        .filter(UserSession.session_token == token_hash)
        .first()
    )
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session",
        )

    now = datetime.now(timezone.utc)
    if session.expires_at and _as_utc(session.expires_at) < now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired",
        )

    return session


def get_current_organization(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Organization:
    membership = get_active_organization_membership_or_404(current_user)

    organization = (
        db.query(Organization)
        .options(
            selectinload(Organization.memberships)
            .selectinload(OrganizationMembership.user),
            selectinload(Organization.accounts),
        )
        .filter(Organization.id == membership.organization_id)
        .first()
    )
    if organization is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization not found",
        )

    return organization


def get_current_organization_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    membership = get_active_organization_membership_or_404(current_user)
    if not membership.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organization admin access is required",
        )
    return current_user


def require_agent_scopes(*required_scopes: str) -> Callable:
    def dependency(
        credentials: HTTPAuthorizationCredentials | None = Depends(agent_bearer),
        db: Session = Depends(get_db),
    ) -> AgentPrincipal:
        if credentials is None or credentials.scheme.lower() != "bearer":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Agent token required")
        token = (
            db.query(AgentApiToken)
            .options(selectinload(AgentApiToken.owner))
            .filter(AgentApiToken.token_hash == hash_token(credentials.credentials))
            .first()
        )
        if token is None or token.revoked or (token.expires_at and _as_utc(token.expires_at) < datetime.now(timezone.utc)):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired agent token")
        scopes = {scope for scope in token.scopes.split(",") if scope}
        if not set(required_scopes).issubset(scopes):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Agent token lacks required scope")
        token.last_used_at = datetime.now(timezone.utc)
        db.commit()
        return AgentPrincipal(user=token.owner, token=token, scopes=scopes)

    return dependency
