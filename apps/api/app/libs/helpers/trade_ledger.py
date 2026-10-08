from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Iterable

from app.models.trade import Trade
from app.schemas.trade import TradeRead


def _chronology(value: datetime) -> datetime:
    """Normalize database datetimes only for deterministic in-memory ordering."""
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def materialize_trade_ledger(trades: Iterable[Trade]) -> list[TradeRead]:
    """Build one exact, chronological net-P&L ledger without mutating stored rows.

    The stored cumulative_pnl column is import provenance, not an aggregate source.
    A trade can appear more than once after joins, so internal primary key identity is
    de-duplicated before accumulation. Net P&L is already fee/swap inclusive under
    each importer contract and is therefore summed directly without another fee pass.
    """
    unique: dict[int, Trade] = {}
    for trade in trades:
        unique.setdefault(trade.pk, trade)

    ordered = sorted(
        unique.values(),
        key=lambda trade: (
            _chronology(trade.exit_time),
            _chronology(trade.entry_time),
            trade.pk,
        ),
    )
    running = Decimal("0")
    ledger: list[TradeRead] = []
    for trade in ordered:
        prior_pnl = running
        if trade.net_pnl is not None:
            running += Decimal(trade.net_pnl)
        realized_r = trade.realized_r
        account = trade.account_ref
        if account is not None and account.risk_unit_value is not None and trade.net_pnl is not None:
            one_r = Decimal(str(account.risk_unit_value))
            if account.risk_unit_mode == "percent" and account.starting_balance is not None:
                one_r = (Decimal(str(account.starting_balance)) + prior_pnl) * one_r / Decimal("100")
            if one_r > 0:
                realized_r = Decimal(str(trade.net_pnl)) / one_r
        ledger.append(
            TradeRead.model_validate(trade).model_copy(
                update={"cumulative_pnl": running, "realized_r": realized_r},
            )
        )
    return ledger
