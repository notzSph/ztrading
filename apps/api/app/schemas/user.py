from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, field_validator

from app.schemas.organization import OrganizationSummary


class UserBase(BaseModel):
    username: str
    email: EmailStr
    profile_pic: str | None = None   # 👈 added


class UserCreate(UserBase):
    password: str  # plain from client
    profile_type: str = "individual"
    organization_name: str | None = None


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

    class Config:
        from_attributes = True
