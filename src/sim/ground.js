// Shared by the lands that are mostly flat: the airfield, the oil field, the embassy's quarter and the market. It makes the ground, and lays buildings in rows along streets.
import { noise, smooth, measure, along, curve } from './shapes.js';
// flat: [x, z, from, to]: level up to `from` metres from there, and as hilly as the rest from `to` metres on. coast: where the sea begins, or none.
export function ground({ x0 = -400, z0 = -320, base = 3, hills = 3, flat = [[0, 0, 40, 90]], coast = null }) {
  const MAP = { x0, z0, cell: 4, w: 200, h: 160 }, STEP = 8, W = MAP.w * MAP.cell / STEP + 1, H = MAP.h * MAP.cell / STEP + 1;
  const at = (x, z) => {
    let k = 1; for (const [a, b, r, R] of flat) k = Math.min(k, smooth((Math.hypot(x - a, z - b) - r) / (R - r))); const h = base + (noise(x + 31, z, 95) * hills + noise(x, z + 17, 40) * hills * 0.35) * k; if (!coast) return Math.max(0.5, h);
    const shore = coast(x) - 4; return z > shore ? Math.max(-3, (shore - z) * 0.25) : smooth((shore - 6 - z) / 60) * Math.max(0.5, h);
  };
  const HG = Float32Array.from({ length: W * H }, (_, i) => at(x0 + (i % W) * STEP, z0 + Math.floor(i / W) * STEP)); return { MAP, STEP, HG, PEAK: Math.ceil(HG.reduce((a, b) => Math.max(a, b), 0)) + 1 };
}
export const lines = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, curve(v)]));
// What every one of these lands gives the game. rim: nobody can leave the map.
export const land = (o) => ({ FIELDS: [], ROAD: 7, free: () => true, shut: () => false, high: () => false, bare: () => true, coast: () => 1e6, gate: () => true, ...o });
export const inBox = ([x0, z0, x1, z1], x, z, r = 0) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r;
// Keeps the squad's way clear of everything that is put down after this, in short pieces: a long one is only looked for near its middle.
export function keep({ land: reg, box }, ways, half = 2.6) { for (const way of ways) for (let i = 1; i < way.length; i++) { const [ax, az] = way[i - 1], [bx, bz] = way[i], l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 6); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; reg.add(box(ax + (bx - ax) * t, az + (bz - az) * t, Math.atan2(bx - ax, bz - az), half, l / n / 2 + 0.3)); } } }
// Buildings side by side along one side of a street, facing it, and none of them in a side street. kinds: [name, width, depth, scale] to draw from. set: metres from the middle of the street to the fronts.
export function row({ rng, building, roadDist }, line, side, kinds, { set = 8, gap = [0.8, 4], from = 0, to = Infinity, skip = 0.06, then } = {}) {
  const M = measure(line), end = Math.min(to, M.len);
  for (let t = from; t < end - 6;) {
    const [kind, w, d, scale = 1] = kinds[rng.int(0, kinds.length - 1)], k = scale * rng.range(0.95, 1.05); if (rng.next() < skip) { t += w * 0.7; continue; }
    const [x, z, ux, uz] = along(M, t + w * k / 2), nx = -uz * side, nz = ux * side, v = set + d * k / 2, a = w * k / 2, e = d * k / 2, clear = [[-a, -e], [a, -e], [a, e], [-a, e], [0, 0]].every(([p, q]) => roadDist(x + nx * (v + q) + ux * p, z + nz * (v + q) + uz * p) > 5.2), b = clear && building(kind, x + nx * v, z + nz * v, Math.atan2(-nx, -nz), { k, road: -9, gap: 0.5 });
    if (b) { then?.(b, { x, z, ux, uz, nx, nz, w: w * k, d: d * k, set }); t += w * k + rng.range(...gap); } else t += 4;
  }
}
// The same walls as round any yard, from a to b, with openings of a given width where the ways in `gates` cross.
export function wall(props, footprint, kind, a, b, gates = [], { k = 1.1, high = true, wide = 3.1 } = {}) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, cut = gates.map(([x, z]) => (x - a[0]) * ux + (z - a[1]) * uz).filter((t) => t > 0 && t < l).sort((p, q) => p - q); let at = 0;
  for (const g of [...cut, l + wide]) { const run = Math.min(l, g - wide) - at; if (run > 1.2) { const n = Math.max(1, Math.round(run / 4.86)); for (let i = 0; i < n; i++) { const t = at + run * (i + 0.5) / n; props.push({ kind, x: a[0] + ux * t, z: a[1] + uz * t, k, sz: run / n / (4.42 * k) * 0.995, yaw: Math.atan2(ux, uz), high }); } } at = g + wide; }
}
