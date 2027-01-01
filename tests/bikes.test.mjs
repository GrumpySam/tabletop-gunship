// Motorbikes in the canyon: two soldiers on each, one to four together, up the riverbed or along the clifftop.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults } from '../src/options.js'; import { LAND, isBlocked, heightAt } from '../src/sim/level.js';
import { sendBikes, pack, heads, isCar } from '../src/sim/bikes.js'; import { Feed } from '../src/net/feed.js'; import { Mirror } from '../src/net/mirror.js';
const start = (seed = 2, mission = 'canyon', tuning = TUNING) => new Sim({ seed, tuning, options: { ...defaults(), mission } });
// A squad on its way up the canyon that cannot be hurt, and nobody else about.
function ready(seed = 2) { const s = start(seed); run(s, 45); s.enemies = []; s.pending = []; s.convoy = []; s.parked = []; s.nextWave = 1e9; s.drain(); return s; }
function run(s, secs, each) { const out = []; for (let i = 0; i < secs * 60 && !s.outcome; i++) { for (const m of s.squad) m.hp = 100; s.step(null); const ev = s.drain(); out.push(...ev); if (each?.(ev)) break; } return out; }

test('bikes: only in the canyon, alone or up to four together, with two soldiers on each', () => {
  const s = start(1), n = [0, 0, 0, 0, 0]; for (let i = 0; i < 400; i++) n[pack(s)]++; assert.ok(n[0] === 0 && n.slice(1).every((k) => k > 25), `${n}`); assert.ok(n[1] > n[4]);
  const lots = new Set(); for (const seed of [1, 2, 3]) run(start(seed), 230, (ev) => { for (const e of ev) if (e.type === 'contact' && e.kind === 'bike') lots.add(e.n); }); assert.ok(lots.size >= 2 && [...lots].every((k) => k >= 1 && k <= 4), `${[...lots]}`);
  const v = start(3, 'boatIn'); let any = 0; run(v, 150, (ev) => { any += v.enemies.filter((e) => e.type === 'bike').length + ev.filter((e) => e.kind === 'bike').length; }); assert.equal(any, 0);
  assert.equal(heads([{ type: 'bike' }, { type: 'soldier' }]), 3); assert.ok(!isCar({ type: 'bike' }) && isCar({ type: 'soft' }));
});
test('bikes: up the riverbed they stop near the squad, and both riders get off and fight', () => {
  const away = []; let lots = 0; for (const seed of [2, 3, 4, 5]) {
    const s = ready(seed), before = s.stats.kills.bike, n = sendBikes(s, 4, false); assert.equal(n, 4); lots++; let fast = 0;
    run(s, 40, (ev) => { for (const e of s.enemies) if (e.type === 'bike') { fast = Math.max(fast, e.v); assert.ok(!isBlocked(s.level, e.x, e.z), 'never inside a wall'); } for (const e of ev) if (e.type === 'parked') away.push(Math.hypot(e.x - s.center.x, e.z - s.center.z)); return !s.convoy.length && !s.enemies.some((e) => e.type === 'bike'); });
    assert.ok(fast > 12, `they ride fast, ${fast}`); assert.equal(s.parked.length + s.stats.kills.bike - before, 4); assert.ok(s.enemies.every((e) => e.type === 'soldier'));
  }
  away.sort((a, b) => a - b); console.log('riders get off', away.map(Math.round).join(' '), 'm away'); assert.ok(away.length >= lots * 2.5, 'most get through a squad on its own'); assert.ok(away[away.length >> 1] < 52, 'close'); assert.ok(away[0] > 15, 'but not on top of them');
});
test('bikes: along the clifftop they stop short of the edge, and the riders fire down from it', () => {
  let done = 0; for (const seed of [2, 3, 4, 5, 6]) {
    const s = ready(seed); let n = 0; for (let i = 0; i < 60 && !(n = sendBikes(s, 3, true)); i++) run(s, 3); if (!n) continue; const before = s.stats.kills.soldier; // on the way, at the first place with a cliff edge to ride to
    run(s, 45, () => { for (const e of s.enemies) if (e.type === 'bike') assert.ok(LAND.top(e.x, e.z), 'never over the edge'); return !s.convoy.length && !s.enemies.some((e) => e.type === 'bike'); });
    const up = s.enemies.filter((e) => e.rim); assert.equal(up.length + s.stats.kills.soldier - before, n * 2); let shots = 0; const reach = new Set(); run(s, 14, (ev) => { shots += ev.filter((e) => e.type === 'tracer' && e.side === 'soldier').length; for (const e of s.enemies) if (e.rim && Math.hypot(e.rim[0] - e.x, e.rim[1] - e.z) < 3) reach.add(e.id); }); assert.ok(reach.size >= up.length / 2 && shots > 0, `${reach.size} of ${up.length} at the edge, ${shots} shots`); done++;
  } assert.ok(done >= 3, `${done} lots`);
});
test('bikes: shot from under them, the riders die or get up again, and nobody is lost or counted twice', () => {
  let dead = 0, up = 0; for (const [weapon, seed] of [...'abcdefghijklmnop'].map((_, i) => [i % 2 ? 'rockets' : 'cannon', i + 1])) {
    const s = ready(seed); sendBikes(s, 2, false); run(s, 20, () => s.enemies.filter((e) => e.type === 'bike').length === 2 && s.enemies.every((e) => s.inView(e.x, e.z)));
    const e = s.enemies.find((o) => o.type === 'bike'), before = { ...s.stats.kills }; if (!e) continue; s.hurtEnemy(e, 200, weapon, { x: e.x + 1, z: e.z }, 0); s.hurtEnemy(e, 200, weapon, { x: e.x + 1, z: e.z }, 0); s.step(null); const ev = s.drain().filter((o) => o.type === 'kill'), thrown = s.enemies.filter((o) => o.dazed);
    const fell = s.stats.kills.soldier - before.soldier; assert.equal(s.stats.kills.bike, before.bike + 1); assert.equal(fell + thrown.length, 2); assert.equal(ev.filter((o) => o.kind === 'soldier').length, fell); assert.ok(!s.enemies.includes(e)); dead += fell; up += thrown.length;
    if (thrown[0]) { const at = [thrown[0].x, thrown[0].z]; run(s, 0.5); assert.deepEqual([thrown[0].x, thrown[0].z], at, 'dazed'); run(s, 6); assert.ok(thrown[0].hp <= 0 || thrown[0].dazed < s.time && (thrown[0].x !== at[0] || thrown[0].engaged), 'and up again'); }
  } console.log('shot off', { dead, up }); assert.ok(dead > up && up > 0);
});
test('bikes: a parked bike can be knocked over and is not a kill; the squad keeps its rockets for vehicles', () => {
  const s = ready(4); sendBikes(s, 4, false); const ev = run(s, 40, () => s.parked.length > 0); assert.ok(!ev.some((e) => e.type === 'rpg')); const p = s.parked[0], n = s.stats.kills.bike, left = s.parked.length;
  const y = heightAt(p.x, p.z); s.enemies = []; s.launch('rockets', { x: p.x, y: y + 200, z: p.z }, { x: p.x + 1, y, z: p.z }, null, 0); const after = run(s, 4); assert.ok(after.some((e) => e.type === 'kill' && e.kind === 'bike' && e.hulk)); assert.equal(s.stats.kills.bike, n); assert.ok(s.parked.length < left);
});
test('bikes: a second phone sees them ride, stop and crash in the same places', () => {
  const s = ready(5); let now = 0; const feed = new Feed(s, 1), far = new Mirror({ seed: 5, tuning: TUNING, options: { ...defaults(), mission: 'canyon' }, join: 1, now: () => now }); let off = 0, both = 0, seats = 0, calls = [], down = 0;
  sendBikes(s, 4, false); for (let i = 0; i < 60 * 40; i++) {
    for (const m of s.squad) m.hp = 1e5; now += 1 / 60; if (i === 60 * 9) { const e = s.enemies.find((o) => o.type === 'bike'); if (e) s.hurtEnemy(e, 200, 'cannon', { x: e.x + 1, z: e.z }, 0); } s.step(null); feed.note(s.drain()); if (i % 6 === 0) assert.ok(far.take(feed.packet(now))); far.step(null);
    for (const e of far.drain()) { if (e.type === 'contact' && e.kind === 'bike') calls.push(e.n); if (e.type === 'kill' && e.kind === 'bike') down++; }
    for (const e of far.enemies) { if (e.type === 'bike') { const o = s.enemies.find((q) => q.id === e.id); if (o) { both++; off = Math.max(off, Math.hypot(o.x - e.x, o.z - e.z)); } } if (e.seat !== undefined) seats = Math.max(seats, far.enemies.filter((q) => q.seat !== undefined).length); }
  }
  console.log('second phone', { off: +off.toFixed(1), both, seats, calls, down, parked: [s.parked.length, far.parked.length] }); assert.deepEqual(calls.slice(0, 1), [4]); assert.ok(both > 200 && off < 8); assert.ok(seats >= 2); assert.equal(far.parked.length, s.parked.length); assert.equal(down, s.stats.kills.bike);
  for (const p of s.parked) assert.ok(far.parked.some((q) => q.id === p.id && Math.hypot(p.x - q.x, p.z - q.z) < 0.2));
});
