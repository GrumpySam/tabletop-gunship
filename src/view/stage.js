// Draws the simulation inside the play area. The stage sits on the real surface and never moves;
// the world slides beneath it, and shaders discard anything outside the play area.
import * as THREE from '../../vendor/three.module.js';
import { MODELS, COLOR, build, heat } from './models.js';
import { coastAt, COMPOUND, heightAt, BLOCK, STREET, MAP } from '../sim/level.js';
import { makeRng } from '../sim/rng.js';

const LIFT = 0.012; // terrain sits this far above the real surface, in real metres
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(0, 0, 1), col = new THREE.Color();
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

export class Stage {
  constructor(sim, { sizeX, sizeZ, metresPerMetre, options }) {
    this.sim = sim; this.opt = options; this.k = metresPerMetre; this.size = { x: sizeX, z: sizeZ }; this.time = 0; this.thermal = options.look !== 'day'; this.tone = this.thermal ? heat : (v) => v;
    this.root = new THREE.Group();
    this.scaled = new THREE.Group(); this.scaled.scale.setScalar(1 / this.k); this.scaled.position.y = LIFT; this.root.add(this.scaled);
    this.world = new THREE.Group(); this.scaled.add(this.world);
    this.clip = { uArea: { value: new THREE.Matrix4() }, uHalf: { value: new THREE.Vector2(sizeX / 2, sizeZ / 2) }, uFade: { value: options.edge === 'fade' ? 0.09 * Math.min(sizeX, sizeZ) : 0 }, uGrain: { value: this.thermal ? 0.09 : 0 }, uTime: { value: 0 } };
    this.mat = this.clipped(new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.unit = this.thermal ? this.clipped(new THREE.MeshBasicMaterial({ vertexColors: true })) : this.mat;
    this.dead = this.clipped(this.thermal ? new THREE.MeshBasicMaterial({ color: 0x4e4e4e }) : new THREE.MeshLambertMaterial({ color: 0x3a3532 }));
    this.fxMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.geo = Object.fromEntries(Object.entries(MODELS).map(([k, p]) => [k, build(p, this.tone)]));
    this.pool = {}; this.corpses = []; this.tracers = []; this.blasts = [];
    this.terrain(); this.units(); this.effects(); this.frame();
  }
  // facade: draw floors and windows on upright faces, sized in battlefield metres.
  clipped(mat, facade = false) {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.clip);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uArea; varying vec3 vArea; varying vec3 vCity; varying vec3 vFace;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 areaP = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            areaP = instanceMatrix * areaP;
          #endif
          vCity = areaP.xyz; vFace = normal; vArea = (uArea * modelMatrix * areaP).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uHalf; uniform float uFade; uniform float uGrain; uniform float uTime; varying vec3 vArea; varying vec3 vCity; varying vec3 vFace;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb += (fract(sin(dot(floor(gl_FragCoord.xy * 0.5) + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * uGrain;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          vec2 inset = uHalf - abs(vArea.xz); float edgeD = min(inset.x, inset.y);
          if (edgeD < 0.0) discard;
          if (uFade > 0.0) { float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (edgeD / uFade < n) discard; }`);
    };
    if (facade) {
      const inner = mat.onBeforeCompile;
      mat.onBeforeCompile = (sh) => { inner(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (abs(vFace.y) < 0.5) { vec2 wall = vec2(abs(vFace.x) > 0.5 ? vCity.z : vCity.x, vCity.y); vec2 cell = floor(wall / vec2(2.8, 3.2)), q = fract(wall / vec2(2.8, 3.2));
          float pane = step(0.22, q.x) * step(q.x, 0.78) * step(0.3, q.y) * step(q.y, 0.78); float lit = step(0.88, fract(sin(dot(cell, vec2(41.3, 289.1))) * 9173.7));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(0.45, 1.9, lit), pane); }`); };
    }
    mat.customProgramCacheKey = () => facade ? 'area-clip-facade' : 'area-clip';
    return mat;
  }
  inst(name, geo, mat, count, parent = this.world) {
    const im = new THREE.InstancedMesh(geo, mat, count); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) im.setMatrixAt(i, HIDE);
    parent.add(im); return (this.pool[name] = im);
  }
  put(im, i, x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx) { im.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, yaw), s3.set(sx, sy, sz))); }

  // One map for the whole city: blocks, streets, lane lines and the beach.
  groundTexture() {
    const S = 2048 / (MAP.h * MAP.cell), W = Math.round(MAP.w * MAP.cell * S), H = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), rng = makeRng(3), X = (x) => (x - MAP.x0) * S, Z = (z) => (z - MAP.z0) * S, plain = this.opt.ground === 'plain';
    g.fillStyle = '#a3a49b'; g.fillRect(0, 0, W, H);
    if (!plain) for (let i = 0; i < 2600; i++) { const l = 138 + rng.next() * 44 | 0; g.fillStyle = `rgba(${l},${l + 1},${l - 6},.5)`; g.fillRect(rng.next() * W, rng.next() * H, 2 + rng.next() * 20, 2 + rng.next() * 16); }
    const lanes = (paint) => { for (let k = -10; k <= 6; k++) { paint(true, k * BLOCK); paint(false, k * BLOCK); } };
    const bar = (alongZ, c, half, colour) => { g.fillStyle = colour; if (alongZ) g.fillRect(X(c - half), 0, half * 2 * S, H); else g.fillRect(0, Z(c - half), W, half * 2 * S); };
    lanes((v, c) => bar(v, c, STREET / 2, '#c4c4bb')); lanes((v, c) => bar(v, c, STREET / 2 - 1.3, '#5b5f61'));
    if (!plain) lanes((v, c) => { g.fillStyle = '#d6d5cb'; for (let p = -420; p < 270; p += 6) { const near = Math.abs(p + 1.5 - Math.round((p + 1.5) / BLOCK) * BLOCK) < STREET / 2; if (near) continue; if (v) g.fillRect(X(c - 0.2), Z(p), 0.4 * S, 3 * S); else g.fillRect(X(p), Z(c - 0.2), 3 * S, 0.4 * S); } });
    g.fillStyle = '#b5b4ab'; g.fillRect(X(-COMPOUND), Z(-COMPOUND), COMPOUND * 2 * S, COMPOUND * 2 * S);
    g.fillStyle = '#cdc6ad'; g.beginPath(); g.moveTo(0, H); for (let x = MAP.x0; x <= MAP.x0 + MAP.w * MAP.cell; x += 4) g.lineTo(X(x), Z(coastAt(x) - 13)); g.lineTo(W, H); g.fill();
    this.cool(g, Math.max(W, H), 0.45);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  cool(g, n, a) { if (!this.thermal) return; g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(12,12,12,${a})`; g.fillRect(0, 0, n, n); }
  terrain() {
    const L = this.sim.level, seaL = -0.6, nx = MAP.w, nz = MAP.h, pos = new Float32Array((nx + 1) * (nz + 1) * 3), uv = new Float32Array((nx + 1) * (nz + 1) * 2), idx = [];
    for (let j = 0, p = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, p++) { const x = MAP.x0 + i * MAP.cell, z = MAP.z0 + j * MAP.cell; pos.set([x, heightAt(x, z), z], p * 3); uv.set([i / nx, 1 - j / nz], p * 2); if (i < nx && j < nz) idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); gg.setIndex(idx); gg.computeVertexNormals();
    const ground = new THREE.Mesh(gg, this.clipped(new THREE.MeshLambertMaterial({ map: this.groundTexture() }))); ground.frustumCulled = false;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(640, 340), this.clipped(new THREE.MeshLambertMaterial({ map: this.waveTexture() }))); sea.rotation.x = -Math.PI / 2; sea.position.set(0, seaL, 145 + 170);
    this.world.add(ground, sea);
    // Plaza walls, stepped to follow the slope.
    const wall = []; for (const s of [-1, 1]) for (const t of [-1, 1]) for (let k = 7; k < COMPOUND; k += 2) { wall.push([2.05, 2.6, 0.7, t * k, heightAt(t * k, s * COMPOUND) + 0.4, s * COMPOUND, 0xb0afa8], [0.7, 2.6, 2.05, s * COMPOUND, heightAt(s * COMPOUND, t * k) + 0.4, t * k, 0xb0afa8]); }
    this.world.add(new THREE.Mesh(build(wall, this.tone), this.mat));
    // Double sided, so buildings cut by the play area's edge show their insides instead of vanishing.
    const box = new THREE.BoxGeometry(1, 1, 1), base = new THREE.Color(this.tone(0xb9b8b1)), towers = this.inst('prop-building', box, this.clipped(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), true), L.buildings.length), roofs = this.inst('prop-roof', this.geo.roofUnit, this.mat, L.buildings.length * 2), rr = makeRng(12);
    L.buildings.forEach((b, i) => {
      this.put(towers, i, b.x, (b.y0 + b.y1) / 2, b.z, 0, b.hw * 2, b.y1 - b.y0, b.hd * 2); towers.setColorAt(i, col.copy(base).multiplyScalar(b.shade));
      for (let k = 0; k < 2; k++) this.put(roofs, i * 2 + k, b.x + rr.range(-0.6, 0.6) * b.hw, b.y1, b.z + rr.range(-0.6, 0.6) * b.hd, 0, rr.range(1.5, 3), rr.range(0.8, 1.8), rr.range(1.5, 3));
    });
    towers.instanceMatrix.needsUpdate = roofs.instanceMatrix.needsUpdate = true;
    const by = {}; for (const p of L.props) (by[p.kind] ??= []).push(p);
    for (const [kind, list] of Object.entries(by)) {
      const im = this.inst('prop-' + kind, this.geo[kind], this.mat, list.length);
      list.forEach((p, i) => kind === 'objective' ? this.put(im, i, p.x, heightAt(p.x, p.z), p.z, 0, 1.4) : this.put(im, i, p.x, heightAt(p.x, p.z) - 0.1, p.z, p.yaw, p.r * (kind === 'car' ? 1.3 : 1), p.h * (kind === 'car' ? 1.3 : 1), p.r * (kind === 'car' ? 1.3 : 1))); im.instanceMatrix.needsUpdate = true;
    }
    const lz = new THREE.Mesh(new THREE.RingGeometry(9, 10.6, 32), this.clipped(new THREE.MeshBasicMaterial({ color: this.tone(COLOR.goal) }))); lz.rotation.x = -Math.PI / 2; { const x = L.exfil.to[0], z = L.exfil.to[1] - (L.exfil.kind === 'boat' ? 17 : 0); lz.position.set(x, heightAt(x, z) + 0.9, z); } this.world.add(lz);
    this.chevrons = this.inst('chevron', new THREE.ConeGeometry(1.1, 2.8, 3).rotateX(Math.PI / 2).scale(1, 0.1, 1), this.clipped(new THREE.MeshBasicMaterial({ color: this.thermal ? 0x9a9a9a : COLOR.goal })), 24);
  }
  waveTexture() {
    const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), rng = makeRng(9);
    g.fillStyle = '#5d7280'; g.fillRect(0, 0, n, n); g.fillStyle = 'rgba(180,200,208,.4)';
    if (this.opt.ground !== 'plain') for (let i = 0; i < 70; i++) g.fillRect(rng.next() * n, rng.next() * n, 10 + rng.next() * 26, 2.5);
    this.cool(g, n, 0.76);
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 8.5); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  units() {
    this.inst('squad', this.geo.squad, this.unit, 8);
    for (const k of ['soldier', 'soft', 'armour']) this.inst(k, this.geo[k], this.unit, k === 'soldier' ? 48 : 20);
    for (const k of ['soldier', 'soft', 'armour']) this.inst('dead-' + k, this.geo[k], this.dead, 24);
    const disc = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
    this.inst('shadow', disc, this.clipped(new THREE.MeshBasicMaterial({ color: this.thermal ? 0x1b1b1b : 0x4b4e49 })), 90);
    this.inst('ring', new THREE.RingGeometry(0.95, 1.12, 20).rotateX(-Math.PI / 2), this.clipped(new THREE.MeshBasicMaterial({ color: this.tone(COLOR.friend) })), 8);
    this.craft = {};
    for (const k of ['boat', 'helicopter']) { const g = new THREE.Group(); g.add(new THREE.Mesh(this.geo[k], this.unit)); g.children[0].frustumCulled = false; if (k === 'helicopter') { this.rotor = new THREE.Mesh(this.geo.rotor, this.unit); this.rotor.position.set(0, 3.6, 0.6); g.add(this.rotor); } g.visible = false; this.world.add(g); this.craft[k] = g; }
  }
  effects() {
    const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.IcosahedronGeometry(1, 1);
    const colour = (im) => { for (let i = 0; i < im.count; i++) im.setColorAt(i, col.set(0xffffff)); return im; };
    colour(this.inst('tracer', box, this.fxMat, 160)); colour(this.inst('blast', ball, this.fxMat, 160));
    this.inst('missile', build([[0.5, 0.5, 2.6, 0, 0, 0, 0xf4f1e8], [1.4, 0.1, 0.5, 0, 0, -1.1, COLOR.dark], [0.1, 1.4, 0.5, 0, 0, -1.1, COLOR.dark]]), new THREE.MeshBasicMaterial({ vertexColors: true }), 20);
  }
  frame() {
    if (this.opt.look === 'full') this.root.add(new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0c0d0d, side: THREE.BackSide })));
    const { x, z } = this.size, t = 0.006;
    const base = new THREE.Mesh(new THREE.BoxGeometry(x, LIFT * 0.4, z), new THREE.MeshLambertMaterial({ color: 0x24282b })); base.position.y = LIFT * 0.2;
    const rim = build([[x + 2 * t, LIFT, t, 0, LIFT / 2, z / 2 + t / 2, 0x3b4146], [x + 2 * t, LIFT, t, 0, LIFT / 2, -z / 2 - t / 2, 0x3b4146], [t, LIFT, z, x / 2 + t / 2, LIFT / 2, 0, 0x3b4146], [t, LIFT, z, -x / 2 - t / 2, LIFT / 2, 0, 0x3b4146]]);
    // Cut earth: four walls from the base up to wherever the ground meets the edge.
    this.edgeN = 48; const quads = []; for (let s = 0; s < 4; s++) for (let i = 0; i < this.edgeN; i++) { const a = (s * (this.edgeN + 1) + i) * 2; quads.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * (this.edgeN + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage)); eg.setIndex(quads);
    this.edge = new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ color: this.thermal ? 0x232423 : 0x6d675c, side: THREE.DoubleSide })); this.edge.frustumCulled = false; this.scaled.add(this.edge);
    this.root.add(base, new THREE.Mesh(rim, new THREE.MeshLambertMaterial({ vertexColors: true })));
  }
  handle(ev) {
    if (ev.type === 'tracer') this.tracers.push({ ...ev, age: 0, life: 0.14 });
    if (ev.type === 'impact') { const r = { cannon: 1.9, rockets: 4.6, atgm: 8, shell: 3.6 }[ev.weapon]; this.blasts.push({ x: ev.x, y: ev.y + r * 0.2, z: ev.z, r, age: 0, life: ev.weapon === 'cannon' ? 0.22 : 0.6, small: ev.weapon === 'cannon' });
      if (ev.weapon !== 'cannon') for (let i = 0; i < (ev.weapon === 'atgm' ? 9 : 3); i++) { const a = Math.random() * 6.28, d = Math.random() * r * 0.8; this.blasts.push({ x: ev.x + Math.cos(a) * d, y: ev.y + 0.6 + Math.random() * r * 0.8, z: ev.z + Math.sin(a) * d, r: r * (0.25 + Math.random() * 0.3), age: -Math.random() * 0.12, life: 0.7 + Math.random() * 0.8, smoke: true }); } }
    if (ev.type === 'kill') { this.corpses.push({ kind: ev.kind, x: ev.x, z: ev.z, yaw: ev.yaw }); if (this.corpses.length > 60) this.corpses.shift(); if (ev.kind !== 'soldier') this.blasts.push({ x: ev.x, y: heightAt(ev.x, ev.z) + 1, z: ev.z, r: 6, age: 0, life: 0.6 }); }
    if (ev.type === 'planted') this.blasts.push({ x: 9, y: heightAt(9, 7) + 3, z: 7, r: 15, age: 0, life: 1 });
  }
  segment(im, i, a, b, w, colour) {
    v.set(b.x - a.x, b.y - a.y, b.z - a.z); const l = v.length() || 1e-3; q.setFromUnitVectors(fwd, v.divideScalar(l));
    im.setMatrixAt(i, m4.compose(v.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), q, s3.set(w, w, l))); im.setColorAt(i, col.set(colour));
  }
  update(dt) {
    const S = this.sim, P = this.pool, f = S.T.scale.figure; this.time += dt;
    this.root.updateMatrixWorld(); this.clip.uArea.value.copy(this.root.matrixWorld).invert();
    this.clip.uTime.value = this.time; this.world.position.set(-S.center.x, 0, -S.center.z);
    const n = {}, add = (name, ...a) => { const i = n[name] ?? 0; if (i >= P[name].count) return; n[name] = i + 1; this.put(P[name], i, ...a); };
    const bob = (e, sp) => e.moving ? Math.abs(Math.sin(this.time * sp + e.id * 1.7)) * 0.16 : 0;
    for (const m of S.squad) {
      if (m.aboard) continue;
      if (m.alive) { add('squad', m.x, heightAt(m.x, m.z) + bob(m, 9.4), m.z, m.yaw, f); add('ring', m.x, heightAt(m.x, m.z) + 0.4, m.z, 0, f * (0.6 + 0.4 * m.hp / S.T.squad.hp)); } else { add('dead-soldier', m.x, heightAt(m.x, m.z), m.z, m.yaw, f, f * 0.25, f); }
      // Infrared strobe: how the squad is told apart from hostiles in the thermal view.
      if (this.thermal && m.alive && (this.time + m.id * 0.05) % 1.1 < 0.1) this.blasts.push({ x: m.x, y: heightAt(m.x, m.z) + 5, z: m.z, r: 1.1, age: 0, life: 0.12, strobe: true });
      add('shadow', m.x, heightAt(m.x, m.z) + 0.25, m.z, 0, 0.6 * f);
    }
    for (const e of S.enemies) { const y = heightAt(e.x, e.z); add(e.type, e.x, y + (e.type === 'soldier' ? bob(e, 11) : 0), e.z, e.yaw, f); add('shadow', e.x, y + 0.25, e.z, e.yaw, S.T.enemies[e.type].radius * f * 0.8); }
    for (const d of this.corpses) { if (S.inView(d.x, d.z, 1.3)) add('dead-' + d.kind, d.x, heightAt(d.x, d.z), d.z, d.yaw, f, f * (d.kind === 'soldier' ? 0.2 : 0.65), f); }
    const tr = S.transport;
    for (const k in this.craft) { const g = this.craft[k]; g.visible = tr.visible && tr.kind === k; const ty = Math.max(0, heightAt(tr.x, tr.z)); g.position.set(tr.x, ty + tr.y + (k === 'boat' ? Math.sin(this.time * 3) * 0.12 - 0.3 : 0.1), tr.z); g.rotation.y = tr.yaw; g.scale.setScalar(f * 0.8); if (g.visible) add('shadow', tr.x, ty + 0.3, tr.z, 0, 5); }
    if (this.rotor) this.rotor.rotation.y = this.time * 24;
    if ((S.phase === 'move1' || S.phase === 'move2') && S.path) {
      let x = S.center.x, z = S.center.z, want = 10 - (this.time * 3) % 8, walked = 0;
      for (let k = S.leg; k < S.path.length; k++) { const [tx, tz] = S.path[k], d = Math.hypot(tx - x, tz - z); while (want < walked + d) { const t = (want - walked) / d; add('chevron', x + (tx - x) * t, heightAt(x + (tx - x) * t, z + (tz - z) * t) + 0.5, z + (tz - z) * t, Math.atan2(tx - x, tz - z)); want += 8; if ((n.chevron ?? 0) >= 14) break; } walked += d; x = tx; z = tz; if ((n.chevron ?? 0) >= 14) break; }
    }
    // Effects
    let i = 0; const T = P.tracer;
    for (const t of this.tracers) { t.age += dt; const a = Math.min(1, t.age / t.life), b = Math.min(1, a + 0.35), L = (k) => ({ x: t.from.x + (t.to.x - t.from.x) * k, y: t.from.y + (t.to.y - t.from.y) * k, z: t.from.z + (t.to.z - t.from.z) * k }); if (i < T.count && S.inView(t.from.x, t.from.z)) this.segment(T, i++, L(a), L(b), t.side === 'armour' ? 0.6 : 0.22, this.thermal ? (t.side === 'squad' ? 0xffffff : 0xb8b8b8) : t.side === 'squad' ? 0x9cc8ff : 0xff7a5c); }
    this.tracers = this.tracers.filter((t) => t.age < t.life);
    let mi = 0;
    for (const s of S.shots) {
      if (s.weapon !== 'cannon') { q.setFromUnitVectors(fwd, v.set(s.dir?.x ?? 0, s.dir?.y ?? -1, s.dir?.z ?? 0)); if (mi < P.missile.count) P.missile.setMatrixAt(mi++, m4.compose(v.set(s.pos.x, s.pos.y, s.pos.z), q, s3.setScalar(s.weapon === 'atgm' ? 1.5 : 0.8))); if (Math.random() < (s.weapon === 'atgm' ? 0.7 : 0.35)) this.blasts.push({ x: s.pos.x, y: s.pos.y, z: s.pos.z, r: s.weapon === 'atgm' ? 0.9 : 0.6, age: 0.1, life: 0.6, smoke: true }); continue; }
      const len = 5, d = s.dir ?? { x: 0, y: -1, z: 0 };
      if (i < T.count) this.segment(T, i++, { x: s.pos.x - d.x * len, y: s.pos.y - d.y * len, z: s.pos.z - d.z * len }, s.pos, 0.42, this.thermal ? 0xffffff : 0xffd98a);
    }
    let bi = 0;
    for (const b of this.blasts) { b.age += dt; const t = Math.max(0, Math.min(1, b.age / b.life)); if (bi < P.blast.count) { this.put(P.blast, bi, b.x, b.y, b.z, b.x, b.r * (b.smoke ? 1 - t * 0.6 : Math.sqrt(t) * (t > 0.6 ? (1 - t) * 2.5 : 1))); P.blast.setColorAt(bi++, b.strobe ? col.set(0xffffff) : b.smoke ? col.set(this.thermal ? 0x8f8f8f : 0xcfcfcb) : this.thermal ? col.set(0xffffff).lerp(new THREE.Color(0x5a5a5a), t * t) : col.set(0xfff3c4).lerp(new THREE.Color(b.small ? 0xb0a890 : 0xe2622a), t)); } }
    this.blasts = this.blasts.filter((b) => b.age < b.life);
    const E = this.edge.geometry.attributes.position, A = E.array, N = this.edgeN; let w = 0;
    for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) for (let k = 0; k <= N; k++) {
      const x = (ax + (bx - ax) * k / N) * S.half.x, z = (az + (bz - az) * k / N) * S.half.z, y = Math.max(-0.6, heightAt(x + S.center.x, z + S.center.z));
      A[w++] = x; A[w++] = y; A[w++] = z; A[w++] = x; A[w++] = -LIFT * this.k * 0.6; A[w++] = z;
    }
    E.needsUpdate = true;
    n.tracer = i; n.blast = bi; n.missile = mi;
    for (const k in P) { if (k.startsWith('prop-')) continue; const im = P[k]; for (let j = n[k] ?? 0; j < im.count; j++) im.setMatrixAt(j, HIDE); im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  }
  // Converts a real-world ray into battlefield space.
  toSim(origin, dir) {
    this.root.updateMatrixWorld(); const inv = this.clip.uArea.value.copy(this.root.matrixWorld).invert();
    const o = origin.clone().applyMatrix4(inv), d = dir.clone().transformDirection(inv), c = this.sim.center;
    return { origin: { x: o.x * this.k + c.x, y: (o.y - LIFT) * this.k, z: o.z * this.k + c.z }, dir: { x: d.x, y: d.y, z: d.z } };
  }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); }
}
