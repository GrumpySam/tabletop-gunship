// Houses, walls, plants and rocks for the canyon. Low-poly from the start, like the plants: seen from above, in infrared, a few dozen
// pixels tall. Flat roofs with a parapet, thick mud-brick walls, small dark windows. Everything faces +z, in metres before scaling.
import { Mesh, tone, crown, trunk } from './plants.js';
import { makeRng } from '../sim/rng.js';
const DARK = 0.12, WALL = 0.54, ROOF = 0.49, CLOTH = 0.6, STONE = 0.46;
// A box standing at x, y, z (middle of its foot). turn: about the upright axis. Its underside is left out. lean: how much narrower the top is.
function box(m, t, w, h, d, x, y, z, { turn = 0, lean = 0, top = 1, l = 1 } = {}) {
  const c = Math.cos(turn), s = Math.sin(turn), P = (u, v, k) => { const a = u * w / 2 * (1 - lean * v), b = k * d / 2 * (1 - lean * v); return [x + a * c + b * s, y + v * h, z - a * s + b * c]; }, N = (a, b) => [a * c + b * s, 0, -a * s + b * c];
  for (const [a, b] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { const n = N(a, b), q = [[-b - a, 0], [b - a, 0], [b - a, 1], [-b - a, 1]].map(([o, v]) => a ? P(a, v, a > 0 ? -o * -1 : o) : P(b > 0 ? o : o, v, b)); quad(m, t, a ? [P(a, 0, a), P(a, 0, -a), P(a, 1, -a), P(a, 1, a)] : [P(-b, 0, b), P(b, 0, b), P(b, 1, b), P(-b, 1, b)], n, [0.86 * l, l]); }
  if (top) quad(m, t, [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], [0, 1, 0], [top * l, top * l]);
}
// Four corners in order; the first two are the lower ones.
function quad(m, t, p, n, [lo, hi]) { const i = p.map((q, k) => m.at(...q, ...n, t, k < 2 ? lo : hi)); m.tri(i[0], i[1], i[2], i[0], i[2], i[3]); }
// A flat roof lies a little below the top of the walls round it.
function house(m, w, h, d, x, y, z, { rim = 0.7, l = 1 } = {}) {
  const t = tone(WALL), r = tone(ROOF), k = 0.35; box(m, t, w, h + rim, d, x, y, z, { top: 0, l }); const X = w / 2, Z = d / 2, i = X - k, j = Z - k, Y = y + h + rim, F = y + h;
  quad(m, r, [[x - i, F, z + j], [x + i, F, z + j], [x + i, F, z - j], [x - i, F, z - j]], [0, 1, 0], [0.92 * l, 0.92 * l]);
  for (const [a, b, c2, e, n] of [[[-X, Z], [X, Z], [i, j], [-i, j], [0, 0, -1]], [[X, -Z], [-X, -Z], [-i, -j], [i, -j], [0, 0, 1]], [[X, Z], [X, -Z], [i, -j], [i, j], [-1, 0, 0]], [[-X, -Z], [-X, Z], [-i, j], [-i, -j], [1, 0, 0]]]) { const V = ([u, v], q) => [x + u, q, z + v]; quad(m, t, [V(a, Y), V(b, Y), V(c2, Y), V(e, Y)], [0, 1, 0], [1.08 * l, 1.08 * l]); quad(m, t, [V(e, F), V(c2, F), V(c2, Y), V(e, Y)].reverse(), n, [0.8 * l, 0.7 * l]); }
}
// Doors and windows: thin dark plates on a wall. side: 1 for the front, -1 for the back.
const hole = (m, w, h, x, y, z, side = 1, t = tone(DARK)) => quad(m, t, side > 0 ? [[x - w / 2, y, z + 0.04], [x + w / 2, y, z + 0.04], [x + w / 2, y + h, z + 0.04], [x - w / 2, y + h, z + 0.04]] : [[x + w / 2, y, z - 0.04], [x - w / 2, y, z - 0.04], [x - w / 2, y + h, z - 0.04], [x + w / 2, y + h, z - 0.04]], [0, 0, side], [1, 1]);
const ledge = (m, w, h, x, y, z, side, t = tone(DARK)) => quad(m, t, side > 0 ? [[x + 0.04, y, z + w / 2], [x + 0.04, y, z - w / 2], [x + 0.04, y + h, z - w / 2], [x + 0.04, y + h, z + w / 2]] : [[x - 0.04, y, z - w / 2], [x - 0.04, y, z + w / 2], [x - 0.04, y + h, z + w / 2], [x - 0.04, y + h, z - w / 2]], [side, 0, 0], [1, 1]);
// Half a ball on a roof. n corners round, two rings.
function dome(m, t, r, h, x, y, z, n = 8) { let last = null; const top = m.at(x, y + h, z, 0, 1, 0, t, 1.12); for (const [q, v] of [[0.72, 0.7], [1, 0]]) { const row = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; row.push(m.at(x + Math.sin(a) * r * q, y + h * v, z + Math.cos(a) * r * q, Math.sin(a) * q, 0.9 - q * 0.6, Math.cos(a) * q, t, v ? 1.04 : 0.92)); } for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (!last) m.tri(top, row[i], row[j]); else { m.tri(last[i], row[i], last[j]); m.tri(last[j], row[i], row[j]); } } last = row; } }
// A cloth on poles, higher at the back.
function awning(m, w, d, x, z, lo, hi, y0 = -0.2) { const t = tone(CLOTH), p = tone(0.4), X = w / 2, Z = d / 2; quad(m, t, [[x - X, lo, z + Z], [x + X, lo, z + Z], [x + X, hi, z - Z], [x - X, hi, z - Z]], [0, d, hi - lo], [0.95, 1.1]); for (const a of [-1, 1]) for (const b of [-1, 1]) box(m, p, 0.14, (b > 0 ? lo : hi) - y0, 0.14, x + a * (X - 0.1), y0, z + b * (Z - 0.1), { top: 0 }); }
// A lump of rock: a few uneven rings, flat faces, lighter on top.
function rock(m, rng, w, h, d, n = 7) {
  const t = tone(STONE), rings = [[-0.25, 1], [0.45, 0.92], [0.86, 0.58]].map(([v, q], k) => Array.from({ length: n }, (_, i) => { const a = (i + k * 0.35) / n * Math.PI * 2, r = q * rng.range(0.8, 1); return [Math.sin(a) * w / 2 * r, v * h + (k ? rng.range(-0.08, 0.08) * h : 0), Math.cos(a) * d / 2 * r]; })), top = [rng.range(-0.1, 0.1) * w, h, rng.range(-0.1, 0.1) * d];
  const face = (a, b, c) => { const u = [0, 1, 2].map((i) => b[i] - a[i]), v = [0, 1, 2].map((i) => c[i] - a[i]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = rng.range(0.82, 1.12); m.tri(m.at(...a, ...N, t, l * (a[1] < 0 ? 0.7 : 1)), m.at(...b, ...N, t, l * (b[1] < 0 ? 0.7 : 1)), m.at(...c, ...N, t, l)); };
  for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, A = rings[k], B = rings[k + 1]; face(A[i], A[j], B[i]); face(B[i], A[j], B[j]); } for (let i = 0; i < n; i++) face(rings[2][i], rings[2][(i + 1) % n], top);
}
const make = (f) => () => { const m = new Mesh(); f(m); return m.done(); };
export const LEAFY = new Set(['palm', 'acacia', 'scrub']);
export const DESERT = {
  adobe1: make((m) => { house(m, 11, 3.6, 8.4, 0, -0.4, 0); house(m, 3, 2.2, 3, -3.6, 3.2, -2.3, { rim: 0.4 }); hole(m, 1.4, 2.2, 1.2, -0.2, 4.2); hole(m, 0.8, 0.8, -2.6, 1.4, 4.2); hole(m, 0.8, 0.8, 3.9, 1.4, 4.2); ledge(m, 0.8, 0.8, 5.5, 1.4, 0.8, 1); ledge(m, 0.8, 0.8, -5.5, 1.4, 1.6, -1); hole(m, 0.8, 0.8, 1.6, 1.4, -4.2, -1); awning(m, 4, 2.6, 2.6, -2.2, 4.4, 5.1, 3.2); }),
  adobe2: make((m) => { house(m, 11, 3.6, 8.4, 0, -0.4, 0); house(m, 6, 3.4, 7.4, -2.3, 3.2, -0.3); hole(m, 1.4, 2.2, 0.6, -0.2, 4.2); hole(m, 0.8, 0.8, -3.2, 1.4, 4.2); hole(m, 0.8, 0.8, 3.7, 1.4, 4.2); hole(m, 0.8, 1, -3.7, 4.8, 3.4); hole(m, 0.8, 1, -1.1, 4.8, 3.4); ledge(m, 0.8, 1, 0.7, 4.8, 0.6, 1); ledge(m, 0.8, 1, -5.3, 4.8, 0, -1); for (let i = 0; i < 4; i++) box(m, tone(WALL), 0.95, 0.9 * (i + 1), 1.1, 5.95, -0.4, 2.6 - i * 1.2, { l: 0.95 }); }),
  adobe3: make((m) => { house(m, 13, 3.2, 6.8, 0, -0.4, 0, { rim: 0.4 }); for (const x of [-4, 0, 4]) dome(m, tone(WALL), 1.75, 1.7, x, 2.8, 0, 7); hole(m, 1.3, 2.1, -2, -0.2, 3.4); hole(m, 1.3, 2.1, 3.6, -0.2, 3.4); hole(m, 0.7, 0.7, 0.8, 1.4, 3.4); ledge(m, 0.8, 0.8, 6.5, 1.3, 0, 1); ledge(m, 0.8, 0.8, -6.5, 1.3, 0, -1); }),
  // A small mosque: prayer hall, dome and minaret.
  mosque: make((m) => { house(m, 14, 5.6, 12, 0, -0.4, -1, { rim: 0.9 }); box(m, tone(WALL), 7.4, 1.4, 7.4, 0, 5.2, -1, {}); dome(m, tone(0.62), 3.5, 3.6, 0, 6.6, -1, 10); for (const x of [-4.4, 0, 4.4]) hole(m, 2, x ? 2.8 : 3.6, x, -0.2, 5); for (const z of [-4, 0, 3]) { ledge(m, 0.8, 1.8, 7, 2, z, 1); ledge(m, 0.8, 1.8, -7, 2, z, -1); } const X = 8.9, Z = 3.3; box(m, tone(WALL), 3, 15, 3, X, -0.4, Z, { lean: 0.12 }); box(m, tone(0.62), 3.6, 0.5, 3.6, X, 14.4, Z); box(m, tone(WALL), 1.7, 3, 1.7, X, 14.9, Z); dome(m, tone(0.62), 1.05, 1.7, X, 17.9, Z, 6); }),
  // Where the prisoners are held: one long block, a barred opening for each cell and a steel door in the middle.
  cells: make((m) => { house(m, 18, 3.8, 7.6, 0, -0.4, 0, { rim: 0.8 }); hole(m, 2, 2.6, 0, -0.2, 3.8, 1, tone(0.3)); for (const x of [-7.2, -4.6, 4.6, 7.2]) { hole(m, 1.4, 1, x, 1.8, 3.8); for (const o of [-0.35, 0, 0.35]) hole(m, 0.09, 1, x + o, 1.8, 3.83, 1, tone(0.6)); } box(m, tone(0.5), 2.6, 0.18, 1.1, 0, 2.7, 4.3); }),
  // The bunker that stops the squad: thick concrete with sloping sides, a long firing slit in front and a short one on each side, a heavy slab on top, and sandbags all
  // round. The gun on the roof is drawn on its own, because it turns.
  bunker: make((m) => {
    const t = tone(0.66), bag = tone(0.74), slab = tone(0.7); box(m, t, 9.6, 4.2, 6.6, 0, -0.5, 0, { lean: 0.14, top: 0 }); box(m, slab, 9.7, 0.75, 6.9, 0, 3.65, 0); hole(m, 6, 0.85, 0, 2.1, 3.12); ledge(m, 2.8, 0.7, 4.5, 2.1, 0, 1); ledge(m, 2.8, 0.7, -4.5, 2.1, 0, -1); hole(m, 1.5, 2.4, 0, -0.2, -3.24, -1);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 9 - r; i++) { const a = (i - (8 - r) / 2) * 0.27, X = Math.sin(a) * 5.9, Z = Math.cos(a) * 5.9 - 0.9; box(m, bag, 1.5, 0.62, 0.85, X * 0.86, -0.15 + r * 0.58, Z, { turn: a, lean: 0.12, l: 0.9 + ((i * 7 + r * 3) % 5) * 0.06 }); }
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.42; box(m, bag, 1.05, 0.6, 0.6, Math.sin(a) * 2.5, 4.4, Math.cos(a) * 2.5 - 0.3, { turn: a, lean: 0.12, l: 0.92 + (i % 3) * 0.07 }); } // round the gun
  }),
  // Mud-brick walls. The tall one is a yard wall, the low one runs round gardens. Both are as long as a fence panel, so rows of them fit.
  mudwall: make((m) => { const t = tone(WALL); box(m, t, 0.62, 3.5, 4.4, 0, -0.4, 0, { lean: 0 }); for (const z of [-1.45, 0, 1.45]) box(m, t, 0.62, 0.42, 0.72, 0, 3.1, z); }),
  lowwall: make((m) => { const t = tone(WALL), top = [1.02, 1.22, 0.94], zs = [-2.2, -0.2, 2.2]; for (let i = 0; i < 2; i++) { const a = zs[i], b = zs[i + 1], p = top[i], q = top[i + 1], w = 0.24, l = i ? 0.94 : 1.04; quad(m, t, [[w, -0.4, b], [w, -0.4, a], [w, p, a], [w, q, b]], [1, 0, 0], [0.8 * l, l]); quad(m, t, [[-w, -0.4, a], [-w, -0.4, b], [-w, q, b], [-w, p, a]], [-1, 0, 0], [0.8 * l, l]); quad(m, t, [[-w, p, a], [-w, q, b], [w, q, b], [w, p, a]], [0, 1, 0], [1.1 * l, 1.1 * l]); } quad(m, t, [[-0.24, -0.4, 2.2], [0.24, -0.4, 2.2], [0.24, 0.94, 2.2], [-0.24, 0.94, 2.2]], [0, 0, 1], [0.8, 1]); quad(m, t, [[0.24, -0.4, -2.2], [-0.24, -0.4, -2.2], [-0.24, 1.02, -2.2], [0.24, 1.02, -2.2]], [0, 0, -1], [0.8, 1]); }),
  stall: make((m) => { awning(m, 3.6, 2.6, 0, 0, 2.1, 2.7); box(m, tone(0.5), 3, 0.95, 0.9, 0, -0.1, 0.5); box(m, tone(0.36), 0.8, 0.7, 0.8, -0.9, -0.1, -0.7); }),
  // A long black goat-hair tent, open at the front.
  tent: make((m) => { const t = tone(0.3), X = 4.2, rows = [[2.6, 1.5], [0.7, 2.3], [-2.4, 0.2]]; for (let i = 0; i < 2; i++) { const [z0, y0] = rows[i], [z1, y1] = rows[i + 1]; for (let k = 0; k < 3; k++) { const a = -X + k * X * 2 / 3, b = a + X * 2 / 3, dip = (x) => Math.abs(Math.abs(x) - X) < 0.1 ? -0.35 : 0; quad(m, t, [[a, y0 + dip(a), z0], [b, y0 + dip(b), z0], [b, y1 + dip(b), z1], [a, y1 + dip(a), z1]], [0, 3, i ? -1.8 : 1], [1, 1.25]); } } for (const x of [-X, -1.4, 1.4, X]) box(m, tone(0.45), 0.13, 1.6, 0.13, x * 0.98, -0.2, 2.5, { top: 0 }); for (const s of [-1, 1]) quad(m, t, s > 0 ? [[X, -0.2, 2.3], [X, -0.2, -2.3], [X, 0.2, -2.3], [X, 1.2, 2.3]] : [[-X, -0.2, -2.3], [-X, -0.2, 2.3], [-X, 1.2, 2.3], [-X, 0.2, -2.3]], [s, 0, 0], [0.8, 0.9]); }),
  // A tunnel mouth: timber frame round a black hole, with spoil in front.
  cave: make((m) => { const t = tone(0.42); hole(m, 3, 3, 0, -0.2, 0, 1, tone(0.05)); box(m, t, 0.4, 3.3, 0.5, -1.6, -0.3, 0.2); box(m, t, 0.4, 3.3, 0.5, 1.6, -0.3, 0.2); box(m, t, 3.9, 0.45, 0.6, 0, 2.9, 0.2); }),
  rock: make((m) => rock(m, makeRng(21), 3, 1.9, 2.4, 6)), rock2: make((m) => rock(m, makeRng(37), 5.6, 3.9, 4.4, 7)),
  // A date palm: a thin leaning trunk and eight long fronds that arch out and hang down.
  palm: make((m) => {
    const rng = makeRng(17), leaf = tone(0.3), top = [0.5, 8.2, 0.2]; { const t = tone(0.4), a = [0, 1, 2].map((i) => i * 2.094), lo = a.map((q) => m.at(Math.sin(q) * 0.3, -0.6, Math.cos(q) * 0.3, Math.sin(q), 0, Math.cos(q), t, 0.8)), hi = a.map((q) => m.at(top[0] + Math.sin(q) * 0.17, top[1], top[2] + Math.cos(q) * 0.17, Math.sin(q), 0, Math.cos(q), t, 0.9)); for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; m.tri(lo[i], lo[j], hi[i], hi[i], lo[j], hi[j]); } }
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + rng.range(-0.12, 0.12), r = rng.range(2.5, 3), s = Math.sin(a), c = Math.cos(a), w = 0.55, lift = rng.range(0.5, 1), P = (q, h, o) => [top[0] + s * q + c * o, top[1] + h, top[2] + c * q - s * o], l = rng.range(0.85, 1.15), A = m.at(...P(0.05, 0.1, 0), 0, 1, 0, leaf, 1.25 * l), B = m.at(...P(r * 0.5, lift, w), s * 0.3 + c * 0.4, 1, c * 0.3 - s * 0.4, leaf, 1.15 * l), C = m.at(...P(r * 0.5, lift, -w), s * 0.3 - c * 0.4, 1, c * 0.3 + s * 0.4, leaf, 0.95 * l), D = m.at(...P(r, lift - 1.7, 0), s * 0.8, 0.6, c * 0.8, leaf, 0.6 * l); m.tri(A, C, B, C, D, B); }
  }),
  // An acacia: a flat crown, wider than it is high, on a short forked trunk.
  acacia: make((m) => { const rng = makeRng(9), leaf = tone(0.27); trunk(m, tone(0.36), 2.9, 0.22); crown(m, rng, leaf, [0.1, 0, 0], 8, 4.5, [[4.1, 1.7], [3.4, 2.6], [2.9, 1.5]], { lobes: 0.2 }); }),
  scrub: make((m) => { crown(m, makeRng(4), tone(0.3), [0, 0, 0], 5, 0.85, [[0.55, 0.62], [-0.12, 0.85]], { lobes: 0.15 }); }),
};
export const ROOFTOP = 4.3; // where the bunker's gun stands
// What is left of it: broken walls round a black hole, and the roof in two pieces.
export const ruin = make((m) => {
  const t = tone(0.3), dark = tone(0.07); hole(m, 7.6, 0.1, 0, 0.1, 0); quad(m, dark, [[-4, 0.25, 2.7], [4, 0.25, 2.7], [4, 0.25, -2.7], [-4, 0.25, -2.7]], [0, 1, 0], [1, 1]);
  for (const [w, h, d, x, z, a] of [[3.2, 2.3, 0.9, -3.1, 2.9, 0.1], [2.1, 1.2, 0.9, 1.2, 3.1, -0.15], [1.6, 2.9, 1, 4.1, 2.2, 0.5], [0.9, 2, 3.4, -4.3, -0.6, 0.06], [0.9, 1.1, 2.6, 4.4, -1.2, -0.1], [4.4, 1.6, 0.9, -1.4, -3, 0.04]]) box(m, t, w, h, d, x, -0.4, z, { turn: a, lean: 0.2, l: 0.9 });
  for (const [x, z, w, d, lo, hi] of [[-1.9, -0.4, 4.4, 4.6, 0.3, 2.4], [2.3, 0.3, 3.6, 5, 1.9, 0.4]]) { const X = w / 2, Z = d / 2, k = 0.5; quad(m, t, [[x - X, lo + k, z + Z], [x + X, hi + k, z + Z], [x + X, hi + k, z - Z], [x - X, lo + k, z - Z]], [(lo - hi) / w, 1, 0], [1.25, 1.25]); quad(m, t, [[x - X, lo, z + Z], [x + X, hi, z + Z], [x + X, hi + k, z + Z], [x - X, lo + k, z + Z]], [0, 0, 1], [0.8, 1]); quad(m, t, [[x + X, hi, z - Z], [x - X, lo, z - Z], [x - X, lo + k, z - Z], [x + X, hi + k, z - Z]], [0, 0, -1], [0.7, 0.9]); }
});
