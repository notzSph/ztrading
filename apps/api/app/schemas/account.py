from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.schemas.overview import TradeOverviewRead


class AccountBase(BaseModel):
    name: str

    model_config = ConfigDict(from_attributes=True)


class AccountCreate(AccountBase):
    assigned_user_id: int | None = None


class AccountUpdate(BaseModel):
    name: str | None = None
    assigned_user_id: int | None = None


class AccountRead(AccountBase):
    id: int
    owner_user_id: int | None = None
    assigned_user_id: int | None = None
    organization_id: int | None = None
    created_at: datetime


class AccountOverviewRead(TradeOverviewRead):
    account: str
