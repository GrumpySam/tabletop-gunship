import test from 'node:test'; import assert from 'node:assert/strict';
import { runMission } from '../tools/run.mjs'; import { Sim, DT, halfExtents } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults, sanitise } from '../src/options.js'; import { MISSIONS, makeLevel, isBlocked, canSee, heightAt } from '../src/sim/level.js';
const fresh = (o = {}) => { const s = new Sim({ seed: 3, tuning: TUNING, options: { ...defaults(), ...o } }); while (s.phase === 'insert') s.step(null); s.enemies = []; s.nextWave = 1e9; s.level.props = []; s.level.buildings = []; s.level.block.fill(0); s.level.tall.fill(0); return s; };
const down = (s, x, z, weapon, trigger = true) => ({ origin: { x, y: 60, z }, dir: { x: 0, y: -1, z: 0 }, weapon, trigger });
const foe = (s, type, dx, dz) => { const e = { id: 9000 + s.enemies.length, type, x: s.center.x + dx, z: s.center.z + dz, yaw: 0, hp: TUNING.enemies[type].hp, cool: 99, range: 25, strafe: 1 }; s.enemies.push(e); return e; };
test('same seed gives an identical mission', () => { const a = runMission({ seed: 11, policy: 'mixed' }), b = runMission({ seed: 11, policy: 'mixed' }); assert.deepEqual([a.won, a.time, a.stats, a.phases], [b.won, b.time, b.stats, b.phases]); });
for (const mission of Object.keys(MISSIONS)) test(`${mission} runs every phase in order when the squad survives`, () => {
  const r = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => runMission({ seed, policy: 'mixed', options: { mission } })).find((x) => x.won); assert.ok(r, 'at least one of eight seeds should succeed');
  assert.deepEqual(r.phases.map((p) => p[0]), ['move1', 'objective', 'move2', 'hold', 'board', 'leave', 'won']);
});
test('the autocannon cannot hurt armour; an ATGM destroys it', () => {
  const s = fresh(), e = foe(s, 'armour', 15, 0); for (let i = 0; i < 60; i++) s.step(down(s, e.x, e.z, 'cannon')); assert.equal(e.hp, 600);
  s.step(down(s, e.x, e.z, 'atgm', false)); s.step(down(s, e.x, e.z, 'atgm')); for (let i = 0; i < 240; i++) s.step(down(s, e.x, e.z, 'atgm', false)); assert.ok(e.hp <= 0);
});
test('friendly fire follows the setting', () => { const hurt = (friendly) => { const s = fresh({ friendly }), m = s.squad[0]; s.step(down(s, m.x, m.z, 'cannon')); for (let i = 0; i < 60; i++) s.step(down(s, m.x, m.z, 'cannon', false)); return 100 - m.hp; }; assert.equal(hurt('off'), 0); assert.ok(hurt('reduced') > 0 && hurt('full') > hurt('reduced')); });
test('losing anyone ends the mission only when chosen', () => { for (const [failure, want] of [['any', 'lost'], ['wipe', null]]) { const s = fresh({ failure }); s.hurtSquad(s.squad[0], 999); s.step(null); assert.equal(s.outcome, want); } });
test('rounds outside the play area do nothing', () => { const s = fresh(), e = foe(s, 'soldier', TUNING.scale.span / 2 + 4, 0); for (let i = 0; i < 20; i++) s.step(down(s, e.x, e.z, 'cannon')); assert.equal(e.hp, 30); });
test('enemies never fire from outside the play area', () => { const s = new Sim({ seed: 5, tuning: TUNING, options: defaults(), half: { x: 30, z: 18 } }); while (!s.outcome && s.time < 200) { s.step(null); for (const e of s.drain()) if (e.type === 'tracer' && e.side !== 'squad') assert.ok(s.inView(e.from.x, e.from.z, 1.02)); } });
test('sizes map to battlefield metres', () => { const z = halfExtents(2, 1, 'zoom', TUNING.scale), m = halfExtents(2, 1, 'more', TUNING.scale); assert.deepEqual(z.half, { x: TUNING.scale.span / 2, z: TUNING.scale.span / 4 }); assert.deepEqual(m.half, { x: TUNING.scale.metresPerMetre, z: TUNING.scale.metresPerMetre / 2 }); });
test('saved or linked options cannot inject unknown values', () => { assert.deepEqual(sanitise({ aim: 'constructor', mission: '__proto__', junk: 1 }), defaults()); assert.equal(DT, 1 / 60); });
test('rockets ripple while held; the ATGM needs a press for each shot', () => {
  const shots = (weapon) => { const s = fresh(); s.step(down(s, 50, 50, weapon, false)); for (let i = 0; i < 90; i++) s.step(down(s, 50, 50, weapon)); return s.stats.shots[weapon]; };
  assert.ok(shots('rockets') >= 10, 'most of a pod in 1.5 seconds'); assert.equal(shots('atgm'), 1);
});
test('a rocket ripple destroys a vehicle', () => { const s = fresh(), e = foe(s, 'soft', 20, 0); for (let i = 0; i < 180 && e.hp > 0; i++) s.step(down(s, e.x, e.z, 'rockets')); assert.ok(e.hp <= 0); });
test('routes and landing points stay clear of buildings', () => { for (const m of Object.keys(MISSIONS)) for (let seed = 1; seed <= 20; seed++) { const L = makeLevel(m, seed); for (const line of [L.route1, L.route2]) for (let k = 1; k < line.length; k++) for (let t = 0; t <= 1; t += 0.05) { const x = line[k - 1][0] + (line[k][0] - line[k - 1][0]) * t, z = line[k - 1][1] + (line[k][1] - line[k - 1][1]) * t; assert.ok(!isBlocked(L, x, z), `${m} seed ${seed} blocked at ${x},${z}`); } } });
test('enemies keep to the streets and buildings block sight and fire', () => {
  const s = new Sim({ seed: 7, tuning: TUNING, options: defaults() }); let seen = 0;
  while (!s.outcome && s.time < 120) { s.step(null); for (const e of s.enemies) { seen++; assert.ok(!isBlocked(s.level, e.x, e.z)); } } assert.ok(seen > 0);
  const L = makeLevel('boatIn', 7), near = L.buildings.filter((b) => Math.abs(b.x) < 200 && b.z > -300); assert.ok(near.length > 50);
  for (const b of near) assert.equal(canSee(L, b.x - b.hw - 4, b.z, b.x + b.hw + 4, b.z), false, `sees through ${b.x},${b.z}`);
  const f = fresh(); f.level.buildings = [{ x: f.center.x + 20, z: f.center.z, hw: 6, hd: 6, y0: 0, y1: 30 }];
  const p = f.raycast({ x: f.center.x + 20, y: 60, z: f.center.z }, { x: 0, y: -1, z: 0 }); assert.ok(Math.abs(p.y - 30) < 0.01, 'rounds stop on the roof');
});
test('the ground undulates and drops to the shore', () => { const hs = []; for (let x = -100; x <= 100; x += 10) for (let z = -120; z <= 40; z += 10) hs.push(heightAt(x, z)); assert.ok(Math.max(...hs) - Math.min(...hs) > 5); assert.ok(heightAt(0, 170) < 0); });
