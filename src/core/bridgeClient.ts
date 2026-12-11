/**
 * Local Research Bridge Client (REST + Binary ArrayBuffer Stream + Bearer Auth).
 *
 * Connects to a user-deployed local Python/C++/ROS2 bridge daemon (default http://127.0.0.1:8765)
 * running on Ubuntu, WSL2, or Docker.
 *
 * SECURITY & HONESTY GUARANTEES:
 * - Never fakes a connected state or simulates local GPU/WSL access from the browser preview.
 * - Requires an ephemeral Bearer token passed in memory (never stored in localStorage).
 * - Uses binary Little-Endian ArrayBuffer encoding for point clouds (preserving int64 nanosecond
 *   timestamps via BigInt64Array) instead of bloated JSON arrays.
 */

import type { AlgorithmPluginEntry, ImuSample, LidarPoint, Pose6D, SensorCalibration, Vec3 } from './types';

export interface BridgeFrameInput {
  frameIndex: number;
  timestamp: number;
  /** Actual interval since the previous frame; zero for the first frame of a new run. */
  dt: number;
  scan: LidarPoint[];
  imuSamples: ImuSample[];
}

export type BridgeFrameResult =
  | { ok: true; pose: Pose6D; velocityBody?: Vec3; inlierRatio?: number; runtimeMs: number; frameIndex: number; timestamp: number }
  | { ok: false; error: string };

function finiteVector(value: unknown, fields: string[]): boolean {
  return typeof value === 'object' && value !== null && fields.every((key) => Number.isFinite((value as Record<string, unknown>)[key]));
}

/** Reject malformed subprocess results instead of turning invalid output into a displayed trajectory. */
export function validateBridgePose(value: unknown): Pose6D {
  const pose = value as Pose6D | undefined;
  if (!pose || !finiteVector(pose.position, ['x', 'y', 'z']) || !finiteVector(pose.quaternion, ['x', 'y', 'z', 'w'])) {
    throw new Error('External algorithm returned a non-finite or incomplete pose');
  }
  const q = pose.quaternion;
  const norm = Math.hypot(q.x, q.y, q.z, q.w);
  if (Math.abs(norm - 1) > 1e-3) throw new Error(`External quaternion must have unit norm (got ${norm})`);
  return { position: { ...pose.position }, quaternion: { x: q.x / norm, y: q.y / norm, z: q.z / norm, w: q.w / norm } };
}

// Use the same measurement allowlist in both wire formats, even for widened objects.
function imuMeasurements(samples: ImuSample[]) {
  return samples.map((s) => ({
    timestamp: s.timestamp, timestampNs: s.timestampNs, sensorId: s.sensorId,
    accel: { x: s.accel.x, y: s.accel.y, z: s.accel.z },
    gyro: { x: s.gyro.x, y: s.gyro.y, z: s.gyro.z },
  }));
}

/** Binary v1 cloud + explicit metadata. Plain .fmcwbin files remain unchanged. */
export function encodeBridgeFrameEnvelope(frame: BridgeFrameInput): ArrayBuffer {
  const metadata = new TextEncoder().encode(JSON.stringify({
    protocolVersion: 2, timestamp: frame.timestamp, dt: frame.dt,
    imuSamples: imuMeasurements(frame.imuSamples),
    // v1 binary stores absolute point times; retain offsets and sensor IDs in the envelope.
    pointTimeOffsets: frame.scan.map((p) => p.timeOffset),
    pointSensorIds: frame.scan.map((p) => p.sensorId ?? 'fmcw_main'),
  }));
  const cloud = encodeLidarFrameBinary(frame.frameIndex, frame.scan);
  const envelope = new Uint8Array(4 + metadata.length + cloud.byteLength);
  new DataView(envelope.buffer).setUint32(0, metadata.length, true);
  envelope.set(metadata, 4);
  envelope.set(new Uint8Array(cloud), 4 + metadata.length);
  return envelope.buffer;
}

export interface BridgeHealthResponse {
  status: 'ok';
  platform: string;
  pythonVersion: string;
  ros2Available: boolean;
  gpuName: string | null;
  gpuVramMb: number | null;
  registeredAlgorithms: string[];
  dataRootDir: string;
  authRequired?: boolean;
}

export interface BridgeConnectionState {
  url: string;
  connected: boolean;
  checking: boolean;
  health: BridgeHealthResponse | null;
  lastError: string | null;
  lastCheckedAt: string | null;
}

/**
 * Pack a LiDAR frame into a compact binary buffer (40 bytes per point) preserving exact BigInt ns timestamps:
 * Header (16 bytes): [uint32 magic=0x464D4357 ('FMCW'), uint32 frameIndex, uint32 pointCount, uint32 flags]
 * Per-point (40 bytes):
 *   float32 x, y, z, intensity, doppler, rangeStd, dopplerStd (28 bytes)
 *   uint32 ring (4 bytes)
 *   int64 timestampNs (8 bytes)
 */
export function encodeLidarFrameBinary(frameIndex: number, scan: LidarPoint[]): ArrayBuffer {
  if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex > 0xffffffff) throw new Error('frameIndex must be uint32');
  const headerBytes = 16;
  const strideBytes = 40;
  const buf = new ArrayBuffer(headerBytes + scan.length * strideBytes);
  const view = new DataView(buf);
  view.setUint32(0, 0x464d4357, true);
  view.setUint32(4, frameIndex, true);
  view.setUint32(8, scan.length, true);
  view.setUint32(12, 1, true); // version 1

  for (let i = 0; i < scan.length; i++) {
    const p = scan[i];
    const off = headerBytes + i * strideBytes;
    view.setFloat32(off + 0, p.x, true);
    view.setFloat32(off + 4, p.y, true);
    view.setFloat32(off + 8, p.z, true);
    view.setFloat32(off + 12, p.intensity, true);
    view.setFloat32(off + 16, p.doppler, true);
    view.setFloat32(off + 20, p.rangeStd ?? 0.025, true);
    view.setFloat32(off + 24, p.dopplerStd ?? 0.04, true);
    if (!Number.isInteger(p.ring) || p.ring < 0 || p.ring > 0xffffffff) throw new Error(`Invalid ring at point ${i}`);
    view.setUint32(off + 28, p.ring, true);
    if (p.timestampNs !== undefined && !/^-?\d+$/.test(p.timestampNs)) throw new Error(`Invalid timestampNs at point ${i}`);
    const nsBig = p.timestampNs !== undefined ? BigInt(p.timestampNs) : BigInt(Math.round(p.timestamp * 1e9));
    if (BigInt.asIntN(64, nsBig) !== nsBig) throw new Error(`timestampNs exceeds signed int64 at point ${i}`);
    view.setBigInt64(off + 32, nsBig, true);
  }
  return buf;
}

export class LocalBridgeClient {
  private inFlight = new Set<string>();
  private lastTimestamp = new Map<string, number>();
  constructor(
    public baseUrl = 'http://127.0.0.1:8765',
    public bearerToken = ''
  ) {}

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    const h: Record<string, string> = { ...(extra ?? {}) };
    if (this.bearerToken.trim().length > 0) {
      h['Authorization'] = `Bearer ${this.bearerToken.trim()}`;
    }
    return h;
  }

  private async request(path: string, init: RequestInit, timeoutMs = 10000, signal?: AbortSignal): Promise<any> {
    const size = typeof init.body === 'string' && init.body.length > 4 * 1024 * 1024
      ? new Blob([init.body]).size
      : init.body instanceof ArrayBuffer ? init.body.byteLength : 0;
    if (size > 16 * 1024 * 1024) {
      throw new Error('Bridge request exceeds 16 MiB. Download the archive and use bridge/run_dataset.py for offline replay.');
    }
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timer = setTimeout(() => controller.abort(new Error('Local bridge request timed out')), timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, '')}${path}`, { ...init, signal: controller.signal });
      const body = await response.text();
      let data: any;
      try { data = JSON.parse(body); } catch { throw new Error(`Bridge returned invalid JSON (HTTP ${response.status})`); }
      if (!response.ok || data.ok === false) throw new Error(data.error || `Bridge HTTP ${response.status}`);
      return data;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  async checkHealth(timeoutMs = 2000): Promise<{ ok: true; health: BridgeHealthResponse } | { ok: false; error: string }> {
    try {
      const health = await this.request('/health', { headers: this.authHeaders() }, timeoutMs);
      if (health.status !== 'ok' || typeof health.platform !== 'string' ||
          typeof health.pythonVersion !== 'string' || typeof health.ros2Available !== 'boolean' ||
          (health.gpuName != null && typeof health.gpuName !== 'string') ||
          !Array.isArray(health.registeredAlgorithms) ||
          !health.registeredAlgorithms.every((id: unknown) => typeof id === 'string')) {
        throw new Error('Unexpected FMCW bridge health response');
      }
      return { ok: true, health };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: `Local bridge unreachable (${this.baseUrl}): ${msg}. Run "python3 bridge/bridge_server.py" locally.`,
      };
    }
  }

  async registerAlgorithm(plugin: AlgorithmPluginEntry): Promise<{ ok: boolean; message: string }> {
    try {
      const data = await this.request('/algorithms/register', {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(plugin),
      });
      return { ok: true, message: data.message ?? 'Registered on local bridge' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  async startExternalSession(
    pluginId: string,
    calibration: SensorCalibration
  ): Promise<{ ok: boolean; sessionId?: string; mode?: string; error?: string }> {
    try {
      const data = await this.request('/session/start', {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ pluginId, calibration }),
      });
      if (typeof data.sessionId !== 'string' || !data.sessionId) throw new Error('Bridge did not return a session ID');
      return { ok: true, sessionId: data.sessionId, mode: data.mode };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async stopExternalSession(sessionId: string): Promise<{ ok: boolean; error?: string }> {
    try {
      await this.request(`/session/${encodeURIComponent(sessionId)}/stop`, {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      this.lastTimestamp.delete(sessionId);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async processFrameBinary(
    sessionId: string,
    frameIndex: number,
    scan: LidarPoint[],
    imuSamples: ImuSample[],
    timing?: { timestamp: number; dt: number },
    signal?: AbortSignal
  ): Promise<BridgeFrameResult> {
    const timestamp = timing?.timestamp ?? scan[0]?.timestamp ?? 0;
    const previous = this.lastTimestamp.get(sessionId);
    return this.processFrame(sessionId, { frameIndex, timestamp, dt: timing?.dt ?? (previous === undefined ? 0 : timestamp - previous), scan, imuSamples }, signal, true);
  }

  /** One outstanding frame per session. JSON is useful for adapters; binary keeps float32/ns wire semantics. */
  async processFrame(sessionId: string, frame: BridgeFrameInput, signal?: AbortSignal, binary = false): Promise<BridgeFrameResult> {
    if (this.inFlight.has(sessionId)) return { ok: false, error: 'A frame is already in flight for this session' };
    this.inFlight.add(sessionId);
    try {
      const data = await this.request(`/session/${encodeURIComponent(sessionId)}/${binary ? 'frame_bin' : 'frame'}`, {
        method: 'POST',
        headers: this.authHeaders({
          'Content-Type': binary ? 'application/x-fmcw-frame-with-metadata' : 'application/json',
        }),
        body: binary ? encodeBridgeFrameEnvelope(frame) : JSON.stringify({
          protocolVersion: 2, frameIndex: frame.frameIndex, timestamp: frame.timestamp, dt: frame.dt,
          // Explicit construction excludes references/labels even if callers pass a wider frame object.
          points: frame.scan.map((p) => ({
            x: p.x, y: p.y, z: p.z, range: p.range, intensity: p.intensity, doppler: p.doppler,
            timestamp: p.timestamp, timestampNs: p.timestampNs, timeOffset: p.timeOffset,
            ring: p.ring, rangeStd: p.rangeStd, dopplerStd: p.dopplerStd, sensorId: p.sensorId,
          })),
          imuSamples: imuMeasurements(frame.imuSamples),
        }),
      }, 10000, signal);
      const pose = validateBridgePose(data.pose);
      if (data.frameIndex !== frame.frameIndex || data.timestamp !== frame.timestamp) throw new Error('Bridge response frame/time does not match the request');
      if (!Number.isFinite(data.runtimeMs) || data.runtimeMs < 0) throw new Error('Invalid bridge runtime');
      if (data.velocityBody !== undefined && !finiteVector(data.velocityBody, ['x', 'y', 'z'])) throw new Error('Invalid velocity returned by bridge');
      if (data.inlierRatio !== undefined && (!Number.isFinite(data.inlierRatio) || data.inlierRatio < 0 || data.inlierRatio > 1)) {
        throw new Error('Invalid inlier ratio returned by bridge');
      }
      this.lastTimestamp.set(sessionId, frame.timestamp);
      return { ok: true, pose, velocityBody: data.velocityBody, inlierRatio: data.inlierRatio, runtimeMs: data.runtimeMs, frameIndex: data.frameIndex, timestamp: data.timestamp };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      this.inFlight.delete(sessionId);
    }
  }
}
