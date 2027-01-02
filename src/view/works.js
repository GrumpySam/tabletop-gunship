// Draws the damage building up on what only the gunship can break: the compound's wall. The wall itself is part of the scenery, and rocks.js draws it coming down.
import { heightAt, toWorld } from '../sim/level.js';
const R = Math.random;
export class Works {
  constructor(stage) { this.stage = stage; this.smoke = 0; this.hit = -99; }
  update(dt) {
    const S = this.stage, sim = S.sim, e = sim.works[0]; if (!e || !dt) return; const left = e.hp / sim.T.works[e.type].hp;
    if (e.hitAt > this.hit) { // pieces fly off where it is hit
      this.hit = e.hitAt + 0.1; const [hx, hz] = toWorld(e, (R() * 2 - 1) * e.hw, (R() * 2 - 1) * e.hd), h = heightAt(hx, hz) + 1 + R() * 3; for (let i = 0; i < 3; i++) S.toss(null, hx, h, hz, (R() - 0.5) * 12, 3 + R() * 7, (R() - 0.5) * 12, 0.35 + R() * 0.6, true); S.puffs.smoke(hx, h - 1, hz, 1, 1, 4, 1.6, 0.4, 0.62);
    }
    if (left < 0.65 && S.time > this.smoke) { this.smoke = S.time + 0.14 + left * 0.5; const [hx, hz] = toWorld(e, (R() * 2 - 1) * e.hw * 0.7, 0); S.puffs.smoke(hx, heightAt(hx, hz) + 3, hz, 1, 1.2, 5, 2.6, 0.45, 0.55); }
  }
}
