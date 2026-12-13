"""Paired, alternating main_smoke timing. Both paths must use the same compiler and build flags."""
import argparse
import json
import math
from pathlib import Path
import statistics
import subprocess


def smoke(executable, threads, repeats):
    result = subprocess.run([str(executable.resolve()), "--threads", threads, "--repeats", str(repeats)],
                            check=True, capture_output=True, text=True)
    line = result.stdout.strip()
    fields = dict(token.split("=", 1) for token in line.split() if "=" in token)
    ms = float(fields.pop("median_ms"))
    fields.pop("throughput")
    if not math.isfinite(ms) or ms <= 0 or fields["repeats"] != str(repeats):
        raise ValueError(f"Invalid measurement: {line}")
    return fields, ms


def run(a, b, threads, repeats, pairs):
    protocol = None
    metrics = {"before": [], "after": []}
    for i in range(pairs):
        order = [("before", a), ("after", b)]
        if i % 2:
            order.reverse()
        for key, path in order:
            fields, ms = smoke(path, threads, repeats)
            if protocol is not None and fields != protocol:
                raise ValueError(f"Different run conditions or checksum: {fields} vs {protocol}")
            protocol = fields
            metrics[key].append(ms)
    before = statistics.median(metrics["before"])
    after = statistics.median(metrics["after"])
    return {"protocol": protocol, "times_ms": metrics, "before_ms": before, "after_ms": after,
            "time_reduction_percent": 100 * (before - after) / before}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("--threads", nargs="+", default=["1", "max"])
    parser.add_argument("--repeats", type=int, default=31)
    parser.add_argument("--pairs", type=int, default=6)
    args = parser.parse_args()
    if args.pairs < 1 or args.repeats < 1:
        parser.error("pairs and repeats must be positive")
    print(json.dumps([run(args.before, args.after, t, args.repeats, args.pairs)
                      for t in args.threads], indent=2))
