// Loads the models made by tools/build_models.py. Everything faces +z, in real metres.
import * as THREE from '../../vendor/three.module.js';
export const COLOR = { friend: 0x3f8cff, hostile: 0xd8402f, dark: 0x2c3034, goal: 0xffc23d };
const c = new THREE.Color();
export const grey = (l) => { const v = Math.max(0, Math.min(255, Math.round(l * 255))); return (v << 16) | (v << 8) | v; };
// Thermal stand-in for a painted colour.
export const heat = (color) => color === COLOR.friend || color === COLOR.goal || color === COLOR.hostile ? 0xffffff : grey((((color >> 16) & 255) * 0.3 + ((color >> 8) & 255) * 0.59 + (color & 255) * 0.11) * 0.42 / 255);
let index, blob, loading;
export const loadModels = () => loading ??= Promise.all(['json', 'bin'].map((e) => fetch(new URL(`../../models/models.${e}`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`models.${e} ${r.status}`); return e === 'json' ? r.json() : r.arrayBuffer(); })))
  .then(([j, b]) => { index = j; blob = b; }).catch((e) => { loading = null; throw e; });
// Vertex layout, 24 bytes: position 3 floats, normal 3 bytes, pad, red, green, blue, heat, bone a, bone b, share of b, pad.
export function geometry(name, thermal, rigged = false) {
  const m = index[name], n = m.verts, f = new Float32Array(blob, m.v, n * 6), b = new Uint8Array(blob, m.v, n * 24), sb = new Int8Array(blob, m.v, n * 24);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), rig = rigged ? new Float32Array(n * 3) : null;
  for (let i = 0; i < n; i++) {
    const o = i * 24; for (let k = 0; k < 3; k++) { pos[i * 3 + k] = f[i * 6 + k]; nor[i * 3 + k] = sb[o + 12 + k] / 127; }
    if (thermal) c.setRGB(b[o + 19] / 255, b[o + 19] / 255, b[o + 19] / 255, THREE.SRGBColorSpace); else c.setRGB(b[o + 16] / 255, b[o + 17] / 255, b[o + 18] / 255, THREE.SRGBColorSpace);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; if (rig) { rig[i * 3] = b[o + 20]; rig[i * 3 + 1] = b[o + 21]; rig[i * 3 + 2] = b[o + 22] / 255; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (rig) g.setAttribute('aRig', new THREE.BufferAttribute(rig, 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(blob, m.i, m.tris * 3).slice(), 1)); return g;
}
// A coarser set of triangles over the same corners, for when a model is only a few dozen pixels tall.
// Corners in the same small cube (and on the same bone) become one. Each keeps the corner whose normal fits best.
export function coarse(geo, cell) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, R = geo.attributes.aRig?.array, I = geo.index.array, n = P.length / 3, cube = new Map(), of = new Int32Array(n), pick = new Map(), mean = [];
  for (let i = 0; i < n; i++) {
    const bone = R ? (R[i * 3 + 2] > 0.5 ? R[i * 3 + 1] : R[i * 3]) : 0, key = `${Math.round(P[i * 3] / cell)},${Math.round(P[i * 3 + 1] / cell)},${Math.round(P[i * 3 + 2] / cell)},${bone}`; let c = cube.get(key); if (c === undefined) { cube.set(key, c = mean.length); mean.push([0, 0, 0, 0]); }
    of[i] = c; const m = mean[c]; for (let k = 0; k < 3; k++) m[k] += P[i * 3 + k]; m[3]++;
  }
  const off = (i, p) => Math.hypot(P[i * 3] - p[0], P[i * 3 + 1] - p[1], P[i * 3 + 2] - p[2]), at = mean.map(() => [Infinity, 0, 0, 0]);
  for (const m of mean) for (let k = 0; k < 3; k++) m[k] /= m[3];
  for (let i = 0; i < n; i++) { const d = off(i, mean[of[i]]), a = at[of[i]]; if (d < a[0]) { a[0] = d; for (let k = 0; k < 3; k++) a[k + 1] = P[i * 3 + k]; } }
  const side = (i) => { const x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); return a >= b && a >= c ? (x < 0 ? 0 : 1) : b >= c ? (y < 0 ? 2 : 3) : z < 0 ? 4 : 5; };
  for (let i = 0; i < n; i++) { const key = of[i] * 6 + side(i), d = off(i, at[of[i]].slice(1)), p = pick.get(key); if (!p || d < p[0]) pick.set(key, [d, i]); }
  const out = [], seen = new Set();
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]], A = of[a], B = of[b], C = of[c]; if (A === B || B === C || A === C) continue;
    const lo = Math.min(A, B, C), key = lo === A ? `${A},${B},${C}` : lo === B ? `${B},${C},${A}` : `${C},${A},${B}`; if (seen.has(key)) continue; seen.add(key);
    for (const i of [a, b, c]) out.push(pick.get(of[i] * 6 + side(i))[1]);
  }
  return new THREE.BufferAttribute(new Uint16Array(out), 1);
}
// Leaves out faces that point at the ground. The helicopter never sees them.
export function topside(geo, index) {
  const P = geo.attributes.position.array, I = index.array, out = [];
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (l > 1e-6 && ny / l > -0.8) out.push(I[t], I[t + 1], I[t + 2]);
  }
  return new THREE.BufferAttribute(new Uint16Array(out), 1);
}
// A fence panel as a thin solid board with a worn top edge and one post: 16 triangles in place of ten separate planks.
// Solid on purpose. See-through textures cost a phone more than these few triangles do. Colours come from the full model.
export function panel(full) {
  const F = full.attributes.color.array, mean = [0, 0, 0]; for (let i = 0; i < F.length; i++) mean[i % 3] += F[i] * 3 / F.length;
  const pos = [], nor = [], col = [], quad = (n, pts, l) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...pts[i]); nor.push(...n); const k = l * (pts[i][1] < 0.2 ? 0.7 : 1); col.push(mean[0] * k, mean[1] * k, mean[2] * k); } };
  const w = 0.05, zs = [-2.15, 0.1, 2.15], top = [1.12, 1.02, 1.2];
  for (let i = 0; i < 2; i++) { const a = zs[i], b = zs[i + 1], p = top[i], q = top[i + 1], y = -0.2, l = i ? 0.94 : 1.06; quad([1, 0, 0], [[w, y, b], [w, y, a], [w, p, a], [w, q, b]], l); quad([-1, 0, 0], [[-w, y, a], [-w, y, b], [-w, q, b], [-w, p, a]], l); quad([0, 1, 0], [[-w, p, a], [-w, q, b], [w, q, b], [w, p, a]], l * 1.1); }
  const r = 0.09, h = 1.5, z = 2.15; quad([1, 0, 0], [[r, 0, z + r], [r, 0, z - r], [r, h, z - r], [r, h, z + r]], 0.8); quad([-1, 0, 0], [[-r, 0, z - r], [-r, 0, z + r], [-r, h, z + r], [-r, h, z - r]], 0.8);
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(new THREE.BufferAttribute(Uint16Array.from({ length: pos.length / 3 }, (_, i) => i), 1)); return g;
}
// A pine as three stacked cones, 21 triangles. The trunk is hidden from above.
export function pine(full) {
  const F = full.attributes.color.array, mean = [0, 0, 0]; for (let i = 0; i < F.length; i++) mean[i % 3] += F[i] * 3 / F.length;
  const pos = [], nor = [], col = [], n = 7;
  for (const [y, h, r, turn, l] of [[0.7, 3.6, 1.95, 0, 0.85], [2.9, 3.4, 1.45, 0.4, 1], [5.1, 3.5, 0.95, 0.9, 1.2]]) for (let i = 0; i < n; i++) {
    const at = (j) => { const a = j / n * Math.PI * 2 + turn, w = r * (j % n % 2 ? 0.86 : 1.06); return [Math.sin(a) * w, y - (j % n % 2 ? 0 : 0.18), Math.cos(a) * w]; }, m = (i + 0.5) / n * Math.PI * 2 + turn, s = Math.hypot(h, r);
    for (const [p, k] of [[at(i), 0.7], [at(i + 1), 0.7], [[0, y + h, 0], 1.25]]) { pos.push(...p); nor.push(Math.sin(m) * h / s, r / s, Math.cos(m) * h / s); col.push(mean[0] * k * l, mean[1] * k * l, mean[2] * k * l); }
  }
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(new THREE.BufferAttribute(Uint16Array.from({ length: pos.length / 3 }, (_, i) => i), 1)); return g;
}
// Plain boxes for the frame around the play area. parts: [w, h, d, x, y, z, colour]
export function build(parts) {
  const pos = [], nor = [], col = [];
  for (const [w, h, d, x, y, z, color] of parts) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); c.set(color); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
