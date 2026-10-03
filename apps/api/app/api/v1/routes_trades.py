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
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, selectinload

from app.deps import get_current_user, get_db
from app.libs.helpers.accounts import (
    get_authorized_org_import_account,
    get_or_create_personal_account,
)
from app.libs.helpers.instruments import get_or_create_trade_instrument
from app.libs.helpers.tradelog import parse_trades_from_csv
from app.libs.helpers.users import apply_trade_scope
from app.models.account import Account
from app.models.trade import Trade, TradeType
from app.models.trade_import import TradeImportBatch, TradeImportItem
from app.models.user import User
from app.schemas.trade import (
    TradeCsvImport,
    TradeImportConfirm,
    TradeImportPreview,
    TradeImportProvenance,
    TradeImportReconciliation,
    TradeImportResult,
    TradeImportTotals,
    TradeJournalUpdate,
    TradeRead,
)

router = APIRouter(tags=["trades"])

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


@router.get("/trades", response_model=list[TradeRead])
def list_trades(
    user_id: int | None = None,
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
    return trades_query.order_by(Trade.entry_time.asc()).all()
