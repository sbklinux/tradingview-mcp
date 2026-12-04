import unittest

from notifier import allowed, detect, format_message, fresh_levels


def bar(t, o, h, l, c):
    return {"time": t, "open": o, "high": h, "low": l, "close": c}


def flat_m5(n=40, start=100_000):
    return [bar(start + i * 300, 100, 101, 99, 100) for i in range(n)]


def m15_with(low=95.0, high=105.0):
    """Satu swing low dan satu swing high, selesai jauh sebelum candle M5."""
    bars = [bar(i * 900, 100, 101, 99, 100) for i in range(30)]
    bars[10] = bar(9000, 100, 101, low, 100)
    bars[20] = bar(18000, 100, high, 99, 100)
    return bars


class DetectTest(unittest.TestCase):
    def kinds(self, last, m15=None):
        m5 = flat_m5()
        m5[-1] = bar(m5[-1]["time"], *last)
        return [k for k, _ in detect(m5, m15 or m15_with())]

    def test_quiet_market_gives_nothing(self):
        self.assertEqual(self.kinds((100, 101, 99, 100)), [])

    def test_sweep_and_reclaim(self):
        self.assertIn("BUY", self.kinds((96, 97.5, 94, 97)))

    def test_close_below_level_is_not_buy(self):
        self.assertNotIn("BUY", self.kinds((96, 96.5, 93, 94)))

    def test_rejection_at_resistance(self):
        self.assertIn("SELL", self.kinds((103, 106, 102, 102.5)))

    def test_breakout_candles(self):
        self.assertIn("LONJAKAN NAIK", self.kinds((100, 104.2, 100, 104)))
        self.assertIn("LONJAKAN TURUN", self.kinds((100, 100, 95.5, 95.8)))

    def test_broken_level_is_not_fresh(self):
        m15 = m15_with()
        m15[25] = bar(m15[25]["time"], 100, 101, 90, 100)
        self.assertNotIn(95.0, fresh_levels(m15, "low", 100_000))

    def test_not_enough_data(self):
        self.assertEqual(detect(flat_m5(10), m15_with()), [])


class MessageTest(unittest.TestCase):
    def test_counter_trend_is_marked(self):
        text = format_message("XAUUSD", bar(0, 1, 2, 0, 1), "SELL", "x", "bullish")
        self.assertIn("MELAWAN TREN", text)

    def test_cooldown(self):
        self.assertFalse(allowed({"BUY": 1000}, "BUY", 1000 + 600, 30))
        self.assertTrue(allowed({"BUY": 1000}, "BUY", 1000 + 1800, 30))
        self.assertTrue(allowed({"BUY": 1000}, "SELL", 1000, 30))


if __name__ == "__main__":
    unittest.main()
