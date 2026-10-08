from datetime import datetime
from decimal import Decimal
from enum import Enum

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    field_serializer,
    field_validator,
    model_validator,
)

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


class PlanAdherence(str, Enum):
    followed = "followed"
    deviated = "deviated"
    not_applicable = "not_applicable"


class TradeRead(TradeBase):
    pk: int
    realized_r: Decimal | None = None
    user_id: int | None = None
    operator_user_id: int | None = None
    symbol: str | None = None
    name: str | None = None
    logo_url: str | None = None
    journal_note: str | None = None
    setup_tags: list[str] = Field(default_factory=list)
    mistake_tags: list[str] = Field(default_factory=list)
    plan_adherence: PlanAdherence | None = None
    reviewed: bool = False
    reviewed_at: datetime | None = None
    reviewed_by_user_id: int | None = None

    @field_validator("entry_time", "exit_time", mode="after")
    @classmethod
    def normalize_stored_trade_instants(cls, value: datetime) -> datetime:
        return as_utc_datetime(value)


class TradeSelectionIdentity(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pk: int = Field(gt=0)
    account_id: int = Field(gt=0)
    trade_id: str = Field(min_length=1, max_length=255)


class TradeReviewSelectionRequest(BaseModel):
    """Bounded account-anchored identities produced by authorized analytics."""

    model_config = ConfigDict(extra="forbid")

    members: list[TradeSelectionIdentity] = Field(min_length=1, max_length=250)
    user_id: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def unique_identities(self):
        identities = {(item.pk, item.account_id, item.trade_id) for item in self.members}
        if len(identities) != len(self.members):
            raise ValueError("selection members must be unique")
        return self


class TradeJournalUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    journal_note: str | None = Field(default=None, max_length=4000)
    setup_tags: list[str] | None = Field(default=None, max_length=12)
    mistake_tags: list[str] | None = Field(default=None, max_length=12)
    plan_adherence: PlanAdherence | None = None

    @field_validator("journal_note")
    @classmethod
    def normalize_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    @field_validator("setup_tags", "mistake_tags")
    @classmethod
    def normalize_tags(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        normalized: list[str] = []
        seen: set[str] = set()
        for raw_tag in value:
            tag = raw_tag.strip()
            if not tag:
                raise ValueError("tags must not be blank")
            if len(tag) > 32:
                raise ValueError("tags must be 32 characters or shorter")
            key = tag.casefold()
            if key not in seen:
                normalized.append(tag)
                seen.add(key)
        return normalized


class TradeCsvImport(BaseModel):
    """CSV and interpretation settings used only to create an immutable preview."""

    model_config = ConfigDict(extra="forbid")

    csv_data: str = Field(min_length=1, max_length=5_000_000)
    source_timezone: str = Field(min_length=1, max_length=255)
    source_filename: str | None = Field(default=None, min_length=1, max_length=255)
    std_ticker: bool = True
    target_user_id: int | None = Field(default=None, gt=0)
    target_account_id: int | None = Field(default=None, gt=0)

    @field_validator("csv_data")
    @classmethod
    def bound_csv_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 5_000_000:
            raise ValueError("CSV data exceeds the maximum byte size")
        return value

    @field_validator("source_timezone")
    @classmethod
    def require_iana_source_timezone(cls, value: str) -> str:
        get_iana_timezone(value)
        return value


class TradeImportConfirm(BaseModel):
    preview_id: str = Field(min_length=36, max_length=36)
    confirmation_token: str = Field(min_length=32, max_length=256)


class TradeImportTotals(BaseModel):
    """Exact reconciliation totals serialized as canonical decimal strings."""

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "quantity": "3.0",
                    "gross_pnl": "6.0",
                    "fees": "3.0",
                    "swap": "0.0",
                    "net_pnl": "3.0",
                }
            ]
        }
    )

    quantity: Decimal
    gross_pnl: Decimal
    fees: Decimal
    swap: Decimal
    net_pnl: Decimal

    @field_serializer("quantity", "gross_pnl", "fees", "swap", "net_pnl", when_used="json")
    def serialize_decimal_total(self, value: Decimal) -> str:
        serialized = format(value, "f")
        return serialized if "." in serialized else f"{serialized}.0"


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

class TradeReviewUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reviewed: StrictBool


class TradeFilterConfig(BaseModel):
    """Only non-sensitive, currently supported tradelog filtering state."""

    model_config = ConfigDict(extra="forbid")

    search: str | None = Field(default=None, max_length=128)
    setup_tags: list[str] = Field(default_factory=list, max_length=12)
    mistake_tags: list[str] = Field(default_factory=list, max_length=12)
    reviewed: StrictBool | None = None
    ordering: str = Field(
        default="entry_time_desc",
        pattern="^(entry_time_desc|entry_time_asc|net_pnl_desc|net_pnl_asc)$",
    )

    @field_validator("search")
    @classmethod
    def normalize_search(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    @field_validator("setup_tags", "mistake_tags")
    @classmethod
    def normalize_filter_tags(cls, value: list[str]) -> list[str]:
        normalized: list[str] = []
        seen: set[str] = set()
        for raw_tag in value:
            tag = raw_tag.strip()
            if not tag:
                raise ValueError("tags must not be blank")
            if len(tag) > 32:
                raise ValueError("tags must be 32 characters or shorter")
            key = tag.casefold()
            if key not in seen:
                normalized.append(tag)
                seen.add(key)
        return normalized


class TradeFilterPresetCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    config: TradeFilterConfig

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        normalized = " ".join(value.split())
        if not normalized:
            raise ValueError("name must not be blank")
        if len(normalized.casefold()) > 80:
            raise ValueError("name must be 80 characters or shorter")
        return normalized


class TradeFilterPresetUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=80)
    config: TradeFilterConfig | None = None

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = " ".join(value.split())
        if not normalized:
            raise ValueError("name must not be blank")
        if len(normalized.casefold()) > 80:
            raise ValueError("name must be 80 characters or shorter")
        return normalized

    @model_validator(mode="after")
    def reject_explicit_nulls(self):
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name must not be null")
        if "config" in self.model_fields_set and self.config is None:
            raise ValueError("config must not be null")
        return self


class TradeFilterPresetRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    config: TradeFilterConfig
    created_at: datetime
    updated_at: datetime


class TradeJournalCommentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: str = Field(min_length=1, max_length=2000)

    @field_validator("body")
    @classmethod
    def reject_blank_comment(cls, value: str) -> str:
        body = value.strip()
        if not body:
            raise ValueError("comment cannot be blank")
        return body


class TradeJournalCommentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    body: str
    created_at: datetime


class TradeJournalAttachmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    original_filename: str
    content_type: str
    byte_size: int
    created_at: datetime
    content_url: str


class TradeJournalEntriesRead(BaseModel):
    comments: list[TradeJournalCommentRead]
    attachments: list[TradeJournalAttachmentRead]
