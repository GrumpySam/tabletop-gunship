import test from 'node:test'; import assert from 'node:assert/strict';
import { runPair, RELAYED, DIRECT } from '../tools/duo.mjs'; import { Sim, DT } from '../src/sim/sim.js'; import { Feed } from '../src/net/feed.js'; import { Mirror } from '../src/net/mirror.js'; import { Session, clean, mapMark, VERSION } from '../src/net/session.js';
import { TUNING } from '../src/tuning.js'; import { defaults } from '../src/options.js'; import { makeRng } from '../src/sim/rng.js'; import { Placement } from '../src/placement.js'; import * as THREE from '../vendor/three.module.js';
const totals = (s) => [s.outcome, s.stats.playerKills, s.stats.mateKills, s.alive.length].join(), dt = (n) => Math.round(n / DT);

test('two gunships by relay: both phones see the same mission, and both score', () => {
  let off = [], behind = 0; const r = runPair({ seed: 4, link: RELAYED, watch: (a, b) => { if (!b.ready || a.outcome) return; behind = Math.max(behind, a.time - b.time); for (const e of b.enemies) { const h = a.enemies.find((x) => x.id === e.id); if (h) off.push(Math.hypot(h.x - e.x, h.z - e.z)); } } });
  assert.equal(totals(r.sim), totals(r.mirror)); assert.ok(r.stats.playerKills > 15 && r.stats.mateKills > 15, `${r.stats.playerKills} and ${r.stats.mateKills}`); off.sort((a, b) => a - b);
  assert.ok(off[Math.floor(off.length * 0.95)] < 4, 'enemies are drawn close to where they are'); assert.ok(behind < 1, `at most ${behind.toFixed(2)} s behind`); assert.ok(r.rate[1] < 4000 && r.rate[0] < 1000, `${r.rate.map(Math.round)} bytes a second`); assert.ok(r.biggest < 1000);
});

test('two gunships survive a bad link: silences of two seconds and lost messages change nothing that counts', () => {
  const r = runPair({ seed: 6, link: { ...RELAYED, loss: 0.05, gaps: [[30, 2], [75, 2], [130, 1.5]] } }); assert.equal(totals(r.sim), totals(r.mirror)); assert.ok(r.stats.mateKills > 10);
  const props = (s) => s.level.props.filter((p) => p.down).length; assert.equal(props(r.sim), props(r.mirror));
});

test('the second gunship can drop out and come back, and the mission goes on', () => {
  const options = defaults(), sim = new Sim({ seed: 9, tuning: TUNING, options, crew: 2 }); let feed = new Feed(sim, 1), now = 0; const go = (n, m) => { for (let i = 0; i < n; i++) { now += DT; sim.step(null); feed.note(sim.drain()); m?.step(null); m?.drain(); if (m && i % 6 === 0) { m.take(feed.packet(now, {})); feed.take(m.packet(now)); } } };
  const first = new Mirror({ seed: 9, tuning: TUNING, options, join: 1, now: () => now }); go(dt(20), first); assert.ok(first.ready);
  sim.setCrew(1); assert.equal(sim.T.director.maxAlive, TUNING.director.maxAlive); feed.off = true; const p = sim.level.props.find((q) => q.kind === 'fence' && !q.down); p.down = true; go(dt(15));
  sim.setCrew(2); assert.equal(sim.T.director.maxAlive, TUNING.duo.director.maxAlive); feed = new Feed(sim, 2); const back = new Mirror({ seed: 9, tuning: TUNING, options, join: 2, now: () => now }); go(dt(5), back);
  assert.ok(back.ready); assert.equal(back.phase, sim.phase); assert.ok(sim.time - back.time < 0.5); assert.equal(back.level.props.filter((q) => q.down).length, sim.level.props.filter((q) => q.down).length, 'what was flattened meanwhile is flat here too');
});

test('broken-down cars, their explosions and the radar are the same on both phones, also for one that joins late', () => {
  const options = defaults(), sim = new Sim({ seed: 9, tuning: TUNING, options, crew: 2 }), heard = []; let now = 0; const ends = []; const add = (join) => { const feed = new Feed(sim, join), m = new Mirror({ seed: 9, tuning: TUNING, options, join, now: () => now }); ends.push([feed, m]); return m; };
  const go = (n) => { for (let i = 0; i < n; i++) { now += DT; for (const s of sim.squad) { s.alive = true; s.hp = 100; } sim.step(null); const out = sim.drain(); for (const [feed, m] of ends) { feed.note(out); m.step(null); for (const e of m.drain()) heard.push([m, e]); if (i % 6 === 0) { m.take(feed.packet(now, {})); feed.take(m.packet(now)); } } } };
  const a = add(1); while (sim.phase !== 'move1') go(1); for (const [dx, dz] of [[26, 0], [-26, 8]]) { sim.place('soft', sim.center.x + dx, sim.center.z + dz, 3); go(dt(1.5)); sim.hurtEnemy(sim.enemies.findLast((e) => e.type === 'soft' && e.hp > 0), 999, 'cannon', null, 0); go(dt(0.5)); } go(dt(1)); assert.equal(sim.hulks.length, 2);
  const same = (m) => { assert.equal(m.hulks.length, sim.hulks.length); for (const h of sim.hulks) { const o = m.hulks.find((x) => x.id === h.id); assert.ok(o && Math.hypot(o.x - h.x, o.z - h.z) < 1.5, 'in the same place'); assert.ok(!m.enemies.some((e) => e.id === h.id), 'and no longer an enemy'); } }; same(a); assert.equal(heard.filter(([m, e]) => m === a && e.type === 'broke').length, 2);
  const b = add(2); go(dt(3)); same(b); assert.equal(heard.filter(([m, e]) => m === b && e.type === 'broke').length, 0, 'old news is not played again');
  sim.hurtHulk(sim.hulks[0], 999, 'cannon', null, 0); go(dt(1.5)); assert.equal(sim.hulks.length, 1); same(a); same(b); for (const m of [a, b]) assert.equal(heard.filter(([n, e]) => n === m && e.type === 'kill' && e.hulk).length, 1);
  while (!sim.taken && sim.time < 400) go(6); go(dt(1.5)); assert.ok(a.taken && a.carrier && !a.detonated); while (!sim.detonated) go(6); go(dt(1.5)); for (const m of [a, b]) { assert.ok(m.detonated); assert.equal(heard.filter(([n, e]) => n === m && e.type === 'detonate').length, 1); }
});
test('nonsense from the other side is ignored', () => {
  const options = defaults(), sim = new Sim({ seed: 3, tuning: TUNING, options, crew: 2 }), feed = new Feed(sim, 1), m = new Mirror({ seed: 3, tuning: TUNING, options, join: 1, now: () => 0 }), rng = makeRng(5);
  for (let i = 0; i < 3000; i++) { const b = Uint8Array.from({ length: Math.floor(rng.next() * 60) }, () => Math.floor(rng.next() * 256)); if (b.length && i % 2) b[0] = i % 4 === 1 ? 2 : 3; assert.doesNotThrow(() => { feed.take(b); m.take(b); }); }
  for (let i = 0; i < 600; i++) { sim.step(null); m.step(null); } assert.ok([...sim.squad, ...sim.enemies].every((e) => Number.isFinite(e.x + e.z + e.hp)));
  const o = clean({ v: 1, role: 'boss', stage: 'x', area: { n: 'a', span: Infinity, x: 99, z: null }, game: { seed: -4, options: { mission: 'toString', nope: 1 } } }); assert.equal(o.role, 'guest'); assert.equal(o.area.x, 4); assert.equal(o.game.options.mission, defaults().mission); assert.equal('nope' in o.game.options, false);
});

test('two phones agree on a game, and notice when they cannot play together', async () => {
  const pair = (a, b) => { const ends = []; const link = (code, on) => { const l = { linked: false, direct: true, code, on, send: (d) => { const o = ends.find((e) => e !== l && !e.shut); o && setTimeout(() => o.on.message(d), 1); }, ping: async () => 5, close: async () => { l.shut = true; l.linked = false; const o = ends.find((e) => e !== l); if (o) { o.linked = false; o.on.leave(); } } }; ends.push(l); if (ends.length === 2) setTimeout(() => { for (const e of ends) e.linked = true; for (const e of ends) e.on.join(); }, 1); return l; }; return [new Session('1234', a, {}, link), new Session('1234', b, {}, link)]; };
  const wait = (n) => new Promise((r) => setTimeout(r, n)), all = []; try {
    const [h, g] = pair('host', 'guest'); all.push(h, g); await wait(30); assert.ok(h.here && g.here); assert.equal(h.clash, null); h.set({ stage: 'ready', area: { n: 3, span: 0.9, along: 0.1, out: -0.4, turn: 0, x: 0.9, z: 0.7, lift: 0.4 } }); await wait(20); assert.equal(g.you.area.n, 3); assert.equal(g.you.area.lift, 0.4);
    const [a, b] = pair('host', 'host'); all.push(a, b); await wait(30); assert.equal(a.clash, 'both created'); assert.equal(a.here, false); const [c, d] = pair('host', 'guest'); all.push(c, d); d.me.v = VERSION + 'x'; await wait(30); assert.equal(c.clash, 'versions'); await g.close(); await wait(20); assert.equal(h.here, false); assert.equal(h.drops, 1);
  } finally { await Promise.all(all.map((s) => s.close())); }
});

test('both phones build the same map', () => { const mark = (seed) => mapMark(new Sim({ seed, tuning: TUNING, options: defaults() }).level); assert.equal(mark(12), mark(12)); assert.notEqual(mark(12), mark(13)); });

test('two marked corners put the play area in the same place in the room, whichever way each phone started', () => {
  const put = () => { const p = new Placement(new THREE.Scene()), cam = { position: new THREE.Vector3(0, 1, 1) }; return { p, mark: (v) => { p.update(new THREE.Vector3(...v), cam); p.set(); } }; };
  const real = [[-0.5, 0, 0.35], [0.45, 0, 0.4], [0.4, 0, -0.5]], turn = 2.3, into = ([x, y, z]) => [Math.cos(turn) * x + Math.sin(turn) * z + 1.2, y - 1.3, -Math.sin(turn) * x + Math.cos(turn) * z - 0.6];
  const A = put(), B = put(); for (const c of real) A.mark(c); A.p.raise(0.45); const area = { n: 1, ...A.p.frame() }; B.p.match(area); for (const c of real.slice(0, 2)) B.mark(into(c));
  assert.equal(B.p.step, 'adjust'); assert.ok(Math.abs(B.p.misfit) < 1e-6); const a = into(A.p.group.position.toArray()), b = B.p.group.position.toArray(); assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6, `${a} and ${b}`); assert.ok(Math.abs(Math.sin(B.p.group.rotation.y - A.p.group.rotation.y - turn)) < 1e-6); assert.equal(B.p.lift, 0.45);
});
