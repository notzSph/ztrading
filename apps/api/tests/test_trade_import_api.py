from __future__ import annotations

import unittest
from decimal import Decimal
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.db import Base
from app.core.security import hash_password
from app.deps import get_db
from app.main import app
from app.models.trade import Trade
from app.models.trade_import import TradeImportBatch, TradeImportItem
from app.models.user import User
from app.schemas.trade import TradeImportTotals


ORIGIN = {"Origin": "http://localhost:3000"}
FIXTURES = Path(__file__).parent / "fixtures"


def fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


class TradeImportApiTests(unittest.TestCase):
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
        cls.client = TestClient(app)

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
            db.add(
                User(
                    username="importer",
                    email="importer@example.com",
                    hashed_password=hash_password("password-123"),
                )
            )
            db.commit()
        self.client.cookies.clear()
        response = self.client.post(
            "/api/v1/auth/login",
            headers=ORIGIN,
            json={"email": "importer@example.com", "password": "password-123"},
        )
        self.assertEqual(response.status_code, 200, response.text)

    def preview(self, filename: str = "tradovate_import_reconciliation.csv"):
        return self.client.post(
            "/api/v1/trades/import/preview",
            headers=ORIGIN,
            json={
                "csv_data": fixture(filename),
                "source_timezone": "America/New_York",
                "source_filename": filename,
                "std_ticker": True,
            },
        )

    def test_reconciliation_totals_serialize_as_exact_decimal_strings(self) -> None:
        totals = TradeImportTotals(
            quantity=Decimal("3"),
            gross_pnl=Decimal("1.25"),
            fees=Decimal("0"),
            swap=Decimal("-2"),
            net_pnl=Decimal("1234567890.12345678901234567890"),
        )

        self.assertEqual(
            totals.model_dump(mode="json"),
            {
                "quantity": "3.0",
                "gross_pnl": "1.25",
                "fees": "0.0",
                "swap": "-2.0",
                "net_pnl": "1234567890.12345678901234567890",
            },
        )

    def test_preview_and_confirm_use_one_immutable_snapshot_with_provenance(self) -> None:
        preview = self.preview()
        self.assertEqual(preview.status_code, 200, preview.text)
        body = preview.json()
        self.assertEqual(
            body["reconciliation"],
            {
                "parsed": 2,
                "eligible": 2,
                "duplicates_existing": 0,
                "duplicates_in_file": 1,
                "invalid": 0,
                "totals": {
                    "quantity": "3.0",
                    "gross_pnl": "6.0",
                    "fees": "3.0",
                    "swap": "0.0",
                    "net_pnl": "3.0",
                },
            },
        )
        self.assertEqual(body["sample"][0]["entry_time"], "2026-01-29T16:32:00Z")
        self.assertEqual(len(body["provenance"]["source_sha256"]), 64)

        # Confirm contains no CSV or timezone: the server consumes exactly the
        # normalized, immutable preview snapshot instead of reparsing client input.
        confirmed = self.client.post(
            "/api/v1/trades/import/confirm",
            headers=ORIGIN,
            json={
                "preview_id": body["preview_id"],
                "confirmation_token": body["confirmation_token"],
            },
        )
        self.assertEqual(confirmed.status_code, 200, confirmed.text)
        result = confirmed.json()
        self.assertEqual(result["reconciliation"]["totals"], body["reconciliation"]["totals"])
        self.assertEqual([trade["id"] for trade in result["trades"]], ["first", "second"])
        self.assertIsNotNone(result["provenance"]["confirmed_at"])

        with self.Session() as db:
            self.assertEqual(db.query(Trade).count(), 2)
            self.assertEqual(db.query(TradeImportBatch).one().status, "confirmed")
            self.assertEqual(db.query(TradeImportItem).count(), 2)

        replay = self.client.post(
            "/api/v1/trades/import/confirm",
            headers=ORIGIN,
            json={
                "preview_id": body["preview_id"],
                "confirmation_token": body["confirmation_token"],
            },
        )
        self.assertEqual(replay.status_code, 409)

    def test_confirmation_token_is_required_and_bound_to_preview(self) -> None:
        body = self.preview().json()
        denied = self.client.post(
            "/api/v1/trades/import/confirm",
            headers=ORIGIN,
            json={
                "preview_id": body["preview_id"],
                "confirmation_token": "x" * 43,
            },
        )
        self.assertEqual(denied.status_code, 404)
        with self.Session() as db:
            self.assertEqual(db.query(Trade).count(), 0)
            self.assertEqual(db.query(TradeImportBatch).one().status, "pending")

    def test_other_user_cannot_confirm_an_import_preview(self) -> None:
        body = self.preview().json()
        with self.Session() as db:
            db.add(
                User(
                    username="outsider",
                    email="outsider@example.com",
                    hashed_password=hash_password("outsider-password-123"),
                )
            )
            db.commit()

        with TestClient(app) as outsider:
            login = outsider.post(
                "/api/v1/auth/login",
                headers=ORIGIN,
                json={
                    "email": "outsider@example.com",
                    "password": "outsider-password-123",
                },
            )
            self.assertEqual(login.status_code, 200, login.text)
            denied = outsider.post(
                "/api/v1/trades/import/confirm",
                headers=ORIGIN,
                json={
                    "preview_id": body["preview_id"],
                    "confirmation_token": body["confirmation_token"],
                },
            )

        self.assertEqual(denied.status_code, 404)
        with self.Session() as db:
            self.assertEqual(db.query(Trade).count(), 0)
            self.assertEqual(db.query(TradeImportBatch).one().status, "pending")

    def test_preview_reports_existing_duplicates_and_confirm_skips_them(self) -> None:
        first_preview = self.preview().json()
        first_confirm = self.client.post(
            "/api/v1/trades/import/confirm",
            headers=ORIGIN,
            json={
                "preview_id": first_preview["preview_id"],
                "confirmation_token": first_preview["confirmation_token"],
            },
        )
        self.assertEqual(first_confirm.status_code, 200, first_confirm.text)

        second = self.preview()
        self.assertEqual(second.status_code, 200, second.text)
        reconciliation = second.json()["reconciliation"]
        self.assertEqual(reconciliation["duplicates_existing"], 2)
        self.assertEqual(reconciliation["eligible"], 0)

    def test_invalid_nonexistent_and_ambiguous_times_are_explicit_errors(self) -> None:
        invalid_csv = fixture("tradovate_naive_times.csv").replace(
            "2026-01-29 11:32:00", "not-a-time", 1
        )
        cases = [
            (invalid_csv, "invalid trade timestamp"),
            (fixture("tradovate_dst_nonexistent.csv"), "does not exist"),
            (fixture("tradovate_dst_ambiguous.csv"), "is ambiguous"),
        ]
        for csv_data, expected in cases:
            with self.subTest(expected=expected):
                response = self.client.post(
                    "/api/v1/trades/import/preview",
                    headers=ORIGIN,
                    json={
                        "csv_data": csv_data,
                        "source_timezone": "America/New_York",
                    },
                )
                self.assertEqual(response.status_code, 400, response.text)
                self.assertEqual(response.json()["detail"]["code"], "invalid_csv")
                self.assertIn(expected, response.json()["detail"]["message"])

    def test_preview_preserves_personal_scope_authorization(self) -> None:
        response = self.client.post(
            "/api/v1/trades/import/preview",
            headers=ORIGIN,
            json={
                "csv_data": fixture("tradovate_naive_times.csv"),
                "source_timezone": "UTC",
                "target_account_id": 999,
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()["detail"]["code"],
            "target_account_not_supported",
        )


if __name__ == "__main__":
    unittest.main()
