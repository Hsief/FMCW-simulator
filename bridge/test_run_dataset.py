"""Verify parameter delivery and real file finalization, without claiming SLAM accuracy."""

import argparse
import hashlib
import json
from pathlib import Path
import tempfile
import textwrap
import unittest

import run_dataset


WORKER = textwrap.dedent('''\
    import json
    from pathlib import Path
    import sys
    parameters = {}
    for line in sys.stdin:
        request = json.loads(line)
        if request['cmd'] == 'init':
            parameters = request['parameters']
            reply = {'ok': True}
        elif request['cmd'] == 'frame':
            reply = {'ok': True, 'pose': {
                'position': {'x': parameters['scale'] * request['timestamp'], 'y': 0, 'z': 0},
                'quaternion': {'x': 0, 'y': 0, 'z': 0, 'w': 1}}}
        elif request['cmd'] == 'shutdown':
            if not parameters.get('omit_files'):
                target = Path(parameters['output_map'])
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text('ply\\nformat ascii 1.0\\nelement vertex 1\\nproperty float x\\nproperty float y\\nproperty float z\\nend_header\\n0 0 0\\n')
                Path(parameters['output_manifest']).write_text(json.dumps({'receivedParameters': parameters}))
            print(json.dumps({'ok': True}), flush=True)
            break
        else:
            reply = {'ok': False, 'error': 'Unknown command'}
        print(json.dumps(reply), flush=True)
''')


class DatasetRunTest(unittest.TestCase):
    def prepare(self, directory, parameters):
        root = Path(directory)
        (root / 'worker.py').write_text(WORKER)
        source = root / 'input.json'
        source.write_text(json.dumps({
            'format': 'fmcw-sim-dataset', 'schemaVersion': 2,
            'metadata': {'frameCount': 2, 'totalPoints': 0,
                         'calibration': {'scanPeriodSec': 0.125, 'dopplerSignConvention': 'approaching_negative'}},
            'frames': [{'frameIndex': i, 'timestamp': i * .125, 'points': [], 'imuSamples': []} for i in range(2)],
        }))
        parameter_file = root / 'parameters.json'
        parameter_file.write_text(json.dumps(parameters))
        return argparse.Namespace(input=str(source), output=str(root / 'estimated.tum'),
                                  calibration=None, command='python3 worker.py', exec_dir=str(root), working_dir='.',
                                  params=str(parameter_file), artifact=['outputs/map.ply', 'outputs/map.ply.run.json'])

    def test_parameters_reach_real_worker_and_shutdown_files_are_hashed(self):
        with tempfile.TemporaryDirectory() as directory:
            parameters = {'scale': 7.5, 'output_map': 'outputs/map.ply',
                          'output_manifest': 'outputs/map.ply.run.json', 'config': {'threshold': .25}}
            args = self.prepare(directory, parameters)
            report = run_dataset.run(args)
            self.assertEqual(report['parameters'], parameters)
            self.assertEqual(report['parametersSource']['sha256'], hashlib.sha256(Path(args.params).read_bytes()).hexdigest())
            self.assertEqual(report['processedFrames'], 2)
            lines = [line for line in Path(args.output).read_text().splitlines() if not line.startswith('#')]
            self.assertEqual(float(lines[1].split()[1]), .9375)
            self.assertEqual(len(report['artifacts']), 2)
            for artifact in report['artifacts']:
                contents = Path(artifact['path']).read_bytes()
                self.assertEqual(artifact['bytes'], len(contents))
                self.assertEqual(artifact['sha256'], hashlib.sha256(contents).hexdigest())
            manifest = json.loads((Path(directory) / 'outputs/map.ply.run.json').read_text())
            self.assertEqual(manifest['receivedParameters'], parameters)

    def test_missing_or_stale_map_cannot_produce_a_completed_report(self):
        for stale in (False, True):
            with self.subTest(stale=stale), tempfile.TemporaryDirectory() as directory:
                args = self.prepare(directory, {'scale': 1, 'omit_files': True})
                args.artifact = ['outputs/map.ply']
                if stale:
                    path = Path(directory) / 'outputs/map.ply'
                    path.parent.mkdir()
                    path.write_text('old map from an earlier run')
                with self.assertRaisesRegex(ValueError, 'not updated' if stale else 'not produced'):
                    run_dataset.run(args)
                self.assertFalse(Path(args.output).exists())
                self.assertFalse(Path(args.output + '.run.json').exists())
                self.assertTrue(Path(args.output + '.partial').is_file())

    def test_parameter_object_is_validated_before_launch(self):
        self.assertEqual(run_dataset.load_parameters('{"config":{"scale":0.4}}')[0], {'config': {'scale': .4}})
        self.assertEqual(run_dataset.load_parameters(None)[0], {})
        with self.assertRaisesRegex(ValueError, 'JSON object'):
            run_dataset.load_parameters('[]')
        with self.assertRaises(ValueError):
            run_dataset.load_parameters('{"scale": NaN}')


if __name__ == '__main__':
    unittest.main()
