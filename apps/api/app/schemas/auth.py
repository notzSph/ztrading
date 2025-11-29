from pydantic import BaseModel, EmailStr

from app.schemas.user import UserRead


class LoginRequest(BaseModel):
    username: str | None = None
    email: EmailStr | None = None
    password: str

class LoginResponse(BaseModel):
    user: UserRead
