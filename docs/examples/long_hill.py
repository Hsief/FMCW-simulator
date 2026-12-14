"""One continuous native Alpine lap at half speed. Allow at least 13 GB of free space."""
import argparse
import hashlib
import json
import subprocess
import time
from pathlib import Path

import numpy as np
import psutil


def describe(path):
    sha = hashlib.sha256()
    lines = 0
    with path.open("rb") as file:
        for data in iter(lambda: file.read(1 << 20), b""):
            sha.update(data)
            lines += data.count(b"\n")
    return dict(bytes=path.stat().st_size, sha256=sha.hexdigest(), rows=lines-1)


def run(exe, site, output):
    output.mkdir(parents=True, exist_ok=False)
    track = output / "half-speed.csv"
    with (site/"trajectory.csv").open() as src, track.open("w", newline="") as dst:
        dst.write(next(src))
        for line in src:
            t, pose = line.split(",", 1)
            dst.write(f"{float(t)*2:g},{pose}")
    frames = 23210
    dest = output / "measurements"
    args = [str(exe), "--site-mesh", str(site/"site.ply"), "--trajectory-csv", str(track),
            "--rate", "10", "--frames", str(frames), "--columns", "60", "--threads", "8",
            "--level", "1", "--seed", "42", "--out", str(dest)]
    samples = []
    start = time.perf_counter()
    with subprocess.Popen(args, stdout=subprocess.PIPE, text=True) as proc:
        child = psutil.Process(proc.pid)
        while proc.poll() is None:
            try:
                samples.append([time.perf_counter()-start, child.memory_info().rss])
            except psutil.NoSuchProcess:
                break
            time.sleep(.1)
        stdout = proc.communicate()[0]
        if proc.returncode:
            raise subprocess.CalledProcessError(proc.returncode, args)
    elapsed = time.perf_counter()-start
    print(stdout, flush=True)
    counts = {k:int(v) for k,v in (item.split("=") for item in stdout.split()) if k!="elapsed_s_including_io"}
    files = {p.name:describe(p) for p in sorted(dest.glob("*.csv"))}
    for filename, rows in (("poses",frames), ("imu",frames*20), ("truth",counts["ideal_hits"]),
                           ("obs",counts["measured_hits"]), ("tof",counts["measured_hits"])):
        if files[filename+".csv"]["rows"] != rows:
            raise ValueError("row count mismatch in " + filename)
    for filename, col, hz in (("imu",0,200), ("poses",1,10)):
        a = np.loadtxt(dest/(filename+".csv"), skiprows=1, delimiter=",")
        if not np.isfinite(a).all():
            raise ValueError("non-finite data")
        np.testing.assert_allclose(a[:,col], np.arange(len(a))/hz, atol=1e-12, rtol=0)
    rss = np.array(samples)[:,1]/2**20
    report = dict(seconds=elapsed, simulated_seconds=frames/10, counters=counts,
                  frames_per_second=frames/elapsed, peak_rss_MiB=rss.max(),
                  median_rss_MiB_per_time_decile=[float(np.median(chunk)) for chunk in np.array_split(rss,10)],
                  samples=len(samples), csv_bytes=sum(f["bytes"] for f in files.values()), csv=files,
                  exe_sha256=describe(exe)["sha256"], site_sha256=describe(site/"site.ply")["sha256"])
    (output/"report.json").write_text(json.dumps(report, indent=2, allow_nan=False)+"\n")
    print(json.dumps(report))


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("exe","site","out"):
        parser.add_argument(arg,type=Path)
    args = parser.parse_args()
    run(args.exe, args.site, args.out)
