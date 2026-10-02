import unittest

from app.libs.helpers.instruments import normalize_trade_ticker, resolve_instrument
from app.libs.ticker_logo import _resolve_normalized_ticker_logo


class MicroFuturesSymbolTests(unittest.TestCase):
    def test_m2k_contracts_join_the_supported_instrument_universe(self):
        for raw, normalized in {
            "M2KH2026": "M2KH2026",
            "m2kz26": "M2KZ2026",
            "/M2KM6": "M2KM2026",
        }.items():
            with self.subTest(raw=raw):
                self.assertEqual(normalize_trade_ticker(raw), normalized)
                resolution = resolve_instrument(raw)
                self.assertIsNotNone(resolution)
                self.assertEqual(resolution.trade_ticker, normalized)
                self.assertEqual(resolution.symbol, "M2K")
                self.assertEqual(resolution.market, "Indices")

    def test_m2k_reuses_the_price_compatible_rty_logo(self):
        self.assertEqual(
            _resolve_normalized_ticker_logo("M2K", {"RTY": "/tickers/rty.svg"}),
            "/tickers/rty.svg",
        )


if __name__ == "__main__":
    unittest.main()
