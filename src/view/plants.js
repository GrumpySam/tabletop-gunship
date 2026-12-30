// Trees, bushes and crops, designed as low-poly shapes from the start. Everything here is seen from above, in infrared, a few
// dozen pixels tall: the outline and the light on the crown matter, single leaves do not. No see-through textures.
import * as THREE from '../../vendor/three.module.js';
import { makeRng } from '../sim/rng.js';
import { CROPS } from '../sim/crops.js';
import { noise } from '../sim/level.js';
const c = new THREE.Color();
class Mesh {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; }
  // l: brightness of this corner, on top of the plant's own colour
  at(x, y, z, nx, ny, nz, tone, l) { const n = Math.hypot(nx, ny, nz) || 1; this.pos.push(x, y, z); this.nor.push(nx / n, ny / n, nz / n); this.col.push(tone.r * l, tone.g * l, tone.b * l); return this.pos.length / 3 - 1; }
  tri(...i) { this.idx.push(...i); }
  done() { const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', this.pos], ['normal', this.nor], ['color', this.col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(this.idx), 1)); return g; }
}
const tone = (thermal, colour, heat) => (thermal ? c.setRGB(heat, heat, heat, THREE.SRGBColorSpace) : c.set(colour)).clone();
// A leafy crown: one closed skin over a few uneven rings, with a point on top. Every other corner is pulled in, which gives
// lobes, and the pulled-in corners are darker, which reads as depth between branches. Corners are lit as if on a ball.
// rings: [height, radius] from the top down.
function crown(m, rng, t, [x, y, z], n, tip, rings, { lobes = 0.27, turn = 0 } = {}) {
  const low = rings[rings.length - 1][0], span = tip - low, mid = low + span * 0.4, top = m.at(x + rng.range(-0.15, 0.15), y + tip, z, 0, 1, 0, t, 1.3); let last = null;
  rings.forEach(([h, r], k) => {
    const row = []; for (let i = 0; i < n; i++) {
      const a = (i + k * 0.5) / n * Math.PI * 2 + turn, dent = (i + k) % 2 ? lobes : 0, q = r * (1 - dent) * rng.range(0.94, 1.06), yy = h + rng.range(-0.06, 0.06) * span;
      row.push(m.at(x + Math.sin(a) * q, y + yy, z + Math.cos(a) * q, Math.sin(a) * q, (yy - mid) * 1.1, Math.cos(a) * q, t, (0.5 + 0.8 * (h - low) / span) * (dent ? 0.72 : 1.08) * rng.range(0.85, 1.15)));
    }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (!last) m.tri(top, row[i], row[j]); else { m.tri(last[i], row[i], last[j]); m.tri(last[j], row[i], row[j]); } } last = row;
  });
}
function trunk(m, t, h, r) { const a = [0, 1, 2].map((i) => i * 2.094), lo = a.map((q) => m.at(Math.sin(q) * r, -0.8, Math.cos(q) * r, Math.sin(q), 0, Math.cos(q), t, 0.8)), hi = a.map((q) => m.at(Math.sin(q) * r * 0.7, h, Math.cos(q) * r * 0.7, Math.sin(q), 0, Math.cos(q), t, 0.7)); for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; m.tri(lo[i], lo[j], hi[i]); m.tri(hi[i], lo[j], hi[j]); } }
export const PLANTS = {
  // A broad field tree: one big lobed crown and a smaller one leaning out of it.
  tree(thermal) { const m = new Mesh(), rng = makeRng(11), leaf = tone(thermal, 0x5a6a42, 0.25), bark = tone(thermal, 0x54483a, 0.34); trunk(m, bark, 2.8, 0.26); crown(m, rng, leaf, [-0.25, 0, -0.25], 8, 7, [[6, 1.35], [4.3, 2.2], [2.5, 1.35]]); crown(m, rng, leaf, [1.05, 0, 0.75], 6, 5.3, [[4.5, 0.85], [3.1, 1.25]], { turn: 0.5 }); return m.done(); },
  // An orchard tree: low and round.
  tree2(thermal) { const m = new Mesh(), rng = makeRng(5), leaf = tone(thermal, 0x68733f, 0.28), bark = tone(thermal, 0x5a4c3c, 0.34); trunk(m, bark, 1.9, 0.18); crown(m, rng, leaf, [0, 0, -0.1], 8, 5, [[4.3, 1.05], [3, 1.75], [1.7, 1.05]]); return m.done(); },
  poplar(thermal) { const m = new Mesh(), rng = makeRng(8), leaf = tone(thermal, 0x56663c, 0.25), bark = tone(thermal, 0x5a5142, 0.34); trunk(m, bark, 1.6, 0.18); crown(m, rng, leaf, [0.1, 0, 0], 6, 11, [[9, 0.55], [5.6, 1], [2.6, 0.9], [1.2, 0.45]], { lobes: 0.16 }); return m.done(); },
  // Three skirts of branches, each narrower and lighter than the one below. No trunk: it cannot be seen.
  pine(thermal) {
    const m = new Mesh(), t = tone(thermal, 0x44563b, 0.23), n = 7;
    for (const [y, h, r, turn, l] of [[0.7, 3.6, 1.8, 0, 0.85], [2.9, 3.4, 1.4, 0.4, 1], [5.1, 3.5, 0.95, 0.9, 1.2]]) for (let i = 0; i < n; i++) {
      const at = (j) => { const a = j / n * Math.PI * 2 + turn, odd = j % n % 2; return [Math.sin(a) * r * (odd ? 0.82 : 1), y - (odd ? 0 : 0.2), Math.cos(a) * r * (odd ? 0.82 : 1)]; }, q = (i + 0.5) / n * Math.PI * 2 + turn, nn = [Math.sin(q) * h, r, Math.cos(q) * h];
      m.tri(m.at(...at(i), ...nn, t, 0.7 * l), m.at(...at(i + 1), ...nn, t, 0.7 * l), m.at(0, y + h, 0, ...nn, t, 1.25 * l));
    }
    return m.done();
  },
  // Longer than wide, so that a line of them closes up into a hedge.
  bush(thermal) { const m = new Mesh(), rng = makeRng(3), leaf = tone(thermal, 0x5d6b40, 0.26); crown(m, rng, leaf, [0.1, 0, 0], 7, 1.45, [[1.12, 0.72], [-0.15, 1.1]], { lobes: 0.2 }); return m.done(); },
};
// Crops: long low ridges that follow the ground, four triangles for every `step` metres of row. A corner every few metres is
// enough for tracks: whatever passes presses the corners near it down (Stage.tread), so tracks cost no extra triangles.
const LOOK = { grain: { colour: 0xb8a874, heat: 0.375, foot: 0.5, rough: 0.16, side: 0.93, sway: 0.4 }, roots: { colour: 0x66753f, heat: 0.27, foot: 0, rough: 0.35, side: 0.68, sway: 0.2 } };
// rows: from sim/crops.js. Returns one shape for each square of the map.
export function crops(rows, thermal, { tile, height, step = 3.4 }) {
  const tiles = new Map(), rng = makeRng(29), tones = Object.fromEntries(Object.entries(LOOK).map(([k, o]) => [k, tone(thermal, o.colour, o.heat)]));
  for (const { kind, a, b } of rows) {
    const { half, high } = CROPS[kind], { foot, rough, side: dark, sway } = LOOK[kind], t = tones[kind], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, px = uz, pz = -ux, n = Math.max(1, Math.round(l / step)), own = rng.range(0.95, 1.05);
    const tops = Array.from({ length: n + 1 }, (_, i) => [i && i < n ? high * rng.range(1 - rough, 1 + rough) : high * 0.4, rng.range(-sway, sway), own * rng.range(0.93, 1.07), i && i < n ? rng.range(-0.3, 0.3) : (i ? -1 : 1) * rng.range(0, 1.6)]); let m = null, last = null;
    for (let i = 0; i < n; i++) {
      const mx = a[0] + ux * l * (i + 0.5) / n, mz = a[1] + uz * l * (i + 0.5) / n, key = kind + Math.floor(mx / tile) + ',' + Math.floor(mz / tile); let e = tiles.get(key); if (!e) tiles.set(key, e = { x: mx, z: mz, kind, m: new Mesh() }); if (e.m !== m) { m = e.m; last = null; }
      const cut = (j) => {
        const [h, off, own2, slip] = tops[j], d = l * j / n + slip, x = a[0] + ux * d, z = a[1] + uz * d, lum = own2 * (1 + 0.5 * noise(x, z, 13)), side = (s) => { const X = x + px * half * s, Z = z + pz * half * s; return m.at(X, height(X, Z) + foot, Z, px * s * 0.75, 0.66, pz * s * 0.75, t, dark * lum); }, X = x + px * off, Z = z + pz * off;
        return [side(-1), m.at(X, height(X, Z) + h, Z, 0, 1, 0, t, 1.15 * lum), side(1)];
      };
      const A = last ?? cut(i), B = cut(i + 1); m.tri(A[0], B[0], A[1], A[1], B[0], B[1], A[1], B[1], A[2], A[2], B[1], B[2]); last = B;
    }
  }
  return [...tiles.values()].map(({ x, z, kind, m }) => ({ x, z, kind, geo: m.done() }));
}
