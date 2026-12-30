import { Sim, DT } from '../src/sim/sim.js';
import { Gunner } from '../src/sim/gunner.js';
import { TUNING } from '../src/tuning.js';
import { defaults } from '../src/options.js';
export function runMission({ seed, policy, options = {}, half, eye, tuning = TUNING, skill }) {
  const sim = new Sim({ seed, tuning, options: { ...defaults(), ...options }, half });
  const g = policy === 'none' ? null : new Gunner({ seed, policy, eye, skill });
  let maxEnemies = 0; const lead = [];
  while (!sim.outcome && sim.time < 900) {
    sim.step(g ? g.step(sim, DT) : null);
    maxEnemies = Math.max(maxEnemies, sim.enemies.length);
    for (const e of sim.drain()) if (e.type === 'phase' || e.type === 'end') lead.push([e.phase ?? e.outcome, sim.time]);
  }
  return { won: sim.outcome === 'won', time: sim.time, alive: sim.alive.length, stats: sim.stats, maxEnemies, phases: lead, sim };
}
