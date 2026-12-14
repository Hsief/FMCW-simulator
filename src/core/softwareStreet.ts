import * as THREE from 'three';

/** A CPU-only fallback for viewers without WebGL 2. Renders actual authored
 * faces, base colors and texture coordinates, never a picture of the street.
 * The sensor and physics pipelines are independent of these preview pixels. */
interface Pixels { w: number; h: number; rgba: Uint8ClampedArray | Uint8Array; version: number }
interface Vertex { x: number; y: number; d: number; u: number; v: number; r: number; g: number; b: number }
const textureCache = new WeakMap<THREE.Texture, Pixels>();
type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const colorCache = new WeakMap<Attribute, { rgb: Float32Array; version: number }>();
const near = 0.18;
const stride = 8;

// Match the existing sRGB material and canvas factors. Decode normalized
// integer attributes through getX/Y/Z once, not in every projected frame.
function displayColors(color: Attribute) {
  const version = 'data' in color ? color.data.version : color.version;
  const known = colorCache.get(color);
  if (known?.version === version) return known.rgb;
  const rgb = new Float32Array(color.count * 3);
  const tint = new THREE.Color();
  for (let i = 0; i < color.count; i++) {
    tint.setRGB(color.getX(i), color.getY(i), color.getZ(i)).convertLinearToSRGB().toArray(rgb, 3*i);
  }
  colorCache.set(color, { rgb, version });
  return rgb;
}

const srgbBytes = Uint8ClampedArray.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return 255 * (c <= .0031308 ? 12.92*c : 1.055*c**(1/2.4) - .055);
});

function texturePixels(texture: THREE.Texture | null): Pixels | undefined {
  if (!texture?.image) return;
  const known = textureCache.get(texture);
  const { version } = texture;
  if (known?.version === version) return known;
  if ((texture as THREE.DataTexture).isDataTexture) {
    // DataTexture.image is a typed array descriptor, never a CanvasImageSource.
    const { width: w, height: h, data } = (texture as THREE.DataTexture).image;
    if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray)
      || texture.format !== THREE.RGBAFormat || data.length !== 4*w*h) return;
    const rgba = texture.colorSpace === THREE.SRGBColorSpace ? data
      : data.map((v,i) => (i & 3) === 3 ? v : srgbBytes[v]);
    const result = { w, h, rgba, version };
    textureCache.set(texture, result);
    return result;
  }
  const surface = document.createElement('canvas');
  const source = texture.image as ImageBitmap | HTMLImageElement | HTMLCanvasElement;
  const w = surface.width = source.width;
  const h = surface.height = source.height;
  if (!w || !h) return;
  const ctx = surface.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  try {
    ctx.drawImage(source, 0, 0);
    const result = { w, h, rgba: ctx.getImageData(0, 0, w, h).data, version };
    textureCache.set(texture, result);
    return result;
  } catch { return; }
}

const vtx = (): Vertex => ({ x: 0, y: 0, d: 1, u: 0, v: 0, r: 1, g: 1, b: 1 });
function intersection(a: Vertex, b: Vertex): Vertex {
  const t = (near - a.d) / (b.d - a.d);
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), d: near,
    u: a.u + t * (b.u - a.u), v: a.v + t * (b.v - a.v),
    r: a.r + t * (b.r - a.r), g: a.g + t * (b.g - a.g), b: a.b + t * (b.b - a.b) };
}

/** Rasterize indexed triangles with near clipping, reciprocal-depth testing
 * and perspective-correct texture interpolation. This deliberately omits PBR,
 * reflections, dynamic shadows and normal maps on the software path. */
export class StreetRasterizer {
  readonly pixels: ImageData;
  readonly depth: Float32Array;
  readonly focal: number;
  private readonly view = new THREE.Matrix4();
  private readonly frustum = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();
  private readonly temp = new THREE.Matrix4();
  private readonly white = new THREE.Color(0xffffff);
  private readonly sun = new THREE.Vector3(-0.45, -0.47, 0.76).normalize();
  private projected = new Float32Array(0);
  private mode: 'day' | 'dusk' | 'night' = 'day';
  private tint = [1, 1, 1];
  constructor(readonly width: number, readonly height: number) {
    this.pixels = new ImageData(width, height);
    this.depth = new Float32Array(width * height);
    this.focal = height * .85;
    const x = width * near / (2 * this.focal), y = height * near / (2 * this.focal);
    this.projection.makePerspective(-x, x, y, -y, near, 2400);
  }

  begin(eye: THREE.Vector3, target: THREE.Vector3, light: 'day' | 'dusk' | 'night') {
    this.mode = light;
    this.tint = light === 'night' ? [.36, .46, .66] : light === 'dusk' ? [1.08, .80, .65] : [1.06, 1.04, 1.02];
    const view = new THREE.Matrix4().lookAt(eye, target, new THREE.Vector3(0, 0, 1));
    this.view.copy(view.setPosition(eye).invert());
    this.frustum.setFromProjectionMatrix(this.temp.multiplyMatrices(this.projection, this.view));
    this.depth.fill(0);
    const buf = this.pixels.data;
    for (let y = 0; y < this.height; y++) {
      const t = Math.min(1, y * 1.75 / this.height);
      const r = (84 + 148 * t) * this.tint[0], g = (157 + 82 * t) * this.tint[1], b = (220 + 28 * t) * this.tint[2];
      for (let i = y * this.width * 4, end = i + this.width * 4; i < end; i += 4) {
        buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
      }
    }
  }

  project(point: THREE.Vector3, checkVisibility = false) {
    point.applyMatrix4(this.view);
    if (point.z >= -near) return null;
    const x = this.width / 2 - this.focal * point.x / point.z;
    const y = this.height / 2 + this.focal * point.y / point.z;
    if (checkVisibility && x >= 0 && x < this.width && y >= 0 && y < this.height) {
      const depth = this.depth[Math.floor(y)*this.width + Math.floor(x)];
      if (depth > 0 && -point.z > 1/depth + .25) return null;
    }
    return { x, y };
  }

  draw(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const a = vtx(), b = vtx(), c = vtx();
    root.traverseVisible((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || (mesh.frustumCulled && !this.frustum.intersectsObject(mesh))) return;
      const geo = mesh.geometry;
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
      if (!mat || !mat.visible || mat.opacity < .12) return;
      const pos = geo.getAttribute('position'), uv = geo.getAttribute('uv'), norm = geo.getAttribute('normal');
      if (!pos) return;
      const idx = geo.getIndex();
      const m = this.temp.multiplyMatrices(this.view, mesh.matrixWorld).elements;
      const normal = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld).elements;
      const sun = this.sun;
      const lx = normal[0] * sun.x + normal[1] * sun.y + normal[2] * sun.z;
      const ly = normal[3] * sun.x + normal[4] * sun.y + normal[5] * sun.z;
      const lz = normal[6] * sun.x + normal[7] * sun.y + normal[8] * sun.z;
      const tex = texturePixels(mat.map);
      const colors = mat.vertexColors && geo.attributes.color ? displayColors(geo.attributes.color) : undefined;
      const factor = (mat.color ?? this.white).clone().convertLinearToSRGB();
      const count = pos.count;
      if (this.projected.length < count * stride) this.projected = new Float32Array(count * stride);
      const arr = this.projected;
      for (let i = 0, p = 0; i < count; i++, p += stride) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        arr[p] = x * m[0] + y * m[4] + z * m[8] + m[12];
        arr[p+1] = x * m[1] + y * m[5] + z * m[9] + m[13];
        arr[p+2] = -(x * m[2] + y * m[6] + z * m[10] + m[14]);
        arr[p+3] = uv ? uv.getX(i) : 0;
        arr[p+4] = uv ? (mat.map?.flipY ? 1 - uv.getY(i) : uv.getY(i)) : 0;
        const l = norm ? .73 + .58 * Math.max(0, norm.getX(i) * lx + norm.getY(i) * ly + norm.getZ(i) * lz) : .93;
        arr[p+5] = colors ? l*colors[3*i] : l;
        arr[p+6] = colors ? l*colors[3*i+1] : l;
        arr[p+7] = colors ? l*colors[3*i+2] : l;
      }
      const read = (v: Vertex, i: number) => {
        v.x = arr[i]; v.y = arr[i+1]; v.d = arr[i+2]; v.u = arr[i+3]; v.v = arr[i+4];
        v.r = arr[i+5]; v.g = arr[i+6]; v.b = arr[i+7];
      };
      const n = idx?.count ?? count;
      const hw = this.width * .5 / this.focal, hh = this.height * .5 / this.focal;
      for (let i = 0; i + 2 < n; i += 3) {
        const ai = stride * (idx ? idx.getX(i) : i), bi = stride * (idx ? idx.getX(i+1) : i+1), ci = stride * (idx ? idx.getX(i+2) : i+2);
        const ad = arr[ai+2], bd = arr[bi+2], cd = arr[ci+2];
        if (ad < near && bd < near && cd < near) continue;
        if ((arr[ai] < -hw*ad && arr[bi] < -hw*bd && arr[ci] < -hw*cd) ||
            (arr[ai] > hw*ad && arr[bi] > hw*bd && arr[ci] > hw*cd) ||
            (arr[ai+1] < -hh*ad && arr[bi+1] < -hh*bd && arr[ci+1] < -hh*cd) ||
            (arr[ai+1] > hh*ad && arr[bi+1] > hh*bd && arr[ci+1] > hh*cd)) continue;
        read(a, ai); read(b, bi); read(c, ci);
        if (ad >= near && bd >= near && cd >= near) {
          this.triangle(a, b, c, tex, factor, mat.alphaTest);
        } else {
          let prior = c;
          const visible: Vertex[] = [];
          for (const v of [a, b, c]) {
            if ((prior.d < near) !== (v.d < near)) visible.push(intersection(prior, v));
            if (v.d >= near) visible.push(v);
            prior = v;
          }
          for (let j = 2; j < visible.length; j++) this.triangle(visible[0], visible[j-1], visible[j], tex, factor, mat.alphaTest);
        }
      }
    });
  }

  private triangle(a: Vertex, b: Vertex, c: Vertex, tex: Pixels | undefined, color: THREE.Color, alpha: number) {
    const w = this.width, h = this.height, f = this.focal;
    const za = 1/a.d, zb = 1/b.d, zc = 1/c.d;
    const ax = w*.5 + a.x*f*za, ay = h*.5 - a.y*f*za;
    const bx = w*.5 + b.x*f*zb, by = h*.5 - b.y*f*zb;
    const cx = w*.5 + c.x*f*zc, cy = h*.5 - c.y*f*zc;
    const minX = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)), maxX = Math.min(w-1, Math.floor(Math.max(ax, bx, cx) - .5));
    const minY = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), maxY = Math.min(h-1, Math.floor(Math.max(ay, by, cy) - .5));
    if (minX > maxX || minY > maxY) return;
    const area = (by-cy)*(ax-cx) + (cx-bx)*(ay-cy);
    if (Math.abs(area) < .05) return;
    const ix = (by-cy)/area, iy = (cx-bx)/area, jx = (cy-ay)/area, jy = (ax-cx)/area;
    const z = this.depth, buf = this.pixels.data, tint = this.tint;
    const r = color.r*tint[0], g = color.g*tint[1], bFactor = color.b*tint[2];
    for (let y = minY; y <= maxY; y++) {
      let aa = ix*(minX+.5-cx)+iy*(y+.5-cy), bb = jx*(minX+.5-cx)+jy*(y+.5-cy);
      let p = y*w + minX;
      for (let x = minX; x <= maxX; x++, p++, aa+=ix, bb+=jx) {
        if (aa < 0 || bb < 0 || aa+bb > 1) continue;
        const a0 = aa*za, a1 = bb*zb, a2 = (1-aa-bb)*zc, depth = a0+a1+a2;
        if (depth <= z[p]) continue;
        const d = 1/depth;
        let red = 255, green = 255, blue = 255;
        if (tex) {
          const u = (a0*a.u + a1*b.u + a2*c.u)*d, v = (a0*a.v + a1*b.v + a2*c.v)*d;
          const off = 4 * (Math.floor((v-Math.floor(v))*tex.h)*tex.w + Math.floor((u-Math.floor(u))*tex.w));
          if (tex.rgba[off+3] < alpha*255) continue;
          red = tex.rgba[off]; green = tex.rgba[off+1]; blue = tex.rgba[off+2];
        }
        const haze = Math.min(.35, d*.0017);
        const k = d*(1-haze);
        buf[p*4] = red*r*(a0*a.r + a1*b.r + a2*c.r)*k + 177*haze*tint[0];
        buf[p*4+1] = green*g*(a0*a.g + a1*b.g + a2*c.g)*k + 202*haze*tint[1];
        buf[p*4+2] = blue*bFactor*(a0*a.b + a1*b.b + a2*c.b)*k + 224*haze*tint[2];
        z[p] = depth;
      }
    }
  }
}
