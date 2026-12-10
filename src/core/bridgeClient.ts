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

import type { AlgorithmPluginEntry, ImuSample, LidarPoint, Pose6D, SensorCalibration } from './types';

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
    view.setUint32(off + 28, p.ring, true);
    const nsBig = p.timestampNs ? BigInt(p.timestampNs) : BigInt(Math.round(p.timestamp * 1e9));
    view.setBigInt64(off + 32, nsBig, true);
  }
  return buf;
}

export class LocalBridgeClient {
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

  async checkHealth(timeoutMs = 2000): Promise<{ ok: true; health: BridgeHealthResponse } | { ok: false; error: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        signal: controller.signal,
        headers: this.authHeaders(),
      });
      clearTimeout(timer);
      if (!res.ok) return { ok: false, error: `HTTP ${res.status} from ${this.baseUrl}` };
      const health = (await res.json()) as BridgeHealthResponse;
      return { ok: true, health };
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: `Local bridge unreachable (${this.baseUrl}): ${msg}. Run "python3 bridge/bridge_server.py" locally.`,
      };
    }
  }

  async registerAlgorithm(plugin: AlgorithmPluginEntry): Promise<{ ok: boolean; message: string }> {
    try {
      const res = await fetch(`${this.baseUrl}/algorithms/register`, {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(plugin),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return { ok: false, message: `HTTP ${res.status}${errText ? `: ${errText}` : ''}` };
      }
      const data = await res.json();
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
      const res = await fetch(`${this.baseUrl}/session/start`, {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ pluginId, calibration }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return { ok: false, error: `HTTP ${res.status}${errText ? `: ${errText}` : ''}` };
      }
      const data = await res.json();
      return { ok: true, sessionId: data.sessionId, mode: data.mode };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async stopExternalSession(sessionId: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(`${this.baseUrl}/session/${encodeURIComponent(sessionId)}/stop`, {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async processFrameBinary(
    sessionId: string,
    frameIndex: number,
    scan: LidarPoint[],
    imuSamples: ImuSample[]
  ): Promise<{ ok: boolean; pose?: Pose6D; runtimeMs?: number; error?: string }> {
    try {
      const bin = encodeLidarFrameBinary(frameIndex, scan);
      const res = await fetch(`${this.baseUrl}/session/${encodeURIComponent(sessionId)}/frame_bin`, {
        method: 'POST',
        headers: this.authHeaders({
          'Content-Type': 'application/octet-stream',
          'X-Frame-Index': String(frameIndex),
          'X-Imu-Count': String(imuSamples.length),
        }),
        body: bin,
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return { ok: false, error: `HTTP ${res.status}${errText ? `: ${errText}` : ''}` };
      }
      const data = await res.json();
      return { ok: true, pose: data.pose, runtimeMs: data.runtimeMs };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
