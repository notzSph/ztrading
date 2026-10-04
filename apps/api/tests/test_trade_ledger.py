from __future__ import annotations

import json
import unittest
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.v1.routes_performance import _exact_additive_total, _performance_frame
from app.api.v1.routes_trades import list_trades, resolve_trade_review_selection
from app.core.db import Base
from app.libs.helpers.trade_ledger import materialize_trade_ledger
from app.libs.helpers.tradelog import parse_trades_from_csv
from app.libs.performance.returns import get_equity_curve
from app.models.account import Account
from app.models.trade import Trade, TradeType
from app.models.user import User
from app.schemas.trade import TradeReviewSelectionRequest


FIXTURES = Path(__file__).parent / "fixtures"


class TradeLedgerTests(unittest.TestCase):
    def test_exact_net_ledger_is_chronological_deterministic_and_slice_independent(self) -> None:
        fixture = json.loads((FIXTURES / "trade_ledger_semantics.json").read_text())
        trades = []
        for row in fixture["rows"]:
            trades.append(
                Trade(
                    pk=row["pk"],
                    id=row["id"],
                    account=row["account"],
                    stored_market="CME",
                    ticker="MES",
                    entry_time=datetime.fromisoformat(row["entry_time"]),
                    entry_price=Decimal("100"),
                    exit_time=datetime.fromisoformat(row["exit_time"]),
                    exit_price=Decimal("101"),
                    type=TradeType.Long,
                    quantity=Decimal("1"),
                    gross_pnl=Decimal(str(row["gross_pnl"])),
                    fees=Decimal(str(row["fees"])),
                    swap=Decimal(str(row["swap"])),
                    net_pnl=Decimal(str(row["net_pnl"])),
                    cumulative_pnl=Decimal("999999"),
                    setup_tags=[],
                    mistake_tags=[],
                    reviewed=False,
                )
            )

        # A duplicate ORM entity from a join must not be counted twice.
        ledger = materialize_trade_ledger([*trades, trades[0]])
        payload = [trade.model_dump(mode="json") for trade in ledger]
        self.assertEqual([row["id"] for row in payload], fixture["chronological_ids"])
        self.assertEqual([row["cumulative_pnl"] for row in payload], fixture["cumulative_pnl"])
        self.assertEqual(payload[-1]["cumulative_pnl"], "7.005")

        # Filtering and paging happen after the complete authorized ledger has
        # been materialized; neither operation rebases cumulative values.
        filtered = [row for row in payload if row["account"] == "Main"]
        self.assertEqual([row["id"] for row in filtered], fixture["filtered_main_ids"])
        newest_page = list(reversed(filtered))[:2]
        self.assertEqual([row["id"] for row in newest_page], fixture["newest_page_ids"])
        self.assertEqual([row["cumulative_pnl"] for row in newest_page], ["7.005", "7.00"])

    def test_import_deduplicates_before_recomputing_cumulative_net_pnl(self) -> None:
        csv_data = (FIXTURES / "tradovate_import_reconciliation.csv").read_text()
        frame = parse_trades_from_csv(
            csv_data,
            source_timezone="America/New_York",
            std_ticker=True,
        )
        self.assertEqual(frame["id"].tolist(), ["first", "second"])
        self.assertEqual(frame["net_pnl"].tolist(), [9, -6])
        self.assertEqual(frame["cumulative_pnl"].tolist(), [9, 3])

    def test_import_keeps_distinct_equal_time_equal_value_trade_identities(self) -> None:
        csv_data = """orderId,symbol,entryTime,entryPrice,exitTime,exitPrice,type,qty,fees,grossPnl,netPnl
equal-a,MES,2026-01-29 11:32:00,6100,2026-01-29 11:33:00,6101,BUY,1,1,10,9
equal-b,MES,2026-01-29 11:32:00,6100,2026-01-29 11:33:00,6101,BUY,1,1,10,9
"""
        frame = parse_trades_from_csv(
            csv_data,
            source_timezone="America/New_York",
            std_ticker=True,
        )
        self.assertEqual(frame["id"].tolist(), ["equal-a", "equal-b"])
        self.assertEqual(frame["cumulative_pnl"].tolist(), [9, 18])


class TradeLedgerRouteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = create_engine(
            "sqlite+pysqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.Session = sessionmaker(bind=cls.engine, expire_on_commit=False)
        Base.metadata.create_all(cls.engine)

    @classmethod
    def tearDownClass(cls) -> None:
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()

    def setUp(self) -> None:
        with self.Session() as db:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            owner = User(username="ledger-owner", email="ledger-owner@example.com", hashed_password="unused")
            outsider = User(username="ledger-outsider", email="ledger-outsider@example.com", hashed_password="unused")
            db.add_all([owner, outsider])
            db.flush()
            owner_account = Account(name="Owner", owner_user_id=owner.id)
            outsider_account = Account(name="Outsider", owner_user_id=outsider.id)
            db.add_all([owner_account, outsider_account])
            db.flush()

            def trade(*, external_id: str, account: Account, owner_user: User, entry_hour: int, net: str, fees: str) -> Trade:
                return Trade(
                    id=external_id,
                    user_id=owner_user.id,
                    operator_user_id=owner_user.id,
                    account=account.name,
                    account_id=account.id,
                    stored_market="CME",
                    ticker="MES",
                    entry_time=datetime(2026, 1, 2, entry_hour, tzinfo=timezone.utc),
                    entry_price=Decimal("100"),
                    exit_time=datetime(2026, 1, 2, 12, tzinfo=timezone.utc),
                    exit_price=Decimal("101"),
                    type=TradeType.Long,
                    quantity=Decimal("1"),
                    gross_pnl=Decimal(net) + Decimal(fees),
                    fees=Decimal(fees),
                    swap=Decimal("0"),
                    net_pnl=Decimal(net),
                    cumulative_pnl=Decimal("999999"),
                    setup_tags=[],
                    mistake_tags=[],
                    reviewed=False,
                )

            # Equal exit times and equal P&L remain separate legitimate records.
            first = trade(external_id="same-a", account=owner_account, owner_user=owner, entry_hour=9, net="8.250", fees="1.750")
            second = trade(external_id="same-b", account=owner_account, owner_user=owner, entry_hour=9, net="8.250", fees="1.750")
            latest = trade(external_id="latest", account=owner_account, owner_user=owner, entry_hour=10, net="-2.005", fees="0.005")
            foreign = trade(external_id="foreign", account=outsider_account, owner_user=outsider, entry_hour=8, net="1000", fees="0")
            db.add_all([first, second, latest, foreign])
            db.commit()
            self.owner_id = owner.id
            self.owner_trade_ids = [first.pk, second.pk, latest.pk]

    def test_routes_scope_sort_filter_and_preserve_full_ledger_values(self) -> None:
        with self.Session() as db:
            owner = db.get(User, self.owner_id)
            owner.active_scope = "personal"
            listed = list_trades(db=db, current_user=owner)
            self.assertEqual([row.pk for row in listed], self.owner_trade_ids)
            self.assertEqual([row.id for row in listed], ["same-a", "same-b", "latest"])
            self.assertEqual(
                [row.cumulative_pnl for row in listed],
                [Decimal("8.250000"), Decimal("16.500000"), Decimal("14.495000")],
            )
            self.assertEqual(
                [row.model_dump(mode="json")["cumulative_pnl"] for row in listed],
                ["8.250000", "16.500000", "14.495000"],
            )

            request = TradeReviewSelectionRequest(
                members=[
                    {"pk": listed[2].pk, "account_id": listed[2].account_id, "trade_id": listed[2].id},
                    {"pk": listed[0].pk, "account_id": listed[0].account_id, "trade_id": listed[0].id},
                    # Correct PK with a stale external ID must not resolve.
                    {"pk": listed[1].pk, "account_id": listed[1].account_id, "trade_id": "stale"},
                ]
            )
            selected = resolve_trade_review_selection(request, db=db, current_user=owner)
            self.assertEqual([row.id for row in selected], ["latest", "same-a"])
            self.assertEqual(
                [row.cumulative_pnl for row in selected],
                [Decimal("14.495000"), Decimal("8.250000")],
            )

    def test_performance_aggregate_matches_ledger_without_fee_double_counting(self) -> None:
        with self.Session() as db:
            trades = db.query(Trade).filter(Trade.user_id == self.owner_id).all()
            frame = _performance_frame(trades)
            self.assertEqual(frame["trade_id"].tolist(), ["same-a", "same-b", "latest"])
            self.assertEqual(_exact_additive_total(frame, "Net PnL"), Decimal("14.495000"))
            self.assertEqual(_exact_additive_total(frame, "Fees"), Decimal("3.505000"))
            self.assertEqual(
                _exact_additive_total(frame, "Gross PnL") - _exact_additive_total(frame, "Fees"),
                _exact_additive_total(frame, "Net PnL"),
            )
            curve = get_equity_curve(frame)
            self.assertEqual([point["value"] for point in curve], [8.25, 16.5, 14.495])
            self.assertEqual(len(curve), 3, "equal-time legitimate trades must not collapse")


if __name__ == "__main__":
    unittest.main()
