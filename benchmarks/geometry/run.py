"""Local surface and velocity sensitivity on the stationary-start odometry fixture."""
import argparse
import csv
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
import scipy

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from validation import oracle_motion as motion
from validation.verify import sha, verify

TRACK = ROOT / "cpp_core/cli/imu_start.csv"
TRIALS = ROOT / "docs/official/paired.json"
FRAMES, RATE, COLUMNS = 200, 10, 180
LEFT, RIGHT = -310., 310. + 5. * FRAMES / RATE
EPS = 1e-9  # metres, matching the independent first-hit verifier
SVD_REL = 1e-10
SCALES = (5., 10., 20.)
SPEED_GATE = 0.5  # m/s, only for unit travel direction
SEEDS = ["ideal", "17", "43", "113", "271", "997"]


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def street_boxes():
    """Recover the bounded faces from the CLI construction, including shared IDs."""
    surfaces = {4: [((LEFT, -8., 0.), (RIGHT, -3.6, .15))],
                5: [((LEFT, 6.1, 0.), (RIGHT, 9., .15))]}
    label = 10
    for side, x0, y0, lamp in ((-1, -312, -6.5, -3.94), (1, -308, 8.3, 6.45)):
        for k, x in enumerate(range(x0, int(RIGHT) + 1, 13)):
            y = y0 + side * .3 * (k % 3)
            roof = 6.8 + 2.9 * ((k*7+1) % 4)
            post, awning = y - side*1.18, y - side*1.6
            surfaces[label] = [((x, y-1.1, .15), (x+12, y+1.1, roof)),
                               ((x, awning-.6, 3.2), (x+12, awning+.6, 3.45))]
            for bay in range(4):
                a = x + 3.8*bay
                surfaces[label].append(((a, post-.18, .15), (a+.45, post+.18, 3.25)))
            surfaces[label+1] = [((x-.065, lamp-.065, .15), (x+.065, lamp+.065, 5.5))]
            label += 2
            if side < 0 and k % 3:
                surfaces[label] = [((x+2, -3.43, .14), (x+6.4, -1.72, .94)),
                                   ((x+2.8, -3.34, .94), (x+5.5, -1.81, 1.52))]
                label += 1
    return {k: np.asarray(v) for k, v in surfaces.items()}


BOXES = street_boxes()


def normals(scene, points, labels, apex_chord=11):
    """Normals up to sign. Test both incident chords for a tunnel crown hit."""
    out = np.zeros_like(points, dtype=float)
    bounded = points if scene == "tunnel" else points[labels == 1]
    require(np.all((LEFT-EPS <= bounded[:, 0]) & (bounded[:, 0] <= RIGHT+EPS)),
            "outside the axial fixture support")
    for label in np.unique(labels):
        ids = np.flatnonzero(labels == label)
        p = points[ids]
        if label == 1:
            require(np.all((abs(p[:, 2]) <= EPS) & (abs(p[:, 1]) <= 12+EPS)), "ground")
            out[ids, 2] = 1.
        elif scene == "street":
            lo, hi = BOXES[label].transpose(1, 0, 2)
            q = p[:, None, :]
            inside = ((lo-EPS <= q) & (q <= hi+EPS)).all(axis=2)
            face = (abs(q-lo) <= EPS) | (abs(q-hi) <= EPS)
            axis = (face & inside[:, :, None]).any(axis=1)
            require(np.all(axis.sum(axis=1) == 1), f"ambiguous or missing box face {label}")
            out[ids] = axis
        elif label == 2:
            require(np.all((abs(abs(p[:, 1])-5.5) <= EPS) &
                           (-EPS <= p[:, 2]) & (p[:, 2] <= 2.8+EPS)), "side walls")
            out[ids, 1] = 1.
        elif label == 3:
            # Chords in the normalized ellipse. Transform the normals back to metres.
            angle = np.pi / 48
            a, b = p[:, 1] / 5.5, (p[:, 2]-2.8) / 3.4
            k = np.floor(np.arctan2(b, a) / (2*angle))
            crown = (abs(p[:, 1]) <= EPS) & (abs(p[:, 2]-6.2) <= EPS)
            k[crown] = apex_chord
            c, s = np.cos((2*k+1)*angle), np.sin((2*k+1)*angle)
            n = np.column_stack((np.zeros(len(p)), c/5.5, s/3.4))
            size = np.linalg.norm(n, axis=1)
            require(np.all((0 <= k) & (k < 24) &
                           (abs(a*c+b*s-np.cos(angle)) <= EPS*size) &
                           (abs(-a*s+b*c) <= np.sin(angle)+EPS/3.4) &
                           (crown | (abs(-a*s+b*c) < np.sin(angle)-EPS/3.4))),
                    "off roof chord or ambiguous non-crown vertex")
            out[ids] = n/size[:, None]
        else:
            raise ValueError(f"unexpected tunnel primitive {label}")
    return out


def views(ray_id):
    """Fixed subsets of the rotating sensor's original beams."""
    col, ring = divmod(ray_id, 16)
    return dict(full=np.ones(len(col), bool),
                forward60=np.minimum(col, COLUMNS-col) <= 15,
                side8=abs((col % 90) - 45) <= 2,
                horizontal2=(ring == 7) | (ring == 8))


def design(delta, n, scale):
    return np.column_stack((n, np.cross(delta, n) / scale))


def spectrum(a):
    """Singular values of the RMS design and eigenvalues of the normalized Gram."""
    _, s, vt = np.linalg.svd(a/np.sqrt(len(a)), full_matrices=False)
    rank = int(np.count_nonzero(s > SVD_REL*s[0]))
    # Eigenvectors have arbitrary signs. Use positive dominant component.
    little = vt[-1].copy()
    little *= np.sign(little[np.argmax(abs(little))])
    return rank, s[::-1], little


def measure(x, n, u, v, centre):
    """Common world pose perturbation at scan centre, common world velocity bias."""
    row = {"hits": len(x)}
    delta = x - centre
    for length in SCALES:
        rank, sv, weak = spectrum(design(delta, n, length))
        row[f"rank_g_{int(length)}"] = rank
        row[f"lambda_min_{int(length)}"] = sv[0]**2
        if length == 10.:
            for k, val in enumerate(sv**2):
                row[f"lambda_g{k+1}"] = val
            for name, val in zip(("x", "y", "z", "roll", "pitch", "yaw"), weak):
                row["weak_g_"+name] = val
    rank, sv, weak = spectrum(u)
    row["rank_d"] = rank
    for k, val in enumerate(sv):
        row[f"sigma_d{k+1}"] = val
    for name, val in zip(("x", "y", "z"), weak):
        row["weak_d_"+name] = val
    row["g_x"] = np.mean(n[:, 0]**2)
    row["d_x"] = np.mean(u[:, 0]**2)
    for axis, name in enumerate("xyz"):
        row[f"normal_{name}"] = np.mean(abs(n[:, axis]) > 1-1e-12)
    row["normal_oblique"] = np.mean(np.max(abs(n), axis=1) <= 1-1e-12)
    speed = np.linalg.norm(v, axis=1)
    moving = speed > SPEED_GATE
    row["moving_hits"] = int(moving.sum())
    if moving.any():
        h = v[moving] / speed[moving, None]
        row["g_travel"] = np.mean(np.sum(n[moving]*h, axis=1)**2)
        row["d_travel"] = np.mean(np.sum(u[moving]*h, axis=1)**2)
    return row


def instantaneous_check(dirs):
    """Freeze attitude and compare body twist pairs giving the same optical speed."""
    x, y, z = motion.ARM
    skew = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    design_twist = dirs @ np.column_stack((np.eye(3), -skew))
    null_basis = np.vstack((skew, np.eye(3)))
    residual = float(abs(design_twist @ null_basis).max())
    rank = spectrum(design_twist)[0]
    require(rank == 3 and residual <= 1e-12, "instantaneous twist model")
    return {"rank_twist": rank, "max_null_error_mps": residual,
            "pitch_rate_0.1_radps_x_lever_arm_mps":
                float(np.cross([0., .1, 0.], motion.ARM)[0])}


def analyse(native, scene, work, trials, diagnostics):
    data = work / scene
    cmd = ["--trajectory-csv", str(TRACK), "--scene", scene, "--frames", str(FRAMES),
           "--rate", str(RATE), "--columns", str(COLUMNS), "--level", "0", "--threads", "1"]
    subprocess.run([native, *cmd, "--out", str(data)], check=True)
    report = verify(data)
    require(report["status"] == "pass", "native audit")
    cfg = json.loads((data/"config.json").read_text())
    require(cfg["p_BL"] == motion.ARM.tolist() and cfg["pattern"] == "rotating" and
            cfg["level"] == 0 and cfg["dt_sync"] == 0., "unexpected scanner")
    raw = np.loadtxt(data/"truth.csv", delimiter=",", skiprows=1,
                     usecols=(0, 1, 4, 10, 11, 12, 13))
    slices = np.searchsorted(raw[:, 0], np.arange(FRAMES))
    require(len(trials) == len(SEEDS) and sorted(t["seed"] for t in trials) == sorted(SEEDS),
            "paired result matrix")
    for t in trials:
        require(t["points"] == slices[-1] and all(t[m]["trajectory_sha256"] ==
                report["sha256"]["trajectory.csv"] for m in ("on", "off")), "trial mismatch")

    at = motion.make_motion("pose_csv", np.loadtxt(data/"trajectory.csv", delimiter=",", skiprows=1))
    f = np.arange(FRAMES-1)
    pos, rot, _, _, _ = at((f+.5)/RATE)
    centres = pos + rot @ motion.ARM
    beams = motion.beams(cfg, np.array([0]), None)[4]
    rows = []
    ties = dict(rays=0, scans=0, changed_ranks=0, largest_eigenvalue_shift=0.)
    for i, (a, b) in enumerate(zip(slices, slices[1:])):
        h = raw[a:b]
        ray = h[:, 1].astype(int)
        p = h[:, 3:6]
        labels = h[:, 6].astype(int)
        n = normals(scene, p, labels)
        other = normals(scene, p, labels, 12) if scene == "tunnel" else n
        ambiguous = np.any(n != other, axis=1)
        ties["rays"] += int(ambiguous.sum())
        ties["scans"] += int(ambiguous.any())
        _, u, v = motion.optical(at, h[:, 2], beams[ray])
        for name, sel in views(ray).items():
            result = measure(p[sel], n[sel], u[sel], v[sel], centres[i])
            if np.any(ambiguous & sel):
                alt = measure(p[sel], other[sel], u[sel], v[sel], centres[i])
                ties["changed_ranks"] += sum(alt[k] != result[k] for k in alt if k.startswith("rank_g"))
                diff = max(abs(alt[k]-result[k]) for k in alt if k.startswith("lambda_g"))
                ties["largest_eigenvalue_shift"] = max(ties["largest_eigenvalue_shift"], float(diff))
            rows.append(dict(scene=scene, view=name, frame=i, **result))
    diagnostics[scene] = dict(analyzed_scans=len(f), reserved_tail=1,
                             analyzed_hits=int(slices[-1]), audit=report,
                             crown_sensitivity=ties,
                             frozen_twist=instantaneous_check(beams))
    return rows


def summarize(rows, trials):
    result = []
    for scene in ("street", "tunnel"):
        level1 = [t for t in trials if t["scene"] == scene and t["seed"] != "ideal"]
        for view in views(np.arange(16*COLUMNS)):
            group = [r for r in rows if r["scene"] == scene and r["view"] == view]
            item = dict(scene=scene, view=view, scans=len(group), hits=sum(r["hits"] for r in group))
            for k in ("rank_g_5", "rank_g_10", "rank_g_20", "rank_d"):
                item[k+"_min"] = min(r[k] for r in group)
                item[k+"_max"] = max(r[k] for r in group)
            keys = ("lambda_min_5", "lambda_min_20", *(f"lambda_g{i}" for i in range(1, 7)),
                    "sigma_d1", "sigma_d2", "sigma_d3", "g_x", "d_x",
                    "normal_x", "normal_y", "normal_z", "normal_oblique",
                    "weak_g_x", "weak_d_x", "g_travel", "d_travel")
            for key in keys:
                vals = [r[key] for r in group if key in r]
                if key.startswith("weak_"):
                    vals = np.abs(vals)
                item[key] = float(np.median(vals))
            item["travel_scans"] = sum(r["moving_hits"] > 0 for r in group)
            # Condition numbers of normalized designs. A singular design has no finite value.
            for key, rank, value, size in (("g", "rank_g_10", "lambda_g", 6),
                                           ("d", "rank_d", "sigma_d", 3)):
                if item[rank+"_min"] == size:
                    ratios = [r[value+str(size)]/r[value+"1"] for r in group]
                    item["condition_"+key] = float(np.median(np.sqrt(ratios) if key == "g" else ratios))
                else:
                    item["condition_"+key] = None
            for key in ("ate_rmse_m", "rpe_rmse_m", "rpe_rmse_deg"):
                for mode in ("off", "on"):
                    item[f"{key}_{mode}"] = (float(np.mean([t[mode][key] for t in level1]))
                                             if view == "full" else None)
            result.append(item)
    return result


def write_csv(path, rows):
    keys = list(dict.fromkeys(k for row in rows for k in row))
    with path.open("w", newline="", encoding="utf8") as f:
        writer = csv.DictWriter(f, keys, lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow({k: format(v, ".10g") if isinstance(v, (float, np.floating)) else v
                             for k, v in row.items()})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--native", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True, help="fresh directory")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    native = Path(os.path.abspath(args.native))
    official = json.loads(TRIALS.read_text())
    manifest = dict(schema=1, status="started", native_sha256=sha(native),
                    python=platform.python_version(), numpy=np.__version__, scipy=scipy.__version__,
                    platform=platform.platform(), script_sha256=sha(Path(__file__)),
                    sha256={str(p.relative_to(ROOT).as_posix()): sha(p) for p in
                            (TRACK, TRIALS, ROOT/"cpp_core/cli/dataset.cpp",
                             ROOT/"validation/oracle_motion.py", ROOT/"validation/verify.py")},
                    rank_threshold_relative=SVD_REL, arm_m=motion.ARM.tolist(), rotation_scale_m=SCALES,
                    travel_min_mps=SPEED_GATE, seeds=SEEDS, algorithm=official["upstream"],
                    official_run=official["run"], scenes={})
    path = args.out / "manifest.json"
    try:
        with TemporaryDirectory(dir=args.out) as tmp:
            rows = []
            for scene in ("street", "tunnel"):
                trials = [t for t in official["trials"] if t["scene"] == scene]
                rows.extend(analyse(native, scene, Path(tmp), trials, manifest["scenes"]))
        write_csv(args.out/"scans.csv", rows)
        write_csv(args.out/"summary.csv", summarize(rows, official["trials"]))
        manifest.update(summary_sha256=sha(args.out/"summary.csv"), scans_sha256=sha(args.out/"scans.csv"),
                        status="pass")
    except Exception as err:
        manifest.update(status="failed", reason=str(err))
        raise
    finally:
        path.write_text(json.dumps(manifest, indent=2, allow_nan=False)+"\n",
                        encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
