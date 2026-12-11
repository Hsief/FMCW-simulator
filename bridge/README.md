# Local adapters and offline replay

This directory runs real Python/C++ NDJSON adapters against recorded observations.
The executable reference is a Doppler translation estimator with fixed orientation,
not a complete SLAM implementation or official FMCW-LIO/DICP.

## Offline (no bridge server)

Download a full .fmcw4d.json archive, then run from the repository root:

~~~bash
python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/reference.tum
~~~

Import the result through Bridge / Export → Import external estimated trajectory.
The .tum.run.json report contains counts, calibration and file hashes. Reference
truth is not sent to the worker.

## Browser-to-local

~~~bash
python3 bridge/bridge_server.py --exec-dir . --allowed-origin https://hsief.github.io
~~~

Paste the startup Bearer token into the browser, choose a runnable adapter and a
complete dataset, then run it from Bridge / Export. The token stays in page memory.

~~~bash
python3 bridge/test_bridge.py
~~~

See [the integration guide](../docs/algorithm-integration.md) for protocols,
calibration, custom workers, limits and Docker. Official FMCW-LIO, FAST-LIO2 and
KISS-ICP adapters remain unimplemented. example_cpp_adapter.cpp is a binary file
decoder; ros2_bag_adapter.py is an unfinished bag-reader skeleton.
