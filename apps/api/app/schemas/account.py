from datetime import datetime

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.overview import TradeOverviewRead


class AccountBase(BaseModel):
    name: str
    starting_balance: Decimal | None = Field(default=None, gt=0)
    risk_unit_mode: Literal["fixed", "percent"] = "fixed"
    risk_unit_value: Decimal | None = Field(default=None, gt=0)

    model_config = ConfigDict(from_attributes=True)


class AccountCreate(AccountBase):
    assigned_user_id: int | None = None


class AccountUpdate(BaseModel):
    name: str | None = None
    assigned_user_id: int | None = None
    starting_balance: Decimal | None = Field(default=None, gt=0)
    risk_unit_mode: Literal["fixed", "percent"] | None = None
    risk_unit_value: Decimal | None = Field(default=None, gt=0)


class AccountRead(AccountBase):
    id: int
    owner_user_id: int | None = None
    assigned_user_id: int | None = None
    organization_id: int | None = None
    created_at: datetime


class AccountOverviewRead(TradeOverviewRead):
    account: str
    account_id: int | None = None
    organization_id: int | None = None
    starting_balance: Decimal | None = None
    risk_unit_mode: Literal["fixed", "percent"] = "fixed"
    risk_unit_value: Decimal | None = None
