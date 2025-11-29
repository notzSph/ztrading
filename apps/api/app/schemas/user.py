from datetime import datetime

from pydantic import BaseModel, EmailStr


class UserBase(BaseModel):
    username: str
    email: EmailStr
    profile_pic: str | None = None   # 👈 added


class UserCreate(UserBase):
    password: str  # plain from client


class UserRead(UserBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True
