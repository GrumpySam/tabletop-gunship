import test from 'node:test'; import assert from 'node:assert/strict'; import * as THREE from '../vendor/three.module.js';
import { Seat, Sense, SEAT, pointing, pageAngle } from '../src/track/seat.js'; import { loading, Gauge } from '../src/view/reticle.js'; import { TUNING } from '../src/tuning.js'; import { equip } from '../src/arsenal.js';
const RAD = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z), held = (yaw, pitch, roll = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * RAD, yaw * RAD, roll * RAD, 'YXZ'));
const looks = (s) => V(0, 0, -1).applyQuaternion(s.view), spot = (s) => s.ground(V(0, 0, 0)).clone(), run = (s, secs, fly = 0) => { for (let i = 0; i < secs * 60; i++) s.step(1 / 60, fly); }, lean = (s) => { const f = looks(s), r = f.clone().cross(V(0, 1, 0)).normalize(); return Math.asin(V(0, 1, 0).applyQuaternion(s.view).dot(r)) / RAD; };

test('sitting down, the squad is where the phone pointed at the start, however it was held', () => {
  for (const q of [held(0, 0), held(130, -50), held(-70, 75), held(20, -20, 90), held(200, -88, 30)]) {
    const s = new Seat(); s.hold(q); run(s, 0.1); assert.ok(spot(s).length() < 0.01, `${spot(s).toArray()}`); assert.ok(Math.abs(lean(s)) < 1, 'level');
    // The player's own right is right in the view, degree for degree.
    s.hold(q.clone().multiply(held(-6, 0))); s.step(1 / 60); const mid = V(0, 0, 0).sub(s.eye).normalize(); assert.ok(Math.abs(looks(s).angleTo(mid) / RAD - 6) < 0.2); assert.ok(spot(s).x > 0.05, 'to the right');
    s.hold(q.clone().multiply(held(0, 6))); s.step(1 / 60); assert.ok(spot(s).z < -0.05, 'further away');
  }
});
test('sitting down, the aim cannot leave the battlefield, and turning too far moves the resting place along', () => {
  const s = new Seat(), q = held(0, -30); s.hold(q); for (let a = 0; a <= 170; a += 0.5) { s.hold(held(-a, -30)); s.step(1 / 60); const p = spot(s); assert.ok(Math.abs(p.x) < s.half + SEAT.margin + 0.005 && Math.abs(p.z) < s.half + SEAT.margin + 0.005, `${a}: ${p.toArray()}`); }
  assert.ok(Math.abs(lean(s)) < 12, 'still about level'); const edge = looks(s); s.hold(held(-150, -30)); s.step(1 / 60); assert.ok(looks(s).angleTo(edge) / RAD > 14, 'turning back is followed at once');
  for (let a = -30; a <= 89; a += 1) { s.hold(held(-150, a)); s.step(1 / 60); } assert.ok(Math.abs(spot(s).z) <= s.half + SEAT.margin + 0.01, 'also when pointed at the ceiling');
});
test('flying round keeps the crosshair on the same spot and shows it from the other side', () => {
  const s = new Seat(); s.hold(held(0, -40)); s.hold(held(-9, -36)); run(s, 0.2); const p = spot(s), from = s.eye.clone(); run(s, 4, 1); run(s, 2); assert.ok(spot(s).distanceTo(p) < 0.004, `${spot(s).distanceTo(p)}`);
  const turned = Math.atan2(s.eye.x, s.eye.z) / RAD; assert.ok(turned > 85 && turned < 105, `to the right, ${turned}`); assert.ok(Math.abs(s.eye.length() / from.length() - 1) < 0.12 && Math.abs(s.eye.y - from.y) < 1e-6); assert.equal(s.speed, 0, 'and it comes to a stop'); run(s, 6); assert.ok(Math.abs(lean(s)) < 2, 'level again');
});
test('sitting down, the helicopter flies its own way round, never over the player\'s lap, and the crosshair stays put', () => {
  const s = new Seat(); s.hold(held(0, -40)); s.hold(held(-9, -36)); run(s, 0.2); const p = spot(s), paused = s.round; run(s, 5); assert.equal(s.round, paused, 'not while paused'); s.cruise = true; let off = 0, near = 9, fast = 0;
  for (let i = 0; i < 150 * 60; i++) { const was = s.eye.clone(); s.step(1 / 60); off = Math.max(off, spot(s).distanceTo(p)); fast = Math.max(fast, was.distanceTo(s.eye) * 60); near = Math.min(near, Math.hypot(Math.max(0, Math.abs(s.eye.x) - s.half), Math.max(0, Math.abs(s.eye.z) - s.half))); }
  assert.ok(s.round / RAD > 400, `all the way round, ${s.round / RAD}`); assert.ok(off < 0.001, `${off}`); assert.ok(near > 0.3, `the near edge, ${near}`); assert.ok(fast < 0.12, `slowly, ${fast}`);
  const at = s.round; run(s, 2, -1); assert.ok((at - s.round) / RAD > 35, 'an arrow is much faster'); const then = s.round; run(s, 5); assert.ok(s.round < then - 5 * RAD, 'and the helicopter goes on that way'); assert.ok(spot(s).distanceTo(p) < 0.001);
});
test('the phone turned the other way round is put right at once, and a tilted hand slowly, without moving the aim', () => {
  const s = new Seat(); s.hold(held(0, -40)); run(s, 0.1); s.hold(held(0, -40, 180)); s.step(1 / 60); s.step(1 / 60); assert.ok(Math.abs(lean(s)) < 2); s.hold(held(0, -40, 195)); s.step(1 / 60); const p = spot(s); assert.ok(Math.abs(lean(s)) > 8); run(s, 12); assert.ok(Math.abs(lean(s)) < 1); assert.ok(spot(s).distanceTo(p) < 0.005);
});
test('the direction a phone reports is read the right way, also with the page on its side', () => {
  const look = (q) => V(0, 0, -1).applyQuaternion(q), up = (q) => V(0, 1, 0).applyQuaternion(q), near = (a, b) => assert.ok(a.distanceTo(b) < 1e-6, `${a.toArray()} ${b.toArray()}`);
  near(look(pointing(0, 90, 0)), V(0, 0, -1)); near(up(pointing(0, 90, 0)), V(0, 1, 0)); near(look(pointing(0, 0, 0)), V(0, -1, 0)); assert.ok(look(pointing(20, 90, 0)).x < -0.3, 'turned to the left'); assert.ok(look(pointing(0, 60, 0)).y < -0.4, 'tipped forward, looking down');
  // On its side, top to the left (gamma -90) and top to the right (gamma 90): whatever number the phone gives, up stays up.
  for (const [g, a] of [[-60, 90], [60, 270]]) for (const said of [90, -90, 270]) { const q = pointing(0, 0, g), angle = pageAngle(q, said); assert.equal(angle, a); assert.ok(up(q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -angle * RAD))).y > 0.8); }
  assert.equal(pageAngle(pointing(0, 90, 0), 0), 0); assert.equal(pageAngle(pointing(0, 0, 0), -90), 270, 'lying flat the phone is believed');
});
test('between the coarse directions the view follows the turning speed, and it does not run off', () => {
  const s = new Sense(), out = new THREE.Quaternion(); let off = 0; for (let i = 0; i < 1200; i++) { const t = i / 60, yaw = 20 * Math.sin(t), rate = 20 * Math.cos(t) + 0.3; s.point(held(Math.round(yaw * 10) / 10, 0), t); s.turning(0, rate * RAD, 0, t); s.get(t, 1 / 60, out); if (i > 60) off = Math.max(off, out.angleTo(held(yaw, 0)) / RAD); } assert.ok(off < 0.45, `${off}`);
  const plain = new Sense(); plain.point(held(0, 0), 0); for (let i = 0; i < 60; i++) { plain.point(held(10, 0), i / 60); plain.get(i / 60, 1 / 60, out); } assert.ok(out.angleTo(held(10, 0)) / RAD < 0.1, 'phones without turning speed');
});
test('the sight tells how far a weapon is with loading, and when it is ready', () => {
  const W = TUNING.weapons, w = (o) => ({ cool: 0, heat: 0, locked: false, ammo: 1, reload: 0, loaded: 0, charge: 0, ...o });
  assert.deepEqual(loading(w({ ammo: Infinity }), W.cannon), { in: 1, of: 1, wait: false, word: '' }); assert.equal(loading(w({ heat: 1, locked: true }), W.cannon).word, 'Cooling'); assert.equal(loading(w({ heat: 1, locked: true }), W.cannon).in, 0); assert.ok(loading(w({ heat: W.cannon.unlock, locked: true }), W.cannon).in > 0.999); assert.equal(loading(w({ heat: 0.9 }), W.cannon).in, 1);
  const half = loading(w({ ammo: 0, reload: W.atgm.reload / 2 }), W.atgm); assert.deepEqual([half.in, half.of, half.wait, half.word], [0.5, 1, true, 'Reloading']);
  const seven = equip(TUNING, { gun: 'g20', rocket: 'r57', missile: 'm114' }).weapons.rockets, some = loading(w({ ammo: 3, reload: seven.reload / 4 }), seven); assert.deepEqual([some.in, some.of, some.wait, some.word], [3.75, 7, false, '']); assert.equal(loading(w({ ammo: 0, reload: seven.reload }), seven).wait, true);
  const g = new Gauge(), page = { wide: 800, high: 400 }, step = (o, key = 'atgm') => g.update(0.1, key, w(o), W[key], page); assert.equal(step({}), ''); assert.equal(g.mesh.visible, false); assert.equal(step({ ammo: 0, reload: 2 }), 'Reloading'); assert.equal(g.mesh.visible, true); assert.equal(step({}), 'Ready'); assert.equal(g.mesh.visible, true); for (let i = 0; i < 12; i++) step({}); assert.equal(step({}), ''); assert.equal(g.mesh.visible, false);
  step({ ammo: 0, reload: 2 }); assert.equal(step({}, 'rockets'), '', 'another weapon in hand is not news');
});
