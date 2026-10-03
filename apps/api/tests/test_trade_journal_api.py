from __future__ import annotations

import unittest
from datetime import datetime, timezone
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.db import Base
from app.core.security import hash_password
from app.deps import get_db
from app.main import app
from app.models.account import Account
from app.models.trade import Trade, TradeType
from app.models.user import User


ORIGIN = {"Origin": "http://localhost:3000"}


class TradeJournalApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = create_engine(
            "sqlite+pysqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.Session = sessionmaker(bind=cls.engine, expire_on_commit=False)
        Base.metadata.create_all(cls.engine)
        cls.previous_db_override = app.dependency_overrides.get(get_db)

        def isolated_db():
            db = cls.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = isolated_db

    @classmethod
    def tearDownClass(cls) -> None:
        if cls.previous_db_override is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = cls.previous_db_override
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()

    def setUp(self) -> None:
        # Keep sensitive-auth rate-limit state isolated between API tests.
        app.middleware_stack = None
        with self.Session() as db:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            owner = User(
                username="owner",
                email="owner@example.com",
                hashed_password=hash_password("owner-password-123"),
            )
            outsider = User(
                username="outsider",
                email="outsider@example.com",
                hashed_password=hash_password("outsider-password-123"),
            )
            db.add_all([owner, outsider])
            db.flush()
            owner_account = Account(name="Owner account", owner_user_id=owner.id)
            outsider_account = Account(name="Outsider account", owner_user_id=outsider.id)
            db.add_all([owner_account, outsider_account])
            db.flush()
            now = datetime(2026, 10, 3, 12, 0, tzinfo=timezone.utc)
            trade = Trade(
                id="owner-trade",
                user_id=owner.id,
                operator_user_id=owner.id,
                account="Owner account",
                account_id=owner_account.id,
                stored_market="Futures",
                ticker="MES",
                entry_time=now,
                entry_price=Decimal("6100"),
                exit_time=now,
                exit_price=Decimal("6101"),
                type=TradeType.Long,
                quantity=Decimal("1"),
                fees=Decimal("1"),
                net_pnl=Decimal("4"),
            )
            db.add(trade)
            db.commit()
            self.trade_pk = trade.pk

    def client_for(self, email: str, password: str) -> TestClient:
        client = TestClient(app)
        response = client.post(
            "/api/v1/auth/login",
            headers=ORIGIN,
            json={"email": email, "password": password},
        )
        self.assertEqual(response.status_code, 200, response.text)
        return client

    def test_owner_updates_typed_journal_fields_and_reads_them_back(self) -> None:
        with self.client_for("owner@example.com", "owner-password-123") as client:
            response = client.patch(
                f"/api/v1/trades/{self.trade_pk}/journal",
                headers=ORIGIN,
                json={
                    "journal_note": "  Waited for confirmation.  ",
                    "setup_tags": ["Breakout", " breakout ", "Opening range"],
                    "mistake_tags": ["Late entry"],
                    "plan_adherence": "followed",
                },
            )
            self.assertEqual(response.status_code, 200, response.text)
            body = response.json()
            self.assertEqual(body["journal_note"], "Waited for confirmation.")
            self.assertEqual(body["setup_tags"], ["Breakout", "Opening range"])
            self.assertEqual(body["mistake_tags"], ["Late entry"])
            self.assertEqual(body["plan_adherence"], "followed")

            listed = client.get("/api/v1/trades")
            self.assertEqual(listed.status_code, 200, listed.text)
            self.assertEqual(listed.json()[0]["journal_note"], "Waited for confirmation.")

    def test_other_user_cannot_read_or_update_the_trade_journal(self) -> None:
        with self.client_for("outsider@example.com", "outsider-password-123") as client:
            denied = client.patch(
                f"/api/v1/trades/{self.trade_pk}/journal",
                headers=ORIGIN,
                json={"journal_note": "cross-tenant write"},
            )
            self.assertEqual(denied.status_code, 404)
            self.assertEqual(client.get("/api/v1/trades").json(), [])

        with self.Session() as db:
            self.assertIsNone(db.get(Trade, self.trade_pk).journal_note)

    def test_journal_contract_rejects_empty_or_unapproved_fields(self) -> None:
        with self.client_for("owner@example.com", "owner-password-123") as client:
            empty = client.patch(
                f"/api/v1/trades/{self.trade_pk}/journal",
                headers=ORIGIN,
                json={},
            )
            self.assertEqual(empty.status_code, 400)

            extra = client.patch(
                f"/api/v1/trades/{self.trade_pk}/journal",
                headers=ORIGIN,
                json={"is_admin": True},
            )
            self.assertEqual(extra.status_code, 422)

            too_many = client.patch(
                f"/api/v1/trades/{self.trade_pk}/journal",
                headers=ORIGIN,
                json={"setup_tags": [f"tag-{index}" for index in range(13)]},
            )
            self.assertEqual(too_many.status_code, 422)


if __name__ == "__main__":
    unittest.main()
