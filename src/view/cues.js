// Watches the gunship's own weapons and tells what the crew would hear from them: running hot, overheated, cooled down, reloading, one more in, ready, and a missile being steered.
export const WARM = 0.72; // how hot the gun is when the warning starts, 1 being too hot
export class Cues {
  // again: set it after the game stood still, and reloads under way are heard for the time they have left.
  constructor() { this.again = false; this.was = {}; this.beep = this.hiss = this.ping = 0; this.tick = 0; }
  // held: the weapon in hand. Returns what happened since the last call; Audio.cue() plays it.
  step(sim, held) {
    const out = [], t = sim.time;
    for (const k in sim.weapons) {
      const w = sim.weapons[k], W = sim.T.weapons[k], p = this.was[k], say = (cue, more) => out.push({ cue, weapon: k, arm: W.id, held: k === held, ...more });
      if (p && W.heatPerShot) {
        const how = Math.min(1, (w.heat - WARM) / (1 - WARM));
        if (w.locked && !p.locked) { say('overheat'); this.hiss = t + 1; } else if (p.locked && !w.locked) say('cooled');
        else if (!w.locked && how > 0 && w.heat > p.heat && t >= this.beep) { this.beep = t + 0.34 - 0.23 * how; say('warm', { how }); } // faster and higher as it gets hotter
        if ((w.locked || how > 0) && t >= this.hiss) { this.hiss = t + 0.8; say('sizzle', { how: w.heat }); }
      } else if (p && W.mag) {
        if (w.ammo > p.ammo) say(w.ammo >= W.mag ? 'ready' : 'in', { n: w.ammo, first: !p.ammo });
        if (w.reload > (this.again ? 0 : Math.max(0, p.reload))) say('reload', { secs: w.reload, series: !!W.series });
      }
      this.was[k] = { heat: w.heat, locked: w.locked, ammo: w.ammo, reload: w.reload };
    }
    this.again = false; const M = sim.T.weapons.atgm; if (M.steer && t >= this.ping && sim.shots.some((s) => s.weapon === 'atgm' && (s.who ?? 0) === (sim.me ?? 0))) { this.ping = t + 0.15; out.push({ cue: 'guide', weapon: 'atgm', arm: M.id, held: true, n: this.tick ^= 1 }); }
    return out;
  }
}
