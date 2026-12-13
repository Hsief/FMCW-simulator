"""Paired full-output and standalone intersection timings. Python 3.9+, stdlib."""
import argparse
import csv
import hashlib
import itertools
import json
import os
from pathlib import Path
import platform
import random
import subprocess
import tempfile
import time

from check import summarize

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for data in iter(lambda: stream.read(1024**2), b""):
            h.update(data)
    return h.hexdigest()


def hardware():
    cpu = platform.processor()
    if os.name == "nt":
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                            r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as key:
            cpu = winreg.QueryValueEx(key, "ProcessorNameString")[0].strip()
    elif Path("/proc/cpuinfo").is_file():
        cpu = next((s.split(":", 1)[1].strip() for s in Path("/proc/cpuinfo").read_text().splitlines()
                    if s.startswith("model name")), cpu)
    return dict(cpu=cpu, logical_cpus=os.cpu_count(), system=platform.platform(),
                python=platform.python_version())


def invoke(exe, args, mode):
    env = dict(os.environ, OMP_DYNAMIC="FALSE")
    env.pop("FMCW_BENCH_INTERSECT", None)
    if mode == "query":
        env["FMCW_BENCH_INTERSECT"] = "1"
    start = time.perf_counter()
    p = subprocess.run([exe, *args], env=env, capture_output=True, text=True)
    wall = time.perf_counter() - start
    if p.returncode:
        raise RuntimeError(f"{exe.name} failed ({p.returncode}) {p.stderr}")
    return wall, dict(kv.split("=", 1) for kv in p.stdout.split())


def dump(path, obj):
    path.write_text(json.dumps(obj, indent=2, sort_keys=True) + "\n", encoding="utf8")


def run(a):
    extension = ".exe" if os.name == "nt" else ""
    probe = a.build / ("fmcw_profile"+extension)
    original = a.build / "native" / ("fmcw_dataset"+extension)
    jobs = {"street": ["--scene", "street"], "tunnel": ["--scene", "tunnel"]}
    settings = dict(hardware=hardware(), frames=a.frames, columns=[60, 180], threads=[1, 4],
                    level=1, seed=42, rate=10, order_seed=731, repeats=a.repeats,
                    probe=digest(probe), cli=digest(original), references={},
                    scripts={f.name: digest(f) for f in sorted(HERE.glob("*"))
                             if f.suffix in {".py", ".hpp", ".txt"}},
                    cpp_sources={f.relative_to(ROOT).as_posix(): digest(f)
                                 for f in sorted((ROOT/"cpp_core").rglob("*"))
                                 if f.suffix in {".hpp", ".cpp"} and not "tests" in f.parts})
    try:
        settings["git_base"] = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True, stderr=subprocess.DEVNULL).strip()
    except (FileNotFoundError, subprocess.CalledProcessError):
        settings["git_base"] = None
    if a.site:
        mesh, trajectory = a.site/"site.ply", a.site/"trajectory.csv"
        jobs["alpine_pass"] = ["--site-mesh", mesh, "--trajectory-csv", trajectory]
        settings["alpine"] = {f.name: digest(f) for f in (mesh, trajectory)}
    settings["scenes"] = list(jobs)
    a.out.mkdir(parents=True, exist_ok=False)
    manifest = a.out / "plan.json"
    dump(manifest, settings)
    order = random.Random(settings["order_seed"])

    def trial(scene, columns, threads, ref=False):
        with tempfile.TemporaryDirectory(dir=a.out) as tmp:
            folder = Path(tmp)/"data"
            args = [*jobs[scene], "--out", folder, "--frames", str(a.frames), "--rate", "10",
                    "--level", "1", "--seed", "42", "--columns", str(columns),
                    "--threads", str(threads)]
            if ref:
                invoke(original, args, "reference")
                return {p.name: digest(p) for p in sorted(folder.glob("*.csv"))}
            # Query process pays for its own BVH, excluded from the intersection interval.
            _, ray = invoke(probe, args, "query")
            wall, metrics = invoke(probe, args, "dataset")
            files = {p.name: digest(p) for p in sorted(folder.glob("*.csv"))}
            if files != settings["references"][f"{scene}-{columns}"]:
                raise ValueError(f"Mismatch to unmodified CLI for {scene} {columns} {threads}")
            if metrics["ideal_hits"] != ray["query_hits"]:
                raise ValueError("Intersection count differs from simulator")
            return dict(wall_s=wall, scene=scene, columns=columns, threads=threads,
                        bytes_written=sum(f.stat().st_size for f in folder.iterdir()),
                        obs_sha256=files["obs.csv"], **metrics, **ray)

    for scene, cols in itertools.product(jobs, settings["columns"]):
        settings["references"][f"{scene}-{cols}"] = trial(scene, cols, 1, ref=True)
    dump(manifest, settings)
    writer = None
    with (a.out/"runs.csv").open("x", encoding="utf8", newline="") as stream:
        for block in range(1, a.repeats+1):
            matrix = list(itertools.product(jobs, settings["columns"], settings["threads"]))
            order.shuffle(matrix)
            for scene, cols, threads in matrix:
                print(block, scene, cols, threads, flush=True)
                row = dict(repeat=block, **trial(scene, cols, threads))
                if writer is None:
                    writer = csv.DictWriter(stream, list(row), lineterminator="\n")
                    writer.writeheader()
                writer.writerow(row)
                stream.flush()
    summarize(a.out, save=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build", type=Path, required=True, help="Single-configuration CMake build")
    parser.add_argument("--site", type=Path, help="Optional exported alpine_pass directory")
    parser.add_argument("--out", type=Path, required=True, help="New, writable directory")
    parser.add_argument("--frames", type=int, default=120)
    parser.add_argument("--repeats", type=int, default=3)
    opts = parser.parse_args()
    if not (1 <= opts.frames <= 10000 and 1 <= opts.repeats <= 100):
        parser.error("Invalid frames or repeats")
    run(opts)
