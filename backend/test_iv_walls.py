import unittest
from datetime import datetime, time
from zoneinfo import ZoneInfo

import pandas as pd

from iv_walls import completed_rows, get_iv_snapshot

ET = ZoneInfo("America/New_York")


class FakeTicker:
    def __init__(self, ticker):
        self.ticker = ticker

    def history(self, **kwargs):
        if kwargs["interval"] == "1m":
            return pd.DataFrame({"Close": [101]}, index=pd.DatetimeIndex(["2026-12-18 15:59:00"], tz=ET))
        index = pd.bdate_range(end="2026-12-18", periods=40, tz=ET)
        value = 20 if self.ticker == "^VIX" else 100
        frame = pd.DataFrame({"Close": value, "High": value + 2, "Low": value - 2}, index=index)
        if self.ticker == "^VIX":
            frame = frame.drop(index[-2])
        return frame


class SnapshotTest(unittest.TestCase):
    def test_excludes_partial_today(self):
        frame = FakeTicker("SPY").history(interval="1d")
        rows = completed_rows(frame, datetime(2026, 12, 18, 15, 59, tzinfo=ET), time(16))
        self.assertNotIn("2026-12-18", rows)
        rows = completed_rows(frame, datetime(2026, 12, 18, 16, 1, tzinfo=ET), time(16))
        self.assertIn("2026-12-18", rows)

    def test_aligned_missing_proxy_not_backfilled(self):
        snap = get_iv_snapshot("SPY", datetime(2026, 12, 20, 12, tzinfo=ET), FakeTicker)
        self.assertEqual(snap["bars"][-1]["iv"], 20)
        self.assertIsNone(snap["bars"][-2]["iv"])
        self.assertEqual(snap["bars"][-1]["date"], "2026-12-18")
        self.assertEqual(snap["spot"], 101)

    def test_volatility_close_cutoff(self):
        snap = get_iv_snapshot("SPY", datetime(2026, 12, 18, 16, 1, tzinfo=ET), FakeTicker)
        self.assertIsNone(snap["bars"][-1]["iv"])

    def test_unsupported_symbol(self):
        with self.assertRaises(ValueError):
            get_iv_snapshot("INVALID", ticker_factory=FakeTicker)


if __name__ == "__main__":
    unittest.main()
