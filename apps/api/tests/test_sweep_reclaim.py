from __future__ import annotations

import unittest

import pandas as pd

from app.libs.ta.sweep_reclaim import build_sweep_reclaim_analysis


class SweepReclaimAnalysisTests(unittest.TestCase):
    def test_measures_reclaim_outcomes_in_setup_direction(self) -> None:
        index = pd.to_datetime(
            ["2026-01-01 14:30", "2026-01-02 14:30", "2026-01-03 14:30", "2026-01-04 14:30"],
            utc=True,
        )
        frame = pd.DataFrame(
            {
                "High": [100.0, 102.0, 100.0, 98.0],
                "Low": [90.0, 98.0, 96.0, 94.0],
                "Close": [95.0, 99.0, 97.0, 95.0],
            },
            index=index,
        )

        analysis = build_sweep_reclaim_analysis(
            frame,
            start_date=pd.Timestamp("2026-01-02").date(),
            end_date=pd.Timestamp("2026-01-03").date(),
            forward_bars=1,
        )

        rows = {(row["side"], row["setup"]): row for row in analysis["rows"]}
        self.assertEqual(analysis["events"], 2)
        self.assertEqual(rows[("high", "reclaim")]["direction"], "short")
        self.assertEqual(rows[("low", "continuation")]["direction"], "short")
        self.assertGreater(rows[("high", "reclaim")]["avg_directional_forward_return_percent"], 0)
        self.assertGreater(rows[("low", "continuation")]["avg_directional_forward_return_percent"], 0)


if __name__ == "__main__":
    unittest.main()
