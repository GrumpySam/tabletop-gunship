// The motorbike: a light off-road one, low-poly from the start like the plants. Real metres, facing +z, wheels on the ground at y = 0.
// In infrared the engine and the exhaust are what shows; the frame and tyres are only a little warmer than the ground.
import { Mesh, tone } from './plants.js';
const TYRE = 0.16, HUB = 0.3, FRAME = 0.3, SEAT = 0.2, HOT = 0.8;
// A slanted box between two points, w wide across and h thick.
export function bar(m, t, a, b, w, h, l = 1) {
  const dy = b[1] - a[1], dz = b[2] - a[2], n = Math.hypot(dy, dz) || 1, uy = dz / n * h / 2, uz = -dy / n * h / 2, X = w / 2, x = a[0], P = (p, s, k) => [x + s * X, p[1] + uy * k, p[2] + uz * k];
  const face = (q, N, k) => { const i = q.map((p) => m.at(...p, ...N, t, l * k)); m.tri(i[0], i[1], i[2], i[0], i[2], i[3]); };
  face([P(a, 1, 1), P(b, 1, 1), P(b, -1, 1), P(a, -1, 1)].reverse(), [0, uy, uz], 1.08); face([P(a, 1, -1), P(b, 1, -1), P(b, -1, -1), P(a, -1, -1)], [0, -uy, -uz], 0.7);
  face([P(a, 1, -1), P(b, 1, -1), P(b, 1, 1), P(a, 1, 1)].reverse(), [1, 0, 0], 0.88); face([P(a, -1, -1), P(b, -1, -1), P(b, -1, 1), P(a, -1, 1)], [-1, 0, 0], 0.88);
  face([P(b, 1, -1), P(b, -1, -1), P(b, -1, 1), P(b, 1, 1)].reverse(), [0, dy, dz], 0.95); face([P(a, 1, -1), P(a, -1, -1), P(a, -1, 1), P(a, 1, 1)], [0, -dy, -dz], 0.8);
}
export function wheel(m, z, r, w, n = 9, X = 0) {
  const t = tone(TYRE), h = tone(HUB), ring = (x, q, N, k, c) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return m.at(X + x, r + Math.cos(a) * q, z + Math.sin(a) * q, ...(N ?? [0, Math.cos(a), Math.sin(a)]), c, k); }), A = ring(w / 2, r, null, 1, t), B = ring(-w / 2, r, null, 1, t);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.tri(A[i], B[i], B[j], A[i], B[j], A[j]); }
  for (const s of [1, -1]) { const o = ring(s * w / 2, r, [s, 0, 0], 0.9, t), c = m.at(X + s * w * 0.6, r, z, s, 0, 0, h, 1.1); for (let i = 0; i < n; i++) { const j = (i + 1) % n; s > 0 ? m.tri(c, o[j], o[i]) : m.tri(c, o[i], o[j]); } }
}
export function bike() {
  const m = new Mesh(), f = tone(FRAME), hot = tone(HOT);
  wheel(m, 0.74, 0.35, 0.12); wheel(m, -0.7, 0.34, 0.15);
  bar(m, hot, [0, 0.48, -0.2], [0, 0.56, 0.26], 0.3, 0.36); // the engine
  bar(m, hot, [0.17, 0.42, 0.16], [0.17, 0.62, -0.72], 0.09, 0.1); // the exhaust
  bar(m, f, [0, 0.9, 0.4], [0, 0.8, -0.1], 0.26, 0.24); bar(m, tone(SEAT), [0, 0.84, -0.06], [0, 0.9, -0.88], 0.24, 0.1); // tank and seat
  bar(m, f, [0, 0.36, 0.74], [0, 1.06, 0.44], 0.2, 0.07); bar(m, f, [0, 0.34, -0.7], [0, 0.52, -0.1], 0.18, 0.07); // fork and swing arm
  bar(m, f, [0, 1.08, 0.42], [0, 1.1, 0.36], 0.78, 0.05); bar(m, f, [0, 0.76, 0.98], [0, 0.78, 0.52], 0.16, 0.03); bar(m, f, [0, 0.86, -0.7], [0, 0.94, -1.12], 0.18, 0.04); // handlebar and mudguards
  bar(m, tone(0.5), [0, 0.92, 0.5], [0, 0.94, 0.58], 0.2, 0.2); return m.done();
}
