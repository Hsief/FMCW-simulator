"""Signed IF, time-dependent delay, digitisation and native input checks."""
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np

if __package__:
    from .chirps import C, Ramp, decode, experiment, sample, synthesize
else:
    from chirps import C, Ramp, decode, experiment, sample, synthesize


class ChirpTests(unittest.TestCase):
    def test_fixed_delay_signed_peaks(self):
        ramp = Ramp()
        self.assertEqual(ramp.samples, 11250)
        for r, v in ((25., 0.), (23., -1.3), (3., -7.7), (3., 7.7), (250., 12.)):
            with self.subTest(r=r, v=v):
                iq = synthesize(ramp,r,v,migration=False)
                distance, speed, up, down = decode(ramp,iq)
                np.testing.assert_allclose([up,down], 2*v/ramp.wavelength_m +
                                           np.array([1,-1])*2*r*ramp.slope/C, rtol=0,atol=5)
                self.assertAlmostEqual(distance,r,delta=2e-5)
                self.assertAlmostEqual(speed,v,delta=4e-6)
                if r == 3:
                    self.assertGreater(up*down,0)

    def test_direct_phase_difference(self):
        # Evaluate the two original optical fields independently at paired times.
        ramp = Ramp(wavelength_m=1310e-9, bandwidth_hz=1e9, ramp_s=20e-6, rate_hz=100e6)
        r, v = 12., 7.2
        iq = synthesize(ramp,r,v)
        for i, s in enumerate([1,-1]):
            x = np.array([2e-6,5e-6,11e-6,19e-6])
            t = x+i*ramp.ramp_s
            # Solve for reflection time, then propagate back to the transmitter.
            reflection = (C*t-r)/(C+v)
            tx = 2*reflection-t
            def field(t0):
                local = t0-i*ramp.ramp_s
                cycles = C*t0/ramp.wavelength_m + .5*s*ramp.slope*(local**2-ramp.ramp_s*local)
                return np.exp(2j*np.pi*cycles)
            expected = field(t)*np.conj(field(tx))
            indices = np.rint(x*ramp.rate_hz).astype(int)-200
            selected = iq[i,indices]
            # Remove a common phase, unknown to the receiver. Direct evaluation
            # in optical cycles loses precision when compared to baseband.
            np.testing.assert_allclose(selected/selected[0], expected/expected[0],
                                       rtol=0,atol=6e-5)
        d,v_hat,*_ = decode(ramp,iq)
        self.assertAlmostEqual(d,r,delta=.001)
        self.assertAlmostEqual(v_hat,v,delta=.0002)

    def test_fft_wrap_and_dc(self):
        ramp = Ramp()
        for peaks in ((0,-300), (11,0), (1800,-1799), (22499,-22499)):
            x = np.arange(ramp.samples)
            iq = np.exp(2j*np.pi*np.outer(peaks,x)/(4*ramp.samples))
            decoded = decode(ramp,iq)
            np.testing.assert_allclose(decoded[2:],np.array(peaks)*ramp.rate_hz/(4*ramp.samples),
                                       rtol=0, atol=1e-6)

    def test_alias_turnaround_and_invalid_inputs(self):
        for r,v in ((10.,100.), (20.,-100.), (0.,0.), (1.,np.nan)):
            with self.assertRaises(ValueError):
                synthesize(Ramp(),r,v)
        with self.assertRaisesRegex(ValueError,"different ramp"):
            synthesize(Ramp(blank=.001),10.,0.)
        # A receding reflector can reach Nyquist late in the ramp.
        ramp = Ramp()
        v = 60.
        r = (ramp.rate_hz/2-2*v/ramp.wavelength_m)*C/(2*ramp.slope)-.001
        synthesize(ramp,r,v,migration=False)
        with self.assertRaisesRegex(ValueError,"undersampled"):
            synthesize(ramp,r,v)
        for bad in (dict(blank=1.), dict(rate_hz=np.inf), dict(rate_hz=250000001.),
                    dict(wavelength_m=-1.), dict(ramp_s=1e-9)):
            with self.assertRaises(ValueError):
                Ramp(**bad)
        for data in (np.zeros((2,ramp.samples),complex), np.ones((2,ramp.samples)),
                     np.ones((1,2),complex)):
            with self.assertRaises(ValueError):
                decode(ramp,data)

    def test_noise_and_seed(self):
        ramp = Ramp()
        def noisy():
            return synthesize(ramp,12.,-3.,snr_db=-10,rng=np.random.default_rng(35))
        iq = noisy()
        np.testing.assert_array_equal(iq,noisy())
        power = np.mean(np.abs(iq-synthesize(ramp,12.,-3.))**2)
        self.assertAlmostEqual(power,10.,delta=.25)
        with self.assertRaises(ValueError):
            synthesize(ramp,12.,-3.,snr_db=-10)

    def test_native_sign_and_aggregate(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            cfg = dict(schema="fmcwsim-native-v1",level=0,sign=-1,scene="street",
                       frames=1,rays_per_frame=1,rate=10,trajectory="straight")
            (folder/"config.json").write_text(json.dumps(cfg))
            (folder/"truth.csv").write_text("range,doppler,is_dynamic\n12.3,-6.54,1\n")
            self.assertEqual(sample(folder,1,42)[1], [(0,12.3,6.54,1)])
            result = experiment(folder, Ramp(), count=1)
            self.assertEqual(result["moving_object_hits"],1)
            self.assertLess(result["results"]["fixed_delay"]["speed_mps"]["rmse"],4e-6)
            with self.assertRaises(ValueError):
                experiment(folder,Ramp(),count=2)
            cfg["level"] = 1
            (folder/"config.json").write_text(json.dumps(cfg))
            with self.assertRaises(ValueError):
                experiment(folder,Ramp(),count=1)


if __name__ == "__main__":
    unittest.main()
