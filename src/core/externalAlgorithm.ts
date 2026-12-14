import { LocalBridgeClient, validateBridgePose } from './bridgeClient';
import { isBridgeAlgorithm, parseAlgorithmParameters } from './algorithmRegistry';
import type { AlgorithmPluginEntry, ManagedDataset, Pose6D, SensorCalibration, Vec3 } from './types';

export interface ExternalTrajectoryPoint {
  timestamp: number;
  pose: Pose6D;
  frameIndex?: number;
  velocityBody?: Vec3;
  runtimeMs?: number;
}

export interface ExternalDatasetRun {
  schemaVersion: 'external-run-v1';
  datasetId: string;
  datasetHash: string;
  pluginId: string;
  pluginName: string;
  pluginVersion: string;
  command: string;
  parameters: Record<string, unknown>;
  calibration: SensorCalibration;
  requestedFrames: number;
  processedFrames: number;
  status: 'completed' | 'cancelled';
  startedAt: string;
  finishedAt: string;
  trajectory: ExternalTrajectoryPoint[];
  warnings: string[];
}

export interface ExternalRunOptions {
  signal?: AbortSignal;
  onProgress?: (processed: number, total: number) => void;
  onFrame?: (point: ExternalTrajectoryPoint) => void;
}

/** Run the selected archived sequence, never the rolling viewport buffer. */
export async function runExternalDataset(
  client: LocalBridgeClient,
  plugin: AlgorithmPluginEntry,
  dataset: ManagedDataset,
  calibration: SensorCalibration,
  options: ExternalRunOptions = {},
): Promise<ExternalDatasetRun> {
  if (!isBridgeAlgorithm(plugin)) throw new Error('Select an implemented NDJSON adapter; offline ROS runners must use their documented local command');
  const parameters = parseAlgorithmParameters(plugin.customParamsJson ?? '{}');
  if (!dataset.frames.length || dataset.frames.length !== dataset.frameCount) throw new Error('The selected dataset does not contain its complete declared sequence');
  if (plugin.capabilities.usesDoppler && !dataset.integrity.hasDoppler) throw new Error('This adapter requires recorded Doppler measurements');
  // The initial observation has no preceding integration interval; an empty initial packet is valid.
  if (plugin.capabilities.usesImu && (!dataset.integrity.hasImu || dataset.frames.some((f, i) => i > 0 && f.imuSamples.length === 0))) {
    throw new Error('This adapter requires IMU samples in each noninitial frame interval');
  }
  for (let i = 0; i < dataset.frames.length; i++) {
    const f = dataset.frames[i];
    if (!Number.isFinite(f.timestamp) || (i > 0 && f.timestamp <= dataset.frames[i - 1].timestamp)) {
      throw new Error(`Dataset frame ${i} has a non-finite or non-increasing timestamp`);
    }
  }
  if (options.signal?.aborted) throw new Error('External run cancelled before start');
  const registered = await client.registerAlgorithm(plugin);
  if (!registered.ok) throw new Error(registered.message);
  if (options.signal?.aborted) throw new Error('External run cancelled before worker launch');
  const started = await client.startExternalSession(plugin.id, calibration);
  if (!started.ok || !started.sessionId) throw new Error(started.error ?? 'Cannot start external worker');
  const run: ExternalDatasetRun = {
    schemaVersion: 'external-run-v1', datasetId: dataset.id, datasetHash: dataset.dataHash,
    pluginId: plugin.id, pluginName: plugin.name, pluginVersion: plugin.version,
    command: plugin.command!, parameters,
    calibration, requestedFrames: dataset.frames.length, processedFrames: 0, status: 'completed',
    startedAt: new Date().toISOString(), finishedAt: '', trajectory: [], warnings: [],
  };
  try {
    // Await each result before sending the next frame: bounded memory and explicit backpressure.
    for (let i = 0; i < dataset.frames.length; i++) {
      if (options.signal?.aborted) { run.status = 'cancelled'; break; }
      const f = dataset.frames[i];
      const response = await client.processFrame(started.sessionId, {
        frameIndex: f.frameIndex, timestamp: f.timestamp,
        dt: i === 0 ? 0 : f.timestamp - dataset.frames[i - 1].timestamp,
        scan: f.points, imuSamples: f.imuSamples,
      }, options.signal);
      if (!response.ok) {
        if (options.signal?.aborted) { run.status = 'cancelled'; break; }
        throw new Error(`External frame ${f.frameIndex} failed: ${response.error}`);
      }
      const point: ExternalTrajectoryPoint = {
        timestamp: f.timestamp, frameIndex: f.frameIndex, pose: response.pose,
        velocityBody: response.velocityBody, runtimeMs: response.runtimeMs,
      };
      run.trajectory.push(point);
      run.processedFrames++;
      options.onFrame?.(point);
      options.onProgress?.(run.processedFrames, run.requestedFrames);
    }
  } finally {
    // Stop deliberately does not inherit the aborted frame request's signal.
    const stopped = await client.stopExternalSession(started.sessionId);
    if (!stopped.ok) run.warnings.push(`Session cleanup response: ${stopped.error}`);
    run.finishedAt = new Date().toISOString();
  }
  return run;
}

export function externalTrajectoryToTum(trajectory: ExternalTrajectoryPoint[], label = 'External estimate'): string {
  const lines = [`# ${label.replace(/[\r\n]/g, ' ')}`, '# timestamp tx ty tz qx qy qz qw'];
  for (const row of trajectory) {
    const pose = validateBridgePose(row.pose);
    const p = pose.position; const q = pose.quaternion;
    lines.push([row.timestamp, p.x, p.y, p.z, q.x, q.y, q.z, q.w].map((v) => v.toFixed(9)).join(' '));
  }
  return lines.join('\n') + '\n';
}

/** Import estimates only. No index-based association or overwriting of reference poses. */
export function parseExternalTum(text: string): ExternalTrajectoryPoint[] {
  const rows: ExternalTrajectoryPoint[] = [];
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const tokens = line.split(/\s+/);
    if (tokens.length !== 8) throw new Error(`TUM line ${index + 1}: expected exactly 8 columns`);
    const values = tokens.map(Number);
    if (values.some((v) => !Number.isFinite(v))) throw new Error(`TUM line ${index + 1}: non-finite value`);
    const [timestamp, x, y, z, qx, qy, qz, qw] = values;
    if (rows.length && timestamp <= rows[rows.length - 1].timestamp) throw new Error(`TUM line ${index + 1}: timestamps must strictly increase`);
    let pose: Pose6D;
    try { pose = validateBridgePose({ position: { x, y, z }, quaternion: { x: qx, y: qy, z: qz, w: qw } }); }
    catch (error) { throw new Error(`TUM line ${index + 1}: ${(error as Error).message}`); }
    rows.push({ timestamp, pose });
  }
  if (!rows.length) throw new Error('The TUM file contains no trajectory samples');
  return rows;
}

/** Timestamp-nearest, one-to-one overlay association. The pose and its original estimate
 * timestamp are retained; frameIndex identifies the matched dataset observation.
 * Candidate pairs are ranked by absolute time difference, with stable tie-breaking.
 * No spatial transformation, reference-pose correction, or ground-truth substitution.
 */
export function associateExternalTrajectory(
  trajectory: readonly ExternalTrajectoryPoint[], dataset: Pick<ManagedDataset, 'frames'>,
  maxTimeDifferenceSec = 0.02,
): { matched: ExternalTrajectoryPoint[]; unmatchedCount: number; maxTimeDifferenceSec: number } {
  if (!Number.isFinite(maxTimeDifferenceSec) || maxTimeDifferenceSec < 0) {
    throw new Error('Timestamp matching tolerance must be finite and non-negative');
  }
  const frames = dataset.frames.map((f, index) => ({ timestamp: f.timestamp, frameIndex: f.frameIndex, index }));
  frames.sort((a, b) => a.timestamp - b.timestamp || a.index - b.index);
  if (frames.some((f, i) => !Number.isFinite(f.timestamp) || (i > 0 && frames[i - 1].timestamp === f.timestamp))) {
    throw new Error('Dataset frame times must be finite and unique for external trajectory association');
  }
  const estimates = trajectory.map((point, index) => ({ point, index }));
  estimates.sort((a, b) => a.point.timestamp - b.point.timestamp || a.index - b.index);
  const candidates: Array<{ estimate: number; frame: number; offset: number }> = [];
  let first = 0;
  for (let i = 0; i < estimates.length; i++) {
    const stamp = estimates[i].point.timestamp;
    if (!Number.isFinite(stamp)) throw new Error('External estimate timestamp must be finite');
    const slack = 4 * Number.EPSILON * Math.max(1, Math.abs(stamp));
    while (first < frames.length && frames[first].timestamp < stamp - maxTimeDifferenceSec - slack) first++;
    for (let j = first; j < frames.length && frames[j].timestamp <= stamp + maxTimeDifferenceSec + slack; j++) {
      const offset = Math.abs(frames[j].timestamp - stamp);
      if (offset <= maxTimeDifferenceSec + slack) candidates.push({ estimate: i, frame: j, offset });
    }
  }
  candidates.sort((a, b) => a.offset - b.offset || a.estimate - b.estimate || a.frame - b.frame);
  const takenFrames = new Set<number>();
  const takenEstimates = new Set<number>();
  const matched: ExternalTrajectoryPoint[] = [];
  let largestOffset = 0;
  for (const c of candidates) {
    if (takenFrames.has(c.frame) || takenEstimates.has(c.estimate)) continue;
    takenFrames.add(c.frame); takenEstimates.add(c.estimate);
    largestOffset = Math.max(largestOffset, c.offset);
    matched.push({ ...estimates[c.estimate].point, frameIndex: frames[c.frame].frameIndex });
  }
  if (!matched.length) throw new Error(`No trajectory timestamps match the selected dataset within ${maxTimeDifferenceSec} s`);
  matched.sort((a, b) => a.timestamp - b.timestamp);
  return { matched, unmatchedCount: trajectory.length - matched.length, maxTimeDifferenceSec: largestOffset };
}
