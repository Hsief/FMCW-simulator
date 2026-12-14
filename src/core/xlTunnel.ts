import type { District } from './xlDistrict';

// Four kilometres of continuous pavement (supplied by District). The shell
// is a polygonal, extruded ellipse; the facets are the actual scan surfaces.
// Coordinates are in metres. No sector teleports or repeated world origins.
const lining = 0xb1b7b5, trim = 0xdbded8, steel = 0x435662, zinc = 0x92a5ae;
const ink = 0x1a2c36, amber = 0xffb32c, red = 0xd44332, white = 0xf0f5ef;
const light = 0xd4f7ff, glass = 0x2a5667;
const bores = [
  { start: -1800, end: -850, color: 0x097b80 },
  { start: -700, end: 700, color: 0xbc651f },
  { start: 850, end: 1800, color: 0x34639b },
];
const sides = [-1, 1];

function vault(d: District, x: number, length: number, rib = false) {
  for (let i = -6; i <= 6; ++i) {
    const a = Math.PI * (i - .5) / 13, b = Math.PI * (i + .5) / 13;
    const y0 = 7.2 * Math.sin(a), y1 = 7.2 * Math.sin(b);
    const z0 = 3.3 + 5.4 * Math.cos(a), z1 = 3.3 + 5.4 * Math.cos(b);
    const angle = Math.atan2(z1 - z0, y1 - y0);
    // Extra length closes the outside mitres. Keep the inner face of the
    // central facet at exactly z = 3.3 + 5.4 cos(pi/26).
    const offset = rib ? -.085 : .28;
    d.box(rib ? steel : lining, x, (y0 + y1) / 2 - Math.sin(angle) * offset,
      (z0 + z1) / 2 + Math.cos(angle) * offset, length,
      Math.hypot(y1 - y0, z1 - z0) + (rib ? .06 : .24),
      rib ? .21 : .56, rib ? 'metal' : 'stone', 0, angle);
  }
}

// Relief numerals, legible from both approaches. The number identifies the
// bore from west to east, independent of travel direction.
function portal(d: District, x: number, outward: number, bore: number, color: number) {
  vault(d, x, 1.1, true);
  d.box(steel, x, 0, 8.8, 1.25, 19, 3.2, 'metal');
  d.box(trim, x, 0, 10.52, 1.54, 19.4, .25, 'stone');
  d.box(color, x + outward * .685, 0, 8.65, .15, 13.6, 2.65);
  d.box(light, x, 0, 7.13, 1.32, 10, .15, 'lit');
  const stroke = (y: number, z: number, w: number, h: number) =>
    d.box(white, x + outward * .81, y * outward, 8.65 + z, .12, w, h, 'lit');
  stroke(-1.42, .81, 1.1, .18);
  stroke(-1.42, -.09, .18, 1.62);
  for (const [n, segments] of ['abcdef', ['bc', 'abged', 'abgcd'][bore]].entries()) {
    const y = .1 + 1.45 * n;
    for (const key of segments) {
      if ('adg'.includes(key)) stroke(y, key === 'g' ? 0 : key === 'a' ? .81 : -.81, .94, .16);
      else stroke(y + ('bc'.includes(key) ? .47 : -.47), 'bf'.includes(key) ? .4 : -.4, .16, .72);
    }
  }
  for (const s of sides) {
    d.box(lining, x, s * 8.05, 3.65, 2, 2.6, 7.3, 'stone');
    d.box(steel, x + outward * 1.04, s * 8.05, 4.75, .12, 1.4, 3.4, 'metal');
    d.box(light, x + outward * 1.13, s * 8.05, 4.75, .09, .28, 2.97, 'lit');
    for (let k = 0; k < 7; ++k) {
      d.box(k % 2 ? ink : amber, x + outward * 1.05, s * 8.05, .29 + .37 * k, .15, 2.4, .37);
    }
    for (const dy of [3.55, 4.55, 5.55]) for (const h of sides) {
      const xx = x + outward * .84;
      d.bar(amber, [xx, s * dy, 8.65], [xx, s * (dy + .54), 8.65 + h * .58], .105, 6, 'lit');
    }
    // Headwall and galvanized coping. A lane beside each headwall stays
    // open for longitudinal passes outside the tunnel.
    d.box(lining, x, s * 26, 4.5, 1.2, 33.3, 9, 'stone');
    d.box(zinc, x, s * 26, 9.13, 1.45, 33.5, .27, 'metal');
    for (let k = 0; k < 7; ++k) {
      d.box(steel, x + outward * .72, s * (10 + 5.3 * k), 4.5, .35, .48, 9, 'metal');
    }
  }
}

function instruments(d: District, x: number, number: number, color: number) {
  vault(d, x, .36, true);
  for (const s of sides) {
    d.box(steel, x, s * 6.97, 1.78, .45, .49, 3.42, 'metal');
    d.box(zinc, x, s * 6.68, 1.78, .56, .11, 3.42, 'metal');
    d.box(color, x, s * 6.57, 1.26, .63, .12, 1.86);
    d.box(light, x, s * 6.49, 1.97, .42, .08, .14, 'lit');
    d.box(ink, x + 3, s * 4.12, 6.42, 4.4, .43, .32, 'metal');
    d.box(light, x + 3, s * 4.12, 6.23, 4.12, .32, .08, 'lit');
    for (const offset of [1.21, 4.79]) {
      d.box(zinc, x + offset, s * 4.12, 7.24, .11, .19, 1.46, 'metal');
    }
    // The three service conduits sit in a wall-mounted ladder bracket.
    d.box(steel, x, s * 6.82, 4.0, .16, .14, 1.27, 'metal');
    for (let k = 0; k < 3; ++k) {
      d.box(zinc, x, s * 6.62, 3.45 + k * .42, .16, .63, .095, 'metal');
    }
  }
  const side = number % 2 ? 1 : -1;
  // Offset service cabinets and recessed indicator panels give finite
  // longitudinal sensitivity near otherwise indistinguishable arch ribs.
  const station = x + 3 + (number * 7) % 13;
  d.box(red, station, side * 6.57, 1.36, 1.45, 1.1, 2.25, 'metal');
  d.box(ink, station, side * 5.97, 1.51, 1.2, .12, 1.65);
  d.box(trim, station, side * 5.88, 1.51, .91, .08, 1.32);
  d.box(red, station, side * 5.81, 1.56, .69, .08, .16);
  d.box(red, station, side * 5.81, 1.56, .16, .08, .69);
  if (number % 3 === 0) {
    // Paired axial fan casings with flanges and suspended frames.
    for (const s of sides) {
      const y = s * 1.73, z = 7.12;
      d.bar(zinc, [x - 1.86, y, z], [x + 1.86, y, z], .64, 12, 'metal');
      for (const k of sides) {
        const u = x + k * 1.8;
        d.bar(steel, [u, y, z], [u + k * .21, y, z], .72, 12, 'metal');
        d.bar(ink, [u + k * .21, y, z], [u + k * .24, y, z], .58, 12);
        d.box(amber, u, y, z + .98, .13, .25, .85);
      }
    }
  }
}

function hall(d: District, x: number, s: number, color: number) {
  const y = s * 32;
  d.box(lining, x, y, 5.4, 64, 23, 10.8, 'stone');
  d.box(steel, x, y, 10.91, 65, 24, .32, 'metal');
  d.box(color, x, s * 20.3, 7.3, 64.1, .48, 1);
  for (let k = -3; k <= 3; ++k) {
    const u = x + k * 9;
    d.box(steel, u - 4.4, s * 20.24, 3.45, .42, .58, 6.9, 'metal');
    d.box(zinc, u, s * 20.3, 2.94, 7.3, .52, 5.88, 'metal');
    for (let i = 1; i < 8; ++i) {
      d.box(steel, u, s * 19.99, i * .71, 7.28, .12, .063);
    }
    for (let j = -1; j <= 1; ++j) {
      d.box(glass, u + j * 2.75, s * 20.38, 9.02, 2.55, .32, 1.68, 'glass');
    }
    d.box(steel, u, s * 19.05, 6.24, 7.8, 3, .22, 'metal');
    d.box(light, u, s * 17.6, 6.11, 4.2, .15, .11, 'lit');
    for (const sign of sides) {
      d.bar(zinc, [u + sign * 3.65, 17.8 * s, 6.26], [u + sign * 3.65, 20.3 * s, 6.98], .074);
      d.bar(amber, [u + sign * 3.65, 18.8 * s, 0], [u + sign * 3.65, 18.8 * s, 1.25], .145);
    }
    if (k % 2 === 0) {
      d.bar(zinc, [u, y, 11], [u, y, 12.52], 1.15, 12, 'metal');
      d.bar(steel, [u, y, 12.52], [u, y, 12.82], 1.4, 12, 'metal');
    }
  }
}

function plant(d: District, x: number, s: number, color: number) {
  for (const i of [-1, 0, 1]) {
    const y = s * (30 + i * 10), z = 14 + i * 2;
    d.bar(lining, [x, y, 0], [x, y, 1], 4.6, 16, 'stone');
    d.bar(trim, [x, y, 1], [x, y, z], 4.22, 16, 'metal');
    for (const h of [1.1, z - 2, z]) {
      d.bar(color, [x, y, h], [x, y, h + .48], 4.28, 16);
    }
    d.bar(steel, [x, y, z + .48], [x, y, z + .77], 4.44, 16, 'metal');
    d.bar(zinc, [x + 4.6, y, .5], [x + 4.6, y, z + 1.4], .32, 8, 'metal');
    d.bar(zinc, [x, y, z + 1.4], [x + 4.92, y, z + 1.4], .32, 8, 'metal');
    d.bar(zinc, [x, y, z + .76], [x, y, z + 1.4], .32, 8, 'metal');
    d.bar(zinc, [x + 4.6, y, .61], [x + 7, y, .61], .32, 8, 'metal');
  }
  d.bar(zinc, [x + 7, 19 * s, .61], [x + 7, 41 * s, .61], .44, 10, 'metal');
}

function span(d: District, x: number, radius: number, sag: number) {
  for (const s of sides) {
    const y = 11 * s;
    d.box(lining, x, y, .39, 1.1, 1.1, .78, 'stone');
    d.bar(steel, [x, y, .78], [x, y, 9.15], .18, 8, 'metal');
    for (let i = 0; i < 5; ++i) {
      d.bar(i % 2 === 0 ? trim : steel, [x, y, 9.15 + .17 * i], [x, y, 9.32 + .17 * i],
        i % 2 === 0 ? .25 : .13, 8);
    }
  }
  // With an odd number of chords the nadir sits halfway along a segment,
  // not at the butt joint between two tilted end disks. Scale the reference
  // parabola so the endpoints and this centre segment have the specified Z.
  // Maximum vertical centreline deviation from the nominal curve ≤ sag/33².
  const point = (u: number): [number, number, number] =>
    [x, 11 * u, 10 - sag * (1 - u * u) / (1 - 1 / 33 ** 2)];
  for (let i = -33; i < 33; i += 2) {
    d.bar(ink, point(i / 33), point((i + 2) / 33), radius, 8);
  }
}

// The north lane runs around the retaining walls. Leave 12 m corner radii
// free around x = ±1980 and the full width of every yard entrance open.
function serviceRoad(d: District) {
  for (const s of sides) {
    d.box(white, 0, 50 + s * 4.2, .001, 3936, .13, .002);
    for (const e of sides) d.box(white, s * 1980 + 4 * e, 25, .001, .12, 26, .002);
  }
  for (let x = -1960; x <= 1960; x += 10) {
    d.box(amber, x, 48.1, .001, 3.6, .12, .002);
  }
  // Along the return lane, groups of air shafts distinguish the three
  // otherwise similar vent galleries. Their backs face the tunnel shells.
  for (const { start, end, color } of bores) {
    for (let x = start + 85; x < end - 65; x += 148) {
      const z = 6 + 2.5 * d.random();
      d.box(lining, x, 34, z / 2, 21, 15, z, 'stone');
      d.box(steel, x, 34, z + .15, 22, 16, .32, 'metal');
      d.box(color, x, 41.62, z - .51, 21, .31, .85);
      for (const e of sides) {
        d.box(ink, x + e * 5.1, 41.57, 2.88, 8.12, .25, 3.62);
        for (let i = 0; i < 6; ++i) {
          d.box(zinc, x + e * 5.1, 41.85, 1.45 + .54 * i, 8.07, .46, .12, 'metal', 0, -.34);
        }
        d.bar(zinc, [x + 4.1 * e, 34, z], [x + 4.1 * e, 34, z + 4], 2.6, 12, 'metal');
        d.bar(color, [x + 4.1 * e, 34, z + 4], [x + 4.1 * e, 34, z + 4.48], 2.87, 12);
      }
    }
  }
  // Keep the end aprons clear of the verge for the vehicle's swept turn.
  d.box(0x57714d, 0, 57, .13, 3800, 4.25, .26, 'stone');
  d.box(trim, 0, 54.94, .145, 3800, .23, .29, 'stone');
  for (let x = -1896; x < 1896; x += 17 + d.random() * 14) {
    const h = 3.8 + d.random() * 3.9;
    d.bar(0x65523c, [x, 57, .24], [x, 57, h], .19, 6);
    d.crown(0x466f46, x, 57, h + .54, 2.85, 2.11, 2.32);
    d.crown(0x668c49, x - 1.78, 57, h + 1.1, 1.8, 1.54, 1.79);
    d.crown(0x7d994b, x + 1.2, 57, h + 1.98, 1.68, 1.7, 1.91);
  }
}

export function tunnel(d: District) {
  serviceRoad(d);
  for (const s of sides) {
    d.box(white, 0, s * 4.72, .001, 3996, .14, .002);
    // No dashed markings, cabinets, ribs or duct ends in the calibration
    // interval. All surfaces here are translationally invariant along X.
    for (let x = 291; x < 1992; x += 10) {
      for (const k of sides) d.box(trim, x * k, s * 2.25, .001, 4, .11, .002);
    }
    for (const side of sides) {
      hall(d, s * 1940, side, s === side ? bores[0].color : bores[2].color);
      plant(d, s * 1860, side, bores[1].color);
    }
    hall(d, s * 774, s, bores[1].color);
    plant(d, s * 805, -s, bores[2].color);
    span(d, s * 1900, .038, 2);
    span(d, s * 1870, .022, 1.4);
    span(d, s * 735, .052, 1.8);
    for (const base of [710, 1810]) {
      for (let x = base; x < (base === 710 ? 846 : 1990); x += 22) {
        for (const k of sides) {
          const y = k * 8.3;
          d.bar(zinc, [s * x, y, 0], [s * x, y, 6.7], .095, 8, 'metal');
          d.bar(zinc, [s * x, y, 6.6], [s * x, y * .68, 7.26], .077, 6, 'metal');
          d.box(steel, x * s, y * .65, 7.24, .66, 1.2, .22, 'metal');
          d.box(light, x * s, y * .65, 7.09, .55, .96, .11, 'lit');
        }
      }
    }
  }
  bores.forEach(({ start, end, color }, i) => {
    const mid = (start + end) / 2, len = end - start;
    vault(d, mid, len);
    for (const s of sides) {
      d.box(lining, mid, s * 7.5, 1.73, len, .6, 3.46, 'stone');
      d.box(color, mid, s * 7.16, 1.44, len, .1, .74);
      d.box(white, mid, s * 7.15, 1.94, len, .12, .086);
      d.box(lining, mid, s * 6.23, .115, len, 2.06, .23, 'stone');
      d.box(amber, mid, s * 5.28, .234, len, .13, .008);
      for (let k = 0; k < 3; ++k) {
        const y = s * 6.56, z = 3.62 + k * .42;
        d.bar(k === 0 ? red : zinc, [start, y, z], [end, y, z], .13, 10, 'metal');
      }
      d.box(steel, mid, s * 3.2, 8.02, len, .33, .38, 'metal');
      d.box(light, mid, s * 3.2, 7.795, len, .21, .072, 'lit');
      portal(d, s === -1 ? start : end, s, i, color);
    }
    for (let x = start + (i === 1 ? 40 : 24), n = 1; x < end - 20; x += 32, n++) {
      if (Math.abs(x) >= 288) instruments(d, x, n, color);
    }
  });
}
