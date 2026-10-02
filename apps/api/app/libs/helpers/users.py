from __future__ import annotations

from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy import false
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.account import Account
from app.models.organization import Organization
from app.models.organization_membership import OrganizationMembership
from app.models.session import UserSession
from app.models.trade import Trade
from app.models.user import User
from app.schemas.organization import OrganizationSummary
from app.schemas.user import UserMembershipRead, UserRead


@dataclass(frozen=True)
class TradeScope:
    mode: str
    active_organization_id: int | None
    selected_user_id: int | None


def find_user_by_identity(
    db: Session,
    *,
    username: str,
    email: str,
) -> User | None:
    return (
        db.query(User)
        .filter((User.username == username) | (User.email == email))
        .first()
    )


def build_user(
    *,
    username: str,
    email: str,
    password: str,
    profile_pic: str | None = None,
) -> User:
    return User(
        username=username,
        email=email,
        hashed_password=hash_password(password),
        profile_pic=profile_pic,
    )


def add_membership(
    db: Session,
    *,
    user: User,
    organization: Organization,
    is_admin: bool,
) -> OrganizationMembership:
    existing = (
        db.query(OrganizationMembership)
        .filter(
            OrganizationMembership.user_id == user.id,
            OrganizationMembership.organization_id == organization.id,
        )
        .first()
    )
    if existing is not None:
        existing.is_admin = existing.is_admin or is_admin
        db.add(existing)
        db.flush()
        return existing

    membership = OrganizationMembership(
        user=user,
        organization=organization,
        is_admin=is_admin,
    )
    db.add(membership)
    db.flush()
    return membership


def get_user_membership(
    user: User,
    organization_id: int | None,
) -> OrganizationMembership | None:
    if organization_id is None:
        return None

    memberships = getattr(user, "memberships", []) or []
    for membership in memberships:
        if membership.organization_id == organization_id:
            return membership
    return None


def get_active_membership(user: User) -> OrganizationMembership | None:
    active_organization_id = getattr(user, "active_organization_id", None)
    return get_user_membership(user, active_organization_id)


def is_active_business_admin(user: User) -> bool:
    membership = get_active_membership(user)
    return bool(membership is not None and membership.is_admin)


def attach_active_context(
    *,
    user: User,
    session: UserSession,
) -> User:
    active_membership = get_user_membership(user, session.active_organization_id)
    active_organization = active_membership.organization if active_membership is not None else None

    user.active_organization_id = active_organization.id if active_organization is not None else None
    user.active_organization = active_organization
    user.active_scope = getattr(session, "active_scope", None) or (
        "organization" if active_organization is not None else "personal"
    )
    user.active_is_organization_admin = bool(
        active_membership is not None and active_membership.is_admin
    )
    return user


def serialize_user_read(user: User) -> UserRead:
    memberships = sorted(
        getattr(user, "memberships", []) or [],
        key=lambda membership: membership.organization.name.lower()
        if membership.organization is not None
        else "",
    )
    active_membership = get_active_membership(user)
    active_organization = active_membership.organization if active_membership is not None else None

    return UserRead(
        id=user.id,
        username=user.username,
        email=user.email,
        profile_pic=user.profile_pic,
        profile_type=user.profile_type,
        preference_theme=user.preference_theme,
        public_profile_enabled=user.public_profile_enabled,
        public_profile_show_best_asset=user.public_profile_show_best_asset,
        public_profile_token=user.public_profile_token if user.public_profile_enabled else None,
        organization_id=active_organization.id if active_organization is not None else None,
        organization=(
            OrganizationSummary.model_validate(active_organization)
            if active_organization is not None
            else None
        ),
        is_organization_admin=bool(
            active_membership is not None and active_membership.is_admin
        ),
        memberships=[
            UserMembershipRead(
                organization_id=membership.organization_id,
                organization=OrganizationSummary.model_validate(membership.organization),
                is_organization_admin=membership.is_admin,
                created_at=membership.created_at,
            )
            for membership in memberships
            if membership.organization is not None
        ],
        active_scope=getattr(user, "active_scope", None) or "personal",
        created_at=user.created_at,
    )


def set_active_context(
    db: Session,
    *,
    session: UserSession,
    current_user: User,
    organization_id: int | None,
    scope: str | None = None,
) -> UserSession:
    resolved_scope = scope or ("organization" if organization_id is not None else "personal")

    if resolved_scope in {"personal", "combined"}:
        session.active_organization_id = None
        session.active_scope = resolved_scope
        db.add(session)
        db.commit()
        db.refresh(session)
        return session

    if organization_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="organization_id is required for organization scope",
        )

    membership = (
        db.query(OrganizationMembership)
        .filter(
            OrganizationMembership.user_id == current_user.id,
            OrganizationMembership.organization_id == organization_id,
        )
        .first()
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization not found",
        )

    session.active_organization_id = organization_id
    session.active_scope = "organization"
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def set_active_organization(
    db: Session,
    *,
    session: UserSession,
    current_user: User,
    organization_id: int | None,
) -> UserSession:
    """Backward-compatible wrapper for callers that only select organization context."""
    return set_active_context(
        db,
        session=session,
        current_user=current_user,
        organization_id=organization_id,
    )


def get_active_organization_or_404(user: User) -> Organization:
    active_membership = get_active_membership(user)
    if active_membership is None or active_membership.organization is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active organization is selected",
        )
    return active_membership.organization


def get_active_organization_membership_or_404(user: User) -> OrganizationMembership:
    active_membership = get_active_membership(user)
    if active_membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active organization is selected",
        )
    return active_membership


def build_trade_scope(
    db: Session,
    *,
    current_user: User,
    selected_user_id: int | None = None,
) -> TradeScope:
    if getattr(current_user, "active_scope", "personal") == "combined":
        if selected_user_id is not None and selected_user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found",
            )
        return TradeScope(
            mode="combined",
            active_organization_id=None,
            selected_user_id=current_user.id,
        )

    active_membership = get_active_membership(current_user)

    if active_membership is None:
        if selected_user_id is None or selected_user_id == current_user.id:
            return TradeScope(
                mode="personal",
                active_organization_id=None,
                selected_user_id=current_user.id,
            )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    if active_membership.is_admin:
        if selected_user_id is not None:
            target_membership = (
                db.query(OrganizationMembership.id)
                .filter(
                    OrganizationMembership.user_id == selected_user_id,
                    OrganizationMembership.organization_id == active_membership.organization_id,
                )
                .first()
            )
            if target_membership is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="User not found",
                )
        return TradeScope(
            mode="business_admin",
            active_organization_id=active_membership.organization_id,
            selected_user_id=selected_user_id,
        )

    if selected_user_id is None or selected_user_id == current_user.id:
        return TradeScope(
            mode="business_member",
            active_organization_id=active_membership.organization_id,
            selected_user_id=current_user.id,
        )

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="User not found",
    )


def apply_trade_scope(
    db: Session,
    query,
    *,
    current_user: User,
    selected_user_id: int | None = None,
):
    scope = build_trade_scope(
        db,
        current_user=current_user,
        selected_user_id=selected_user_id,
    )

    if scope.mode == "personal":
        return (
            query.join(Account, Trade.account_id == Account.id).filter(
                Account.organization_id.is_(None),
                Account.owner_user_id == current_user.id,
            ),
            scope,
        )

    if scope.mode == "combined":
        organization_ids = [
            membership.organization_id
            for membership in getattr(current_user, "memberships", []) or []
        ]
        organization_trade_filter = Trade.operator_user_id == current_user.id
        if organization_ids:
            organization_trade_filter = (
                Account.organization_id.in_(organization_ids)
                & organization_trade_filter
            )
        else:
            organization_trade_filter = false()

        return (
            query.join(Account, Trade.account_id == Account.id).filter(
                (
                    Account.organization_id.is_(None)
                    & (Account.owner_user_id == current_user.id)
                )
                | organization_trade_filter
            ),
            scope,
        )

    query = query.join(Account, Trade.account_id == Account.id).filter(
        Account.organization_id == scope.active_organization_id,
    )

    if scope.mode == "business_admin":
        if scope.selected_user_id is not None:
            query = query.filter(Trade.operator_user_id == scope.selected_user_id)
        return query, scope

    return query.filter(Account.assigned_user_id == current_user.id), scope
