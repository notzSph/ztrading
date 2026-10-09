from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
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
from app.libs.helpers.media import remove_managed_file, store_safe_png
from app.libs.helpers.users import add_membership, build_user, find_user_by_identity
from app.models.account import Account
from app.models.organization import Organization
from app.models.organization_membership import OrganizationMembership
from app.models.session import UserSession
from app.models.user import User
from app.schemas.account import AccountCreate, AccountRead, AccountUpdate
from app.schemas.account_security import OrganizationIdentityUpdate, OrganizationMemberRoleUpdate
from app.schemas.organization import (
    OrganizationExistingUserAttach,
    OrganizationMemberCreate,
    OrganizationRead,
    OrganizationSummary,
    OrganizationUserRead,
)

router = APIRouter(prefix="/organizations", tags=["organizations"])
UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "uploads"
ORGANIZATION_LOGO_DIR = UPLOAD_ROOT / "organization_logos"
PROFILE_IMAGE_DIR = UPLOAD_ROOT / "profile_pics"
PRIVATE_MEDIA_HEADERS = {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
}


def _managed_png_path(directory: Path, filename: str | None, detail: str) -> Path:
    if not filename or len(filename) != 36 or not filename.endswith(".png"):
        raise HTTPException(status_code=404, detail=detail)
    path = directory / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail=detail)
    return path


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
        profile_pic=None,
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
        logo_filename=organization.logo_filename,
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


@router.get("/me/logo", response_class=FileResponse)
def read_current_organization_logo(
    organization: Organization = Depends(get_current_organization),
):
    return FileResponse(
        _managed_png_path(
            ORGANIZATION_LOGO_DIR,
            organization.logo_filename,
            "Organization logo not found",
        ),
        media_type="image/png",
        headers=PRIVATE_MEDIA_HEADERS,
    )


@router.get("/me/users/{user_id}/avatar", response_class=FileResponse)
def read_current_organization_member_avatar(
    user_id: int,
    organization: Organization = Depends(get_current_organization),
    db: Session = Depends(get_db),
):
    membership = (
        db.query(OrganizationMembership)
        .filter(
            OrganizationMembership.organization_id == organization.id,
            OrganizationMembership.user_id == user_id,
        )
        .first()
    )
    if membership is None or membership.user is None:
        raise HTTPException(status_code=404, detail="Organization member not found")
    return FileResponse(
        _managed_png_path(
            PROFILE_IMAGE_DIR,
            membership.user.profile_pic,
            "Profile image not found",
        ),
        media_type="image/png",
        headers=PRIVATE_MEDIA_HEADERS,
    )


@router.patch("/me", response_model=OrganizationSummary)
def update_current_organization_identity(
    payload: OrganizationIdentityUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> OrganizationSummary:
    organization = get_current_organization(current_user=current_user, db=db)
    organization.name = payload.name
    db.add(organization)
    db.commit()
    db.refresh(organization)
    return OrganizationSummary.model_validate(organization)


@router.post("/me/logo", response_model=OrganizationSummary)
async def replace_current_organization_logo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> OrganizationSummary:
    organization = get_current_organization(current_user=current_user, db=db)
    db.query(Organization.id).filter(Organization.id == organization.id).with_for_update().one()
    db.refresh(organization)
    previous = organization.logo_filename
    filename = await store_safe_png(file, ORGANIZATION_LOGO_DIR)
    organization.logo_filename = filename
    db.add(organization)
    try:
        db.commit()
    except Exception:
        db.rollback()
        remove_managed_file(ORGANIZATION_LOGO_DIR, filename)
        raise
    db.refresh(organization)
    remove_managed_file(ORGANIZATION_LOGO_DIR, previous)
    return OrganizationSummary.model_validate(organization)


@router.delete("/me/logo", response_model=OrganizationSummary)
def delete_current_organization_logo(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> OrganizationSummary:
    organization = get_current_organization(current_user=current_user, db=db)
    db.query(Organization.id).filter(Organization.id == organization.id).with_for_update().one()
    db.refresh(organization)
    previous = organization.logo_filename
    organization.logo_filename = None
    db.add(organization)
    db.commit()
    db.refresh(organization)
    remove_managed_file(ORGANIZATION_LOGO_DIR, previous)
    return OrganizationSummary.model_validate(organization)


@router.patch("/me/users/{user_id}", response_model=OrganizationUserRead)
def update_current_organization_member_role(
    user_id: int,
    payload: OrganizationMemberRoleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> OrganizationUserRead:
    organization = get_current_organization(current_user=current_user, db=db)
    db.query(Organization.id).filter(Organization.id == organization.id).with_for_update().one()
    membership = (
        db.query(OrganizationMembership)
        .filter(
            OrganizationMembership.organization_id == organization.id,
            OrganizationMembership.user_id == user_id,
        )
        .first()
    )
    if membership is None or membership.user is None:
        raise HTTPException(status_code=404, detail="Organization member not found")
    if user_id == current_user.id and not payload.is_admin:
        raise HTTPException(status_code=400, detail="You cannot remove your own admin access")
    if membership.is_admin and not payload.is_admin:
        admin_count = (
            db.query(OrganizationMembership)
            .filter(
                OrganizationMembership.organization_id == organization.id,
                OrganizationMembership.is_admin.is_(True),
            )
            .count()
        )
        if admin_count <= 1:
            raise HTTPException(status_code=400, detail="The organization must retain an admin")
    membership.is_admin = payload.is_admin
    db.add(membership)
    db.commit()
    db.refresh(membership)
    return OrganizationUserRead(
        id=membership.user.id,
        username=membership.user.username,
        email=membership.user.email,
        profile_pic=membership.user.profile_pic,
        is_organization_admin=membership.is_admin,
        created_at=membership.user.created_at,
    )


@router.delete("/me/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_current_organization_member(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_organization_admin),
) -> None:
    organization = get_current_organization(current_user=current_user, db=db)
    db.query(Organization.id).filter(Organization.id == organization.id).with_for_update().one()
    membership = (
        db.query(OrganizationMembership)
        .filter(
            OrganizationMembership.organization_id == organization.id,
            OrganizationMembership.user_id == user_id,
        )
        .first()
    )
    if membership is None:
        raise HTTPException(status_code=404, detail="Organization member not found")
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot remove yourself from the active organization")
    if membership.is_admin:
        admin_count = (
            db.query(OrganizationMembership)
            .filter(
                OrganizationMembership.organization_id == organization.id,
                OrganizationMembership.is_admin.is_(True),
            )
            .count()
        )
        if admin_count <= 1:
            raise HTTPException(status_code=400, detail="The organization must retain an admin")

    db.query(Account).filter(
        Account.organization_id == organization.id,
        Account.assigned_user_id == user_id,
    ).update({Account.assigned_user_id: None}, synchronize_session=False)
    db.query(UserSession).filter(
        UserSession.user_id == user_id,
        UserSession.active_organization_id == organization.id,
    ).update(
        {UserSession.active_organization_id: None, UserSession.active_scope: "personal"},
        synchronize_session=False,
    )
    db.delete(membership)
    db.commit()
    return None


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
        starting_balance=payload.starting_balance,
        risk_unit_mode=payload.risk_unit_mode,
        risk_unit_value=payload.risk_unit_value,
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

    for field in ("starting_balance", "risk_unit_mode", "risk_unit_value"):
        if field in payload.model_fields_set:
            setattr(account, field, getattr(payload, field))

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
