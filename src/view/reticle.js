// What the crosshair looks like for each weapon. Two parts: a drawing in the middle of the screen (SIGHTS), and a
// mark that lies on the ground under it, as wide as the spot this weapon affects (Footprint).
import * as THREE from '../../vendor/three.module.js';
import { heightAt } from '../sim/level.js';
import { send } from './puffs.js';
const TAU = Math.PI * 2;
// arcs: how many pieces the circle is cut into. fill: how much of each piece is drawn. ticks: [how many, from, to] in shares of the radius.
// inner: a second circle at this share of the radius. turn: turns a second, slowly.
export const MARKS = {
  g20: { arcs: 4, fill: 0.6 }, g25: { arcs: 3, fill: 0.55 }, g30: { arcs: 4, fill: 0.84, ticks: [4, 1, 1.35] },
  r70: { arcs: 1, fill: 1, ticks: [4, 1, 1.25] }, r70f: { arcs: 1, fill: 1, inner: [0.76, 14, 0.5] }, r57: { arcs: 7, fill: 0.72 }, r68: { arcs: 5, fill: 0.86, ticks: [5, 0.82, 1] }, r80: { arcs: 4, fill: 0.36, ticks: [4, 1, 1.8] },
  m114: { arcs: 1, fill: 1, ticks: [4, 0.62, 1] }, m129: { arcs: 1, fill: 1, ticks: [3, 0.5, 1], turn: 0.12 }, m179: { arcs: 1, fill: 1, ticks: [24, 0.93, 1], inner: [0.5, 24, 0.4] },
};
// Drawings around the middle of the screen, in screen pixels. The middle stays empty for the mark on the ground.
const corners = (x, y, l) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => `M${a * (x - l)} ${b * y}H${a * x}V${b * (y - l)}`).join('');
const beams = (from, x, y = x) => `M${-x} 0H${-from}M${from} 0H${x}M0 ${-y}V${-from}M0 ${from}V${y}`;
const ruler = (from, to, step, h = 5) => { let d = ''; for (let i = from; i <= to; i += step) d += `M${-i} ${-h}V${h}M${i} ${-h}V${h}`; return d; };
const DOT = 'M-1 0H1';
export const SIGHTS = {
  g20: DOT + corners(60, 60, 18) + beams(24, 46), // tight brackets
  g25: DOT + `M-24 -24L-42 -42M24 -24L42 -42M-24 24L-42 42M24 24L42 42M0 -30V-44M0 30V44`, // four slanting lines: quick and light
  g30: DOT + corners(66, 52, 26) + corners(58, 44, 12) + beams(30, 48, 38), // a double frame: heavy
  r70: beams(44, 130, 95) + ruler(65, 130, 32.5) + `M-5 -80H5M-5 80H5`, // the long ruled cross
  r70f: beams(44, 118, 78) + [-26, 0, 26].map((x) => `M${x - 9} 96L${x} 82L${x + 9} 96`).join(''), // three flames under it
  r57: `M-118 0H-44M44 0H118` + [-3, -2, -1, 0, 1, 2, 3].map((i) => `M${i * 16} 74V86`).join('') + `M0 -78V-44`, // seven strokes, one for each rocket
  r68: corners(112, 84, 24) + [-2, -1, 0, 1, 2].map((i) => `M${i * 20 - 6} 92H${i * 20 + 6}`).join('') + beams(62, 84, 70), // five bars
  r80: `M-140 0H-26M26 0H140M0 -100V-26M0 26V100` + `M0 -9L9 0L0 9L-9 0Z`, // a needle's cross with a small diamond: it has to hit
  m114: corners(135, 100, 24) + beams(38, 74, 62), // wide corners
  m129: corners(135, 100, 24) + DOT + `M0 -46L-8 -60H8ZM0 46L-8 60H8ZM-46 0L-60 -8V8ZM46 0L60 -8V8Z`, // arrowheads pointing in: it goes where you look
  m179: corners(150, 104, 24) + [-92, -82, -72].map((y) => `M-16 ${y}L0 ${y + 9}L16 ${y}`).join('') + DOT, // chevrons coming down from above
};
export const drawing = (id) => { const d = SIGHTS[id] ?? SIGHTS.g20; return `<svg viewBox="-160 -112 320 224" width="320" height="224" aria-hidden="true"><path class="back" d="${d}"/><path d="${d}"/></svg>`; };
const QUADS = 220, FINE = TAU / 60;
export class Footprint {
  constructor(paint) {
    const g = new THREE.BufferGeometry(), ix = new Uint16Array(QUADS * 6); for (let i = 0; i < QUADS; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    this.pos = new THREE.BufferAttribute(new Float32Array(QUADS * 12), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setIndex(new THREE.BufferAttribute(ix, 1));
    const mat = paint({ color: 0xffffff, clear: true, opacity: 0.8, double: true }); mat.depthTest = false; mat.uniforms.uTint.value.setScalar(0.8);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false; this.r = 0; this.spin = 0; this.time = 0;
  }
  hide() { this.mesh.visible = false; }
  // p: the spot on the ground. r: how far the weapon reaches. thin: width of the lines in metres. yaw: which way the player looks. alarm: our own men are inside, so it pulses.
  show(p, r, id, { thin, yaw, dt, alarm }) {
    const M = MARKS[id] ?? MARKS.g20, A = this.pos.array; let n = 0; this.time += dt; this.r = this.r ? this.r + (r - this.r) * (1 - Math.exp(-dt * 16)) : r; this.spin = M.turn ? this.spin + dt * M.turn * TAU : 0;
    const R = this.r, w = thin / 2, turn = yaw + this.spin; this.mesh.visible = true; this.mesh.material.uniforms.uTint.value.setScalar(alarm && this.time % 0.5 > 0.3 ? 0.16 : 0.8);
    const put = (x, z, y) => { A[n++] = x; A[n++] = y; A[n++] = z; }, room = () => n < QUADS * 12;
    const circle = (R, arcs, fill) => { const span = TAU / arcs * fill, k = Math.max(1, Math.ceil(span / FINE)); for (let i = 0; i < arcs; i++) { const from = turn + i * TAU / arcs - span / 2 + (arcs > 1 ? Math.PI / arcs : 0); let s = 0, c = 0, y = 0; for (let j = 0; j <= k; j++) { const a = from + span * j / k, s2 = Math.sin(a), c2 = Math.cos(a), y2 = heightAt(p.x + s2 * R, p.z + c2 * R) + 0.4; if (j && room()) { put(p.x + s * (R - w), p.z + c * (R - w), y); put(p.x + s * (R + w), p.z + c * (R + w), y); put(p.x + s2 * (R - w), p.z + c2 * (R - w), y2); put(p.x + s2 * (R + w), p.z + c2 * (R + w), y2); } s = s2; c = c2; y = y2; } } };
    circle(R, M.arcs, M.fill); if (M.inner) circle(R * M.inner[0], M.inner[1], M.inner[2]);
    if (M.ticks) for (let i = 0; i < M.ticks[0] && room(); i++) { const a = turn + i * TAU / M.ticks[0], s = Math.sin(a), c = Math.cos(a), r0 = R * M.ticks[1], r1 = R * M.ticks[2], y = heightAt(p.x + s * R, p.z + c * R) + 0.4; for (const q of [r0, r1]) { put(p.x + s * q - c * w, p.z + c * q + s * w, y); put(p.x + s * q + c * w, p.z + c * q - s * w, y); } }
    this.mesh.geometry.setDrawRange(0, n / 2); send(this.pos, n / 3);
  }
}
