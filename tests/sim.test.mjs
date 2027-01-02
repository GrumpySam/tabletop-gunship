import test from 'node:test'; import assert from 'node:assert/strict';
import { runMission } from '../tools/run.mjs'; import { Sim, DT, halfExtents } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults, sanitise } from '../src/options.js'; import { MISSIONS, makeLevel, isBlocked, canSee, heightAt, toWorld, footprint, touching, roadDist, strength, FOOT, OBJECTIVE } from '../src/sim/level.js'; import { readFileSync } from 'node:fs';
const fresh = (o = {}) => { const s = new Sim({ seed: 3, tuning: TUNING, options: { ...defaults(), ...o } }); while (s.phase === 'insert') s.step(null); s.enemies = []; s.nextWave = 1e9; s.level.props = []; s.level.buildings = []; s.level.block.fill(0); s.level.tall.fill(0); return s; };
const down = (s, x, z, weapon, trigger = true) => ({ origin: { x, y: 60, z }, dir: { x: 0, y: -1, z: 0 }, weapon, trigger });
const foe = (s, type, dx, dz) => { const e = { id: 9000 + s.enemies.length, type, x: s.center.x + dx, z: s.center.z + dz, yaw: 0, hp: TUNING.enemies[type].hp, cool: 99, range: 25, strafe: 1 }; s.enemies.push(e); return e; };
test('same seed gives an identical mission', () => { const a = runMission({ seed: 11, policy: 'mixed' }), b = runMission({ seed: 11, policy: 'mixed' }); assert.deepEqual([a.won, a.time, a.stats, a.phases], [b.won, b.time, b.stats, b.phases]); });
for (const mission of Object.keys(MISSIONS)) test(`${mission} runs every phase in order when the squad survives`, () => {
  const r = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => runMission({ seed, policy: 'mixed', options: { mission } })).find((x) => x.won); assert.ok(r, 'at least one of eight seeds should succeed');
  assert.deepEqual(r.phases.map((p) => p[0]), ['move1', 'objective', 'move2', ...(mission === 'canyon' ? ['breach', 'move2'] : []), 'hold', 'board', 'leave', 'won']);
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
test('rockets go one at a time, with a reload after each; the ATGM needs a press for each shot', () => {
  const shots = (weapon) => { const s = fresh(); s.step(down(s, 50, 50, weapon, false)); for (let i = 0; i < 90; i++) s.step(down(s, 50, 50, weapon)); return s.stats.shots[weapon]; };
  assert.equal(shots('rockets'), 2, 'one, a 1.25 second reload, another'); assert.equal(shots('atgm'), 1);
});
test('rockets destroy a vehicle', () => { const s = fresh(), e = foe(s, 'soft', 20, 0); for (let i = 0; i < 180 && e.hp > 0; i++) s.step(down(s, e.x, e.z, 'rockets')); assert.ok(e.hp <= 0); });
test('the squad leaves vehicles to the gunship at first, and has six rockets in all', () => {
  const G = TUNING.squad.rpg; let most = 0, last = 0; assert.equal(G.rounds, 6);
  for (let seed = 1; seed <= 6; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }); let n = 0; while (!s.outcome && s.time < 400) { s.step(null); for (const m of s.squad) { m.alive = true; m.hp = 100; } for (const p of s.rpgs) assert.ok(s.time - p.target.spotAt >= G.wait - 0.01); for (const e of s.drain()) if (e.type === 'rpg') { n++; assert.equal(e.left, G.rounds - n); if (!e.left) last++; } } most = Math.max(most, n); assert.ok(n <= 6); }
  assert.ok(most === 6 && last > 0, `most fired: ${most}`);
});
test('the autocannon fires on a perfectly even beat', () => { const s = fresh(), at = []; for (let i = 0; i < 180; i++) { s.step(down(s, 40, 40, 'cannon')); for (const e of s.drain()) if (e.type === 'fire') at.push(i); } const gaps = new Set(at.slice(1).map((t, i) => t - at[i])); assert.deepEqual([...gaps], [3]); });
test('groups split up: some hold, some push closer, some swing round the side', () => {
  const far = { base: [], push: [], flank: [] }, swing = { base: [], flank: [] }, near = [];
  for (let seed = 1; seed <= 4; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }); while (s.phase !== 'objective' && s.time < 200) { s.step(null); for (const m of s.squad) m.hp = 100; } s.enemies = []; s.pending = [];
    for (const b of [0.8, 2.4, 4]) { s.nextWave = 1e9; s.enemies = []; s.spawnGroup(6, 0, 0, null, b); for (const m of s.squad) m.range = 0; const born = new Map(); for (let i = 0; i < 60 * 45; i++) { s.phaseTime = 0; for (const m of s.squad) { m.hp = 100; m.cool = 9; m.rpgAt = 1e9; } s.fragAt = 1e9; for (const e of s.enemies) e.hp = 30; s.step(null); s.enemies = s.enemies.filter((e) => e.role); }
      for (const e of s.enemies) { const d = Math.hypot(e.x - s.center.x, e.z - s.center.z), a = Math.atan2(e.x - s.center.x, e.z - s.center.z) - e.bearing; far[e.role].push(d); swing[e.role]?.push(Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))); near.push(Math.min(...s.enemies.filter((o) => o !== e).map((o) => Math.hypot(o.x - e.x, o.z - e.z)))); } } }
  const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length; console.log('distance', mean(far.base), mean(far.push), mean(far.flank), 'swing', mean(swing.base), mean(swing.flank), 'nearest', mean(near));
  assert.ok(mean(far.push) < mean(far.base) - 10); assert.ok(mean(swing.flank) > mean(swing.base) + 0.4); assert.ok(mean(near) > 4);
});
test('the last stand is attacked from every side at once', () => { let sectors = 0, runs = 0; for (let seed = 1; seed <= 6; seed++) { const s = new Sim({ seed, tuning: TUNING, options: { ...defaults(), mission: 'boatIn' } }); while (!s.outcome && !(s.phase === 'hold' && s.phaseTime > 9)) { s.step(null); for (const m of s.squad) { m.alive = true; m.hp = 1e5; } } assert.ok(s.enemies.length <= 34); sectors += new Set(s.enemies.map((e) => Math.floor((Math.atan2(e.x - s.center.x, e.z - s.center.z) + Math.PI) / (Math.PI / 3)))).size; runs++; } assert.ok(sectors / runs >= 4, `${sectors / runs} of 6 directions`); });
test('routes and landing points stay clear of buildings', () => { for (const m of Object.keys(MISSIONS)) for (let seed = 1; seed <= 20; seed++) { const L = makeLevel(m, seed); for (const line of [L.route1, L.route2]) for (let k = 1; k < line.length; k++) for (let t = 0; t <= 1; t += 0.05) { const x = line[k - 1][0] + (line[k][0] - line[k - 1][0]) * t, z = line[k - 1][1] + (line[k][1] - line[k - 1][1]) * t; assert.ok(!isBlocked(L, x, z), `${m} seed ${seed} blocked at ${x},${z}`); } } });
test('enemies keep to the streets and buildings block sight and fire', () => {
  const s = new Sim({ seed: 7, tuning: TUNING, options: defaults() }); let seen = 0;
  while (!s.outcome && s.time < 120) { s.step(null); for (const e of s.enemies) { seen++; assert.ok(!isBlocked(s.level, e.x, e.z, s.grid(e.type))); } } assert.ok(seen > 0);
  const L = makeLevel('boatIn', 7), near = L.buildings.filter((b) => Math.abs(b.x) < 200 && b.z > -300); assert.ok(near.length > 40);
  for (const b of near) assert.equal(canSee(L, ...toWorld(b, -b.hw - 4, 0), ...toWorld(b, b.hw + 4, 0)), false, `sees through ${b.x},${b.z}`);
  const f = fresh(); f.level.buildings = [{ x: f.center.x + 20, z: f.center.z, hw: 6, hd: 6, y0: 0, y1: 30 }];
  const p = f.raycast({ x: f.center.x + 20, y: 60, z: f.center.z }, { x: 0, y: -1, z: 0 }); assert.ok(Math.abs(p.y - 30) < 0.01, 'rounds stop on the roof');
});
test('the ground undulates and drops to the shore', () => { const hs = []; for (let x = -100; x <= 100; x += 10) for (let z = -120; z <= 40; z += 10) hs.push(heightAt(x, z)); assert.ok(Math.max(...hs) - Math.min(...hs) > 5); assert.ok(heightAt(0, 170) < 0); });
test('compass directions match the battlefield, and the dial knows which way is up', async () => {
  const { point, facing, POINTS } = await import('../src/compass.js'), name = (x, z) => POINTS[point(x, z)][0]; assert.deepEqual([name(0, -5), name(5, -5), name(5, 0), name(5, 5), name(0, 5), name(-5, 5), name(-5, 0), name(-5, -5)], ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']);
  assert.ok(Math.abs(facing({ x: 0, y: -1, z: 0 }, { x: 1, y: 0, z: 0 }) - Math.PI / 2) < 1e-9, 'straight down, top of the picture to the east'); assert.ok(Math.abs(facing({ x: 0, y: -0.7, z: -0.7 }, { x: 0, y: 0.7, z: -0.7 })) < 1e-9);
});
test('recordings are brought to one loudness, and nothing passes the ceiling', async () => {
  const { loudness, level, ceiling } = await import('../src/view/audio.js'), R = 48000, make = (f, ch = 2) => { const d = Array.from({ length: ch }, () => Float32Array.from({ length: R * 2 }, (_, i) => f(i / R))); return { sampleRate: R, length: R * 2, numberOfChannels: ch, getChannelData: (i) => d[i] }; }, tone = (hz, v) => (t) => v * Math.sin(2 * Math.PI * hz * t);
  assert.ok(Math.abs(loudness(make(tone(1000, 0.5))) - loudness(make(tone(1000, 0.05))) - 20) < 0.1, 'ten times smaller is 20 dB quieter'); assert.ok(loudness(make(tone(80, 0.5))) < loudness(make(tone(1000, 0.5))) - 30, 'a small speaker does not play deep notes');
  const speech = make((t) => (t % 1 < 0.5 ? tone(700, 0.2)(t) : 0), 1); assert.ok(Math.abs(loudness(speech, true) - loudness(make(tone(700, 0.2), 1), true)) < 2.5, 'pauses do not make a voice count as quiet');
  for (const v of [0.01, 0.4, 0.9]) assert.ok(Math.abs(loudness(level(make(tone(900, v)), -13)) + 13) < 0.1);
  let last = -9; for (let x = -4; x <= 4; x += 0.01) { const y = ceiling(x); assert.ok(y >= last && Math.abs(y) < 0.861); last = y; } assert.equal(ceiling(0.5), 0.5);
});
test('voice lines wait their turn and are never cut off', async () => {
  const { Audio, LINES } = await import('../src/view/audio.js'), fs = await import('node:fs'); for (const l of LINES) assert.ok(fs.existsSync(new URL(`../sounds/v-${l}.mp3`, import.meta.url)), l);
  const a = new Audio(), said = [], real = globalThis.setTimeout; let now = 0, timer = null; globalThis.setTimeout = (f, ms) => { timer = { f, at: now + ms / 1000 }; return 1; };
  try {
    a.burst = () => {}; a.gate = () => true; a.radioIn = {}; a.clips = Object.fromEntries(LINES.map((l) => ['v-' + l, { l, duration: 2 }])); a.ctx = { get currentTime() { return now; }, createBufferSource: () => ({ connect() {}, start(t) { said.push([this.buffer.l, t]); }, stop() { assert.fail('cut off'); } }) };
    const run = (to) => { while (now < to) { now += 0.05; if (timer && timer.at <= now) { const f = timer.f; timer = null; f(); } } };
    a.bark('vehicle', 3, 'from-ne'); assert.equal(a.bark('mags'), false, 'chatter does not wait'); a.bark('hit', 2); a.bark('taken', 5); a.bark('taken', 5); run(15);
    assert.deepEqual(said.map((s) => s[0]), ['vehicle', 'from-ne', 'taken'], 'most important next, no repeats, and stale news is dropped'); for (let i = 1; i < said.length; i++) assert.ok(said[i][1] >= said[i - 1][1] + 2 - 1e-9, 'no overlap');
    a.bark('hit', 2); a.bark('down', 4); run(25); assert.deepEqual(said.slice(3).map((s) => s[0]), ['hit', 'down']);
    a.bark('brief-why', 6, ['brief-what', 'brief-boat']); a.bark('landed', 4); run(40); assert.deepEqual(said.slice(5).map((s) => s[0]), ['brief-why', 'brief-what', 'brief-boat', 'landed'], 'the briefing is spoken in one piece');
  } finally { globalThis.setTimeout = real; }
});
test('every weapon has the same zoom, it zooms out when the battlefield is raised or larger, always covers the screen, and the button doubles it', async () => {
  const { zoomFor } = await import('../src/view/sight.js'), V = TUNING.view, up = (lift, side) => (1.4 - lift) * TUNING.scale.span / side; for (const W of [...Object.values(TUNING.weapons), ...Object.values(TUNING.arms)]) assert.equal(W.zoom, undefined);
  assert.ok(Math.abs(zoomFor(up(0, 0.9), V) - V.zoom) < 0.02, 'on the floor'); assert.ok(zoomFor(up(0.45, 1), V) < V.zoom * 0.8, 'on a table'); assert.equal(zoomFor(null, V), V.seated);
  for (const h of [null, 50, 150, 266, 435, 900]) for (const t of [0.82, 1, 1.2]) { const z = zoomFor(h, V, t); assert.ok(z >= 1.5 && z < 2.7, `${h} ${t}: ${z}`); assert.equal(zoomFor(h, V, t, true), z * 2); }
});
test('one direct rocket destroys a car, the cannon needs about a second; armour is unchanged', () => { const { soft, armour } = TUNING.enemies, { cannon, rockets } = TUNING.weapons; assert.ok(soft.hp <= rockets.damage * rockets.vs.soft); { const secs = soft.hp / (cannon.damage * cannon.vs.soft) * cannon.interval; assert.ok(secs > 0.6 && secs < 1.5, `${secs} s`); } assert.equal(armour.hp, 600); });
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
    while (!s.outcome && s.time < 1100) { if (s.flight) s.flight.left = 50; for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.step(null); s.pain = 0; for (const e of s.enemies) if (!e.boss && e.type !== 'soldier' && s.time - e.spotAt > 10) e.hp = 0, s.enemies.splice(s.enemies.indexOf(e), 1); for (const e of [...s.enemies]) if (e.rim && e.type === 'soldier' && e.seen && s.time - e.seenAt > 12) s.hurtEnemy(e, 999, 'cannon', { x: e.x, z: e.z }); /* the gunship deals with vehicles and snipers */ if (s.works[0] && s.phaseTime > 3) s.hurtWork(s.works[0], 4); /* and with what only it can break */ const n = s.enemies.filter((e) => !e.guard || e.seen).length; /* guards who have not met the squad yet are not in the fight */ if (s.phase === 'hold') late = Math.max(late, n); else if (!s.finale) early = Math.max(early, n); for (const e of s.drain()) { if (e.weapon === 'mortar') seen.add('mortar'); if (e.type === 'rush') seen.add('rush'); if (e.type === 'contact' && s.finale) seen.add(e.kind); if (e.type === 'tracer' && e.side === 'door') seen.add('door'); if (e.type === 'detonate' || (s.level.rescue && e.type === 'taken')) seen.add('done'); } }
    assert.equal(s.outcome, 'won'); assert.ok(late >= early, `${mission}: ${late} against ${early}`); for (const k of ['mortar', 'rush', 'soft', 'armour', 'door', 'done']) assert.ok(seen.has(k), `${mission}: ${k}`);
  }
});
test('rounds meet the walls of a building that stands at an angle', () => { const f = fresh(), yaw = Math.PI / 4; f.level.buildings = [{ x: f.center.x, z: f.center.z, c: Math.cos(yaw), s: Math.sin(yaw), hw: 10, hd: 2, y0: 0, y1: 30 }]; const at = (u, v) => { const [x, z] = toWorld(f.level.buildings[0], u, v); return f.raycast({ x, y: 60, z }, { x: 0, y: -1, z: 0 }).y; }; assert.ok(Math.abs(at(8, 0) - 30) < 0.01); assert.ok(at(0, 8) < 25); });
test('every soldier animation is sound, and the falls end on the ground', async () => {
  const { CLIPS, bones } = await import('../src/view/rig.js');
  for (const [name, c] of Object.entries(CLIPS)) for (let i = 0; i < c.n; i++) { const all = bones(c, i / (c.n - 1)); for (const m of all) assert.ok(m.elements.every(Number.isFinite), name); if (i === c.n - 1 && ['fall', 'drop', 'blown', 'tumble', 'flung', 'spin', 'jolt'].includes(name)) { const e = all[0].elements, hip = e[1] * 0 + e[5] * 0.95 + e[13]; assert.ok(hip > 0 && hip < 0.35, `${name} ends with the hips at ${hip}`); } }
});
test('a hit reports where the round landed, for wounds and kills', () => { const s = fresh(); s.enemies.length = 0; s.place('soldier', s.center.x + 20, s.center.z, 0); const e = s.enemies[0]; s.drain(); s.hurtEnemy(e, 1, 'cannon', { x: e.x - 1, z: e.z }); s.hurtEnemy(e, 999, 'cannon', { x: e.x - 1, z: e.z }); const ev = s.drain(); for (const t of ['struck', 'kill']) assert.equal(ev.find((o) => o.type === t).at.x, e.x - 1); });
test('nothing on the map stands inside anything else, on a road, or in a crop', () => {
  let things = 0, homes = 0; for (const m of Object.keys(MISSIONS)) for (let seed = 1; seed <= 12; seed++) {
    const L = makeLevel(m, seed), all = [...L.buildings.filter((b) => b.kind), ...L.props].map((p) => ({ p, b: p.kind === 'pole' ? { ...footprint(p), hw: 0.3, hd: 0.3 } : footprint(p) })), grid = new Map(); things += all.length; homes += L.buildings.filter((b) => /house|barn/.test(b.kind)).length;
    for (const o of all) { const r = Math.hypot(o.b.hw, o.b.hd); for (let i = Math.floor((o.b.x - r) / 40); i <= Math.floor((o.b.x + r) / 40); i++) for (let j = Math.floor((o.b.z - r) / 40); j <= Math.floor((o.b.z + r) / 40); j++) { const key = i + ',' + j, list = grid.get(key) ?? []; for (const q of list) assert.ok((o.p.high && q.p.high) || (o.p.kind === 'pipes' && q.p.kind === 'pipes') || !touching(o.b, q.b, -0.02), `${m} seed ${seed}: ${o.p.kind} and ${q.p.kind} overlap near ${o.b.x.toFixed(0)}, ${o.b.z.toFixed(0)}`); list.push(o); grid.set(key, list); } }
    for (const { p, b } of all) { if (['wall', 'pole'].includes(p.kind) || p.bar || (p.high && L.land !== 'village') || Math.max(Math.abs(b.x), Math.abs(b.z)) < 29) continue; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const [x, z] = toWorld(b, u * b.hw, v * b.hd); assert.ok(roadDist(x, z) > 3.4, `${m} seed ${seed}: ${p.kind} on the road at ${x.toFixed(0)}, ${z.toFixed(0)}`); } }
  }
  assert.ok(things / 24 > 700, `only ${things / 24} things a map`); assert.ok(homes / 24 > 35, `only ${homes / 24} homes a map`);
});
test('the room each object reserves matches what is drawn', async () => {
  const { PLANTS: trees } = await import('../src/view/plants.js'), { DESERT } = await import('../src/view/desert.js'), { PLACES } = await import('../src/view/places.js'), PLANTS = { ...trees, ...DESERT, ...PLACES };
  const index = JSON.parse(readFileSync(new URL('../models/models.json', import.meta.url))), blob = readFileSync(new URL('../models/models.bin', import.meta.url));
  for (const [kind, want] of Object.entries(FOOT)) { const m = index[kind], e = [1e9, -1e9, 1e9, -1e9]; if (PLANTS[kind]) { const b = PLANTS[kind]().getAttribute('position'); for (let i = 0; i < b.count; i++) { e[0] = Math.min(e[0], b.getX(i)); e[1] = Math.max(e[1], b.getX(i)); e[2] = Math.min(e[2], b.getZ(i)); e[3] = Math.max(e[3], b.getZ(i)); } } else for (let i = 0; i < m.verts; i++) { const x = blob.readFloatLE(m.v + i * 24), z = blob.readFloatLE(m.v + i * 24 + 8); e[0] = Math.min(e[0], x); e[1] = Math.max(e[1], x); e[2] = Math.min(e[2], z); e[3] = Math.max(e[3], z); } want.forEach((w, i) => assert.ok(i % 2 ? e[i] <= w + 0.02 : e[i] >= w - 0.02, `${kind}: ${e} against ${want}`)); }
});
test('neighbouring farms share one boundary fence', () => {
  const L = makeLevel('boatIn', 6), F = L.props.filter((p) => p.kind === 'fence' || p.kind === 'brick'); assert.ok(F.length > 600);
  let twins = 0; for (const a of F) for (const b of F) if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < 2.2 && Math.abs(Math.sin(a.yaw - b.yaw)) < 0.2) twins++; assert.ok(twins < F.length * 0.02, `${twins} doubled panels`);
});
test('tanks flatten walls and small trees, cars only fences', () => {
  const run = (type, kind) => { const s = fresh(), p = { kind, x: 0, z: 0, k: 1, yaw: kind === 'fence' ? Math.PI / 2 : 0 }; s.phase = 'move1'; s.enemies = []; s.place(type, 0, -3, 0); const o = { p, b: footprint(p), need: strength(p) }; if (o.need <= (type === 'armour' ? 2 : 1)) s.crush(o, s.enemies[0]); return !!p.down; };
  for (const kind of ['wall', 'brick', 'tree2', 'fence', 'pole']) assert.equal(run('armour', kind), true, 'tank ' + kind); assert.equal(run('soft', 'fence'), true); for (const kind of ['wall', 'brick', 'tree2', 'pole']) assert.equal(run('soft', kind), false, 'car ' + kind);
  assert.equal(strength({ kind: 'tree', k: 1.4 }), 3); const down = { fence: 0, firm: 0 }, by = new Set();
  for (let seed = 1; seed <= 3; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }); while (!s.outcome && s.time < 240) { for (const m of s.squad) m.hp = 100; s.step(null); for (const e of s.drain()) if (e.type === 'crush') { if (e.by === 'soft') assert.ok(['fence', 'bush'].includes(e.kind), 'a car crushed a ' + e.kind); e.kind === 'fence' ? down.fence++ : down.firm++; by.add(e.by); } } } assert.ok(down.fence > 3 && by.has('armour'), JSON.stringify(down));
});
test('in contact the squad takes cover and its two teams take turns to move', () => {
  let covered = 0, held = 0, turns = [], through = 0, steps = 0;
  for (let seed = 1; seed <= 4; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }); while (!s.outcome && s.time < 230) { for (const m of s.squad) m.hp = 100; s.step(null); for (const e of s.drain()) if (e.type === 'bound') turns.push(e.team); if (s.bound || s.phase === 'objective' || s.phase === 'hold') for (const m of s.squad) { steps++; if (s.inside(m.x, m.z, -0.2)) through++; if (!m.moving && !m.planting && s.enemies.length) { held++; if (m.post?.q) covered++; } } } }
  assert.ok(turns.length > 12, turns.length + ' turns'); assert.ok(turns.filter((t, i) => i && t !== turns[i - 1]).length > turns.length * 0.7); assert.ok(covered / held > 0.35, `in cover ${(covered / held * 100).toFixed(0)}% of the time`); assert.ok(through / steps < 0.01, `${(through / steps * 100).toFixed(1)}% inside walls`);
});
test('a team gets up one man at a time while the other holds and fires', () => {
  let both = 0, runs = 0, starts = []; for (let seed = 1; seed <= 4; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }); const was = {}; while (!s.outcome && s.time < 230) { for (const m of s.squad) m.hp = 100; s.step(null); s.drain(); if (!s.bound || s.bound.team < 0 || s.time - s.bound.at < 0.1) { for (const m of s.squad) was[m.id] = m.moving; continue; } const up = s.squad.filter((m) => m.moving && m.fast > 3); if (up.length) { runs++; if (new Set(up.map((m) => m.id % 2)).size > 1) both++; } for (const m of s.squad) { if (m.moving && !was[m.id]) starts.push([m.id % 2, s.time]); was[m.id] = m.moving; } } }
  assert.ok(runs > 1000); assert.ok(both / runs < 0.15, `${(both / runs * 100).toFixed(0)}% of the time both teams were up`);
  let together = 0; starts.forEach(([t, at], i) => { if (i && starts[i - 1][0] === t && Math.abs(at - starts[i - 1][1]) < 0.1) together++; }); assert.ok(together / starts.length < 0.25, `${together} of ${starts.length} got up together`);
});
test('grenades, smoke, machine gun and launcher keep to their owners and cooldowns', () => {
  const S = TUNING.squad, used = { launcher: [], grenade: [], smoke: [] }; let saw = 0;
  for (let seed = 1; seed <= 4; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }), last = {}, by = {}; while (!s.outcome && s.time < 240) { for (const m of s.squad) m.hp = 100; s.step(null); for (const e of s.drain()) { if (e.type === 'tracer' && e.gun === 'saw') saw++; if (e.type === 'lob') { used[e.kind].push(s.time); if (e.kind === 'launcher') { const g = s.squad[S.launcher.carrier]; assert.ok(Math.hypot(g.x - e.x, g.z - e.z) < 1); } if (e.kind !== 'grenade') { if (last[e.kind]) assert.ok(s.time - last[e.kind] >= S[e.kind].cooldown * 0.9 - 0.1, e.kind + ' too soon'); last[e.kind] = s.time; } } } } }
  assert.ok(saw > 200 && used.launcher.length > 3 && used.grenade.length > 0 && used.smoke.length > 1, JSON.stringify({ saw, l: used.launcher.length, g: used.grenade.length, s: used.smoke.length }));
  const s = fresh(), e = { x: 0, z: 0 }, m = { x: 0, z: 40, moving: true }; assert.equal(s.shelter(m, e), 1); s.time = 10; s.smokes = [{ x: 0, z: 20, at: 5, until: 25 }]; assert.ok(s.shelter(m, e) < 0.4, 'smoke hides'); assert.equal(s.shelter({ x: 40, z: 0, moving: true }, e), 1);
});
test('picture quality drops on a slow phone, stops once smooth, and goes back up if dropping it changes nothing', async () => {
  const { Quality, LEVELS } = await import('../src/view/quality.js'), play = (q, cost, secs = 40) => { for (let t = 0; t < secs;) { const dt = cost(q.level); q.add(dt); t += dt; } return q.level; };
  assert.equal(play(new Quality(true), () => 1 / 60), 2);
  assert.equal(play(new Quality(true), (l) => l < 3 ? 1 / 30 : 1 / 60), 3);
  assert.equal(play(new Quality(true), () => 1 / 30), 2, 'AR held to 30 frames a second');
  assert.equal(play(new Quality(true), (l) => [0.09, 0.08, 0.07, 0.055, 0.04][l]), LEVELS.length - 1);
  assert.equal(play(new Quality(true, 1), () => 0.1), 1, 'fixed by hand');
});
test('the performance report lists each part of the mission in plain text', async () => {
  const { FrameLog } = await import('../src/framelog.js'), l = new FrameLog(); for (let i = 0; i < 100; i++) l.part('Last stand', i < 90 ? 1 / 30 : 0.05, 4, 6, 20); l.note('level 3 at 9 s');
  const r = l.report([['Device', 'Test phone']]); assert.match(r, /Device: Test phone/); assert.match(r, /Last stand: 30 \| 50 ms \| 10% \| 4\.0 \| 6\.0 \| 20/); assert.match(r, /level 3 at 9 s/); l.reset(); assert.match(l.report([]), /Quality changes: none/);
});
test('the game keeps real time even when the timestamps that come with frames run slow', async () => {
  const { Clock } = await import('../src/track/clock.js'), { makeRng } = await import('../src/sim/rng.js'), rng = makeRng(4);
  for (const ms of [8.3, 15, 33.3]) { let t = 0, sum = 0; const c = new Clock(() => t); c.tick(0); for (let i = 1; i < 900; i++) { t += ms * rng.range(0.6, 1.4); sum += c.tick(i * ms / 2); } assert.ok(Math.abs(sum * 1000 / t - 1) < 0.005, `${ms}: ${sum * 1000 / t}`); assert.ok(Math.abs(c.stamps / c.real - 0.5) < 0.02); }
});
test('enemies bide their time while the squad moves, and all attack at the charge and the pickup', () => {
  let waited = 0, moving = 0, late = 0, tense = 0, plans = new Set(); for (let seed = 1; seed <= 8; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }); while (!s.outcome && s.time < 300) { s.step(null); for (const m of s.squad) { m.alive = true; m.hp = 100; } if (s.time % 0.5 > DT) continue; for (const e of s.enemies) { if (e.type !== 'soldier') continue; if (e.plan) { plans.add(e.plan); assert.ok(!e.engaged); } if (s.phase.startsWith('move')) { moving++; waited += !!e.plan; } else if (s.tense && s.phaseTime > 3) { tense++; late += !!e.plan; } } } }
  assert.equal(late, 0); assert.equal(plans.size, 2); assert.ok(waited / moving > 0.15 && waited / moving < 0.8, `holding back ${waited / moving}`); console.log('holding back', waited / moving);
});
test('screen refreshes between AR frames do not eat game time', async () => {
  const { WebXRTracker } = await import('../src/track/webxr.js'); let loop, t = 0; const real = performance.now, nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const session = { visibilityState: 'visible', addEventListener() {}, requestReferenceSpace: async () => ({}), requestHitTestSource: async () => null, end: async () => {} }, xr = { setReferenceSpaceType() {}, setFramebufferScaleFactor() {}, setSession: async () => {}, getReferenceSpace: () => ({}) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { xr: { requestSession: async () => session } } }); performance.now = () => t;
  try { let sum = 0; const tr = new WebXRTracker({ xr, setAnimationLoop: (f) => { loop = f; }, render() {} }, {}, {}, { addEventListener() {}, removeEventListener() {} }); await tr.start({ onFrame: (dt) => { sum += dt; }, onPose() {}, onEnd() {} });
    for (let i = 0; i < 600; i++) { t += 8.3; loop(t, i % 4 === 0 ? { getViewerPose: () => null } : undefined); } assert.ok(Math.abs(sum * 1000 / t - 1) < 0.02, `${sum * 1000 / t}`);
  } finally { performance.now = real; Object.defineProperty(globalThis, 'navigator', nav); }
});
test('the smoother view is kept only by phones that keep up, and given up when they stop keeping up', async () => {
  const { Smooth } = await import('../src/track/smooth.js');
  // ar, screen: frames a second before the switch; after: frames a second once drawing at the screen's rate
  const play = (o, secs = 12, s = new Smooth(o.want, o.failed)) => { let a = 0; const seen = []; for (let t = 0; t < secs;) { const fps = s.direct ? (typeof o.after === 'function' ? o.after(t) : o.after) : o.ar, dt = 1 / fps; t += dt; a += dt; while (a > 1 / o.ar) { a -= 1 / o.ar; s.ar(1 / o.ar); } if (s.direct) s.screen(dt); else for (let k = 0; k < Math.round(o.screen / o.ar); k++) s.screen(1 / o.screen); if (s.step(dt, o.work ?? 3)) seen.push(s.state); } return [s.state, seen.join()]; };
  assert.deepEqual(play({ ar: 30, screen: 60, after: 60 }), ['on', 'try,on'], 'a phone like the Pixel 10');
  assert.deepEqual(play({ ar: 30, screen: 60, after: 38 }), ['off', 'try,off'], 'tries, cannot keep up');
  assert.deepEqual(play({ ar: 30, screen: 60, after: 60, work: 14 }), ['off', 'off'], 'old and busy: never tries');
  assert.deepEqual(play({ ar: 30, screen: 30, after: 30 }), ['off', 'off'], 'screen gives nothing extra'); assert.deepEqual(play({ ar: 60, screen: 60, after: 60 }), ['off', 'off'], 'already smooth');
  assert.deepEqual(play({ ar: 30, screen: 60, after: (t) => (t < 15 ? 60 : 30) }, 40), ['off', 'try,on,off'], 'gets hot and slows down'); assert.equal(play({ ar: 30, screen: 60, after: (t) => (t > 15 && t < 17 ? 30 : 60) }, 40)[0], 'on', 'a short dip is forgiven');
  // A Pixel 10 was refused because loading took a second at the start, which made 4 ms of work look like 43 ms on average.
  for (const at of [0, 1, 50, 60]) { const s = new Smooth('auto'); for (let i = 0; i < 400; i++) { const hitch = i === at, dt = hitch ? 1.1 : s.direct ? 1 / 60 : 1 / 30; s.ar(hitch ? 1.1 : 1 / 30); s.screen(hitch ? 1.1 : 1 / 60); s.step(dt, hitch ? 1050 : 4); } assert.equal(s.state, 'on', `hitch at frame ${at}: ${s.why}`); }
  assert.equal(play({ ar: 30, screen: 60, after: 60, failed: true })[0], 'off'); assert.equal(play({ ar: 30, screen: 60, after: 20, want: 'on' })[0], 'on'); assert.equal(play({ ar: 30, screen: 60, after: 60, want: 'off' })[0], 'off');
});
test('movement filled in between AR updates is much steadier than waiting for the next one', async () => {
  const { Glide } = await import('../src/track/glide.js'), T = await import('../vendor/three.module.js'), g = new Glide(), up = new T.Vector3(0.1, 1, 0).normalize(), P = new T.Vector3(), Q = new T.Quaternion(), yaw = (t) => 0.02 * Math.sin(t * 8) + 0.25 * Math.sin(t * 1.3), x = (t) => 0.03 * Math.sin(t * 5), at = (t) => new T.Quaternion().setFromAxisAngle(up, yaw(t));
  let next = 0, held = null, was = null, a = 0, b = 0, off = 0; for (let i = 0; i < 1200; i++) { const t = i / 60 + 0.004; while (next <= t) { held = { q: at(next), p: x(next) }; g.add(new T.Vector3(held.p, 0, 0), held.q, next); next += 1 / 30; } g.get(t, P, Q); const now = { g: Q.clone(), h: held.q.clone(), r: at(t) }; if (was && i > 30) { const real = was.r.angleTo(now.r); a += (was.g.angleTo(now.g) - real) ** 2; b += (was.h.angleTo(now.h) - real) ** 2; off = Math.max(off, Q.angleTo(now.r), Math.abs(P.x - x(t))); } was = now; }
  assert.ok(a < b * 0.2, `${a} against ${b}`); assert.ok(off < 0.012, `${off}`); g.add(new T.Vector3(1, 0, 0), at(0), next); g.get(next, P, Q); assert.ok(Math.abs(P.x - 1) < 1e-6, 'goes straight to a corrected position');
});
test('drawing at the screen rate keeps real time, and AR takes over if the page stops refreshing', async () => {
  const { WebXRTracker } = await import('../src/track/webxr.js'), { Smooth } = await import('../src/track/smooth.js'), T = await import('../vendor/three.module.js'); let loop, t = 0; const real = performance.now, nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const session = { visibilityState: 'visible', addEventListener() {}, requestReferenceSpace: async () => ({}), requestHitTestSource: async () => null, end: async () => {} }, xr = { setReferenceSpaceType() {}, setFramebufferScaleFactor() {}, setSession: async () => {}, getReferenceSpace: () => ({}) }, canvas = { style: {} };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { xr: { requestSession: async () => session } } }); performance.now = () => t;
  try { let sum = 0, n = 0; const tr = new WebXRTracker({ xr, domElement: canvas, setAnimationLoop: (f) => { loop = f; }, render() {}, getRenderTarget: () => null, setRenderTarget() {} }, {}, new T.PerspectiveCamera(), { addEventListener() {}, removeEventListener() {} }); await tr.start({ onFrame: (dt) => { sum += dt; n++; }, onPose() {}, onEnd() {} }); tr.smooth = new Smooth('on');
    const frame = { getViewerPose: () => ({ transform: { matrix: new T.Matrix4().elements } }) }, run = (secs, screen) => { const end = t + secs * 1000; for (let i = 0; t < end; i++) { t += 1000 / 60; if (i % 2 === 0) loop(t, frame); if (screen) loop(t); } };
    run(2, true); assert.equal(canvas.style.visibility, 'hidden'); n = 0; tr.setDirect(true); run(5, true); assert.ok(n > 290 && n < 310, `${n} pictures in 5 s`); assert.equal(canvas.style.visibility, 'visible'); assert.ok(Math.abs(sum * 1000 / t - 1) < 0.02, `${sum * 1000 / t}`);
    t += 1200; loop(t, frame); assert.equal(tr.direct, true, 'one long hitch is not a stop'); run(1, true); assert.equal(tr.direct, true);
    n = 0; run(2, false); assert.equal(tr.direct, false); assert.ok(n > 40); assert.equal(canvas.style.visibility, 'hidden'); assert.equal(xr.enabled, true);
  } finally { performance.now = real; Object.defineProperty(globalThis, 'navigator', nav); }
});
const turnOf = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
test('cars roll the way they point and turn on a circle, never on the spot or sideways', () => {
  let steps = 0, side = 0, spun = 0, moved = 0, slip = 0; for (let seed = 1; seed <= 6; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }), was = new Map(); while (!s.outcome && s.time < 230) { for (const m of s.squad) m.hp = 100; s.step(null); s.drain(); for (const e of s.enemies) { if (e.type !== 'soft' || e.hull === undefined) continue; const w = was.get(e.id); was.set(e.id, [e.x, e.z, e.hull]); if (!w) continue; steps++; const dx = e.x - w[0], dz = e.z - w[1], d = Math.hypot(dx, dz); moved += d; if (s.time < (e.slip ?? 0) + 0.05) { slip++; continue; } if (d > 1e-3 && Math.abs(Math.sin(Math.atan2(dx, dz) - e.hull)) > 0.1) side++; if (turnOf(w[2], e.hull) > d / 7.5 + 0.004) spun++; } } }
  console.log('cars', { steps, side, spun, slip: slip / steps, speed: moved / steps * 60 }); assert.ok(steps > 1000); assert.equal(side, 0); assert.equal(spun, 0); assert.ok(slip / steps < 0.08); assert.ok(moved / steps * 60 > 1.5);
});
for (const mission of Object.keys(MISSIONS)) test(`${mission}: transports turn smoothly, leave facing away, and only the pickup is armed`, () => {
  const s = new Sim({ seed: 4, tuning: TUNING, options: { ...defaults(), mission } }); let was = null, fired = 0, kills = 0, left = false; while (!s.outcome) { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.step(null); const t = s.transport;
    if (t.visible) { if (was) { assert.ok(turnOf(was[2], t.yaw) < 0.035, `${s.phase} turned ${turnOf(was[2], t.yaw)}`); assert.ok(Math.hypot(t.x - was[0], t.z - was[1]) < 1, s.phase); } was = [t.x, t.z, t.yaw]; if (s.phase === 'insert' || s.phase === 'move1') assert.equal(t.guns.length, 0); if (s.phase === 'move1' && s.phaseTime > 17) left ||= Math.hypot(t.x - s.level.insert.to[0], t.z - s.level.insert.to[1]) > 60; } else was = null;
    for (const e of s.drain()) if (e.type === 'tracer' && e.side === 'door') fired++; if (s.phase === 'leave') kills = s.stats.kills.soldier; }
  assert.ok(left, 'the first transport got away'); assert.ok(fired > 60, `${fired} rounds from the pickup`); assert.equal(s.outcome, 'won'); assert.ok(s.level.rescue ? s.freed.length === 4 && s.freed.every((p) => p.aboard) : s.taken && s.detonated, 'with the part, and the radar destroyed; or with the prisoners');
});
test('the squad gets off, moves and boards one at a time, in uneven places', () => {
  let together = 0, starts = 0; const rings = []; for (let seed = 1; seed <= 4; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }), off = new Set(), on = new Set(), was = {}; let last = -9; while (!s.outcome) { for (const m of s.squad) { m.hp = 1e5; } s.step(null); s.drain(); for (const m of s.squad) { if (s.phase === 'move1' && !m.aboard && !off.has(m.id)) { off.add(m.id); m.offT = s.time; } if (s.phase === 'board' && m.aboard && !on.has(m.id)) on.add(m.id); if (s.phase.startsWith('move') && m.moving && !was[m.id]) { starts++; if (s.time - last < 0.05) together++; last = s.time; } was[m.id] = m.moving; } if (s.phase === 'hold' && !s.asked) { s.asked = true; const r = s.slots.map((p) => p[1]); rings.push(Math.max(...r) - Math.min(...r)); } if (s.phase === 'board' && s.phaseTime > 6.9) assert.ok(on.size >= 5, `${on.size} aboard in time`); }
    const t = s.squad.map((m) => m.offT).sort((a, b) => a - b); for (let i = 1; i < 6; i++) assert.ok(t[i] - t[i - 1] > 0.15); }
  assert.ok(together / starts < 0.2, `${together} of ${starts}`); assert.ok(Math.min(...rings) > 3);
});
test('the part is taken out of the radar first, then the radar is destroyed; firing at it too early brings a warning', () => {
  let warned = 0, taken = 0, gone = 0; const s = new Sim({ seed: 2, tuning: TUNING, options: defaults() }); while (!s.outcome) { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.step(s.phase === 'objective' ? down(s, OBJECTIVE.x, OBJECTIVE.z, 'rockets', Math.floor(s.time * 4) % 2 === 0) : null); for (const e of s.drain()) { if (e.type === 'careful') { warned++; assert.ok(!taken); } if (e.type === 'taken') { taken = s.time; assert.equal(s.phase, 'move2'); assert.ok(s.carrier); } if (e.type === 'detonate') { assert.ok(taken && s.time - taken > 4, 'time to get clear'); gone++; } } }
  assert.ok(warned >= 1 && warned <= 3, `${warned}`); assert.ok(taken); assert.equal(gone, 1);
});
test('once the part is out, the gunship may blow the radar up itself', () => {
  const s = new Sim({ seed: 2, tuning: TUNING, options: defaults() }); let at = 0; while (!s.detonated && s.time < 400) { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.step(s.taken ? down(s, OBJECTIVE.x, OBJECTIVE.z, 'rockets', Math.floor(s.time * 4) % 2 === 0) : null); s.drain(); if (s.taken) at ||= s.time; } assert.ok(s.detonated && s.time - at < TUNING.mission.detonate - 2, `${s.time - at} s`);
});
test('autocannon rounds skip off the ground at a shallow angle only, and leave the ground', () => {
  const share = (deg) => { const s = fresh(); let n = 0, hits = 0; const a = deg * Math.PI / 180, dir = { x: Math.cos(a), y: -Math.sin(a), z: 0 }; for (let k = 0; k < 900; k++) { const z = s.center.z + 25 + (k % 9), y = heightAt(s.center.x, z), L = 120; s.step({ origin: { x: s.center.x - dir.x * L, y: y - dir.y * L, z }, dir, weapon: 'cannon', trigger: true }); for (const e of s.drain()) { if (e.type === 'impact') hits++; if (e.type === 'glance') { n++; const g = (heightAt(e.x + 1, e.z) - heightAt(e.x - 1, e.z)) / 2; assert.ok(e.dir.x > 0 && e.dir.y > e.dir.x * g - 0.06, 'onwards, and away from the ground'); } } } assert.ok(hits > 100, `${hits}`); return n / hits; };
  const flat = share(22), mid = share(38), steep = share(65); console.log('skipping', { flat, mid, steep }); assert.ok(flat > 0.6 && mid > 0.15 && mid < flat && steep < 0.03, `${flat} ${mid} ${steep}`);
});
test('the autocannon stops a car first; only sustained fire blows it up, while a rocket destroys it outright', () => {
  const s = fresh(), e = foe(s, 'soft', 24, 0), seen = [], fire = (secs, w = 'cannon', on = true) => { for (let i = 0; i < secs * 60; i++) { const h = s.hulks[0] ?? e; s.step(down(s, h.x, h.z, w, on)); for (const x of s.drain()) if (x.type === 'broke' || (x.type === 'kill' && x.kind === 'soft')) { seen.push([x.type, s.time, !!x.hulk]); return; } } };
  const t0 = s.time; fire(5); assert.equal(seen[0]?.[0], 'broke'); assert.ok(seen[0][1] - t0 < 3); assert.equal(s.hulks.length, 1); s.step(null); assert.ok(!s.enemies.includes(e)); assert.equal(s.stats.kills.soft, 1, 'counts once it is stopped');
  const x = s.hulks[0].x; fire(0.5); const low = s.hulks[0].hp; assert.ok(low < s.hulks[0].full); fire(3, 'cannon', false); assert.equal(seen.length, 1, 'does not blow up by itself'); assert.ok(s.hulks[0].hp > low, 'cools down when the firing stops'); assert.ok(Math.abs(s.hulks[0].x - x) < 6);
  const t1 = s.time; fire(8); assert.deepEqual([seen[1]?.[0], seen[1]?.[2]], ['kill', true]); assert.ok(seen[1][1] - t1 > 0.8, 'takes sustained fire'); assert.equal(s.hulks.length, 0); assert.equal(s.stats.kills.soft, 1, 'and not twice');
  const r = fresh(), c = foe(r, 'soft', 24, 0); let broke = 0, killed = 0; for (let i = 0; i < 240 && !killed; i++) { r.step(down(r, c.x, c.z, 'rockets')); for (const v of r.drain()) { if (v.type === 'broke') broke++; if (v.type === 'kill') killed++; } } assert.deepEqual([broke, killed], [0, 1]);
});
test('no two missions open alike: directions, times, numbers and the order of vehicles differ', () => {
  const openings = new Set(), first = new Set(), orders = new Set(), stands = new Set(); for (let seed = 1; seed <= 9; seed++) { const s = new Sim({ seed, tuning: TUNING, options: defaults() }), come = [], order = []; while (!s.outcome && s.time < 420) { for (const m of s.squad) { m.alive = true; m.hp = 1e5; } s.step(null); for (const e of s.enemies) if (!e.noted) { e.noted = true; if (e.type === 'soldier') { if (come.length < 3) come.push(Math.round(Math.atan2(e.x - s.center.x, -(e.z - s.center.z)) / (Math.PI / 4)) & 7); } else if (!s.finale) { if (!order.length) first.add(Math.round(s.time / 5)); order.push(e.type[0]); } } if (s.finale) stands.add(JSON.stringify(s.finale.vehicles.map(([at, kind]) => [kind, Math.round(at)]))); s.drain(); if (s.finale) break; } openings.add(s.level.sides.join() + come.join()); orders.add(order.join('')); }
  console.log('openings', openings.size, 'first vehicle', first.size, 'orders', [...orders], 'last stands', stands.size); assert.ok(openings.size >= 6, `${openings.size}`); assert.ok(first.size >= 5, `${first.size}`); assert.ok(orders.size >= 3); assert.ok(stands.size >= 8, `${stands.size}`);
});
test('the play area stays steady when the phone corrects its map, and never jumps or tilts', async () => {
  const { Hold } = await import('../src/track/hold.js'), T = await import('../vendor/three.module.js'), up = new T.Vector3(0, 1, 0), tilt = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), 0.05);
  // The phone sways by hand. fix(t): how the phone's map is shifted. both: whether phone and pin are corrected together.
  const run = (fix, both, secs = 12) => { const h = new Hold(); let was = null, step = 0, end = 0, next = 0, s; for (let i = 0; i < secs * 60; i++) { const t = i / 60, sway = new T.Vector3(0.04 * Math.sin(t * 2.1), 1.5 + 0.02 * Math.sin(t * 3.3), 0.8 + 0.03 * Math.sin(t * 1.7)), look = new T.Quaternion().setFromAxisAngle(up, 0.2 * Math.sin(t * 1.3)); if (t >= next) s = fix(t); // the map only changes with an AR update
    const turn = new T.Quaternion().setFromAxisAngle(up, s.yaw), move = (v) => v.clone().applyQuaternion(turn).add(s.pos), pin = move(new T.Vector3(0, 0, -0.3)), cam = both ? move(sway) : sway, camQ = both ? turn.clone().multiply(look) : look;
    if (t >= next) { h.add(pin, turn.clone().multiply(tilt), cam, camQ, t); next += 1 / 30; } const g = h.get(t), inv = both ? turn.clone().invert() : new T.Quaternion(), seen = both ? g.pos.clone().sub(s.pos).applyQuaternion(inv) : g.pos.clone(); assert.ok(Math.abs(g.quat.x) + Math.abs(g.quat.z) < 1e-9, 'stays level');
    if (was) step = Math.max(step, Math.abs(seen.y - was.y)); was = seen; end = seen.distanceTo(new T.Vector3(0, 0, -0.3)); } return { step, end, worst: h.worst }; };
  const jump = (y, yaw = 0) => (t) => ({ pos: new T.Vector3(t > 4 ? y / 2 : 0, t > 4 ? y : 0, 0), yaw: t > 4 ? yaw : 0 });
  const calm = run(() => ({ pos: new T.Vector3(), yaw: 0 }), false); assert.ok(calm.step < 1e-9 && calm.end < 1e-9);
  const together = run(jump(0.12, 0.06), true); console.log('steady together', together); assert.ok(together.step < 0.006, 'nothing seems to move'); assert.ok(together.end < 0.01);
  const alone = run(jump(0.1), false); console.log('steady alone', alone); assert.ok(alone.step < 0.0006, 'glides at 2.5 cm a second'); assert.ok(alone.end > 0.1, 'and gets there'); assert.ok(alone.worst > 0.1);
  const creep = run((t) => ({ pos: new T.Vector3(0, 0.004 * t, 0), yaw: 0 }), true); console.log('steady creep', creep); assert.ok(creep.end < 0.01, 'slow corrections leave no gap');
});
test('the room scan needs several directions, some movement and a settled height', async () => {
  const { Scan } = await import('../src/track/scan.js'), go = (o) => { const s = new Scan(); let n = 0; for (; n < 900 && !s.done; n++) { const t = n / 30, a = o.turn * Math.sin(t * 0.7); s.add({ x: o.walk * Math.sin(t * 0.5), y: 1.4, z: 0.5 }, new Vec(Math.sin(a) * 0.7, -0.7, -Math.cos(a) * 0.7), { x: Math.sin(a) * 1.4, y: -0.01 * Math.sin(t) + (o.rough ? 0.05 * (n % 2) : 0), z: -Math.cos(a) * 1.4 + t * 0.03 }); } return [s.done, n / 30]; }; function Vec(x, y, z) { Object.assign(this, { x, y, z }); }
  const good = go({ turn: 1.3, walk: 0.4 }); console.log('steady scan', good); assert.ok(good[0] && good[1] > 2 && good[1] < 14); assert.equal(go({ turn: 0, walk: 0.4 })[0], false); assert.equal(go({ turn: 1.3, walk: 0 })[0], false); assert.equal(go({ turn: 1.3, walk: 0.4, rough: true })[0], false);
});
test('a marked rectangle follows the pin while it is being set', async () => {
  const { Placement } = await import('../src/placement.js'), T = await import('../vendor/three.module.js'), p = new Placement(new T.Scene()), cam = { position: new T.Vector3(0, 1.5, 1) }, q = new T.Quaternion(), at = (x, z, y = 0) => new T.Vector3(x, y, z);
  for (const y of [0, 0.004, -0.003, 0.03, 0.002, 0.001]) p.update(at(-0.5, -0.5, y), cam); p.set(); assert.ok(Math.abs(p.a.y) < 0.004, 'one odd reading does not set the height'); p.follow({ pos: at(-0.5, -0.5), quat: q });
  p.update(at(0.5, -0.5), cam); p.set(); p.update(at(0, 0.3), cam); p.set(); assert.equal(p.step, 'adjust'); p.raise(0.75); const before = p.surface(); p.follow({ pos: at(-0.4, -0.5, 0.05), quat: q }); const after = p.surface(); assert.ok(Math.abs(after.position.y - before.position.y - 0.05) < 1e-6 && Math.abs(after.position.x - before.position.x - 0.1) < 1e-6); assert.equal(p.lift, 0.75);
  p.back(); p.back(); p.back(); assert.equal(p.step, 'a'); assert.equal(p.root.position.length(), 0);
});
test('the play area can be raised above the surface it was marked on', async () => {
  const { Placement, TABLE, LIMIT } = await import('../src/placement.js'), THREE = await import('../vendor/three.module.js'), p = new Placement(new THREE.Scene()), cam = { position: new THREE.Vector3(0, 1.5, 1) };
  p.update(new THREE.Vector3(0, -0.2, 0), cam); p.quick(cam); p.raise(TABLE); assert.ok(Math.abs(p.group.position.y - (TABLE - 0.2)) < 1e-9); p.resize('x', 0.05); assert.ok(Math.abs(p.group.position.y - (TABLE - 0.2)) < 1e-9); p.raise(9); assert.equal(p.lift, LIMIT.lift); p.raise(-1); assert.equal(p.lift, 0); assert.ok(Math.abs(p.group.position.y + 0.2) < 1e-9); p.raise(0.5); p.back(); assert.equal(p.lift, 0);
});

test('plants stay cheap and closed, and crops grow clear of roads and everything standing', async () => {
  const { PLANTS, crops } = await import('../src/view/plants.js'), { DESERT } = await import('../src/view/desert.js'), { CROPS } = await import('../src/sim/crops.js'), LV = await import('../src/sim/level.js');
  const outward = (g) => { const p = g.attributes.position.array, N = g.attributes.normal.array, I = g.index.array; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => I[t + k] * 3), u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (n.reduce((s, x, k) => s + x * (N[a + k] + N[b + k] + N[c + k]), 0) <= 0) return false; } return true; };
  for (const [name, make] of Object.entries(PLANTS)) { const g = make(); assert.ok(g.index.count / 3 <= 70, name + ' has too many triangles'); assert.ok(outward(g), name + ' has a face inside out'); }
  for (const [name, make] of Object.entries(DESERT)) { const g = make(); assert.ok(g.index.count / 3 <= 140, name + ' has too many triangles'); assert.ok(outward(g), name + ' has a face inside out'); }
  for (const m of Object.keys(MISSIONS)) for (let seed = 1; seed <= 4; seed++) {
    const L = makeLevel(m, seed); assert.ok(L.rows.length > ({ village: 80, canyon: 15 }[L.land] ?? -1), 'hardly any crops'); /* the canyon only has gardens, and nobody farms an airfield */ let tris = 0; for (const { geo } of crops(L.rows, { tile: 100, height: () => 0 })) tris += geo.index.count / 3; assert.ok(tris < 20000, 'crops cost ' + tris);
    for (const { a, b } of L.rows) for (let t = 0; t <= 1; t += 0.1) { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; assert.ok(roadDist(x, z) > LV.ROAD / 2 + 1, 'crop on a road'); /* each map has its own width */ for (const h of L.buildings) assert.ok(Math.hypot(h.x - x, h.z - z) > Math.min(h.hw, h.hd), 'crop in a house'); }
  }
  assert.ok(CROPS.grain.high > CROPS.roots.high);
});

test('crops make people harder to hit, more so when tall or crouching, until a vehicle flattens them', () => {
  const s = new Sim({ seed: 6, tuning: TUNING, options: defaults() }), L = s.level, mid = (kind) => { const r = L.rows.find((q) => q.kind === kind); return { x: (r.a[0] + r.b[0]) / 2, z: (r.a[1] + r.b[1]) / 2 }; }, grain = mid('grain'), roots = mid('roots');
  const up = s.veiled(grain), down = s.veiled({ ...grain, crouch: true }); assert.ok(down < up && up < 1); assert.ok(s.veiled(roots) > up); assert.ok(down > 0.4); assert.equal(s.veiled({ x: 0, z: 0 }), 1);
  s.flatten({ ...grain, yaw: 0 }); assert.equal(s.veiled(grain), 1);
});
