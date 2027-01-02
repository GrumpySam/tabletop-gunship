import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { Sim, DT } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults } from '../src/options.js'; import { risky } from '../src/sim/goals.js'; import { MISSIONS } from '../src/sim/level.js';
import { TALES, taleOf, SPOKEN, GOAL_OF, clock } from '../src/story.js'; import { Feed } from '../src/net/feed.js'; import { Mirror } from '../src/net/mirror.js';
const make = (mission, seed = 1, way = 'random', more = {}) => new Sim({ seed, tuning: TUNING, options: { ...defaults(), mission, way }, ...more });
const spare = (s) => { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.pain = 0; };
// Runs on until something is true. The squad cannot be killed.
const until = (s, f, { secs = 420, each, seen = [] } = {}) => { const end = s.time + secs; while (!s.outcome && s.time < end && !f(s)) { spare(s); each?.(s); s.step(null); seen.push(...s.drain()); } return seen; };
const quiet = (s) => { s.enemies = s.enemies.filter((e) => e.boss); s.pending = []; s.nextWave = 1e9; };
const land = (s, weapon, x, z) => s.spark(weapon, { x, y: 0, z }, 0);

for (const mission of Object.keys(GOAL_OF)) test(`${mission}: all four ways in and out can be walked, and everybody gets home`, () => {
  const ends = new Set(); for (const way of ['0', '1', '2', '3']) {
    const s = make(mission, 5, way), seen = until(s, () => false, { secs: 460, each: (q) => { if (q.flight) q.flight.left = 50; if (q.phase !== 'hold') quiet(q); } }); assert.equal(s.outcome, 'won', `way ${way}: ${s.phase} at ${s.center.x.toFixed(0)}, ${s.center.z.toFixed(0)}`);
    assert.equal(s.freed.length, s.level.rescue); assert.ok(s.freed.every((p) => p.alive && p.aboard), 'nobody is left behind'); ends.add(s.level.exfil.to.join()); assert.equal(s.stats.friendlyHits, 0);
    if (mission === 'embassy') assert.ok(seen.findIndex((e) => e.type === 'driveoff') > seen.findIndex((e) => e.type === 'taken'), 'the lorries go once the staff are in');
  } assert.equal(ends.size, 2);
});

test('the leader: stopping the car wins time, killing the leader or missing the plane loses', () => {
  let s = make('airfield', 2); const boss = () => until(s, (q) => q.boss, { each: quiet }); boss(); assert.ok(s.boss, 'a car comes'); const left = s.flight.left; s.hurtEnemy(s.boss, 999, 'cannon', null, 0); const seen = s.drain(); assert.ok(seen.some((e) => e.type === 'bossout')); assert.equal(s.boss, null); assert.ok(s.flight.left > left + 30); assert.ok(!s.outcome);
  s = make('airfield', 2); boss(); s.hurtEnemy(s.boss, 999, 'atgm', { x: s.boss.x, z: s.boss.z }, 0); until(s, () => false, { secs: 6 }); assert.equal(s.outcome, 'lost'); assert.equal(s.why, 'leader');
  s = make('airfield', 2); until(s, (q) => q.phase === 'move1'); s.flight.left = 1; const t = until(s, () => false, { secs: 20, each: quiet }); assert.equal(s.outcome, 'lost'); assert.equal(s.why, 'plane'); assert.ok(t.some((e) => e.type === 'rolling')); assert.ok(s.flight.plane.x < 0 || s.flight.plane.z < -40, 'the plane has left its place');
  s = make('airfield', 2); until(s, (q) => q.taken, { each: (q) => { quiet(q); q.flight.left = 50; } }); assert.equal(risky(s, 'atgm', s.flight.plane), null, 'afterwards nobody minds about the plane'); s.flight.left = 0; until(s, () => false, { secs: 12, each: quiet }); assert.ok(!s.outcome, 'and its clock no longer counts');
});

test('places that must not burn: the gun is safe, a near miss is a warning, the next one is a disaster', () => {
  for (const mission of ['oilfield', 'airfield']) {
    const s = make(mission, 3); until(s, (q) => q.phase === 'move1'); const h = s.level.hot[0]; land(s, 'cannon', h.x, h.z); assert.ok(!s.doom); assert.equal(risky(s, 'cannon', h), null); assert.ok(risky(s, 'rockets', h)); assert.equal(risky(s, 'rockets', { x: h.x + h.r + 30, z: h.z }), null);
    land(s, 'rockets', h.x + h.r * 0.8, h.z); assert.ok(!s.doom); assert.ok(s.drain().some((e) => e.type === 'close')); land(s, 'rockets', h.x + h.r * 0.8, h.z); assert.ok(s.doom); const seen = until(s, () => false, { secs: 8 }); assert.equal(s.outcome, 'lost'); assert.equal(s.why, 'blast'); assert.ok(seen.some((e) => e.type === 'inferno'));
    const q = make(mission, 3); until(q, (o) => o.phase === 'move1'); land(q, 'atgm', h.x, h.z); assert.ok(q.doom, 'right in the middle there is no warning');
  }
});

test('the convoy: three lorries in a line, and the whole squad and crew leave in them', () => {
  const s = make('market', 4), far = []; until(s, () => false, { secs: 460, each: (q) => { if (q.phase !== 'hold') quiet(q); if (q.transport.kind === 'convoy' && q.transport.visible && q.phase === 'board') { assert.equal(q.cars.length, 2); const all = [q.transport, ...q.cars]; for (let i = 1; i < 3; i++) far.push(Math.hypot(all[i].x - all[i - 1].x, all[i].z - all[i - 1].z)); } } });
  assert.equal(s.outcome, 'won'); assert.ok(far.length && Math.min(...far) > 8 && Math.max(...far) < 16, `${Math.min(...far).toFixed(1)} to ${Math.max(...far).toFixed(1)} m apart`);
});

test('every mission has its words, and every spoken line has a recording', () => {
  for (const mission of Object.keys(MISSIONS)) { const s = make(mission), t = taleOf(s.level); assert.equal(s.level.goal, GOAL_OF[mission]); for (const phase of ['insert', 'move1', 'objective', 'move2', 'hold', 'board', 'leave']) assert.ok(t.task[phase]?.[0], `${mission} ${phase}`);
    for (const way of ['0', '1', '2', '3']) { const L = make(mission, 1, way).level, lines = t.brief(L); assert.equal(lines.length, 3); for (const [i, [at, long, words]] of lines.entries()) { assert.ok(!/undefined|NaN/.test(words), words); assert.ok(words.length < 105, words); if (i) assert.ok(at >= lines[i - 1][0] + lines[i - 1][1] - 0.05, 'one line at a time'); assert.ok(at + long <= TUNING.mission.insert, 'before the squad lands'); } }
    if (s.level.rescue) { for (let n = 1; n <= s.level.rescue; n++) { s.freed = Array.from({ length: n }, () => ({ alive: true })); assert.ok(!/undefined/.test(t.home(s)), t.home(s)); } assert.ok(t.row && t.lost.prisoners); } }
  for (const l of SPOKEN) assert.ok(fs.existsSync(new URL(`../sounds/v-${l}.mp3`, import.meta.url)), l); const code = ['story', 'main'].map((f) => fs.readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n'); for (const l of SPOKEN) assert.ok(code.split(`'${l}'`).length > 2, `${l} is never said`);
  assert.equal(clock(61), '1:01'); assert.equal(clock(59.2), '1:00'); assert.ok(Object.keys(TALES).length === 6);
});

test('the second phone sees the plane, the clock, the lorries and the reason', () => {
  const pair = (mission, seed, way) => { const options = { ...defaults(), mission, way }, sim = new Sim({ seed, tuning: TUNING, options, crew: 2 }), feed = new Feed(sim, 1); let now = 0; const m = new Mirror({ seed, tuning: TUNING, options, join: 1, now: () => now }), heard = []; let i = 0;
    return { sim, m, heard, go: (f, secs = 420) => { const end = now + secs; while (now < end && !f()) { now += DT; spare(sim); if (sim.phase !== 'hold') quiet(sim); sim.step(null); feed.note(sim.drain()); m.step(null); heard.push(...m.drain()); if (++i % 6 === 0 || sim.outcome) { m.take(feed.packet(now, {})); feed.take(m.packet(now)); } } } }; };
  let p = pair('airfield', 2, '0'); p.go(() => p.m.boss); assert.ok(p.m.boss, 'the marker can point to the car'); assert.ok(Math.abs(p.m.flight.left - p.sim.flight.left) < 1); p.sim.flight.left = 1; p.go(() => p.m.outcome, 30); assert.equal(p.m.outcome, 'lost'); assert.equal(p.m.why, 'plane'); for (const k of ['bosscar', 'rolling']) assert.ok(p.heard.some((e) => e.type === k), k); assert.ok(Math.hypot(p.m.flight.plane.x - p.sim.flight.plane.x, p.m.flight.plane.z - p.sim.flight.plane.z) < 12);
  p = pair('embassy', 2, '1'); p.go(() => p.sim.phase === 'load' && p.sim.phaseTime > 1 && p.sim.progress > 0.4); p.go(() => false, 0.6); assert.equal(p.m.phase, 'load'); assert.ok(p.m.progress > 0.3); assert.equal(p.m.cars.length, 2); p.go(() => p.sim.phase === 'move2'); p.go(() => false, 1); assert.ok(p.heard.some((e) => e.type === 'driveoff')); for (const [i, c] of p.m.cars.entries()) assert.ok(Math.hypot(c.x - p.sim.cars[i].x, c.z - p.sim.cars[i].z) < 8);
  p = pair('market', 2, '3'); p.go(() => p.sim.phase === 'board'); p.go(() => false, 1); assert.equal(p.m.transport.kind, 'convoy'); assert.equal(p.m.cars.length, 2); p.go(() => p.m.outcome, 60); assert.equal(p.m.outcome, 'won');
  p = pair('oilfield', 2, '0'); p.go(() => p.m.phase === 'move1'); const h = p.sim.level.hot[0]; p.m.spark('atgm', h, 1); assert.ok(!p.m.doom, 'the joined phone decides nothing'); p.sim.spark('atgm', { x: h.x, y: 0, z: h.z }, 1); p.go(() => p.m.outcome, 20); assert.equal(p.m.why, 'blast'); assert.ok(p.heard.some((e) => e.type === 'inferno' && e.r === h.r));
});
