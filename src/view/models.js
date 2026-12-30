// Greybox shapes. Everything faces +z. Colour carries meaning: blue friendly, red hostile, grey world.
import * as THREE from '../../vendor/three.module.js';
export const COLOR = { friend: 0x3f8cff, hostile: 0xd8402f, hostileDark: 0x8e2a20, dark: 0x2c3034, land: 0x9a9c93, goal: 0xffc23d };
const c = new THREE.Color();
// Thermal palette: living things and engines glow, the world is cold and dark.
const HOT = new Map([[COLOR.hostile, 0xffffff], [COLOR.hostileDark, 0xc9c9c9], [COLOR.friend, 0xf4f4f4], [0xbfd8ff, 0xffffff], [COLOR.goal, 0xffffff], [COLOR.dark, 0x767676]]);
export const heat = (color) => { if (HOT.has(color)) return HOT.get(color); const l = Math.round((((color >> 16) & 255) * 0.3 + ((color >> 8) & 255) * 0.59 + (color & 255) * 0.11) * 0.42); return (l << 16) | (l << 8) | l; };
// parts: [w, h, d, x, y, z, colour, shape?]
export function build(parts, tone = (v) => v) {
  const pos = [], nor = [], col = [];
  for (const [w, h, d, x, y, z, color, shape] of parts) {
    let g = shape === 'cone' ? new THREE.ConeGeometry(0.5, 1, 7) : shape === 'cyl' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 12) : new THREE.BoxGeometry(1, 1, 1);
    g = g.toNonIndexed(); g.scale(w, h, d); g.computeVertexNormals(); g.translate(x, y, z); c.set(tone(color));
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
// Legs are separate so they can swing. Arms reach forward to hold the rifle.
const person = (body, head) => [[0.56, 0.72, 0.34, 0, 1.12, 0, body], [0.34, 0.34, 0.34, 0, 1.68, 0.04, head], [0.16, 0.18, 0.62, -0.26, 1.28, 0.3, body], [0.16, 0.18, 0.5, 0.3, 1.22, 0.22, body], [0.1, 0.12, 1.05, 0.12, 1.3, 0.55, COLOR.dark]];
export const MODELS = {
  squad: person(COLOR.friend, 0xbfd8ff),
  leg: [[0.23, 0.8, 0.27, 0, -0.4, 0, COLOR.friend]], hostileLeg: [[0.23, 0.8, 0.27, 0, -0.4, 0, COLOR.hostile]],
  body: [...person(COLOR.hostile, COLOR.hostile), [0.23, 0.8, 0.27, -0.2, 0.4, 0, COLOR.hostile], [0.23, 0.8, 0.27, 0.17, 0.4, 0.1, COLOR.hostile]],
  soldier: person(COLOR.hostile, COLOR.hostileDark),
  soft: [[2, 0.7, 4.4, 0, 0.85, 0, COLOR.hostile], [1.8, 0.8, 1.3, 0, 1.55, 0.5, COLOR.hostileDark], [0.2, 0.9, 0.2, 0, 1.7, -1.2, COLOR.dark], [0.2, 0.2, 1.7, 0, 2.15, -0.8, COLOR.dark],
    ...[[-1, 1.4], [1, 1.4], [-1, -1.4], [1, -1.4]].map(([x, z]) => [0.35, 0.9, 0.9, x, 0.45, z, COLOR.dark])],
  armour: [[3, 1, 5.6, 0, 1.1, 0, COLOR.hostile], [0.7, 1, 5.9, -1.5, 0.55, 0, COLOR.dark], [0.7, 1, 5.9, 1.5, 0.55, 0, COLOR.dark], [2, 0.8, 2.4, 0, 1.95, -0.3, COLOR.hostileDark], [0.28, 0.28, 3.6, 0, 2, 2.5, COLOR.dark]],
  tree: [[0.2, 0.5, 0.2, 0, 0.2, 0, 0x55514b], [2, 0.62, 2, 0, 0.45, 0, 0x4a5545, 'cone'], [1.4, 0.55, 1.4, 0, 0.75, 0, 0x55624f, 'cone']],
  bale: [[1, 1, 1, 0, 0.5, 0, 0x6e675a, 'cyl']],
  fence: [[0.12, 0.2, 4.4, 0, 1.7, 0, 0xb9b2a4], [0.12, 0.2, 4.4, 0, 0.9, 0, 0xb9b2a4], [0.25, 2.2, 0.25, 0, 1, 2.1, 0x9c9588]],
  dome: [[1.05, 0.5, 1.05, 0, 0.22, 0, 0x8f8d86, 'cyl'], [0.86, 0.3, 0.86, 0, 0.5, 0, 0x8f8d86, 'cyl'], [0.5, 0.5, 0.5, 0, 0.75, 0, 0x8f8d86, 'cone'], [0.05, 0.35, 0.05, 0, 1.1, 0, 0xffffff], [0.25, 0.05, 0.05, 0, 1.15, 0, 0xffffff]],
  car: [[1.9, 0.8, 4.2, 0, 0.75, 0, 0xa7aaab], [1.6, 0.6, 2.2, 0, 1.4, -0.2, 0x7d8284]],
  roofUnit: [[1, 1, 1, 0, 0.5, 0, 0xb4b3ac]],
  objective: [[3.4, 0.6, 3.4, 0, 0.3, 0, 0xcfcdc4], [0.5, 9, 0.5, 0, 4.8, 0, COLOR.goal], [2.4, 0.3, 0.3, 0, 6.6, 0, COLOR.goal], [1.6, 0.3, 0.3, 0, 7.8, 0, COLOR.goal], [1.4, 1.5, 1.4, 0, 1.3, 0, COLOR.goal]],
  boat: [[3, 0.9, 8, 0, 0.5, 0, COLOR.friend], [2.1, 0.5, 5.6, 0, 0.95, -0.4, COLOR.dark], [1.2, 1.3, 1, 0, 1.4, -1, 0xbfd8ff], [1.6, 0.7, 1.8, 0, 0.6, 4.4, COLOR.friend]],
  helicopter: [[2.4, 2.4, 6, 0, 1.7, 0.6, COLOR.friend], [2, 1.3, 1.6, 0, 1.6, 4, 0xbfd8ff], [0.7, 0.8, 6.5, 0, 2.4, -5, COLOR.friend], [0.25, 2, 1.2, 0, 3.4, -7.8, COLOR.friend], [0.2, 0.2, 5, -1.3, 0.1, 0.8, COLOR.dark], [0.2, 0.2, 5, 1.3, 0.1, 0.8, COLOR.dark], [0.3, 0.7, 0.3, 0, 3.2, 0.6, COLOR.dark]],
  rotor: [[14, 0.12, 0.5, 0, 0, 0, COLOR.dark], [0.5, 0.12, 14, 0, 0, 0, COLOR.dark]],
};
