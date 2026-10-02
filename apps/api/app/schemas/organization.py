from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.account import AccountRead


class OrganizationBase(BaseModel):
    name: str
    logo_filename: str | None = None

    model_config = ConfigDict(from_attributes=True)


class OrganizationCreate(OrganizationBase):
    pass


class OrganizationMemberCreate(BaseModel):
    username: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=10, max_length=1024)

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class OrganizationExistingUserAttach(BaseModel):
    email: EmailStr

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class OrganizationSummary(OrganizationBase):
    id: int
    created_at: datetime


class OrganizationUserRead(BaseModel):
    id: int
    username: str
    email: str
    profile_pic: str | None = None
    is_organization_admin: bool = False
    created_at: datetime

    @field_validator("is_organization_admin", mode="before")
    @classmethod
    def default_organization_admin_flag(cls, value: bool | None) -> bool:
        return False if value is None else value

    model_config = ConfigDict(from_attributes=True)


class OrganizationRead(OrganizationSummary):
    users: list[OrganizationUserRead] = []
    accounts: list[AccountRead] = []
