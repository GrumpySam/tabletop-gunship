import test from 'node:test'; import assert from 'node:assert/strict';
import { runMission } from '../tools/run.mjs'; import { Sim, DT, halfExtents } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults, sanitise } from '../src/options.js'; import { MISSIONS } from '../src/sim/level.js';
const fresh = (o = {}) => { const s = new Sim({ seed: 3, tuning: TUNING, options: { ...defaults(), ...o } }); while (s.phase === 'insert') s.step(null); s.enemies = []; s.nextWave = 1e9; s.level.props = []; s.level.cells = new Map(); return s; };
const down = (s, x, z, weapon, trigger = true) => ({ origin: { x, y: 40, z }, dir: { x: 0, y: -1, z: 0 }, weapon, trigger });
const foe = (s, type, dx, dz) => { const e = { id: 9000 + s.enemies.length, type, x: s.center.x + dx, z: s.center.z + dz, yaw: 0, hp: TUNING.enemies[type].hp, cool: 99, range: 25, strafe: 1 }; s.enemies.push(e); return e; };
test('same seed gives an identical mission', () => { const a = runMission({ seed: 11, policy: 'mixed' }), b = runMission({ seed: 11, policy: 'mixed' }); assert.deepEqual([a.won, a.time, a.stats, a.phases], [b.won, b.time, b.stats, b.phases]); });
for (const mission of Object.keys(MISSIONS)) test(`${mission} runs every phase in order when the squad survives`, () => {
  const r = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => runMission({ seed, policy: 'mixed', options: { mission } })).find((x) => x.won); assert.ok(r, 'at least one of eight seeds should succeed');
  assert.deepEqual(r.phases.map((p) => p[0]), ['move1', 'objective', 'move2', 'hold', 'board', 'leave', 'won']);
});
test('the machine gun cannot hurt armour; a missile destroys it', () => {
  const s = fresh(), e = foe(s, 'armour', 15, 0); for (let i = 0; i < 60; i++) s.step(down(s, e.x, e.z, 'mg')); assert.equal(e.hp, 600);
  s.step(down(s, e.x, e.z, 'missile', false)); s.step(down(s, e.x, e.z, 'missile')); for (let i = 0; i < 240; i++) s.step(down(s, e.x, e.z, 'missile', false)); assert.ok(e.hp <= 0);
});
test('friendly fire follows the setting', () => { const hurt = (friendly) => { const s = fresh({ friendly }), m = s.squad[0]; s.step(down(s, m.x, m.z, 'cannon')); for (let i = 0; i < 60; i++) s.step(down(s, m.x, m.z, 'cannon', false)); return 100 - m.hp; }; assert.equal(hurt('off'), 0); assert.ok(hurt('reduced') > 0 && hurt('full') > hurt('reduced')); });
test('losing anyone ends the mission only when chosen', () => { for (const [failure, want] of [['any', 'lost'], ['wipe', null]]) { const s = fresh({ failure }); s.hurtSquad(s.squad[0], 999); s.step(null); assert.equal(s.outcome, want); } });
test('rounds outside the play area do nothing', () => { const s = fresh(), e = foe(s, 'soldier', TUNING.scale.span / 2 + 4, 0); for (let i = 0; i < 20; i++) s.step(down(s, e.x, e.z, 'cannon')); assert.equal(e.hp, 30); });
test('enemies never fire from outside the play area', () => { const s = new Sim({ seed: 5, tuning: TUNING, options: defaults(), half: { x: 30, z: 18 } }); while (!s.outcome && s.time < 200) { s.step(null); for (const e of s.drain()) if (e.type === 'tracer' && e.side !== 'squad') assert.ok(s.inView(e.from.x, e.from.z, 1.02)); } });
test('sizes map to battlefield metres', () => { const z = halfExtents(2, 1, 'zoom', TUNING.scale), m = halfExtents(2, 1, 'more', TUNING.scale); assert.deepEqual(z.half, { x: TUNING.scale.span / 2, z: TUNING.scale.span / 4 }); assert.deepEqual(m.half, { x: TUNING.scale.metresPerMetre, z: TUNING.scale.metresPerMetre / 2 }); });
test('saved or linked options cannot inject unknown values', () => { assert.deepEqual(sanitise({ aim: 'constructor', mission: '__proto__', junk: 1 }), defaults()); assert.equal(DT, 1 / 60); });
