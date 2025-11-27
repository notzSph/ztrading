from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy import false, select
from sqlalchemy.orm import Session

from app.models.account import Account
from app.models.organization_membership import OrganizationMembership
from app.models.trade import Trade
from app.models.user import User


def normalize_account_name(raw_account: str | None) -> str | None:
    if raw_account is None:
        return None

    account_name = str(raw_account).strip()
    if not account_name:
        return None

    return account_name


def get_or_create_personal_account(
    db: Session,
    *,
    owner_user_id: int,
    raw_account: str | None,
) -> Account:
    account_name = normalize_account_name(raw_account)
    if account_name is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account name is required for personal imports",
        )

    existing = (
        db.execute(
            select(Account).where(
                Account.owner_user_id == owner_user_id,
                Account.organization_id.is_(None),
                Account.name == account_name,
            )
        )
        .scalars()
        .first()
    )
    if existing is not None:
        return existing

    account = Account(
        owner_user_id=owner_user_id,
        organization_id=None,
        assigned_user_id=None,
        name=account_name,
    )
    db.add(account)
    db.flush()
    return account


def validate_organization_account_assignment(
    db: Session,
    *,
    organization_id: int,
    assigned_user_id: int | None,
) -> None:
    if assigned_user_id is None:
        return

    membership = (
        db.query(OrganizationMembership.id)
        .filter(
            OrganizationMembership.user_id == assigned_user_id,
            OrganizationMembership.organization_id == organization_id,
        )
        .first()
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assigned user must belong to this organization",
        )


def _active_membership(current_user: User) -> OrganizationMembership | None:
    active_organization_id = getattr(current_user, "active_organization_id", None)
    if active_organization_id is None:
        return None

    for membership in getattr(current_user, "memberships", []) or []:
        if membership.organization_id == active_organization_id:
            return membership
    return None


def get_visible_accounts(
    db: Session,
    *,
    current_user: User,
) -> list[Account]:
    if getattr(current_user, "active_scope", "personal") == "combined":
        organization_ids = [
            membership.organization_id
            for membership in getattr(current_user, "memberships", []) or []
        ]
        organization_account_filter = Account.id.in_(
            db.query(Trade.account_id).filter(
                Trade.operator_user_id == current_user.id,
                Trade.account_id.is_not(None),
            )
        )
        if organization_ids:
            organization_account_filter = (
                Account.organization_id.in_(organization_ids)
                & organization_account_filter
            )
        else:
            organization_account_filter = false()

        return (
            db.query(Account)
            .filter(
                (
                    Account.owner_user_id == current_user.id
                )
                | organization_account_filter
            )
            .order_by(Account.name.asc())
            .all()
        )

    membership = _active_membership(current_user)
    active_organization_id = membership.organization_id if membership is not None else None
    is_active_admin = bool(membership is not None and membership.is_admin)

    if active_organization_id is None:
        return (
            db.query(Account)
            .filter(
                Account.owner_user_id == current_user.id,
                Account.organization_id.is_(None),
            )
            .order_by(Account.name.asc())
            .all()
        )

    query = db.query(Account).filter(Account.organization_id == active_organization_id)
    if not is_active_admin:
        query = query.filter(Account.assigned_user_id == current_user.id)

    return query.order_by(Account.name.asc()).all()


def get_authorized_org_import_account(
    db: Session,
    *,
    current_user: User,
    target_account_id: int | None,
) -> tuple[Account, int | None]:
    membership = _active_membership(current_user)
    active_organization_id = membership.organization_id if membership is not None else None
    is_active_admin = bool(membership is not None and membership.is_admin)

    if active_organization_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="target_account_id is only valid in organization context",
        )
    if target_account_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="target_account_id is required for organization imports",
        )

    account = (
        db.query(Account)
        .filter(
            Account.id == target_account_id,
            Account.organization_id == active_organization_id,
        )
        .first()
    )
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization account not found",
        )

    if not is_active_admin and account.assigned_user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only import into organization accounts assigned to you",
        )

    if is_active_admin and account.assigned_user_id is not None:
        return account, account.assigned_user_id

    return account, current_user.id
