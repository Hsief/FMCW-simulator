"""Whole-process native benchmark. Run after scripts/export_site.ts.
Requires Python >=3.10. Install psutil to collect sampled process RSS.
"""
import argparse
import hashlib
import json
import os
import platform
import random
import re
import statistics
import subprocess
import tempfile
import time
from pathlib import Path

try:
    import psutil
except ImportError:
    psutil = None


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def run_once(args, columns, threads):
    with tempfile.TemporaryDirectory(dir=args.output) as scratch:
        out = Path(scratch) / "data"
        command = [str(args.binary.resolve()), "--site-mesh", str(args.site / "site.ply"),
                   "--trajectory-csv", str(args.site / "trajectory.csv"),
                   "--out", str(out), "--level", "1", "--seed", "42", "--rate", "10",
                   "--frames", str(args.frames), "--threads", str(threads), "--columns", str(columns)]
        peak = None
        log = Path(scratch) / "log"
        with log.open("wb") as stream:
            start = time.perf_counter()
            with subprocess.Popen(command, stdout=stream, stderr=subprocess.STDOUT) as child:
                if psutil is not None:
                    try:
                        process = psutil.Process(child.pid)
                        while child.poll() is None:
                            peak = max(peak or 0, process.memory_info().rss)
                            time.sleep(.005)
                    except psutil.NoSuchProcess:
                        pass
                status = child.wait()
            wall_sec = time.perf_counter() - start
        stdout = log.read_text(encoding="utf8", errors="replace")
        if status:
            raise RuntimeError(stdout)
        metrics = dict(re.findall(r"(\w+)=([0-9.]+)", stdout))
        config = json.loads((out / "config.json").read_text())
        expected = args.frames * columns * 16
        if (config["threads"] != threads or config["level"] != 1 or config["seed"] != 42
                or int(metrics["rays"]) != expected or int(metrics["measured_hits"]) <= 0):
            raise RuntimeError("unexpected experiment configuration")
        hashes = {path.name: sha256(path) for path in sorted(out.glob("*.csv"))}
        if not {"obs.csv", "tof.csv", "poses.csv", "imu.csv", "truth.csv"} <= hashes.keys():
            raise RuntimeError("missing stream")
        size = sum(p.stat().st_size for p in out.iterdir() if p.is_file())
        return {"columns": columns, "threads": threads, "frames": args.frames, "rays": expected,
                "wall_s": wall_sec, "native_loop_s": float(metrics["elapsed_s_including_io"]),
                "measured_hits": int(metrics["measured_hits"]), "ideal_hits": int(metrics["ideal_hits"]),
                "dataset_bytes": size, "peak_rss_bytes_sampled": peak, "csv_sha256": hashes}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("binary", type=Path)
    cli.add_argument("site", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--threads", nargs="+", type=int, default=[1, 2, 4, 8, 16])
    cli.add_argument("--columns", nargs="+", type=int, default=[60, 180])
    cli.add_argument("--frames", type=int, default=120)
    cli.add_argument("--repeats", type=int, default=3)
    args = cli.parse_args()
    if min([args.repeats, args.frames] + args.columns + args.threads) < 1 or 1 not in args.threads:
        cli.error("positive counts required, including the one-thread baseline")
    manifest = json.loads((args.site / "manifest.json").read_text())
    if (sha256(args.site / "site.ply") != manifest["plySHA256"]
            or sha256(args.site / "trajectory.csv") != manifest["trajectorySHA256"]):
        raise RuntimeError("site or trajectory differs from the recorded SHA-256")
    args.output.mkdir()
    meta = {"site": manifest, "binary_sha256": sha256(args.binary),
            "os": platform.system(), "arch": platform.machine(), "logical_cpus": os.cpu_count(),
            "level": 1, "seed": 42, "rate_hz": 10, "rings": 16, "order_seed": 731,
            "psutil": getattr(psutil, "__version__", None)}
    (args.output / "platform.json").write_text(json.dumps(meta, indent=2))
    rng = random.Random(meta["order_seed"])
    reference = {}
    records = []
    with (args.output / "runs.jsonl").open("x") as log:
        for n in range(args.repeats):
            jobs = [(c, t) for c in args.columns for t in args.threads]
            rng.shuffle(jobs)
            for c, t in jobs:
                result = run_once(args, c, t)
                result["repeat"] = n + 1
                records.append(result)
                print(json.dumps(result), file=log, flush=True)
                if result["csv_sha256"] != reference.setdefault(c, result["csv_sha256"]):
                    raise RuntimeError(f"non-repeatable CSV at {c} columns and {t} threads")
                print(n+1, c, t, round(result["wall_s"], 4), flush=True)
    summary = []
    for c in args.columns:
        for t in sorted(args.threads):
            group = [r for r in records if r["columns"] == c and r["threads"] == t]
            wall = statistics.median(row["wall_s"] for row in group)
            if t == 1:
                baseline = wall
            peak = max((row["peak_rss_bytes_sampled"] or 0) for row in group)
            summary.append({"columns": c, "threads": t, "median_wall_s": wall,
                            "fps": args.frames / wall, "rays_per_s": group[0]["rays"] / wall,
                            "speedup": baseline / wall, "peak_rss_MiB": peak / 2**20 if peak else None,
                            "dataset_MiB": group[0]["dataset_bytes"] / 2**20})
    (args.output / "summary.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
