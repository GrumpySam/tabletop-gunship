import * as THREE from '../../vendor/three.module.js';
import { makeRng } from '../sim/rng.js';
// Tiling noise, so weathering costs one texture lookup instead of several layers of arithmetic per pixel.
let grit = null;
export function noiseTexture() {
  if (grit) return grit; const n = 256, r = makeRng(77), d = new Uint8Array(n * n * 4), grid = Array.from({ length: 2 }, () => Float32Array.from({ length: 4096 }, () => r.next())), s = (t) => t * t * (3 - 2 * t);
  for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) { const i = x >> 2, j = y >> 2, fx = s((x & 3) / 4), fy = s((y & 3) / 4), at = (g, a, b) => g[((b & 63) << 6) | (a & 63)]; for (let k = 0; k < 2; k++) { const g = grid[k], a = at(g, i, j) + (at(g, i + 1, j) - at(g, i, j)) * fx, b = at(g, i, j + 1) + (at(g, i + 1, j + 1) - at(g, i, j + 1)) * fx; d[o + k] = 255 * (a + (b - a) * fy); } d[o + 2] = 255 * r.next(); d[o + 3] = 255; }
  grit = new THREE.DataTexture(d, n, n); grit.wrapS = grit.wrapT = THREE.RepeatWrapping; grit.magFilter = THREE.LinearFilter; grit.minFilter = THREE.LinearMipmapLinearFilter; grit.generateMipmaps = true; grit.needsUpdate = true; return grit;
}
