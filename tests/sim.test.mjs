import test from 'node:test'; import assert from 'node:assert/strict';
import { runMission } from '../tools/run.mjs'; import { Sim, DT, halfExtents } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults, sanitise } from '../src/options.js'; import { MISSIONS, makeLevel, isBlocked, canSee, heightAt, toWorld } from '../src/sim/level.js';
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
test('friendly fire follows the setting', () => { const hurt = (friendly) => { const s = fresh({ friendly }), m = s.squad[0]; for (let i = 0; i < 40; i++) s.step(down(s, m.x, m.z, 'cannon')); return 100 - m.hp; }; assert.equal(hurt('off'), 0); assert.ok(hurt('reduced') > 0 && hurt('full') > hurt('reduced')); });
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
  const L = makeLevel('boatIn', 7), near = L.buildings.filter((b) => Math.abs(b.x) < 200 && b.z > -300); assert.ok(near.length > 40);
  for (const b of near) assert.equal(canSee(L, ...toWorld(b, -b.hw - 4, 0), ...toWorld(b, b.hw + 4, 0)), false, `sees through ${b.x},${b.z}`);
  const f = fresh(); f.level.buildings = [{ x: f.center.x + 20, z: f.center.z, hw: 6, hd: 6, y0: 0, y1: 30 }];
  const p = f.raycast({ x: f.center.x + 20, y: 60, z: f.center.z }, { x: 0, y: -1, z: 0 }); assert.ok(Math.abs(p.y - 30) < 0.01, 'rounds stop on the roof');
});
test('the ground undulates and drops to the shore', () => { const hs = []; for (let x = -100; x <= 100; x += 10) for (let z = -120; z <= 40; z += 10) hs.push(heightAt(x, z)); assert.ok(Math.max(...hs) - Math.min(...hs) > 5); assert.ok(heightAt(0, 170) < 0); });
test('the faster a weapon fires, the closer it zooms', () => { const { cannon, rockets, atgm } = TUNING.weapons; assert.ok(cannon.zoom > rockets.zoom && rockets.zoom > atgm.zoom); assert.ok(atgm.zoom > 1); });
test('one direct rocket or a few cannon hits destroy a car; armour is unchanged', () => { const { soft, armour } = TUNING.enemies, { cannon, rockets } = TUNING.weapons; assert.ok(soft.hp <= rockets.damage * rockets.vs.soft); assert.ok(soft.hp / (cannon.damage * cannon.vs.soft) < 6); assert.equal(armour.hp, 600); });
test('squad launchers hit vehicles, reload slowly and do not kill armour in one hit', () => {
  const G = TUNING.squad.rpg; assert.ok(G.cooldown >= 12 && G.damage < TUNING.enemies.armour.hp);
  const s = new Sim({ seed: 3, tuning: TUNING, options: defaults() }), at = []; let hurt = 0;
  while (!s.outcome && s.time < 150) { s.step(null); for (const m of s.squad) m.hp = 100; for (const e of s.drain()) { if (e.type === 'rpg') at.push(s.time); if (e.type === 'impact' && e.weapon === 'rpg') hurt++; } }
  assert.ok(at.length > 0 && hurt > 0, 'launchers were used'); assert.ok(at.length <= 2 * Math.ceil(150 / (G.cooldown * 0.9)));
});
test('fights open at a distance and few vehicles are out at once', () => {
  const first = []; let most = 0;
  for (let seed = 1; seed <= 6; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }), seen = new Set(); while (!s.outcome && s.time < 120) { s.step(null); most = Math.max(most, s.enemies.filter((e) => e.type !== 'soldier').length); for (const e of s.drain()) if (e.type === 'tracer' && e.side === 'soldier') { const k = Math.round(e.from.x) + ',' + Math.round(e.from.z); if (!seen.has(k)) { seen.add(k); first.push(Math.hypot(e.from.x - s.center.x, e.from.z - s.center.z)); } } } }
  first.sort((a, b) => a - b); const mid = first[first.length >> 1]; assert.ok(mid > 50 && mid < 100, `typical range ${mid}`); assert.ok(most <= TUNING.director.maxVehicles, `${most} vehicles`);
});
test('the ATGM is fire and forget: moving the crosshair away does not steer it', () => { const s = fresh(), e = foe(s, 'armour', 30, 0); s.step(down(s, e.x, e.z, 'atgm', false)); s.step(down(s, e.x, e.z, 'atgm')); for (let i = 0; i < 180; i++) s.step(down(s, e.x - 90, e.z + 60, 'cannon', false)); assert.ok(e.hp <= 0); });
test('rounds lean towards a close enemy but not a distant one', () => {
  for (const [w, W] of Object.entries(TUNING.weapons)) {
    const s = fresh(), near = foe(s, 'soft', 30, 0), a = { x: near.x + W.homing.radius * 0.8, z: near.z };
    if (W.vs.soft) assert.equal(s.nearAim(a, W), near, w); assert.equal(s.nearAim({ x: near.x + W.homing.radius * 1.2, z: near.z }, W), null, w);
  }
});
test('rounds arrive within about a second at 300 m', () => { for (const W of Object.values(TUNING.weapons)) { let d = 0, t = 0; while (d < 300) { d += W.speed / 60 * (W.motor ? Math.min(1, W.motor + t) : 1); t += 1 / 60; } assert.ok(t < 1.1, `${W.label} ${t}`); } });
test('the director backs off when the squad is hurt and presses when it is healthy', () => {
  const sent = (hp) => { let n = 0; for (let seed = 1; seed <= 6; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }); while (s.time < 80 && !s.outcome) { for (const m of s.squad) m.hp = hp; s.step(null); for (const e of s.enemies) if (s.time - (e.born ??= s.time) > 12) e.hp = 0; s.drain(); } n += s.nextId; } return n; };
  assert.ok(sent(100) > sent(25) * 1.15, `${sent(100)} against ${sent(25)}`);
  const s = new Sim({ seed: 2, tuning: TUNING, options: defaults() }); while (s.time < 30) { for (const m of s.squad) m.hp = 100; s.step(null); }
  s.hurtSquad(s.squad[0], 999); s.step(null); assert.equal(s.mood, 'ease'); const id = s.enemies.length + s.pending.length; for (let i = 0; i < 300; i++) { for (const m of s.squad) if (m.alive) m.hp = 100; s.step(null); } assert.ok(s.enemies.length + s.pending.length <= id, 'nobody new arrives while easing');
});
test('the pickup is the hardest fight: more enemies, both kinds of vehicle, mortars and a final rush', () => {
  for (const mission of Object.keys(MISSIONS)) {
    const s = new Sim({ seed: 4, tuning: TUNING, options: { ...defaults(), mission } }); let early = 0, late = 0; const seen = new Set();
    while (!s.outcome && s.time < 400) { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.step(null); s.pain = 0; const n = s.enemies.length; if (s.phase === 'hold') late = Math.max(late, n); else if (!s.finale) early = Math.max(early, n); for (const e of s.drain()) { if (e.weapon === 'mortar') seen.add('mortar'); if (e.type === 'rush') seen.add('rush'); if (e.type === 'contact' && s.finale) seen.add(e.kind); if (e.type === 'tracer' && e.side === 'door') seen.add('door'); if (e.type === 'detonate') seen.add('detonate'); } }
    assert.equal(s.outcome, 'won'); assert.ok(late > early, `${late} against ${early}`); for (const k of ['mortar', 'rush', 'soft', 'armour', 'door', 'detonate']) assert.ok(seen.has(k), `${mission}: ${k}`);
  }
});
test('rounds meet the walls of a building that stands at an angle', () => { const f = fresh(), yaw = Math.PI / 4; f.level.buildings = [{ x: f.center.x, z: f.center.z, c: Math.cos(yaw), s: Math.sin(yaw), hw: 10, hd: 2, y0: 0, y1: 30 }]; const at = (u, v) => { const [x, z] = toWorld(f.level.buildings[0], u, v); return f.raycast({ x, y: 60, z }, { x: 0, y: -1, z: 0 }).y; }; assert.ok(Math.abs(at(8, 0) - 30) < 0.01); assert.ok(at(0, 8) < 25); });
