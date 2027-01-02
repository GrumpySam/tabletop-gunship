import test from 'node:test'; import assert from 'node:assert/strict';
import { runMission } from '../tools/run.mjs'; import { Sim } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults } from '../src/options.js'; import { makeLevel, isBlocked, heightAt, LAND, PEAK, ROADS } from '../src/sim/level.js';
import { Feed } from '../src/net/feed.js'; import { Mirror } from '../src/net/mirror.js';
const start = (seed = 2) => new Sim({ seed, tuning: TUNING, options: { ...defaults(), mission: 'canyon' } });
// Plays without anyone getting hurt until the prisoners are out.
// Does what only the gunship can do: breaks the wall once the squad has had a moment to ask for it, and shoots a sniper who has kept the squad down for a while.
const help = (s) => { if (s.works[0] && s.phaseTime > 3) s.hurtWork(s.works[0], 4); const e = s.pinner; if (e && s.time - (e.seenAt ?? 0) > 10) s.hurtEnemy(e, 999, 'cannon', { x: e.x, z: e.z }); };
const freed = (seed) => { const s = start(seed); while (s.freed.length < 4) { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.pain = 0; s.step(null); s.drain(); } return s; };

test('canyon: the squad can walk the whole way, always at the bottom between the walls', () => {
  for (let seed = 1; seed <= 6; seed++) { const L = makeLevel('canyon', seed), B = L.breach; for (const way of [[L.insert.to, ...L.route1, ...L.route2], B.path]) for (let i = 1; i < way.length; i++) for (let t = 0; t <= 1; t += 0.25) { const x = way[i - 1][0] + (way[i][0] - way[i - 1][0]) * t, z = way[i - 1][1] + (way[i][1] - way[i - 1][1]) * t; assert.ok(!isBlocked(L, x, z) || way === B.path && Math.hypot(x - B.wall[0], z - B.wall[1]) < 9, `seed ${seed}: blocked at ${x.toFixed(0)}, ${z.toFixed(0)}`); assert.ok(heightAt(x, z) < 14, 'on the floor'); } }
});
test('canyon: the walls hide the floor from low down at the side, and leave it open from above and along the canyon', () => {
  const s = start(); let side = 0, along = 0, above = 0, n = 0; const way = ROADS[0]; // the riverbed's own track, evenly spaced
  for (let i = 12; i < way.length - 12; i += 5) { const [x, z] = way[i], a = Math.atan2(way[i + 5][0] - way[i - 5][0], way[i + 5][1] - way[i - 5][1]), from = (turn, up) => { const d = 150; return s.visible({ x: x + Math.sin(a + turn) * Math.cos(up) * d, y: heightAt(x, z) + Math.sin(up) * d, z: z + Math.cos(a + turn) * Math.cos(up) * d }, { x, z }); };
    n++; for (const t of [Math.PI / 2, -Math.PI / 2]) side += from(t, 0.3) / 2; along += from(0, 0.75) || from(Math.PI, 0.75); above += from(0, 1.4); }
  console.log('seen from the side', side / n, 'along', along / n, 'above', above / n); assert.ok(side / n < 0.45, `side ${side / n}`); assert.ok(along / n > 0.7, `along ${along / n}`); assert.ok(above / n > 0.95, `above ${above / n}`);
});
test('canyon: both pickups are in the open, and the squad there can be seen from every side, also by a player who sits', () => {
  const seen = new Set(); for (let seed = 1; seed <= 12 && seen.size < 2; seed++) {
    const s = start(seed), end = s.level.sides[1]; if (seen.has(end)) continue; seen.add(end); const [x, z] = s.level.route2.at(-1), k = TUNING.scale.span, pond = Math.min(...s.level.ponds.map((p) => Math.hypot(p.x - x, p.z - z) - p.r)); assert.ok(pond > 6 && pond < 60, `${end}: water ${pond.toFixed(0)} m away`); assert.ok(s.level.wet(x, z) > 2, 'dry feet');
    for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832; let n = 0; for (let j = 0; j < 9; j++) { const q = { x: x + Math.sin(j * 0.7) * (j ? 7 : 0), z: z + Math.cos(j * 0.7) * (j ? 7 : 0) }; n += s.visible({ x: x + Math.sin(a) * 1.55 * k, y: 1.08 * k, z: z + Math.cos(a) * 1.55 * k }, q); } assert.ok(n >= 6, `${end} from ${Math.round(a * 57.3)}: ${n} of 9 places`); }
  } assert.equal(seen.size, 2);
});
test('canyon: all four prisoners come out, follow, and board with the squad', () => {
  const s = freed(2); assert.equal(s.freed.filter((p) => p.alive).length, 4); while (!s.outcome && s.time < 900) { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } help(s); s.step(null); s.drain(); for (const p of s.freed) if (p.alive && !p.aboard && s.phase === 'move2' && s.phaseTime > 25) assert.ok(Math.hypot(p.x - s.center.x, p.z - s.center.z) < 40, 'nobody is left behind'); }
  assert.equal(s.outcome, 'won'); assert.ok(s.freed.every((p) => p.alive && p.aboard));
});
test('canyon: only your own fire hurts the prisoners, and losing them all loses the mission', () => {
  const s = freed(3), kill = (p) => { for (let i = 0; i < 60 && p.alive; i++) s.hurtPrisoner(p, 20); }; kill(s.freed[0]); s.step(null); assert.equal(s.outcome, null); assert.equal(s.drain().filter((e) => e.type === 'down' && e.id === s.freed[0].id).length, 1); for (const p of s.freed) kill(p); s.step(null); assert.equal(s.outcome, 'lost'); assert.equal(s.why, 'prisoners');
});
test('canyon: shooters turn up on the rim, high above the squad, and are announced', () => {
  let men = 0, told = 0; for (let seed = 1; seed <= 6; seed++) { const s = start(seed); while (!s.outcome && s.time < 260) { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.pain = 0; s.step(null); for (const e of s.drain()) if (e.type === 'contact' && e.rim) told++; for (const e of s.enemies) if (e.rim && !e.counted) { e.counted = true; men++; } } }
  assert.ok(men > 5 && told > 2, `${men} men, told ${told} times`);
});
test('canyon: a helped squad wins', () => { let won = 0; for (const seed of [1, 2, 3, 4]) won += runMission({ seed, policy: 'mixed', options: { mission: 'canyon' } }).won ? 1 : 0; assert.ok(won >= 3, `${won} of 4`); });
test('canyon: a village started afterwards is a village again', () => { makeLevel('canyon', 1); const peak = PEAK, a = makeLevel('boatIn', 5); assert.equal(LAND.name, 'village'); assert.ok(PEAK < peak); makeLevel('canyon', 2); const b = makeLevel('boatIn', 5); assert.deepEqual(a.props.map((p) => [p.kind, p.x, p.z]), b.props.map((p) => [p.kind, p.x, p.z])); });
test('canyon: a second phone sees the prisoners and the helicopter where they are', () => {
  const s = freed(2); let now = 0; const feed = new Feed(s, 1), far = new Mirror({ seed: 2, tuning: TUNING, options: { ...defaults(), mission: 'canyon' }, join: 1, now: () => now });
  let off = 0, seen = 0, high = 0; for (let i = 0; !s.outcome && i < 60 * 600; i++) { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } now += 1 / 60; help(s); s.step(null); feed.note(s.drain()); if (i % 6 === 0) assert.ok(far.take(feed.packet(now)), 'the message makes sense'); far.step(null); far.drain(); if (i > 120) { seen = Math.max(seen, far.freed.length); s.freed.forEach((p, k) => { const q = far.freed[k]; if (q && !p.aboard && !q.aboard) off = Math.max(off, Math.hypot(p.x - q.x, p.z - q.z)); }); if (s.transport.visible && far.transport.visible && s.phase === 'hold') high = Math.max(high, Math.abs(heightAt(s.transport.x, s.transport.z) + s.transport.y - heightAt(far.transport.x, far.transport.z) - far.transport.y)); } }
  console.log('second phone', { off, seen, high }); assert.equal(seen, 4); assert.ok(off < 6, `prisoners ${off} m off`); assert.ok(high < 14, `helicopter ${high} m off`);
});
