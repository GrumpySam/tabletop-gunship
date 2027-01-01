// Draws what only the gunship can break: the gun on the bunker, the damage building up, the blast that ends it, and the shell that is left. The bunker itself is part of
// the scenery (see desert.js) until it goes up.
import * as THREE from '../../vendor/three.module.js';
import { heightAt, toWorld } from '../sim/level.js';
import { turret } from './truck.js';
import { ruin, ROOFTOP } from './desert.js';
const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), R = Math.random;
export class Works {
  constructor(stage) {
    this.stage = stage; const B = stage.sim.level.breach, [x, z] = B.bunker; this.at = { x, z, y: heightAt(x, z), yaw: B.faces }; this.smoke = 0; this.hit = -99;
    for (const [name, geo, mat] of [['bunker-gun', turret(), stage.unit], ['bunker-ruin', ruin(), stage.prop]]) { const im = stage.inst(name, geo, mat, 1); im.setColorAt(0, c.set(0xffffff)); }
  }
  crack(ev) {
    const S = this.stage, { x, y, z } = this.at, P = S.puffs; S.rocks.hide(S.sim.level.breach.post); if (ev.long) return; S.lamp(x, y + 8, z, 9, 90, 1);
    P.flash(x, y + 3, z, 27, 0.42); P.sparks(x, y + 3, z, 46, 42, 0.9, 1.8); P.smoke(x, y, z, 8, 6, 20, 5, 0.6, 0.95, 0.4); S.scar(x, y, z, 6); S.boom = 1; for (let i = 0; i < 22; i++) { const a = R() * 6.28, o = 4 + R() * 13; S.toss(null, x, y + 2 + R() * 3, z, Math.cos(a) * o, 9 + R() * 14, Math.sin(a) * o, 0.7 + R() * 1.7, R() < 0.6); }
    for (let i = 0; i < 3; i++) S.fires.push({ x: x + (i - 1) * 2.6, y: y + 0.8, z: z + (i % 2) * 2 - 1, until: S.time + 6, next: 0, dim: i > 0 });
  }
  update(dt, n) {
    const S = this.stage, sim = S.sim, P = S.pool, e = sim.works[0], { x, y, z, yaw } = this.at, k = sim.T.scale.figure * 0.86, near = sim.inView(x, z, 1.05) && S.seen(x, y + 3, z, 9), post = sim.level.breach.post;
    if (near && !post.gone) { n['bunker-gun'] = 1; P['bunker-gun'].setMatrixAt(0, m.compose(p.set(x, y + ROOFTOP, z), q.setFromAxisAngle(up, e?.gun ?? yaw), s.setScalar(k))); }
    if (near && post.gone && !(sim.fell.has(0) && sim.time - sim.fell.get(0) > 9)) { n['bunker-ruin'] = 1; P['bunker-ruin'].setMatrixAt(0, m.compose(p.set(x, y, z), q.setFromAxisAngle(up, yaw), s.setScalar(1))); }
    if (!e || !dt) return; const W = sim.T.works[e.type], left = e.hp / W.hp;
    if (e.hitAt > this.hit) { // pieces fly off where it is hit
      this.hit = e.hitAt + 0.1; const [hx, hz] = toWorld(e, (R() * 2 - 1) * e.hw, (R() * 2 - 1) * e.hd), h = heightAt(hx, hz) + 1 + R() * 3; for (let i = 0; i < 3; i++) S.toss(null, hx, h, hz, (R() - 0.5) * 12, 3 + R() * 7, (R() - 0.5) * 12, 0.35 + R() * 0.6, true); S.puffs.smoke(hx, h - 1, hz, 1, 1, 4, 1.6, 0.4, 0.62);
    }
    if (left < 0.65 && S.time > this.smoke) { this.smoke = S.time + 0.14 + left * 0.5; const [hx, hz] = toWorld(e, (R() * 2 - 1) * e.hw * 0.7, 0); S.puffs.smoke(hx, heightAt(hx, hz) + 3, hz, 1, 1.2, 5, 2.6, 0.45, left < 0.35 && e.type === 'bunker' ? 0.97 : 0.55); }
  }
}
