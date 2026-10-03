from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.libs.helpers.timestamps import as_utc_datetime, get_iana_timezone
from app.models.trade import TradeType


class TradeBase(BaseModel):
    id: str
    account: str
    account_id: int | None = None
    market: str | None = None
    ticker: str
    instrument_id: int | None = None
    entry_time: datetime
    entry_price: Decimal
    exit_time: datetime
    exit_price: Decimal
    type: TradeType
    quantity: Decimal
    fees: Decimal | None = None
    swap: Decimal | None = None
    gross_pnl: Decimal | None = None
    net_pnl: Decimal | None = None
    cumulative_pnl: Decimal | None = None

    model_config = ConfigDict(from_attributes=True)


class TradeCreate(TradeBase):
    @field_validator("entry_time", "exit_time", mode="after")
    @classmethod
    def require_explicit_trade_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("trade timestamps must include a timezone offset")
        return as_utc_datetime(value)


class TradeRead(TradeBase):
    pk: int
    user_id: int | None = None
    operator_user_id: int | None = None
    symbol: str | None = None
    name: str | None = None
    logo_url: str | None = None

    @field_validator("entry_time", "exit_time", mode="after")
    @classmethod
    def normalize_stored_trade_instants(cls, value: datetime) -> datetime:
        return as_utc_datetime(value)


class TradeCsvImport(BaseModel):
    """CSV and interpretation settings used only to create an immutable preview."""

    csv_data: str = Field(min_length=1, max_length=5_000_000)
    source_timezone: str
    source_filename: str | None = Field(default=None, max_length=255)
    std_ticker: bool = True
    target_user_id: int | None = None
    target_account_id: int | None = None

    @field_validator("source_timezone")
    @classmethod
    def require_iana_source_timezone(cls, value: str) -> str:
        get_iana_timezone(value)
        return value


class TradeImportConfirm(BaseModel):
    preview_id: str = Field(min_length=36, max_length=36)
    confirmation_token: str = Field(min_length=32, max_length=256)


class TradeImportTotals(BaseModel):
    quantity: Decimal
    gross_pnl: Decimal
    fees: Decimal
    swap: Decimal
    net_pnl: Decimal


class TradeImportReconciliation(BaseModel):
    parsed: int
    eligible: int
    duplicates_existing: int
    duplicates_in_file: int
    invalid: int
    totals: TradeImportTotals


class TradeImportProvenance(BaseModel):
    import_id: str
    source_sha256: str
    source_filename: str | None
    source_timezone: str
    parser_version: str
    created_at: datetime
    confirmed_at: datetime | None = None


class TradeImportPreview(BaseModel):
    preview_id: str
    confirmation_token: str
    expires_at: datetime
    reconciliation: TradeImportReconciliation
    provenance: TradeImportProvenance
    sample: list[TradeBase]


class TradeImportResult(BaseModel):
    reconciliation: TradeImportReconciliation
    provenance: TradeImportProvenance
    trades: list[TradeRead]
