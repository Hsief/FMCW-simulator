"""Verify all trial identities and recompute the native timing table."""
import argparse
import csv
from collections import defaultdict
import io
from itertools import product
import json
import math
from pathlib import Path
from statistics import median

PUBLIC = Path(__file__).resolve().parents[2]/"docs"/"paper"/"performance"


def read(path):
    with path.open(encoding="utf8", newline="") as f:
        return list(csv.DictReader(f))


def require(test, message):
    if not test:
        raise ValueError(message)


def summarize(folder, save=False):
    plan = json.loads((folder/"plan.json").read_text(encoding="utf8"))
    rows = read(folder/"runs.csv")
    groups = defaultdict(list)
    catalogue = defaultdict(set)
    expected = set(product(plan["scenes"], plan["columns"], plan["threads"],
                           range(1, plan["repeats"]+1)))
    for r in rows:
        key = r["scene"], int(r["columns"]), int(r["threads"])
        expected.remove((*key, int(r["repeat"])))
        name = f"{key[0]}-{key[1]}"
        require(r["obs_sha256"] == plan["references"][name]["obs.csv"], "Measurement hash")
        require(r["ideal_hits"] == r["query_hits"], "Intersection count")
        n = plan["frames"]
        require(int(r["frames"]) == n and int(r["rays"]) == n*key[1]*16, "Workload")
        require(0 < int(r["measured_hits"]) <= int(r["ideal_hits"]) <= int(r["rays"]), "Counts")
        times = [float(r[f"{k}_s"]) for k in ("wall", "bvh", "scan", "model", "output", "intersect")]
        require(all(math.isfinite(v) and v > 0 for v in times), "Invalid time")
        require(sum(times[1:5]) <= times[0], "Stage timers overlap")
        require(int(r["peak_bytes"]) > 0 and int(r["bytes_written"]) > 0, "Invalid size")
        catalogue[name].add((r["triangles"], r["ideal_hits"], r["measured_hits"], r["range_sum"]))
        groups[key].append(r)
    require(not expected and rows, "Incomplete matrix")
    require(all(len(values) == 1 for values in catalogue.values()), "Non-repeating query")
    records = []
    for (scene, columns, threads), trials in sorted(groups.items()):
        def med(field):
            return median(float(r[field]) for r in trials)
        baseline = median(float(r["wall_s"]) for r in groups[(scene, columns, 1)])
        wall, rays = med("wall_s"), int(trials[0]["rays"])
        records.append(dict(scene=scene, triangles=trials[0]["triangles"], columns=columns,
                            threads=threads, frames=n, rays=rays, runs=len(trials),
                            wall_s=wall, min_s=min(float(r["wall_s"]) for r in trials),
                            max_s=max(float(r["wall_s"]) for r in trials),
                            fps=n/wall, ms_frame=1000*wall/n, emitted_s=rays/wall,
                            speedup=baseline/wall, intersect_s=med("intersect_s"),
                            queries_s=rays/med("intersect_s"), bvh_ms=1000*med("bvh_s"),
                            scan_ms=1000*med("scan_s"), model_ms=1000*med("model_s"),
                            output_ms=1000*med("output_s"), write_MiB=med("bytes_written")/2**20,
                            peak_MiB=max(int(r["peak_bytes"]) for r in trials)/2**20))
    stream = io.StringIO()
    w = csv.DictWriter(stream, list(records[0]), lineterminator="\n")
    w.writeheader()
    for row in records:
        w.writerow({k: f"{v:.6f}" if isinstance(v, float) else v for k, v in row.items()})
    summary = folder/"summary.csv"
    if save:
        summary.write_bytes(stream.getvalue().encode("utf8"))
    else:
        require(summary.read_text(encoding="utf8") == stream.getvalue(), "Changed summary")
    print(f"{len(rows)} trials in {len(records)} groups, observation hashes and summary checked")
    if folder.resolve() == PUBLIC.resolve():
        archive = read(PUBLIC.parents[1]/"hill_benchmark.csv")
        require(len(archive) == 30, "Missing historical trials")
        for r in archive:
            name = "alpine_pass-" + r["columns"]
            require(r["obs_sha256"] == plan["references"][name]["obs.csv"], "Cross-build comparison")
        print("30 historical mountain observations agree by SHA-256")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, nargs="?", default=PUBLIC)
    summarize(parser.parse_args().folder)
