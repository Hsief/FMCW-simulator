#!/usr/bin/env bash
# Requires ROS Noetic and an already sourced catkin workspace. Use a new bundle per trial.
set -euo pipefail
upstream=${1:?upstream FMCW-LIO source root}
bundle=${2:?absolute path to fmcw_lio.py wire bundle}
doppler=false
if [[ ${3:-false} == true ]]; then doppler=true; fi
[[ "$bundle" == /* && -s "$bundle/manifest.json" && -s "$bundle/overlay.yaml" ]]
base="$upstream/config/aeva64_fmcw_lio_structured.yaml"
[[ -s "$base" ]]
repo=$(cd "$(dirname "$0")/.." && pwd)
out="$bundle/results"
mkdir "$out"
if [[ ! -s "$bundle/input.bag" ]]; then
    PYTHONPATH="$repo/research:${PYTHONPATH:-}" python3 - "$bundle" <<'PY'
import json, sys
from pathlib import Path
from fmcw_lio import write_bag
bundle = Path(sys.argv[1])
write_bag(bundle, json.loads((bundle / "manifest.json").read_text()))
PY
fi
# Isolate each run from other ROS nodes and global parameters.
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
unset ROS_HOSTNAME
export ROS_IP=127.0.0.1 ROS_MASTER_URI="http://127.0.0.1:$port" ROS_HOME="$out/ros"
mkdir "$ROS_HOME"
core_pid=
node_pid=
cleanup() {
    if [[ -n "$node_pid" ]]; then
        timeout 5 rosnode kill /fmcw_lio_node >/dev/null 2>&1 || true
        kill -TERM "$node_pid" 2>/dev/null || true
    fi
    if [[ -n "$core_pid" ]]; then kill -TERM "$core_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
roscore -p "$port" >"$out/roscore.log" 2>&1 &
core_pid=$!
for _ in {1..50}; do
    if rosparam list >/dev/null 2>&1; then break; fi
    kill -0 "$core_pid"
    sleep .2
done
rosparam load "$base"
rosparam load "$bundle/overlay.yaml"
rosparam set /pose_io/dump true
rosparam set /pose_io/dir_path "$out"
rosparam set /map_io/dump false
rosparam set /ground_truth_io/display false
rosparam set /initialization/init_method 2
rosparam set /common/use_doppler "$doppler"
rosparam dump "$out/params.yaml"
rosrun fmcw_lio fmcw_lio >"$out/node.log" 2>&1 &
node_pid=$!
for _ in {1..50}; do
    if rosnode info /fmcw_lio_node >"$out/subscriptions.log" 2>&1 &&
       grep -Fq '/aeva/AeriesII/point_cloud_frame' "$out/subscriptions.log" &&
       grep -Fq '/imu/data' "$out/subscriptions.log"; then break; fi
    kill -0 "$node_pid"
    sleep .2
done
grep -Fq '/aeva/AeriesII/point_cloud_frame' "$out/subscriptions.log"
grep -Fq '/imu/data' "$out/subscriptions.log"
play_opts=(--delay 2 --rate 0.5)
if rosbag play --help 2>&1 | grep -F -- '--wait-for-subscribers' >/dev/null; then
    play_opts+=(--wait-for-subscribers)
fi
timeout 600 rosbag play "${play_opts[@]}" "$bundle/input.bag" >"$out/play.log" 2>&1
# dumpPose flushes each new state. Allow the queue to drain before reading it.
last=-1
stable=0
for _ in {1..60}; do
    sleep .5
    kill -0 "$node_pid"
    files=("$out"/fmcw_lio_pose_*.txt)
    if [[ ${#files[@]} -ne 1 || ! -s "${files[0]}" ]]; then continue; fi
    count=$(wc -l <"${files[0]}")
    if [[ "$count" == "$last" ]]; then stable=$((stable+1)); else stable=0; fi
    last=$count
    if ((stable>=6)); then break; fi
done
(( stable>=6 )) || { tail -n 40 "$out/node.log"; echo "Missing or undrained poses" >&2; exit 1; }
python3 - "$bundle" "${files[0]}" "$doppler" <<'PY'
import json, math, sys
from pathlib import Path
root, raw, doppler = sys.argv[1:]
root = Path(root)
report = json.loads((root / "manifest.json").read_text())
origin = report["origin_ns"] / 1e9
poses = []
for line in Path(raw).read_text().splitlines():
    row = [float(v) for v in line.split()]
    if len(row) != 8 or not all(map(math.isfinite,row)):
        raise ValueError("invalid official FMCW-LIO output")
    row[0] -= origin
    if poses and row[0] <= poses[-1][0]:
        raise ValueError("nonmonotonic official pose times")
    if abs(sum(x*x for x in row[4:]) - 1) > 1e-6:
        raise ValueError("invalid pose quaternion")
    poses.append(row)
if len(poses) < 2:
    raise ValueError("insufficient official pose output")
out = root / "results"
(out / "estimated.tum").write_text("".join(" ".join(format(v, ".17g") for v in row)+"\n" for row in poses))
summary = dict(use_doppler=doppler=="true", init_method=2, poses=len(poses),
               sent_frames=report["sent_frames"], first=poses[0][0], last=poses[-1][0],
               source_sha256=report["messages_sha256"])
(out / "replay.json").write_text(json.dumps(summary, indent=2)+"\n")
print(json.dumps(summary))
PY
