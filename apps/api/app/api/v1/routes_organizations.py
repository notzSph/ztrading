from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.deps import (
    get_current_user,
    get_current_organization,
    get_current_organization_admin,
    get_db,
)
from app.libs.helpers.accounts import (
    get_visible_accounts,
    validate_organization_account_assignment,
)
from app.libs.helpers.users import add_membership, build_user, find_user_by_identity
from app.models.account import Account
from app.models.organization import Organization
from app.models.organization_membership import OrganizationMembership
from app.models.user import User
from app.schemas.account import AccountCreate, AccountRead, AccountUpdate
from app.schemas.organization import (
    OrganizationExistingUserAttach,
    OrganizationMemberCreate,
    OrganizationRead,
    OrganizationUserRead,
)

router = APIRouter(prefix="/organizations", tags=["organizations"])


@router.post("/me/users", response_model=OrganizationUserRead)
def create_organization_user(
    payload: OrganizationMemberCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> OrganizationUserRead:
    organization = get_current_organization(current_user=current_user, db=db)

    existing = find_user_by_identity(
        db,
        username=payload.username,
        email=payload.email,
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username or email already in use",
        )

    user = build_user(
        username=payload.username,
        email=payload.email,
        password=payload.password,
        profile_pic=payload.profile_pic,
    )
    db.add(user)
    db.flush()
    add_membership(
        db,
        user=user,
        organization=organization,
        is_admin=False,
    )
    db.commit()
    db.refresh(user)

    membership = (
        db.query(OrganizationMembership)
        .filter(
            OrganizationMembership.user_id == user.id,
            OrganizationMembership.organization_id == organization.id,
        )
        .first()
    )
    return OrganizationUserRead(
        id=user.id,
        username=user.username,
        email=user.email,
        profile_pic=user.profile_pic,
        is_organization_admin=bool(membership and membership.is_admin),
        created_at=user.created_at,
    )


@router.post("/me/users/attach", response_model=OrganizationUserRead)
def attach_existing_organization_user(
    payload: OrganizationExistingUserAttach,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> OrganizationUserRead:
    organization = get_current_organization(current_user=current_user, db=db)

    user = (
        db.query(User)
        .filter(User.email == payload.email.strip())
        .first()
    )
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )
    existing_membership = (
        db.query(OrganizationMembership.id)
        .filter(
            OrganizationMembership.user_id == user.id,
            OrganizationMembership.organization_id == organization.id,
        )
        .first()
    )
    if existing_membership is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User is already assigned to this organization",
        )

    add_membership(
        db,
        user=user,
        organization=organization,
        is_admin=False,
    )
    db.commit()
    db.refresh(user)

    return OrganizationUserRead(
        id=user.id,
        username=user.username,
        email=user.email,
        profile_pic=user.profile_pic,
        is_organization_admin=False,
        created_at=user.created_at,
    )


@router.get("/me", response_model=OrganizationRead)
def read_current_organization(
    organization: Organization = Depends(get_current_organization),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrganizationRead:
    accounts = get_visible_accounts(db, current_user=current_user)

    return OrganizationRead(
        id=organization.id,
        name=organization.name,
        created_at=organization.created_at,
        users=[
            OrganizationUserRead(
                id=membership.user.id,
                username=membership.user.username,
                email=membership.user.email,
                profile_pic=membership.user.profile_pic,
                is_organization_admin=membership.is_admin,
                created_at=membership.user.created_at,
            )
            for membership in sorted(
                organization.memberships,
                key=lambda membership: membership.user.username.lower()
                if membership.user is not None
                else "",
            )
            if membership.user is not None
        ],
        accounts=[AccountRead.model_validate(account) for account in accounts],
    )


@router.get("/me/users", response_model=list[OrganizationUserRead])
def list_current_organization_users(
    organization: Organization = Depends(get_current_organization),
) -> list[OrganizationUserRead]:
    return [
        OrganizationUserRead(
            id=membership.user.id,
            username=membership.user.username,
            email=membership.user.email,
            profile_pic=membership.user.profile_pic,
            is_organization_admin=membership.is_admin,
            created_at=membership.user.created_at,
        )
        for membership in sorted(
            organization.memberships,
            key=lambda membership: membership.user.username.lower()
            if membership.user is not None
            else "",
        )
        if membership.user is not None
    ]


@router.get("/me/accounts", response_model=list[AccountRead])
def list_current_organization_accounts(
    db: Session = Depends(get_db),
    organization: Organization = Depends(get_current_organization),
    current_user: User = Depends(get_current_user),
) -> list[AccountRead]:
    return get_visible_accounts(db, current_user=current_user)


@router.post("/me/accounts", response_model=AccountRead)
def create_current_organization_account(
    payload: AccountCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> AccountRead:
    organization = get_current_organization(current_user=current_user, db=db)
    account_name = payload.name.strip()
    if not account_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account name is required",
        )

    validate_organization_account_assignment(
        db,
        organization_id=organization.id,
        assigned_user_id=payload.assigned_user_id,
    )
    account = Account(
        name=account_name,
        organization_id=organization.id,
        owner_user_id=None,
        assigned_user_id=payload.assigned_user_id,
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return account


@router.patch("/me/accounts/{account_id}", response_model=AccountRead)
def update_current_organization_account(
    account_id: int,
    payload: AccountUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> AccountRead:
    organization = get_current_organization(current_user=current_user, db=db)
    account = (
        db.query(Account)
        .filter(
            Account.id == account_id,
            Account.organization_id == organization.id,
        )
        .first()
    )
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization account not found",
        )

    if payload.name is not None:
        account_name = payload.name.strip()
        if not account_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Account name is required",
            )
        account.name = account_name

    if "assigned_user_id" in payload.model_fields_set:
        validate_organization_account_assignment(
            db,
            organization_id=organization.id,
            assigned_user_id=payload.assigned_user_id,
        )
        account.assigned_user_id = payload.assigned_user_id

    db.add(account)
    db.commit()
    db.refresh(account)
    return account


@router.delete("/me/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_current_organization_account(
    account_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> None:
    organization = get_current_organization(current_user=current_user, db=db)
    account = (
        db.query(Account)
        .filter(
            Account.id == account_id,
            Account.organization_id == organization.id,
        )
        .first()
    )
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization account not found",
        )

    db.delete(account)
    db.commit()
    return None
