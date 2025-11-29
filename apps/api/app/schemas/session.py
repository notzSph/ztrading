from datetime import datetime

from pydantic import BaseModel


class SessionRead(BaseModel):
    id: int
    session_token: str
    user_id: int
    user_agent: str | None = None
    ip_address: str | None = None
    created_at: datetime
    expires_at: datetime

    class Config:
        from_attributes = True
