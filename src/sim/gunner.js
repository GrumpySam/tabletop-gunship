// A simulated gunner for headless balance runs. Its hand shake is synthetic, not recorded from a person.
import { makeRng } from './rng.js';
import { heightAt } from './level.js';
import { TUNING } from '../tuning.js';
const EYE = { x: 0, y: 0.6 * TUNING.scale.span, z: 0.57 * TUNING.scale.span }; // a phone about 0.8 m from a 1 m area
export const SKILL = { reaction: 0.4, slewDeg: 50, tremorDeg: 0.45, wanderDeg: 0.55 };
export class Gunner {
  // side: with two gunners, each leans towards the half of the map in front of them, -1 or 1.
  constructor({ seed, policy = 'mixed', skill = SKILL, eye = EYE, side = 0 }) {
    this.side = side;
    this.rng = makeRng(seed * 31 + 5); this.policy = policy; this.k = skill; this.eye = eye;
    this.yaw = Math.PI; this.pitch = -0.8; this.nx = 0; this.ny = 0; this.time = 0; this.target = null; this.settled = 0;
    this.weapon = policy === 'mixed' ? 'cannon' : policy;
  }
  // The weapon for this kind of target: the strongest one that is loaded and can hurt it.
  pickFor(sim, type) {
    const T = sim.T.weapons, W = sim.weapons, up = (k) => T[k].series ? W[k].ammo > 0 : W[k].reload <= 0, can = (k) => T[k].vs[type] > 0;
    if (type === 'armour') return can('atgm') && (up('atgm') || !can('rockets')) ? 'atgm' : 'rockets';
    // Enough of them together, and far enough from the squad, for an airburst.
    const t = this.target, B = T.atgm.burst; if (B && t && up('atgm') && sim.enemies.filter((e) => e.type !== 'armour' && Math.hypot(e.x - t.x, e.z - t.z) < B.radius * 0.8).length >= 3 && !sim.squad.some((m) => m.alive && !m.aboard && Math.hypot(m.x - t.x, m.z - t.z) < B.radius + 3)) return 'atgm';
    if (type === 'soft') return up('rockets') ? 'rockets' : 'cannon';
    return W.cannon.locked && up('rockets') ? 'rockets' : 'cannon';
  }
  choose(sim, o) {
    const value = { armour: 3, soft: 2, soldier: 1 };
    const cx = sim.center.x, cz = sim.center.z;
    let best = null, score = -Infinity;
    for (const e of sim.enemies) {
      if (!sim.inView(e.x, e.z, 0.97) || !sim.visible(o, e)) continue;
      const d = Math.hypot(e.x - cx, e.z - cz);
      let s = value[e.type] * 14 - d + (this.side ? this.side * (e.x - cx) * 0.25 : 0) + (e.id === this.target?.id ? 8 : 0);
      if (this.policy !== 'mixed' && sim.T.weapons[this.policy].vs[e.type] === 0) s -= 500;
      if (this.policy === 'mixed' && !Object.values(sim.T.weapons).some((W) => W.vs[e.type] > 0)) s -= 500; // nothing on board can hurt it
      if (s > score) { score = s; best = e; }
    }
    return best;
  }
  step(sim, dt) {
    this.time += dt;
    const o = { x: sim.center.x + this.eye.x, y: this.eye.y, z: sim.center.z + this.eye.z };
    if (this.time >= (this.lookAt ?? 0) || !(this.pick?.hp > 0)) { this.pick = this.choose(sim, o); this.lookAt = this.time + 0.15; }
    const t = this.pick;
    if (t?.id !== this.target?.id) { this.target = t; this.settled = 0; }
    // Ornstein-Uhlenbeck wander plus tremor.
    const a = Math.sqrt(2 * dt / 0.5) * this.k.wanderDeg;
    this.nx += -this.nx * dt / 0.5 + a * this.rng.gauss(); this.ny += -this.ny * dt / 0.5 + a * this.rng.gauss();
    let trigger = false;
    if (t) {
      this.settled += dt;
      const E = sim.T.enemies[t.type], dx = t.x - o.x, dy = heightAt(t.x, t.z) + E.height * 0.9 - o.y, dz = t.z - o.z;
      const wy = Math.atan2(dx, dz), wp = Math.atan2(dy, Math.hypot(dx, dz));
      if (this.settled > this.k.reaction) {
        const ey = Math.atan2(Math.sin(wy - this.yaw), Math.cos(wy - this.yaw)), ep = wp - this.pitch, e = Math.hypot(ey, ep);
        const step = Math.min(e, (this.k.slewDeg * Math.PI / 180) * dt, e * dt * 9 + 1e-5);
        if (e > 1e-6) { this.yaw += ey / e * step; this.pitch += ep / e * step; }
        if (this.policy === 'mixed' && !sim.weapons[this.weapon].loaded) this.weapon = this.pickFor(sim, t.type);
        const danger = this.weapon !== 'cannon' && sim.squad.some((m) => m.alive && !m.aboard && Math.hypot(m.x - t.x, m.z - t.z) < sim.reach(this.weapon) + 1.5);
        const useful = sim.T.weapons[this.weapon].vs[t.type] > 0;
        trigger = useful && !danger && e < 0.035;
        if (this.weapon === 'atgm' && sim.trigger) trigger = false; // release between presses
        const S = sim.weapons[this.weapon]; if (sim.T.weapons[this.weapon].charge && S.loaded >= Math.min(3, S.ammo)) trigger = false; // three loaded: let go
      }
    }
    // Assumption: seeing the error magnified lets a person correct more of it, and they zoom in to shoot.
    const V = sim.T.view, zoom = V.zoom * (this.k.twice === false ? 1 : V.twice), calm = 1 / Math.sqrt(zoom);
    const yaw = this.yaw + calm * (this.nx + this.rng.gauss() * this.k.tremorDeg * 0.4) * Math.PI / 180;
    const pitch = this.pitch + calm * (this.ny + this.rng.gauss() * this.k.tremorDeg * 0.4) * Math.PI / 180;
    const c = Math.cos(pitch);
    return { origin: o, dir: { x: Math.sin(yaw) * c, y: Math.sin(pitch), z: Math.cos(yaw) * c }, trigger, weapon: this.weapon, zoom };
  }
}
