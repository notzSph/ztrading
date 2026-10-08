from __future__ import annotations

import csv
import hashlib
import hmac
import math
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from io import StringIO
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.deps import get_current_user, get_db
from app.libs.helpers.accounts import (
    get_authorized_org_import_account,
    get_or_create_personal_account,
)
from app.libs.helpers.instruments import get_or_create_trade_instrument
from app.libs.helpers.media import remove_managed_file, store_safe_journal_image
from app.libs.helpers.trade_ledger import materialize_trade_ledger
from app.libs.helpers.tradelog import parse_trades_from_csv
from app.libs.helpers.users import apply_trade_scope
from app.models.account import Account
from app.models.trade import Trade, TradeType
from app.models.trade_filter_preset import TradeFilterPreset
from app.models.trade_import import TradeImportBatch, TradeImportItem
from app.models.trade_journal import TradeJournalAttachment, TradeJournalComment
from app.models.user import User
from app.schemas.trade import (
    TradeCsvImport,
    TradeImportConfirm,
    TradeImportPreview,
    TradeImportProvenance,
    TradeImportReconciliation,
    TradeImportResult,
    TradeImportTotals,
    TradeJournalAttachmentRead,
    TradeJournalCommentCreate,
    TradeJournalCommentRead,
    TradeJournalEntriesRead,
    TradeJournalUpdate,
    TradeReviewSelectionRequest,
    TradeReviewUpdate,
    TradeFilterPresetCreate,
    TradeFilterPresetRead,
    TradeFilterPresetUpdate,
    TradeRead,
)

router = APIRouter(tags=["trades"])
TRADE_JOURNAL_IMAGE_DIR = Path(__file__).resolve().parents[3] / "uploads" / "trade_journal"
MAX_COMMENTS_PER_TRADE = 100
MAX_ATTACHMENTS_PER_TRADE = 6

IMPORT_PREVIEW_LIFETIME = timedelta(minutes=30)
IMPORT_PARSER_VERSION = "trade-csv-v1"
_REQUIRED_FIELDS = (
    "id",
    "account",
    "ticker",
    "entry_time",
    "entry_price",
    "exit_time",
    "exit_price",
    "type",
    "quantity",
)
_DECIMAL_FIELDS = (
    "entry_price",
    "exit_price",
    "quantity",
    "fees",
    "swap",
    "gross_pnl",
    "net_pnl",
    "cumulative_pnl",
)
_TOTAL_FIELDS = ("quantity", "gross_pnl", "fees", "swap", "net_pnl")


def _authorized_trade(db: Session, *, trade_pk: int, current_user: User) -> Trade:
    query = db.query(Trade).options(
        selectinload(Trade.instrument),
        selectinload(Trade.account_ref),
    ).filter(Trade.pk == trade_pk)
    query, _ = apply_trade_scope(db, query, current_user=current_user)
    trade = query.first()
    if trade is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trade not found")
    return trade


def _attachment_read(trade_pk: int, attachment: TradeJournalAttachment) -> TradeJournalAttachmentRead:
    return TradeJournalAttachmentRead(
        id=attachment.id,
        original_filename=attachment.original_filename,
        content_type=attachment.content_type,
        byte_size=attachment.byte_size,
        created_at=attachment.created_at,
        content_url=f"/api/v1/trades/{trade_pk}/attachments/{attachment.id}/content",
    )


def _journal_image_path(filename: str) -> Path:
    if (
        len(filename) != 36
        or not filename.endswith(".png")
        or any(character not in "0123456789abcdef" for character in filename[:-4])
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Screenshot not found")
    return TRADE_JOURNAL_IMAGE_DIR / filename


def _import_error(code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail={"code": code, "message": message},
    )


def _require_import_scope(
    db: Session,
    *,
    current_user: User,
    target_user_id: int | None,
    target_account_id: int | None,
) -> tuple[Account | None, int | None, int | None]:
    if getattr(current_user, "active_scope", "personal") == "combined":
        raise _import_error(
            "combined_scope_not_supported",
            "Switch to Personal or a Business context before importing trades",
        )
    if target_user_id is not None:
        raise _import_error(
            "target_user_not_supported",
            "target_user_id is not valid for account-anchored imports",
        )

    organization_id = getattr(current_user, "active_organization_id", None)
    if organization_id is None:
        if target_account_id is not None:
            raise _import_error(
                "target_account_not_supported",
                "target_account_id is only valid in organization context",
            )
        return None, current_user.id, None

    account, operator_user_id = get_authorized_org_import_account(
        db,
        current_user=current_user,
        target_account_id=target_account_id,
    )
    return account, operator_user_id, organization_id


def _source_duplicate_count(csv_data: str) -> int:
    """Count repeated broker IDs before broker parsers intentionally keep one row."""
    try:
        dialect = csv.Sniffer().sniff(csv_data[:4096], delimiters=",;")
        rows = csv.DictReader(StringIO(csv_data), dialect=dialect)
        id_column = next(
            (name for name in ("orderId", "Ticket", "ID", "Position ID") if name in (rows.fieldnames or [])),
            None,
        )
        if id_column is None:
            return 0
        seen: set[str] = set()
        duplicates = 0
        for row in rows:
            value = str(row.get(id_column) or "").strip()
            if value in seen:
                duplicates += 1
            elif value:
                seen.add(value)
        return duplicates
    except (csv.Error, UnicodeError):
        return 0


def _decimal(value: object, *, row_number: int, field: str) -> Decimal:
    try:
        result = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise _import_error(
            "invalid_row",
            f"Row {row_number}: {field} must be a finite number",
        ) from exc
    if not result.is_finite():
        raise _import_error(
            "invalid_row",
            f"Row {row_number}: {field} must be a finite number",
        )
    return result


def _snapshot_rows(frame) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for row_number, raw in enumerate(frame.to_dict(orient="records"), start=1):
        missing = [
            field
            for field in _REQUIRED_FIELDS
            if raw.get(field) is None
            or (isinstance(raw.get(field), float) and math.isnan(raw[field]))
            or str(raw.get(field)).strip() == ""
            or str(raw.get(field)) == "<NA>"
        ]
        if missing:
            raise _import_error(
                "invalid_row",
                f"Row {row_number}: missing required fields: {', '.join(missing)}",
            )
        try:
            trade_type = TradeType(str(raw["type"]))
        except ValueError as exc:
            raise _import_error(
                "invalid_row",
                f"Row {row_number}: unsupported trade type {raw['type']!r}",
            ) from exc

        entry_time = raw["entry_time"].to_pydatetime()
        exit_time = raw["exit_time"].to_pydatetime()
        if exit_time < entry_time:
            raise _import_error(
                "invalid_row",
                f"Row {row_number}: exit_time must not be before entry_time",
            )

        row: dict[str, Any] = {
            "id": str(raw["id"]),
            "account": str(raw["account"]),
            "market": str(raw.get("market") or "Unknown"),
            "ticker": str(raw["ticker"]),
            "entry_time": entry_time.astimezone(timezone.utc).isoformat(),
            "exit_time": exit_time.astimezone(timezone.utc).isoformat(),
            "type": trade_type.value,
        }
        for field in _DECIMAL_FIELDS:
            value = raw.get(field)
            if value is None or str(value) in {"<NA>", "nan", "NaN"}:
                value = 0
            row[field] = str(_decimal(value, row_number=row_number, field=field))
        rows.append(row)
    if not rows:
        raise _import_error("empty_import", "CSV contains no importable trades")
    return rows


def _existing_keys(
    db: Session,
    *,
    rows: list[dict[str, Any]],
    current_user: User,
    organization_account: Account | None,
) -> set[tuple[int, str]]:
    if organization_account is not None:
        account_ids = {organization_account.id}
    else:
        names = {row["account"] for row in rows}
        accounts = (
            db.query(Account)
            .filter(
                Account.owner_user_id == current_user.id,
                Account.organization_id.is_(None),
                Account.name.in_(names),
            )
            .all()
        )
        account_ids = {account.id for account in accounts}
    if not account_ids:
        return set()
    external_ids = {row["id"] for row in rows}
    existing = (
        db.query(Trade.account_id, Trade.id)
        .filter(Trade.account_id.in_(account_ids), Trade.id.in_(external_ids))
        .all()
    )
    return {(account_id, external_id) for account_id, external_id in existing}


def _duplicate_count(
    rows: list[dict[str, Any]],
    existing: set[tuple[int, str]],
    *,
    organization_account: Account | None,
    db: Session,
    current_user: User,
) -> int:
    personal_accounts: dict[str, int] = {}
    if organization_account is None:
        names = {row["account"] for row in rows}
        personal_accounts = {
            account.name: account.id
            for account in db.query(Account)
            .filter(
                Account.owner_user_id == current_user.id,
                Account.organization_id.is_(None),
                Account.name.in_(names),
            )
            .all()
        }
    return sum(
        1
        for row in rows
        if (
            (organization_account.id if organization_account else personal_accounts.get(row["account"], -1)),
            row["id"],
        )
        in existing
    )


def _totals(rows: list[dict[str, Any]]) -> TradeImportTotals:
    return TradeImportTotals(
        **{
            field: sum((Decimal(row[field]) for row in rows), Decimal("0"))
            for field in _TOTAL_FIELDS
        }
    )


def _reconciliation(
    rows: list[dict[str, Any]],
    *,
    duplicate_existing: int,
    duplicate_in_file: int,
) -> TradeImportReconciliation:
    return TradeImportReconciliation(
        parsed=len(rows),
        eligible=len(rows) - duplicate_existing,
        duplicates_existing=duplicate_existing,
        duplicates_in_file=duplicate_in_file,
        invalid=0,
        totals=_totals(rows),
    )


def _provenance(batch: TradeImportBatch) -> TradeImportProvenance:
    return TradeImportProvenance(
        import_id=batch.id,
        source_sha256=batch.source_sha256,
        source_filename=batch.source_filename,
        source_timezone=batch.source_timezone,
        parser_version=batch.parser_version,
        created_at=batch.created_at,
        confirmed_at=batch.confirmed_at,
    )


@router.post("/trades/import/preview", response_model=TradeImportPreview)
def preview_trade_import(
    payload: TradeCsvImport,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TradeImportPreview:
    organization_account, _, organization_id = _require_import_scope(
        db,
        current_user=current_user,
        target_user_id=payload.target_user_id,
        target_account_id=payload.target_account_id,
    )
    try:
        frame = parse_trades_from_csv(
            payload.csv_data,
            source_timezone=payload.source_timezone,
            std_ticker=payload.std_ticker,
        )
    except ValueError as exc:
        raise _import_error("invalid_csv", str(exc)) from exc

    rows = _snapshot_rows(frame)
    if organization_account is not None:
        # The selected organization account is the stored account; expose that
        # same value in preview rather than the broker label it replaces.
        for row in rows:
            row["account"] = organization_account.name
    existing = _existing_keys(
        db,
        rows=rows,
        current_user=current_user,
        organization_account=organization_account,
    )
    duplicate_existing = _duplicate_count(
        rows,
        existing,
        organization_account=organization_account,
        db=db,
        current_user=current_user,
    )
    duplicate_in_file = _source_duplicate_count(payload.csv_data)
    now = datetime.now(timezone.utc)
    raw_token = secrets.token_urlsafe(32)
    batch = TradeImportBatch(
        id=str(uuid.uuid4()),
        confirmation_token_hash=hashlib.sha256(raw_token.encode()).hexdigest(),
        created_by_user_id=current_user.id,
        organization_id=organization_id,
        target_account_id=organization_account.id if organization_account else None,
        source_filename=payload.source_filename,
        source_sha256=hashlib.sha256(payload.csv_data.encode("utf-8")).hexdigest(),
        source_timezone=payload.source_timezone,
        parser_version=IMPORT_PARSER_VERSION,
        parsed_rows=rows,
        status="pending",
        created_at=now,
        expires_at=now + IMPORT_PREVIEW_LIFETIME,
        source_duplicate_count=duplicate_in_file,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return TradeImportPreview(
        preview_id=batch.id,
        confirmation_token=raw_token,
        expires_at=batch.expires_at,
        reconciliation=_reconciliation(
            rows,
            duplicate_existing=duplicate_existing,
            duplicate_in_file=duplicate_in_file,
        ),
        provenance=_provenance(batch),
        sample=rows[:10],
    )


@router.post("/trades/import/confirm", response_model=TradeImportResult)
def confirm_trade_import(
    payload: TradeImportConfirm,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TradeImportResult:
    batch = (
        db.query(TradeImportBatch)
        .filter(TradeImportBatch.id == payload.preview_id)
        .with_for_update()
        .first()
    )
    if batch is None or batch.created_by_user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import preview not found")
    supplied_hash = hashlib.sha256(payload.confirmation_token.encode()).hexdigest()
    if not hmac.compare_digest(supplied_hash, batch.confirmation_token_hash):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import preview not found")
    if batch.status != "pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Import preview has already been confirmed")
    expires_at = batch.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Import preview has expired")

    active_organization_id = getattr(current_user, "active_organization_id", None)
    if active_organization_id != batch.organization_id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Import context changed; create a new preview")
    organization_account, operator_user_id, organization_id = _require_import_scope(
        db,
        current_user=current_user,
        target_user_id=None,
        target_account_id=batch.target_account_id,
    )

    rows = list(batch.parsed_rows)
    existing = _existing_keys(
        db,
        rows=rows,
        current_user=current_user,
        organization_account=organization_account,
    )
    created_trades: list[Trade] = []
    duplicate_count = 0
    for row in rows:
        account = organization_account or get_or_create_personal_account(
            db,
            owner_user_id=current_user.id,
            raw_account=row["account"],
        )
        key = (account.id, row["id"])
        if key in existing:
            duplicate_count += 1
            continue
        instrument = get_or_create_trade_instrument(
            db,
            trade_ticker=row["ticker"],
            fallback_market=row.get("market"),
        )
        trade = Trade(
            id=row["id"],
            user_id=current_user.id if account.organization_id is None else None,
            operator_user_id=operator_user_id,
            account=account.name,
            account_id=account.id,
            stored_market=row.get("market") or "Unknown",
            ticker=row["ticker"],
            instrument=instrument,
            entry_time=datetime.fromisoformat(row["entry_time"]),
            entry_price=Decimal(row["entry_price"]),
            exit_time=datetime.fromisoformat(row["exit_time"]),
            exit_price=Decimal(row["exit_price"]),
            type=TradeType(row["type"]),
            quantity=Decimal(row["quantity"]),
            fees=Decimal(row["fees"]),
            swap=Decimal(row["swap"]),
            gross_pnl=Decimal(row["gross_pnl"]),
            net_pnl=Decimal(row["net_pnl"]),
            cumulative_pnl=Decimal(row["cumulative_pnl"]),
        )
        db.add(trade)
        db.flush()
        db.add(
            TradeImportItem(
                import_id=batch.id,
                trade_pk=trade.pk,
                external_trade_id=trade.id,
            )
        )
        created_trades.append(trade)
        existing.add(key)

    batch.status = "confirmed"
    batch.confirmed_at = datetime.now(timezone.utc)
    batch.created_count = len(created_trades)
    batch.duplicate_count = duplicate_count
    db.commit()

    trade_pks = [trade.pk for trade in created_trades]
    trades = []
    if trade_pks:
        trades = (
            db.query(Trade)
            .options(selectinload(Trade.instrument), selectinload(Trade.account_ref))
            .filter(Trade.pk.in_(trade_pks))
            .order_by(Trade.entry_time.asc())
            .all()
        )
    return TradeImportResult(
        reconciliation=_reconciliation(
            rows,
            duplicate_existing=duplicate_count,
            duplicate_in_file=batch.source_duplicate_count,
        ),
        provenance=_provenance(batch),
        trades=trades,
    )


def _trade_filter_preset_scope(current_user: User) -> tuple[str, int | None]:
    """Return an explicit, non-null context key for user-owned filter state."""
    active_scope = getattr(current_user, "active_scope", "personal")
    organization_id = getattr(current_user, "active_organization_id", None)
    if active_scope == "organization":
        if organization_id is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization context not found")
        return f"organization:{organization_id}", organization_id
    if active_scope in {"personal", "combined"}:
        return active_scope, None
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trade context not found")


def _preset_query(db: Session, *, current_user: User):
    scope_key, organization_id = _trade_filter_preset_scope(current_user)
    return (
        db.query(TradeFilterPreset)
        .filter(
            TradeFilterPreset.owner_user_id == current_user.id,
            TradeFilterPreset.scope_key == scope_key,
            TradeFilterPreset.organization_id == organization_id,
        ),
        scope_key,
        organization_id,
    )


@router.get("/trades/filter-presets", response_model=list[TradeFilterPresetRead])
def list_trade_filter_presets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[TradeFilterPreset]:
    query, _, _ = _preset_query(db, current_user=current_user)
    return query.order_by(TradeFilterPreset.name_key.asc(), TradeFilterPreset.id.asc()).all()


@router.post("/trades/filter-presets", response_model=TradeFilterPresetRead, status_code=status.HTTP_201_CREATED)
def create_trade_filter_preset(
    payload: TradeFilterPresetCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TradeFilterPreset:
    _, scope_key, organization_id = _preset_query(db, current_user=current_user)
    preset = TradeFilterPreset(
        id=str(uuid.uuid4()),
        owner_user_id=current_user.id,
        scope_key=scope_key,
        organization_id=organization_id,
        name=payload.name,
        name_key=payload.name.casefold(),
        config=payload.config.model_dump(),
    )
    db.add(preset)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A preset with that name already exists") from exc
    db.refresh(preset)
    return preset


@router.patch("/trades/filter-presets/{preset_id}", response_model=TradeFilterPresetRead)
def update_trade_filter_preset(
    preset_id: str,
    payload: TradeFilterPresetUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TradeFilterPreset:
    if not payload.model_fields_set:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No preset fields supplied")
    query, _, _ = _preset_query(db, current_user=current_user)
    preset = query.filter(TradeFilterPreset.id == preset_id).first()
    if preset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Filter preset not found")
    updates = payload.model_dump(exclude_unset=True)
    if "name" in updates:
        preset.name = updates["name"]
        preset.name_key = updates["name"].casefold()
    if "config" in updates:
        preset.config = payload.config.model_dump() if payload.config is not None else preset.config
    db.add(preset)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A preset with that name already exists") from exc
    db.refresh(preset)
    return preset


@router.delete("/trades/filter-presets/{preset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trade_filter_preset(
    preset_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    query, _, _ = _preset_query(db, current_user=current_user)
    preset = query.filter(TradeFilterPreset.id == preset_id).first()
    if preset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Filter preset not found")
    db.delete(preset)
    db.commit()


@router.patch("/trades/{trade_pk}/review", response_model=TradeRead)
def update_trade_reviewed_status(
    trade_pk: int,
    payload: TradeReviewUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TradeRead:
    query = (
        db.query(Trade)
        .options(selectinload(Trade.instrument), selectinload(Trade.account_ref))
        .filter(Trade.pk == trade_pk)
    )
    # The internal PK is only resolved after the established account-scoped
    # filter, preserving the account + external trade-id identity invariant.
    query, _ = apply_trade_scope(db, query, current_user=current_user)
    trade = query.first()
    if trade is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trade not found")
    trade.reviewed = payload.reviewed
    if payload.reviewed:
        trade.reviewed_at = datetime.now(timezone.utc)
        trade.reviewed_by_user_id = current_user.id
    else:
        trade.reviewed_at = None
        trade.reviewed_by_user_id = None
    db.add(trade)
    db.commit()
    db.refresh(trade)
    return trade


@router.patch("/trades/{trade_pk}/journal", response_model=TradeRead)
def update_trade_journal(
    trade_pk: int,
    payload: TradeJournalUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TradeRead:
    if not payload.model_fields_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No journal fields supplied",
        )

    query = (
        db.query(Trade)
        .options(selectinload(Trade.instrument), selectinload(Trade.account_ref))
        .filter(Trade.pk == trade_pk)
    )
    query, _ = apply_trade_scope(db, query, current_user=current_user)
    trade = query.first()
    if trade is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Trade not found",
        )

    updates = payload.model_dump(exclude_unset=True)
    if "journal_note" in updates:
        trade.journal_note = updates["journal_note"]
    if "setup_tags" in updates:
        trade.setup_tags = updates["setup_tags"] or []
    if "mistake_tags" in updates:
        trade.mistake_tags = updates["mistake_tags"] or []
    if "plan_adherence" in updates:
        adherence = updates["plan_adherence"]
        trade.plan_adherence = adherence.value if adherence is not None else None

    db.add(trade)
    db.commit()
    db.refresh(trade)
    return trade


@router.post("/trades/review-selection", response_model=list[TradeRead])
def resolve_trade_review_selection(
    payload: TradeReviewSelectionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[TradeRead]:
    """Resolve analytics identities only after applying the current trade scope."""
    requested_by_pk = {member.pk: member for member in payload.members}
    query = db.query(Trade).options(
        selectinload(Trade.instrument),
        selectinload(Trade.account_ref),
    )
    query, _ = apply_trade_scope(
        db,
        query,
        current_user=current_user,
        selected_user_id=payload.user_id,
    )
    # Materialize cumulative values over the complete authorized scope before
    # selecting rows. A bounded review selection must never reset the ledger.
    authorized_ledger = materialize_trade_ledger(query.all())
    matches = {
        trade.pk: trade
        for trade in authorized_ledger
        if trade.pk in requested_by_pk
        and trade.account_id is not None
        and trade.account_id == requested_by_pk[trade.pk].account_id
        and trade.id == requested_by_pk[trade.pk].trade_id
    }
    # Foreign, stale, and mismatched identities are deliberately indistinguishable.
    return [matches[member.pk] for member in payload.members if member.pk in matches]


@router.get("/trades", response_model=list[TradeRead])
def list_trades(
    user_id: int | None = None,
    trade_type: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[TradeRead]:
    trades_query = db.query(Trade).options(
        selectinload(Trade.instrument),
        selectinload(Trade.account_ref),
    )
    trades_query, _ = apply_trade_scope(
        db,
        trades_query,
        current_user=current_user,
        selected_user_id=user_id,
    )
    if trade_type:
        try:
            trades_query = trades_query.filter(Trade.type == TradeType(trade_type.strip().capitalize()))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid trade_type") from exc
    return materialize_trade_ledger(trades_query.all())


@router.get("/trades/{trade_pk}/journal-entries", response_model=TradeJournalEntriesRead)
def list_trade_journal_entries(
    trade_pk: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TradeJournalEntriesRead:
    _authorized_trade(db, trade_pk=trade_pk, current_user=current_user)
    comments = db.query(TradeJournalComment).filter(
        TradeJournalComment.trade_pk == trade_pk,
        TradeJournalComment.author_user_id == current_user.id,
    ).order_by(TradeJournalComment.created_at.desc(), TradeJournalComment.id.desc()).all()
    attachments = db.query(TradeJournalAttachment).filter(
        TradeJournalAttachment.trade_pk == trade_pk,
        TradeJournalAttachment.uploaded_by_user_id == current_user.id,
    ).order_by(TradeJournalAttachment.created_at.desc(), TradeJournalAttachment.id.desc()).all()
    return TradeJournalEntriesRead(
        comments=[TradeJournalCommentRead.model_validate(comment) for comment in comments],
        attachments=[_attachment_read(trade_pk, attachment) for attachment in attachments],
    )


@router.post(
    "/trades/{trade_pk}/comments",
    response_model=TradeJournalCommentRead,
    status_code=status.HTTP_201_CREATED,
)
def create_trade_journal_comment(
    trade_pk: int,
    payload: TradeJournalCommentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TradeJournalComment:
    _authorized_trade(db, trade_pk=trade_pk, current_user=current_user)
    count = db.query(TradeJournalComment.id).filter(
        TradeJournalComment.trade_pk == trade_pk,
        TradeJournalComment.author_user_id == current_user.id,
    ).count()
    if count >= MAX_COMMENTS_PER_TRADE:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Comment limit reached for this trade")
    comment = TradeJournalComment(
        trade_pk=trade_pk,
        author_user_id=current_user.id,
        body=payload.body,
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return comment


@router.delete("/trades/{trade_pk}/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trade_journal_comment(
    trade_pk: int,
    comment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    _authorized_trade(db, trade_pk=trade_pk, current_user=current_user)
    comment = db.query(TradeJournalComment).filter(
        TradeJournalComment.id == comment_id,
        TradeJournalComment.trade_pk == trade_pk,
        TradeJournalComment.author_user_id == current_user.id,
    ).first()
    if comment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found")
    db.delete(comment)
    db.commit()


@router.post(
    "/trades/{trade_pk}/attachments",
    response_model=TradeJournalAttachmentRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_trade_journal_attachment(
    trade_pk: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TradeJournalAttachmentRead:
    _authorized_trade(db, trade_pk=trade_pk, current_user=current_user)
    count = db.query(TradeJournalAttachment.id).filter(
        TradeJournalAttachment.trade_pk == trade_pk,
        TradeJournalAttachment.uploaded_by_user_id == current_user.id,
    ).count()
    if count >= MAX_ATTACHMENTS_PER_TRADE:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Screenshot limit reached for this trade")

    original_filename = Path(file.filename or "screenshot.png").name.strip()[:120] or "screenshot.png"
    storage_filename = await store_safe_journal_image(file, TRADE_JOURNAL_IMAGE_DIR)
    byte_size = _journal_image_path(storage_filename).stat().st_size
    attachment = TradeJournalAttachment(
        trade_pk=trade_pk,
        uploaded_by_user_id=current_user.id,
        storage_filename=storage_filename,
        original_filename=original_filename,
        content_type="image/png",
        byte_size=byte_size,
    )
    try:
        db.add(attachment)
        db.commit()
        db.refresh(attachment)
    except Exception:
        db.rollback()
        remove_managed_file(TRADE_JOURNAL_IMAGE_DIR, storage_filename)
        raise
    return _attachment_read(trade_pk, attachment)


def _owned_attachment(
    db: Session,
    *,
    trade_pk: int,
    attachment_id: int,
    current_user: User,
) -> TradeJournalAttachment:
    _authorized_trade(db, trade_pk=trade_pk, current_user=current_user)
    attachment = db.query(TradeJournalAttachment).filter(
        TradeJournalAttachment.id == attachment_id,
        TradeJournalAttachment.trade_pk == trade_pk,
        TradeJournalAttachment.uploaded_by_user_id == current_user.id,
    ).first()
    if attachment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Screenshot not found")
    return attachment


@router.get("/trades/{trade_pk}/attachments/{attachment_id}/content")
def get_trade_journal_attachment(
    trade_pk: int,
    attachment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> FileResponse:
    attachment = _owned_attachment(
        db, trade_pk=trade_pk, attachment_id=attachment_id, current_user=current_user,
    )
    path = _journal_image_path(attachment.storage_filename)
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Screenshot not found")
    return FileResponse(
        path,
        media_type="image/png",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/trades/{trade_pk}/attachments/{attachment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trade_journal_attachment(
    trade_pk: int,
    attachment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    attachment = _owned_attachment(
        db, trade_pk=trade_pk, attachment_id=attachment_id, current_user=current_user,
    )
    storage_filename = attachment.storage_filename
    db.delete(attachment)
    db.commit()
    remove_managed_file(TRADE_JOURNAL_IMAGE_DIR, storage_filename)
