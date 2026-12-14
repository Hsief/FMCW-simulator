#!/usr/bin/env python3
"""Run a downloaded .fmcw4d.json through an NDJSON adapter and write an estimated TUM trajectory.

No browser bridge server is needed. Only measurements and nominal calibration
are forwarded; archived reference poses and labels are never sent to the worker.
"""

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys
import time
from typing import Any, Dict, Iterator, Optional, Tuple

import bridge_server
from protocol import clean_calibration, clean_frame, clean_worker_response


def read_archive(path: Path) -> Tuple[Dict[str, Any], Dict[str, Any], list]:
    with path.open('r', encoding='utf-8') as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError('Dataset archive must be an object')
    warnings = []
    if 'coordinateFrame' in data and not str(data['coordinateFrame']).startswith('ROS REP-103'):
        raise ValueError('Unsupported coordinate frame; expected ROS REP-103')
    if data.get('format') == 'fmcw-sim-dataset' and data.get('schemaVersion') == 2:
        metadata = data.get('metadata', {})
    elif data.get('format') == 'fmcw-sim-dataset-v1':
        metadata = data
        warnings.append('Legacy v1 has rounded coordinates/times and no original ring or uncertainty; lost fields cannot be recovered.')
    else:
        raise ValueError('Expected fmcw-sim-dataset schemaVersion 2 or legacy fmcw-sim-dataset-v1')
    frames = data.get('frames')
    if not isinstance(frames, list) or not frames:
        raise ValueError('Dataset has no frames')
    if not isinstance(metadata, dict) or metadata.get('frameCount') != len(frames):
        raise ValueError('Declared frameCount does not equal the available full sequence')
    total = 0
    for i, frame in enumerate(frames):
        if (not isinstance(frame, dict) or not isinstance(frame.get('points'), list)
                or not isinstance(frame.get('imuSamples'), list)):
            raise ValueError(f'Frame {i} must contain points and imuSamples arrays')
        count = len(frame['points'])
        if frame.get('pointCount', count) != count:
            raise ValueError(f'Frame {i} pointCount does not match its measurements')
        total += count
    if metadata.get('totalPoints', total) != total:
        raise ValueError('Declared totalPoints does not equal the available measurements')
    return data, metadata, warnings


def measurement_frames(data: Dict[str, Any], calibration: Dict[str, Any]) -> Iterator[Dict[str, Any]]:
    previous = None
    for frame in data['frames']:
        stamp = frame.get('timestamp')
        if not isinstance(stamp, (int, float)) or not math.isfinite(stamp) or (previous is not None and stamp <= previous):
            raise ValueError('Frame timestamps must be finite and strictly increase')
        points = frame.get('points', [])
        if data['format'] == 'fmcw-sim-dataset-v1':
            converted = []
            for point in points:
                if not isinstance(point, list) or len(point) != 6:
                    raise ValueError('Legacy v1 points must contain [x,y,z,intensity,doppler,timestamp]')
                x, y, z, intensity, doppler, ts = point
                converted.append({'x': x, 'y': y, 'z': z, 'intensity': intensity, 'doppler': doppler,
                                  'timestamp': ts, 'timestampNs': str(round(ts * 1e9)),
                                  'timeOffset': ts - stamp, 'ring': 0})
            points = converted
        yield clean_frame({'frameIndex': frame.get('frameIndex'), 'timestamp': stamp,
                           'dt': 0 if previous is None else stamp - previous,
                           'points': points, 'imuSamples': frame.get('imuSamples', [])}, calibration)
        previous = stamp


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def load_parameters(value: Optional[str]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Accept a JSON object or a JSON file; keep the exact configuration in the run report."""
    if not value:
        return {}, {"kind": "default"}
    text = value.strip()
    if text.startswith(("{", "[")):
        parameters = json.loads(text)
        origin = {"kind": "inline"}
    else:
        path = Path(value).resolve()
        parameters = json.loads(path.read_text(encoding="utf-8"))
        origin = {"kind": "file", "path": str(path), "sha256": file_sha256(path)}
    if not isinstance(parameters, dict):
        raise ValueError("--params must contain a JSON object")
    # json.loads accepts NaN/Infinity by default, but the NDJSON transport must not.
    json.dumps(parameters, allow_nan=False)
    return parameters, origin


def artifact_state(path: Path) -> Optional[Tuple]:
    if not path.exists():
        return None
    if not path.is_file():
        raise ValueError(f"Expected an artifact file, not a directory: {path}")
    stat = path.stat()
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns


def run(args: argparse.Namespace) -> Dict[str, Any]:
    source = Path(args.input).resolve()
    output = Path(args.output).resolve()
    if source == output:
        raise ValueError('Output trajectory cannot overwrite the source dataset')
    data, metadata, warnings = read_archive(source)
    if not args.command and metadata.get('integrity', {}).get('hasDoppler') is False:
        raise ValueError('The reference adapter requires Doppler measurements')
    if args.calibration:
        with open(args.calibration, 'r', encoding='utf-8') as handle:
            override = json.load(handle)
        if not isinstance(override, dict):
            raise ValueError('Expected a nominal calibration object')
        calibration = clean_calibration(override.get('calibration', override))
        if not calibration:
            raise ValueError('Calibration override contains no recognized nominal calibration fields')
    else:
        calibration = clean_calibration(metadata.get('calibration', {}))
    if not calibration:
        config = metadata.get('recordingConfig', data).get('lidarConfig', {})
        if args.command:
            raise ValueError('This archive lacks nominal calibration. Supply --calibration nominal-calibration.json for a custom adapter.')
        calibration = clean_calibration({
            'scanPeriodSec': 1 / float(config.get('scanRateHz', 10)),
            'dopplerSignConvention': config.get('dopplerSignConvention', 'approaching_negative'),
        })
        warnings.append('Only scan period and Doppler sign available; reference translation estimator does not use IMU/extrinsics.')
    root = Path(args.exec_dir).resolve()
    bridge_server.EXEC_ROOT_DIR = str(root)
    command = args.command or 'python3 bridge/sample_external_slam.py'
    argv = bridge_server.validate_command_argv(command)
    working_dir = bridge_server.validate_working_dir(args.working_dir)
    parameters, parameters_source = load_parameters(getattr(args, 'params', None))
    report_path = output.with_suffix(output.suffix + '.run.json')
    partial = output.with_suffix(output.suffix + '.partial')
    artifact_paths = list(dict.fromkeys(
        (Path(working_dir) / value).resolve() for value in (getattr(args, 'artifact', None) or [])
    ))
    protected_paths = {source, output, partial, report_path}
    if parameters_source.get('path'):
        protected_paths.add(Path(parameters_source['path']))
    if any(path in protected_paths for path in artifact_paths):
        raise ValueError('Adapter artifact paths must differ from the input, parameters, trajectory and run report')
    artifact_before = {path: artifact_state(path) for path in artifact_paths}
    output.parent.mkdir(parents=True, exist_ok=True)
    worker = bridge_server.SubprocessAlgorithmWorker(argv, calibration, working_dir, parameters)
    count = 0
    t0 = time.perf_counter()
    try:
        with partial.open('w', encoding='utf-8') as handle:
            handle.write('# Estimated trajectory; no ground truth supplied to the adapter\n')
            handle.write('# timestamp tx ty tz qx qy qz qw\n')
            for frame in measurement_frames(data, calibration):
                response = clean_worker_response(worker.send_and_recv(frame))
                pose = response['pose']; p = pose['position']; q = pose['quaternion']
                row = [frame['timestamp'], p['x'], p['y'], p['z'], q['x'], q['y'], q['z'], q['w']]
                handle.write(' '.join(f'{value:.9f}' for value in row) + '\n')
                count += 1
        if artifact_paths:
            # A file-producing adapter must flush its outputs before acknowledging shutdown.
            # Do not rely on close()'s short cancellation timeout for a potentially large map.
            response = worker.send_and_recv({'cmd': 'shutdown', 'protocolVersion': 2})
            if response.get('ok') is not True:
                raise RuntimeError(f"Adapter failed to finalize artifacts: {response.get('error', response)}")
    finally:
        worker.close()
    artifacts = []
    for path in artifact_paths:
        after = artifact_state(path)
        if after is None:
            raise ValueError(f'Requested adapter artifact was not produced: {path}')
        if after == artifact_before[path]:
            raise ValueError(f'Requested adapter artifact was not updated by this run: {path}')
        artifacts.append({'path': str(path), 'bytes': path.stat().st_size, 'sha256': file_sha256(path)})
    partial.replace(output)
    report = {'schemaVersion': 'offline-run-v1', 'status': 'completed',
              'sourceFile': source.name, 'sourceFileSha256': file_sha256(source),
              'declaredDatasetHash': metadata.get('dataHash'), 'requestedFrames': len(data['frames']),
              'processedFrames': count, 'calibration': calibration, 'command': command,
              'workingDirectory': working_dir, 'parameters': parameters,
              'parametersSource': parameters_source, 'artifacts': artifacts,
              'elapsedSeconds': time.perf_counter() - t0, 'warnings': warnings,
              'estimateFile': output.name, 'estimateFileSha256': file_sha256(output)}
    report_path.write_text(json.dumps(report, indent=2, allow_nan=False) + '\n', encoding='utf-8')
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', required=True, help='Downloaded .fmcw4d.json archive')
    parser.add_argument('--output', required=True, help='Estimated TUM trajectory, e.g. outputs/reference.tum')
    parser.add_argument('--calibration', help='Optional SensorCalibration JSON, overriding archived nominal calibration')
    parser.add_argument('--command', help='NDJSON adapter command inside --exec-dir; default is the reference Doppler translation worker')
    parser.add_argument('--params', help='Adapter parameters: a JSON object or a path to a JSON object file')
    parser.add_argument('--artifact', action='append', default=[],
                        help='Expected adapter-produced file, relative to --working-dir; repeat for map/manifest files. Records actual paths, sizes and SHA-256; missing or unchanged files fail.')
    parser.add_argument('--exec-dir', default=str(Path(__file__).resolve().parents[1]))
    parser.add_argument('--working-dir', default='.', help='Working directory inside --exec-dir')
    args = parser.parse_args()
    try:
        report = run(args)
        print(json.dumps(report, indent=2, allow_nan=False))
        return 0
    except (Exception, KeyboardInterrupt) as exc:
        print(f'Offline run failed: {exc}. Any .partial file is incomplete.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
