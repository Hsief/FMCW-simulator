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
from typing import Any, Dict, Iterator, Tuple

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
    output.parent.mkdir(parents=True, exist_ok=True)
    partial = output.with_suffix(output.suffix + '.partial')
    worker = bridge_server.SubprocessAlgorithmWorker(argv, calibration, working_dir)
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
    finally:
        worker.close()
    partial.replace(output)
    report = {'schemaVersion': 'offline-run-v1', 'status': 'completed',
              'sourceFile': source.name, 'sourceFileSha256': file_sha256(source),
              'declaredDatasetHash': metadata.get('dataHash'), 'requestedFrames': len(data['frames']),
              'processedFrames': count, 'calibration': calibration, 'command': command,
              'elapsedSeconds': time.perf_counter() - t0, 'warnings': warnings,
              'estimateFile': output.name, 'estimateFileSha256': file_sha256(output)}
    report_path = output.with_suffix(output.suffix + '.run.json')
    report_path.write_text(json.dumps(report, indent=2, allow_nan=False) + '\n', encoding='utf-8')
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', required=True, help='Downloaded .fmcw4d.json archive')
    parser.add_argument('--output', required=True, help='Estimated TUM trajectory, e.g. outputs/reference.tum')
    parser.add_argument('--calibration', help='Optional SensorCalibration JSON, overriding archived nominal calibration')
    parser.add_argument('--command', help='NDJSON adapter command inside --exec-dir; default is the reference Doppler translation worker')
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
