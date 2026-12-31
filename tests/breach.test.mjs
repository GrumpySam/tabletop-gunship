// The canyon's zigzag, the great collapse and the way through it, charges on the rim, and the armoured 4x4. And the village's landing places.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults } from '../src/options.js'; import { makeLevel, MISSIONS, isBlocked, heightAt, LAND, ROADS, SPOTS, cellOf } from '../src/sim/level.js';
import { makeRng } from '../src/sim/rng.js'; import { nearSeg } from '../src/sim/shapes.js'; import { rig, target } from '../src/sim/rocks.js'; import { Feed } from '../src/net/feed.js'; import { Mirror } from '../src/net/mirror.js';
const start = (seed = 2, mission = 'canyon') => new Sim({ seed, tuning: TUNING, options: { ...defaults(), mission } });
const safe = (s) => { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.pain = 0; };
const quiet = (s) => { s.enemies = s.enemies.filter((e) => e.sap !== undefined || e.leaving); s.nextWave = 1e9; s.pending = []; s.convoy = []; }; // nobody about but men who plant charges
function run(s, secs, until, alone = false) { const out = []; for (let i = 0; i < secs * 60 && !s.outcome; i++) { safe(s); if (alone) quiet(s); s.step(null); const ev = s.drain(); out.push(...ev); if (until?.(ev)) break; } return out; }

test('canyon: the way in winds through compounds on both sides of the road', () => {
  const L = makeLevel('canyon', 3), road = ROADS[0]; let turns = 0, was = 0, far = 0;
  for (const [x, z] of L.route1) { let best = Infinity, side = 0; for (let k = 1; k < road.length; k++) { const [ax, az] = road[k - 1], [bx, bz] = road[k], [d] = nearSeg(x, z, road[k - 1], road[k]); if (d < best) { best = d; side = Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax)); } } far = Math.max(far, best); if (best > 7 && side !== was) { turns++; was = side; } }
  assert.ok(turns >= 3, `${turns} sides`); assert.ok(far > 11, `${far.toFixed(1)} m off the road`);
});
test('canyon: with the prisoners out the wall comes down, the way is shut, and the squad blows a hole through the compound', () => {
  for (const seed of [1, 4]) {
    const s = start(seed), B = s.level.breach, F = s.level.falls[0], shut = (way) => way.some(([x, z], k) => k && [0.2, 0.4, 0.6, 0.8, 1].some((t) => isBlocked(s.level, way[k - 1][0] + (x - way[k - 1][0]) * t, way[k - 1][1] + (z - way[k - 1][1]) * t)));
    assert.ok(!shut(s.level.route2), 'open before'); assert.ok(shut(B.path), 'the compound is shut before'); const flat = heightAt(F.x, F.z);
    let ev = run(s, 400, (e) => e.some((o) => o.type === 'blocked'), true); assert.ok(ev.some((o) => o.type === 'taken'), 'only after the prisoners are out'); assert.equal(s.phase, 'breach'); assert.ok(shut(s.level.route2), 'the road is gone'); assert.ok(heightAt(F.x, F.z) > flat + 2, 'a heap of rock'); assert.ok(shut(B.path), 'still a wall in the way');
    const from = s.time; ev = run(s, 90, (e) => e.some((o) => o.type === 'breach'), true); assert.ok(ev.some((o) => o.type === 'set') && ev.some((o) => o.type === 'breach'), 'charge set and blown'); assert.ok(!shut(B.path), 'a way through'); assert.ok(s.time - from > 10 && s.time - from < 60, `${(s.time - from).toFixed(0)} s`);
    for (const m of s.squad) assert.ok(Math.hypot(m.x - B.wall[0], m.z - B.wall[1]) > 8, 'nobody stands next to it'); run(s, 200, null, true); assert.equal(s.outcome, 'won');
  }
});
// Walks until some place ahead can be rigged, then sends men there. Nobody else is about.
function rigged(seed) { const s = start(seed); for (let i = 0; i < 60 * 200; i++) { run(s, 1 / 60, null, true); if (s.phase !== 'insert' && target(s) && rig(s, 3)) return s; } return null; }
test('canyon: charges on the rim bring rocks down when nobody stops them, and walking there is slower', () => {
  let falls = 0; for (const seed of [2, 3, 5]) {
    const s = rigged(seed); assert.ok(s, `seed ${seed}: somewhere to rig`); const [id] = s.rigs.keys(), f = s.level.falls[id]; for (const m of s.squad) m.rpgAt = 1e9; for (const e of s.enemies) e.hp = 1e6; const ev = run(s, 60, (e) => e.some((o) => o.type === 'fall'), true);
    if (!ev.some((o) => o.type === 'fall')) continue; falls++; assert.ok(ev.some((o) => o.type === 'lit'), 'with a warning'); assert.equal(s.phase === 'breach', false); let slow = Infinity, fast = 0, was = null; s.enemies = [];
    run(s, 60, () => { const v = was ? Math.hypot(s.center.x - was[0], s.center.z - was[1]) * 60 : 0; was = [s.center.x, s.center.z]; const d = Math.hypot(s.center.x - f.x, s.center.z - f.z); if (s.level.rough[cellOf(s.center.x, s.center.z)]) slow = Math.min(slow, v || 9); else if (d > 25) fast = Math.max(fast, v); return !s.phase.startsWith('move'); }, true);
    assert.ok(slow < fast * 0.6, `${slow.toFixed(1)} against ${fast.toFixed(1)} m/s`);
  } assert.ok(falls >= 2, `${falls} of 3 fell`);
});
test('canyon: shoot the men on the rim and nothing falls', () => {
  const s = rigged(3); run(s, 2, null, true); for (const e of [...s.enemies]) if (e.sap !== undefined) s.hurtEnemy(e, 1e4, 'cannon', { x: e.x, z: e.z }); const ev = run(s, 25, null, true); assert.ok(ev.some((o) => o.type === 'stopped')); assert.ok(!ev.some((o) => o.type === 'fall' && !o.big));
});
test('canyon: the next mission starts with the ground as it was', () => {
  const at = () => { let n = 0; for (const f of LAND.falls) for (let i = -2; i <= 2; i++) n += heightAt(f.x + i * 3, f.z - i * 3); return n; }; makeLevel('canyon', 1); const was = at(), s = start(1); run(s, 400, (e) => e.some((o) => o.type === 'blocked'), true); assert.ok(at() > was + 5); makeLevel('canyon', 7); assert.ok(Math.abs(at() - was) < 1e-3);
});
test('canyon: no tanks. An armoured 4x4 drives like a car, fires bursts, and the gun can stop it', () => {
  const c = start(2), v = start(2, 'boatIn'); assert.ok(c.T.enemies.armour.turn && c.T.enemies.armour.burst); assert.equal(v.T.enemies.armour.hp, 600); assert.equal(v.T.weapons.cannon.vs.armour, 0); assert.ok(c.T.weapons.cannon.vs.armour > 0); assert.equal(TUNING.enemies.armour.hp, 600);
  const time = (s, type) => { s.enemies = []; s.place(type, s.center.x + 20, s.center.z, 0); const e = s.enemies[0], W = s.T.weapons.cannon; let n = 0; while (e.hp > 0 && n < 500) { s.hurtEnemy(e, W.damage * W.vs[type], 'cannon', { x: e.x, z: e.z }); n++; } return n; };
  run(c, 30); run(v, 30); const car = time(c, 'soft'), truck = time(c, 'armour'), tank = time(v, 'armour'); console.log('hits to stop: car', car, 'armoured 4x4', truck, 'tank', tank); assert.ok(truck > car * 1.3 && truck < 150); assert.equal(tank, 500);
  const s = start(5); let shots = 0, tight = 0, was = -9; run(s, 200, (ev) => { for (const e of ev) if (e.type === 'tracer' && e.side === 'armour') { assert.equal(e.gun, 'hmg'); shots++; if (s.time - was < 0.3) tight++; was = s.time; } for (const e of ev) assert.ok(e.weapon !== 'shell', 'no tank shells'); }); assert.ok(shots > 10 && tight > shots * 0.5, `${shots} rounds, ${tight} close together`);
});
test('canyon: a second phone sees the rocks fall, the way shut and the wall blown, also when it joins late', () => {
  const s = start(4); let now = 0, late = null, again = null; const feed = new Feed(s, 1), join = (n = 1) => new Mirror({ seed: 4, tuning: TUNING, options: { ...defaults(), mission: 'canyon' }, join: n, now: () => now }), far = join(), saw = new Set(); let off = 0;
  for (let i = 0; !s.outcome && i < 60 * 400 && !(s.through && s.phaseTime > 6); i++) {
    safe(s); quiet(s); now += 1 / 60; s.step(null); const ev = s.drain(); feed.note(ev); again?.note(ev); if (i % 6 === 0) { assert.ok(far.take(feed.packet(now))); if (late) assert.ok(late.take(again.packet(now))); } far.step(null); for (const e of far.drain()) saw.add(e.type); late?.step(null); late?.drain();
    if (s.through && !late) { again = new Feed(s, 2); late = join(2); } if (s.phase === 'breach' && s.stage === 'plant') off = Math.max(off, Math.abs(far.progress - s.progress));
  }
  for (const k of ['fall', 'blocked', 'set', 'breach']) assert.ok(saw.has(k), k); assert.ok(off < 0.2, `progress ${off}`); const same = (m, who) => { assert.equal(m.phase, s.phase, who); assert.ok(m.through, `${who}: open`); assert.deepEqual([...m.fell.keys()].sort(), [...s.fell.keys()].sort(), who); let d = 0; for (let c = 0; c < s.level.block.length; c++) d += m.level.block[c] !== s.level.block[c]; assert.ok(d < 12, `${who}: ${d} cells differ`); }; same(far, 'there all along'); same(late, 'joined late');
});
test('village: the boat has two places on the beach and the helicopter two on the hill, all of them used and none in the way', () => {
  for (const mission of ['boatIn', 'heloIn']) { const seen = {}; for (let seed = 1; seed <= 40; seed++) { const key = MISSIONS[mission].deal(makeRng(seed * 131 + 7)).sides.join('>'); seen[key] = (seen[key] ?? 0) + 1; if (seen[key] > 1) continue; const L = makeLevel(mission, seed); assert.equal(L.sides.join('>'), key); for (const t of [L.insert, L.exfil]) assert.ok(SPOTS[t.kind].some(([x]) => x === t.to[0])); assert.equal(Math.sign(L.insert.to[0]), L.sides[0] === 'west' ? -1 : 1); assert.equal(Math.sign(L.exfil.to[0]), L.sides[1] === 'west' ? -1 : 1);
    for (const r of [[L.insert.to, ...L.route1], L.route2]) for (let i = 1; i < r.length; i++) assert.ok(Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]) < 24, `seed ${seed}: a jump in the route`); } assert.equal(Object.keys(seen).length, 4, JSON.stringify(seen)); assert.ok(Math.min(...Object.values(seen)) >= 4, JSON.stringify(seen)); }
});
