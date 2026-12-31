// The weapons a loadout can hold, each fired in a real mission at targets on open ground.  The squad holds its fire.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { defaults } from '../src/options.js'; import { SLOTS, equip, standard, tankers } from '../src/arsenal.js'; import { SIGHTS, MARKS } from '../src/view/reticle.js'; import { coastAt, heightAt, OBJECTIVE } from '../src/sim/level.js';
const fresh = (fit = {}, o = {}) => { const s = new Sim({ seed: 3, tuning: equip(TUNING, { ...standard(), ...fit }), options: { ...defaults(), ...o } }); while (s.phase === 'insert') s.step(null); s.enemies = []; s.nextWave = 1e9; s.level.props = []; s.level.buildings = []; s.level.block.fill(0); s.level.tall.fill(0); for (const m of s.squad) { m.hp = 1e6; m.launchAt = m.fragAt = 1e9; m.rpgAt = Infinity; } s.T.squad = { ...s.T.squad, vs: { soldier: 0, soft: 0, armour: 0 } }; s.drain(); return s; };
const at = (x, z, weapon, trigger = true) => ({ origin: { x, y: 300, z }, dir: { x: 0, y: -1, z: 0 }, weapon, trigger });
const foe = (s, type, dx, dz) => { const e = { id: 9000 + s.enemies.length, type, x: s.center.x + dx, z: s.center.z + dz, yaw: 0, hp: TUNING.enemies[type].hp, cool: 1e9, range: 1, strafe: 1, role: 'base' }; s.enemies.push(e); return e; };
// Keeps the targets where they are, so that only the weapon decides.
const hold = (s, secs, input, each) => { const still = s.enemies.map((e) => [e, e.x, e.z]); for (let i = 0; i < secs * 60; i++) { s.step(input(i)); for (const [e, x, z] of still) { e.x = x; e.z = z; } if (each?.(i)) return i / 60; } };
const KEY = Object.fromEntries(Object.values(SLOTS).flatMap((s) => Object.keys(s.weapons).map((id) => [id, s.key]))), SLOT = Object.fromEntries(Object.entries(SLOTS).flatMap(([k, s]) => Object.keys(s.weapons).map((id) => [id, k])));
// Rounds that have to hit before the target is stopped.
function rounds(id, type) {
  const s = fresh({ [SLOT[id]]: id }), e = foe(s, type, 60, 0), key = KEY[id]; let n = 0; const W = s.T.weapons[key];
  while (e.hp > 0 && n < 80) { s.impact({ weapon: key, who: 0, from: { x: e.x, y: 200, z: e.z }, to: { x: e.x, y: heightAt(e.x, e.z), z: e.z } }); n++; e.panic = 1e9; } return W.burst ? null : n;
}
test('hits needed to stop a soldier, a car and a tank', () => {
  const want = { g20: [2, 18, null], g25: [1, 10, null], g30: [1, 6, null], r70: [1, 1, 49], r70f: [1, 2, null], r57: [1, 3, null], r68: [1, 2, null], r80: [1, 1, 7], m114: [1, 1, 1], m129: [1, 1, 1] };
  const got = Object.fromEntries(Object.keys(want).map((id) => [id, ['soldier', 'soft', 'armour'].map((t) => { const n = rounds(id, t); return n >= 80 ? null : n; })])); assert.deepEqual(got, want);
});
test('the guns differ in pace and in how long they last', () => {
  const run = (id) => { const s = fresh({ gun: id }); let shots = 0, hot = 0; for (let i = 0; i < 1800 && !hot; i++) { s.step(at(s.center.x + 60, s.center.z, 'cannon')); for (const e of s.drain()) { if (e.type === 'fire') shots++; if (e.type === 'overheat') hot = i / 60; } } return [Math.round(shots / hot), hot]; };
  const a = run('g20'), b = run('g25'), c = run('g30'); assert.deepEqual([a[0], b[0], c[0]], [20, 20, 10]); assert.ok(a[1] > 15 && a[1] < 18, `20 mm ${a[1]}`); assert.ok(Math.abs(b[1] / a[1] - 0.5) < 0.06, `25 mm ${b[1]}`); assert.ok(c[1] < b[1] && c[1] > b[1] * 0.7, `30 mm ${c[1]}`);
});
test('57 mm: seven in a row while Fire is held, then one at a time as they reload', () => {
  const s = fresh({ rocket: 'r57' }), when = []; for (let i = 0; i < 300; i++) { s.step(at(s.center.x + 60, s.center.z, 'rockets')); for (const e of s.drain()) if (e.type === 'fire') when.push(i / 60); }
  assert.ok(when.filter((t) => t < 1.1).length >= 7 && when.filter((t) => t < 1.1).length <= 9, String(when)); const late = when.filter((t) => t > 2); for (let i = 1; i < late.length; i++) assert.ok(Math.abs(late[i] - late[i - 1] - 0.5) < 0.04, String(late));
  for (let i = 0; i < 240; i++) s.step(at(s.center.x + 60, s.center.z, 'rockets', false)); assert.equal(s.weapons.rockets.ammo, 7); assert.equal(s.weapons.rockets.reload, 0);
});
test('68 mm: holding loads up to five, letting go fires them together over a wide ring', () => {
  const go = (secs) => { const s = fresh({ rocket: 'r68' }), shots = [], x = s.center.x + 70, z = s.center.z; for (let i = 0; i < (secs + 0.1) * 60; i++) { s.step(at(x, z, 'rockets', i < secs * 60)); for (const e of s.drain()) if (e.type === 'fire') shots.push([i, Math.hypot(e.s.to.x - x, e.s.to.z - z)]); } return [shots, s]; };
  assert.equal(go(0.02)[0].length, 1); assert.equal(go(0.6)[0].length, 3); const [five, s] = go(3); assert.equal(five.length, 5); assert.equal(new Set(five.map(([i]) => i)).size, 1, 'all at once'); assert.equal(s.weapons.rockets.ammo, 0);
  const W = s.T.weapons.rockets, wide = Math.max(...five.map(([, r]) => r)); assert.ok(wide > 5 && wide < 11, String(wide)); const area = ((W.fan + W.splash) / TUNING.weapons.rockets.splash) ** 2; assert.ok(area > 3 && area < 4, `${area} times the standard rocket`);
  // Reloads one by one, and what is loaded is kept when another weapon is picked up.
  let n = 0; for (let i = 0; i < 5.2 * 60; i++) s.step(at(s.center.x, s.center.z + 60, 'cannon', false)); assert.equal(s.weapons.rockets.ammo, 5); for (let i = 0; i < 60; i++) s.step(at(s.center.x + 60, s.center.z, 'rockets')); for (let i = 0; i < 30; i++) s.step(at(s.center.x + 60, s.center.z, 'cannon', false)); for (const e of s.drain()) if (e.type === 'fire') n++; assert.equal(n, 0); assert.equal(s.weapons.rockets.ammo, 5);
});
test('80 mm: reloads twice as fast as the standard rocket and has no blast', () => {
  assert.ok(Math.abs(TUNING.arms.r80.reload * 2 - TUNING.weapons.rockets.reload) < 0.02); const s = fresh({ rocket: 'r80' }), e = foe(s, 'soldier', 60, 0), miss = 4; s.impact({ weapon: 'rockets', who: 0, from: { x: e.x, y: 200, z: e.z }, to: { x: e.x + miss, y: heightAt(e.x + miss, e.z), z: e.z } }); assert.equal(e.hp, 30);
});
test('fire rocket: burns about 7 seconds, hurts who is in it, and keeps others out', () => {
  const s = fresh({ rocket: 'r70f' }), x = s.center.x + 60, z = s.center.z - 40; s.solid = { at: () => [] }; const at = (x, z) => s.impact({ weapon: 'rockets', who: 0, from: { x, y: 200, z }, to: { x, y: heightAt(x, z), z } }), light = () => at(x, z); at(x, coastAt(x) + 5); assert.equal(s.fires.length, 0, 'the sea does not burn'); light(); assert.equal(s.fires.length, 1);
  const inside = foe(s, 'soft', 60, -40); inside.hp = 1e5; inside.x = x; let out = 0; hold(s, 9, () => null, (i) => { if (!s.fires.length && !out) out = i / 60; }); assert.ok(out > 6 && out < 8, String(out)); assert.ok(1e5 - inside.hp > 90 && 1e5 - inside.hp < 105, String(1e5 - inside.hp));
  // Someone heading straight through goes round instead; a driver stops first and then dares.
  s.enemies = []; light(); const f = s.fires[0]; for (const type of ['soldier', 'soft']) for (const [dx, dz] of [[-9, 0], [0, 9], [6.5, 6.5]]) { const e = { id: 5, type, x: x + dx, z: z + dz }, [vx, vz, speed] = s.shy(e, -dx, -dz, 8), l = Math.hypot(vx, vz); if (type === 'soft') assert.equal(speed, 0); else assert.ok((vx * -dx + vz * -dz) / l / Math.hypot(dx, dz) < 0.1, 'not towards the middle'); f.dares = {}; }
  const car = { id: 6, type: 'soft', x: x - 9, z }; assert.equal(s.shy(car, 1, 0, 8)[2], 0); s.time += 4.1; assert.equal(s.shy(car, 1, 0, 8)[2], 8); assert.ok(s.inside(x, z) === f, 'the squad walks round it');
});
test('laser missile: goes where the crosshair is when it lands, also to a second target', () => {
  const s = fresh({ missile: 'm129' }), a = foe(s, 'armour', 50, 0), b = foe(s, 'armour', 50, 45); s.step(at(a.x, a.z, 'atgm', false)); s.step(at(a.x, a.z, 'atgm')); hold(s, 4, (i) => i < 20 ? at(a.x, a.z, 'atgm', false) : at(b.x, b.z, 'atgm', false)); assert.equal(a.hp, 600, 'left alone'); assert.ok(b.hp <= 0, 'hit');
  const t = fresh(), c = foe(t, 'armour', 50, 0), d = foe(t, 'armour', 50, 45); t.step(at(c.x, c.z, 'atgm', false)); t.step(at(c.x, c.z, 'atgm')); hold(t, 4, () => at(d.x, d.z, 'atgm', false)); assert.ok(c.hp <= 0 && d.hp === 600, 'the standard one is fire and forget');
});
test('airburst: stops most soldiers and cars over a wide circle, never a tank', () => {
  let men = 0, cars = 0, far = 0; const N = 24, wide = TUNING.arms.m179.burst.radius; for (let k = 0; k < 4; k++) { const s = fresh({ missile: 'm179' }), X = s.center.x + 60, Z = s.center.z + k * 9 - 14, list = Array.from({ length: N }, (_, i) => { const r = Math.sqrt((i + 0.5) / N) * wide * 0.95, a = i * 2.4; return foe(s, i % 2 ? 'soldier' : 'soft', X + Math.sin(a) * r - s.center.x, Z + Math.cos(a) * r - s.center.z); }), tank = foe(s, 'armour', 60, Z - s.center.z), away = foe(s, 'soldier', X + wide + 6 - s.center.x, Z - s.center.z);
    s.step(at(X, Z, 'atgm', false)); s.step(at(X, Z, 'atgm')); hold(s, 4, () => at(X, Z, 'atgm', false)); men += list.filter((e) => e.type === 'soldier' && e.hp <= 0).length; cars += list.filter((e) => e.type === 'soft' && e.hp <= 0).length; assert.equal(tank.hp, 600); far += away.hp; }
  console.log(`airburst: soldiers ${Math.round(men / N / 2 * 100)}%, cars ${Math.round(cars / N / 2 * 100)}%`); assert.ok(men / N / 2 > 0.7 && men / N / 2 < 0.98); assert.ok(cars / N / 2 > 0.7); assert.equal(far, 120, 'untouched six metres outside');
});
test('the airburst warns about the radar before the part is out, and can destroy it afterwards', () => {
  const s = fresh({ missile: 'm179' }), burst = () => s.impact({ weapon: 'atgm', who: 0, to: { x: OBJECTIVE.x + 8, y: 40, z: OBJECTIVE.z } }); s.center.x = OBJECTIVE.x; s.center.z = OBJECTIVE.z; burst(); assert.ok(s.drain().some((e) => e.type === 'careful') && !s.detonated); s.taken = true; burst(); assert.ok(s.detonated);
});
test('no weapon harms our own men when friendly fire is off, and every one does when it is full', () => {
  for (const [slot, S] of Object.entries(SLOTS)) for (const id of Object.keys(S.weapons)) for (const friendly of ['off', 'full']) { const s = fresh({ [slot]: id }, { friendly }), m = s.squad[0]; for (let i = 0; i < 8; i++) s.impact({ weapon: S.key, who: 0, from: { x: m.x, y: 200, z: m.z }, to: { x: m.x, y: heightAt(m.x, m.z), z: m.z } }); for (let i = 0; i < 60; i++) { s.time += 1 / 60; s.flames(); } assert.equal(m.hp < 1e6, friendly === 'full', `${id} ${friendly}`); }
});
test('the pilot page can tell which weapons stop a tank', () => { assert.deepEqual(tankers(equip(TUNING, null).weapons), ['Huntsman']); assert.deepEqual(tankers(equip(TUNING, { rocket: 'r80', missile: 'm129' }).weapons), ['Bodkin', 'Piper']); assert.deepEqual(tankers(equip(TUNING, { rocket: 'r57', missile: 'm179' }).weapons), []); });
test('every weapon has its own sight, and the ring under it is as wide as what it affects', () => {
  const ids = Object.values(SLOTS).flatMap((s) => Object.keys(s.weapons)); assert.deepEqual(Object.keys(SIGHTS).sort(), [...ids].sort()); assert.deepEqual(Object.keys(MARKS).sort(), [...ids].sort());
  assert.equal(new Set(Object.values(SIGHTS)).size, ids.length); assert.equal(new Set(Object.values(MARKS).map((m) => JSON.stringify(m))).size, ids.length);
  const wide = Object.fromEntries(ids.map((id) => { const s = fresh({ [SLOT[id]]: id }); return [id, s.footprint(KEY[id])]; })); for (const id of ['g20', 'g25', 'g30', 'r80']) assert.ok(wide[id] < 3.5, id); assert.ok(wide.r70 > 6 && wide.m129 > wide.m114 && wide.m179 > 3 * wide.m114);
  const s = fresh({ [SLOT.r68]: 'r68' }), one = s.footprint('rockets'); s.weapons.rockets.loaded = 5; assert.ok(s.footprint('rockets') > one * 1.5);
});
