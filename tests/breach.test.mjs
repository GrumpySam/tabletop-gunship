// The canyon's zigzag, the trap between two falling cliffs and the way out of it, snipers and charges on the rim, and the armoured 4x4. And the landing places of both maps.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults } from '../src/options.js'; import { makeLevel, MISSIONS, isBlocked, heightAt, LAND, ROADS, SPOTS, cellOf } from '../src/sim/level.js';
import { makeRng } from '../src/sim/rng.js'; import { nearSeg } from '../src/sim/shapes.js'; import { rig, target } from '../src/sim/rocks.js'; import { stand } from '../src/sim/works.js'; import { SLOTS, standard, equip } from '../src/arsenal.js'; import { Feed } from '../src/net/feed.js'; import { Mirror } from '../src/net/mirror.js';
const start = (seed = 2, mission = 'canyon') => new Sim({ seed, tuning: TUNING, options: { ...defaults(), mission } });
const safe = (s) => { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.pain = 0; };
const quiet = (s) => { s.enemies = s.enemies.filter((e) => e.sap !== undefined || e.leaving); s.nextWave = 1e9; s.pending = []; s.convoy = []; }; // nobody about but men who plant charges
// What the player does: shoots at what the squad needs destroyed, after looking at it for a moment.
const shoot = (s, n = 4) => { const e = s.works[0]; if (e && s.phaseTime > 3) s.hurtWork(e, n); };
function run(s, secs, until, alone = false, help = true) { const out = []; for (let i = 0; i < secs * 60 && !s.outcome; i++) { safe(s); if (alone) quiet(s); if (help) shoot(s); s.step(null); const ev = s.drain(); out.push(...ev); if (until?.(ev)) break; } return out; }

test('canyon: the way in winds through compounds on both sides of the road', () => {
  const L = makeLevel('canyon', 3), road = ROADS[0]; let turns = 0, was = 0, far = 0;
  for (const [x, z] of L.route1) { let best = Infinity, side = 0; for (let k = 1; k < road.length; k++) { const [ax, az] = road[k - 1], [bx, bz] = road[k], [d] = nearSeg(x, z, road[k - 1], road[k]); if (d < best) { best = d; side = Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax)); } } far = Math.max(far, best); if (best > 7 && side !== was) { turns++; was = side; } }
  assert.ok(turns >= 3, `${turns} sides`); assert.ok(far > 11, `${far.toFixed(1)} m off the road`);
});
// Everywhere a man on foot can get to from where the squad is.
function around(s) { const M = LAND.MAP, seen = new Set(), at = (x, z) => seen.has(cellOf(x, z)), todo = [cellOf(s.center.x, s.center.z)]; seen.add(todo[0]); while (todo.length) { const c = todo.pop(), i = c % M.w; for (const o of [c - 1, c + 1, c - M.w, c + M.w]) if (o >= 0 && o < s.level.block.length && Math.abs(o % M.w - i) < 2 && !seen.has(o) && !s.level.block[o]) { seen.add(o); todo.push(o); } } return at; }
test('canyon: on the way out the cliffs come down ahead of the squad and behind it, and shut it in on both sides', () => {
  for (const seed of [1, 3, 6]) {
    const s = start(seed), [a, b] = s.level.falls, L = s.level; let ev = run(s, 500, (e) => e.some((o) => o.type === 'trap'), true, false); assert.ok(ev.some((o) => o.type === 'taken'), 'only after the prisoners are out'); assert.equal(s.works.length, 0, 'nothing to destroy first'); const c = { ...s.center };
    { const go = around(s); assert.ok(go(...L.route1[0]) && go(...L.exfil.to), 'open both ways before'); } const flat = [a, b].map((f) => heightAt(f.x, f.z));
    ev = run(s, 60, (e) => e.some((o) => o.type === 'ask'), true, false); assert.deepEqual(ev.filter((o) => o.type === 'fall').map((o) => [o.id, o.big]), [[0, true], [1, true]], 'first ahead, then behind'); [a, b].forEach((f, i) => assert.ok(heightAt(f.x, f.z) > flat[i] + 5, 'a heap of rock, ' + (heightAt(f.x, f.z) - flat[i])));
    const dx = a.x - c.x, dz = a.z - c.z; assert.ok(dx * (b.x - c.x) + dz * (b.z - c.z) < 0, 'one on each side of them'); for (const f of [a, b]) assert.ok(Math.hypot(f.x - c.x, f.z - c.z) < 75, 'near enough to see'); for (const m of s.squad) assert.ok(!isBlocked(L, m.x, m.z), 'nobody is under it');
    { const go = around(s); assert.ok(!go(...L.route1[0]), 'no way back'); assert.ok(!go(...L.exfil.to), 'no way on'); } run(s, 30, (e) => e.some((o) => o.type === 'breach'), true); assert.ok(around(s)(...L.exfil.to), 'out through the compound');
  }
});
test('canyon: every weapon can break the wall by itself', () => {
  const s = start(1); run(s, 500, (e) => e.some((o) => o.type === 'ask'), true, false); const said = [];
  for (const [slot, { key, weapons }] of Object.entries(SLOTS)) for (const id of Object.keys(weapons)) {
    const W = s.T.weapons[key] = equip(TUNING, { ...standard(), [slot]: id }).weapons[key]; Object.assign(s.weapons[key], { cool: 0, heat: 0, locked: false, ammo: W.mag ?? Infinity, reload: 0, loaded: 0, charge: 0 }); s.shots = []; s.through = false; s.stage = 'ask'; s.works = []; const e = stand(s), o = { x: s.center.x + 30, y: 200, z: s.center.z + 160 }; let secs = 0;
    for (; e.hp > 0 && secs < 60; secs += 1 / 60) { safe(s); quiet(s); const d = { x: e.x - o.x, y: heightAt(e.x, e.z) + 2 - o.y, z: e.z - o.z }, l = Math.hypot(d.x, d.y, d.z); s.stage = 'ask'; s.player({ origin: o, dir: { x: d.x / l, y: d.y / l, z: d.z / l }, trigger: secs * 60 % 130 < 112, weapon: key }, 1 / 60); s.flyShots(1 / 60); s.time += 1 / 60; s.drain(); }
    said.push(`${id} ${secs.toFixed(0)} s`); assert.ok(secs < 24, `${id}: ${secs} s`); assert.ok(secs > 0.3, `${id}: ${secs}`);
  } console.log(said.join(', '));
});
test('canyon: shut in, the squad asks for a hole in the compound wall, waits for it, and gets home through it', () => {
  for (const seed of [1, 4]) {
    const s = start(seed), B = s.level.breach, shut = (way) => way.some(([x, z], k) => k && [0.2, 0.4, 0.6, 0.8, 1].some((t) => isBlocked(s.level, way[k - 1][0] + (x - way[k - 1][0]) * t, way[k - 1][1] + (z - way[k - 1][1]) * t)));
    assert.ok(!shut(s.level.route2), 'open before'); assert.ok(shut(B.path), 'the compound is shut before');
    let ev = run(s, 500, (e) => e.some((o) => o.type === 'ask'), true); assert.equal(s.phase, 'breach'); assert.ok(shut(s.level.route2), 'the road is gone'); assert.ok(shut(B.path), 'still a wall in the way');
    run(s, 60, null, true, false); assert.equal(s.stage, 'ask', 'the squad waits for the gunship'); assert.ok(shut(B.path));
    for (const m of s.squad) assert.ok(Math.hypot(m.x - B.wall[0], m.z - B.wall[1]) > 8, 'nobody stands next to it'); ev = run(s, 20, (e) => e.some((o) => o.type === 'breach'), true); assert.ok(ev.some((o) => o.type === 'breach')); assert.ok(!shut(B.path), 'a way through'); run(s, 300, null, true); assert.equal(s.outcome, 'won');
  }
});
// Sends one sniper up on the rim at the first place where one can stand, and waits until they have the squad pinned down.
function sniped(seed) {
  const s = start(seed); run(s, 30, () => s.phase === 'move1' && s.phaseTime > 4, true); for (const m of s.squad) m.rpgAt = 1e9; const alone = () => { s.enemies = s.enemies.filter((e) => e.rim && !e.leaving); s.nextWave = 1e9; s.pending = []; s.convoy = []; s.smokeAt = 1e9; for (const e of s.enemies) e.hp = 1e6; };
  for (let i = 0; i < 60 * 150 && s.marching; i++) { alone(); if (!s.enemies.length && i % 120 === 0) s.manRim(1); safe(s); s.step(null); const ev = s.drain(); if (ev.some((e) => e.type === 'sniper')) return { s, e: s.pinner, alone }; } return null;
}
test('canyon: a sniper on the cliff pins the squad down until somebody takes them out', () => {
  let done = 0; for (const seed of [1, 2, 3, 4]) {
    const o = sniped(seed); if (!o) continue; done++; const { s, e, alone } = o; assert.ok(e.rim && LAND.top(e.x, e.z), 'up on the cliff'); let held = 0, n = 0, far = 0, was = { ...s.center }, near = 0;
    for (let i = 0; i < 60 * 12; i++) { alone(); safe(s); s.step(null); s.drain(); n++; if (s.pinner) held++; far += Math.hypot(s.center.x - was.x, s.center.z - was.z); was = { ...s.center }; if (i === 300) near = s.alive.filter((m) => s.behind(m, e) < 1).length; }
    assert.ok(far / 12 < 1.3, `they hardly get on: ${(far / 12).toFixed(2)} m/s`); assert.ok(held / n > 0.5, `pinned ${held / n}`); e.hp = 1; s.hurtEnemy(e, 1e7, 'cannon', { x: e.x, z: e.z }); s.enemies = []; const ev = run(s, 1, null, true); if (held === n) assert.ok(ev.some((q) => q.type === 'unpinned' && q.dead)); assert.equal(s.pinner, null); let x = { ...s.center }, go = 0; run(s, 8, () => { go += Math.hypot(s.center.x - x.x, s.center.z - x.z); x = { ...s.center }; return false; }, true); assert.ok(go / 8 > 2, `and off again: ${(go / 8).toFixed(2)} m/s`); if (near) assert.ok(near >= 1);
  } assert.ok(done >= 3, `${done} of 4`);
  const N = TUNING.sniper, R = TUNING.enemies.soldier; assert.ok(N.damage * N.accuracy / N.interval <= R.damage * R.accuracy / R.interval, 'no more harm than a rifleman');
});
test('canyon: nobody is pinned down while holding a position, and the marker stays on one sniper', () => {
  const o = sniped(2) ?? sniped(3), { s, e, alone } = o; for (let i = 0; i < 300 && !(s.enemies.length > 1); i++) { s.manRim(1); alone(); safe(s); s.step(null); s.drain(); } for (let i = 0; i < 600; i++) { alone(); safe(s); s.step(null); if (s.pinner && e.hp > 0 && s.time - e.shotAt < 3) assert.equal(s.pinner, e); } s.phase = 'hold'; assert.equal(s.pinner, null);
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
  const at = () => { let n = 0; for (const f of LAND.falls) for (let i = -2; i <= 2; i++) n += heightAt(f.x + i * 3, f.z - i * 3); return n; }; makeLevel('canyon', 1); const was = at(), s = start(1); run(s, 500, (e) => e.some((o) => o.type === 'ask'), true); assert.ok(at() > was + 5); makeLevel('canyon', 7); assert.ok(Math.abs(at() - was) < 1e-3);
});
test('canyon: no tanks. An armoured 4x4 drives like a car, fires bursts, and the gun can stop it', () => {
  const c = start(2), v = start(2, 'boatIn'); assert.ok(c.T.enemies.armour.turn && c.T.enemies.armour.burst); assert.equal(v.T.enemies.armour.hp, 600); assert.equal(v.T.weapons.cannon.vs.armour, 0); assert.ok(c.T.weapons.cannon.vs.armour > 0); assert.equal(TUNING.enemies.armour.hp, 600);
  const time = (s, type) => { s.enemies = []; s.place(type, s.center.x + 20, s.center.z, 0); const e = s.enemies[0], W = s.T.weapons.cannon; let n = 0; while (e.hp > 0 && n < 500) { s.hurtEnemy(e, W.damage * W.vs[type], 'cannon', { x: e.x, z: e.z }); n++; } return n; };
  run(c, 30); run(v, 30); const car = time(c, 'soft'), truck = time(c, 'armour'), tank = time(v, 'armour'); console.log('hits to stop: car', car, 'armoured 4x4', truck, 'tank', tank); assert.ok(truck > car * 1.3 && truck < 150); assert.equal(tank, 500);
  let shots = 0, tight = 0; for (const seed of [3, 4]) { const s = start(seed); let was = -9; run(s, 330, (ev) => { for (const e of ev) if (e.type === 'tracer' && e.side === 'armour') { assert.equal(e.gun, 'hmg'); shots++; if (s.time - was < 0.3) tight++; was = s.time; } for (const e of ev) assert.ok(e.weapon !== 'shell', 'no tank shells'); }); } assert.ok(shots > 10 && tight > shots * 0.5, `${shots} rounds, ${tight} close together`);
});
test('canyon: a second phone sees the trap, the rocks and the wall, and can open it, also when it joins late', () => {
  const s = start(4); let now = 0, late = null, again = null; const feed = new Feed(s, 1), join = (n = 1) => new Mirror({ seed: 4, tuning: TUNING, options: { ...defaults(), mission: 'canyon' }, join: n, now: () => now }), far = join(), saw = new Set(); let off = 0, orders = 0;
  for (let i = 0; !s.outcome && i < 60 * 500 && !(s.through && s.phase === 'move2' && s.phaseTime > 6); i++) {
    safe(s); quiet(s); now += 1 / 60;
    // The second phone alone shoots at what has to go, with missiles.
    const e = far.works[0], o = e && { x: s.center.x + 40, y: 190, z: s.center.z + 150 }, T = e && { x: e.x - o.x, y: heightAt(e.x, e.z) + 2 - o.y, z: e.z - o.z }, l = e && Math.hypot(T.x, T.y, T.z), input = e && s.phaseTime > 4 ? { origin: o, dir: { x: T.x / l, y: T.y / l, z: T.z / l }, trigger: i % 90 < 5, weapon: 'atgm' } : null; if (input?.trigger) orders++;
    s.step(null); const ev = s.drain(); feed.note(ev); again?.note(ev); if (i % 6 === 0) { assert.ok(far.take(feed.packet(now))); if (late) assert.ok(late.take(again.packet(now))); } far.step(input); if (i % 6 === 3) feed.take(far.packet(now)); for (const e of far.drain()) saw.add(e.type); late?.step(null); late?.drain();
    if (s.through && !late) { again = new Feed(s, 2); late = join(2); } if (s.works[0] && far.works[0]?.type === s.works[0].type && i % 90 === 89) off = Math.max(off, Math.abs(far.progress - s.progress));
  }
  for (const k of ['trap', 'fall', 'ask', 'breach']) assert.ok(saw.has(k), k); assert.ok(orders > 0); assert.ok(off < 0.1, `damage shown ${off}`); assert.equal(far.works.length, 0); const same = (m, who) => { assert.equal(m.phase, s.phase, who); assert.ok(m.through, `${who}: open`); assert.deepEqual([...m.fell.keys()].sort(), [...s.fell.keys()].sort(), who); let d = 0; for (let c = 0; c < s.level.block.length; c++) d += m.level.block[c] !== s.level.block[c]; assert.ok(d < 12, `${who}: ${d} cells differ`); }; same(far, 'there all along'); same(late, 'joined late');
});
test('canyon: a second phone sees who pins the squad down, and for how long', () => {
  const o = sniped(1) ?? sniped(3), { s, alone } = o; let now = 0, both = 0, one = 0; const feed = new Feed(s, 1), far = new Mirror({ seed: s.seed, tuning: TUNING, options: { ...defaults(), mission: 'canyon' }, join: 1, now: () => now }), saw = new Set();
  for (let i = 0; i < 60 * 20; i++) { alone(); if (i === 900) { const e = s.pinner ?? s.enemies[0]; e.hp = 1; s.hurtEnemy(e, 1e7, 'cannon', { x: e.x, z: e.z }); s.enemies = []; } safe(s); now += 1 / 60; s.step(null); feed.note(s.drain()); if (i % 6 === 0) assert.ok(far.take(feed.packet(now))); far.step(null); for (const e of far.drain()) saw.add(e.type); if (i > 120 && i < 880 && s.pinner) far.pinner && far.pinner.id === s.pinner.id ? both++ : one++; }
  assert.ok(saw.has('sniper') && saw.has('unpinned')); assert.ok(both > one * 5, `${both} against ${one}`); assert.equal(far.pinner, null);
});
test('canyon: two places to land and two to be picked up, every pair of them used, with a clear way and a clear flight', () => {
  const seen = {}; for (let seed = 1; seed <= 40; seed++) {
    const key = MISSIONS.canyon.deal(makeRng(seed * 131 + 7)).sides.join('>'); seen[key] = (seen[key] ?? 0) + 1; if (seen[key] > 1) continue; const L = makeLevel('canyon', seed); assert.equal(L.sides.join('>'), key);
    for (const r of [[L.insert.to, ...L.route1], L.route2, L.breach.path]) for (let i = 1; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); assert.ok(d < 30, `${key}: a jump of ${d.toFixed(0)} m`); if (r !== L.breach.path) for (let t = 0; t <= 1; t += 0.25) { const x = r[i - 1][0] + (r[i][0] - r[i - 1][0]) * t, z = r[i - 1][1] + (r[i][1] - r[i - 1][1]) * t; if (r[i] !== L.route2.at(-1)) assert.ok(!isBlocked(L, x, z), `${key}: shut at ${x.toFixed(0)}, ${z.toFixed(0)}`); } }
    for (const k of ['insert', 'exfil']) { const s = start(seed), o = L[k]; let low = Infinity; for (let i = 0; i <= 600; i++) { const q = i / 600; s.arrive(o, q * q * (3 - 2 * q)); const t = s.transport, y = heightAt(t.x, t.z) + t.y; if (Math.hypot(t.x - o.to[0], t.z - o.to[1]) > 12) for (let a = 0; a < 6.28; a += 0.5) low = Math.min(low, y - heightAt(t.x + Math.sin(a) * 7, t.z + Math.cos(a) * 7)); } assert.ok(low > 3, `${key} ${k}: ${low.toFixed(1)} m above the rock`); }
  } assert.equal(Object.keys(seen).length, 4, JSON.stringify(seen)); assert.ok(Math.min(...Object.values(seen)) >= 4, JSON.stringify(seen));
});
test('village: the boat has two places on the beach and the helicopter two on the hill, all of them used and none in the way', () => {
  for (const mission of ['boatIn', 'heloIn']) { const seen = {}; for (let seed = 1; seed <= 40; seed++) { const key = MISSIONS[mission].deal(makeRng(seed * 131 + 7)).sides.join('>'); seen[key] = (seen[key] ?? 0) + 1; if (seen[key] > 1) continue; const L = makeLevel(mission, seed); assert.equal(L.sides.join('>'), key); for (const t of [L.insert, L.exfil]) assert.ok(SPOTS[t.kind].some(([x]) => x === t.to[0])); assert.equal(Math.sign(L.insert.to[0]), L.sides[0] === 'west' ? -1 : 1); assert.equal(Math.sign(L.exfil.to[0]), L.sides[1] === 'west' ? -1 : 1);
    for (const r of [[L.insert.to, ...L.route1], L.route2]) for (let i = 1; i < r.length; i++) assert.ok(Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]) < 24, `seed ${seed}: a jump in the route`); } assert.equal(Object.keys(seen).length, 4, JSON.stringify(seen)); assert.ok(Math.min(...Object.values(seen)) >= 4, JSON.stringify(seen)); }
});
