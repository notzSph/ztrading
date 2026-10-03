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
from app.models.organization import Organization
from app.models.organization_membership import OrganizationMembership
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

    def test_reviewed_status_records_and_clears_actor_metadata(self) -> None:
        with self.client_for("owner@example.com", "owner-password-123") as client:
            reviewed = client.patch(
                f"/api/v1/trades/{self.trade_pk}/review",
                headers=ORIGIN,
                json={"reviewed": True},
            )
            self.assertEqual(reviewed.status_code, 200, reviewed.text)
            body = reviewed.json()
            self.assertTrue(body["reviewed"])
            self.assertIsNotNone(body["reviewed_at"])
            self.assertEqual(body["reviewed_by_user_id"], 1)

            cleared = client.patch(
                f"/api/v1/trades/{self.trade_pk}/review",
                headers=ORIGIN,
                json={"reviewed": False},
            )
            self.assertEqual(cleared.status_code, 200, cleared.text)
            self.assertFalse(cleared.json()["reviewed"])
            self.assertIsNone(cleared.json()["reviewed_at"])
            self.assertIsNone(cleared.json()["reviewed_by_user_id"])

        with self.client_for("outsider@example.com", "outsider-password-123") as client:
            denied = client.patch(
                f"/api/v1/trades/{self.trade_pk}/review",
                headers=ORIGIN,
                json={"reviewed": True},
            )
            self.assertEqual(denied.status_code, 404)

    def test_filter_preset_lifecycle_validation_and_scope_isolation(self) -> None:
        config = {
            "search": "  MES  ",
            "setup_tags": ["Breakout", "breakout"],
            "mistake_tags": ["Late entry"],
            "reviewed": False,
            "ordering": "net_pnl_desc",
        }
        with self.client_for("owner@example.com", "owner-password-123") as owner:
            created = owner.post(
                "/api/v1/trades/filter-presets", headers=ORIGIN,
                json={"name": "  Morning review  ", "config": config},
            )
            self.assertEqual(created.status_code, 201, created.text)
            body = created.json()
            preset_id = body["id"]
            self.assertEqual(body["name"], "Morning review")
            self.assertEqual(body["config"]["search"], "MES")
            self.assertEqual(body["config"]["setup_tags"], ["Breakout"])
            self.assertEqual(body["config"]["ordering"], "net_pnl_desc")

            renamed = owner.patch(
                f"/api/v1/trades/filter-presets/{preset_id}", headers=ORIGIN,
                json={"name": "Close review", "config": {"reviewed": True}},
            )
            self.assertEqual(renamed.status_code, 200, renamed.text)
            self.assertEqual(renamed.json()["config"]["ordering"], "entry_time_desc")
            self.assertTrue(renamed.json()["config"]["reviewed"])

            invalid = owner.post(
                "/api/v1/trades/filter-presets", headers=ORIGIN,
                json={"name": "bad", "config": {"journal_note": "sensitive"}},
            )
            self.assertEqual(invalid.status_code, 422)
            invalid_order = owner.post(
                "/api/v1/trades/filter-presets", headers=ORIGIN,
                json={"name": "bad order", "config": {"ordering": "random"}},
            )
            self.assertEqual(invalid_order.status_code, 422)
            null_update = owner.patch(
                f"/api/v1/trades/filter-presets/{preset_id}", headers=ORIGIN,
                json={"name": None},
            )
            self.assertEqual(null_update.status_code, 422)
            duplicate = owner.post(
                "/api/v1/trades/filter-presets", headers=ORIGIN,
                json={"name": "close REVIEW", "config": {}},
            )
            self.assertEqual(duplicate.status_code, 409)

            with self.client_for("outsider@example.com", "outsider-password-123") as outsider:
                self.assertEqual(outsider.get("/api/v1/trades/filter-presets").json(), [])
                self.assertEqual(
                    outsider.patch(
                        f"/api/v1/trades/filter-presets/{preset_id}", headers=ORIGIN,
                        json={"name": "stolen"},
                    ).status_code,
                    404,
                )

            with self.Session() as db:
                owner_user = db.query(User).filter(User.email == "owner@example.com").one()
                organization = Organization(name="Owner business")
                db.add(organization)
                db.flush()
                db.add(OrganizationMembership(user_id=owner_user.id, organization_id=organization.id, is_admin=True))
                db.commit()
                organization_id = organization.id

            changed_context = owner.put(
                "/api/v1/auth/active-organization", headers=ORIGIN,
                json={"organization_id": organization_id, "scope": "organization"},
            )
            self.assertEqual(changed_context.status_code, 200, changed_context.text)
            self.assertEqual(owner.get("/api/v1/trades/filter-presets").json(), [])
            org_preset = owner.post(
                "/api/v1/trades/filter-presets", headers=ORIGIN,
                json={"name": "Close review", "config": {}},
            )
            self.assertEqual(org_preset.status_code, 201, org_preset.text)
            self.assertNotEqual(org_preset.json()["id"], preset_id)

            personal = owner.put(
                "/api/v1/auth/active-organization", headers=ORIGIN,
                json={"scope": "personal"},
            )
            self.assertEqual(personal.status_code, 200, personal.text)
            self.assertEqual([item["id"] for item in owner.get("/api/v1/trades/filter-presets").json()], [preset_id])
            deleted = owner.delete(f"/api/v1/trades/filter-presets/{preset_id}", headers=ORIGIN)
            self.assertEqual(deleted.status_code, 204)
            self.assertEqual(owner.get("/api/v1/trades/filter-presets").json(), [])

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
