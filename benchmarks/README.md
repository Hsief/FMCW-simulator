# Reproduce an experiment

Run commands in the checkout root. A clean Python 3.11 or 3.12 environment is sufficient for the public CPU replay.

~~~sh
python -m pip install numpy==1.26.4 scipy==1.13.1 matplotlib==3.9.2
python -B benchmarks/run.py --suite all --out ../replay
python -B benchmarks/figures.py --out ../figures
~~~

Use a fresh output directory. Each suite records commands, return codes, duration, output hashes, logs, environment, available Git revision and input hashes in run.json. External experiments retain their original revision, seeds, source and route hashes in the linked records. The public replay regenerates synthetic controls and checks archived trials. It does not redownload proprietary recordings, retime hardware or rerun ROS by default.

| Select with --suite | Local replay | Additional experiment |
|---|---|---|
| physics | Six analytic beams and Doppler sign | Supply --native build/fmcw_dataset for six full cases, injected faults and a native manifest |
| optics | Run complex receiver tests and synthesize the sweep | [Native edge and two targets](../docs/paper/optics/README.md) |
| geometry | Rank, scales, twist null space | [Regenerate visibility](../docs/paper/geometry/README.md) with --native |
| real_data | Check original reports, 490 seed rows, time blocks, matched controls and split | [Provider files to results](../docs/p0/README.md), [independent checks](../docs/paper/residuals/README.md) |
| odometry | Synthetic score tests and all individual results | [Rescore full trajectories](../docs/paper/long/README.md), [ROS workflow](../.github/workflows/long-pairs.yml), [lap](../.github/workflows/lap.yml) |
| performance | Recompute summary from 36 trials | [Retiming instructions](performance/README.md) |
| web | Reconstruct draw statistics and check soak duration | [Run the browser probes](web/README.md) |

The smallest entry point uses only the standard library. Run `python docs/reliability/hand_check.py`. To feed a new algorithm use [observation-only input](../validation/BLIND.md) and a separate evaluator. See the [experiment ledger](../docs/paper/CLAIM_EVIDENCE_MATRIX.md) for scope and retained failures. The release [track archive](https://github.com/Hsief/FMCW-simulator/releases/download/v1.0.0-rc.2/FMCW-Sim-Tracks.zip) is exclusively for reproducing scores and includes references.
