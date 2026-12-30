// Draws the simulation inside the play area. The stage sits on the real surface and never moves;
// the world slides beneath it, and shaders discard anything outside the play area.
import * as THREE from '../../vendor/three.module.js';
import { COLOR, build, coarse, geometry, heat } from './models.js';
import { CLIPS, RIG_GLSL, bones, frameOf, rigTexture } from './rig.js';
import { coastAt, COMPOUND, OBJECTIVE, heightAt, noise, ROAD, ROADS, FIELDS, MAP, STEP, footprint, toWorld } from '../sim/level.js';
import { makeRng } from '../sim/rng.js';
import { Puffs, send } from './puffs.js';

export const SUN = new THREE.Vector3(1.6, 2.1, 1.1).normalize(); // towards the light, in battlefield directions
const NEAR = 5, CELL = { squad: 0.07, hostile: 0.07, armour: 0.14, 'armour-top': 0.12, soft: 0.12, 'soft-top': 0.09, helicopter: 0.16, boat: 0.14, house1: 0.3, house2: 0.3, house3: 0.3, ruin: 0.3, barn: 0.3, block: 0.3, church: 0.3 }; // corner size of the coarse models, in metres
const LAMPS = 4, TALL = { tree: 8, tree2: 7, pine: 10, poplar: 13, bush: 1.6, bale: 1.4, stack: 3, pole: 8, well: 2.4, watertower: 17, container: 2.6, guard: 7, crates: 1.6, car: 1.4, objective: 5 }; // rough heights for shadows
const LIFT = 0.012; // terrain sits this far above the real surface, in real metres
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(0, 0, 1), col = new THREE.Color();
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (t, a, b) => Math.max(a, Math.min(b, t));
const S0 = (kind) => kind !== 'bush' && kind !== 'fence'; // raises dust when flattened
const DYNAMIC = { squad: 14, hostile: 110 };
// Tiling noise, so weathering costs one texture lookup instead of several layers of arithmetic per pixel.
let grit = null;
function noiseTexture() {
  if (grit) return grit; const n = 256, r = makeRng(77), d = new Uint8Array(n * n * 4), grid = Array.from({ length: 2 }, () => Float32Array.from({ length: 4096 }, () => r.next())), s = (t) => t * t * (3 - 2 * t);
  for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) { const i = x >> 2, j = y >> 2, fx = s((x & 3) / 4), fy = s((y & 3) / 4), at = (g, a, b) => g[((b & 63) << 6) | (a & 63)]; for (let k = 0; k < 2; k++) { const g = grid[k], a = at(g, i, j) + (at(g, i + 1, j) - at(g, i, j)) * fx, b = at(g, i, j + 1) + (at(g, i + 1, j + 1) - at(g, i, j + 1)) * fx; d[o + k] = 255 * (a + (b - a) * fy); } d[o + 2] = 255 * r.next(); d[o + 3] = 255; }
  grit = new THREE.DataTexture(d, n, n); grit.wrapS = grit.wrapT = THREE.RepeatWrapping; grit.magFilter = THREE.LinearFilter; grit.minFilter = THREE.LinearMipmapLinearFilter; grit.generateMipmaps = true; grit.needsUpdate = true; return grit;
}
// The pieces a body can break into: which bones, the piece's middle before posing, and the bone that carries it.
const PIECES = [{ keep: [1, 3, 4], at: [0.03, 1.28, 0], bone: 1 }, { keep: [2], at: [0, 1.68, 0], bone: 2 }, { keep: [5, 6], at: [-0.2, 1.17, 0], bone: 5 }, { keep: [8, 9, 10], at: [0.1, 0.5, 0], bone: 8 }, { keep: [0, 11, 12, 13], at: [-0.06, 0.62, 0], bone: 11 }, { keep: [7], at: [0, 0, 0.1], bone: 7 }].map((p) => ({ ...p, mask: p.keep.reduce((m, b) => m + 2 ** b, 0) })); // most soldiers drawn at once, fallen ones included
export class Stage {
  constructor(sim, { sizeX, sizeZ, metresPerMetre, options }) {
    this.sim = sim; this.opt = options; this.k = metresPerMetre; this.size = { x: sizeX, z: sizeZ }; this.time = 0; this.thermal = options.look !== 'day'; this.tone = this.thermal ? heat : (v) => v;
    this.root = new THREE.Group();
    this.scaled = new THREE.Group(); this.scaled.scale.setScalar(1 / this.k); this.scaled.position.y = LIFT; this.root.add(this.scaled);
    this.world = new THREE.Group(); this.scaled.add(this.world);
    this.clip = { uArea: { value: new THREE.Matrix4() }, uHalf: { value: new THREE.Vector2(sizeX / 2, sizeZ / 2) }, uFade: { value: options.edge === 'fade' ? 0.09 * Math.min(sizeX, sizeZ) : 0 }, uNoise: { value: noiseTexture() },
      uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, uReach: { value: new Array(LAMPS).fill(1) }, uGlow: { value: this.thermal ? new THREE.Color(1, 1, 1) : new THREE.Color(1, 0.62, 0.3) }, uLit: { value: 0 } }; this.lamps = [];
    // Double sided, so buildings cut by the play area's edge show their insides instead of vanishing.
    this.mat = this.clipped(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'worn');
    // Most scenery is nowhere near the edge. It needs no cutting and no back faces, which lets the graphics chip skip what is hidden.
    this.matIn = this.clipped(new THREE.MeshLambertMaterial({ vertexColors: true }), 'worn', true);
    this.eye = null; this.lods = []; this.pxPerMetre = 99; this.wide = 9;
    const warm = () => this.thermal ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true });
    this.unit = this.clipped(warm(), 'unit'); this.people = this.clipped(warm(), 'people'); this.clip.uRig = { value: rigTexture() };
    this.fxMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); this.models = {};
    this.pool = {}; this.still = []; this.stillAt = null; this.corpses = []; this.tracers = []; this.fires = []; this.scars = []; this.boom = 0; this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.terrain(); this.units(); this.effects(); this.frame();
  }
  model(name) {
    if (this.models[name]) return this.models[name]; const g = this.models[name] = geometry(name, this.thermal, name === 'squad' || name === 'hostile'), cell = CELL[name] ?? 0.18; g.computeBoundingSphere();
    this.lods.push({ g, cell, full: g.index, low: coarse(g, cell) }); return g;
  }
  // Where the sight is looking from, in battlefield metres. Nothing outside its view is handed over for drawing.
  look(pos, quat, tan, height) {
    this.root.updateMatrixWorld(); const inv = (this.inv ??= new THREE.Matrix4()).copy(this.root.matrixWorld).invert(), c = this.sim.center, e = (this.eye ??= new THREE.Vector3()).copy(pos).applyMatrix4(inv), d = (this.dir ??= new THREE.Vector3()).set(0, 0, -1).applyQuaternion(quat).transformDirection(inv);
    e.set(e.x * this.k + c.x, (e.y - LIFT) * this.k, e.z * this.k + c.z); this.wide = tan; const px = height / (2 * tan * 0.42) / Math.max(20, Math.hypot(e.x - c.x, e.y, e.z - c.z)); this.pxPerMetre = px;
    for (const l of this.lods) { const low = l.cell * px < (l.g.index === l.low ? 3.6 : 3); l.g.index = low ? l.low : l.full; }
  }
  // Is a ball at x, y, z inside the round cone that holds the whole picture? pad widens the cone.
  seen(x, y, z, r, pad = 0) {
    if (!this.eye) return true; const e = this.eye, d = this.dir, a = x - e.x, b = y - e.y, c = z - e.z, along = a * d.x + b * d.y + c * d.z; if (along < -r) return false;
    const t = this.wide + pad, side = Math.max(0, along) * t + r * Math.sqrt(1 + t * t); return a * a + b * b + c * c - along * along < side * side;
  }
  // Cuts a material off at the edge of the play area. kind: 'people' adds the skeleton, 'unit' rounds off
  // warm shapes in the thermal view, 'worn' weathers walls and roofs, 'ground' adds fine grass and grit.
  // inside: for things that never reach the edge, so nothing is cut.
  clipped(mat, kind = '', inside = false) {
    const people = kind === 'people', lit = mat.isMeshLambertMaterial, rim = (people || kind === 'unit') && !lit;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.clip); let vs = sh.vertexShader;
      if (people) { vs = vs.replace('#include <common>', '#include <common>\n' + RIG_GLSL).replace('void main() {', 'void main() {\n mat4 rigM = rigMatrix(); vec3 rigN = normalize(mat3(rigM) * normal); vGone = rigGone();').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = rigN;').replace('#include <begin_vertex>', 'vec3 transformed = (rigM * vec4(position, 1.0)).xyz;'); }
      sh.vertexShader = vs.replace('#include <common>', `#include <common>
uniform mat4 uArea; varying vec3 vArea; varying vec3 vCity; varying float vRim; varying float vLamp;
uniform vec4 uLamp[${LAMPS}]; uniform float uReach[${LAMPS}]; uniform float uLit;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 areaP = vec4(transformed, 1.0); vec3 areaN = ${people ? 'rigN' : 'normal'};
          #ifdef USE_INSTANCING
            areaP = instanceMatrix * areaP; areaN = mat3(instanceMatrix) * areaN;
          #endif
          vCity = areaP.xyz; vec4 areaW = modelMatrix * areaP; vArea = (uArea * areaW).xyz; vRim = abs(dot(normalize(mat3(modelMatrix) * areaN), normalize(cameraPosition - areaW.xyz))); vLamp = 0.0;
          ${kind === 'ground' ? '' : `if (uLit > 0.0) { // explosions and fires light up what is around them
            vec3 ln = normalize(mat3(uArea) * mat3(modelMatrix) * areaN);
            for (int i = 0; i < ${LAMPS}; i++) { vec3 to = uLamp[i].xyz - vArea; float d = length(to) / uReach[i]; vLamp += uLamp[i].w * (0.35 + 0.65 * max(0.0, dot(ln, normalize(to)))) * max(0.0, 1.0 - d * d) / (1.0 + 7.0 * d * d); }
          }`}`);
      const paint = { worn: 'vec3 w1 = texture2D(uNoise, (vCity.xz * 0.45 + vCity.y * 0.7) / 64.0).rgb; diffuseColor.rgb *= 0.80 + 0.26 * w1.r + 0.16 * w1.b;',
        ground: 'float g1 = texture2D(uNoise, vCity.xz * 0.0025).g; vec3 g2 = texture2D(uNoise, (vCity.xz * 0.9 + g1 * 3.0) / 64.0).rgb; diffuseColor.rgb *= 0.66 + 0.22 * g1 + 0.26 * g2.r + 0.24 * g2.b;', heat: 'diffuseColor.a *= smoothstep(0.02, 0.4, vColor.r);' }[kind] ?? '';
      if (people) sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vGone;\nvoid main() {\n if (vGone > 0.5) discard;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform vec2 uHalf; uniform float uFade; uniform sampler2D uNoise; varying vec3 vArea; varying vec3 vCity; varying float vRim; varying float vLamp;
uniform vec4 uLamp[${LAMPS}]; uniform float uReach[${LAMPS}]; uniform vec3 uGlow; uniform float uLit;`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${paint}${rim ? ` diffuseColor.rgb *= (0.34 + 0.66 * vRim) * ${people ? '1.95' : '1.7'};` : ''}`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          ${kind === 'ground' ? `float sum = 0.0; if (uLit > 0.0) for (int i = 0; i < ${LAMPS}; i++) { vec3 to = (uLamp[i].xyz - vArea) / uReach[i]; float d2 = dot(to, to); sum += uLamp[i].w * 0.8 * max(0.0, 1.0 - d2) / (1.0 + 7.0 * d2); } gl_FragColor.rgb += diffuseColor.rgb * uGlow * sum;` : 'gl_FragColor.rgb += diffuseColor.rgb * uGlow * vLamp;'}`)
        .replace('#include <clipping_planes_fragment>', inside ? '' : `#include <clipping_planes_fragment>
          vec2 inset = uHalf - abs(vArea.xz); float edgeD = min(inset.x, inset.y);
          if (edgeD < 0.0) discard;
          if (uFade > 0.0) { float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (edgeD / uFade < n) discard; }`);
    };
    mat.customProgramCacheKey = () => `area-clip-${kind}-${rim}-${inside}`;
    return mat;
  }
  inst(name, geo, mat, count, parent = this.world) {
    const im = new THREE.InstancedMesh(geo, mat, count); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) im.setMatrixAt(i, HIDE);
    parent.add(im); im.cap = count; return (this.pool[name] = im);
  }
  put(im, i, x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx) { im.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, yaw), s3.set(sx, sy, sz))); }

  // Scenery that never moves. Only what the sight can see inside the play area is handed to the graphics chip.
  // Each kind is drawn twice: pieces well inside the area, and pieces close enough to its edge to be cut.
  scenery(geo, spots) {
    const make = (mat) => { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length)); im.frustumCulled = false; im.count = 0; im.visible = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, col.set(0xffffff)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); this.world.add(im); return im; };
    const b = geo.boundingSphere, r = b.radius + b.center.length(); for (const p of spots) p.r = r * p.k; this.still.push({ inner: make(this.matIn), edge: make(this.mat), spots });
  }
  // A flattened object tips over in the direction it was hit, then lies still.
  topple(dt) {
    if (!this.falls.length) return; for (const f of this.falls) { f.t = Math.min(1, f.t + dt / f.time); const a = f.t * f.t, q = (this.q5 ??= new THREE.Quaternion()).setFromAxisAngle(f.axis, a * f.lean); m4.compose(v.set(f.x, f.y, f.z), q, s3.set(1, 1 - a * (1 - f.squash), 1)); f.spot.m.copy(m4).multiply(f.rest); }
    this.falls = this.falls.filter((f) => f.t < 1); this.stillAt = null;
  }
  // Sorts out what to draw again once the view has turned or moved a little. The margins cover the time in between.
  refresh() {
    const c = this.sim.center, h = this.sim.half, w = this.stillAt, e = this.eye, d = this.dir;
    if (w && Math.hypot(c.x - w.x, c.z - w.z) < 4 && (!e || (w.e.distanceToSquared(e) < 16 && w.d.dot(d) > 0.9992 && this.wide <= w.wide && this.wide > w.wide * 0.8))) return;
    this.stillAt = { x: c.x, z: c.z, e: e?.clone(), d: d?.clone(), wide: this.wide * 1.02 }; const pad = 0.045 * (1 + this.wide * this.wide) + this.wide * 0.02, cut = NEAR + this.clip.uFade.value * this.k;
    for (const { inner, edge, spots } of this.still) {
      let a = 0, b = 0; for (const p of spots) {
        const gap = Math.max(Math.abs(p.x - c.x) - h.x, Math.abs(p.z - c.z) - h.z); if (gap > p.r + NEAR || !this.seen(p.x, p.m.elements[13], p.z, p.r + NEAR, pad)) continue;
        if (gap < -p.r - cut) { inner.setMatrixAt(a, p.m); inner.setColorAt(a++, p.tint); } else { edge.setMatrixAt(b, p.m); edge.setColorAt(b++, p.tint); }
      }
      for (const [im, n] of [[inner, a], [edge, b]]) { im.count = n; im.visible = n > 0; if (n) { send(im.instanceMatrix, n); send(im.instanceColor, n); } }
    }
    // The ground, square by square, in the same two halves.
    const G = this.land, size = G.size, r = size * 0.75 + 3, i0 = Math.max(0, Math.floor((c.x - h.x - NEAR - MAP.x0) / size)), i1 = Math.min(G.nx - 1, Math.floor((c.x + h.x + NEAR - MAP.x0) / size)), j0 = Math.max(0, Math.floor((c.z - h.z - NEAR - MAP.z0) / size)), j1 = Math.min(G.nz - 1, Math.floor((c.z + h.z + NEAR - MAP.z0) / size)), A = G.inner.geometry.index, B = G.edge.geometry.index; let a = 0, b = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = MAP.x0 + (i + 0.5) * size, z = MAP.z0 + (j + 0.5) * size, p = j * (G.nx + 1) + i, q2 = p + G.nx + 1; if (!this.seen(x, G.pos[p * 3 + 1], z, r + NEAR, pad)) continue;
      const inside = Math.max(Math.abs(x - c.x) - h.x, Math.abs(z - c.z) - h.z) < -size / 2 - cut, to = inside ? A.array : B.array; let o = inside ? a : b; to[o++] = p; to[o++] = q2; to[o++] = p + 1; to[o++] = p + 1; to[o++] = q2; to[o++] = q2 + 1; if (inside) a = o; else b = o;
    }
    for (const [m, n] of [[G.inner, a], [G.edge, b]]) { m.geometry.setDrawRange(0, n); m.visible = n > 0; if (n) send(m.geometry.index, n); }
  }
  // One map for the whole village: grass, strip fields, dirt roads, yards and the beach.
  groundTexture() {
    const S = 2048 / (MAP.h * MAP.cell), W = Math.round(MAP.w * MAP.cell * S), H = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), rng = makeRng(3), X = (x) => (x - MAP.x0) * S, Z = (z) => (z - MAP.z0) * S, plain = this.opt.ground === 'plain', L = this.sim.level;
    const blob = (x, z, r, style) => { g.fillStyle = style; g.beginPath(); g.ellipse(X(x), Z(z), r * S, r * S * (0.5 + rng.next() * 0.5), rng.next() * 3, 0, 7); g.fill(); };
    const spot = () => [MAP.x0 + rng.next() * MAP.w * MAP.cell, MAP.z0 + rng.next() * MAP.h * MAP.cell];
    g.fillStyle = '#868b6c'; g.fillRect(0, 0, W, H);
    if (!plain) { for (let i = 0; i < 9000; i++) { const [x, z] = spot(), wet = noise(x, z, 55), l = 118 + wet * 26 + rng.next() * 30 | 0; blob(x, z, 1.5 + rng.next() * 9, `rgba(${l + 6},${l + 8},${l - 26},.2)`); } }
    for (const f of FIELDS) { // each plot is split into strips of ploughed earth, stubble and crops
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw), tones = [['#75674f', '#5f533f'], ['#a39a68', '#8f8759'], ['#66703f', '#59633a'], ['#b0a277', '#a0936a'], ['#84785c', '#6e634b'], ['#7a8350', '#6c7547']];
      g.save(); g.beginPath(); f.pts.forEach(([x, z], k) => k ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.closePath(); g.clip(); g.translate(X(f.x), Z(f.z)); g.transform(c, -s, s, c, 0, 0);
      let at = -70; const wide = 132 / f.strips; for (let k = 0; k <= f.strips + 1; k++) { const w = wide * (0.7 + rng.next() * 0.6), [a, b] = tones[rng.int(0, 5)]; g.fillStyle = a; g.fillRect(at * S, -80 * S, w * S, 160 * S); if (!plain) { g.fillStyle = b; for (let p = 0; p < w; p += 1.9) { g.globalAlpha = 0.45 + rng.next() * 0.5; g.fillRect((at + p) * S, -80 * S, 0.8 * S, 160 * S); } g.globalAlpha = 1; } at += w; g.fillStyle = 'rgba(150,152,112,.9)'; g.fillRect((at - 0.5) * S, -80 * S, 0.9 * S, 160 * S); }
      g.restore();
    }
    const stroke = (r, w, colour, shift = 0) => { g.strokeStyle = colour; g.lineWidth = w * S; g.lineJoin = g.lineCap = 'round'; g.beginPath(); r.forEach(([x, z], k) => { const [a, b] = r[Math.max(0, k - 1)], [c, d] = r[Math.min(r.length - 1, k + 1)], l = Math.hypot(c - a, d - b) || 1, px = X(x + (d - b) / l * shift), pz = Z(z - (c - a) / l * shift); k ? g.lineTo(px, pz) : g.moveTo(px, pz); }); g.stroke(); };
    // Each family's strip of land behind its plot, worked end to end, and the drive from the lane into the yard.
    const CROP = [['#786a50', '#625540'], ['#a59c6b', '#918a5b'], ['#687241', '#5a643a'], ['#b2a47a', '#a2956d'], ['#867a5e', '#70664d'], ['#7c8551', '#6e7848']];
    for (const f of L.strips) { const [p, q, r, s] = f.pts, [a, b] = CROP[f.crop], n = Math.max(3, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.9)); g.fillStyle = a; g.beginPath(); for (const [x, z] of f.pts) g.lineTo(X(x), Z(z)); g.fill(); if (!plain) { g.strokeStyle = b; g.lineWidth = 0.8 * S; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; g.globalAlpha = 0.45 + rng.next() * 0.5; g.beginPath(); g.moveTo(X(p[0] + (q[0] - p[0]) * t), Z(p[1] + (q[1] - p[1]) * t)); g.lineTo(X(s[0] + (r[0] - s[0]) * t), Z(s[1] + (r[1] - s[1]) * t)); g.stroke(); } g.globalAlpha = 1; } }
    for (const d of L.drives) for (const [w, tone] of [[4.6, 'rgba(160,148,118,.35)'], [3.2, 'rgba(176,162,130,.7)']]) { g.strokeStyle = tone; g.lineWidth = w * S; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (const [x, z] of d) g.lineTo(X(x), Z(z)); g.stroke(); }
    // Trodden earth around the houses, footpaths, vegetable beds.
    for (const b of L.buildings) if (b.kind && !plain) for (let i = 0; i < 16; i++) { const a = rng.next() * 6.3, q = Math.hypot(b.hw, b.hd); blob(b.x + Math.cos(a) * q * (0.5 + rng.next() * 0.65), b.z + Math.sin(a) * q * (0.5 + rng.next() * 0.65), 2 + rng.next() * 3.4, 'rgba(158,146,116,.22)'); }
    for (const q of L.gardens) { g.save(); g.translate(X(q.x), Z(q.z)); g.rotate(-q.yaw); g.fillStyle = '#6a5a44'; g.fillRect(-q.w / 2 * S, -q.d / 2 * S, q.w * S, q.d * S); if (!plain) for (let p = 0.4; p < q.d - 0.6; p += 1.5) { g.fillStyle = rng.next() < 0.5 ? '#66713f' : '#7b8450'; g.fillRect((-q.w / 2 + 0.4) * S, (-q.d / 2 + p) * S, (q.w - 0.8) * S, 0.75 * S); } g.restore(); }
    for (const r of ROADS) { stroke(r, ROAD + 4.5, 'rgba(150,142,112,.32)'); stroke(r, ROAD + 1.6, 'rgba(164,152,122,.5)'); }
    for (const r of ROADS) stroke(r, ROAD - 0.6, '#b3a585');
    if (!plain) {
      for (const r of ROADS) for (const [x, z] of r) for (let i = 0; i < 5; i++) blob(x + (rng.next() - 0.5) * 8, z + (rng.next() - 0.5) * 8, 0.6 + rng.next() * 2.2, rng.next() < 0.5 ? 'rgba(126,114,88,.3)' : 'rgba(202,190,160,.3)');
      for (const r of ROADS) { for (const k of [-1.35, 1.35]) { stroke(r, 0.95, 'rgba(112,100,78,.75)', k); stroke(r, 0.35, 'rgba(205,194,166,.6)', k * 1.45); } stroke(r, 0.8, 'rgba(140,140,98,.55)'); }
      for (const [x, z] of ROADS.flatMap((r) => r.filter((_, k) => k % 7 === 3))) if (rng.next() < 0.6) { const a = x + (rng.next() - 0.5) * 3, b = z + (rng.next() - 0.5) * 3; blob(a, b, 1.5, 'rgba(78,70,56,.6)'); blob(a, b, 1, 'rgba(120,124,122,.8)'); } // puddles
    }
    g.fillStyle = '#9c978a'; g.fillRect(X(-COMPOUND), Z(-COMPOUND), COMPOUND * 2 * S, COMPOUND * 2 * S);
    if (!plain) { for (let i = 0; i < 240; i++) blob((rng.next() - 0.5) * 38, (rng.next() - 0.5) * 38, 0.5 + rng.next() * 2.4, rng.next() < 0.5 ? 'rgba(120,114,100,.35)' : 'rgba(184,178,162,.35)'); for (let i = 0; i < 2; i++) { g.strokeStyle = 'rgba(86,80,68,.32)'; g.lineWidth = 0.7 * S; for (const o of [0, 2.4]) { g.beginPath(); g.moveTo(X(o - i), Z(-20)); g.bezierCurveTo(X(o + 5 - i * 12), Z(-9), X(o - 11 + i * 17), Z(3), X(o + i * 1.4), Z(20)); g.stroke(); } } }
    const shore = (d) => { g.beginPath(); g.moveTo(0, H); for (let x = MAP.x0; x <= MAP.x0 + MAP.w * MAP.cell; x += 3) g.lineTo(X(x), Z(coastAt(x) + d + noise(x, 5, 16) * 1.6)); g.lineTo(W, H); g.fill(); };
    g.fillStyle = 'rgba(176,164,128,.7)'; shore(-19); g.fillStyle = '#c2b592'; shore(-15); g.fillStyle = '#ab9c7a'; shore(-6.5);
    this.shade(g, W, H, S);
    this.cool(g, Math.max(W, H), 0.42);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  // Shadows of everything that stands still, drawn into the ground: long ones away from the sun, and a darker rim where walls meet earth.
  shade(g, W, H, S) {
    const cv = document.createElement('canvas'); cv.width = W / 2; cv.height = H / 2; const h = cv.getContext('2d'), k = S / 2, X = (x) => (x - MAP.x0) * k, Z = (z) => (z - MAP.z0) * k, ox = -SUN.x / SUN.y, oz = -SUN.z / SUN.y, L = this.sim.level; h.fillStyle = h.strokeStyle = '#000'; h.lineCap = 'round';
    for (const b of L.buildings) { const tall = Math.max(1, b.y1 - (b.base ?? b.y0)) * 0.85; for (let i = 0; i <= 10; i++) { const t = tall * i / 10; h.beginPath(); for (const [u, v2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [x, z] = toWorld(b, u * b.hw, v2 * b.hd); h.lineTo(X(x + ox * t), Z(z + oz * t)); } h.fill(); } }
    for (const p of L.props) if (['wall', 'fence', 'brick'].includes(p.kind)) { const b = footprint(p), t = p.kind === 'wall' ? 3.4 : 1.2, long = b.hw > b.hd, ends = [-1, 1].map((e) => toWorld(b, long ? e * b.hw : 0, long ? 0 : e * b.hd)); h.globalAlpha = p.kind === 'fence' ? 0.4 : 1; h.beginPath(); for (const [x, z] of ends) h.lineTo(X(x), Z(z)); for (const [x, z] of ends.reverse()) h.lineTo(X(x + ox * t), Z(z + oz * t)); h.fill(); h.globalAlpha = 1; }
    for (const p of L.props) { const tall = (TALL[p.kind] ?? 0) * p.k; if (!tall) continue; const wide = p.kind === 'pole' ? 0.35 : p.kind === 'poplar' ? 1.8 : p.kind === 'watertower' ? 2 : Math.min(3.4, tall * 0.36); h.lineWidth = wide * 2 * k; h.beginPath(); h.moveTo(X(p.x), Z(p.z)); h.lineTo(X(p.x + ox * tall * 0.8), Z(p.z + oz * tall * 0.8)); h.stroke(); }
    g.save(); g.globalAlpha = this.thermal ? 0.42 : 0.38; g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, W, H); g.globalAlpha = 0.1; for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) g.drawImage(cv, a, b, W, H); g.restore();
  }
  cool(g, n, a) { if (!this.thermal) return; g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(12,12,12,${a})`; g.fillRect(0, 0, n, n); }
  terrain() {
    const L = this.sim.level, seaL = -0.6, step = STEP / MAP.cell, nx = MAP.w / step, nz = MAP.h / step, pos = new Float32Array((nx + 1) * (nz + 1) * 3), uv = new Float32Array((nx + 1) * (nz + 1) * 2), idx = [];
    for (let j = 0, p = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, p++) { const x = MAP.x0 + i * MAP.cell * step, z = MAP.z0 + j * MAP.cell * step; pos.set([x, heightAt(x, z), z], p * 3); uv.set([i / nx, 1 - j / nz], p * 2); if (i < nx && j < nz) idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); gg.setIndex(idx); gg.computeVertexNormals();
    const map = this.groundTexture(), room = nx * nz * 6, half = (inside) => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, gg.attributes[k]); g.setIndex(new THREE.BufferAttribute(new Uint16Array(room), 1).setUsage(THREE.DynamicDrawUsage)); const m = new THREE.Mesh(g, this.clipped(new THREE.MeshLambertMaterial({ map }), 'ground', inside)); m.frustumCulled = false; m.renderOrder = 1; this.world.add(m); return m; };
    this.land = { inner: half(true), edge: half(false), pos, nx, nz, size: MAP.cell * step };
    const sea = this.sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 460), this.clipped(new THREE.MeshLambertMaterial({ map: this.waveTexture() }))); sea.rotation.x = -Math.PI / 2; sea.position.set(0, seaL, 145 + 230); sea.renderOrder = 2; // buildings, then ground, then water: whatever is already covered is skipped
    this.world.add(sea);
    const white = new THREE.Color(0xffffff), at = (x, y, z, yaw, k, tint = white, sx = 1, sz = 1) => ({ x, z, tint, k: k * Math.max(1, sx, sz), m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3(k * sx, k, k * sz)) });
    const rng = makeRng(L.buildings.length * 13 + 5), by = {}, tone = (l, warm = 0) => new THREE.Color(l * (1 + warm), l, l * (1 - warm));
    for (const b of L.buildings) if (b.kind) (by[b.kind] ??= []).push(at(b.x, b.base, b.z, b.yaw, b.k, tone(b.shade * (this.thermal ? 1.05 : 1), this.thermal ? 0 : rng.range(-0.03, 0.06))));
    const PAINT = [0x7d8a94, 0xa8503c, 0xc9c2a8, 0x56663f, 0x8d8f90], green = ['tree', 'tree2', 'pine', 'poplar', 'bush'];
    this.spotOf = new Map(); this.falls = []; for (const p of L.props) { const spot = at(p.x, heightAt(p.x, p.z) - 0.1, p.z, p.yaw, p.k, p.kind === 'car' && !this.thermal ? new THREE.Color(PAINT[p.tint]) : green.includes(p.kind) ? tone(rng.range(0.75, 1.15), this.thermal ? 0 : rng.range(-0.08, 0.14)) : tone(rng.range(0.88, 1.08)), p.sx, p.sz); (by[p.kind] ??= []).push(spot); this.spotOf.set(p, spot); }
    for (const [kind, spots] of Object.entries(by)) this.scenery(this.model(kind), spots);
    { const o = OBJECTIVE, k = 1.35, y = heightAt(o.x, o.z) - 0.1; this.radar = new THREE.Mesh(this.model('radar'), this.mat); this.radar.position.set(o.x - Math.sin(o.yaw) * 1.4 * k, y + 6.7 * k, o.z - Math.cos(o.yaw) * 1.4 * k); this.radar.scale.setScalar(k); this.radar.frustumCulled = false; this.world.add(this.radar); }
    // Sagging wires between the poles.
    const wire = []; for (const [a, b] of L.wires) for (const o of [-0.93, 0.93]) { const end = (p) => new THREE.Vector3(p.x + Math.cos(p.yaw) * o, heightAt(p.x, p.z) + 8.4, p.z - Math.sin(p.yaw) * o), p = end(a), q2 = end(b); for (let i = 0; i < 6; i++) for (const j of [i, i + 1]) { const t = j / 6; wire.push(p.x + (q2.x - p.x) * t, p.y + (q2.y - p.y) * t - 4 * t * (1 - t) * 1.1, p.z + (q2.z - p.z) * t); } }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(wire.length).fill(0.5), 3)); const lines = new THREE.LineSegments(wg, this.clipped(new THREE.LineBasicMaterial({ color: this.thermal ? 0x3a3a3a : 0x2c2c2a }))); lines.frustumCulled = false; this.world.add(lines); this.wire = wg.attributes.position;
    const lz = new THREE.Mesh(new THREE.RingGeometry(10, 10.6, 40), this.clipped(new THREE.MeshBasicMaterial({ color: this.thermal ? 0x8a8a8a : COLOR.goal, transparent: true, opacity: 0.6, depthWrite: false }))); lz.rotation.x = -Math.PI / 2; { const x = L.exfil.to[0], z = L.exfil.to[1] - (L.exfil.kind === 'boat' ? 17 : 0); lz.position.set(x, heightAt(x, z) + 0.9, z); } this.world.add(lz);
    this.chevrons = this.inst('chevron', new THREE.ConeGeometry(0.55, 1.5, 3).rotateX(Math.PI / 2).scale(1, 0.1, 1), this.clipped(new THREE.MeshBasicMaterial({ color: this.thermal ? 0x9a9a9a : COLOR.goal })), 24);
  }
  waveTexture() {
    const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), rng = makeRng(9);
    g.fillStyle = '#5d7280'; g.fillRect(0, 0, n, n); g.fillStyle = 'rgba(180,200,208,.4)';
    if (this.opt.ground !== 'plain') for (let i = 0; i < 70; i++) g.fillRect(rng.next() * n, rng.next() * n, 10 + rng.next() * 26, 2.5);
    this.cool(g, n, 0.76);
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(22, 11.5); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  units() {
    // A ragged soft-edged spot, for shadows and scorch marks.
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; { const g = cv.getContext('2d'), r = makeRng(8); for (let i = 0; i < 26; i++) { const a = r.next() * 6.3, d = r.next() * 11, x = 32 + Math.cos(a) * d, y = 32 + Math.sin(a) * d, w = 9 + r.next() * 9, h = g.createRadialGradient(x, y, 0, x, y, w); h.addColorStop(0, 'rgba(255,255,255,.34)'); h.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = h; g.fillRect(0, 0, 64, 64); } } const soft = new THREE.CanvasTexture(cv);
    for (const [k, n] of Object.entries(DYNAMIC)) { const geo = this.model(k), im = this.inst(k, geo, this.people, n); im.anim = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aAnim', im.anim); im.part = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aPart', im.part); for (let i = 0; i < n; i++) im.setColorAt(i, col.set(0xffffff)); }
    for (const k of ['soft', 'soft-top', 'armour', 'armour-top']) { const im = this.inst(k, this.model(k), this.unit, 24); for (let i = 0; i < 24; i++) im.setColorAt(i, col.set(0xffffff)); }
    { const im = this.inst('scar', new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), this.clipped(new THREE.MeshBasicMaterial({ color: 0xffffff, map: soft, transparent: true, depthWrite: false }), this.thermal ? 'heat' : ''), 60); for (let i = 0; i < 60; i++) im.setColorAt(i, col.set(0xffffff)); }
    // Marks left by a hit: splashes thrown along +z, and single drops. White hot at first, gone once they cool.
    const splash = (seed) => { const c2 = document.createElement('canvas'); c2.width = c2.height = 128; const g = c2.getContext('2d'), r = makeRng(seed), dot = (x, y, w, l, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, w, l, 0, 0, 7); g.fill(); g.restore(); }; g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 3;
      for (let i = 0; i < 11; i++) { const a = r.next() * 6.3, d = r.next() * 9; dot(64 + Math.cos(a) * d, 42 + Math.sin(a) * d, 4 + r.next() * 6, 4 + r.next() * 7, a); }
      for (let i = 0; i < 34; i++) { const a = (r.next() + r.next() - 1) * (i < 26 ? 0.85 : 3), d = 14 + r.next() ** 1.5 * 58, w = (0.7 + r.next() * 2.6) * (1.25 - d / 80); if (w > 0.3) dot(64 + Math.sin(a) * d, 42 + Math.cos(a) * d, w, w * (1.2 + r.next() * 2.6), -a); }
      return new THREE.CanvasTexture(c2); };
    const mark = (map) => this.clipped(new THREE.MeshBasicMaterial({ color: 0xffffff, map, transparent: true, depthWrite: false }), this.thermal ? 'heat' : ''), sheet = () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.splats = []; this.drops = []; for (const [name, map, cap] of [['splat0', splash(3), 40], ['splat1', splash(11), 40], ['splat2', splash(23), 40], ['drop', soft, 260]]) { const im = this.inst(name, sheet(), mark(map), cap); for (let i = 0; i < cap; i++) im.setColorAt(i, col.set(0xffffff)); }
    this.inst('shadow', new THREE.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2), this.clipped(new THREE.MeshBasicMaterial({ color: this.thermal ? 0x141414 : 0x2c2e28, map: soft, transparent: true, opacity: 0.6, depthWrite: false })), 90);
    this.inst('ring', new THREE.RingGeometry(0.95, 1.12, 20).rotateX(-Math.PI / 2), this.clipped(new THREE.MeshBasicMaterial({ color: this.tone(COLOR.friend) })), 8);
    this.craft = {};
    const part = (name, x = 0, y = 0, z = 0) => { const p = new THREE.Mesh(this.model(name), this.unit); p.frustumCulled = false; p.position.set(x, y, z); return p; };
    for (const k of ['boat', 'helicopter']) { const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.add(part(k)); if (k === 'helicopter') g.add(this.rotor = part('rotor', 0, 3.75, 0.3), this.tail = part('tail-rotor', 0.24, 3.95, -9.05)); g.visible = false; this.world.add(g); this.craft[k] = g; }
  }
  effects() {
    const box = new THREE.BoxGeometry(1, 1, 1), puffs = this.puffs = new Puffs(this.clip, this.k, this.thermal); puffs.floor = heightAt; this.world.add(puffs.mesh);
    const colour = (im) => { for (let i = 0; i < im.count; i++) im.setColorAt(i, col.set(0xffffff)); return im; };
    colour(this.inst('tracer', box, this.fxMat, 160));
    this.bits = []; { const im = this.inst('chunk', build([[1.1, 0.12, 0.8, 0, 0, 0, this.thermal ? 0xffffff : 0x4a4a42], [0.3, 0.3, 0.7, 0.3, 0.1, 0.1, this.thermal ? 0xd0d0d0 : 0x33332e]]), this.unit, 40); for (let i = 0; i < 40; i++) im.setColorAt(i, col.set(0xffffff)); }
    this.inst('missile', build([[0.5, 0.5, 2.6, 0, 0, 0, 0xf4f1e8], [1.4, 0.1, 0.5, 0, 0, -1.1, COLOR.dark], [0.1, 1.4, 0.5, 0, 0, -1.1, COLOR.dark]]), new THREE.MeshBasicMaterial({ vertexColors: true }), 20);
  }
  frame() {
    if (this.opt.look === 'full') this.root.add(new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0c0d0d, side: THREE.BackSide })));
    const { x, z } = this.size, t = 0.006;
    const base = new THREE.Mesh(new THREE.BoxGeometry(x, LIFT * 0.4, z), new THREE.MeshLambertMaterial({ color: 0x24282b })); base.position.y = LIFT * 0.2;
    const rim = build([[x + 2 * t, LIFT, t, 0, LIFT / 2, z / 2 + t / 2, 0x3b4146], [x + 2 * t, LIFT, t, 0, LIFT / 2, -z / 2 - t / 2, 0x3b4146], [t, LIFT, z, x / 2 + t / 2, LIFT / 2, 0, 0x3b4146], [t, LIFT, z, -x / 2 - t / 2, LIFT / 2, 0, 0x3b4146]]);
    // Cut earth: four walls from the base up to wherever the ground meets the edge.
    this.edgeN = 64; const quads = []; for (let s = 0; s < 4; s++) for (let i = 0; i < this.edgeN; i++) { const a = (s * (this.edgeN + 1) + i) * 2; quads.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * (this.edgeN + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage)); eg.setIndex(quads);
    this.edge = new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ color: this.thermal ? 0x232423 : 0x6d675c, side: THREE.DoubleSide })); this.edge.frustumCulled = false; this.scaled.add(this.edge);
    this.root.add(base, new THREE.Mesh(rim, new THREE.MeshLambertMaterial({ vertexColors: true })));
  }
  lamp(x, y, z, power, reach, life) { this.lamps.push({ x, y, z, power, reach, life, at: this.time }); if (this.lamps.length > 40) this.lamps.shift(); }
  // Where a hit throws its heat: a splash on the ground pointing away from the round, and loose drops.
  splash(x, z, dx, dz, size, drops) {
    const y = heightAt(x, z); this.puffs.spray(x, y + 2.2, z, dx, dz, drops, 5 + size * 3, (a, b) => { this.drops.push({ x: a, z: b, r: 0.14 + Math.random() * 0.3, at: this.time, yaw: Math.random() * 6 }); if (this.drops.length > 260) this.drops.shift(); });
    this.splats.push({ x: x + dx * size * 0.5, z: z + dz * size * 0.5, yaw: Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.4, r: size * (0.85 + Math.random() * 0.4), flip: Math.random() < 0.5 ? -1 : 1, map: `splat${Math.floor(Math.random() * 3)}`, at: this.time }); if (this.splats.length > 44) this.splats.shift();
  }
  // Loose pieces fly, bounce, roll to a stop and cool. m: which body piece, or none for torn metal.
  toss(piece, x, y, z, vx, vy, vz, size, cold = false) { this.bits.push({ cold, piece, x, y, z, vx, vy, vz, size, at: this.time, q: new THREE.Quaternion().setFromEuler(this.euler.set(Math.random() * 6, Math.random() * 6, 0)), spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), rate: 5 + Math.random() * 9, flat: Math.random() * 6.3, hops: 0 }); if (this.bits.length > 54) this.bits.shift(); }
  burst(x, z, dx, dz, power) {
    const f = this.sim.T.scale.figure, y = heightAt(x, z); this.looseFrame ??= frameOf('tumble', 0.3); this.looseBones ??= bones(CLIPS.tumble, 0.3);
    for (const piece of PIECES) { const a = Math.random() * 6.3, out = 2 + Math.random() * 3.5; this.toss(piece, x, y + piece.at[1] * f, z, dx * power * (0.5 + Math.random() * 0.8) + Math.cos(a) * out, 5 + Math.random() * power * 0.8, dz * power * (0.5 + Math.random() * 0.8) + Math.sin(a) * out, f); }
  }
  fling(dt, n) {
    const P = this.pool, S = this.sim, Q = this.q4 ??= new THREE.Quaternion(), c = this.at2 ??= new THREE.Vector3(), life = this.thermal ? 18 : 24; this.bits = this.bits.filter((b) => this.time - b.at < life);
    for (const b of this.bits) {
      const age = this.time - b.at, rest = (b.piece ? 0.13 : 0.1) * b.size, floor = heightAt(b.x, b.z) + rest, air = b.hops < 3;
      if (air) {
        b.vy -= 17 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.q.premultiply(Q.setFromAxisAngle(b.spin, b.rate * dt));
        if (b.piece && Math.random() < dt * 26) this.puffs.add(b.x, b.y, b.z, { vy: -1, fall: 9, r: [0.24, 0.12], life: 0.45, alpha: 0.9, shade: [1, 0.9] });
        if (b.y < floor) { b.y = floor; b.vy = Math.abs(b.vy) * 0.32; b.vx *= 0.5; b.vz *= 0.5; b.rate *= 0.45; b.hops = b.vy < 1.2 ? 3 : b.hops + 1; if (b.piece) { this.drops.push({ x: b.x, z: b.z, r: 0.45 + Math.random() * 0.45, at: this.time, yaw: b.flat }); if (this.drops.length > 260) this.drops.shift(); } }
      } else { b.y = floor; b.q.slerp(Q.setFromEuler(this.euler.set(b.piece ? Math.PI / 2 : 0, b.flat, 0)), Math.min(1, dt * 9)); }
      const name = b.piece ? 'hostile' : 'chunk', im = P[name], i = n[name] ?? 0; if (i >= im.cap || !S.inView(b.x, b.z, 1.05)) continue; n[name] = i + 1;
      m4.compose(v.set(b.x, b.y, b.z), b.q, s3.setScalar(b.size)); if (b.piece) { c.set(...b.piece.at).applyMatrix4(this.looseBones[b.piece.bone]); m4.multiply((this.m5 ??= new THREE.Matrix4()).makeTranslation(-c.x, -c.y, -c.z)); im.anim.setXYZW(i, this.looseFrame, this.looseFrame, 0, 0); im.part.setX(i, b.piece.mask); }
      im.setMatrixAt(i, m4); im.setColorAt(i, col.setScalar(this.thermal ? b.cold ? 0.35 : 1.15 * Math.max(0.1, 1 - age / life) ** 1.7 : b.piece ? 0.8 : 0.45));
    }
  }
  handle(ev) {
    const P = this.puffs;
    if (ev.type === 'struck') { const e = this.sim.enemies.find((o) => o.id === ev.id), dx = ev.x - ev.at.x, dz = ev.z - ev.at.z, l = Math.hypot(dx, dz) || 1; if (e?.look) e.look.hitAt = this.time; this.splash(ev.x, ev.z, dx / l, dz / l, 0.9, 5); }
    if (ev.type === 'tracer') { // start at the muzzle, with a flash
      const { from: a, to: b } = ev, l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1, r = { armour: 10, soft: 3.4, door: 3 }[ev.side] ?? 1.7, y = { armour: 0.6, soft: 0.3 }[ev.side] ?? 0.2, from = { x: a.x + (b.x - a.x) / l * r, y: a.y + (b.y - a.y) / l * r + y, z: a.z + (b.z - a.z) / l * r }, big = ev.side === 'armour';
      this.tracers.push({ ...ev, from, age: 0, life: 0.14 }); if (!this.sim.inView(from.x, from.z)) return; P.add(from.x, from.y, from.z, { r: big ? [2, 4.6] : [0.75, 0.45], life: big ? 0.16 : 0.055 }); this.lamp(from.x, from.y, from.z, big ? 3 : 0.7, big ? 26 : 7, big ? 0.14 : 0.05); if (big) P.smoke(from.x, from.y - 1, from.z, 5, 1.2, 5, 2, 0.45, 0.85);
      if (!big && Math.random() < 0.4) P.add(b.x + Math.random() * 2 - 1, heightAt(b.x, b.z) + 0.4, b.z + Math.random() * 2 - 1, { vy: 2.4, r: [0.3, 1], life: 0.4, alpha: 0.4, shade: [0.7, 0.5] });
    }
    if (ev.type === 'incoming') P.add(ev.x, heightAt(ev.x, ev.z) + 46, ev.z, { vy: -30, r: [0.5, 0.5], life: 1.5 });
    if (ev.type === 'phase' && ev.phase === 'hold') this.marker = { x: this.sim.transport.x, next: 0 };
    if (ev.type === 'impact') {
      const { x, y, z } = ev;
      if (ev.weapon === 'cannon') { this.lamp(x, y + 1, z, 1.6, 11, 0.1); P.flash(x, y, z, 2.4, 0.1); P.sparks(x, y, z, 10, 16, 0.42, 0.7); P.smoke(x, y, z, 2, 0.8, 3.4, 1.4, 0.5, 0.88); this.scar(x, y, z, 0.7); }
      else if (ev.weapon === 'atgm') { this.last = { x, z, at: this.time }; this.lamp(x, y + 7, z, 7, 75, 0.75);
        P.flash(x, y, z, 30, 0.45); P.sparks(x, y, z, 40, 42, 1, 1.6); P.smoke(x, y, z, 7, 11, 25, 2.2, 0.85, 1, 0.45); P.smoke(x, y, z, 10, 13, 32, 6.5, 0.5, 0.85, 0.7); this.scar(x, y, z, 4.5); this.boom = 1;
      } else { this.lamp(x, y + 3, z, 3.6, 34, 0.3); const s = ev.weapon === 'shell' ? 0.7 : ev.weapon === 'mortar' ? 1.15 : 1; if (ev.weapon === 'mortar') { P.sparks(x, y, z, 16, 30, 0.8, 1.3); P.smoke(x, y, z, 5, 2, 9, 3.4, 0.6, 0.72, 0.25); } this.last = { x, z, at: this.time }; P.flash(x, y, z, 7.5 * s, 0.18); P.sparks(x, y, z, 14, 24, 0.5, 0.9); P.smoke(x, y, z, 3, 2, 7 * s, 2.6, 0.5, 0.9); this.scar(x, y, z, 1.8 * s); }
    }
    if (ev.type === 'rpg') { const y = heightAt(ev.x, ev.z) + 3; P.flash(ev.x, y, ev.z, 2.2, 0.12); P.smoke(ev.x, y - 1, ev.z, 3, 0.6, 2.4, 1.4, 0.4, 0.8); }
    if (ev.type === 'crush') {
      const { p } = ev, spot = this.spotOf.get(p), y = heightAt(p.x, p.z) - 0.05, tall = ['wall', 'brick', 'fence', 'pole', 'tree', 'tree2', 'pine', 'poplar'].includes(p.kind); if (!spot) return;
      this.falls.push({ spot, t: 0, time: p.kind === 'pole' || TALL[p.kind] > 5 ? 0.8 : 0.4, x: p.x, y, z: p.z, lean: tall ? 1.5 : 0, squash: tall ? 1 : p.kind === 'bush' ? 0.2 : 0.4, axis: new THREE.Vector3(Math.cos(ev.yaw), 0, -Math.sin(ev.yaw)), rest: new THREE.Matrix4().makeTranslation(-p.x, -y, -p.z).multiply(spot.m) });
      if (S0(p.kind)) for (let i = 0; i < 7; i++) this.puffs.add(p.x + (Math.random() - 0.5) * 4, y + 0.6, p.z + (Math.random() - 0.5) * 4, { vy: 1.2, r: [0.6, 2.6], life: 1.1, alpha: 0.4, shade: [0.6, 0.45] });
      if (p.kind === 'wall' || p.kind === 'brick') for (let i = 0; i < 5; i++) this.toss(null, p.x + (Math.random() - 0.5) * 4, y + 1, p.z + (Math.random() - 0.5) * 4, Math.sin(ev.yaw) * 4 + Math.random() * 2, 2 + Math.random() * 3, Math.cos(ev.yaw) * 4 + Math.random() * 2, 0.5 + Math.random() * 0.4, true);
      if (p.kind === 'pole') { this.sim.level.wires.forEach((w, i) => { if (w.includes(p)) for (let k = 0; k < 24; k++) this.wire.setY(i * 24 + k, -60); }); this.wire.needsUpdate = true; }
      return;
    }
    if (ev.type === 'kill') {
      const from = ev.at ?? (this.last && this.time - this.last.at < 0.2 && Math.hypot(ev.x - this.last.x, ev.z - this.last.z) < 12 ? this.last : null), heavy = from && ev.weapon !== 'cannon', huge = ev.weapon === 'atgm';
      let dx = from ? ev.x - from.x : -Math.sin(ev.yaw), dz = from ? ev.z - from.z : -Math.cos(ev.yaw); const gap = Math.hypot(dx, dz); if (gap < 0.2) { const a = Math.random() * 6.3; dx = Math.sin(a); dz = Math.cos(a); } else { dx /= gap; dz /= gap; }
      const c = { kind: ev.kind, x: ev.x, z: ev.z, dx: 0, dz: 0, up: 0, fly: 0, at: this.time, tip: (Math.random() - 0.5) * 0.3, turn: Math.random() * 6, yaw: ev.yaw + (Math.random() - 0.5) };
      if (ev.kind === 'soldier') {
        const near = Math.max(0.35, 1 - gap / 9);
        if (heavy) { // thrown clear, turning over in the air, and left where they land
          const go = (huge ? 13 : 6.5) * near * (0.7 + Math.random() * 0.6), back = Math.random() < 0.6; Object.assign(c, { clip: back ? 'tumble' : 'flung', dx: dx * go, dz: dz * go, up: (huge ? 7 : 3.4) * near * (0.7 + Math.random() * 0.6) }); c.fly = 0.5 + Math.sqrt(c.up) * 0.28; c.span = c.fly * 1.28; c.yaw = Math.atan2(back ? -dx : dx, back ? -dz : dz) + (Math.random() - 0.5) * 0.7;
        } else if (from) { // the autocannon knocks them off their feet
          const go = 1.2 + Math.random() * 1.6; c.clip = ['jolt', 'spin', 'drop', 'tumble'][Math.floor(Math.random() * 3.35)]; Object.assign(c, { dx: dx * go, dz: dz * go, up: c.clip === 'tumble' ? 1.3 : 0.25, fly: 0.45 }); c.span = c.clip === 'tumble' ? 0.8 : CLIPS[c.clip].once; if (c.clip === 'tumble') c.fly = 0.62; c.yaw = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.9;
        } else c.clip = ['fall', 'drop', 'spin'][Math.floor(Math.random() * 3)];
        c.span ??= CLIPS[c.clip].once; this.splash(ev.x, ev.z, dx, dz, from ? (heavy ? 2.6 : 2) : 0.9, from ? (heavy ? 16 : 13) : 4);
      }
      // Direct hits sometimes break the body apart: often from the big weapons, now and then from the autocannon.
      const broken = c.kind === 'soldier' && ev.weapon && from && Math.random() < ({ atgm: 0.8, rockets: 0.45, cannon: 0.14 }[ev.weapon] ?? 0) * (gap < 2 ? 1.25 : gap < 5 ? 1 : 0.4);
      if (broken) this.burst(ev.x, ev.z, dx, dz, huge ? 13 : heavy ? 8 : 5); else this.corpses.push(c); if (this.corpses.length > 36) this.corpses.shift();
      if (ev.kind !== 'soldier') { const y = heightAt(ev.x, ev.z); for (let i = 0; i < 9; i++) { const a = Math.random() * 6.3, o = 4 + Math.random() * 9; this.toss(null, ev.x, y + 2.5, ev.z, Math.cos(a) * o, 8 + Math.random() * 12, Math.sin(a) * o, 0.7 + Math.random() * 1.1); } P.flash(ev.x, y + 1, ev.z, 9, 0.3); this.lamp(ev.x, y + 4, ev.z, 4.5, 45, 0.55); P.sparks(ev.x, y + 1, ev.z, 22, 24, 0.5, 1.1); P.smoke(ev.x, y, ev.z, 4, 3, 8, 3.5, 0.55, 0.95); this.fires.push({ x: ev.x, y, z: ev.z, until: this.time + 14, next: 0 }); }
    }
    if (ev.type === 'detonate') {
      const { x, z } = ev, y = heightAt(x, z); this.lamp(x, y + 9, z, 9, 100, 1.2); P.flash(x, y + 4, z, 34, 0.5); P.sparks(x, y + 3, z, 60, 46, 0.9, 2); P.smoke(x, y, z, 10, 9, 26, 7, 0.6, 0.95); this.scar(x, y, z, 7); this.boom = 1; this.radar.visible = false; for (let i = 0; i < 3; i++) this.fires.push({ x: x + i * 2 - 2, y: y + 1, z: z + i - 1, until: this.time + 60, next: 0 });
    }
  }
  // Warm ground left by an explosion. It cools until it is gone.
  scar(x, y, z, r) { if (y > heightAt(x, z) + 1.5) return; this.scars.push({ x, z, r, at: this.time }); if (this.scars.length > 60) this.scars.shift(); }
  segment(im, i, a, b, w, colour) {
    v.set(b.x - a.x, b.y - a.y, b.z - a.z); const l = v.length() || 1e-3; q.setFromUnitVectors(fwd, v.divideScalar(l));
    im.setMatrixAt(i, m4.compose(v.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), q, s3.set(w, w, l))); im.setColorAt(i, col.set(colour).multiplyScalar(2.6));
  }
  // Lays a flat mark on the slope of the ground.
  lay(im, i, x, z, yaw, sx, sz, lift) { const r = 1.5, Q = this.q3 ??= new THREE.Quaternion(); q.setFromUnitVectors(up, v.set(heightAt(x - r, z) - heightAt(x + r, z), r * 2, heightAt(x, z - r) - heightAt(x, z + r)).normalize()).multiply(Q.setFromAxisAngle(up, yaw)); im.setMatrixAt(i, m4.compose(v.set(x, heightAt(x, z) + lift, z), q, s3.set(sx, 1, sz))); }
  update(dt) {
    const S = this.sim, P = this.pool, f = S.T.scale.figure; this.time += dt;
    this.root.updateMatrixWorld(); this.clip.uArea.value.copy(this.root.matrixWorld).invert();
    this.puffs.frozen = dt === 0; this.world.position.set(-S.center.x, 0, -S.center.z);
    this.refresh(); this.sea.material.map.offset.set(this.time * 0.006, Math.sin(this.time * 0.5) * 0.012); this.radar.rotation.y = this.time * 1.4;
    const n = {}, add = (name, ...a) => { const i = n[name] ?? 0; if (i >= P[name].cap) return; n[name] = i + 1; this.put(P[name], i, ...a); };
    const cooled = (age, span) => { const t = Math.min(1, age / span); return this.thermal ? 0.9 * (1 - t) ** 2 + 0.1 : 1 - t * 0.35; };
    // One soldier: matrix, tint, and which frames of the skeleton to show.
    const figure = (kind, x, y, z, yaw, a, b, mix, twist, glow = 1) => { const i = n[kind] ?? 0, im = P[kind]; if (i >= im.cap || !this.seen(x, y + 2, z, 4 * f)) return; n[kind] = i + 1; this.put(im, i, x, y, z, yaw, f); im.setColorAt(i, col.setScalar(glow)); im.anim.setXYZW(i, a, b, mix, twist); im.part.setX(i, 0); };
    // Picks a clip from what the simulation says a soldier is doing, and keeps the feet in step with the ground.
    const person = (kind, e) => {
      const A = (e.look ??= { x: e.x, z: e.z, leg: e.yaw, clip: 'aim', was: 0, mix: 1, step: Math.random(), pace: 0, idle: Math.random() }), dx = e.x - A.x, dz = e.z - A.z, d = Math.hypot(dx, dz); A.x = e.x; A.z = e.z;
      A.pace += ((dt > 0 ? d / dt : 0) - A.pace) * Math.min(1, dt * 8); const moving = e.moving && A.pace > 0.45, friend = kind === 'squad', fighting = friend ? !!e.target : e.engaged && !e.fleeing;
      let clip = this.time - (A.hitAt ?? -9) < 0.3 ? 'hit' : !moving && S.time - (e.throwAt ?? -9) < 0.75 ? 'throw' : e.planting && !moving ? 'plant' : moving ? (A.pace > (friend ? 5 : 4.2) ? 'run' : fighting ? 'stalk' : friend ? 'walk' : A.pace > 2.6 ? 'run' : 'stalk') : friend && ((S.phase === 'hold' && !e.post && e.id % 3 === 0) || (S.bound && !e.post?.q && e.id !== 3)) ? 'prone' : e.id % 3 === 1 && !friend ? 'aim' : 'kneel';
      const C = CLIPS[clip]; let want = e.yaw, back = 1; if (C.stride) { if (d > 1e-4) want = Math.atan2(dx, dz); if (clip !== 'run' && Math.abs(wrap(want - e.yaw)) > 1.75) { want += Math.PI; back = -1; } if (d < 1e-4) want = A.leg; }
      A.leg += wrap(want - A.leg) * Math.min(1, dt * 7); if (C.stride) A.step += back * d / (C.stride * f); A.idle += dt * 0.35;
      if (clip !== A.clip) { A.was = A.now ?? frameOf(A.clip, 0); A.clip = clip; A.mix = 0; } A.mix = Math.min(1, A.mix + dt / (clip === 'prone' ? 0.45 : 0.22)); A.now = frameOf(clip, clip === 'hit' ? (this.time - A.hitAt) / C.once : clip === 'throw' ? (S.time - e.throwAt) / C.once : C.stride ? A.step : A.idle);
      figure(kind, e.x, heightAt(e.x, e.z), e.z, A.leg, A.was, A.now, A.mix * A.mix * (3 - 2 * A.mix), clip === 'run' || clip === 'prone' || clip === 'plant' ? 0 : clamp(wrap(e.yaw - A.leg), -1.25, 1.25));
      if (clip === 'run' && Math.random() < dt * 5 && S.inView(e.x, e.z)) this.puffs.add(e.x, heightAt(e.x, e.z) + 0.3, e.z, { vy: 0.7, r: [0.35, 1.3], life: 0.7, alpha: 0.22, shade: [0.62, 0.5] });
    };
    // Vehicles lie on the slope and turn their guns separately from the hull.
    const vehicle = (type, x, z, hull, gun, glow, { lift = 0, wreck = null } = {}) => {
      const i = n[type] ?? 0; if (i >= P[type].cap || !this.seen(x, heightAt(x, z) + 2, z, 9 * f + (wreck ? 24 : 0))) return; n[type] = n[type + '-top'] = i + 1; const k = f * 0.86, r = 5, y = heightAt(x, z), nx = heightAt(x - r, z) - heightAt(x + r, z), nz = heightAt(x, z - r) - heightAt(x, z + r);
      const Q = this.q1 ??= new THREE.Quaternion(), Q2 = this.q2 ??= new THREE.Quaternion(), T = type === 'armour' ? [0, 1.58, 0.15] : [0, 1.02, -1.2]; Q.setFromUnitVectors(up, v.set(nx, r * 2, nz).normalize()).multiply(Q2.setFromAxisAngle(up, hull)); if (lift) Q.multiply(Q2.setFromAxisAngle(s3.set(1, 0, 0), lift)); if (wreck) Q.multiply(Q2.setFromAxisAngle(s3.set(0, 0, 1), wreck.tip));
      P[type].setMatrixAt(i, m4.compose(v.set(x, y, z), Q, s3.setScalar(k))); P[type].setColorAt(i, col.setScalar(glow));
      const top = v.set(...T).multiplyScalar(k).applyQuaternion(Q), blown = !!wreck; if (blown) { const h = Math.min(1, wreck.age / 1.3); top.set(Math.sin(wreck.turn) * 8 * h, 1 + 22 * h * (1 - h), Math.cos(wreck.turn) * 8 * h); Q.setFromEuler(this.euler.set(h * 6.6, wreck.turn, 0)); } else Q.multiply(Q2.setFromAxisAngle(up, gun - hull));
      P[type + '-top'].setMatrixAt(i, m4.compose(top.add(this.at ??= new THREE.Vector3()).set(top.x + x, top.y + y, top.z + z), Q, s3.setScalar(k))); P[type + '-top'].setColorAt(i, col.setScalar(glow));
    };
    for (const m of S.squad) {
      if (m.aboard) continue; const y = heightAt(m.x, m.z);
      if (!m.alive) { m.fellAt ??= this.time; const age = this.time - m.fellAt, c = frameOf('fall', age / CLIPS.fall.once); figure('squad', m.x, y, m.z, m.yaw, c, c, 0, 0, cooled(age - 3, 40)); continue; }
      person('squad', m); if (!this.thermal) add('ring', m.x, y + 0.4, m.z, 0, f * (0.6 + 0.4 * m.hp / S.T.squad.hp));
      // Infrared strobe: how the squad is told apart from hostiles in the thermal view.
      const beat = Math.floor((this.time + m.id * 0.06) / 0.9); if (this.thermal && m.beat !== beat) { m.beat = beat; this.puffs.add(m.x, y + 4.6, m.z, { r: [1.9, 1.5], life: 0.16 }); }
      add('shadow', m.x, y + 0.2, m.z, 0, 0.55 * f);
    }
    for (const e of S.enemies) {
      const y = heightAt(e.x, e.z), r = S.T.enemies[e.type].radius * f; if (e.type === 'soldier') { person('hostile', e); add('shadow', e.x, y + 0.2, e.z, 0, r * 0.6); continue; }
      const A = (e.look ??= { x: e.x, z: e.z, hull: e.yaw, pace: 0, dust: 0 }), dx = e.x - A.x, dz = e.z - A.z, d = Math.hypot(dx, dz), was = A.pace; A.x = e.x; A.z = e.z; A.pace += ((dt > 0 ? d / dt : 0) - A.pace) * Math.min(1, dt * 5);
      if (A.pace > 0.3 && d > 1e-4) { let want = Math.atan2(dx, dz); if (A.pace < 2 && Math.abs(wrap(want - A.hull)) > 1.6) want += Math.PI; A.hull += wrap(want - A.hull) * Math.min(1, dt * (A.pace < 2 ? 0.6 : 3.2)); }
      A.nod = (A.nod ?? 0) * Math.exp(-dt * 3) + (was - A.pace) * 0.05; const gun = (A.gun = (A.gun ?? e.yaw) + clamp(wrap(e.yaw - (A.gun ?? e.yaw)), -dt * 1.5, dt * 1.5)), shake = A.pace > 2 ? Math.sin(this.time * 17 + e.id) * 0.008 : 0;
      vehicle(e.type, e.x, e.z, A.hull, gun, 1, { lift: clamp(A.nod, -0.09, 0.09) + shake }); add('shadow', e.x, y + 0.25, e.z, 0, r * 1.05);
      A.dust += d; if (A.dust > 2.2 && S.inView(e.x, e.z)) { A.dust = 0; const q2 = r * 0.9; this.puffs.smoke(e.x - Math.sin(A.hull) * q2, y, e.z - Math.cos(A.hull) * q2, 1, 1, 4.6, 2.2, 0.3, 0.6, 0.2); }
    }
    for (const d of this.corpses) { if (!S.inView(d.x, d.z, 1.1)) continue; const age = this.time - d.at; if (d.kind === 'soldier') { const c = frameOf(d.clip, age / d.span), t = d.fly ? Math.min(1, age / d.fly) : 1, go = d.up > 1 ? t : 1 - (1 - t) ** 2, x = d.x + d.dx * go, z = d.z + d.dz * go, y = heightAt(x, z);
        if (d.fly && t >= 1 && !d.down) { d.down = true; if (d.up > 1) { this.puffs.smoke(x, y, z, 2, 0.6, 2.2, 0.9, 0.35, 0.62); this.splats.push({ x, z, yaw: d.yaw, r: 1.3, flip: 1, map: 'splat1', at: this.time }); } }
        if (d.up > 1 && t < 1 && Math.random() < dt * 40) this.puffs.add(x, y + 1.5 + d.up * 4 * t * (1 - t), z, { r: [0.3, 0.7], life: 0.35, alpha: 0.5, shade: [0.97, 0.7] });
        figure('hostile', x, y + d.up * 4 * t * (1 - t), z, d.yaw, c, c, 0, 0, cooled(age - 2, 20)); if (t < 1) add('shadow', x, y + 0.2, z, 0, f * 0.5); } else vehicle(d.kind, d.x, d.z, d.yaw, d.yaw, this.thermal ? cooled(age, 45) : 0.35, { wreck: { age, tip: d.tip, turn: d.turn } }); }
    this.fling(dt, n); this.topple(dt);
    this.scars = this.scars.filter((s) => this.time - s.at < 16);
    for (const s of this.scars) { const i = n.scar ?? 0; if (i >= P.scar.cap) break; n.scar = i + 1; this.lay(P.scar, i, s.x, s.z, s.x, s.r, s.r * 0.8, 0.22); const t = Math.min(1, (this.time - s.at) / 14); P.scar.setColorAt(i, this.thermal ? col.setScalar(1.7 * (1 - t) ** 2.4) : col.set(0x3b3630)); }
    // Splashes spread for a moment, then cool from white to nothing.
    const HOT = this.thermal ? 13 : 30; this.splats = this.splats.filter((d) => this.time - d.at < HOT); this.drops = this.drops.filter((d) => this.time - d.at < HOT * 0.7);
    const warmth = (age, span) => this.thermal ? col.setScalar(2.3 * Math.max(0, 1 - age / span) ** 2.2) : col.set(0x3a1512);
    for (const d of this.splats) { const i = n[d.map] ?? 0; if (i >= P[d.map].cap) continue; n[d.map] = i + 1; const age = this.time - d.at, r = d.r * (0.45 + 0.55 * Math.min(1, age / 0.22)) * (1 + Math.min(0.25, age * 0.04)); this.lay(P[d.map], i, d.x, d.z, d.yaw, r * d.flip, r, 0.26); P[d.map].setColorAt(i, warmth(age, HOT)); }
    for (const d of this.drops) { const i = n.drop ?? 0; if (i >= P.drop.cap) break; n.drop = i + 1; this.lay(P.drop, i, d.x, d.z, d.yaw, d.r, d.r * 1.3, 0.24); P.drop.setColorAt(i, warmth(this.time - d.at, HOT * 0.7)); }
    this.fires = this.fires.filter((b) => b.until > this.time);
    for (const b of this.fires) if (this.time > b.next) { b.next = this.time + 0.16; this.puffs.add(b.x + Math.random() * 2 - 1, b.y + 2.5, b.z + Math.random() * 2 - 1, { vy: 4, vx: 0.8, r: [1.8, 0.6], life: 0.5, shade: [1, 0.93] }); if (Math.random() < 0.35) this.puffs.smoke(b.x, b.y + 4, b.z, 1, 1.4, 4.5, 2.8, 0.35, 0.7, 0.2); }
    const tr = S.transport;
    for (const k in this.craft) {
      const g = this.craft[k]; g.visible = tr.visible && tr.kind === k; if (!g.visible) { g.was = null; continue; }
      const y = Math.max(0, heightAt(tr.x, tr.z)), was = g.was ?? tr, pace = dt > 0 ? Math.hypot(tr.x - was.x, tr.z - was.z) / dt : 0; g.was = { x: tr.x, z: tr.z }; g.pace = (g.pace ?? pace) + (pace - (g.pace ?? pace)) * Math.min(1, dt * 3);
      g.position.set(tr.x, y + tr.y + (k === 'boat' ? Math.sin(this.time * 3) * 0.12 - 0.5 : 0.1 + Math.sin(this.time * 1.7) * Math.min(0.35, tr.y * 0.1)), tr.z); g.rotation.set(k === 'boat' ? -Math.min(0.16, g.pace * 0.008) + Math.sin(this.time * 4) * 0.02 : Math.min(0.2, g.pace * 0.009) - (tr.y > 1 && tr.y < 22 && S.phase !== 'leave' && S.phase !== 'move1' ? 0.16 : 0), tr.yaw, Math.sin(this.time * 1.1) * 0.03); g.scale.setScalar(f * 0.8); add('shadow', tr.x, y + 0.3, tr.z, 0, k === 'boat' ? 4 : 7);
      if (k === 'boat' && g.pace > 2) for (const o of [-1, 1]) this.puffs.add(tr.x - Math.sin(tr.yaw) * 7 + Math.cos(tr.yaw) * o * 1.4, 0.2, tr.z - Math.cos(tr.yaw) * 7 - Math.sin(tr.yaw) * o * 1.4, { vx: Math.cos(tr.yaw) * o * 1.5, vz: -Math.sin(tr.yaw) * o * 1.5, r: [0.8, 3], life: 1.6, alpha: 0.35, shade: [0.8, 0.62] });
      if (k === 'helicopter' && tr.y < 20 && Math.random() < dt * 34) { const a = Math.random() * 6.3; this.puffs.add(tr.x + Math.cos(a) * 9, y + 0.5, tr.z + Math.sin(a) * 9, { vx: Math.cos(a) * 15, vz: Math.sin(a) * 15, vy: 1, drag: 1.4, r: [1.4, 5], life: 1.5, alpha: 0.3, shade: [0.66, 0.5] }); }
    }
    if (this.rotor) { this.rotor.rotation.y = this.time * 27; this.tail.rotation.x = this.time * 44; }
    // Signal smoke marks the pickup point during the last stand.
    if (this.marker && (S.phase === 'hold' || S.phase === 'board') && this.time > this.marker.next) { const [x, z] = S.level.exfil.to, zz = z + (S.level.exfil.kind === 'boat' ? -17 : 12); this.marker.next = this.time + 0.14; this.puffs.add(x + 5, heightAt(x + 5, zz) + 0.6, zz, { vy: 2.6, vx: 2.2, drag: 0.25, r: [0.8, 5.5], life: 4.2, alpha: 0.4, shade: [0.99, 0.6] }); }
    if ((S.phase === 'move1' || S.phase === 'move2') && S.path) {
      let x = S.center.x, z = S.center.z, want = 10 - (this.time * 3) % 8, walked = 0;
      for (let k = S.leg; k < S.path.length; k++) { const [tx, tz] = S.path[k], d = Math.hypot(tx - x, tz - z); while (want < walked + d) { const t = (want - walked) / d; add('chevron', x + (tx - x) * t, heightAt(x + (tx - x) * t, z + (tz - z) * t) + 0.5, z + (tz - z) * t, Math.atan2(tx - x, tz - z)); want += 8; if ((n.chevron ?? 0) >= 14) break; } walked += d; x = tx; z = tz; if ((n.chevron ?? 0) >= 14) break; }
    }
    // Effects
    let i = 0; const T = P.tracer;
    for (const t of this.tracers) { t.age += dt; const a = Math.min(1, t.age / t.life), b = Math.min(1, a + 0.2), L = (k) => ({ x: t.from.x + (t.to.x - t.from.x) * k, y: t.from.y + (t.to.y - t.from.y) * k, z: t.from.z + (t.to.z - t.from.z) * k }); if (i < T.cap && S.inView(t.from.x, t.from.z)) this.segment(T, i++, L(a), L(b), t.side === 'armour' ? 0.32 : 0.09, this.thermal ? (t.side === 'squad' ? 0xffffff : 0xb8b8b8) : t.side === 'squad' ? 0x9cc8ff : 0xff7a5c); }
    this.tracers = this.tracers.filter((t) => t.age < t.life);
    let mi = 0;
    for (const p of S.lobs) if (mi < P.missile.cap && S.time >= p.at) { const o = S.lobAt(p); q.setFromAxisAngle(up, this.time * 9); P.missile.setMatrixAt(mi++, m4.compose(v.set(o.x, o.y, o.z), q, s3.set(0.6, 0.6, 0.2))); if (p.kind === 'launcher' || p.kind === 'smoke') this.puffs.add(o.x, o.y, o.z, { r: [0.18, 0.5], life: 0.5, alpha: 0.35, shade: [0.85, 0.6] }); }
    // Smoke screens: slow, wide, overlapping puffs for as long as the cloud lasts.
    for (const s of S.smokes) if (S.inView(s.x, s.z, 1.05) && S.time < s.until - 3) { s.puffs = (s.puffs ?? 0) + dt * 13; while (s.puffs >= 1) { s.puffs--; const R0 = S.T.squad.smoke.radius * Math.min(1, 0.25 + (S.time - s.at) / 2.5), a = Math.random() * 6.3, d = Math.sqrt(Math.random()) * R0 * 0.75, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; this.puffs.add(x, heightAt(x, z) + 1.2, z, { vx: 0.5, vy: 0.45, r: [1.6, 4.4], life: 3.4, alpha: 0.6, shade: this.thermal ? [0.85, 0.68] : [0.95, 0.85] }); } }
    for (const s of S.rpgs) if (s.dir && mi < P.missile.cap) { q.setFromUnitVectors(fwd, v.set(s.dir.x, s.dir.y, s.dir.z)); P.missile.setMatrixAt(mi++, m4.compose(v.set(s.pos.x, s.pos.y, s.pos.z), q, s3.setScalar(0.7))); this.puffs.add(s.pos.x, s.pos.y, s.pos.z, { r: [0.5, 1.5], life: 1.3, alpha: 0.45, shade: [0.95, 0.55] }); }
    for (const s of S.shots) {
      // Rounds start beside the camera. Scale them by distance so the zoomed sight does not fill with one.
      const gap = (p) => Math.hypot(s.to.x - p.x, s.to.y - p.y, s.to.z - p.z), far = Math.max(0.06, 1 - 0.92 * gap(s.pos) / (gap(s.from) || 1));
      if (s.weapon !== 'cannon') { q.setFromUnitVectors(fwd, v.set(s.dir?.x ?? 0, s.dir?.y ?? -1, s.dir?.z ?? 0)); if (mi < P.missile.cap) P.missile.setMatrixAt(mi++, m4.compose(v.set(s.pos.x, s.pos.y, s.pos.z), q, s3.setScalar((s.weapon === 'atgm' ? 1.5 : 0.8) * far))); if (Math.random() < (s.weapon === 'atgm' ? 0.7 : 0.35)) this.puffs.add(s.pos.x, s.pos.y, s.pos.z, { r: [0.5 * far, (s.weapon === 'atgm' ? 2.2 : 1.2) * far], life: 0.9, alpha: 0.4, shade: [0.9, 0.55] }); continue; }
      const len = 7 * far, d = s.dir ?? { x: 0, y: -1, z: 0 };
      if (i < T.cap) this.segment(T, i++, { x: s.pos.x - d.x * len, y: s.pos.y - d.y * len, z: s.pos.z - d.z * len }, s.pos, 0.36 * far, this.thermal ? 0xffffff : 0xffd98a);
    }
    this.puffs.update(dt);
    // The four strongest lights right now: blasts first, then burning wrecks.
    this.lamps = this.lamps.filter((l) => this.time - l.at < l.life); const lit = this.lamps.map((l) => ({ ...l, now: l.power * (1 - (this.time - l.at) / l.life) ** 1.6 })); for (const b of this.fires) lit.push({ x: b.x, y: b.y + 4, z: b.z, reach: 24, now: 0.75 + 0.2 * Math.sin(this.time * 17 + b.x) + 0.15 * Math.sin(this.time * 29 + b.z) });
    lit.sort((a, b) => b.now - a.now); this.clip.uLit.value = lit.length; for (let l = 0; l < LAMPS; l++) { const o = lit[l], u = this.clip.uLamp.value[l]; if (o) { u.set((o.x - S.center.x) / this.k, LIFT + o.y / this.k, (o.z - S.center.z) / this.k, o.now); this.clip.uReach.value[l] = o.reach / this.k; } else u.w = 0; }
    if (this.edgeAt?.x !== S.center.x || this.edgeAt?.z !== S.center.z) { this.edgeAt = { x: S.center.x, z: S.center.z };
    const E = this.edge.geometry.attributes.position, A = E.array, N = this.edgeN; let w = 0;
    for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) for (let k = 0; k <= N; k++) {
      const x = (ax + (bx - ax) * k / N) * S.half.x, z = (az + (bz - az) * k / N) * S.half.z, y = Math.max(-0.6, heightAt(x + S.center.x, z + S.center.z));
      A[w++] = x; A[w++] = y; A[w++] = z; A[w++] = x; A[w++] = -LIFT * this.k * 0.6; A[w++] = z;
    }
    E.needsUpdate = true; }
    n.tracer = i; n.missile = mi;
    for (const k in P) { const im = P[k], c = n[k] ?? 0; im.count = c; im.visible = c > 0; if (!c) continue; send(im.instanceMatrix, c); if (im.instanceColor) send(im.instanceColor, c); if (im.anim) { send(im.anim, c); send(im.part, c); } }
  }
  // Converts a real-world ray into battlefield space.
  toSim(origin, dir) {
    this.root.updateMatrixWorld(); const inv = this.clip.uArea.value.copy(this.root.matrixWorld).invert();
    const o = origin.clone().applyMatrix4(inv), d = dir.clone().transformDirection(inv), c = this.sim.center;
    return { origin: { x: o.x * this.k + c.x, y: (o.y - LIFT) * this.k, z: o.z * this.k + c.z }, dir: { x: d.x, y: d.y, z: d.z } };
  }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); }
}
