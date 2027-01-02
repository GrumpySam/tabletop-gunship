// A simulated gunner for headless balance runs. Its hand shake is synthetic, not recorded from a person.
import { makeRng } from './rng.js';
import { heightAt } from './level.js'; import { hotAt } from './goals.js';
import { TUNING } from '../tuning.js';
const EYE = { x: 0, y: 0.6 * TUNING.scale.span, z: 0.57 * TUNING.scale.span }; // a phone about 0.8 m from a 1 m area
export const SKILL = { reaction: 0.4, slewDeg: 50, tremorDeg: 0.45, wanderDeg: 0.55, flyDeg: 20 };
export class Gunner {
  // side: with two gunners, each leans towards the half of the map in front of them, -1 or 1.
  constructor({ seed, policy = 'mixed', skill = SKILL, eye = EYE, side = 0 }) {
    this.side = side;
    this.rng = makeRng(seed * 31 + 5); this.policy = policy; this.k = { ...SKILL, ...skill }; this.eye = eye;
    this.yaw = Math.PI; this.pitch = -0.8; this.nx = 0; this.ny = 0; this.time = 0; this.target = null; this.settled = 0;
    this.weapon = policy === 'mixed' ? 'cannon' : policy; this.round = null;
  }
  // Rock hides the canyon floor from some sides. The gunner then flies round to where most can be seen, as a person would.
  circle(sim, dt) {
    const far = Math.hypot(this.eye.x, this.eye.z), at = (a) => ({ x: sim.center.x + Math.sin(a) * far, y: this.eye.y, z: sim.center.z + Math.cos(a) * far }); this.round ??= { a: Math.atan2(this.eye.x, this.eye.z), to: Math.atan2(this.eye.x, this.eye.z), next: 0 }; const R = this.round;
    if (this.time > R.next) {
      R.next = this.time + 1; const mid = { x: sim.center.x, z: sim.center.z }, score = (a) => { const o = at(a); let n = sim.visible(o, mid) ? 4 : 0; for (const e of sim.enemies) if (sim.inView(e.x, e.z) && sim.visible(o, e)) n += e.type === 'soldier' ? 1 : 2; if (sim.works[0] && sim.visible(o, sim.works[0])) n += 8; return n; };
      let best = score(R.a) + 1.5; for (let i = 1; i < 12; i++) { const a = R.a + i * Math.PI / 6, v = score(a) - Math.min(i, 12 - i) * 0.25; if (v > best) { best = v; R.to = a; } }
    }
    const off = Math.atan2(Math.sin(R.to - R.a), Math.cos(R.to - R.a)), turn = Math.max(-1, Math.min(1, off * 3)) * Math.min(Math.abs(off), this.k.flyDeg * Math.PI / 180 * dt); R.a += turn; this.yaw += turn; return at(R.a);
  }
  // The weapon for this kind of target: the strongest one that is loaded and can hurt it.
  pickFor(sim, type) {
    const T = sim.T.weapons, W = sim.weapons, up = (k) => T[k].series ? W[k].ammo > 0 : W[k].reload <= 0, can = (k) => T[k].vs[type] > 0;
    if (type === 'hard') return up('atgm') && T.atgm.vs.hard >= 0.5 ? 'atgm' : up('rockets') ? 'rockets' : 'cannon'; // the compound's wall
    if (type === 'armour') return can('atgm') && (up('atgm') || !can('rockets')) ? 'atgm' : 'rockets';
    // Enough of them together, and far enough from the squad, for an airburst.
    const t = this.target, B = T.atgm.burst; if (B && t && up('atgm') && sim.enemies.filter((e) => e.type !== 'armour' && Math.hypot(e.x - t.x, e.z - t.z) < B.radius * 0.8).length >= 3 && !sim.squad.some((m) => m.alive && !m.aboard && Math.hypot(m.x - t.x, m.z - t.z) < B.radius + 3)) return 'atgm';
    if (type === 'soft') return up('rockets') ? 'rockets' : 'cannon';
    return W.cannon.locked && up('rockets') ? 'rockets' : 'cannon';
  }
  choose(sim, o) {
    const value = { armour: 3, soft: 2, bike: 1.8, soldier: 1, hard: 2.8 }, kind = (e) => e.hard ? 'hard' : e.type;
    const cx = sim.center.x, cz = sim.center.z;
    let best = null, score = -Infinity;
    for (const e of [...sim.works, ...sim.enemies]) {
      if (!sim.inView(e.x, e.z, 0.97) || !sim.visible(o, e)) continue;
      const d = Math.hypot(e.x - cx, e.z - cz);
      let s = value[kind(e)] * 14 - d + (this.side ? this.side * (e.x - cx) * 0.25 : 0) + (e.id === this.target?.id ? 8 : 0) + (e === sim.pinner || e.boss ? 45 : 0); // the marker is on whoever pins the squad
      if (this.policy !== 'mixed' && sim.T.weapons[this.policy].vs[kind(e)] === 0) s -= 500;
      if (this.policy === 'mixed' && !Object.values(sim.T.weapons).some((W) => W.vs[kind(e)] > 0)) s -= 500; // nothing on board can hurt it
      if (s > score) { score = s; best = e; }
    }
    return best;
  }
  step(sim, dt) {
    this.time += dt;
    const o = sim.level.edge ? this.circle(sim, dt) : { x: sim.center.x + this.eye.x, y: this.eye.y, z: sim.center.z + this.eye.z };
    if (this.time >= (this.lookAt ?? 0) || !(this.pick?.hp > 0)) { this.pick = this.choose(sim, o); this.lookAt = this.time + 0.15; }
    const t = this.pick;
    if (t?.id !== this.target?.id) { this.target = t; this.settled = 0; }
    // Ornstein-Uhlenbeck wander plus tremor.
    const a = Math.sqrt(2 * dt / 0.5) * this.k.wanderDeg;
    this.nx += -this.nx * dt / 0.5 + a * this.rng.gauss(); this.ny += -this.ny * dt / 0.5 + a * this.rng.gauss();
    let trigger = false;
    if (t) {
      this.settled += dt;
      const type = t.hard ? 'hard' : t.type, dx = t.x - o.x, dy = heightAt(t.x, t.z) + (t.hard ? sim.T.works[t.type].up : sim.T.enemies[type].height * 0.9) - o.y, dz = t.z - o.z;
      const wy = Math.atan2(dx, dz), wp = Math.atan2(dy, Math.hypot(dx, dz));
      if (this.settled > this.k.reaction) {
        const ey = Math.atan2(Math.sin(wy - this.yaw), Math.cos(wy - this.yaw)), ep = wp - this.pitch, e = Math.hypot(ey, ep);
        const step = Math.min(e, (this.k.slewDeg * Math.PI / 180) * dt, e * dt * 9 + 1e-5);
        if (e > 1e-6) { this.yaw += ey / e * step; this.pitch += ep / e * step; }
        if (this.policy === 'mixed' && !sim.weapons[this.weapon].loaded) this.weapon = this.pickFor(sim, type);
        if (sim.boss === t || hotAt(sim.level, t.x, t.z, 6 + this.k.wanderDeg * 6)) this.weapon = 'cannon'; // the leader is wanted alive, and some places must not burn
        const danger = this.weapon !== 'cannon' && sim.squad.some((m) => m.alive && !m.aboard && Math.hypot(m.x - t.x, m.z - t.z) < sim.reach(this.weapon) + 1.5);
        const useful = sim.T.weapons[this.weapon].vs[type] > 0;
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
