import json
import unittest
from datetime import datetime, timezone

from pydantic import ValidationError

from app.schemas.trade import TradeCreate, TradeRead


BASE_TRADE = {
    "id": "trade-1",
    "account": "Demo",
    "ticker": "ES",
    "entry_price": "6901.03",
    "exit_price": "6913.11",
    "type": "Short",
    "quantity": "1",
}


class TradeTimestampSchemaTests(unittest.TestCase):
    def test_trade_input_rejects_timezone_naive_values(self):
        with self.assertRaises(ValidationError):
            TradeCreate.model_validate({
                **BASE_TRADE,
                "entry_time": datetime(2026, 2, 24, 10, 3, 14),
                "exit_time": datetime(2026, 2, 24, 14, 17, 59),
            })

    def test_database_naive_values_serialize_as_explicit_utc(self):
        trade = TradeRead.model_validate({
            **BASE_TRADE,
            "pk": 1,
            "entry_time": datetime(2026, 2, 24, 10, 3, 14),
            "exit_time": datetime(2026, 2, 24, 14, 17, 59),
        })

        payload = json.loads(trade.model_dump_json())
        self.assertEqual(trade.entry_time.tzinfo, timezone.utc)
        self.assertTrue(payload["entry_time"].endswith("Z"))
        self.assertTrue(payload["exit_time"].endswith("Z"))


if __name__ == "__main__":
    unittest.main()
