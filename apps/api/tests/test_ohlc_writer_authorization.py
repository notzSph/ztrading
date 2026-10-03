from __future__ import annotations

import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.routes_ohlc import router
from app.core.config import settings
from app.deps import get_current_user, get_db
from app.schemas.ohlc import MAX_OHLC_CSV_BYTES


VALID_IMPORT = {
    "symbol": "ES",
    "timeframe": "5m",
    "csv_data": "timestamp,open,high,low,close\n2026-01-01T00:00:00Z,1,2,0,1",
}


class OhlcWriterAuthorizationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_db] = lambda: object()
        cls.app = app
        cls.client = TestClient(app)

    def setUp(self) -> None:
        self.original_writer_ids = settings.ohlc_writer_user_ids
        self.original_writer_emails = settings.ohlc_writer_emails
        settings.ohlc_writer_user_ids = ""
        settings.ohlc_writer_emails = ""
        self.client.cookies.clear()

    def tearDown(self) -> None:
        self.app.dependency_overrides.pop(get_current_user, None)
        settings.ohlc_writer_user_ids = self.original_writer_ids
        settings.ohlc_writer_emails = self.original_writer_emails

    def authenticate(self, *, user_id: int = 7, email: str = "user@example.com", memberships=()) -> None:
        self.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
            id=user_id,
            email=email,
            memberships=memberships,
        )

    def test_unauthenticated_import_and_delete_are_denied(self) -> None:
        with (
            patch("app.api.v1.routes_ohlc.parse_ohlc_from_csv") as parser,
            patch("app.api.v1.routes_ohlc.clear_ohlc_datafeed") as clearer,
        ):
            imported = self.client.post("/ohlc/import-csv", json=VALID_IMPORT)
            deleted = self.client.delete("/ohlc/datafeed")

        self.assertEqual(imported.status_code, 401)
        self.assertEqual(deleted.status_code, 401)
        parser.assert_not_called()
        clearer.assert_not_called()

    def test_ordinary_user_and_organization_admin_are_not_writers(self) -> None:
        for memberships in ((), (SimpleNamespace(is_admin=True),)):
            with self.subTest(memberships=memberships):
                self.authenticate(memberships=memberships)
                imported = self.client.post("/ohlc/import-csv", json=VALID_IMPORT)
                deleted = self.client.delete("/ohlc/datafeed")
                self.assertEqual(imported.status_code, 403)
                self.assertEqual(deleted.status_code, 403)

    def test_allowlisted_writer_can_import_and_delete(self) -> None:
        self.authenticate(user_id=7, email="WRITER@example.com")
        settings.ohlc_writer_user_ids = "7"

        with (
            patch("app.api.v1.routes_ohlc.parse_ohlc_from_csv", return_value=3) as parser,
            patch("app.api.v1.routes_ohlc.clear_ohlc_datafeed", return_value=9) as clearer,
        ):
            imported = self.client.post("/ohlc/import-csv", json=VALID_IMPORT)
            settings.ohlc_writer_user_ids = ""
            settings.ohlc_writer_emails = "writer@example.com"
            deleted = self.client.delete("/ohlc/datafeed")

        self.assertEqual(imported.status_code, 200, imported.text)
        self.assertEqual(imported.json(), {"inserted": 3})
        self.assertEqual(deleted.status_code, 200, deleted.text)
        self.assertEqual(deleted.json(), {"deleted": 9})
        parser.assert_called_once()
        clearer.assert_called_once()

    def test_default_and_malformed_allowlists_fail_closed(self) -> None:
        self.authenticate(user_id=7, email="writer@example.com")
        cases = [
            ("", ""),
            ("7,not-an-id", "writer@example.com"),
            ("7", "not-an-email"),
            ("7,,8", "writer@example.com"),
        ]
        for user_ids, emails in cases:
            with self.subTest(user_ids=user_ids, emails=emails):
                settings.ohlc_writer_user_ids = user_ids
                settings.ohlc_writer_emails = emails
                self.assertEqual(self.client.post("/ohlc/import-csv", json=VALID_IMPORT).status_code, 403)
                self.assertEqual(self.client.delete("/ohlc/datafeed").status_code, 403)

    def test_import_schema_forbids_unknown_fields_and_bounds_values(self) -> None:
        self.authenticate(user_id=7)
        settings.ohlc_writer_user_ids = "7"

        cases = [
            {**VALID_IMPORT, "unexpected": True},
            {**VALID_IMPORT, "symbol": "E S"},
            {**VALID_IMPORT, "symbol": "E" * 65},
            {**VALID_IMPORT, "timeframe": "0m"},
            {**VALID_IMPORT, "timeframe": "5minutes"},
            {**VALID_IMPORT, "csv_data": ""},
            {**VALID_IMPORT, "csv_data": "x" * (MAX_OHLC_CSV_BYTES + 1)},
            {**VALID_IMPORT, "csv_data": "é" * (MAX_OHLC_CSV_BYTES // 2 + 1)},
        ]
        with patch("app.api.v1.routes_ohlc.parse_ohlc_from_csv") as parser:
            for payload in cases:
                with self.subTest(payload_keys=payload.keys()):
                    response = self.client.post("/ohlc/import-csv", json=payload)
                    self.assertEqual(response.status_code, 422, response.text[:500])

        parser.assert_not_called()


if __name__ == "__main__":
    unittest.main()
