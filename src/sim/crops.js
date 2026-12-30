// Where crops stand. Fields are split into strips; ripe grain and leafy root crops grow in rows. The view draws the rows,
// and the simulation uses the same rows as thin cover, so what you see is what hides people.
import { makeRng } from './rng.js';
// pitch: metres between rows. half: half a row's width. high: height at the crest, in metres.
export const CROPS = { grain: { pitch: 2.2, half: 1.1, high: 0.75 }, roots: { pitch: 2.4, half: 0.72, high: 0.5 } };
const kindOf = (tone) => tone === 1 || tone === 3 ? 'grain' : tone === 2 || tone === 5 ? 'roots' : null;
export const CELL = 2;
// map: { x0, z0, cell, w, h }. blocked(x, z): nothing grows here. things: footprints of whatever stands in the way.
export function plant({ map, fields, strips, bales, things, blocked }) {
  const rng = makeRng(71), w = map.w * map.cell / CELL, h = map.h * map.cell / CELL, high = new Uint8Array(w * h), taken = new Uint8Array(w * h), cell = (x, z) => { const i = Math.floor((x - map.x0) / CELL), j = Math.floor((z - map.z0) / CELL); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; };
  for (const b of things) { const r = Math.hypot(b.hw, b.hd) + 0.6; for (let x = b.x - r; x <= b.x + r + 1; x += 1) for (let z = b.z - r; z <= b.z + r + 1; z += 1) { const c = cell(x, z); if (c >= 0 && Math.hypot(x - b.x, z - b.z) <= r + 0.5) taken[c] = 1; } }
  // How each field is divided, in the field's own directions. Bales stand on stubble, never in a crop.
  const plots = fields.map((f) => { const c = Math.cos(f.yaw), s = Math.sin(f.yaw), out = [], wide = 132 / f.strips; let at = -70; for (let k = 0; k <= f.strips + 1; k++) { const wd = wide * (0.7 + rng.next() * 0.6), pick = rng.int(0, 5), hay = bales.some((p) => { const u = (p.x - f.x) * c - (p.z - f.z) * s; return u > at - 1.5 && u < at + wd + 1.5 && Math.hypot(p.x - f.x, p.z - f.z) < 75; }); out.push({ at, w: wd, tone: hay ? 1 : pick, crop: hay ? null : kindOf(pick) }); at += wd; } return out; });
  const lines = [];
  fields.forEach((f, n) => {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw), P = f.pts.map(([x, z]) => [(x - f.x) * c - (z - f.z) * s, (x - f.x) * s + (z - f.z) * c]), out = (u, v) => [f.x + u * c + v * s, f.z - u * s + v * c];
    for (const { at, w: wd, crop } of plots[n]) if (crop) for (let u = at + 1.8; u < at + wd - 1.4; u += CROPS[crop].pitch) { if (crop === 'grain' && Math.round((u - at) / CROPS[crop].pitch) % 7 === 4) continue; const cuts = []; P.forEach(([a, b], k) => { const [a2, b2] = P[(k + 1) % 4]; if ((a - u) * (a2 - u) < 0) cuts.push(b + (b2 - b) * (u - a) / (a2 - a)); }); if (cuts.length === 2) lines.push([crop, out(u, Math.min(...cuts) + 2.4), out(u, Math.max(...cuts) - 2.4)]); }
  });
  for (const f of strips) {
    const crop = kindOf(f.crop); if (!crop) continue; const [p, q, r, s] = f.pts, { pitch } = CROPS[crop], wide = Math.min(Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(r[0] - s[0], r[1] - s[1])), n = Math.floor((wide - 1.2) / pitch), mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i < n; i++) { const t = 0.5 + (i - (n - 1) / 2) * pitch / wide, a = mix(p, q, t), b = mix(s, r, t), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 6) lines.push([crop, mix(a, b, 1 / l), mix(a, b, 1 - 1 / l)]); }
  }
  // Cut every line where nothing can grow. What is left are the rows, each at least a few metres long.
  const rows = [], bad = (x, z) => { const c = cell(x, z); return c < 0 || taken[c] || blocked(x, z); };
  for (const [kind, a, b] of lines) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(l), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, half = CROPS[kind].half; let from = -1;
    for (let i = 0; i <= n + 1; i++) { const x = a[0] + ux * i, z = a[1] + uz * i, stop = i > n || bad(x, z); if (!stop && from < 0) from = i; if (stop && from >= 0) { if (i - 1 - from >= 4) { rows.push({ kind, a: [a[0] + ux * from, a[1] + uz * from], b: [a[0] + ux * (i - 1), a[1] + uz * (i - 1)] }); for (let k = from; k < i; k++) for (const o of [-half * 0.7, 0, half * 0.7]) { const c = cell(a[0] + ux * k - uz * o, a[1] + uz * k + ux * o); if (c >= 0) high[c] = Math.round(CROPS[kind].high * 100); } } from = -1; } }
  }
  return { plots, rows, high, cell };
}
