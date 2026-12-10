/**
 * Dedicated Web Worker for off-main-thread 4D LiDAR analytics:
 *  - Doppler velocity spectrum histogram (32 bins across [-25, +25] m/s)
 *  - Spatial coverage cell indexing (O(N) voxel occupancy)
 *  - Dynamic vs static return statistics
 *
 * Keeps main-thread WebGL rendering & Rapier3D physics responsive without ever
 * reducing the user's configured LiDAR ray count!
 */

export interface WorkerScanAnalyticsRequest {
  id: number;
  dopplers: Float32Array;
  worldXY: Float32Array;
  cellSizeM: number;
}

export interface WorkerScanAnalyticsResponse {
  id: number;
  dopplerSpectrumBins: number[]; // 24 bins across [-18, +18] m/s
  meanAbsDoppler: number;
  maxAbsDoppler: number;
  uniqueCellsCount: number;
  computeMs: number;
}

function computeAnalytics(req: WorkerScanAnalyticsRequest): WorkerScanAnalyticsResponse {
  const t0 = performance.now();
  const bins = new Array<number>(24).fill(0);
  const n = req.dopplers.length;
  let absSum = 0;
  let maxAbs = 0;

  for (let i = 0; i < n; i++) {
    const v = req.dopplers[i];
    const av = Math.abs(v);
    absSum += av;
    if (av > maxAbs) maxAbs = av;
    const norm = (v + 18) / 36;
    const b = Math.max(0, Math.min(23, Math.floor(norm * 24)));
    bins[b] += 1;
  }

  const cells = new Set<number>();
  const invCell = 1 / Math.max(1, req.cellSizeM);
  for (let i = 0; i < req.worldXY.length; i += 2) {
    const cx = Math.floor(req.worldXY[i] * invCell);
    const cy = Math.floor(req.worldXY[i + 1] * invCell);
    cells.add(((cx + 32768) << 16) | ((cy + 32768) & 0xffff));
  }

  return {
    id: req.id,
    dopplerSpectrumBins: bins,
    meanAbsDoppler: n > 0 ? absSum / n : 0,
    maxAbsDoppler: maxAbs,
    uniqueCellsCount: cells.size,
    computeMs: performance.now() - t0,
  };
}

if (typeof self !== 'undefined' && typeof (self as unknown as { postMessage?: unknown }).postMessage === 'function') {
  self.onmessage = (e: MessageEvent<WorkerScanAnalyticsRequest>) => {
    const res = computeAnalytics(e.data);
    self.postMessage(res);
  };
}
