from datetime import datetime
from pydantic import BaseModel, EmailStr


class UserBase(BaseModel):
    email: EmailStr
    full_name: str | None = None
    is_active: bool = True


class UserCreate(UserBase):
    password: str  # if/when you add auth


class UserRead(UserBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True  # Pydantic v2: allows reading from ORM objects
