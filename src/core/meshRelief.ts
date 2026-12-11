import { quatFromEulerZYX } from './math';
import type { Quat, TriMeshData, Vec3 } from './types';

type Relief = { footprint?: HTMLCanvasElement; canvas: HTMLCanvasElement; minX: number; maxY: number; width: number; height: number };
const reliefCache = new WeakMap<TriMeshData, { key: string; relief: Relief }>();
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
export function axes(q: Quat) {
  const { x, y, z, w } = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}

/** Rasterize the actual collision mesh once. A top-surface depth buffer handles
 * overhangs and roofs independently of triangle submission order. Finite
 * differences on this buffer provide relief shading and edges at real steps. */
export function meshRelief(mesh: TriMeshData, rotation: Vec3, floorPlan = false): Relief | null {
  const key = `${rotation.x},${rotation.y},${rotation.z},${floorPlan}`;
  const cached = reliefCache.get(mesh);
  if (cached?.key === key) return cached.relief;
  const { vertices: raw, indices } = mesh;
  if (!raw.length || indices.length < 3) return null;
  const v = new Float32Array(raw.length);
  const r = axes(quatFromEulerZYX(rotation.x, rotation.y, rotation.z));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, minZ = Infinity;
  for (let i = 0; i < raw.length; i += 3) {
    const x = raw[i], y = raw[i + 1], z = raw[i + 2];
    const X = v[i] = r[0] * x + r[1] * y + r[2] * z;
    const Y = v[i + 1] = r[3] * x + r[4] * y + r[5] * z;
    const Z = v[i + 2] = r[6] * x + r[7] * y + r[8] * z;
    minX = Math.min(minX, X); maxX = Math.max(maxX, X);
    minY = Math.min(minY, Y); maxY = Math.max(maxY, Y); minZ = Math.min(minZ, Z);
  }
  const width = maxX - minX, height = maxY - minY;
  if (!(width > 1e-5 && height > 1e-5 && Number.isFinite(width + height))) return null;
  const resolution = Math.min(18, 1080 / Math.max(width, height));
  const cols = Math.max(1, Math.ceil(width * resolution)), rows = Math.max(1, Math.ceil(height * resolution));
  const canvas = document.createElement('canvas');
  canvas.width = cols; canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const depth = new Float32Array(cols * rows).fill(-Infinity);
  for (let i = 0; i < v.length; i += 3) {
    v[i] = (v[i] - minX) * cols / width;
    v[i + 1] = (maxY - v[i + 1]) * rows / height;
  }
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    // Cut away roofs and overhead fixtures in the driving map. Only
    // the display uses this section. Full-height geometry stays in the BVH.
    if (floorPlan && Math.min(v[a+2], v[b+2], v[c+2]) > 2.55) continue;
    const ax = v[a], ay = v[a + 1], bx = v[b], by = v[b + 1], cx = v[c], cy = v[c + 1];
    const dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-5) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(cols - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(rows - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    const az = v[a + 2], dz = v[b + 2] - az, fz = v[c + 2] - az;
    const du = ey / det, dv = -dy / det;
    for (let y = y0; y <= y1; y++) {
      let u = ((x0 + 0.5 - ax) * ey - (y + 0.5 - ay) * ex) / det;
      let f = ((y + 0.5 - ay) * dx - (x0 + 0.5 - ax) * dy) / det;
      for (let x = x0, i = y * cols + x0; x <= x1; x++, i++, u += du, f += dv) {
        if (u < -1e-6 || f < -1e-6 || u + f > 1.000001) continue;
        const z = az + u * dz + f * fz;
        if (z > depth[i]) depth[i] = z;
      }
    }
  }
  const image = ctx.createImageData(cols, rows);
  const pixels = image.data;
  const footprint = floorPlan ? document.createElement('canvas') : undefined;
  const mask = footprint ? ctx.createImageData(cols, rows) : undefined;
  for (let i = 0; i < depth.length; i++) {
    const z = depth[i];
    if (!Number.isFinite(z)) continue;
    const left = i % cols && Number.isFinite(depth[i - 1]) ? depth[i - 1] : z;
    const above = Number.isFinite(depth[i - cols]) ? depth[i - cols] : z;
    const shadow = depth[i - 4 * cols - 3] > z + 0.55 ? 11 : 0;
    const lift = clamp(z - minZ, 0, 22);
    const shade = clamp((2 * z - left - above) * resolution * 3.5, -23, 27) - shadow;
    const level = 19 + 21 * Math.min(1, lift * 0.3) + 0.78 * lift + shade;
    if (mask && z > 0.065) mask.data[4*i+3] = 255;
    const obstacle = floorPlan && z > 0.065 ? 45 : 0;
    pixels[4 * i] = level * 0.9 + obstacle * .72;
    pixels[4 * i + 1] = level * 1.16 + 7 + obstacle;
    pixels[4 * i + 2] = level * 1.26 + 14 + obstacle;
    pixels[4 * i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  if (footprint && mask) {
    footprint.width = cols;
    footprint.height = rows;
    footprint.getContext('2d')!.putImageData(mask, 0, 0);
  }
  const relief = { canvas, footprint, minX, maxY, width, height };
  reliefCache.set(mesh, { key, relief });
  return relief;
}
