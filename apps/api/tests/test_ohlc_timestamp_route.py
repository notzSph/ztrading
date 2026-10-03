import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.routes_ohlc import router
from app.deps import get_current_user, get_db


class OhlcTimestampRouteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_db] = lambda: object()
        cls.client = TestClient(app)

    def tearDown(self):
        self.client.app.dependency_overrides.pop(get_current_user, None)

    def test_import_requires_authentication_before_parsing(self):
        with patch("app.api.v1.routes_ohlc.parse_ohlc_from_csv") as parser:
            response = self.client.post(
                "/ohlc/import-csv",
                json={"symbol": "ES", "timeframe": "5m", "csv_data": "invalid"},
            )

        self.assertEqual(response.status_code, 401)
        parser.assert_not_called()

    def test_authenticated_invalid_timestamp_contract_returns_client_error(self):
        self.client.app.dependency_overrides[get_current_user] = lambda: object()
        with patch(
            "app.api.v1.routes_ohlc.parse_ohlc_from_csv",
            side_effect=ValueError("CSV timestamp must include a timezone offset"),
        ):
            response = self.client.post(
                "/ohlc/import-csv",
                json={"symbol": "ES", "timeframe": "5m", "csv_data": "invalid"},
            )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json(),
            {"detail": "CSV timestamp must include a timezone offset"},
        )


if __name__ == "__main__":
    unittest.main()
