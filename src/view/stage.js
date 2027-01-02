// Draws the simulation inside the play area. The stage sits on the real surface and never moves;
// the world slides beneath it, and shaders discard anything outside the play area.
import * as THREE from '../../vendor/three.module.js';
import { Footprint, loading } from './reticle.js';
import { COLOR, build, coarse, topside, panel, geometry, heat } from './models.js';
import { PLANTS, crops } from './plants.js';
import { DESERT, LEAFY } from './desert.js';
import { sand, shadows, layers } from './sand.js'; import { GROUNDS } from './grounds.js'; import { PLACES } from './places.js';
import { CLIPS, framesOf, bones, frameOf, rigTexture } from './rig.js';
import { coastAt, COMPOUND, OBJECTIVE, heightAt, noise, ROAD, ROADS, FIELDS, MAP, STEP, footprint, toLocal, toWorld } from '../sim/level.js';
import { makeRng } from '../sim/rng.js';
import { Puffs, send } from './puffs.js';
import { LAMPS, light, paint, OURS, PEAK, SUN } from './paint.js';
import { Ragdolls } from './ragdoll.js';
import { noiseTexture } from './noise.js';
import { bike } from './bike.js';
import { Rocks } from './rocks.js';
import { Works } from './works.js'; import { Extras } from './extras.js';
import { truck, turret, TURRET } from './truck.js';
export { SUN };

// How warm the scenery is. People and engines have to be the only white things on the ground: see docs/experiments.md.
const TONE = { house: 0.35, green: 0.3, crop: 0.45, prop: 0.6, fence: 0.45, pole: 0.35, objective: 0.5, car: 0.35, dish: 0.14, mudwall: 0.32, lowwall: 0.34, rock: 0.36, rock2: 0.36, stall: 0.4, tent: 0.45, cave: 0.35, lamp: 2.6, derrick: 0.5, pump: 0.5, pipes: 0.5, flare: 0.5, wreck: 0.62 };
const NEAR = 5, TILE = 100, CELL = { squad: 0.14, hostile: 0.14, armour: 0.24, 'armour-top': 0.2, soft: 0.2, 'soft-top': 0.13, bale: 0.4, sandbags: 0.3, car: 0.25, objective: 0.1, radar: 0.08, crates: 0.25, brick: 0.4, helicopter: 0.16, boat: 0.14, house1: 0.3, house2: 0.3, house3: 0.3, ruin: 0.3, barn: 0.3, block: 0.3, church: 0.3 }; // corner size of the coarse models, in metres
const TALL = { tree: 7, tree2: 5, pine: 8.6, poplar: 11, bush: 1.4, bale: 1.4, stack: 3, pole: 8, well: 2.4, watertower: 17, container: 2.6, guard: 7, crates: 1.6, car: 1.4, objective: 6.5, palm: 8.4, acacia: 4.3, scrub: 0.7, rock: 1.7, rock2: 3.5, stall: 2.5, tent: 2.2, derrick: 22, pump: 4, pipes: 1.1, flare: 20, wreck: 2.4 }; // rough heights for shadows
const LIFT = 0.012; // terrain sits this far above the real surface, in real metres
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(0, 0, 1), col = new THREE.Color();
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (t, a, b) => Math.max(a, Math.min(b, t));
const S0 = (kind) => kind !== 'bush' && kind !== 'fence'; // raises dust when flattened
const DYNAMIC = { squad: 14, hostile: 110 };
// The pieces a body can break into: which bones, the piece's middle before posing, and the bone that carries it.
const PIECES = [{ keep: [1, 3, 4], at: [0.03, 1.28, 0], bone: 1 }, { keep: [2], at: [0, 1.68, 0], bone: 2 }, { keep: [5, 6], at: [-0.2, 1.17, 0], bone: 5 }, { keep: [8, 9, 10], at: [0.1, 0.5, 0], bone: 8 }, { keep: [0, 11, 12, 13], at: [-0.06, 0.62, 0], bone: 11 }, { keep: [7], at: [0, 0, 0.1], bone: 7 }].map((p) => ({ ...p, mask: p.keep.reduce((m, b) => m + 2 ** b, 0) })); // most soldiers drawn at once, fallen ones included
// Weapons whose hits look bigger or smaller than the standard one's in their slot, and how often a direct hit breaks a body apart.
const SIZE = { g25: 1.25, g30: 1.9, r57: 0.62, r68: 0.92, r70f: 0.75, r80: 0.7, m129: 1.15 }, TEAR = { g25: 0.2, g30: 0.36, r80: 0.6, m179: 0.2, r57: 0.32 };
const LIMP = 0.7; // how often a soldier killed by a blast goes limp and is thrown. The others fall in one of the prepared ways
const STILL = new Set(['aim', 'kneel', 'prone', 'plant']), NO_GUN = 2 ** 14 - 1 - 2 ** 7, SEATS = [1.95, 1.75, 0.85, 0.65, -1.95, -2.15]; // the rifle is bone 7; places along the boat
export class Stage {
  constructor(sim, { sizeX, sizeZ, metresPerMetre, options }) {
    this.beats = {}; this.sim = sim; this.opt = options; this.k = metresPerMetre; this.size = { x: sizeX, z: sizeZ }; this.time = 0; 
    this.root = new THREE.Group();
    this.scaled = new THREE.Group(); this.scaled.scale.setScalar(1 / this.k); this.scaled.position.y = LIFT; this.root.add(this.scaled);
    this.world = new THREE.Group(); this.scaled.add(this.world);
    this.clip = { uArea: { value: new THREE.Matrix4() }, uHalf: { value: new THREE.Vector2(sizeX / 2, sizeZ / 2) }, uFade: { value: options.edge === 'fade' ? sim.level.edge ? 0.045 : 0.18 : 0 }, uNoise: { value: noiseTexture() },
      uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, uReach: { value: new Array(LAMPS).fill(1) }, uGlow: { value: new THREE.Color(1, 1, 1)}, uLit: { value: 0 } }; this.lamps = [];
    const warm = { rim: true }; this.clip.uRig = { value: rigTexture() };
    // Scenery is lit in advance. Most of it is nowhere near the edge and needs no cutting. What is cut is double sided, so it shows its inside.
    this.matIn = this.paint({ baked: true, inside: true }); this.matCut = this.paint({ baked: true, double: true }); this.prop = this.paint({ vcol: true, lit: true, double: true });
    this.unit = this.paint({ vcol: true, ...warm }); this.pale = this.paint({ vcol: true, color: 0x969696, ...warm }); this.people = this.paint({ vcol: true, people: true, ...warm }); this.ours = { unit: this.paint({ vcol: true, color: OURS, ...warm }), people: this.paint({ vcol: true, people: true, color: OURS, ...warm }) };
    this.ragdolls = new Ragdolls(); this.loose = this.paint({ vcol: true, people: true, ...warm }); this.loose.uniforms = { ...this.loose.uniforms, uRig: { value: this.ragdolls.texture } }; // thrown bodies: the same shader, reading other poses
    this.eye = null; this.lods = []; this.wide = 9;
    this.fxMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); this.models = {};
    this.pool = {}; this.fallen = {}; this.stillAt = null; this.corpses = []; this.tracers = []; this.skips = []; this.darts = []; this.spin = 0.9; this.fell = 0; this.fires = []; this.scars = []; this.boom = 0; this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
    // skips: rounds that bounced off, and sparks. darts: metal thrown down by an airburst. spin, fell: the radar's antenna.
    this.looseFrame = frameOf('tumble', 0.3); this.looseBones = bones(CLIPS.tumble, 0.3); // the pose that loose pieces are taken from
    this.terrain(); this.units(); this.effects(); this.frame(); if (sim.level.breach) { this.rocks = new Rocks(this); this.works = new Works(this); } { const L = sim.level; if (L.hot || L.evac || L.flee || L.exfil.kind === 'convoy') this.extras = new Extras(this); }
  }
  model(name) {
    if (this.models[name]) return this.models[name]; if (name === 'fence' || PLANTS[name] || DESERT[name] || PLACES[name]) { const g = this.models[name] = (PLANTS[name] ?? DESERT[name] ?? PLACES[name])?.() ?? panel(geometry(name)); g.computeBoundingSphere(); this.lods.push({ g, cell: 1, full: g.index, low: g.index }); return g; }
    const g = this.models[name] = geometry(name, name === 'squad' || name === 'hostile'), cell = CELL[name] ?? 0.18; g.computeBoundingSphere();
    this.lods.push({ g, cell, full: g.index, low: coarse(g, cell) }); return g;
  }
  // Where the sight is looking from, in battlefield metres. Nothing outside its view is handed over for drawing.
  look(pos, quat, tan, height) {
    this.root.updateWorldMatrix(true, false); const inv = (this.inv ??= new THREE.Matrix4()).copy(this.root.matrixWorld).invert(), c = this.sim.center, e = (this.eye ??= new THREE.Vector3()).copy(pos).applyMatrix4(inv), d = (this.dir ??= new THREE.Vector3()).set(0, 0, -1).applyQuaternion(quat).transformDirection(inv);
    e.set(e.x * this.k + c.x, (e.y - LIFT) * this.k, e.z * this.k + c.z); this.wide = tan; const px = height / (2 * tan * 0.42) / Math.max(20, Math.hypot(e.x - c.x, e.y, e.z - c.z)); this.pxPerMetre = px;
    for (const l of this.lods) { const low = l.cell * px < (l.g.index === l.low ? 3.6 : 3); l.g.index = low ? l.low : l.full; }
  }
  // Is a ball at x, y, z inside the round cone that holds the whole picture? pad widens the cone.
  seen(x, y, z, r, pad = 0) {
    if (!this.eye) return true; const e = this.eye, d = this.dir, a = x - e.x, b = y - e.y, c = z - e.z, along = a * d.x + b * d.y + c * d.z; if (along < -r) return false;
    const t = this.wide + pad, side = Math.max(0, along) * t + r * Math.sqrt(1 + t * t); return a * a + b * b + c * c - along * along < side * side;
  }
  paint(o) { return paint(this.clip, o); }
  inst(name, geo, mat, count, parent = this.world) {
    const im = new THREE.InstancedMesh(geo, mat, count); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) im.setMatrixAt(i, HIDE);
    parent.add(im); im.cap = count; return (this.pool[name] = im);
  }
  put(im, i, x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx) { im.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, yaw), s3.set(sx, sy, sz))); }

  // Scenery that never moves is joined into square tiles, light and weathering included, so the whole village takes a dozen draws.
  // by: { kind: [{ x, z, m, tint, k }] }
  village(by) {
    const tiles = new Map(), S = this, n3 = new THREE.Matrix3(), p3 = new THREE.Vector3(), rough = noiseTexture().image.data;
    for (const [kind, spots] of Object.entries(by)) {
      const g = this.model(kind), lod = this.lods.find((l) => l.g === g); this.lods.splice(this.lods.indexOf(lod), 1); g.index = lod.low = topside(g, lod.low); const at = new Map(), ids = [], idx = Array.from(lod.low.array, (i) => { let k = at.get(i); if (k === undefined) { at.set(i, k = ids.length); ids.push(i); } return k; });
      for (const p of spots) { const key = Math.floor(p.x / TILE) + ',' + Math.floor(p.z / TILE); let t = tiles.get(key); if (!t) tiles.set(key, t = { parts: [], verts: 0, count: 0 }); t.parts.push([p, g, ids, idx]); t.verts += ids.length; t.count += idx.length; p.kind = kind; }
    }
    this.tiles = []; this.near = new THREE.Group(); this.near.matrixAutoUpdate = false; this.world.add(this.near);
    for (const t of tiles.values()) {
      const pos = new Float32Array(t.verts * 3), shade = new Uint8Array(t.verts * 4), index = new (t.verts > 65535 ? Uint32Array : Uint16Array)(t.count), enc = (c) => Math.min(255, Math.round(255 * Math.sqrt(Math.max(0, c) / PEAK))); let o = 0, i = 0;
      for (const [p, g, ids, idx] of t.parts) {
        const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array; n3.setFromMatrix4(p.m); p.from = i; p.n = idx.length; p.leafy = p.crop === 'grain' ? 140 : p.crop || PLANTS[p.kind] || LEAFY.has(p.kind) ? 255 : 0; for (const k of idx) index[i++] = o + k;
        for (const k of ids) {
          p3.fromArray(P, k * 3).applyMatrix4(p.m); p3.toArray(pos, o * 3); const wx = p3.x * 0.45 + p3.y * 0.7, wz = p3.z * 0.45 + p3.y * 0.7, w = rough[(((Math.floor(wz * 4) & 255) << 8) | (Math.floor(wx * 4) & 255)) * 4] / 255;
          p3.fromArray(N, k * 3).applyMatrix3(n3).normalize(); const l = light(p3.x, p3.y, p3.z) * (0.88 + 0.26 * w); shade[o * 4] = enc(C[k * 3] * p.tint.r * l); shade[o * 4 + 1] = enc(C[k * 3 + 1] * p.tint.g * l); shade[o * 4 + 2] = enc(C[k * 3 + 2] * p.tint.b * l); shade[o * 4 + 3] = p.leafy; o++;
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('shade', new THREE.BufferAttribute(shade, 4, true)); g.setIndex(new THREE.BufferAttribute(index, 1)); let v0 = 0; for (const [p, , ids] of t.parts) { if (p.crop) this.sow(g, v0, ids.length); v0 += ids.length; } g.computeBoundingBox(); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.matIn); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.parent = this.near; for (const [p] of t.parts) p.tile = mesh; this.tiles.push({ mesh, box: g.boundingBox, c: g.boundingSphere.center, r: g.boundingSphere.radius });
    }
  }
  // Remembers where each corner of a crop is, so that it can be pressed down later.
  sow(g, from, n) {
    const P = g.attributes.position.array; for (let o = from; o < from + n; o++) { const x = P[o * 3], z = P[o * 3 + 2], key = Math.floor(x / 4) * 1000 + Math.floor(z / 4); let list = this.field.get(key); if (!list) this.field.set(key, list = []); list.push({ g, o, x, z, up: P[o * 3 + 1] - heightAt(x, z), flat: 0 }); }
  }
  // Someone or something crosses a field: the crop within r metres is pressed down and darkens. flat: 1 is all the way.
  tread(u, r, flat, every) {
    const w = (u.trod ??= { x: Infinity, z: 0 }); if (Math.abs(u.x - w.x) + Math.abs(u.z - w.z) < every) return; w.x = u.x; w.z = u.z; const L = this.sim.level, c = L.cropCell(u.x, u.z); if (c < 0) return;
    for (let i = Math.floor((u.x - r) / 4); i <= Math.floor((u.x + r) / 4); i++) for (let j = Math.floor((u.z - r) / 4); j <= Math.floor((u.z + r) / 4); j++) for (const q of this.field.get(i * 1000 + j) ?? []) {
      if (q.flat >= flat || Math.hypot(q.x - u.x, q.z - u.z) > r) continue; const P = q.g.attributes.position, C = q.g.attributes.shade, dim = (1 - 0.4 * flat) / (1 - 0.4 * q.flat); q.flat = flat;
      P.array[q.o * 3 + 1] = heightAt(q.x, q.z) + 0.05 + Math.max(0, q.up - 0.05) * (1 - flat); for (let k = 0; k < 3; k++) C.array[q.o * 4 + k] *= dim; P.addUpdateRange(q.o * 3, 3); C.addUpdateRange(q.o * 4, 4); P.needsUpdate = C.needsUpdate = true;
    }
  }
  // Something flattened leaves its tile and becomes an object of its own, so that it can move.
  knock(spot) {
    if (spot.slot !== undefined) return; const ix = spot.tile.geometry.index; ix.array.fill(0, spot.from, spot.from + spot.n); ix.addUpdateRange(spot.from, spot.n); ix.needsUpdate = true;
    const F = (this.fallen[spot.kind] ??= (() => { const im = new THREE.InstancedMesh(this.model(spot.kind), this.prop, 40); im.frustumCulled = false; im.count = 0; im.setColorAt(0, col.set(0xffffff)); this.world.add(im); return { im, n: 0 }; })());
    spot.slot = F.n++ % 40; F.im.count = Math.min(40, F.n); F.im.setMatrixAt(spot.slot, spot.m); F.im.setColorAt(spot.slot, spot.tint); F.im.instanceMatrix.needsUpdate = F.im.instanceColor.needsUpdate = true;
  }
  // A flattened object tips over in the direction it was hit, then lies still.
  topple(dt) {
    if (!this.falls.length) return; for (const f of this.falls) { f.t = Math.min(1, f.t + dt / f.time); const a = f.t * f.t, q = (this.q5 ??= new THREE.Quaternion()).setFromAxisAngle(f.axis, a * f.lean); m4.compose(v.set(f.x, f.y, f.z), q, s3.set(1, 1 - a * (1 - f.squash), 1)); f.spot.m.copy(m4).multiply(f.rest); const F = this.fallen[f.spot.kind]; F.im.setMatrixAt(f.spot.slot, f.spot.m); F.im.instanceMatrix.needsUpdate = true; }
    this.falls = this.falls.filter((f) => f.t < 1);
  }
  refresh() {
    const c = this.sim.center, h = this.sim.half, w = this.stillAt, e = this.eye, d = this.dir, list = this.near.children, rim = this.clip.uFade.value * Math.min(h.x, h.z); list.length = 0;
    for (const t of this.tiles) {
      const b = t.box; if (b.min.x > c.x + h.x || b.max.x < c.x - h.x || b.min.z > c.z + h.z || b.max.z < c.z - h.z || !this.seen(t.c.x, t.c.y, t.c.z, t.r)) continue;
      t.mesh.material = b.min.x > c.x - h.x + rim && b.max.x < c.x + h.x - rim && b.min.z > c.z - h.z + rim && b.max.z < c.z + h.z - rim ? this.matIn : this.matCut; list.push(t.mesh);
    }
    if (w && Math.hypot(c.x - w.x, c.z - w.z) < 4 && (!e || (w.e.distanceToSquared(e) < 16 && w.d.dot(d) > 0.9992 && this.wide <= w.wide && this.wide > w.wide * 0.8))) return;
    this.stillAt = { x: c.x, z: c.z, e: e?.clone(), d: d?.clone(), wide: this.wide * 1.02 }; const pad = 0.045 * (1 + this.wide * this.wide) + this.wide * 0.02, cut = NEAR + rim;
    // The ground, square by square, in the same two halves.
    const G = this.land, n = G.block, size = G.size * n, nx = G.nx / n, nz = G.nz / n, i0 = Math.max(0, Math.floor((c.x - h.x - NEAR - MAP.x0) / size)), i1 = Math.min(nx - 1, Math.floor((c.x + h.x + NEAR - MAP.x0) / size)), j0 = Math.max(0, Math.floor((c.z - h.z - NEAR - MAP.z0) / size)), j1 = Math.min(nz - 1, Math.floor((c.z + h.z + NEAR - MAP.z0) / size)), A = G.inner.geometry.index, B = G.edge.geometry.index; let a = 0, b = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = MAP.x0 + (i + 0.5) * size, z = MAP.z0 + (j + 0.5) * size, k = j * nx + i; if (!this.seen(x, G.mid[k], z, G.far[k] + NEAR, pad)) continue;
      const inside = Math.max(Math.abs(x - c.x) - h.x, Math.abs(z - c.z) - h.z) < -size / 2 - cut, to = inside ? A.array : B.array; let o = inside ? a : b;
      for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) { const p = (j * n + v) * (G.nx + 1) + i * n + u, q2 = p + G.nx + 1; to[o++] = p; to[o++] = q2; to[o++] = p + 1; to[o++] = p + 1; to[o++] = q2; to[o++] = q2 + 1; } if (inside) a = o; else b = o;
    }
    for (const [m, n] of [[G.inner, a], [G.edge, b]]) { m.geometry.setDrawRange(0, n); m.visible = n > 0; if (n) send(m.geometry.index, n); }
  }
  // One map for the whole village: grass, strip fields, dirt roads, yards and the beach.
  groundTexture() {
    const S = 2048 / (MAP.h * MAP.cell), W = Math.round(MAP.w * MAP.cell * S), H = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), rng = makeRng(3), X = (x) => (x - MAP.x0) * S, Z = (z) => (z - MAP.z0) * S, plain = this.opt.ground === 'plain', L = this.sim.level;
    const blob = (x, z, r, style) => { g.fillStyle = style; g.beginPath(); g.ellipse(X(x), Z(z), r * S, r * S * (0.5 + rng.next() * 0.5), rng.next() * 3, 0, 7); g.fill(); };
    const spot = () => [MAP.x0 + rng.next() * MAP.w * MAP.cell, MAP.z0 + rng.next() * MAP.h * MAP.cell];
    g.fillStyle = '#868b6c'; g.fillRect(0, 0, W, H); const own = GROUNDS[L.land]; if (L.edge) sand(g, W, H, L, this.dim);
    else if (!plain && !own) { for (let i = 0; i < 9000; i++) { const [x, z] = spot(), wet = noise(x, z, 55), l = 118 + wet * 26 + rng.next() * 30 | 0; blob(x, z, 1.5 + rng.next() * 9, `rgba(${l + 6},${l + 8},${l - 26},.2)`); } }
    const stroke = (r, w, colour, shift = 0) => { g.strokeStyle = colour; g.lineWidth = w * S; g.lineJoin = g.lineCap = 'round'; g.beginPath(); r.forEach(([x, z], k) => { const [a, b] = r[Math.max(0, k - 1)], [c, d] = r[Math.min(r.length - 1, k + 1)], l = Math.hypot(c - a, d - b) || 1, px = X(x + (d - b) / l * shift), pz = Z(z - (c - a) / l * shift); k ? g.lineTo(px, pz) : g.moveTo(px, pz); }); g.stroke(); };
    if (own) own({ g, W, H, S, X, Z, rng, blob, spot, stroke, L, plain }); else {
    FIELDS.forEach((f, n) => { // each plot is split into strips of ploughed earth, stubble and crops
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw), tones = [['#75674f', '#5f533f'], ['#a39a68', '#8f8759'], ['#66703f', '#59633a'], ['#b0a277', '#a0936a'], ['#84785c', '#6e634b'], ['#7a8350', '#6c7547']];
      g.save(); g.beginPath(); f.pts.forEach(([x, z], k) => k ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.closePath(); g.clip(); g.translate(X(f.x), Z(f.z)); g.transform(c, -s, s, c, 0, 0);
      for (const { at, w, tone } of this.sim.level.plots[n]) { const [a, b] = tones[tone]; g.fillStyle = a; g.fillRect(at * S, -80 * S, w * S, 160 * S); if (!plain) { g.fillStyle = b; for (let p = 0; p < w; p += 1.9) { g.globalAlpha = 0.45 + rng.next() * 0.5; g.fillRect((at + p) * S, -80 * S, 0.8 * S, 160 * S); } g.globalAlpha = 1; } g.fillStyle = 'rgba(150,152,112,.9)'; g.fillRect((at + w - 0.5) * S, -80 * S, 0.9 * S, 160 * S); }
      g.restore();
    });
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
      if (!L.edge) for (const [x, z] of ROADS.flatMap((r) => r.filter((_, k) => k % 7 === 3))) if (rng.next() < 0.6) { const a = x + (rng.next() - 0.5) * 3, b = z + (rng.next() - 0.5) * 3; blob(a, b, 1.5, 'rgba(78,70,56,.6)'); blob(a, b, 1, 'rgba(120,124,122,.8)'); } // puddles
    }
    g.fillStyle = '#9c978a'; g.fillRect(X(-COMPOUND), Z(-COMPOUND), COMPOUND * 2 * S, COMPOUND * 2 * S);
    if (!plain) { for (let i = 0; i < 240; i++) blob((rng.next() - 0.5) * 38, (rng.next() - 0.5) * 38, 0.5 + rng.next() * 2.4, rng.next() < 0.5 ? 'rgba(120,114,100,.35)' : 'rgba(184,178,162,.35)'); for (let i = 0; i < 2; i++) { g.strokeStyle = 'rgba(86,80,68,.32)'; g.lineWidth = 0.7 * S; for (const o of [0, 2.4]) { g.beginPath(); g.moveTo(X(o - i), Z(-20)); g.bezierCurveTo(X(o + 5 - i * 12), Z(-9), X(o - 11 + i * 17), Z(3), X(o + i * 1.4), Z(20)); g.stroke(); } } }
    }
    const shore = (d) => { g.beginPath(); g.moveTo(0, H); for (let x = MAP.x0; x <= MAP.x0 + MAP.w * MAP.cell; x += 3) g.lineTo(X(x), Z(coastAt(x) + d + noise(x, 5, 16) * 1.6)); g.lineTo(W, H); g.fill(); };
    if (L.sea) { g.fillStyle = 'rgba(176,164,128,.7)'; shore(-19); g.fillStyle = '#c2b592'; shore(-15); g.fillStyle = '#ab9c7a'; shore(-6.5); }
    // Multiplied with itself: what was a little darker than the roads becomes much darker, as in a thermal picture.
    g.globalCompositeOperation = 'multiply'; g.drawImage(cv, 0, 0); g.globalCompositeOperation = 'source-over';
    this.shade(g, W, H, S);
    this.cool(g, Math.max(W, H), 0.42);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  // Shadows of everything that stands still, drawn into the ground: long ones away from the sun, and a darker rim where walls meet earth.
  shade(g, W, H, S) {
    const cv = document.createElement('canvas'); cv.width = W / 2; cv.height = H / 2; const h = cv.getContext('2d'), k = S / 2, X = (x) => (x - MAP.x0) * k, Z = (z) => (z - MAP.z0) * k, ox = -SUN.x / SUN.y, oz = -SUN.z / SUN.y, L = this.sim.level; h.fillStyle = h.strokeStyle = '#000'; h.lineCap = 'round';
    for (const b of L.buildings) { const tall = Math.max(1, b.y1 - (b.base ?? b.y0)) * 0.85; for (let i = 0; i <= 10; i++) { const t = tall * i / 10; h.beginPath(); for (const [u, v2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [x, z] = toWorld(b, u * b.hw, v2 * b.hd); h.lineTo(X(x + ox * t), Z(z + oz * t)); } h.fill(); } }
    for (const p of L.props) if (['wall', 'fence', 'brick', 'mudwall', 'lowwall'].includes(p.kind)) { const b = footprint(p), t = p.kind === 'wall' || p.kind === 'mudwall' ? 3.4 : 1.2, long = b.hw > b.hd, ends = [-1, 1].map((e) => toWorld(b, long ? e * b.hw : 0, long ? 0 : e * b.hd)); h.globalAlpha = p.kind === 'fence' ? 0.4 : 1; h.beginPath(); for (const [x, z] of ends) h.lineTo(X(x), Z(z)); for (const [x, z] of ends.reverse()) h.lineTo(X(x + ox * t), Z(z + oz * t)); h.fill(); h.globalAlpha = 1; }
    for (const p of L.props) { const tall = (TALL[p.kind] ?? 0) * p.k; if (!tall) continue; const wide = p.kind === 'flare' ? 0.4 : p.kind === 'derrick' ? 1.2 : p.kind === 'pole' || p.kind === 'palm' ? 0.35 : p.kind === 'poplar' ? 1.8 : p.kind === 'watertower' ? 2 : Math.min(3.4, tall * 0.36); h.lineWidth = wide * 2 * k; h.beginPath(); h.moveTo(X(p.x), Z(p.z)); h.lineTo(X(p.x + ox * tall * 0.8), Z(p.z + oz * tall * 0.8)); h.stroke(); if (p.kind === 'palm') { h.beginPath(); h.arc(X(p.x + ox * tall), Z(p.z + oz * tall), 2.1 * p.k * k, 0, 7); h.fill(); } }
    g.save(); g.globalAlpha = 0.42; g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, W, H); g.globalAlpha = 0.1; for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) g.drawImage(cv, a, b, W, H); g.restore();
  }
  cool(g, n, a) { g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(12,12,12,${a})`; g.fillRect(0, 0, n, n); }
  terrain() {
    const rock = !!this.sim.level.edge; this.dim = rock ? shadows() : () => 0;
    const L = this.sim.level, seaL = -0.6, step = STEP / MAP.cell, nx = MAP.w / step, nz = MAP.h / step, pos = new Float32Array((nx + 1) * (nz + 1) * 3), uv = new Float32Array((nx + 1) * (nz + 1) * 2), idx = [];
    for (let j = 0, p = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, p++) { const x = MAP.x0 + i * MAP.cell * step, z = MAP.z0 + j * MAP.cell * step; pos.set([x, heightAt(x, z), z], p * 3); uv.set([i / nx, 1 - j / nz], p * 2); if (i < nx && j < nz) idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); gg.setIndex(idx); gg.computeVertexNormals(); { const N = gg.attributes.normal.array, l = new Float32Array(N.length / 3); for (let i = 0; i < l.length; i++) l[i] = light(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); gg.setAttribute('shine', new THREE.BufferAttribute(l, 1)); }
    const map = this.groundTexture(), room = nx * nz * 6, half = (inside) => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'uv', 'shine']) g.setAttribute(k, gg.attributes[k]); g.setIndex(new THREE.BufferAttribute(new Uint16Array(room), 1).setUsage(THREE.DynamicDrawUsage)); const m = new THREE.Mesh(g, this.paint({ map, ground: true, rock, inside })); m.frustumCulled = false; m.renderOrder = 1; this.world.add(m); return m; };
    // Squares are looked up in blocks of 8 metres. mid, far: the middle of a block's height, and how far its corners are from there.
    const block = 2 / step, bx = nx / block, bz = nz / block, mid = new Float32Array(bx * bz), far = new Float32Array(bx * bz); for (let j = 0; j < bz; j++) for (let i = 0; i < bx; i++) { let a = 1e9, b = -1e9; for (let v = 0; v <= block; v++) for (let u = 0; u <= block; u++) { const y = pos[((j * block + v) * (nx + 1) + i * block + u) * 3 + 1]; a = Math.min(a, y); b = Math.max(b, y); } mid[j * bx + i] = (a + b) / 2; far[j * bx + i] = Math.hypot(MAP.cell * step * block * Math.SQRT1_2, (b - a) / 2) + 3; }
    this.land = { inner: half(true), edge: half(false), pos, nx, nz, size: MAP.cell * step, block, mid, far };
    if (L.sea) { const sea = this.sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 460), this.paint({ map: this.waveTexture(), wave: true, color: new THREE.Color().setScalar(light(0, 1, 0)) })); sea.rotation.x = -Math.PI / 2; sea.position.set(0, seaL, 145 + 230); sea.renderOrder = 2; // buildings, then ground, then water: whatever is already covered is skipped
    this.world.add(sea); }
    else if (L.ponds.length) { // the water in the oases: one sheet for both, a little wider than the hollows, so that the ground cuts out the shore
      const at = [], uv = [], ix = [], n = 20; for (const { x, z, r, y } of L.ponds) { const o = at.length / 3; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, d = i < n ? r + 4 : 0, X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; at.push(X, y, Z); uv.push(X / 420, Z / 210); if (i < n) ix.push(o + n, o + i, o + (i + 1) % n); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const sea = this.sea = new THREE.Mesh(g, this.paint({ map: this.waveTexture(), wave: true, color: new THREE.Color().setScalar(light(0, 1, 0) * 0.42) })); sea.renderOrder = 2; this.world.add(sea); // cold, so nearly black
    }
    const white = new THREE.Color(0xffffff), at = (x, y, z, yaw, k, tint = white, sx = 1, sz = 1) => ({ x, z, tint, k: k * Math.max(1, sx, sz), m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3(k * sx, k, k * sz)) });
    const rng = makeRng(L.buildings.length * 13 + 5), by = {}, tone = (l, warm = 0) => new THREE.Color(l * (1 + warm), l, l * (1 - warm));
    for (const b of L.buildings) if (b.kind) (by[b.kind] ??= []).push(at(b.x, b.base, b.z, b.yaw, b.k, tone(b.shade * TONE.house * (1 - 0.3 * this.dim(b.x, b.z)))));
    const green = ['tree', 'tree2', 'pine', 'poplar', 'bush', ...LEAFY];
    this.spotOf = new Map(); this.falls = []; for (const p of L.props) { const spot = at(p.x, heightAt(p.x, p.z) - 0.1, p.z, p.yaw, p.k, tone(rng.range(0.85, 1.15) * (1 - 0.3 * this.dim(p.x, p.z)) * (green.includes(p.kind) ? TONE.green * (p.kind === 'palm' && L.wet?.(p.x, p.z) < 14 ? 2.1 : 1) : TONE[p.kind] ?? TONE.prop)), p.sx, p.sz); /* palms by the water are full of it, and hold the day's warmth */ (by[p.kind] ??= []).push(spot); this.spotOf.set(p, spot); }
    this.field = new Map(); crops(L.rows, { tile: TILE, height: (x, z) => heightAt(x, z) - 0.1 }).forEach(({ x, z, kind, geo }, i) => { const name = 'crop' + i; this.models[name] = geo; this.lods.push({ g: geo, cell: 1, full: geo.index, low: geo.index }); by[name] = [{ x, z, tint: tone(TONE.crop), k: 1, m: new THREE.Matrix4(), crop: kind }]; });
    this.village(by);
    if (!L.rescue) { const o = OBJECTIVE, k = 1.35, y = heightAt(o.x, o.z) - 0.1; this.radar = new THREE.Mesh(this.model('radar'), this.paint({ vcol: true, lit: true, double: true, color: new THREE.Color().setScalar(TONE.dish) })); this.radar.position.set(o.x - Math.sin(o.yaw) * 1.4 * k, y + 6.7 * k, o.z - Math.cos(o.yaw) * 1.4 * k); this.radar.scale.setScalar(k); this.radar.rotation.order = 'YXZ'; this.radarAt = this.radar.position.clone(); this.radar.frustumCulled = false; this.world.add(this.radar); }
    // Sagging wires between the poles.
    const wire = []; for (const [a, b] of L.wires) for (const o of [-0.93, 0.93]) { const end = (p) => new THREE.Vector3(p.x + Math.cos(p.yaw) * o, heightAt(p.x, p.z) + 8.4, p.z - Math.sin(p.yaw) * o), p = end(a), q2 = end(b); for (let i = 0; i < 6; i++) for (const j of [i, i + 1]) { const t = j / 6; wire.push(p.x + (q2.x - p.x) * t, p.y + (q2.y - p.y) * t - 4 * t * (1 - t) * 1.1, p.z + (q2.z - p.z) * t); } }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(wire.length).fill(0.5), 3)); const lines = new THREE.LineSegments(wg, this.paint({ color: 0x3a3a3a})); lines.frustumCulled = false; this.world.add(lines); this.wire = wg.attributes.position;
    const lz = new THREE.Mesh(new THREE.RingGeometry(10, 10.6, 40), this.paint({ color: 0x8a8a8a, clear: true, opacity: 0.6 })); lz.rotation.x = -Math.PI / 2; { const x = L.exfil.to[0], z = L.exfil.to[1] - (L.exfil.kind === 'boat' ? 17 : 0); lz.position.set(x, heightAt(x, z) + 0.9, z); } this.world.add(lz);
    this.chevrons = this.inst('chevron', new THREE.ConeGeometry(0.55, 1.5, 3).rotateX(Math.PI / 2).scale(1, 0.1, 1), this.paint({ color: 0x5a5a5a }), 24); // the squad's way ahead: easy to follow, but never as bright as a man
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
    for (const [k, n] of Object.entries(DYNAMIC)) { const geo = this.model(k), im = this.inst(k, geo, k === 'squad' ? this.ours.people : this.people, n); im.anim = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aAnim', im.anim); im.part = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aPart', im.part); for (let i = 0; i < n; i++) im.setColorAt(i, col.set(0xffffff)); }
    { const from = this.model('hostile'), geo = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color', 'aRig']) geo.setAttribute(k, from.attributes[k]); geo.index = from.index; const im = this.inst('ragdoll', geo, this.loose, 16); im.anim = new THREE.InstancedBufferAttribute(new Float32Array(64), 4).setUsage(THREE.DynamicDrawUsage); im.part = new THREE.InstancedBufferAttribute(new Float32Array(16), 1); geo.setAttribute('aAnim', im.anim); geo.setAttribute('aPart', im.part); for (let i = 0; i < 16; i++) im.setColorAt(i, col.set(0xffffff)); }
    for (const k of ['soft', 'soft-top', 'armour', 'armour-top']) { const light = this.sim.T.enemies.armour.turn, im = this.inst(k, light && k === 'armour' ? truck() : light && k === 'armour-top' ? turret() : this.model(k), this.unit, 24); for (let i = 0; i < 24; i++) im.setColorAt(i, col.set(0xffffff)); }
    if (this.sim.level.edge) { const im = this.inst('bike', bike(), this.unit, 24); for (let i = 0; i < 24; i++) im.setColorAt(i, col.set(0xffffff)); }
    { const im = this.inst('scar', new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), this.paint({ map: soft, clear: true, heat: true }), 60); for (let i = 0; i < 60; i++) im.setColorAt(i, col.set(0xffffff)); }
    // Marks left by a hit: splashes thrown along +z, and single drops. White hot at first, gone once they cool.
    const splash = (seed) => { const c2 = document.createElement('canvas'); c2.width = c2.height = 128; const g = c2.getContext('2d'), r = makeRng(seed), dot = (x, y, w, l, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, w, l, 0, 0, 7); g.fill(); g.restore(); }; g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 3;
      for (let i = 0; i < 11; i++) { const a = r.next() * 6.3, d = r.next() * 9; dot(64 + Math.cos(a) * d, 42 + Math.sin(a) * d, 4 + r.next() * 6, 4 + r.next() * 7, a); }
      for (let i = 0; i < 34; i++) { const a = (r.next() + r.next() - 1) * (i < 26 ? 0.85 : 3), d = 14 + r.next() ** 1.5 * 58, w = (0.7 + r.next() * 2.6) * (1.25 - d / 80); if (w > 0.3) dot(64 + Math.sin(a) * d, 42 + Math.cos(a) * d, w, w * (1.2 + r.next() * 2.6), -a); }
      return new THREE.CanvasTexture(c2); };
    const mark = (map) => this.paint({ map, clear: true, heat: true }), sheet = () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.splats = []; this.drops = []; for (const [name, map, cap] of [['splat0', splash(3), 40], ['splat1', splash(11), 40], ['splat2', splash(23), 40], ['drop', soft, 260]]) { const im = this.inst(name, sheet(), mark(map), cap); for (let i = 0; i < cap; i++) im.setColorAt(i, col.set(0xffffff)); }
    this.inst('shadow', new THREE.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2), this.paint({ color: 0x141414, map: soft, clear: true, opacity: 0.6 }), 90);
    { const im = this.inst('part', build([[0.44, 0.56, 0.24, 0, 0, 0, 0xffffff], [0.3, 0.1, 0.26, 0, 0.1, 0, 0x9a9a9a]]), this.unit, 1); im.setColorAt(0, col.set(0xffffff)); } // what the squad took out of the radar
    this.inst('mate', new THREE.RingGeometry(0.88, 1, 6, 1, -0.35, 0.7).rotateX(-Math.PI / 2), this.paint({ color: 0xe8e8e8}), 4); // four short arcs where the other gunship is aiming
    this.craft = {};
    const part = (name, x = 0, y = 0, z = 0) => { const p = new THREE.Mesh(this.model(name), this.ours.unit); p.frustumCulled = false; p.position.set(x, y, z); return p; };
    for (const k of ['boat', 'helicopter']) { const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.add(part(k)); if (k === 'helicopter') g.add(this.rotor = part('rotor', 0, 3.75, 0.3), this.tail = part('tail-rotor', 0.24, 3.95, -9.05)); g.visible = false; this.world.add(g); this.craft[k] = g; g.lean = 0; g.dip = 0; }
    // The pickup's guns. Each turns on its own mount.
    const steel = 0x8c8c8c, hot = 0xffffff, gun = build([[0.14, 0.6, 0.14, 0, -0.35, 0, steel], [0.24, 0.26, 0.6, 0, 0, 0.05, steel], [0.26, 0.26, 0.34, 0.28, -0.04, 0, steel], [0.06, 0.06, 1.15, 0.05, 0.05, 0.9, hot], [0.06, 0.06, 1.15, -0.05, 0.05, 0.9, hot], [0.06, 0.06, 1.15, 0, -0.04, 0.9, hot]]);
    for (const [k, n] of [['boat', 1], ['helicopter', 2]]) this.craft[k].guns = Array.from({ length: n }, () => { const m = new THREE.Mesh(gun, this.ours.unit); m.frustumCulled = false; m.visible = false; this.craft[k].add(m); return m; });
  }
  effects() {
    const box = new THREE.BoxGeometry(1, 1, 1), puffs = this.puffs = new Puffs(this.clip, this.k); puffs.floor = heightAt; this.mark = new Footprint((o) => this.paint(o)); this.world.add(puffs.mesh, this.mark.mesh);
    const colour = (im) => { for (let i = 0; i < im.count; i++) im.setColorAt(i, col.set(0xffffff)); return im; };
    colour(this.inst('tracer', box, this.fxMat, 460));
    this.bits = []; { const im = this.inst('chunk', build([[1.1, 0.12, 0.8, 0, 0, 0, 0xffffff], [0.3, 0.3, 0.7, 0.3, 0.1, 0.1, 0xd0d0d0]]), this.unit, 40); for (let i = 0; i < 40; i++) im.setColorAt(i, col.set(0xffffff)); }
    this.inst('missile', build([[0.5, 0.5, 2.6, 0, 0, 0, 0xf4f1e8], [1.4, 0.1, 0.5, 0, 0, -1.1, COLOR.dark], [0.1, 1.4, 0.5, 0, 0, -1.1, COLOR.dark]]), new THREE.MeshBasicMaterial({ vertexColors: true }), 20);
  }
  frame() {
    if (this.opt.look === 'full') this.root.add(new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0c0d0d, side: THREE.BackSide })));
    const { x, z } = this.size, t = 0.006;
    const base = new THREE.Mesh(new THREE.BoxGeometry(x, LIFT * 0.4, z), new THREE.MeshBasicMaterial({ color: 0x24282b })); base.position.y = LIFT * 0.2;
    const rim = build([[x + 2 * t, LIFT, t, 0, LIFT / 2, z / 2 + t / 2, 0x3b4146], [x + 2 * t, LIFT, t, 0, LIFT / 2, -z / 2 - t / 2, 0x3b4146], [t, LIFT, z, x / 2 + t / 2, LIFT / 2, 0, 0x3b4146], [t, LIFT, z, -x / 2 - t / 2, LIFT / 2, 0, 0x3b4146]]);
    // Cut earth: four walls from the base up to wherever the ground meets the edge.
    const rock = !!this.sim.level.edge; this.edgeN = rock ? 140 : 64; const quads = []; for (let s = 0; s < 4; s++) for (let i = 0; i < this.edgeN; i++) { const a = (s * (this.edgeN + 1) + i) * 2; quads.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * (this.edgeN + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage)); eg.setIndex(quads);
    if (rock) eg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(4 * (this.edgeN + 1) * 4), 2).setUsage(THREE.DynamicDrawUsage));
    this.edge = new THREE.Mesh(eg, new THREE.MeshBasicMaterial(rock ? { map: layers(), side: THREE.DoubleSide } : { color: 0x232423, side: THREE.DoubleSide })); this.edge.frustumCulled = false; this.scaled.add(this.edge);
    this.root.add(base, new THREE.Mesh(rim, new THREE.MeshBasicMaterial({ vertexColors: true })), this.compass(x, z));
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
    const f = this.sim.T.scale.figure, y = heightAt(x, z);
    for (const piece of PIECES) { const a = Math.random() * 6.3, out = 2 + Math.random() * 3.5; this.toss(piece, x, y + piece.at[1] * f, z, dx * power * (0.5 + Math.random() * 0.8) + Math.cos(a) * out, 5 + Math.random() * power * 0.8, dz * power * (0.5 + Math.random() * 0.8) + Math.sin(a) * out, f); }
  }
  // A body that has gone limp: see ragdoll.js. It trails heat in the air, and leaves a mark where it lands.
  limp(d, age, dt, n, glow) {
    const b = d.body, m = b.mid, im = this.pool.ragdoll, i = n.ragdoll ?? 0, y = heightAt(m.x, m.z); if (!this.sim.inView(m.x, m.z, 1.05)) return; const high = m.y - y;
    if (b.landed && !d.down) { d.down = true; if (b.landed > 3) { this.puffs.smoke(m.x, y, m.z, 2, 0.6, 2.2, 0.9, 0.35, 0.62); this.splats.push({ x: m.x, z: m.z, yaw: Math.random() * 6.3, r: 1.3, flip: 1, map: 'splat1', at: this.time }); } }
    if (!b.landed && age > 0.1 && Math.random() < dt * 40) this.puffs.add(m.x, m.y, m.z, { r: [0.3, 0.7], life: 0.35, alpha: 0.5, shade: [0.97, 0.7] });
    if (high > 0.8 && !b.asleep) { const k = n.shadow ?? 0; if (k < this.pool.shadow.cap) { n.shadow = k + 1; this.put(this.pool.shadow, k, m.x, y + 0.2, m.z, 0, b.size * 0.5); } }
    if (i >= im.cap || !this.seen(m.x, m.y, m.z, 2.4 * b.size)) return; n.ragdoll = i + 1; this.put(im, i, m.x, m.y, m.z, 0, b.size); im.anim.setXYZW(i, b.slot, b.slot, 0, 0); im.part.setX(i, NO_GUN); im.setColorAt(i, col.setScalar(glow));
  }
  // Buildings and walls stop a flying body. The way out of the one at x, z, or null. y: metres above the ground.
  wall(x, y, z) {
    const o = y < 7 ? this.sim.inside(x, z, 0.5) : null; if (!o?.b || (y > 2.4 && !o.big)) return null; const b = o.b, [u, w] = toLocal(b, x, z), a = b.hw + 0.5 - Math.abs(u), c = b.hd + 0.5 - Math.abs(w), [ox, oz] = toWorld({ x: 0, z: 0, c: b.c, s: b.s }, a < c ? Math.sign(u) || 1 : 0, a < c ? 0 : Math.sign(w) || 1); return [ox, oz];
  }
  fling(dt, n) {
    const P = this.pool, S = this.sim, Q = this.q4 ??= new THREE.Quaternion(), c = this.at2 ??= new THREE.Vector3(), life = 18; this.bits = this.bits.filter((b) => this.time - b.at < life);
    for (const b of this.bits) {
      const age = this.time - b.at, rest = (b.piece ? 0.13 : 0.1) * b.size, floor = heightAt(b.x, b.z) + rest, air = b.hops < 3;
      if (air) {
        b.vy -= 17 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.q.premultiply(Q.setFromAxisAngle(b.spin, b.rate * dt));
        if (b.piece && Math.random() < dt * 26) this.puffs.add(b.x, b.y, b.z, { vy: -1, fall: 9, r: [0.24, 0.12], life: 0.45, alpha: 0.9, shade: [1, 0.9] });
        if (b.y < floor) { b.y = floor; b.vy = Math.abs(b.vy) * 0.32; b.vx *= 0.5; b.vz *= 0.5; b.rate *= 0.45; b.hops = b.vy < 1.2 ? 3 : b.hops + 1; if (b.piece) { this.drops.push({ x: b.x, z: b.z, r: 0.45 + Math.random() * 0.45, at: this.time, yaw: b.flat }); if (this.drops.length > 260) this.drops.shift(); } }
      } else { b.y = floor; b.q.slerp(Q.setFromEuler(this.euler.set(b.piece ? Math.PI / 2 : 0, b.flat, 0)), Math.min(1, dt * 9)); }
      const name = b.piece ? 'hostile' : 'chunk', im = P[name], i = n[name] ?? 0; if (i >= im.cap || !S.inView(b.x, b.z, 1.05)) continue; n[name] = i + 1;
      m4.compose(v.set(b.x, b.y, b.z), b.q, s3.setScalar(b.size)); if (b.piece) { c.set(...b.piece.at).applyMatrix4(this.looseBones[b.piece.bone]); m4.multiply((this.m5 ??= new THREE.Matrix4()).makeTranslation(-c.x, -c.y, -c.z)); im.anim.setXYZW(i, this.looseFrame, this.looseFrame, 0, 0); im.part.setX(i, b.piece.mask); }
      im.setMatrixAt(i, m4); im.setColorAt(i, col.setScalar(b.cold ? 0.35 : 1.15 * Math.max(0.1, 1 - age / life) ** 1.7));
    }
  }
  // Sparks that fly off metal or stone as thin glowing lines, bounce once and die.
  shower(x, y, z, n, speed, life, age = 0) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, up = 0.15 + Math.random() * 0.8, v = speed * (0.35 + Math.random() ** 1.6 * 0.9), out = Math.sqrt(1 - up * up) * v; this.skips.push({ x, y: y + 0.4, z, vx: Math.cos(a) * out, vy: up * v, vz: Math.sin(a) * out, age, life: life * (0.45 + Math.random() * 0.8), w: 0.13, hops: 1 }); }
    if (this.skips.length > 150) this.skips.splice(0, this.skips.length - 150);
  }
  handle(ev) {
    const P = this.puffs; if (ev.type === 'fall') return this.rocks?.start(ev); if (ev.type === 'breach') return this.rocks?.breach(ev);
    if (ev.type === 'struck') { const e = this.sim.enemies.find((o) => o.id === ev.id), dx = ev.x - ev.at.x, dz = ev.z - ev.at.z, l = Math.hypot(dx, dz) || 1; if (e?.look && this.time - (e.look.hitAt ?? -9) > 0.35) e.look.hitAt = this.time; this.splash(ev.x, ev.z, dx / l, dz / l, 0.9, 5); }
    if (ev.type === 'tracer' && ev.id !== undefined) { const o = (ev.side === 'squad' ? this.sim.squad : this.sim.enemies).find((q) => q.id === ev.id); if (o?.look) o.look.shotAt = this.time; }
    if (ev.type === 'tracer') { // start at the muzzle, with a flash
      const { from: a, to: b } = ev, l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1, r = ev.gun === 'hmg' ? 4 : { armour: 10, soft: 3.4, door: 2.6 }[ev.side] ?? 1.7, y = { armour: 0.6, soft: 0.3 }[ev.side] ?? 0.2, from = { x: a.x + (b.x - a.x) / l * r, y: a.y + (b.y - a.y) / l * r + y, z: a.z + (b.z - a.z) / l * r }, heavy = ev.gun === 'hmg', sniper = ev.gun === 'sniper', big = ev.side === 'armour' && !heavy;
      this.tracers.push({ ...ev, from, age: 0, life: sniper ? 0.24 : 0.14 }); if (!this.sim.inView(from.x, from.z)) return; P.add(from.x, from.y, from.z, { r: big ? [2, 4.6] : sniper ? [2.4, 1.2] : heavy ? [1.5, 0.8] : [0.75, 0.45], life: big ? 0.16 : sniper ? 0.11 : 0.055 }); this.lamp(from.x, from.y, from.z, big ? 3 : sniper ? 1.6 : 0.7, big ? 26 : sniper ? 14 : 7, big ? 0.14 : sniper ? 0.1 : 0.05); if (sniper) P.smoke(from.x, from.y - 0.5, from.z, 2, 0.5, 2.4, 1.1, 0.35, 0.75); if (big) P.smoke(from.x, from.y - 1, from.z, 5, 1.2, 5, 2, 0.45, 0.85);
      if (!big && Math.random() < (heavy || sniper ? 0.8 : 0.4)) P.add(b.x + Math.random() * 2 - 1, heightAt(b.x, b.z) + 0.4, b.z + Math.random() * 2 - 1, { vy: 2.4, r: [0.3, 1], life: 0.4, alpha: 0.4, shade: [0.7, 0.5] });
    }
    if (ev.type === 'incoming') P.add(ev.x, heightAt(ev.x, ev.z) + 46, ev.z, { vy: -30, r: [0.5, 0.5], life: 1.5 });
    if (ev.type === 'phase' && ev.phase === 'hold') this.marker = { x: this.sim.transport.x, next: 0 };
    if (ev.type === 'impact') {
      const { x, y, z } = ev;
      const big = SIZE[ev.arm] ?? 1;
      if (ev.weapon === 'cannon') { P.flash(x, y, z, 0.55 * big, 0.05); P.sparks(x, y, z, big > 1.5 ? 5 : 2, 9 * big, 0.17 * Math.min(1.5, big), 0.35); if ((this.hits = (this.hits ?? 0) + 1) % 2 || big > 1.5) { P.smoke(x, y, z, 1, 0.35 * big, 1.3 * big, 0.8, 0.4, 0.72); this.scar(x, y, z, 0.3 * big); } }
      else if (ev.arm === 'r80') { P.flash(x, y, z, 2, 0.08); this.lamp(x, y + 2, z, 1.8, 18, 0.16); this.shower(x, y, z, 26, 40, 0.6); P.sparks(x, y, z, 10, 26, 0.24, 0.6); P.smoke(x, y, z, 2, 0.6, 3, 1.6, 0.45, 0.7); this.scar(x, y, z, 0.8); } // a dart: a burst of sparks and some dust, no blast
      else if (ev.weapon === 'atgm') { this.last = { x, z, at: this.time }; this.lamp(x, y + 7, z, 7, 75, 0.75);
        P.flash(x, y, z, 30 * big, 0.45); P.sparks(x, y, z, 40, 42, 1, 1.6); P.smoke(x, y, z, 7, 11, 25, 2.2, 0.85, 1, 0.45); P.smoke(x, y, z, 10, 13, 32, 6.5, 0.5, 0.85, 0.7); this.scar(x, y, z, 4.5); this.boom = 1;
      } else { this.lamp(x, y + 3, z, 3.6, 34, 0.3); const s = ev.weapon === 'shell' ? 0.7 : ev.weapon === 'mortar' ? 1.15 : big; if (ev.weapon === 'mortar') { P.sparks(x, y, z, 16, 30, 0.8, 1.3); P.smoke(x, y, z, 5, 2, 9, 3.4, 0.6, 0.72, 0.25); } this.last = { x, z, at: this.time }; P.flash(x, y, z, 7.5 * s, 0.18); P.sparks(x, y, z, 14, 24, 0.5, 0.9); P.smoke(x, y, z, 3, 2, 7 * s, 2.6, 0.5, 0.9); this.scar(x, y, z, 1.8 * s); }
    }
    // Fire on the ground: a dozen places that burn, over a wide glow. Only the middle one lights up what is around it.
    if (ev.type === 'ignite') { const y = heightAt(ev.x, ev.z); this.scar(ev.x, y, ev.z, ev.r * 0.9); for (let i = 0; i < 9; i++) { const a = i * 2.4, d = ev.r * 0.85 * Math.sqrt(i / 8), x = ev.x + Math.sin(a) * d, z = ev.z + Math.cos(a) * d; this.fires.push({ x, y: heightAt(x, z) - 0.4, z, until: this.time + ev.life * (1 - 0.18 * i / 8), next: this.time + i * 0.02, dim: i > 0 }); } }
    // An airburst: one instant cone of white hot metal, a ring of black smoke with fire in it left hanging behind, and the whole circle hit at once.
    if (ev.type === 'burst') {
      const { x, y, z, radius, points } = ev, R = Math.random, tall = y - heightAt(x, z), late = -0.045; P.flash(x, y - 2, z, 10, 0.1); this.lamp(x, y - 10, z, 7, 80, 0.26);
      for (let i = 0; i < 6; i++) { const k = i / 14, r = 1.5 + radius * k * 0.7; P.add(x, y - tall * k, z, { r: [r, r * 1.1], life: 0.15 - k * 0.15, alpha: 0.9 - k * 1.4, shade: [1, 0.95] }); }
      for (let i = 0; i < 22; i++) { const a = i * 0.2856 + R() * 0.2, v = 22 + R() * 7; P.add(x + Math.sin(a) * 2, y + 2 + R() * 1.5, z + Math.cos(a) * 2, { vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: 2 + R() * 3, drag: 4, r: [3, 5 + R() * 1.6], life: 1.6 + R() * 1.1, alpha: 1.5, shade: [0.06, 0.02] }); }
      for (let i = 0; i < 6; i++) { const a = R() * 6.3; P.add(x + Math.sin(a) * 1.6, y + 1.5, z + Math.cos(a) * 1.6, { vx: Math.sin(a) * 5, vz: Math.cos(a) * 5, vy: 3, drag: 2, r: [2.2, 3], life: 0.3 + R() * 0.25, alpha: 0.8, shade: [0.98, 0.66] }); }
      points.forEach((p, i) => {
        this.darts.push({ from: { x: x + (p.x - x) * 0.06, y: y - tall * 0.06, z: z + (p.z - z) * 0.06 }, to: p, age: 0, w: 0.14 + R() * 0.16, fly: 0.03 + R() * 0.035, out: 0.09 + R() * 0.1 });
        if (i % 4 === 0) { P.add(p.x, p.y + 0.8, p.z, { vy: 2.5, age: late, r: [0.6, 2.8], life: 1.1 + R() * 0.6, alpha: 0.5, shade: [0.9, 0.5] }); this.scar(p.x, p.y, p.z, 0.6); } else if (i % 4 === 1) P.add(p.x, p.y + 0.4, p.z, { age: late, r: [1.1, 0.7], life: 0.12 }); else if (i % 4 === 2) this.shower(p.x, p.y, p.z, 1, 22, 0.5, late);
      });
    }
    // A round skips off the ground: sparks thrown forward, and the round itself glowing away at a new angle.
    if (ev.type === 'glance') {
      const { x, y, z, dir: d } = ev; for (let i = 0; i < 4; i++) { const k = 12 + Math.random() * 26; P.add(x, y + 0.3, z, { vx: (d.x + Math.random() * 0.5 - 0.25) * k, vy: d.y * k + Math.random() * 7, vz: (d.z + Math.random() * 0.5 - 0.25) * k, fall: 20, r: [0.22, 0.08], life: 0.25 + Math.random() * 0.35, shade: [1, 0.95] }); }
      this.skips.push({ x, y: y + 0.3, z, vx: d.x * ev.speed, vy: d.y * ev.speed, vz: d.z * ev.speed, age: 0, life: 0.5 + Math.random() * 0.6 }); if (this.skips.length > 150) this.skips.shift();
    }
    if (ev.type === 'clang') { const { x, y, z } = ev; if (ev.arm === 'r80') { P.flash(x, y + 1, z, 3.4, 0.1); this.lamp(x, y + 3, z, 3, 26, 0.22); this.shower(x, y + 1.2, z, 44, 52, 0.85); P.sparks(x, y + 1.2, z, 14, 15, 0.3, 1.2); } else P.sparks(x, y + 0.6, z, 4, 20, 0.2, 0.45); } // a dart through steel throws a fountain
    if (ev.type === 'broke') { const { x, z } = ev, y = heightAt(x, z); P.flash(x, y + 1, z, 2.6, 0.14); this.lamp(x, y + 3, z, 1.6, 18, 0.2); P.sparks(x, y + 1.4, z, 14, 20, 0.26, 0.8); P.smoke(x, y + 1, z, 4, 0.8, 4.5, 1.8, 0.5, 0.97); for (let i = 0; i < 3; i++) { const a = Math.random() * 6.3; this.toss(null, x, y + 2, z, Math.cos(a) * 6, 5 + Math.random() * 5, Math.sin(a) * 6, 0.4 + Math.random() * 0.4); } }
    if (ev.type === 'rpg') { const y = heightAt(ev.x, ev.z) + 3; P.flash(ev.x, y, ev.z, 2.2, 0.12); P.smoke(ev.x, y - 1, ev.z, 3, 0.6, 2.4, 1.4, 0.4, 0.8); }
    if (ev.type === 'crush') {
      const { p } = ev, spot = this.spotOf.get(p), y = heightAt(p.x, p.z) - 0.05, tall = ['wall', 'brick', 'fence', 'pole', 'tree', 'tree2', 'pine', 'poplar'].includes(p.kind); if (!spot) return;
      this.knock(spot); this.falls.push({ spot, t: 0, time: p.kind === 'pole' || TALL[p.kind] > 5 ? 0.8 : 0.4, x: p.x, y, z: p.z, lean: tall ? 1.5 : 0, squash: tall ? 1 : p.kind === 'bush' ? 0.2 : 0.4, axis: new THREE.Vector3(Math.cos(ev.yaw), 0, -Math.sin(ev.yaw)), rest: new THREE.Matrix4().makeTranslation(-p.x, -y, -p.z).multiply(spot.m) });
      if (S0(p.kind)) for (let i = 0; i < 7; i++) this.puffs.add(p.x + (Math.random() - 0.5) * 4, y + 0.6, p.z + (Math.random() - 0.5) * 4, { vy: 1.2, r: [0.6, 2.6], life: 1.1, alpha: 0.4, shade: [0.6, 0.45] });
      if (p.kind === 'wall' || p.kind === 'brick') for (let i = 0; i < 5; i++) this.toss(null, p.x + (Math.random() - 0.5) * 4, y + 1, p.z + (Math.random() - 0.5) * 4, Math.sin(ev.yaw) * 4 + Math.random() * 2, 2 + Math.random() * 3, Math.cos(ev.yaw) * 4 + Math.random() * 2, 0.5 + Math.random() * 0.4, true);
      if (p.kind === 'pole') { this.sim.level.wires.forEach((w, i) => { if (w.includes(p)) for (let k = 0; k < 24; k++) this.wire.setY(i * 24 + k, -60); }); this.wire.needsUpdate = true; }
      return;
    }
    if (ev.type === 'kill' && ev.kind === 'bike') return this.crash(ev);
    if (ev.type === 'kill') {
      const from = ev.at ?? (this.last && this.time - this.last.at < 0.2 && Math.hypot(ev.x - this.last.x, ev.z - this.last.z) < 12 ? this.last : null), W = this.sim.T.weapons[ev.weapon], heavy = from && !W?.bullets, huge = ev.weapon === 'atgm' && !W.bullets;
      let dx = from ? ev.x - from.x : -Math.sin(ev.yaw), dz = from ? ev.z - from.z : -Math.cos(ev.yaw); const gap = Math.hypot(dx, dz); if (gap < 0.2) { const a = Math.random() * 6.3; dx = Math.sin(a); dz = Math.cos(a); } else { dx /= gap; dz /= gap; }
      const c = { kind: ev.kind, x: ev.x, z: ev.z, dx: 0, dz: 0, up: 0, fly: 0, at: this.time, ...(ev.kind !== 'soldier' && { hull: ev.hulk ? ev.yaw : ev.body?.look?.hull ?? ev.yaw }), tip: (Math.random() - 0.5) * 0.3, turn: Math.random() * 6, yaw: ev.yaw + (Math.random() - 0.5) };
      if (ev.kind === 'soldier') {
        const near = Math.max(0.35, 1 - gap / 9), R = Math.random, body = heavy && R() < LIMP && this.sim.inView(ev.x, ev.z) ? this.ragdolls.add({ look: ev.body?.look, x: ev.x, y: heightAt(ev.x, ev.z), z: ev.z, yaw: ev.body?.look?.leg ?? ev.yaw, size: this.sim.T.scale.figure }) : null;
        if (body) { // goes limp and is thrown by the blast, to land however it lands
          body.push(dx, dz, (huge ? 18 : 13.5) * near * (0.75 + R() * 0.5), (huge ? 14 : 11.5) * Math.sqrt(near) * (0.7 + R() * 0.5), (R() < 0.7 ? -1 : 1) * (1.5 + R() * 5) * Math.sqrt(near), (R() - 0.5) * 7); c.body = body; c.span = 1;
        } else if (heavy) { // thrown clear, turning over in the air, and left where they land
          const go = (huge ? 13 : 6.5) * near * (0.7 + Math.random() * 0.6), back = Math.random() < 0.6; Object.assign(c, { clip: back ? 'tumble' : 'flung', dx: dx * go, dz: dz * go, up: (huge ? 7 : 3.4) * near * (0.7 + Math.random() * 0.6) }); c.fly = 0.5 + Math.sqrt(c.up) * 0.28; c.span = c.fly * 1.28; c.yaw = Math.atan2(back ? -dx : dx, back ? -dz : dz) + (Math.random() - 0.5) * 0.7;
        } else if (from) { // the autocannon knocks them off their feet
          const go = 1.2 + Math.random() * 1.6; c.clip = ['jolt', 'spin', 'drop', 'tumble'][Math.floor(Math.random() * 3.35)]; Object.assign(c, { dx: dx * go, dz: dz * go, up: c.clip === 'tumble' ? 1.3 : 0.25, fly: 0.45 }); c.span = c.clip === 'tumble' ? 0.8 : CLIPS[c.clip].once; if (c.clip === 'tumble') c.fly = 0.62; c.yaw = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.9;
        } else c.clip = ['fall', 'drop', 'spin'][Math.floor(Math.random() * 3)];
        c.span ??= CLIPS[c.clip].once; if (body) c.kind = 'body'; this.splash(ev.x, ev.z, dx, dz, from ? (body ? 1.5 : heavy ? 2.6 : 2) : 0.9, from ? (body ? 7 : heavy ? 16 : 13) : 4);
      }
      // Direct hits sometimes break the body apart: often from the big weapons, now and then from the autocannon.
      const broken = ev.kind === 'soldier' && ev.weapon && from && Math.random() < (TEAR[W?.id] ?? { atgm: 0.8, rockets: 0.45, cannon: 0.14 }[ev.weapon] ?? 0) * (gap < 2 ? 1.25 : gap < 5 ? 1 : 0.4);
      if (broken) { this.burst(ev.x, ev.z, dx, dz, huge ? 13 : heavy ? 8 : 5); if (c.body) this.ragdolls.drop(c.body); } else { this.corpses.push(c); if (c.body) { const y = heightAt(ev.x, ev.z), o = 5 + Math.random() * 6; this.toss(PIECES[5], ev.x, y + 2.6, ev.z, dx * o + Math.random() * 6 - 3, 6 + Math.random() * 6, dz * o + Math.random() * 6 - 3, this.sim.T.scale.figure); } } // the rifle flies off on its own
      if (this.corpses.length > 36) { const old = this.corpses.shift(); if (old.body) this.ragdolls.drop(old.body); }
      if (ev.kind !== 'soldier') { const y = heightAt(ev.x, ev.z); for (let i = 0; i < 9; i++) { const a = Math.random() * 6.3, o = 4 + Math.random() * 9; this.toss(null, ev.x, y + 2.5, ev.z, Math.cos(a) * o, 8 + Math.random() * 12, Math.sin(a) * o, 0.7 + Math.random() * 1.1); } P.flash(ev.x, y + 1, ev.z, 9, 0.3); this.lamp(ev.x, y + 4, ev.z, 4.5, 45, 0.55); P.sparks(ev.x, y + 1, ev.z, 22, 24, 0.5, 1.1); P.smoke(ev.x, y, ev.z, 4, 3, 8, 3.5, 0.55, 0.95); this.fires.push({ x: ev.x, y, z: ev.z, until: this.time + 14, next: 0 }); }
    }
    if (ev.type === 'inferno') this.extras?.inferno(ev);
    if (ev.type === 'detonate') {
      const { x, z } = ev, y = heightAt(x, z); this.lamp(x, y + 9, z, 9, 100, 1.2); P.flash(x, y + 4, z, 34, 0.5); P.sparks(x, y + 3, z, 60, 46, 0.9, 2); P.smoke(x, y, z, 10, 9, 26, 7, 0.6, 0.95); this.scar(x, y, z, 7); this.boom = 1; this.wreckRadar(); for (let i = 0; i < 3; i++) this.fires.push({ x: x + i * 2 - 2, y: y + 1, z: z + i - 1, until: this.time + 60, next: 0 });
      for (let i = 0; i < 12; i++) { const a = Math.random() * 6.3, o = 6 + Math.random() * 13; this.toss(null, x, y + 4, z, Math.cos(a) * o, 10 + Math.random() * 14, Math.sin(a) * o, 0.7 + Math.random() * 1.2); }
    }
  }
  // A motorbike goes down: it slides on along its way with sparks and dust, or is thrown over by a blast, and ends up on its side.
  crash(ev) {
    const { x, z } = ev, P = this.puffs, y = heightAt(x, z), W = this.sim.T.weapons[ev.weapon], blast = W && !W.bullets, v = ev.hulk ? 0 : ev.body?.look?.pace ?? 0, R = Math.random, side = R() < 0.5 ? -1 : 1; let dx = Math.sin(ev.yaw) * v * 0.55, dz = Math.cos(ev.yaw) * v * 0.55;
    if (blast && ev.at) { const a = Math.atan2(x - ev.at.x, z - ev.at.z), o = 3 + R() * 3; dx += Math.sin(a) * o; dz += Math.cos(a) * o; }
    this.corpses.push({ kind: 'bike', x, z, dx, dz, yaw: ev.yaw, spin: side * (0.5 + R() * 1.6), side, up: blast ? 2.5 + R() * 3 : v ? 0.5 : 0, over: blast ? 1 : 0, lean: ev.hulk ? 0.16 : 0, at: this.time, span: blast ? 0.95 : 0.4 + v * 0.045 }); if (this.corpses.length > 36) { const old = this.corpses.shift(); if (old.body) this.ragdolls.drop(old.body); }
    P.flash(x, y + 1, z, blast ? 5 : 2.4, 0.14); this.lamp(x, y + 3, z, blast ? 3 : 1.4, blast ? 30 : 16, 0.25); P.sparks(x, y + 1, z, 14, 18, 0.28, 0.8); P.smoke(x, y, z, 3, 1.4, 4.4, 1.8, 0.5, 0.8); for (let i = 0; i < 3; i++) { const a = R() * 6.3, o = 3 + R() * 5; this.toss(null, x, y + 1.5, z, Math.cos(a) * o + dx, 5 + R() * 6, Math.sin(a) * o + dz, 0.35 + R() * 0.4); }
  }
  // The truck burns out and slumps, and the antenna comes down beside it. quiet: it had already happened before this phone joined.
  wreckRadar(quiet = false) {
    if (this.wrecked) return; this.wrecked = true; if (quiet) this.fell = 1; const o = OBJECTIVE, spot = this.spotOf.get(this.sim.level.props.find((p) => p.kind === 'objective')); if (!spot) return; const y = heightAt(o.x, o.z) - 0.1;
    spot.tint = new THREE.Color(0.32, 0.32, 0.32); this.knock(spot); this.falls.push({ spot, t: quiet ? 0.99 : 0, time: 0.5, x: o.x, y, z: o.z, lean: 0.13, squash: 0.66, axis: new THREE.Vector3(Math.sin(o.yaw), 0, Math.cos(o.yaw)), rest: new THREE.Matrix4().makeTranslation(-o.x, -y, -o.z).multiply(spot.m) });
  }
  // The antenna turns until its part is taken out, then runs down. Blown up, it is thrown clear and lands on its back.
  turnRadar(dt) {
    const S = this.sim, R = this.radar, o = this.radarAt; if (S.detonated && !this.wrecked) { this.late = (this.late ?? 0) + dt; if (this.late > 1) this.wreckRadar(true); }
    if (!this.wrecked) { this.spin += ((S.taken ? 0 : 0.9) - this.spin) * Math.min(1, dt * 0.7); R.rotation.y += this.spin * dt; return; }
    if (this.fell >= 1 && this.laid) return; this.fell = Math.min(1, this.fell + dt / 1.7); this.laid = this.fell >= 1; const h = this.fell, x = o.x - 1.5 * h, z = o.z - 9 * h, floor = heightAt(x, z) + 0.9; R.position.set(x, o.y + (floor - o.y) * h * h + 34 * h * (1 - h), z); R.rotation.x = -(Math.PI * 2 + 1.25) * h; R.rotation.z = 0.12 * h;
    if (this.laid && dt) { this.puffs.smoke(x, floor, z, 5, 2, 7, 2.4, 0.45, 0.7); this.fires.push({ x, y: floor, z, until: this.time + 40, next: 0 }); }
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
    this.root.updateWorldMatrix(true, false); this.clip.uArea.value.copy(this.root.matrixWorld).invert();
    this.puffs.frozen = dt === 0; this.world.position.set(-S.center.x, 0, -S.center.z);
    this.refresh(); this.sea?.material.uniforms.uWave.value.set(this.time * 0.006, Math.sin(this.time * 0.5) * 0.012); if (this.radar) this.turnRadar(dt);
    const n = {}, add = (name, ...a) => { const i = n[name] ?? 0; if (i >= P[name].cap) return; n[name] = i + 1; this.put(P[name], i, ...a); };
    const cooled = (age, span) => { const t = Math.min(1, age / span); return 0.9 * (1 - t) ** 2 + 0.1; };
    // One soldier: matrix, tint, and which frames of the skeleton to show.
    const figure = (kind, x, y, z, yaw, a, b, mix, twist, glow = 1, size = 1, mask = 0) => { const i = n[kind] ?? 0, im = P[kind]; if (i >= im.cap || !this.seen(x, y + 2, z, 4 * f)) return; n[kind] = i + 1; this.put(im, i, x, y, z, yaw, f * size); im.setColorAt(i, col.setScalar(glow)); im.anim.setXYZW(i, a, b, mix, twist); im.part.setX(i, mask); };
    // Friendly strobe: a crisp double blink on a steady beat, unlike anything that burns.
    const strobe = this.beat = (key, period, x, y, z, r, vx = 0, vz = 0) => { const k = Math.floor((this.time + (key * 0.37) % 1) / period); if (this.beats[key] === k) return; this.beats[key] = k; for (const age of [0, -0.17]) this.puffs.add(x - vx * age, y, z - vz * age, { r: [r, r * 0.85], life: 0.09, age, vx, vz, seed: 2 }); }; // seed over 1: blue
    // Picks a clip from what the simulation says a soldier is doing, and keeps the feet in step with the ground.
    const person = (kind, e) => {
      const A = (e.look ??= { x: e.x, z: e.z, leg: e.yaw, clip: 'aim', was: 0, mix: 1, step: Math.random(), pace: 0, idle: Math.random(), yaw: e.yaw, reload: this.time + 4 + Math.random() * 9, tempo: 0.7 + Math.random() * 0.6, gait: 0.93 + Math.random() * 0.14, react: 0.04 + Math.random() * 0.45, ...(e.seat !== undefined && { clip: e.seat ? 'pillion' : 'ride', now: frameOf(e.seat ? 'pillion' : 'ride', 0), slow: 0.36 }), ...(e.dazed && { clip: 'prone', now: frameOf('prone', 0) }) }), dx = e.x - A.x, dz = e.z - A.z, d = Math.hypot(dx, dz); A.x = e.x; A.z = e.z;
      A.pace += ((dt > 0 ? d / dt : 0) - A.pace) * Math.min(1, dt * 8); const moving = e.moving && A.pace > 0.45, friend = kind === 'squad', fighting = friend ? !!e.target : e.engaged && !e.fleeing;
      let clip = e.dazed === true || e.dazed > S.time ? 'prone' : e.unarmed ? moving ? A.pace > 2.4 ? 'run' : 'walk' : e.crouch ? 'kneel' : 'aim' : this.time - (A.hitAt ?? -9) < 0.3 ? 'hit' : !moving && S.time - (e.throwAt ?? -9) < 0.75 ? 'throw' : e.planting && !moving ? 'plant' : moving ? (A.pace > (friend ? 5 : 4.2) ? (S.contact || !friend && e.seen ? 'dash' : 'run') : fighting ? 'stalk' : friend ? 'walk' : A.pace > 2.6 ? 'run' : 'stalk') : friend && ((S.phase === 'hold' && !e.post && e.id % 3 === 0) || (S.bound && !e.post?.q && e.id !== 3)) ? 'prone' : (friend ? e.post?.by?.big && e.id % 2 : e.id % 3 === 1) ? 'aim' : 'kneel';
      if (clip === 'kneel' || A.reloading) { if (!A.reloading && fighting && this.time > A.reload) A.reloading = this.time; if (A.reloading) { if (moving || clip === 'hit' || this.time - A.reloading > CLIPS.reload.once) { A.reloading = 0; A.reload = this.time + 7 + Math.random() * 9; } else clip = 'reload'; } }
      // Nobody changes pose at the same instant as the others.
      if (clip !== A.clip && STILL.has(clip) && STILL.has(A.clip)) { A.since ??= this.time; if (this.time - A.since < A.react) clip = A.clip; } else A.since = undefined;
      const C = CLIPS[clip]; let want = e.yaw, back = 1; if (C.stride) { if (d > 1e-4) want = Math.atan2(dx, dz); if (clip !== 'run' && clip !== 'dash' && Math.abs(wrap(want - e.yaw)) > 1.75) { want += Math.PI; back = -1; } if (d < 1e-4) want = A.leg; }
      A.leg += wrap(want - A.leg) * Math.min(1, dt * 11); A.yaw += wrap(e.yaw - A.yaw) * Math.min(1, dt * 12); if (C.stride) A.step += back * d / (C.stride * f * A.gait); A.idle += dt * 0.35 * A.tempo;
      if (clip !== A.clip) { A.was = A.now ?? frameOf(A.clip, 0); A.clip = clip; A.mix = 0; } A.mix = Math.min(1, A.mix + dt / (A.slow ? A.slow : clip === 'prone' ? 0.4 : clip === 'hit' ? 0.06 : 0.16)); const ph = clip === 'hit' ? (this.time - A.hitAt) / C.once : clip === 'throw' ? (S.time - e.throwAt) / C.once : clip === 'reload' ? (this.time - A.reloading) / C.once : C.stride ? A.step : A.idle; A.now = frameOf(clip, ph); A.ph = ph;
      // Changing pose blends from the old one. After that the blend smooths the steps between stored frames.
      let fa = A.was, fb = A.now, fm = A.mix * A.mix * (3 - 2 * A.mix); if (A.mix >= 1) { A.slow = 0; [fa, fb, fm] = framesOf(clip, ph); }
      // Recoil rocks the shooter back. With nothing to shoot at, the squad keeps looking around.
      const rock = moving ? 0 : 0.2 * Math.max(0, 1 - (this.time - (A.shotAt ?? -9)) / 0.09), scan = friend && !fighting && !moving ? Math.sin(this.time * 0.75 * A.tempo + e.id * 1.9) * 0.45 + Math.sin(this.time * 0.31 + e.id * 4.1) * 0.3 : 0;
      figure(kind, e.x - Math.sin(A.yaw) * rock, heightAt(e.x, e.z), e.z - Math.cos(A.yaw) * rock, A.leg, fa, fb, fm, clip === 'run' || clip === 'dash' || clip === 'reload' || clip === 'prone' || clip === 'plant' ? 0 : clamp(wrap(A.yaw - A.leg) + scan, -1.25, 1.25), 1, 1, e.unarmed ? NO_GUN : 0);
      // The part rides on the back of whoever carries it, through every pose.
      if (e === S.carrier) { const B = bones(C, C.once ? Math.min(1, ph) : ((ph % 1) + 1) % 1)[1], im = P.part; q.setFromAxisAngle(up, A.leg); m4.compose(v.set(e.x, heightAt(e.x, e.z), e.z), q, s3.setScalar(f)).multiply(B).multiply((this.m6 ??= new THREE.Matrix4()).makeTranslation(0, 1.3, -0.26)); im.setMatrixAt(0, m4); n.part = 1; }
      if ((clip === 'run' || clip === 'dash') && Math.random() < dt * 5 && S.inView(e.x, e.z)) this.puffs.add(e.x, heightAt(e.x, e.z) + 0.3, e.z, { vy: 0.7, r: [0.35, 1.3], life: 0.7, alpha: 0.22, shade: [0.62, 0.5] });
    };
    // Vehicles lie on the slope and turn their guns separately from the hull.
    const vehicle = (type, x, z, hull, gun, glow, { lift = 0, wreck = null, slump = 0 } = {}) => {
      const i = n[type] ?? 0; if (i >= P[type].cap || !this.seen(x, heightAt(x, z) + 2, z, 9 * f + (wreck ? 24 : 0))) return; n[type] = n[type + '-top'] = i + 1; const k = f * 0.86, r = 5, y = heightAt(x, z), nx = heightAt(x - r, z) - heightAt(x + r, z), nz = heightAt(x, z - r) - heightAt(x, z + r);
      const Q = this.q1 ??= new THREE.Quaternion(), Q2 = this.q2 ??= new THREE.Quaternion(), T = type === 'armour' ? S.T.enemies.armour.turn ? TURRET : [0, 1.58, 0.15] : [0, 1.02, -1.2]; Q.setFromUnitVectors(up, v.set(nx, r * 2, nz).normalize()).multiply(Q2.setFromAxisAngle(up, hull)); if (lift) Q.multiply(Q2.setFromAxisAngle(s3.set(1, 0, 0), lift)); if (wreck) Q.multiply(Q2.setFromAxisAngle(s3.set(0, 0, 1), wreck.tip));
      P[type].setMatrixAt(i, m4.compose(v.set(x, y, z), Q, s3.setScalar(k))); P[type].setColorAt(i, col.setScalar(glow));
      const top = v.set(...T).multiplyScalar(k).applyQuaternion(Q), blown = !!wreck; if (blown) { const h = Math.min(1, wreck.age / 1.3); top.set(Math.sin(wreck.turn) * 8 * h, 1 + 22 * h * (1 - h), Math.cos(wreck.turn) * 8 * h); Q.setFromEuler(this.euler.set(h * 6.6, wreck.turn, 0)); } else { Q.multiply(Q2.setFromAxisAngle(up, gun - hull)); if (slump) Q.multiply(Q2.setFromAxisAngle(s3.set(1, 0, 0), -slump)); }
      P[type + '-top'].setMatrixAt(i, m4.compose(top.add(this.at ??= new THREE.Vector3()).set(top.x + x, top.y + y, top.z + z), Q, s3.setScalar(k))); P[type + '-top'].setColorAt(i, col.setScalar(glow));
    };
    // A motorbike on the slope of the ground. lean: to its side. lift: nose down. Leaves its place in m6 and Q for the riders.
    const wheels = (x, y, z, hull, lean, lift, glow = 1) => {
      const Q = this.q1 ??= new THREE.Quaternion(), Q2 = this.q2 ??= new THREE.Quaternion(), r = 2.2, nx = heightAt(x - r, z) - heightAt(x + r, z), nz = heightAt(x, z - r) - heightAt(x, z + r); Q.setFromUnitVectors(up, v.set(nx, r * 2, nz).normalize()).multiply(Q2.setFromAxisAngle(up, hull)); if (lift) Q.multiply(Q2.setFromAxisAngle(s3.set(1, 0, 0), lift)); if (lean) Q.multiply(Q2.setFromAxisAngle(s3.set(0, 0, 1), -lean));
      const i = n.bike ?? 0, im = P.bike; if (i >= im.cap || !this.seen(x, y + 2, z, 5 * f)) return false; n.bike = i + 1; im.setMatrixAt(i, m4.compose(v.set(x, y, z), Q, s3.setScalar(f))); im.setColorAt(i, col.setScalar(glow)); return true;
    };
    const seated = (clip, back, phase, twist, mask) => { const im = P.hostile, i = n.hostile ?? 0; if (i >= im.cap) return; n.hostile = i + 1; const [a, b, k] = framesOf(clip, phase); im.setMatrixAt(i, (this.m6 ??= new THREE.Matrix4()).makeTranslation(0, 0, back).premultiply(m4)); im.setColorAt(i, col.setScalar(1)); im.anim.setXYZW(i, a, b, k, twist); im.part.setX(i, mask); };
    const rode = (e) => {
      const y = heightAt(e.x, e.z), A = (e.look ??= { x: e.x, z: e.z, hull: e.hull ?? e.yaw, pace: 0, dust: 0, turn: 0, nod: 0, lean: 0 }), hull = e.hull ?? e.yaw, d = Math.hypot(e.x - A.x, e.z - A.z), was = A.pace; A.x = e.x; A.z = e.z;
      if (dt > 0) { A.pace += (Math.min(30, d / dt) - A.pace) * Math.min(1, dt * 8); A.turn += (wrap(hull - A.hull) / dt - A.turn) * Math.min(1, dt * 7); A.nod += ((A.pace - was) / dt * -0.012 - A.nod) * Math.min(1, dt * 6); A.lean += (clamp(A.turn * A.pace * 0.035, -0.62, 0.62) - A.lean) * Math.min(1, dt * 8); } A.hull = hull;
      const bump = Math.min(1, A.pace / 8) * (Math.sin(this.time * 21 + e.id) + Math.sin(this.time * 13.7 + e.id * 2)); this.tread(e, 1, 0.85, 1.2); add('shadow', e.x, y + 0.2, e.z, 0, f * 0.85);
      if (wheels(e.x, y + Math.max(0, bump) * 0.09, e.z, hull, A.lean, clamp(A.nod, -0.2, 0.16) + bump * 0.012)) { const t = this.time * 1.6 + e.id * 0.31; seated('ride', 0, t, 0, NO_GUN); seated('pillion', -0.58, t + 0.2, clamp(wrap(e.yaw - hull), -1.25, 1.25), 0); }
      A.dust += d; if (A.dust > 2.6 && S.inView(e.x, e.z)) { A.dust = 0; this.puffs.smoke(e.x - Math.sin(hull) * 1.8, y, e.z - Math.cos(hull) * 1.8, 1, 0.6, 4, 2, 0.3, 0.62, 0.2); }
    };
    for (const b of S.parked) if (S.inView(b.x, b.z)) { add('shadow', b.x, heightAt(b.x, b.z) + 0.2, b.z, 0, f * 0.8); wheels(b.x, heightAt(b.x, b.z), b.z, b.hull, 0.16, 0, 0.8); }
    for (const m of S.squad) {
      if (m.aboard) continue; const y = heightAt(m.x, m.z); this.tread(m, 1.5, 0.5, 1.4);
      if (!m.alive) { m.fellAt ??= this.time; const age = this.time - m.fellAt, c = frameOf('fall', age / CLIPS.fall.once); figure('squad', m.x, y, m.z, m.yaw, c, c, 0, 0, cooled(age - 3, 40)); continue; }
      person('squad', m); 
      // Infrared strobe: how the squad is told apart from hostiles in the thermal view.
      strobe(m.id, 0.95 + m.id * 0.03, m.x, y + 4.6, m.z, 1.5);
      add('shadow', m.x, y + 0.2, m.z, 0, 0.55 * f);
    }
    // The prisoners: ours, without weapons, and with a slower strobe.
    for (const p of S.freed) {
      if (p.hidden || p.aboard) continue; const y = heightAt(p.x, p.z);
      if (!p.alive) { p.fellAt ??= this.time; const age = this.time - p.fellAt, c = frameOf('fall', age / CLIPS.fall.once); figure('squad', p.x, y, p.z, p.yaw, c, c, 0, 0, cooled(age - 3, 40), 0.96, NO_GUN); continue; }
      person('squad', p); strobe(p.id, 1.9, p.x, y + 4.4, p.z, 1.2); add('shadow', p.x, y + 0.2, p.z, 0, 0.5 * f);
    }
    // Cutting tools at work in the radar's open bay, or on the cell door.
    if (S.phase === 'objective' && !['leader', 'staff'].includes(S.level.goal) && Math.random() < dt * 5) { const o = OBJECTIVE, w = S.level.rescue ? [o.x - 0.6, o.z + 0.7] : toWorld({ x: o.x, z: o.z, c: Math.cos(o.yaw), s: Math.sin(o.yaw) }, -1.6, 0.4); this.puffs.sparks(w[0], heightAt(w[0], w[1]) + 2.6, w[1], 5, 7, 0.16, 0.5); }
    // Cars shot to a standstill: nose down, gunner slumped, steam at first, then smoke, and flames as they come close to blowing up.
    for (const h of S.hulks) {
      const y = heightAt(h.x, h.z), r = S.T.enemies.soft.radius * f; h.age = (h.age ?? 0) + dt; const low = Math.min(1, h.age / 0.5); this.tread(h, r + 0.3, 0.95, 1.5);
      vehicle('soft', h.x, h.z, h.hull, h.body?.look?.gun ?? h.yaw, 1, { lift: 0.07 * low, slump: 0.6 * low }); add('shadow', h.x, y + 0.25, h.z, 0, r * 1.05); if (!S.inView(h.x, h.z)) continue;
      h.fume = (h.fume ?? 0) + dt * (h.age < 3 ? 16 : 7); const bx = h.x + Math.sin(h.hull) * f, bz = h.z + Math.cos(h.hull) * f; for (; h.fume >= 1; h.fume--) this.puffs.add(bx + Math.random() - 0.5, y + 2, bz + Math.random() - 0.5, { vy: 3.6, vx: 1.3, drag: 0.35, r: [0.6, 3.4], life: h.age < 3 ? 1.5 : 2.6, alpha: 0.42, shade: h.age < 3 ? [0.97, 0.6] : [0.62, 0.32] });
      if (h.hp < h.full * 0.7 && Math.random() < dt * 26) this.puffs.add(bx + Math.random() * 1.6 - 0.8, y + 1.6, bz + Math.random() * 1.6 - 0.8, { vy: 4 + Math.random() * 4, r: [0.9 * (1 - h.hp / h.full) + 0.3, 0.2], life: 0.4, alpha: 0.6, shade: [0.93, 0.62] });
    }
    for (const e of S.enemies) {
      if (e.type === 'bike') { rode(e); continue; }
      const y = heightAt(e.x, e.z), r = S.T.enemies[e.type].radius * f; if (e.type !== 'soldier') this.tread(e, r + 0.3, 0.95, 1.5); else { this.tread(e, 1.5, 0.5, 1.4); person('hostile', e); add('shadow', e.x, y + 0.2, e.z, 0, r * 0.6); continue; }
      const A = (e.look ??= { x: e.x, z: e.z, hull: e.yaw, pace: 0, dust: 0 }), dx = e.x - A.x, dz = e.z - A.z, d = Math.hypot(dx, dz), was = A.pace; A.x = e.x; A.z = e.z; A.pace += ((dt > 0 ? d / dt : 0) - A.pace) * Math.min(1, dt * 5);
      if (e.hull !== undefined) A.hull = e.hull; else if (A.pace > 0.3 && d > 1e-4) { let want = Math.atan2(dx, dz); if (A.pace < 2 && Math.abs(wrap(want - A.hull)) > 1.6) want += Math.PI; A.hull += wrap(want - A.hull) * Math.min(1, dt * (A.pace < 2 ? 0.6 : 3.2)); }
      A.nod = (A.nod ?? 0) * Math.exp(-dt * 3) + (was - A.pace) * 0.05; const gun = (A.gun = (A.gun ?? e.yaw) + clamp(wrap(e.yaw - (A.gun ?? e.yaw)), -dt * 1.5, dt * 1.5)), shake = A.pace > 2 ? Math.sin(this.time * 17 + e.id) * 0.008 : 0;
      vehicle(e.type, e.x, e.z, A.hull, gun, 1, { lift: clamp(A.nod, -0.09, 0.09) + shake }); add('shadow', e.x, y + 0.25, e.z, 0, r * 1.05);
      A.dust += d; if (A.dust > 2.2 && S.inView(e.x, e.z)) { A.dust = 0; const q2 = r * 0.9; this.puffs.smoke(e.x - Math.sin(A.hull) * q2, y, e.z - Math.cos(A.hull) * q2, 1, 1, 4.6, 2.2, 0.3, 0.6, 0.2); }
    }
    this.ragdolls.step(dt, heightAt, (x, y, z) => this.wall(x, y, z)); this.corpses = this.corpses.filter((d) => !d.body?.gone);
    for (const d of this.corpses) { const age = this.time - d.at; if (d.body) { this.limp(d, age, dt, n, cooled(age - 2, 20)); continue; } if (!S.inView(d.x, d.z, 1.1)) continue;
      if (d.kind === 'bike') { const t = Math.min(1, age / d.span), go = 1 - (1 - t) ** 2, x = d.x + d.dx * go, z = d.z + d.dz * go, y = heightAt(x, z), low = Math.min(1, age / (d.span * 0.6)); wheels(x, y + d.up * 4 * t * (1 - t) + 0.3 * low, z, d.yaw + d.spin * go, d.side * (d.lean + (1.42 - d.lean) * low * low), d.over * Math.PI * 2 * t, cooled(age - 6, 30) + 0.1); add('shadow', x, y + 0.2, z, 0, f * 0.8); if (t < 1 && d.dx * d.dx + d.dz * d.dz > 9 && Math.random() < dt * 40) this.puffs.add(x, y + 0.6, z, { vy: 1, r: [0.6, 2.4], life: 0.9, alpha: 0.35, shade: [0.66, 0.5] }); continue; }
      if (d.kind === 'soldier') { const c = frameOf(d.clip, age / d.span), t = d.fly ? Math.min(1, age / d.fly) : 1, go = d.up > 1 ? t : 1 - (1 - t) ** 2, x = d.x + d.dx * go, z = d.z + d.dz * go, y = heightAt(x, z);
        if (d.fly && t >= 1 && !d.down) { d.down = true; if (d.up > 1) { this.puffs.smoke(x, y, z, 2, 0.6, 2.2, 0.9, 0.35, 0.62); this.splats.push({ x, z, yaw: d.yaw, r: 1.3, flip: 1, map: 'splat1', at: this.time }); } }
        if (d.up > 1 && t < 1 && Math.random() < dt * 40) this.puffs.add(x, y + 1.5 + d.up * 4 * t * (1 - t), z, { r: [0.3, 0.7], life: 0.35, alpha: 0.5, shade: [0.97, 0.7] });
        figure('hostile', x, y + d.up * 4 * t * (1 - t), z, d.yaw, c, c, 0, 0, cooled(age - 2, 20)); if (t < 1) add('shadow', x, y + 0.2, z, 0, f * 0.5); } else vehicle(d.kind, d.x, d.z, d.hull, d.hull, cooled(age, 45), { wreck: { age, tip: d.tip, turn: d.turn } }); }
    this.fling(dt, n); this.topple(dt); this.rocks?.update(dt, n); this.works?.update(dt); this.extras?.update(dt, n);
    this.scars = this.scars.filter((s) => this.time - s.at < 16);
    for (const s of this.scars) { const i = n.scar ?? 0; if (i >= P.scar.cap) break; n.scar = i + 1; this.lay(P.scar, i, s.x, s.z, s.x, s.r, s.r * 0.8, 0.22); const t = Math.min(1, (this.time - s.at) / 14); P.scar.setColorAt(i, col.setScalar(1.7 * (1 - t) ** 2.4)); }
    // Splashes spread for a moment, then cool from white to nothing.
    const HOT = 13; this.splats = this.splats.filter((d) => this.time - d.at < HOT); this.drops = this.drops.filter((d) => this.time - d.at < HOT * 0.7);
    const warmth = (age, span) => col.setScalar(2.3 * Math.max(0, 1 - age / span) ** 2.2);
    for (const d of this.splats) { const i = n[d.map] ?? 0; if (i >= P[d.map].cap) continue; n[d.map] = i + 1; const age = this.time - d.at, r = d.r * (0.45 + 0.55 * Math.min(1, age / 0.22)) * (1 + Math.min(0.25, age * 0.04)); this.lay(P[d.map], i, d.x, d.z, d.yaw, r * d.flip, r, 0.26); P[d.map].setColorAt(i, warmth(age, HOT)); }
    for (const d of this.drops) { const i = n.drop ?? 0; if (i >= P.drop.cap) break; n.drop = i + 1; this.lay(P.drop, i, d.x, d.z, d.yaw, d.r, d.r * 1.3, 0.24); P.drop.setColorAt(i, warmth(this.time - d.at, HOT * 0.7)); }
    this.fires = this.fires.filter((b) => b.until > this.time);
    for (const b of this.fires) if (this.time > b.next) { // ragged tongues that lick upwards and cool as they rise, over a dull steady glow, under dark smoke. Never a clean white flash.
      const R = Math.random; b.next = this.time + 0.05 + R() * 0.1; this.puffs.add(b.x + R() * 3 - 1.5, b.y + 1.2, b.z + R() * 3 - 1.5, { vy: 5 + R() * 6, vx: 0.6 + R(), r: [0.7 + R() * 0.7, 0.2], life: 0.35 + R() * 0.45, alpha: 0.6, shade: [0.92, 0.6] });
      if (R() < 0.3) this.puffs.add(b.x, b.y + 1.4, b.z, { r: [1.9, 2.2], life: 0.7, alpha: 0.3, shade: [0.86, 0.74] }); if (R() < 0.22) this.puffs.add(b.x, b.y + 6, b.z, { vy: 4, vx: 1.6, drag: 0.3, r: [1.3, 5.5], life: 3.4, alpha: 0.42, shade: [0.5, 0.3] }); }
    const tr = S.transport;
    for (const k in this.craft) {
      const g = this.craft[k]; g.visible = tr.visible && tr.kind === k; if (!g.visible) continue;
      const y = Math.max(0, heightAt(tr.x, tr.z)), boat = k === 'boat', slow = Math.min(1, dt * 2.5), fast = Math.max(0, tr.v), flare = !boat && tr.y > 1 && tr.y < 22 && S.phase !== 'leave' && S.phase !== 'move1';
      g.pace = Math.abs(tr.v); g.lean += (clamp(-tr.turn * tr.v * (boat ? 0.016 : 0.022), -0.42, 0.42) - g.lean) * slow; g.dip += ((boat ? -Math.min(0.16, fast * 0.008) : Math.min(0.2, fast * 0.009) - (flare ? 0.2 : 0)) - g.dip) * slow;
      g.position.set(tr.x, y + tr.y + (k === 'boat' ? Math.sin(this.time * 3) * 0.12 - 0.5 : 0.1 + Math.sin(this.time * 1.7) * Math.min(0.35, tr.y * 0.1)), tr.z); g.rotation.set(g.dip + (boat ? Math.sin(this.time * 4) * 0.02 : 0), tr.yaw, g.lean + Math.sin(this.time * 1.1) * 0.03); g.scale.setScalar(f * 0.8); add('shadow', tr.x, y + 0.3, tr.z, 0, k === 'boat' ? 4 : 7); g.updateMatrix();
      const vx = Math.sin(tr.yaw) * tr.v, vz = Math.cos(tr.yaw) * tr.v, on = (x, h, z) => (this.at3 ??= new THREE.Vector3()).set(x, h, z).applyMatrix4(g.matrix); { const p = on(0, boat ? 2.5 : 3.3, boat ? -2.9 : -1.6); strobe(10, 1.15, p.x, p.y, p.z, 2, vx, vz); if (!boat) { const t = on(0, 4.5, -9); strobe(11, 1.15, t.x, t.y, t.z, 1.7, vx, vz); } }
      g.guns.forEach((mesh, i) => { const w = tr.guns[i]; mesh.visible = !!w; if (w) { mesh.position.set(w.left / (f * 0.8), w.up / (f * 0.8), w.front / (f * 0.8)); mesh.rotation.y = w.yaw; } });
      if (boat) { // open deck: everyone aboard can be seen, each with their strobe
        const sit = (id, x, z, yaw, clip, mask = 0) => { const p = on(x, 0.62, z), [a, b, m] = framesOf(clip, this.time * (0.25 + id * 0.02) + id * 0.37); figure('squad', p.x, p.y, p.z, tr.yaw + yaw + Math.sin(this.time * (0.5 + id * 0.06) + id * 2) * 0.25, a, b, m, 0, 1, 0.85, mask); if (id < 8) strobe(id, 0.95 + id * 0.03, p.x, p.y + 3.8, p.z, 1.4, vx, vz); };
        for (const m of S.squad) if (m.aboard && m.alive) sit(m.id, m.id % 2 ? -0.76 : 0.76, SEATS[m.id % 6], m.id % 2 ? -0.75 : 0.75, 'kneel'); if (tr.guns[0]) { const a = tr.guns[0].yaw; sit(8, -Math.sin(a) * 0.75, 2.75 - Math.cos(a) * 0.75, a, 'aim', NO_GUN); }
      }
      if (k === 'boat' && g.pace > 2) for (const o of [-1, 1]) this.puffs.add(tr.x - Math.sin(tr.yaw) * 7 + Math.cos(tr.yaw) * o * 1.4, 0.2, tr.z - Math.cos(tr.yaw) * 7 - Math.sin(tr.yaw) * o * 1.4, { vx: Math.cos(tr.yaw) * o * 1.5, vz: -Math.sin(tr.yaw) * o * 1.5, r: [0.8, 3], life: 1.6, alpha: 0.35, shade: [0.8, 0.62] });
      if (k === 'helicopter' && tr.y < 20 && Math.random() < dt * 34) { const a = Math.random() * 6.3; this.puffs.add(tr.x + Math.cos(a) * 9, y + 0.5, tr.z + Math.sin(a) * 9, { vx: Math.cos(a) * 15, vz: Math.sin(a) * 15, vy: 1, drag: 1.4, r: [1.4, 5], life: 1.5, alpha: 0.3, shade: [0.66, 0.5] }); }
    }
    if (this.rotor) { this.rotor.rotation.y = this.time * 27; this.tail.rotation.x = this.time * 44; }
    // Signal smoke marks the pickup point during the last stand.
    if (this.marker && (S.phase === 'hold' || S.phase === 'board') && this.time > this.marker.next) { const [x, z] = S.level.exfil.to, zz = z + (S.level.exfil.kind === 'boat' ? -17 : 12); this.marker.next = this.time + 0.14; this.puffs.add(x + 5, heightAt(x + 5, zz) + 0.6, zz, { vy: 2.6, vx: 2.2, drag: 0.25, r: [0.8, 5.5], life: 4.2, alpha: 0.4, shade: [0.99, 0.6] }); }
    if (S.marching && S.path) {
      let x = S.center.x, z = S.center.z, want = 10 - (this.time * 3) % 8, walked = 0;
      for (let k = S.leg; k < S.path.length; k++) { const [tx, tz] = S.path[k], d = Math.hypot(tx - x, tz - z); while (want < walked + d) { const t = (want - walked) / d; add('chevron', x + (tx - x) * t, heightAt(x + (tx - x) * t, z + (tz - z) * t) + 0.5, z + (tz - z) * t, Math.atan2(tx - x, tz - z)); want += 8; if ((n.chevron ?? 0) >= 14) break; } walked += d; x = tx; z = tz; if ((n.chevron ?? 0) >= 14) break; }
    }
    // Where the other gunship is aiming, eased between updates.
    if (S.mate) { const a = this.mate ??= { x: S.mate.x, z: S.mate.z }, e = Math.hypot(S.mate.x - a.x, S.mate.z - a.z) > 60 ? 1 : 1 - Math.exp(-dt * 12); a.x += (S.mate.x - a.x) * e; a.z += (S.mate.z - a.z) * e; if (S.inView(a.x, a.z)) for (let k = 0; k < 4; k++) add('mate', a.x, heightAt(a.x, a.z) + 1, a.z, Math.PI / 4 + k * Math.PI / 2, 4.5); } else this.mate = null;
    // Effects
    let i = 0; const T = P.tracer;
    for (const t of this.tracers) { t.age += dt; const a = Math.min(1, t.age / t.life), b = Math.min(1, a + 0.2), L = (k) => ({ x: t.from.x + (t.to.x - t.from.x) * k, y: t.from.y + (t.to.y - t.from.y) * k, z: t.from.z + (t.to.z - t.from.z) * k }); if (i < T.cap && S.inView(t.from.x, t.from.z)) this.segment(T, i++, L(a), L(b), t.gun === 'hmg' || t.gun === 'sniper' ? 0.2 : t.side === 'armour' ? 0.32 : t.side === 'door' ? 0.17 : 0.09, (t.side === 'squad' || t.side === 'door' || t.gun === 'sniper' ? 0xffffff : 0xb8b8b8)); }
    this.tracers = this.tracers.filter((t) => t.age < t.life);
    // An airburst's streaks reach the ground almost at once, stand there for a blink, and then their tails catch up.
    if (this.darts.length) { for (const d of this.darts) { d.age += dt; const A = d.from, B = d.to, L = (k) => ({ x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, z: A.z + (B.z - A.z) * k }), head = Math.min(1, d.age / d.fly), tail = Math.max(0, d.age - 0.06) / d.out; if (tail < 1 && i < T.cap) this.segment(T, i++, L(tail * tail), L(head), d.w * (1 - tail * 0.6), 0xffffff); } this.darts = this.darts.filter((d) => d.age - 0.06 < d.out); }
    this.skips = this.skips.filter((s) => s.age < s.life && S.inView(s.x, s.z));
    for (const s of this.skips) { s.age += dt; if (s.age < 0) continue; s.vy -= 26 * dt; const slow = Math.exp(-0.9 * dt); s.vx *= slow; s.vz *= slow; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.y < heightAt(s.x, s.z)) { if (s.hops) { s.hops--; s.y = heightAt(s.x, s.z) + 0.05; s.vy = Math.abs(s.vy) * 0.45; s.vx *= 0.6; s.vz *= 0.6; } else s.age = s.life; } const t = 0.045, w = (s.w ?? 0.22) * Math.max(0, 1 - s.age / s.life) + 0.06; if (i < T.cap) this.segment(T, i++, { x: s.x - s.vx * t, y: s.y - s.vy * t, z: s.z - s.vz * t }, s, w, 0xffffff); }
    let mi = 0;
    for (const p of S.lobs) if (mi < P.missile.cap && S.time >= p.at) { const o = S.lobAt(p); q.setFromAxisAngle(up, this.time * 9); P.missile.setMatrixAt(mi++, m4.compose(v.set(o.x, o.y, o.z), q, s3.set(0.6, 0.6, 0.2))); if (p.kind === 'launcher' || p.kind === 'smoke') this.puffs.add(o.x, o.y, o.z, { r: [0.18, 0.5], life: 0.5, alpha: 0.35, shade: [0.85, 0.6] }); }
    // Smoke screens: slow, wide, overlapping puffs for as long as the cloud lasts.
    for (const s of S.smokes) if (S.inView(s.x, s.z, 1.05) && S.time < s.until - 3) { s.puffs = (s.puffs ?? 0) + dt * 12; while (s.puffs >= 1) { s.puffs--; const R0 = S.T.squad.smoke.radius * Math.min(1, 0.25 + (S.time - s.at) / 2.5), a = Math.random() * 6.3, d = Math.sqrt(Math.random()) * R0 * 0.75, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; this.puffs.add(x, heightAt(x, z) + 1.2, z, { vx: 0.5, vy: 0.5, r: [2.2, 5.6], life: 4, alpha: 0.5, shade: [0.72 + Math.random() * 0.16, 0.62 + Math.random() * 0.14]}); } }
    for (const s of S.rpgs) if (s.dir && mi < P.missile.cap) { q.setFromUnitVectors(fwd, v.set(s.dir.x, s.dir.y, s.dir.z)); P.missile.setMatrixAt(mi++, m4.compose(v.set(s.pos.x, s.pos.y, s.pos.z), q, s3.setScalar(0.7))); this.puffs.add(s.pos.x, s.pos.y, s.pos.z, { r: [0.5, 1.5], life: 1.3, alpha: 0.45, shade: [0.95, 0.55] }); }
    for (const s of S.shots) {
      // Rounds start beside the camera. Scale them by distance so the zoomed sight does not fill with one.
      const gap = (p) => Math.hypot(s.to.x - p.x, s.to.y - p.y, s.to.z - p.z), far = Math.max(0.06, 1 - 0.92 * gap(s.pos) / (gap(s.from) || 1));
      if (s.weapon !== 'cannon') { q.setFromUnitVectors(fwd, v.set(s.dir?.x ?? 0, s.dir?.y ?? -1, s.dir?.z ?? 0)); if (mi < P.missile.cap) P.missile.setMatrixAt(mi++, m4.compose(v.set(s.pos.x, s.pos.y, s.pos.z), q, s3.setScalar((s.weapon === 'atgm' ? 1.5 : 0.8) * Math.max(0.6, SIZE[S.T.weapons[s.weapon].id] ?? 1) * far))); if (Math.random() < (s.weapon === 'atgm' ? 0.7 : 0.35)) this.puffs.add(s.pos.x, s.pos.y, s.pos.z, { r: [0.5 * far, (s.weapon === 'atgm' ? 2.2 : 1.2) * far], life: 0.9, alpha: 0.4, shade: [0.9, 0.55] }); if (S.T.weapons[s.weapon].steer) this.puffs.add(s.to.x, s.to.y + 0.8, s.to.z, { r: [0.9, 0.7], life: 0.06, shade: [1, 1] }); continue; }
      const wide = SIZE[S.T.weapons.cannon.id] ?? 1, len = (6 + wide) * far, d = s.dir ?? { x: 0, y: -1, z: 0 };
      if (i < T.cap) this.segment(T, i++, { x: s.pos.x - d.x * len, y: s.pos.y - d.y * len, z: s.pos.z - d.z * len }, s.pos, 0.36 * wide ** 0.7 * far, 0xffffff);
    }
    this.puffs.update(dt);
    // The four strongest lights right now: blasts first, then burning wrecks.
    this.lamps = this.lamps.filter((l) => this.time - l.at < l.life); const lit = this.lamps.map((l) => ({ ...l, now: l.power * (1 - (this.time - l.at) / l.life) ** 1.6 })); for (const b of this.fires) if (!b.dim) lit.push({ x: b.x, y: b.y + 4, z: b.z, reach: 24, now: 0.75 + 0.2 * Math.sin(this.time * 17 + b.x) + 0.15 * Math.sin(this.time * 29 + b.z) });
    lit.sort((a, b) => b.now - a.now); this.clip.uLit.value = lit.length; for (let l = 0; l < LAMPS; l++) { const o = lit[l], u = this.clip.uLamp.value[l]; if (o) { u.set((o.x - S.center.x) / this.k, LIFT + o.y / this.k, (o.z - S.center.z) / this.k, o.now); this.clip.uReach.value[l] = o.reach / this.k; } else u.w = 0; }
    if (this.edgeAt?.x !== S.center.x || this.edgeAt?.z !== S.center.z) { this.edgeAt = { x: S.center.x, z: S.center.z };
    const E = this.edge.geometry.attributes.position, U = this.edge.geometry.attributes.uv, A = E.array, N = this.edgeN; let w = 0, t = 0;
    for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) for (let k = 0; k <= N; k++) {
      const x = (ax + (bx - ax) * k / N) * S.half.x, z = (az + (bz - az) * k / N) * S.half.z, y = Math.max(-0.6, heightAt(x + S.center.x, z + S.center.z));
      A[w++] = x; A[w++] = y; A[w++] = z; A[w++] = x; A[w++] = -LIFT * this.k * 0.6; A[w++] = z;
      if (U) { const u = (x + S.center.x + z + S.center.z) / 90; U.array[t++] = u; U.array[t++] = y / 74; U.array[t++] = u; U.array[t++] = 0; }
    }
    E.needsUpdate = true; if (U) U.needsUpdate = true; }
    n.tracer = i; n.missile = mi; P.ragdoll.geometry.index = P.hostile.geometry.index;
    for (const k in P) { const im = P[k], c = n[k] ?? 0; im.count = c; im.visible = c > 0; if (!c) continue; send(im.instanceMatrix, c); if (im.instanceColor) send(im.instanceColor, c); if (im.anim) { send(im.anim, c); send(im.part, c); } }
  }
  // Converts a real-world ray into battlefield space.
  // N, E, S and W lying just outside the edges, all in one mesh. They read the right way up from the side the area was marked from.
  compass(x, z) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const c = cv.getContext('2d'); c.font = '700 58px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; ['N', 'E', 'S', 'W'].forEach((t, i) => c.fillText(t, 32 + i * 64, 35));
    const s = Math.min(0.12, Math.max(0.05, Math.min(x, z) * 0.09)), h = s / 2, gap = h + 0.03, pos = [], uv = [], idx = []; [[0, -z / 2 - gap], [x / 2 + gap, 0], [0, z / 2 + gap], [-x / 2 - gap, 0]].forEach(([a, b], i) => { pos.push(a - h, LIFT, b - h, a + h, LIFT, b - h, a + h, LIFT, b + h, a - h, LIFT, b + h); uv.push(i / 4, 1, (i + 1) / 4, 1, (i + 1) / 4, 0, i / 4, 0); const k = i * 4; idx.push(k, k + 2, k + 1, k, k + 3, k + 2); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  }
  // The mark on the ground under the crosshair. origin, dir: where the sight looks from and to, or nothing to hide it.
  aim(ray, weapon, dt, alarm) {
    const S = this.sim, p = ray && S.raycast(ray.origin, ray.dir, false); if (!p || !S.inView(p.x, p.z)) return this.mark.hide();
    this.mark.show(p, S.footprint(weapon), S.T.weapons[weapon].id, { thin: 1.9 / (this.pxPerMetre || 4), yaw: Math.atan2(ray.dir.x, ray.dir.z), dt, alarm, dim: loading(S.weapons[weapon], S.T.weapons[weapon]).wait });
  }
  // What the squad wants out of the way, for the marker on the screen: where it is in the player's own room, and how large. The wall, or else the sniper who pins them down.
  get goal() { const e = this.sim.works[0] ?? this.sim.boss ?? this.sim.pinner; if (!e) return null; const W = this.sim.T.works[e.type] ?? (e.boss ? { up: 2, radius: 6 } : { up: 1, radius: 2.4 }), c = this.sim.center, g = this.goalAt ??= { point: new THREE.Vector3(), r: 0 }; g.point.set((e.x - c.x) / this.k, (heightAt(e.x, e.z) + W.up) / this.k + LIFT, (e.z - c.z) / this.k).applyMatrix4(this.root.matrixWorld); g.r = W.radius / this.k; return g; }
  toSim(origin, dir) {
    this.root.updateWorldMatrix(true, false); const inv = this.clip.uArea.value.copy(this.root.matrixWorld).invert();
    const o = origin.clone().applyMatrix4(inv), d = dir.clone().transformDirection(inv), c = this.sim.center;
    return { origin: { x: o.x * this.k + c.x, y: (o.y - LIFT) * this.k, z: o.z * this.k + c.z }, dir: { x: d.x, y: d.y, z: d.z } };
  }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); }
}
