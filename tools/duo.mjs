// Two gunships, one mission: the real host and guest code joined by a make-believe link with delay, jitter and losses.
import { Sim, DT } from '../src/sim/sim.js';
import { Feed } from '../src/net/feed.js';
import { Mirror } from '../src/net/mirror.js';
import { Gunner } from '../src/sim/gunner.js';
import { makeRng } from '../src/sim/rng.js';
import { TUNING } from '../src/tuning.js';
import { defaults } from '../src/options.js';
export const RELAYED = { every: 0.1, delay: 0.038, jitter: 0.07, loss: 0.01, gaps: [] }, DIRECT = { every: 0.05, delay: 0.003, jitter: 0.004, loss: 0, gaps: [] };
// gaps: [[from, seconds]] when nothing gets through. watch: called after every step with both sides.
export function runPair({ seed, options = {}, tuning = TUNING, link = RELAYED, policies = ['mixed', 'mixed'], half, crew = 2, skill, watch, limit = 900 }) {
  const opt = { ...defaults(), ...options }, sim = new Sim({ seed, tuning, options: opt, half, crew }); let now = 0; const clock = () => now;
  const feed = new Feed(sim, 1), mirror = new Mirror({ seed, tuning, options: opt, half, join: 1, now: clock }), rng = makeRng(seed + 99), air = [[], []], eye = { x: 0, y: 0.6 * TUNING.scale.span, z: 0.57 * TUNING.scale.span };
  const gun = policies.map((policy, i) => policy === 'none' ? null : new Gunner({ seed: seed + i * 500, policy, skill, eye: i ? { ...eye, x: eye.z, z: 0 } : eye, side: i ? 1 : -1 }));
  const heard = [[], []], bytes = [0, 0], sizes = []; let most = 0, last = [-1, -1], own = null; const cut = () => link.gaps.some(([a, n]) => sim.time >= a && sim.time < a + n);
  const post = (to, b) => { bytes[to] += b.length; sizes.push(b.length); if (cut() || rng.next() < link.loss) return; const q = air[to], at = Math.max(q.at(-1)?.at ?? 0, now + link.delay + rng.next() ** 3 * link.jitter); q.push({ at, b }); }; // in order, as over a real connection
  while (now < limit && !(sim.outcome && (mirror.outcome || now > (last.end ??= now) + 6))) {
    now += DT; for (const [i, take] of [[0, (b) => feed.take(b)], [1, (b) => mirror.take(b)]]) while (air[i][0]?.at <= now) take(air[i].shift().b);
    if (!sim.outcome) { const input = gun[0]?.step(sim, DT) ?? null; sim.step(input); own = input && { eye: input.origin, aim: sim.aimPoint, weapon: input.weapon }; } feed.lag = link.delay + link.jitter * 0.25;
    if (!mirror.outcome) mirror.step(gun[1] && mirror.ready ? gun[1].step(mirror, DT) : null);
    const a = sim.drain(), b = mirror.drain(); feed.note(a); heard[0].push(...a); heard[1].push(...b); most = Math.max(most, sim.enemies.length);
    if (now - last[0] >= link.every - 1e-9) { last[0] = now; post(1, feed.packet(now, { own })); } if (now - last[1] >= link.every - 1e-9) { last[1] = now; post(0, mirror.packet(now)); }
    watch?.(sim, mirror, now);
  }
  return { sim, mirror, feed, heard, now, won: sim.outcome === 'won', time: sim.time, alive: sim.alive.length, stats: sim.stats, maxEnemies: most, rate: bytes.map((x) => x / now), biggest: sizes.reduce((x, y) => Math.max(x, y), 0) };
}
