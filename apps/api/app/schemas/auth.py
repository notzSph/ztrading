from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.user import UserRead


class StrictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LoginRequest(BaseModel):
    username: str | None = None
    email: EmailStr | None = None
    password: str


class LoginResponse(BaseModel):
    user: UserRead


class ActiveOrganizationUpdateRequest(BaseModel):
    organization_id: int | None = None
    scope: Literal["personal", "organization", "combined"] | None = None


class ForgotPasswordRequest(StrictRequest):
    email: EmailStr


class ResetPasswordRequest(StrictRequest):
    token: str = Field(min_length=32, max_length=512)
    new_password: str = Field(min_length=10, max_length=1024)
