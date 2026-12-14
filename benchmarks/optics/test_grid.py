"""Independent controls for the optical grid (no native binary required)."""
import unittest

import numpy as np

from benchmarks.optics.run import (
    C, PADDING, Ramp, boundaries, headroom, peak_pair, recover, summarize
)


class GridTests(unittest.TestCase):
    def test_stationary_limit_and_both_sides(self):
        ramp = Ramp()
        nominal = ramp.rate_hz/2-2*ramp.slope*30/C
        # Evaluating instantaneous optical frequencies near 193 THz loses
        # about 0.03 Hz per double-precision value before subtraction.
        self.assertAlmostEqual(headroom(ramp, 30, 0), nominal, delta=.1)
        trials = list(boundaries())
        self.assertEqual(len(trials), 36)
        for point in trials:
            decoded = point["fraction"] < 1
            self.assertEqual(point["status"] == "decoded", decoded)
            self.assertEqual(point["margin_hz"] > 0, decoded)
            self.assertEqual(point["dr_m"] is not None, decoded)
            self.assertEqual(point["dv_mps"] is not None, decoded)

    def test_count_rejected_without_zero_filling(self):
        ramp = Ramp(bandwidth_hz=4e9, rate_hz=125e6)
        good = recover(ramp, 30, -15)
        bad = recover(ramp, 120, 15)
        self.assertEqual(good["status"], "decoded")
        self.assertEqual(bad["status"], "out_of_band")
        from benchmarks.optics.run import SNR_DB
        rows = [dict(snr_db=db, **x) for db in SNR_DB for x in [good, bad]]
        for row in summarize(rows):
            self.assertEqual(row["attempted"], 2)
            self.assertEqual(row["out_of_band"], 1)
            self.assertEqual(row["decoded"], 1)
            self.assertEqual(row["range_rmse_m"], abs(good["dr_m"]))

    def test_separation_power_and_valley(self):
        spectrum = np.zeros(64)
        spectrum[[16, 24]] = 1.
        truth = np.array([16, 24])/PADDING
        self.assertTrue(peak_pair(spectrum, truth))
        self.assertFalse(peak_pair(spectrum, truth + 1))
        spectrum[17:24] = .6  # only a 2.22 dB valley
        self.assertFalse(peak_pair(spectrum, truth))
        spectrum[17:24] = 0.
        spectrum[24] = .2  # 7 dB imbalance
        self.assertFalse(peak_pair(spectrum, truth))
        spectrum[24] = 0.
        self.assertFalse(peak_pair(spectrum, truth))


if __name__ == "__main__":
    unittest.main()
