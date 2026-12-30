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
// Plain boxes for the frame around the play area. parts: [w, h, d, x, y, z, colour]
export function build(parts) {
  const pos = [], nor = [], col = [];
  for (const [w, h, d, x, y, z, color] of parts) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); c.set(color); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
