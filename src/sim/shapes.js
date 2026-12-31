// Small tools for laying out land: smooth noise, curves through points, distances.
import { makeRng } from './rng.js';
const wrapNoise = (() => { const r = makeRng(77), t = Float32Array.from({ length: 4096 }, () => r.next() * 2 - 1); return (i, j) => t[((i & 63) + (j & 63) * 64)]; })();
// Smooth random bumps between -1 and 1. size: metres between bumps.
export function noise(x, z, size) {
  x /= size; z /= size; const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (wrapNoise(i, j) * (1 - a) + wrapNoise(i + 1, j) * a) * (1 - b) + (wrapNoise(i, j + 1) * (1 - a) + wrapNoise(i + 1, j + 1) * a) * b;
}
// Bend a line of points into a curve that still passes through each of them. Anything after x and z (a width, say) is blended too.
export function curve(pts, step = 6) {
  const out = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[Math.min(pts.length - 1, k + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let i = 0; i < n; i++) { const t = i / n, q = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); out.push(b.map((_, j) => j < 2 ? q(j) : b[j] + (c[j] - b[j]) * t)); }
  }
  out.push([...pts[pts.length - 1]]); return out;
}
// A line of points with the distance to each of them, to walk along.
export const measure = (r) => { const at = [0]; for (let i = 1; i < r.length; i++) at.push(at[i - 1] + Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1])); return { r, at, len: at[at.length - 1] }; };
// The point a given distance along such a line, and the direction of travel there.
export const along = ({ r, at }, t) => { let i = 1; while (i < r.length - 1 && at[i] < t) i++; const l = at[i] - at[i - 1] || 1, f = (t - at[i - 1]) / l, ux = (r[i][0] - r[i - 1][0]) / l, uz = (r[i][1] - r[i - 1][1]) / l; return [r[i - 1][0] + ux * l * f, r[i - 1][1] + uz * l * f, ux, uz]; };
export const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// Distance from a point to a line between two points, and how far along it the nearest place is, 0 to 1.
export function nearSeg(x, z, [ax, az], [bx, bz]) {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return [Math.hypot(x - ax - dx * t, z - az - dz * t), t];
}
