import type { District } from './xlDistrict';

// A 180 x 200 m block module. The central avenue runs through four districts
// (market, university, financial quarter and residential gardens). All routes
// are level. Doors and windows are closed. Signals and vehicles are static.
export function urban(d: District) {
  const dark = 0x263338, zinc = 0x75878d, limestone = 0xdec9ad, white = 0xefeada;
  const gold = 0xf7ba37, teal = 0x096f73, red = 0xb64228, blue = 0x215988;
  const paint = 0xe2dfcf, glass = 0x284756;
  const rnd = () => d.random();
  const pick = (colors: number[]) => colors[Math.floor(colors.length * rnd())];
  const woods = [0x376245, 0x66833e, 0x487451, 0x829946, 0x80813a];
  const streets = Array.from({ length: 11 }, (_, i) => 180 * (i - 5));
  const avenues = [-400, -200, 0, 200, 400];
  const signs = [teal, red, blue, 0xdc8729, 0x8c3542];

  function tree(x: number, y: number, h: number, poplar = false) {
    d.bar(0x624333, [x, y, .17], [x, y, .72 * h], .028 * h, 5);
    const w = h * (poplar ? .15 : .29);
    d.crown(pick(woods), x, y, .72 * h, w, w, .38 * h);
    if (!poplar) {
      d.crown(pick(woods), x + .67 * w, y + .16 * w, .61 * h, .78 * w, .81 * w, .2 * h);
      d.crown(pick(woods), x - .6 * w, y - .45 * w, .67 * h, .65 * w, .72 * w, .25 * h);
    }
  }

  function lamp(x: number, y: number, s: number) {
    d.bar(dark, [x, y, .18], [x, y, 7.8], .098, 6, 'metal');
    d.bar(zinc, [x, y, 7.2], [x, y - s * 1.7, 7.94], .065, 5, 'metal');
    d.box(dark, x, y - s * 2, 7.95, .36, 1.02, .16, 'metal');
    d.box(0xffeac3, x, y - s * 2, 7.85, .29, .88, .05, 'lit');
  }

  // Lane paint is a 2 mm surface layer, interrupted at each intersection.
  const line = (x: number, y: number, w: number, h: number, c = paint) =>
    d.box(c, x, y, .001, w, h, .002);
  for (const y of avenues) {
    for (const x of streets) {
      for (const s of [-1, 1]) {
        // The avenue has wider crossings, signal masts and street signs.
        if (y === 0) {
          for (let j = -9; j <= 9; j++) line(x + s * 11, j * 1.16, 2.7, .56);
          for (let j = -6; j <= 6; j++) line(x + j * 1.24, s * 15, .58, 2.7);
          line(x + s * 14.2, 4 * s, .38, 11);
          d.box(dark, x + s * 9.8, s * 13.5, 3.28, .21, .21, 6.56, 'metal');
          d.box(zinc, x + s * 9.8, s * 10, 6.5, .18, 7.1, .18, 'metal');
          d.box(dark, x + s * 9.8, s * 6.8, 5.9, .4, .58, 1.2);
          for (let j = 0; j < 3; j++) {
            const z = 5.55 + j * .36;
            d.bar(j ? 0x39252a : 0x06cb93, [x + s * 9.61, s * 6.8, z],
              [x + s * 9.55, s * 6.8, z], .135, 8, j ? 'matte' : 'lit');
          }
          d.box(blue, x + s * 9.8, s * 10.35, 5.91, .16, 4.4, 1.05);
          const face = x + s * 9.69;
          d.box(white, face, s * 10.4, 5.91, .08, 2.52, .12);
          for (const dz of [-1, 1]) d.bar(white, [face, s * 9.1, 5.91],
            [face, s * 9.64, 5.91 + dz * .31], .08, 5);
        } else {
          lamp(x + s * 10, y + s * 9.68, s);
          line(x + s * 11, y + s * 4, .32, 7.5);
          line(x - s * 4, y + s * 11, 7.5, .32);
        }
      }
    }
  }

  for (const x of streets) {
    for (const y of [-450, -300, -100, 100, 300, 450]) {
      const span = Math.abs(y) === 450 ? 72 : 158;
      for (const s of [-1, 1]) line(x + s * 7.92, y, .14, span);
      for (let k = -span / 2 + 4; k < span / 2; k += 12) line(x, y + k, .17, 4, gold);
    }
  }
  const blocks = [-1000, ...streets, 1000];
  const rows = [-500, ...avenues, 500];
  for (let i = 1; i < blocks.length; i++) {
    const x = (blocks[i] + blocks[i - 1]) / 2;
    const span = blocks[i] - blocks[i - 1] - 36;
    for (const y of avenues) {
      for (const s of [-1, 1]) {
        line(x, y + s * (y ? 7.92 : 12), span, .14);
        if (!y) {
          line(x, s * 9.3, span, .16, gold);
          for (let k = -span / 2 + 5; k < span / 2; k += 10) {
            line(x + k, s * 2.7, 3.9, .16);
            line(x + k, s * 6.35, 3.9, .16);
          }
        }
      }
      if (y) for (let k = -span / 2 + 4; k < span / 2; k += 12) line(x + k, y, 4, .17, gold);
    }

    for (let j = 1; j < rows.length; j++) {
      const lo = rows[j - 1], hi = rows[j], y = .5 * (lo + hi);
      const s = Math.sign(y);
      const edge = (v: number, lim: number) => Math.abs(v) === lim ? .6 : v ? 8.75 : 12.8;
      const west = blocks[i - 1] + edge(blocks[i - 1], 1000), east = blocks[i] - edge(blocks[i], 1000);
      const south = lo + edge(lo, 500), north = hi - edge(hi, 500);
      const w = east - west, depth = north - south;
      d.box(0xaea89b, (west + east) / 2, (south + north) / 2, .09, w, depth, .18, 'stone');
      const district = x < -450 ? 0 : x < 0 ? 1 : x < 480 ? 2 : 3;
      const close = Math.abs(y) === 100;
      const park = (i + 3 * j) % 7 === 0 && Math.abs(x) < 900;
      const cols = w > 100 ? 2 : 1;
      if (park) {
        // A cruciform path, four lawns and a sculpture on a granite plinth.
        const offset = close ? 2 * s : 0;
        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
          const u = x + dx * w / 4, v = y + offset + dy * depth / 4;
          d.box(0x71934d, u, v, .26, w / 2 - 14, depth / 2 - 14, .16, 'stone');
          const civicCorner = x === -810 && y === 100 && dx === -1 && dy === -1;
          if (civicCorner) {
            clockTower(x - 47, 36);
            for (let k = 0; k < 6; k++) tree(u - 25 + k * 10, 74, 9, true);
          } else {
            for (let k = 0; k < 9; k++) tree(u + (rnd() - .5) * 55, v + (rnd() - .5) * (depth / 2 - 18),
              6 + 7 * rnd(), k % 3 !== 1);
          }
        }
        d.box(zinc, x, y, .55, 12, 12, .78, 'stone');
        for (let k = 0; k < 5; k++) d.box(k % 2 ? red : gold, x, y, 2.3 + 2.8 * k, 11, 1.5, 2.8, 'metal', k * .47);
      } else {
        const lot = w / cols;
        for (let col = 0; col < cols; col++) {
          const tx = west + (col + .5) * lot;
          for (const side of [-1, 1]) {
            if (depth < 120 && side !== s) continue;
            if (close && side !== s) continue;
            const ty = (side < 0 ? south : north) - side * 42;
            const tw = lot - 16 - rnd() * 16, td = 42 + rnd() * 23;
            const height = 3.4 * (3 + Math.floor(rnd() * [5, 10, 24, 8][district]));
            const wall = pick([[0xbd7651, 0xf1c995, 0xf4deb5], [0xd8c4a6, 0xc09270, 0xb2bbb5],
              [0xb2cad6, 0x87a6ad, 0x819ba3], [0xb97861, 0xdfb493, 0xbfa790]][district]);
            d.box(wall, tx, ty, height / 2, tw, td, height, 'facade');
            d.box(zinc, tx, ty, height + .31, tw + .8, td + .8, .62, 'metal');
            d.box(0x8a8076, tx, ty, height + 1.8, tw * .37, td * .45, 3, 'stone');
            d.box(glass, tx, ty, 2.06, tw + .4, td + .4, 4.12, 'glass');
            d.box(wall, tx, ty, 4.29, tw + 2.1, td + 2.1, .34, 'stone');
            for (const a of [-1, 1]) {
              d.box(wall, tx + a * tw * .42, ty, height / 2, 1.88, td + 1.01, height, 'stone');
              d.box(wall, tx, ty + a * td * .36, height / 2, tw + 1.02, 1.55, height, 'stone');
            }
            if (district === 2) {
              for (let z = 10.2; z < height - 1; z += 10.2) d.box(0xc2c9c5, tx, ty, z, tw + 1.5, td + 1.5, .55);
              d.bar(zinc, [tx, ty, height + 3], [tx, ty, height + 14], .18, 5);
            }
          }
        }
      }
      if (close) avenue(x, s, w, park, district);
      // Alternate bus shelters and small groups of trees beyond the avenue.
      for (const side of [-1, 1]) {
        const road = side === -1 ? lo : hi;
        if (!road || Math.abs(road) === 500) continue;
        const b = road - side * 12;
        const stop = w > 100 && (i + j + side) % 3 === 0;
        if (stop) shelter(x, b, side);
        else tree(x, b, 6 + rnd() * 3, true);
        for (const end of [-1, 1]) {
          tree(x + end * w * .35, b, 5 + rnd() * 5, true);
          if (w > 100) {
            lamp(x + end * 25, road - side * 9.75, -side);
            tree(x + end * 35, b, 6 + rnd() * 3, true);
          }
        }
      }
    }
  }

  // Four clocks with raised hands and overtone rings. The profile on the
  // skyline and the footprint at street level are both return geometry.
  function clockTower(x: number, y: number) {
    d.box(limestone, x, y, .76, 21, 21, 1.02, 'stone');
    d.box(0xac5c39, x, y, 14, 14, 14, 28, 'facade');
    d.box(0xb26041, x, y, 32.5, 14, 14, 9, 'stone');
    for (const z of [2, 9, 26.8, 28, 37.3]) d.box(limestone, x, y, z, 15.6, 15.6, .7, 'stone');
    for (let k = 0; k < 4; k++) {
      const dx = [1, 0, -1, 0][k], dy = [0, 1, 0, -1][k];
      const point = (r: number, u: number, v: number): [number, number, number] =>
        [x + r * dx - u * dy, y + r * dy + u * dx, 32.5 + v];
      d.box(limestone, x + (dx - dy) * 6.8, y + (dy + dx) * 6.8, 19.2, 1.37, 1.37, 36.2, 'stone');
      d.bar(dark, point(6.9, 0, 0), point(7.22, 0, 0), 3.64, 24, 'metal');
      d.bar(gold, point(7.2, 0, 0), point(7.34, 0, 0), 3.35, 24, 'metal');
      d.bar(white, point(7.3, 0, 0), point(7.41, 0, 0), 3.17, 24);
      for (let t = 0; t < 12; t++) {
        const a = t * Math.PI / 6;
        d.bar(dark, point(7.48, 2.66 * Math.cos(a), 2.66 * Math.sin(a)),
          point(7.48, 3 * Math.cos(a), 3 * Math.sin(a)), .091, 5);
      }
      d.bar(dark, point(7.53, 0, 0), point(7.53, 2.1, 1.23), .14, 6);
      d.bar(dark, point(7.53, 0, 0), point(7.53, -1.5, 1), .17, 6);
      d.bar(red, point(7.43, 0, 0), point(7.75, 0, 0), .28, 10);
    }
    for (let k = 0; k < 10; k++) {
      const w = 16 - k * 1.4;
      d.box(0x30716a, x, y, 38 + k * .92, w, w, .94, 'metal');
    }
    d.bar(gold, [x, y, 46.5], [x, y, 51], .16, 8, 'metal');
    d.crown(gold, x, y, 50.8, .74, .74, .88);
  }

  function shelter(x: number, y: number, side: number) {
    d.box(dark, x, y, 3.4, 10.8, 3.7, .22, 'metal');
    d.box(teal, x, y, 3.59, 10.9, 3.8, .24);
    d.box(0xfceac9, x, y + side * 1.52, 3.27, 10, .14, .08, 'lit');
    d.box(0x4d7b83, x, y - side * 1.4, 1.87, 10, .12, 2.77, 'glass');
    for (let k = -2; k <= 2; k++) d.box(zinc, x + k * 2.48, y - side * 1.4, 1.74, .17, .22, 3.22, 'metal');
    d.box(0x985c31, x, y - .32 * side, .63, 7.9, .63, .12, 'stone');
    for (const end of [-1, 1]) {
      d.box(dark, x + end * 3.2, y - .32 * side, .39, .24, .45, .44);
      d.box(zinc, x + end * 4.95, y + side * 1.41, 1.74, .17, .17, 3.22, 'metal');
    }
    d.box(blue, x + 4.96, y, 1.9, .25, 2.6, 2.65);
    for (let k = 0; k < 4; k++) d.box(k === 0 ? gold : white, x + 4.96, y, 2.67 - k * .4, .29, 1.96 - k * .24, .17);
  }

  function avenue(x: number, s: number, w: number, park: boolean, district: number) {
    const slots = w > 100 ? 4 : 2;
    const pitch = (w - 8) / slots;
    for (let k = 0; k < slots; k++) {
      const u = x + (k - (slots - 1) / 2) * pitch;
      lamp(u - 7, 13.55 * s, s);
      if (k % 2 === (s > 0 ? 0 : 1)) car(u - 3, s);
      if (!park) {
        const h = 3.4 * (3 + Math.floor(rnd() * [3, 5, 8, 4][district]));
        const a = pitch - 1.8, front = 20.5 + rnd() * 2;
        const accent = pick(signs), wall = pick([0xd7ad79, 0xb7785b, 0xe8dfcc, 0xaab8bd, 0xd7cbb8]);
        d.box(wall, u, s * (front + 17), h / 2, a, 34, h, 'facade');
        d.box(dark, u, s * (front + 17), h + .24, a + .7, 34.8, .48, 'metal');
        d.box(wall, u, s * (front + 17), h + 1.5, a / 2, 13, 3, 'stone');
        d.box(glass, u, s * front, 2, a - .3, .36, 4, 'glass');
        for (let n = -4; n <= 4; n++) {
          const pilaster = n % 2 === 0;
          d.box(pilaster ? limestone : zinc, u + n * a / 8.25, s * (front - .18), pilaster ? h / 2 : 2,
            pilaster ? .68 : .14, pilaster ? .75 : .26, pilaster ? h : 4, pilaster ? 'stone' : 'metal');
        }
        for (let z = 6.8; z < h + .1; z += 3.4)
          d.box(limestone, u, s * (front - .33), z, a, .94, .24, 'stone');
        if (district === 3) {
          // Projecting apartment balconies with masonry cheeks and railings.
          for (let z = 6.8; z < h - 1; z += 3.4) for (const end of [-1, 1]) {
            const v = u + end * a / 4;
            d.box(white, v, s * (front - 1.18), z, 12, 2.39, .21, 'stone');
            d.box(dark, v, s * (front - 2.3), z + 1.18, 12, .12, .14, 'metal');
            d.box(0x59838a, v, s * (front - 2.3), z + .57, 11.6, .08, 1.11, 'glass');
            for (const edge of [-1, 1]) d.box(white, v + edge * 5.89, s * (front - 1.18), z + .6, .27, 2.39, 1.2, 'stone');
          }
        } else if (district === 1) {
          // The campus frontage has an arcade and long vertical pennants.
          for (let n = -2; n <= 2; n++) {
            const px = u + n * a / 4.25;
            d.bar(limestone, [px, s * (front - 2.07), .17], [px, s * (front - 2.07), 6.85], .36, 8);
            d.box(white, px, s * (front - 2.07), .58, .94, .95, .81, 'stone');
          }
          d.box(limestone, u, s * (front - 1.29), 6.86, a, 2.64, .67, 'stone');
          for (const end of [-1, 1]) {
            d.box(teal, u + end * 8, s * (front - 1.9), 9.9, 2.43, .1, 5.54);
            d.box(gold, u + end * 8, s * (front - 1.92), 8.02, 2.51, .14, .36);
            d.box(zinc, u + end * 8, s * (front - .98), 12.64, 2.49, 2, .12, 'metal');
          }
        } else if (district === 2) {
          for (let k = -9; k <= 9; k++) {
            d.box(zinc, u + k * a / 19, s * (front - .46), .5 * h + 2.05, .19, .96, h - 4.1, 'metal');
          }
        }
        for (const end of [-1, 1]) {
          const v = u + end * a / 4;
          d.box(end === 1 ? accent : dark, v, s * (front - 1.19), 3.82, a * .485, 2.55, .48, 'metal');
          d.box(0xffedc9, v, s * (front - 2.21), 3.52, a * .47, .16, .12, 'lit');
          for (const dx of [-1, 1]) d.box(zinc, v + dx * 1.3, s * (front - .25), 1.8, .12, .26, 3.6, 'metal');
          d.box(white, v, s * (front - .34), 2.96, 2.68, .12, .16);
        }
        // A projecting two-tone blade sign and inset planters.
        d.box(accent, u + 3, s * (front - 1), 5.9, .35, 1.95, 3.6);
        d.box(white, u + 3, s * (front - 1), 6.92, .37, 1.97, .23);
        d.box(white, u + 3, s * (front - 1), 5.9, .37, 1.17, .97);
        d.box(accent, u + 3, s * (front - 1), 5.9, .39, .72, .51);
      }
      d.box(0xc9b8a3, u + 7, s * 15.8, .39, 4.5, 2.1, .42, 'stone');
      d.box(0x577446, u + 7, s * 15.8, .65, 4.13, 1.8, .23);
      tree(u + 7, s * 15.8, 6 + 3.5 * rnd());
    }
  }

  function car(x: number, s: number) {
    const y = s * 10.85, body = pick([0x9f3a25, 0x8c937e, white, blue, dark, 0xc0b197]);
    d.box(body, x, y, .62, 4.67, 1.83, .76, 'metal');
    d.box(glass, x - .18, y, 1.23, 2.83, 1.72, .58, 'glass');
    d.box(body, x - .18, y, 1.55, 2.86, 1.74, .081, 'metal');
    d.box(body, x - .06, y, 1.21, .12, 1.76, .6);
    for (const end of [-1, 1]) {
      for (const side of [-1, 1]) {
        d.box(end * s > 0 ? red : white, x + end * 2.34, y + side * .61, .79, .06, .42, .18);
        d.bar(0x191f23, [x + end * 1.52, y + side * .72, .36],
          [x + end * 1.52, y + side * .97, .36], .36, 8);
      }
    }
  }
}
