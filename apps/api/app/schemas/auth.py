from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr

from app.schemas.user import UserRead


class LoginRequest(BaseModel):
    username: str | None = None
    email: EmailStr | None = None
    password: str


class LoginResponse(BaseModel):
    user: UserRead


class ActiveOrganizationUpdateRequest(BaseModel):
    organization_id: int | None = None
    scope: Literal["personal", "organization", "combined"] | None = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    user_id: int
    token: str
    new_password: str
