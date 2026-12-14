"""Reject any run that cannot be compared on exactly the same inputs and times."""
import argparse
import json
from pathlib import Path

import numpy as np

from kit import digest, save
from score_lio import evaluate


def compare(scene, seed, root=Path(".")):
    native = root / f"native-data-{seed}"
    bundle = root / "runs" / seed
    config = json.loads((native / "config.json").read_text())
    expected = dict(scene=scene, frames=200, columns=180, rate=10, imu_hz=200,
                    level=0, dropout=0, correlation=0, **{"doppler-sigma": 0, "range-sigma": 0})
    if seed != "ideal":
        expected.update(level=1, seed=int(seed), **{"doppler-sigma": .1, "range-sigma": .02})
    for key, value in expected.items():
        if config[key] != value:
            raise ValueError(f"wrong {key} for {scene}/{seed}")
    pair = dict(scene=scene, seed=seed)
    timestamps = None
    for arm in ("true", "false"):
        folder = bundle / arm
        results = folder / "results"
        meta = json.loads((results / "replay.json").read_text())
        manifest = json.loads((folder / "manifest.json").read_text())
        sha = digest(folder / "messages.bin")
        if (sha != meta["source_sha256"] or sha != manifest["messages_sha256"] or
                meta["use_doppler"] is not (arm == "true") or meta["init_method"] != 2 or
                meta["sent_frames"] != 199 or manifest["sent_frames"] != 199):
            raise ValueError(f"inconsistent {arm} replay or changed input")
        file = results / "estimated.tum"
        score = evaluate(native / "trajectory.csv", file)
        stamp = np.loadtxt(file, usecols=0)
        if meta["poses"] != len(stamp):
            raise ValueError("inconsistent pose count")
        if timestamps is None:
            timestamps = stamp
            pair.update(messages_sha256=sha, points=manifest["sent_points"])
        elif not np.array_equal(timestamps, stamp) or sha != pair["messages_sha256"]:
            raise ValueError("unpaired timestamps or messages")
        pair["on" if arm == "true" else "off"] = score
    for key, arm in (("on", "true"), ("off", "false")):
        save(bundle / arm / "score.json", pair[key])
    save(bundle / "pair.json", pair)
    return pair


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("scene", choices=["street", "tunnel"])
    cli.add_argument("seed", choices=["ideal", "17", "43", "113", "271", "997"])
    args = cli.parse_args()
    print("PAIRED_SCORE " + json.dumps(compare(args.scene, args.seed), allow_nan=False))
