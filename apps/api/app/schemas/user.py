from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, field_validator

from app.schemas.organization import OrganizationSummary


class UserBase(BaseModel):
    username: str
    email: EmailStr
    profile_pic: str | None = None

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class UserCreate(UserBase):
    password: str  # plain from client
    profile_type: str = "individual"
    organization_name: str | None = None

    @field_validator("profile_pic")
    @classmethod
    def reject_pre_auth_profile_media(cls, value: str | None) -> None:
        if value:
            raise ValueError("Profile images can be added after sign-in")
        return None


class UserMembershipRead(BaseModel):
    organization_id: int
    organization: OrganizationSummary
    is_organization_admin: bool = False
    created_at: datetime

    @field_validator("is_organization_admin", mode="before")
    @classmethod
    def default_organization_admin_flag(cls, value: bool | None) -> bool:
        return False if value is None else value

    model_config = ConfigDict(from_attributes=True)


class UserRead(UserBase):
    id: int
    profile_type: str
    preference_theme: str = "night"
    public_profile_enabled: bool = False
    public_profile_show_best_asset: bool = False
    public_profile_token: str | None = None
    organization_id: int | None = None
    organization: OrganizationSummary | None = None
    is_organization_admin: bool = False
    memberships: list[UserMembershipRead] = []
    active_scope: str = "personal"
    created_at: datetime

    @field_validator("is_organization_admin", mode="before")
    @classmethod
    def default_organization_admin_flag(cls, value: bool | None) -> bool:
        return False if value is None else value

    model_config = ConfigDict(from_attributes=True, extra="forbid", str_strip_whitespace=True)
