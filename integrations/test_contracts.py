"""Small schema/convention checks; actual estimators are exercised by smoke.py."""

import csv
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
from scipy.spatial.transform import Rotation

from integrations.fmcw_adapter import IntegrationSession
from integrations.map_io import EstimatedMap
from integrations.run_fmcw_lio import Observations, postprocess, scan_end
from integrations.smoke import fixture
from bridge.protocol import clean_frame


class ContractTests(unittest.TestCase):
    def test_signed_observations_and_tof_rejection(self):
        # Exercise the exact bridge schema without loading an estimator.
        archive, _ = fixture()
        raw = archive["frames"][0]
        calibration = archive["metadata"]["calibration"]
        frame = clean_frame({**raw, "dt": 0}, calibration)
        session = object.__new__(IntegrationSession)
        session.previous = None
        session.calibration = frame["calibration"]
        session.sensor_id = "fmcw_main"
        session.sign = 1
        positive_away = session.observation(frame)["doppler"]
        session.sign = -1
        inverted = session.observation(frame)["doppler"]
        np.testing.assert_array_equal(inverted, -positive_away)
        for point in frame["points"]:
            point[12] = "tof_aux"
        with self.assertRaisesRegex(ValueError, "actual FMCW"):
            session.observation(frame)

    def test_native_estimated_body_to_optical_mapping_needs_no_truth_files(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "native"
            source.mkdir()
            rotation_bl = Rotation.from_euler("z", 0.3).as_matrix()
            config = {"schema": "fmcwsim-native-v1", "world": "ENU", "body": "FLU", "sensor": "FLU",
                      "sign": -1, "R_BL": rotation_bl.tolist(), "p_BL": [0.4, 0.2, 0.7],
                      "dt_sync": 0.003, "frames": 2, "rate": 10, "frame_period": 0.1}
            (source / "config.json").write_text(json.dumps(config))
            with (source / "obs.csv").open("w", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow("frame,ray_id,ring,dt_scan,x,y,z,range,doppler".split(","))
                for frame in range(2):
                    for ray in range(8):
                        xyz = [4.0 + ray * 0.2, -1.0 + ray * 0.1, 0.5]
                        writer.writerow([frame, ray, 0, ray * 0.01, *xyz, np.linalg.norm(xyz), 1.2])
            # Deliberately invalid reference files. A postprocessor that opens
            # them will fail; this path must work solely from estimates + obs.
            for name in ("trajectory.csv", "truth.csv"):
                (source / name).write_text("INVALID_REFERENCE_MUST_NOT_BE_PARSED")
            observations = Observations(source)
            frames = list(observations.frames())
            np.testing.assert_array_equal(frames[0]["doppler"], np.full(8, -1.2))
            times = [scan_end(frame) for frame in frames]
            body_rotations = Rotation.from_euler("z", np.array([[0.1], [0.25]]))
            positions = np.array([[0, 0, 0], [0.2, 0.1, 0.0]])
            raw_tum = root / "estimated_body.tum"
            np.savetxt(raw_tum, np.column_stack((times, positions, body_rotations.as_quat())))
            report = postprocess(observations, raw_tum, root / "out", 0.05)
            result = np.loadtxt(root / "out/estimated.tum")
            expected_positions = positions + body_rotations.apply(config["p_BL"])
            expected_rotations = body_rotations.as_matrix() @ rotation_bl
            np.testing.assert_allclose(result[:, 1:4], expected_positions, atol=1e-10)
            np.testing.assert_allclose(Rotation.from_quat(result[:, 4:8]).as_matrix(), expected_rotations, atol=1e-10)
            self.assertEqual(report["mappedFrames"], 2)
            self.assertGreater(report["mapVertices"], 5)
            self.assertFalse(report["referenceDataProvided"])
            self.assertEqual(set(report["sourceObservationHashes"]), {"config.json", "obs.csv"})

    def test_map_does_not_reinterpret_missing_motion_as_identity(self):
        mapping = EstimatedMap(0.1)
        with self.assertRaisesRegex(ValueError, "SE\\(3\\)"):
            mapping.add(np.array([[1, 0, 0]]), np.array([0]), np.full((4, 4), np.nan), 0)


if __name__ == "__main__":
    unittest.main()
