from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class StrictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class PersonalProfileUpdate(StrictRequest):
    username: str | None = Field(default=None, min_length=2, max_length=80)
    email: EmailStr | None = None

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str | None) -> str | None:
        if value is not None and not value.replace("_", "").replace("-", "").isalnum():
            raise ValueError("Username may contain letters, numbers, underscores, and hyphens")
        return value


class PreferenceUpdate(StrictRequest):
    theme: Literal["light", "night"]


class PasswordChangeRequest(StrictRequest):
    current_password: str = Field(min_length=1, max_length=1024)
    new_password: str = Field(min_length=10, max_length=1024)


class PublicProfileUpdate(StrictRequest):
    enabled: bool
    show_best_asset: bool = False


class PublicProfileSettings(BaseModel):
    enabled: bool
    show_best_asset: bool
    slug: str | None = None


class PublicProfileRead(BaseModel):
    username: str
    profile_pic_url: str | None = None
    best_asset: str | None = None


class OrganizationIdentityUpdate(StrictRequest):
    name: str = Field(min_length=2, max_length=120)


class OrganizationMemberRoleUpdate(StrictRequest):
    is_admin: bool
