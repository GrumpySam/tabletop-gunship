// Draws the simulation inside the play area. The stage sits on the real surface and never moves;
// the world slides beneath it, and shaders discard anything outside the play area.
import * as THREE from '../../vendor/three.module.js';
import { MODELS, COLOR, build, heat } from './models.js';
import { coastAt, COMPOUND } from '../sim/level.js';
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
    this.dead = this.clipped(this.thermal ? new THREE.MeshBasicMaterial({ color: 0x8c8c8c }) : new THREE.MeshLambertMaterial({ color: 0x3a3532 }));
    this.fxMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.geo = Object.fromEntries(Object.entries(MODELS).map(([k, p]) => [k, build(p, this.tone)]));
    this.pool = {}; this.corpses = []; this.tracers = []; this.blasts = [];
    this.terrain(); this.units(); this.effects(); this.frame();
  }
  clipped(mat) {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.clip);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uArea; varying vec3 vArea;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 areaP = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            areaP = instanceMatrix * areaP;
          #endif
          vArea = (uArea * modelMatrix * areaP).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uHalf; uniform float uFade; uniform float uGrain; uniform float uTime; varying vec3 vArea;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb += (fract(sin(dot(floor(gl_FragCoord.xy * 0.5) + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * uGrain;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          vec2 inset = uHalf - abs(vArea.xz); float edgeD = min(inset.x, inset.y);
          if (edgeD < 0.0) discard;
          if (uFade > 0.0) { float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (edgeD / uFade < n) discard; }`);
    };
    mat.customProgramCacheKey = () => 'area-clip';
    return mat;
  }
  inst(name, geo, mat, count, parent = this.world) {
    const im = new THREE.InstancedMesh(geo, mat, count); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) im.setMatrixAt(i, HIDE);
    parent.add(im); return (this.pool[name] = im);
  }
  put(im, i, x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx) { im.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, yaw), s3.set(sx, sy, sz))); }

  groundTexture() {
    const n = 512, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), rng = makeRng(3);
    g.fillStyle = '#9a9c93'; g.fillRect(0, 0, n, n);
    if (this.opt.ground !== 'plain') {
      for (let i = 0; i < 900; i++) { const l = 128 + rng.next() * 46 | 0; g.fillStyle = `rgba(${l},${l + 2},${l - 8},.5)`; const r = 2 + rng.next() * 13; g.fillRect(rng.next() * n, rng.next() * n, r, r * (0.4 + rng.next())); }
      g.strokeStyle = 'rgba(62,66,62,.42)'; g.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) { const p = i * n / 4 + 1; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, n); g.moveTo(0, p); g.lineTo(n, p); g.stroke(); }
    }
    this.cool(g, n, 0.52);
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 40, 1 / 40); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  cool(g, n, a) { if (!this.thermal) return; g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(12,12,12,${a})`; g.fillRect(0, 0, n, n); }
  terrain() {
    const L = this.sim.level, land = new THREE.Shape();
    land.moveTo(-320, 380); land.lineTo(320, 380);
    for (let x = 320; x >= -320; x -= 5) land.lineTo(x, -coastAt(x));
    const ground = new THREE.Mesh(new THREE.ShapeGeometry(land), this.clipped(new THREE.MeshLambertMaterial({ map: this.groundTexture() })));
    const sand = [], seaL = -0.35; // a beach strip that slopes into the water
    const strip = (off1, y1, off2, y2) => { for (let x = -320; x < 320; x += 5) { const a = [x, y1, coastAt(x) + off1], b = [x + 5, y1, coastAt(x + 5) + off1], c1 = [x, y2, coastAt(x) + off2], d = [x + 5, y2, coastAt(x + 5) + off2]; sand.push(...a, ...c1, ...b, ...b, ...c1, ...d); } };
    strip(-8, 0.06, 0.2, 0.06); strip(0.2, 0.06, 4, seaL - 0.1);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sand, 3)); sg.computeVertexNormals();
    const beach = new THREE.Mesh(sg, this.clipped(new THREE.MeshLambertMaterial({ color: this.tone(0xc9c2a8) })));
    const waves = this.waveTexture();
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(640, 300), this.clipped(new THREE.MeshLambertMaterial({ map: waves }))); sea.position.set(0, seaL, 145 + 150 - 5);
    ground.rotation.x = sea.rotation.x = -Math.PI / 2;
    // Paint the route on the ground so the squad's destination is always readable.
    this.world.add(ground, beach, sea);
    const wall = build([-1, 1].flatMap((sx) => [-1, 1].flatMap((sz) => { const len = COMPOUND - 6, mid = (6 + COMPOUND) / 2;
      return [[len, 1.2, 0.7, sx * mid, 0.6, sz * COMPOUND, 0xb0afa8], [0.7, 1.2, len, sx * COMPOUND, 0.6, sz * mid, 0xb0afa8]]; })), this.tone);
    this.world.add(new THREE.Mesh(wall, this.mat));
    const by = {}; for (const p of L.props) (by[p.kind] ??= []).push(p);
    for (const [kind, list] of Object.entries(by)) {
      const im = this.inst('prop-' + kind, this.geo[kind], this.mat, list.length);
      list.forEach((p, i) => kind === 'objective' ? this.put(im, i, p.x, 0, p.z) : this.put(im, i, p.x, 0, p.z, p.yaw, p.r, p.h, p.r)); im.instanceMatrix.needsUpdate = true;
    }
    const lz = new THREE.Mesh(new THREE.RingGeometry(6, 7.2, 32), this.clipped(new THREE.MeshBasicMaterial({ color: this.tone(COLOR.goal) }))); lz.rotation.x = -Math.PI / 2; lz.position.set(L.exfil.to[0], 0.12, L.exfil.to[1] - (L.exfil.kind === 'boat' ? 14 : 0)); this.world.add(lz);
    this.chevrons = this.inst('chevron', new THREE.ConeGeometry(0.8, 2, 3).rotateX(Math.PI / 2).scale(1, 0.1, 1), this.clipped(new THREE.MeshBasicMaterial({ color: this.thermal ? 0x9a9a9a : COLOR.goal })), 24);
  }
  waveTexture() {
    const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), rng = makeRng(9);
    g.fillStyle = '#5d7280'; g.fillRect(0, 0, n, n); g.fillStyle = 'rgba(180,200,208,.4)';
    if (this.opt.ground !== 'plain') for (let i = 0; i < 70; i++) g.fillRect(rng.next() * n, rng.next() * n, 10 + rng.next() * 26, 2.5);
    this.cool(g, n, 0.76);
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 7.5); t.colorSpace = THREE.SRGBColorSpace; return t;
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
    colour(this.inst('tracer', box, this.fxMat, 160)); colour(this.inst('blast', ball, this.fxMat, 90));
    this.inst('missile', build([[0.5, 0.5, 2.6, 0, 0, 0, 0xf4f1e8], [1.4, 0.1, 0.5, 0, 0, -1.1, COLOR.dark], [0.1, 1.4, 0.5, 0, 0, -1.1, COLOR.dark]]), new THREE.MeshBasicMaterial({ vertexColors: true }), 4);
    colour(this.inst('marker', new THREE.ConeGeometry(0.5, 1.2, 4).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }), 28, this.scaled));
  }
  frame() {
    if (this.opt.look === 'full') this.root.add(new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0c0d0d, side: THREE.BackSide })));
    const { x, z } = this.size, t = 0.006;
    const base = new THREE.Mesh(new THREE.BoxGeometry(x, LIFT * 0.4, z), new THREE.MeshLambertMaterial({ color: 0x24282b })); base.position.y = LIFT * 0.2;
    const rim = build([[x + 2 * t, LIFT, t, 0, LIFT / 2, z / 2 + t / 2, 0x3b4146], [x + 2 * t, LIFT, t, 0, LIFT / 2, -z / 2 - t / 2, 0x3b4146], [t, LIFT, z, x / 2 + t / 2, LIFT / 2, 0, 0x3b4146], [t, LIFT, z, -x / 2 - t / 2, LIFT / 2, 0, 0x3b4146]]);
    this.root.add(base, new THREE.Mesh(rim, new THREE.MeshLambertMaterial({ vertexColors: true })));
  }
  handle(ev) {
    if (ev.type === 'tracer') this.tracers.push({ ...ev, age: 0, life: 0.14 });
    if (ev.type === 'impact') { const r = { mg: 1.1, cannon: 3.8, missile: 6.6, shell: 3 }[ev.weapon]; this.blasts.push({ x: ev.x, y: ev.y + r * 0.2, z: ev.z, r, age: 0, life: ev.weapon === 'mg' ? 0.16 : 0.6, mg: ev.weapon === 'mg' });
      if (ev.weapon !== 'mg') for (let i = 0; i < (ev.weapon === 'missile' ? 9 : 5); i++) { const a = Math.random() * 6.28, d = Math.random() * r * 0.8; this.blasts.push({ x: ev.x + Math.cos(a) * d, y: 0.6 + Math.random() * r * 0.8, z: ev.z + Math.sin(a) * d, r: r * (0.25 + Math.random() * 0.3), age: -Math.random() * 0.12, life: 0.7 + Math.random() * 0.8, smoke: true }); } }
    if (ev.type === 'kill') { this.corpses.push({ kind: ev.kind, x: ev.x, z: ev.z, yaw: ev.yaw }); if (this.corpses.length > 60) this.corpses.shift(); if (ev.kind !== 'soldier') this.blasts.push({ x: ev.x, y: 1, z: ev.z, r: 4.2, age: 0, life: 0.6 }); }
    if (ev.type === 'planted') this.blasts.push({ x: 5, y: 3, z: 3, r: 9, age: 0, life: 1 });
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
      if (m.alive) { add('squad', m.x, bob(m, 8.4), m.z, m.yaw, f); add('ring', m.x, 0.1, m.z, 0, f * (0.6 + 0.4 * m.hp / S.T.squad.hp)); } else { add('dead-soldier', m.x, 0, m.z, m.yaw, f, f * 0.25, f); }
      // Infrared strobe: how the squad is told apart from hostiles in the thermal view.
      if (this.thermal && m.alive && (this.time + m.id * 0.05) % 1.1 < 0.1) this.blasts.push({ x: m.x, y: 3.6, z: m.z, r: 0.75, age: 0, life: 0.12, strobe: true });
      add('shadow', m.x, 0.07, m.z, 0, 0.6 * f);
    }
    for (const e of S.enemies) { add(e.type, e.x, e.type === 'soldier' ? bob(e, 11) : 0, e.z, e.yaw, f); add('shadow', e.x, 0.07, e.z, e.yaw, S.T.enemies[e.type].radius * f * 0.8); }
    for (const d of this.corpses) { if (S.inView(d.x, d.z, 1.3)) add('dead-' + d.kind, d.x, 0, d.z, d.yaw, f, f * (d.kind === 'soldier' ? 0.2 : 0.65), f); }
    const tr = S.transport;
    for (const k in this.craft) { const g = this.craft[k]; g.visible = tr.visible && tr.kind === k; g.position.set(tr.x, tr.y + (k === 'boat' ? Math.sin(this.time * 3) * 0.12 - 0.3 : 0.1), tr.z); g.rotation.y = tr.yaw; g.scale.setScalar(f * 0.9); if (g.visible) add('shadow', tr.x, 0.08, tr.z, 0, 3); }
    if (this.rotor) this.rotor.rotation.y = this.time * 24;
    if ((S.phase === 'move1' || S.phase === 'move2') && S.path) {
      let x = S.center.x, z = S.center.z, want = 7 - (this.time * 2) % 5, walked = 0;
      for (let k = S.leg; k < S.path.length; k++) { const [tx, tz] = S.path[k], d = Math.hypot(tx - x, tz - z); while (want < walked + d) { const t = (want - walked) / d; add('chevron', x + (tx - x) * t, 0.14, z + (tz - z) * t, Math.atan2(tx - x, tz - z)); want += 5; if ((n.chevron ?? 0) >= 14) break; } walked += d; x = tx; z = tz; if ((n.chevron ?? 0) >= 14) break; }
    }
    // Effects
    let i = 0; const T = P.tracer;
    for (const t of this.tracers) { t.age += dt; const a = Math.min(1, t.age / t.life), b = Math.min(1, a + 0.35), L = (k) => ({ x: t.from.x + (t.to.x - t.from.x) * k, y: t.from.y + (t.to.y - t.from.y) * k, z: t.from.z + (t.to.z - t.from.z) * k }); if (i < T.count && S.inView(t.from.x, t.from.z)) this.segment(T, i++, L(a), L(b), t.side === 'armour' ? 0.6 : 0.22, this.thermal ? (t.side === 'squad' ? 0xffffff : 0xb8b8b8) : t.side === 'squad' ? 0x9cc8ff : 0xff7a5c); }
    this.tracers = this.tracers.filter((t) => t.age < t.life);
    let mi = 0;
    for (const s of S.shots) {
      if (s.weapon === 'missile') { q.setFromUnitVectors(fwd, v.set(s.dir?.x ?? 0, s.dir?.y ?? -1, s.dir?.z ?? 0)); if (mi < 4) P.missile.setMatrixAt(mi++, m4.compose(v.set(s.pos.x, s.pos.y, s.pos.z), q, s3.setScalar(1))); if (Math.random() < 0.6) this.blasts.push({ x: s.pos.x, y: s.pos.y, z: s.pos.z, r: 0.5, age: 0.1, life: 0.5, smoke: true }); continue; }
      const len = s.weapon === 'mg' ? 5 : 3, d = s.dir ?? { x: 0, y: -1, z: 0 };
      if (i < T.count) this.segment(T, i++, { x: s.pos.x - d.x * len, y: s.pos.y - d.y * len, z: s.pos.z - d.z * len }, s.pos, s.weapon === 'mg' ? 0.22 : 0.55, this.thermal ? 0xffffff : s.weapon === 'mg' ? 0xffe9a8 : 0xffb347);
    }
    let bi = 0;
    for (const b of this.blasts) { b.age += dt; const t = Math.max(0, Math.min(1, b.age / b.life)); if (bi < P.blast.count) { this.put(P.blast, bi, b.x, b.y, b.z, b.x, b.r * (b.smoke ? 1 - t * 0.6 : Math.sqrt(t) * (t > 0.6 ? (1 - t) * 2.5 : 1))); P.blast.setColorAt(bi++, b.strobe ? col.set(0xffffff) : b.smoke ? col.set(this.thermal ? 0x8f8f8f : 0xcfcfcb) : this.thermal ? col.set(0xffffff).lerp(new THREE.Color(0x5a5a5a), t * t) : col.set(0xfff3c4).lerp(new THREE.Color(b.mg ? 0xb0a890 : 0xe2622a), t)); } }
    this.blasts = this.blasts.filter((b) => b.age < b.life);
    // Threats beyond the edge
    if (this.opt.threats === 'all' || this.opt.threats === 'markers') for (const e of S.enemies) {
      const dx = e.x - S.center.x, dz = e.z - S.center.z; if (S.inView(e.x, e.z)) continue;
      const t = Math.min(S.half.x / Math.max(1e-6, Math.abs(dx)), S.half.z / Math.max(1e-6, Math.abs(dz))), size = { soldier: 2.1, soft: 3.2, armour: 4.8 }[e.type];
      const j = n.marker ?? 0; add('marker', dx * t * 1.05, 1 + Math.sin(this.time * 5) * 0.3, dz * t * 1.05, Math.atan2(-dx, -dz), size); if (j < P.marker.count) P.marker.setColorAt(j, col.set(e.type === 'armour' ? 0xffc23d : this.thermal ? 0xffffff : 0xe8432f));
    }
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
