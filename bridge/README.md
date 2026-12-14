# Local adapters and offline replay

This directory runs real Python/C++ NDJSON adapters against recorded observations.
The open-source Doppler-ICP (Open3D 0.19) and Dynamic-ICP (author's NumPy backend)
workers live in [integrations](../integrations/README.md). FMCW-LIO uses the separate
offline ROS 1 runner documented there. The bundled `sample_external_slam.py` remains
a fixed-orientation Doppler translation example; it is not any of those upstreams.

## Offline (no bridge server)

Download a full .fmcw4d.json archive, then run from the repository root:

~~~bash
python3 -m venv .venv
source .venv/bin/activate
GIT_LFS_SKIP_SMUDGE=1 python3 -m pip install -r integrations/requirements.txt
python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/doppler_icp/estimated.tum --command "python3 integrations/fmcw_adapter.py --algorithm doppler_icp" --params integrations/configs/doppler_icp.json --artifact outputs/doppler_icp/map.ply --artifact outputs/doppler_icp/map.ply.run.json
~~~

Import the result through Bridge / Export → Import external estimated trajectory.
The `.tum.run.json` report contains counts, calibration, actual parameters and
trajectory/map hashes. The map is accumulated with estimated poses, without loop
closure. Reference truth is not sent to the worker. Dynamic-ICP uses the same command
with `dynamic_icp` in place of `doppler_icp`.

Python 3.11+ is required for the upstream ICP dependencies. For a stdlib-only protocol
example without a map, run:

~~~bash
python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/reference.tum
~~~

`--params` accepts a JSON object or JSON object file. Repeated `--artifact` options
verify actual files after the adapter acknowledges shutdown; they do not generate
map data. Missing or stale artifacts fail instead of producing a completed report.

## Browser-to-local

~~~bash
python3 bridge/bridge_server.py --exec-dir . --allowed-origin https://hsief.github.io
~~~

Paste the startup Bearer token into the browser, choose a runnable adapter and a
complete dataset, then run it from Bridge / Export. Start this command in the same
Python environment where the upstream packages are installed. Required Doppler and
IMU fields are checked; archived calibration is not replaced with current UI settings.
The token stays in page memory. This protocol returns trajectory estimates; map files
stay on the local filesystem. FMCW-LIO is labelled offline and is not sent here.

~~~bash
python3 bridge/test_bridge.py
python3 bridge/test_run_dataset.py
~~~

See [the integration guide](../docs/algorithm-integration.md) for protocols,
calibration, custom workers, limits and Docker. FAST-LIO2 and KISS-ICP adapters
remain unimplemented. example_cpp_adapter.cpp is a binary file
decoder; ros2_bag_adapter.py is an unfinished bag-reader skeleton.
