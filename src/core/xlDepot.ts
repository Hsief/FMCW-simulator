/** Two independent 600 × 260 m indoor halls, Z up. All fixtures, raised paint,
 * shelving and cargo go into the same triangle stream as the shell.
 * Both plans reserve the longitudinal corridors y = 0, ±100 and the five
 * cross aisles x = -280, -140, 0, 140, 280, for matched long trajectories.
 */
import type { District } from './xlDistrict';

const sectors = [-210, -70, 70, 210];
const accent = [0x138899, 0x3276b2, 0xe46632, 0x76a23b];
const sides = [-1, 1];
const ink = 0x233541, frame = 0x445e70, ice = 0xe7f9ff, zinc = 0xa3b3b8;
const concrete = 0xbdbeb9, signal = 0xffb623, white = 0xf4efe0, red = 0xc34536;
const aisleYs = [-100, 0, 100];

// Raised wayfinding digits on both ends of each aisle. From the east, the
// baseline reads toward +Y. From the west, reverse the baseline, not the glyph.
function zone(d: District, x: number, y: number, z: number, sector: number, end: number) {
  const segments = ['bc', 'abdeg', 'abcdg', 'bcfg'][sector];
  for (const segment of segments) {
    const top = segment === 'a', bottom = segment === 'd';
    const horizontal = top || bottom || segment === 'g';
    const row = horizontal ? (top ? .4 : bottom ? -.4 : 0) : ('bf'.includes(segment) ? .2 : -.2);
    const column = horizontal ? 0 : 'bc'.includes(segment) ? .18 : -.18;
    d.box(white, x, y + end * column, z + row, .035, horizontal ? .43 : .077, horizontal ? .077 : .32);
  }
}

function hall(d: District, ceiling: number) {
  const low = ceiling < 6;
  d.box(0xd1d3d2, 0, 0, ceiling + .14, 600, 260, .28, 'stone');
  for (const s of sides) {
    d.box(concrete, 0, s * 129.85, ceiling / 2, 600, .3, ceiling, 'stone');
    d.box(concrete, s * 299.85, 0, ceiling / 2, .3, 259.4, ceiling, 'stone');
    d.box(frame, s * 299.67, 0, .43, .08, 259.4, .86);
    // End-wall shutters and docks are closed, with recessed rails and guard posts.
    const height = low ? 3.1 : 5;
    for (let j = -5; j <= 5; j++) {
      const y = 24 * j;
      d.box(ink, s * 299.56, y, height / 2, .3, 6, height, 'metal');
      for (let k = 0; k < 7; k++) {
        d.box(zinc, s * 299.4, y, (k + .5) * height / 7, .12, 5.5, height / 7 - .05, 'metal');
      }
      d.box(signal, s * 299.28, y, height, .31, 6.1, .25);
      for (const edge of sides) {
        d.box(signal, s * 298.45, y + 3.15 * edge, .55, .24, .24, 1.1);
        d.box(ink, s * 298.45, y + 3.15 * edge, .84, .25, .25, .16);
      }
    }
  }
  for (const [i, centre] of sectors.entries()) {
    for (const s of sides) {
      d.box(accent[i], centre, s * 129.67, 1.44, 139.9, .08, .68);
      for (const x of [centre - 40, centre + 40]) {
        d.box(ink, x, s * 129.56, 1.26, 1.95, .22, 2.52);
        d.box(0x219876, x, s * 129.42, 1.2, 1.73, .12, 2.4);
        d.box(white, x, s * 129.33, 1.1, 1.55, .08, .06);
        d.box(0x92ffd1, x, s * 129.33, 2.75, 1.32, .14, .22, 'lit');
      }
    }
    // Primary beams, longitudinal sprinkler lines, diffuse LED strips.
    for (let k = -3; k <= 3; k++) {
      const x = centre + k * 20;
      d.box(low ? concrete : frame, x, 0, ceiling - .21, .46, 259.4, .42, low ? 'stone' : 'metal');
      for (let j = -6; j <= 6; j++) {
        const y = j * 20;
        d.box(frame, x, y, ceiling - .46, 6.6, .4, .1, 'metal');
        d.box(ice, x, y, ceiling - .53, 6.35, .31, .045, 'lit');
      }
    }
    for (const y of aisleYs) {
      for (const s of sides) {
        d.box(low ? white : signal, centre, y + s * 4.5, .001, 118, .13, .002);
        for (const x of [centre - 48, centre + 48]) {
          // Arrows on opposing lanes. All paint is below the chassis proxy.
          const v = y - s * 2.15;
          d.box(white, x, v, .001, 3, .16, .002);
          for (const a of sides) {
            d.box(white, x + s, v + a * .38, .00085, 1.32, .18, .0017, 'matte', -a * s * .65);
          }
        }
      }
    }
  }
  for (let k = -5; k <= 5; k++) {
    const y = k * 20 + 3;
    d.bar(red, [-299.7, y, ceiling - .62], [299.7, y, ceiling - .62], .075, 8);
    d.box(zinc, 0, y - .84, ceiling - .64, 599.4, .86, .31, 'metal');
  }
}

const paint = [0x35648a, 0x9a3340, 0xc2c6cc, 0x254846, 0xe7e5db, 0x40464c, 0x926634];

// Low-poly static vehicles. Dark octagonal axles approximate the wheel pairs.
function parked(d: District, x: number, y: number, facing: number) {
  const coat = paint[Math.floor(d.random() * paint.length)];
  const van = d.random() < .25;
  const h = van ? 1.03 : .73;
  const length = van ? 4.88 : 4.38;
  const front = y + facing * length / 2;
  const roof = y - facing * (van ? .32 : .12);
  for (const t of sides) {
    d.bar(0x202931, [x - .94, y + t * 1.38, .33], [x + .94, y + t * 1.38, .33], .33, 8);
    d.box(ice, x + t * .63, front, .71, .41, .09, .17, 'glass');
    d.box(red, x + t * .65, y - facing * length / 2, .76, .38, .09, .21);
  }
  d.box(coat, x, y, .635, 1.83, length, .73, 'metal');
  d.box(ink, x, front, .45, 1.39, .08, .2);
  d.box(white, x, front + facing * .052, .45, .46, .05, .126);
  d.box(0x284151, x, roof, 1 + h / 2, 1.69, van ? 3.72 : 2.76, h, 'glass');
  d.box(coat, x, roof, 1 + h, 1.72, van ? 3.78 : 2.81, .09, 'metal');
  d.box(coat, x, roof, 1 + h / 2, 1.71, .13, h, 'metal');
}

export function garage(d: District) {
  hall(d, 4.45);
  for (const [i, centre] of sectors.entries()) {
    const colour = accent[i];
    for (const s of sides) {
      // Three-metre stalls with a break at the central cross-lane.
      for (const offset of [8.5, 16.5, 28.5, 36.5, 48.5, 56.5, 68.5, 76.5, 91.5, 108.5, 116.5]) {
        const y = s * offset;
        const near = offset === 8.5 || offset === 91.5 || offset === 108.5;
        for (let j = -20; j <= 20; j++) {
          if (Math.abs(j) === 1) continue;
          const x = centre + j * 3;
          if (j) d.box(white, x, y, .001, .084, 5.5, .002);
          if (j === 0 || j === 20 || j === -2) continue;
          if (d.random() < (near ? .255 : .076)) {
            parked(d, x + 1.5, y, d.random() < .2 ? s : -s);
          }
        }
      }
      for (const offset of [8.5, 28.5, 48.5, 68.5, 91.5, 108.5]) {
        const y = s * offset;
        for (let j = -5; j <= 5; j++) {
          if (!j) continue;
          const x = centre + j * 12;
          d.box(concrete, x, y, 2.225, .68, .68, 4.45, 'stone');
          d.box(colour, x, y, 1.91, .694, .694, 1.83);
          d.box(ink, x, y, .48, .8, .8, .96);
          for (const z of [.26, .71]) d.box(signal, x, y, z, .81, .81, .18);
          if (Math.abs(j) !== 5 || (offset !== 8.5 && offset !== 91.5)) continue;
          const end = Math.sign(j);
          d.box(colour, x + end * .39, y, 2.45, .12, .96, 1.27);
          zone(d, x + end * .46, y, 2.45, i, end);
          d.box(red, x, y - s * .52, 1.14, .61, .39, .88);
          d.box(white, x, y - s * .73, 1.14, .36, .08, .08);
          d.box(white, x, y - s * .73, 1.14, .08, .09, .36);
        }
      }
      // Differently coloured lift cores, segregated from the traffic lanes.
      const x = centre + (i % 2 ? 21 : -21);
      d.box(colour, x, s * 124.7, 2.225, 14, 9.8, 4.45);
      for (const a of sides) {
        d.box(ink, x + a * 3, s * 119.69, 1.4, 2.78, .25, 2.8);
        for (const b of sides) d.box(zinc, x + a * 3 + .57 * b, s * 119.53, 1.27, 1.1, .14, 2.54, 'metal');
        d.box(ice, x + a * 3, s * 119.53, 3.07, 1.45, .23, .15, 'lit');
      }
    }
  }
}

const carton = [0xb48455, 0xe0ba87, 0x987049, 0xceb38a, 0x75868e, 0xb09a7f, 0xd8944b];

function shelving(d: District, x: number, y: number, sector: number) {
  // 54 m double-sided rack. Clear under the roof trusses at all stations.
  const steel = 0x255481;
  for (let j = 0; j <= 9; j++) {
    const u = x - 27 + j * 6;
    for (const t of sides) d.box(steel, u, y + t * 1.68, 4.54, .19, .18, 9.08, 'metal');
    if (j === 0 || j === 9) {
      for (const t of sides) {
        d.box(signal, u, y + t * 1.68, .33, .36, .36, .66);
        const z = t < 0 ? 0 : 4.5;
        d.bar(frame, [u, y + t * 1.68, z], [u, y - t * 1.68, z + 4.5], .076, 5, 'metal');
      }
      const end = j === 0 ? -1 : 1;
      d.box(accent[sector], u, y, 5.5, .22, 3.56, 1.06);
      zone(d, u + end * .12, y, 5.5, sector, end);
    }
  }
  for (let level = 0; level < 4; level++) {
    const z = .27 + level * 2.21;
    d.box(0xdb6329, x, y, z - .1, 54, 3.42, .2, 'metal');
    for (let k = -4; k <= 4; k++) {
      if (d.random() < .22) continue;
      const u = x + k * 6;
      const height = .74 + d.random() * 1.1;
      const width = 3.4 + d.random() * 2;
      const depth = 2.66 + d.random() * .39;
      const tint = carton[Math.floor(d.random() * carton.length)];
      d.box(tint, u, y, z + height / 2, width, depth, height);
      // Parcel bands and occasional labels introduce range discontinuities.
      if (k % 2 === 0) {
        d.box(0x755c44, u, y, z + height / 2, .09, depth + .035, height + .018);
        d.box(white, u + .93, y, z + height * .6, .64, depth + .032, .38);
      }
    }
  }
}

function liftTruck(d: District, x: number, y: number) {
  for (const s of sides) {
    d.bar(ink, [x + s * .91, y - .78, .31], [x + s * .91, y + .78, .31], .31, 8);
    d.box(frame, x + 1.28, y + s * .53, 1.82, .16, .14, 3.64, 'metal');
    d.box(zinc, x + 2.14, y + s * .46, .14, 1.68, .15, .09, 'metal');
    d.box(frame, x - 1.06, y + s * .63, 1.73, .1, .1, 1.73);
  }
  d.box(signal, x, y, .79, 2.54, 1.42, .89);
  d.box(ink, x - .91, y, 1.48, .44, .77, .5);
  d.box(frame, x, y, 2.59, 2.53, 1.54, .14);
  d.box(frame, x + 1.28, y, 3.51, .18, 1.2, .21);
  d.box(red, x - .91, y, 2.77, .24, .24, .22, 'lit');
}

export function warehouse(d: District) {
  hall(d, 11.75);
  for (const [i, centre] of sectors.entries()) {
    for (const s of sides) {
      for (const offset of [8, 21, 34, 47, 60, 73, 86, 110]) {
        const y = s * offset;
        for (const a of sides) {
          const x = centre + a * 32;
          // Staging pads break up the uniform shelving in each colour zone.
          if ((offset === 47 && s === a) || (offset === 110 && a === -1)) {
            for (let j = -3; j <= 3; j++) {
              const u = x + 7 * j;
              const height = .85 + 2.1 * d.random();
              d.box(frame, u, y, .11, 4, 3.2, .22);
              d.box(carton[j + 3], u, y, .22 + height / 2, 3.83, 3.02, height);
              d.box(ink, u, y, .22 + height / 2, .16, 3.06, height + .02);
            }
          } else {
            shelving(d, x, y, i);
          }
        }
        if (offset === 8 || offset === 86) liftTruck(d, centre + (i % 2 ? 48 : -48), y + 4 * s);
      }
      // Steel columns along the longitudinal centre of selected rack bays.
      for (const x of [centre - 60, centre - 4, centre + 4, centre + 60]) {
        for (const offset of [8, 34, 60, 86, 110]) {
          const y = s * offset;
          d.box(frame, x, y, 5.875, .46, .53, 11.75, 'metal');
          d.box(signal, x, y, .5, .64, .71, 1);
          d.box(ink, x, y, .65, .65, .72, .19);
        }
      }
    }
  }
}
