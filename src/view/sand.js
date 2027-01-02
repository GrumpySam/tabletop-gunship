// The canyon's ground, painted once when the mission starts: a pale riverbed, loose stones at the foot of the walls, layered rock, and a
// stony plateau. The walls' own shadows are worked out here too, because they are far bigger than anything the village's shadow drawing handles.
import * as THREE from '../../vendor/three.module.js';
import { heightAt, noise, MAP } from '../sim/level.js';
import { smooth } from '../sim/shapes.js';
import { makeRng } from '../sim/rng.js';
import { SUN } from './paint.js';
const DOT = 2; // metres a painted dot covers. The ground's shader adds everything finer
// How much of the sun the land itself takes away at each place, 0 to 1, on a grid of 4 metres.
export function shadows() {
  const c = 4, w = MAP.w * MAP.cell / c, h = MAP.h * MAP.cell / c, out = new Float32Array(w * h), flat = Math.hypot(SUN.x, SUN.z), ux = SUN.x / flat, uz = SUN.z / flat, climb = SUN.y / flat;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = MAP.x0 + (i + 0.5) * c, z = MAP.z0 + (j + 0.5) * c, y = heightAt(x, z) + 0.6; let most = 0; for (let d = 5; d < 56; d += 5) most = Math.max(most, heightAt(x + ux * d, z + uz * d) - y - climb * d); out[j * w + i] = smooth(most / 5); }
  return (x, z) => { const i = (x - MAP.x0) / c | 0, j = (z - MAP.z0) / c | 0; return i < 0 || j < 0 || i >= w || j >= h ? 0 : out[j * w + i]; };
}
export function sand(g, W, H, L, shade) {
  const w = MAP.w * MAP.cell / DOT, h = MAP.h * MAP.cell / DOT, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const q = cv.getContext('2d'), img = q.createImageData(w, h), D = img.data;
  for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p += 4) {
    const x = MAP.x0 + (i + 0.5) * DOT, z = MAP.z0 + (j + 0.5) * DOT, e = L.edge(x, z), rough = noise(x, z, 9) * 7; let l;
    if (e < 0) { const bed = Math.abs(noise(x + 60, z, 34) + e * 0.012 + 0.25); l = 133 + noise(x, z, 26) * 9 + rough + 20 * Math.max(0, 1 - bed * 5) - 12 * smooth((e + 7) / 7); const d = L.wet?.(x, z) ?? 99; if (d < 30) l += (d < 4 ? 46 * smooth((4 - d) / 2.5) : 0) - (20 + noise(x, z, 4) * 16) * smooth((30 - d + noise(x + 7, z, 12) * 9) / 20) * smooth((d - 1.5) / 3); } // braided channels, darker stones along the edge, and round the water a pale shore and then green ground
    else if (e < 24) { const y = heightAt(x, z), band = Math.sin(y * 0.62 + noise(x, z, 70) * 2.2) + 0.6 * Math.sin(y * 1.43 + noise(x, z, 40) * 1.5); l = 116 + band * 15 + rough; }
    else l = 122 + noise(x, z, 46) * 13 + noise(x + 30, z, 17) * 9 + rough;
    l *= 1 - 0.27 * shade(x, z); D[p] = l + 5; D[p + 1] = l; D[p + 2] = l - 9; D[p + 3] = 255;
  }
  q.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, W, H);
}
// Layers of rock for the sides where the play area is cut out of the land: thick and thin beds, a little uneven, with a few cracks.
export function layers() {
  const cv = document.createElement('canvas'), n = 128, rng = makeRng(12); cv.width = cv.height = n; const g = cv.getContext('2d'), img = g.createImageData(n, n), TAU = Math.PI * 2, beds = [], crack = Array.from({ length: 26 }, () => [rng.next() * n | 0, rng.next() * n | 0, 4 + rng.next() * 12]);
  while (beds.length < n) { const l = rng.range(25, 41), thick = rng.next() < 0.3 ? rng.range(2, 4) : rng.range(6, 19); for (let k = 0; k < thick && beds.length < n; k++) beds.push(l - (k < 1 ? 7 : 0) + k / thick * 3); }
  for (let j = 0, p = 0; j < n; j++) for (let i = 0; i < n; i++, p += 4) { const a = i / n * TAU, y = j + Math.sin(a + 1) * 2.4 + Math.sin(a * 3 + j * 0.04) * 1.1, l = beds[(Math.round(y) + n) % n] + rng.range(-2.2, 2.2) - (crack.some(([x, t, h]) => x === i && j > t && j < t + h) ? 9 : 0); img.data[p] = img.data[p + 1] = img.data[p + 2] = l; img.data[p + 3] = 255; }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
