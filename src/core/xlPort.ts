import type { District } from './xlDistrict';

// Static terminal. Every detail below is also in the range and contact mesh.
// 240 × 160 m blocks leave through roads at every multiple of 240 and 160.
export function port(d: District) {
  const sea = 0x17435a, ink = 0x273440, zinc = 0x8c9da1, ivory = 0xe3e7df;
  const amber = 0xf2ae25, red = 0xbd462e, glass = 0x245068, teal = 0x138287;
  const freight = [0x865040, 0xb64632, 0x355c7d, 0x91422c, 0x29837f,
    0xc7cac3, 0x305072, 0x637c4b, 0xc99547, 0x90392e, 0x397d91];
  const paint = () => freight[Math.floor(d.random() * freight.length)];
  const both = [-1, 1];
  const blocks = Array.from({ length: 8 }, (_, i) => i * 240 - 840);
  function stripe(x: number, y: number, w: number, h: number, color = ivory) {
    d.box(color, x, y, .001, w, h, .002);
  }
  function mast(x: number, y: number) {
    d.box(amber, x, y, .68, 1.3, 1.3, 1.36);
    d.bar(zinc, [x,y,1.36], [x,y,24], .21);
    d.box(ink, x, y, 24, 5, .9, .85);
    for (const s of both) d.box(0xffefd6, x + 1.5 * s, y, 23.52, 1.8, .77, .13, 'lit');
  }
  // Relief berth numerals are recognisable in both the imagery and scans.
  function berth(x: number, y: number, face: number, digit: number) {
    const segments = ['bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg'][digit - 1];
    d.box(ink, x, y, 1.55, .36, .47, 3.1);
    d.box(amber, x, y, .72, .77, .87, 1.44);
    d.box(ink, x, y, .86, .78, .88, .3);
    d.box(ink, x, y, 4.7, .32, 3.53, 4.2);
    d.box(teal, x + .17 * face, y, 4.7, .06, 3.28, 3.97);
    for (const letter of segments) {
      const h = 'adg'.includes(letter);
      const v = h ? 0 : 'bc'.includes(letter) ? .85 : -.85;
      const z = letter === 'a' ? 1.5 : letter === 'd' ? -1.5 :
        letter === 'g' ? 0 : 'bf'.includes(letter) ? .75 : -.75;
      d.box(ivory, x + .23 * face, y + v * face, 4.7 + z, .07, h ? 1.65 : .26, h ? .26 : 1.25);
    }
  }
  for (const x of blocks) {
    for (const y of [-320, -160, 0, 160, 320]) {
      for (const s of both) {
        stripe(x, y + s * 11, 212, .19, amber);
        for (let i = -6; i <= 6; i++) stripe(x + i * 16, y + s * 3.7, 5.7, .17);
      }
      mast(x - 100, y + 16);
      mast(x + 100, y - 16);
      if (y <= 160) berth(x - 104, y + 17, -1, (x + 840) / 240 + 1);
      if (y >= -160) berth(x + 104, y - 17, 1, (x + 840) / 240 + 1);
    }
  }
  for (let x = -960; x <= 960; x += 240) {
    for (let y = -240; y <= 240; y += 160) {
      for (const s of both) stripe(x + s * 10, y, .17, 132, amber);
      for (let i = -4; i <= 4; i++) stripe(x, y + i * 14, .17, 5.2);
    }
  }
  // Loaded stacks. The 40 ft envelopes keep their dimensions throughout the
  // site. Lock bars and corrugation relief are sampled on exposed faces only.
  function stacks(x: number, y: number) {
    for (const s of both) {
      const row = y + s * 56;
      for (const bank of [-66, 0, 66]) {
        const n = 1 + Math.floor(d.random() * 4);
        for (let i = 0; i < 4; i++) {
          const u = x + bank + (i - 1.5) * 13;
          for (let j = 0; j < 3; j++) {
            const count = Math.max(1, n + Math.floor(2.6 * d.random()) - 1);
            const v = row - s * j * 5;
            for (let k = 0; k < count; k++) {
              const z = (k + .5) * 2.59;
              const tint = paint();
              d.box(tint, u, v, z, 12.19, 2.44, 2.59, 'metal');
              if (j === 0) {
                d.box(ink, u, v + 1.24 * s, z + 1.23, 12.19, .05, .13);
                if (Math.abs(v) < 30 && i % 2 === 0 && k < 3) {
                  for (let r = -5; r <= 5; r++) {
                    d.box(tint, u + r * 1.1, v + 1.24 * s, z, .13, .085, 2.32, 'metal');
                  }
                } else if (k === 0 || k === 2) {
                  d.box(ivory, u - 4.2, v + 1.23 * s, z + .34, 2.3, .04, .65);
                }
              }
              if ((i === 0 || i === 3) && j === 0 && k <= 2) {
                for (const door of both) d.box(zinc, u + (i ? 6.14 : -6.14), v + door * .6, z, .09, .07, 2.49);
              }
            }
          }
        }
      }
    }
  }
  // Parked rubber-tyred gantry with an elevated spreader, cab and braces.
  function gantry(x: number, y: number, color: number) {
    for (const s of both) {
      const v = y + 16 * s;
      d.box(ink, x, v, 1.8, 14, 1.24, .95, 'metal');
      for (const f of both) {
        const u = x + 5 * f;
        for (const w of both) d.bar(ink, [u + w, v - .64, .91], [u + w, v + .64, .91], .91, 10);
        d.box(color, u, v, 11.04, 1, .96, 17.6, 'metal');
        d.bar(color, [u,v,12], [x + f * 1.1,v,19.8], .32);
        d.box(amber, u, v, 2.96, 1.07, 1, 1.46);
        d.bar(ink, [u, y + 1.1 * s, 17], [u, y + 1.1 * s, 14.1], .065, 5);
      }
      d.box(color, x, v, 19.7, 13, 1.6, 1.9, 'metal');
      d.box(color, x + 5 * s, y, 19.55, 1.5, 34.9, 1.65, 'metal');
      d.box(ivory, x + 5 * s, y, 20.46, 1.51, 34.9, .17);
    }
    d.box(ink, x, y, 18.24, 12.38, 4, 1.04);
    d.box(amber, x, y, 17.32, 11, 3.6, .95);
    d.box(amber, x, y, 13.75, 12.2, 2.52, .69);
    d.box(color, x - 7, y, 19, 3.53, 3.7, 1.7);
    d.box(glass, x - 7, y, 17.3, 2.71, 3.26, 1.84, 'glass');
    d.box(ivory, x - 7, y, 16.13, 2.85, 3.34, .51);
  }
  function lorry(x: number, y: number) {
    d.box(ink, x, y, 1.13, 16.7, 2.44, .5);
    d.box(paint(), x + 1.55, y, 2.675, 12.19, 2.44, 2.59, 'metal');
    d.box(ivory, x - 6.55, y, 1.61, 3.15, 2.47, 1.3);
    d.box(glass, x - 6.67, y, 2.74, 2.95, 2.48, .97, 'glass');
    d.box(ivory, x - 6.55, y, 3.45, 3.15, 2.49, .48);
    d.box(ink, x - 8.14, y, 1.4, .1, 1.87, .88);
    for (const s of both) {
      d.box(0xffeed2, x - 8.16, y + s * .93, 1, .11, .41, .26, 'lit');
      d.box(amber, x - 7.62, y + s * 1.37, 2.78, .29, .28, .46);
    }
    for (const axle of [-6.98, -3.7, 5, 6.45]) {
      d.bar(ink, [x + axle, y - 1.27, .56], [x + axle, y + 1.27, .56], .56, 8);
    }
  }
  function shed(x: number, y: number, color: number) {
    d.box(0xa2adad, x, y, 6.7, 152, 58, 13.4, 'stone');
    d.box(ink, x, y, 13.62, 155, 60, .44);
    for (const s of both) {
      d.box(color, x, y + 29 * s, 7.64, 152, .41, 1.35);
      for (let i = -5; i <= 5; i++) {
        const u = x + 13 * i;
        d.box(glass, u, y + 29 * s, 10.78, 12, .29, 3.16, 'glass');
        d.box(ink, u, y + 29 * s, 2.72, 5.5, .4, 5.44);
        d.box(zinc, u, y + 29.2 * s, 2.53, 4.57, .13, 5.06, 'metal');
        d.box(color, u, y + 30.55 * s, 5.87, 7.3, 3.23, .28);
        if ((i + s) % 4 === 0) lorry(u, y + 49 * s);
      }
      for (let i = -3; i <= 3; i++) d.box(zinc, x + i * 21, y + s * 17, 14.65, 6, 3, 1.62);
    }
  }
  function silos(x: number, y: number) {
    for (const s of both) {
      const v = y + 30 * s;
      const run = v + s * 14;
      d.bar(ink, [x - 90,run,1.9], [x + 90,run,1.9], .38);
      for (let i = -2; i <= 2; i++) {
        const u = x + 36 * i, h = 15 + 4 * (i & 1);
        d.bar(ivory, [u,v,0], [u,v,h], 12, 20, 'metal');
        d.bar(teal, [u,v,h-3.4], [u,v,h-1.66], 12.08, 20);
        d.bar(ink, [u,v,h], [u,v,h+.46], 12.22, 20);
        d.bar(zinc, [u,v,h+.46], [u,v,h+1.3], 2, 10);
        d.bar(zinc, [u+12.5,v,1.9], [u+12.5,v,h+1.8], .31);
        d.bar(zinc, [u+12.5,run,1.9], [u+12.5,v,1.9], .31);
        d.box(zinc, u, run, .84, .74, 1.26, 1.68);
        d.bar(zinc, [u+12.5,v,h+1.8], [u,v,h+1.8], .31);
        d.bar(zinc, [u,v,h+1.8], [u,v,h+1.3], .31);
      }
    }
  }
  function tower(x: number, y: number) {
    d.box(0x909999, x, y, 17, 12, 13, 34, 'stone');
    for (let i = 0; i < 6; i++) {
      d.box(ivory, x, y, 34 + 4 * i, 32, 27, .8);
      d.box(glass, x, y, 36 + 4 * i, 30, 25, 3.2, 'glass');
    }
    d.box(teal, x, y, 58.5, 34, 29, 1);
    d.bar(ink, [x,y,59], [x,y,72], .31);
    d.box(0xff4433, x, y, 72.36, .7, .7, .72, 'lit');
    for (const s of both) gantry(x + s * 67, y, teal);
  }
  // Block assignments stay fixed when the camera or the scanner moves.
  const plan = ['SSWHSSWS', 'SWSTSSHS', 'SSTSWSSS', 'HSSSWSTS'];
  plan.forEach((row, j) => {
    const y = 160 * j - 240;
    blocks.forEach((x, i) => {
      switch (row[i]) {
        case 'H': silos(x,y); break;
        case 'T': tower(x,y); break;
        case 'W': shed(x,y, i % 2 ? teal : red); break;
        default:
          stacks(x,y);
          if ((i + j) % 2 === 0 || !i) {
            gantry(x - 62, y + (y > 0 ? -46 : 46), i % 3 ? amber : red);
          }
          if (i % 3 === 0) lorry(x - 66, y);
      }
    });
  });
  for (const x of blocks) {
    for (const s of both) {
      lorry(x - 84 * s, -17.5 * s);
      stripe(x - 84 * s, -15.4 * s, 19, .18);
      stripe(x - 84 * s, -19.6 * s, 19, .18);
    }
  }
  // The north edge is a static water proxy. Its opaque surface is included
  // in the beam mesh. A continuous quay wall separates it from the road.
  d.box(sea, 0, 380, .015, 1998, 39.5, .03, 'glass');
  d.box(zinc, 0, 359, .65, 1998, 1.8, 1.3, 'stone');
  for (let x = -988; x < 990; x += 16) d.box(amber, x, 359, 1.47, 7, 1.76, .34);
  for (const x of [-690, -210, 300, 750]) {
    d.box(red, x + 3, 380, 1.04, 188, 26, 2.08);
    d.box(ink, x + 3, 380, 4.5, 190, 27, 5);
    d.box(red, x - 96, 380, 1.04, 10, 16, 2.08);
    d.box(ink, x - 98, 380, 4.5, 12, 18, 5);
    d.box(ink, x - 106, 380, 4.5, 4, 9, 5);
    d.box(ivory, x + 79, 380, 13, 21, 22, 12);
    d.box(glass, x + 79, 380, 20, 24, 25, 2, 'glass');
    d.box(ivory, x + 79, 380, 21.4, 25, 26, .8);
    d.bar(red, [x+90,380,7], [x+90,380,26], 2.3, 12);
    for (let i = 0; i < 12; i++) for (const s of [-2, -1, 0, 1, 2]) {
      const count = 1 + Math.floor(3 * d.random());
      for (let k = 0; k < count; k++) {
        d.box(paint(), x - 85 + 13 * i, 380 + s * 5, 8.295 + k * 2.59, 12.19, 2.44, 2.59);
      }
    }
    for (const u of [x - 57, x + 23]) {
      for (const s of both) {
        const foot = u + s * 9;
        for (const v of [338,355]) {
          d.box(ink, foot, v, 1, 7, 2, 2);
          d.box(red, foot, v, 20, 1.76, 2.21, 36, 'metal');
          d.bar(red, [foot,v,8], [u,v,37], .56);
        }
        d.box(ivory, foot, 366.5, 38, 1.76, 63, 2.36);
        d.box(red, foot, 355, 48, 1.7, 1.9, 20);
        d.bar(ink, [foot,355,58], [foot,397,39], .15);
        d.bar(ink, [foot,355,58], [foot,336,39], .21);
        d.box(red, u, s < 0 ? 338 : 355, 37, 18, 1.95, 2.2);
      }
      d.box(ink, u, 379, 36, 21, 5, 1.68);
      for (const s of both) d.bar(ink, [u + s*5,379,35.2], [u + s*5,379,19], .07);
      d.box(amber, u, 379, 18.8, 12.24, 2.56, .5);
    }
  }
}
