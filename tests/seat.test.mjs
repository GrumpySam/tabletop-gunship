import test from 'node:test'; import assert from 'node:assert/strict'; import * as THREE from '../vendor/three.module.js';
import { Seat, Sense, SEAT, pointing, pageAngle } from '../src/track/seat.js'; import { loading, Gauge } from '../src/view/reticle.js'; import { TUNING } from '../src/tuning.js'; import { equip } from '../src/arsenal.js';
const RAD = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z), held = (yaw, pitch, roll = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * RAD, yaw * RAD, roll * RAD, 'YXZ'));
const looks = (s) => V(0, 0, -1).applyQuaternion(s.view), spot = (s) => s.ground(V(0, 0, 0)).clone(), run = (s, secs, fly = 0) => { for (let i = 0; i < secs * 60; i++) s.step(1 / 60, fly); }, lean = (s) => { const f = looks(s), r = f.clone().cross(V(0, 1, 0)).normalize(); return Math.asin(V(0, 1, 0).applyQuaternion(s.view).dot(r)) / RAD; };

// Where the middle of the battlefield and its nearest edge are in the player's own surroundings, in degrees below level.
const below = (s, p) => -Math.asin(s.room(p.clone().sub(s.eye).normalize()).y) / RAD, middle = (s) => below(s, V(0, 0, 0)), edge = (s) => below(s, V(Math.max(-s.half, Math.min(s.half, s.eye.x)), 0, Math.max(-s.half, Math.min(s.half, s.eye.z))));

test('sitting down, the squad is where the phone pointed at the start, but never down at the lap', () => {
  for (const q of [held(0, 0), held(130, -25), held(-70, 75), held(20, -20, 90)]) {
    const s = new Seat(); s.hold(q); run(s, 0.1); assert.ok(spot(s).length() < 0.01, `${spot(s).toArray()}`); assert.ok(Math.abs(lean(s)) < 1, 'level');
    // The player's own right is right in the view, about degree for degree.
    s.hold(q.clone().multiply(held(-6, 0))); s.step(1 / 60); const mid = V(0, 0, 0).sub(s.eye).normalize(); assert.ok(Math.abs(looks(s).angleTo(mid) / RAD - 6) < 0.2); assert.ok(spot(s).x > 0.05, 'to the right');
    s.hold(q.clone().multiply(held(0, 6))); s.step(1 / 60); assert.ok(spot(s).z < -0.05, 'further away');
  }
  // Held like a book, or flat in the lap, and turned any way: straight ahead, 30 degrees below level.
  for (const [yaw, pitch, roll] of [[0, -50, 0], [130, -60, 8], [200, -88, 0], [-40, -89.9, 0]]) { const s = new Seat(); s.hold(held(yaw, pitch, roll)); run(s, 1); assert.ok(Math.abs(middle(s) - SEAT.low) < 0.5, `${pitch}: ${middle(s)}`); assert.ok(s.under > 1, 'the phone points below it'); for (let p = pitch; p <= -30; p += 0.5) { s.hold(held(yaw, p)); s.step(1 / 60); } assert.ok(spot(s).length() < 0.15, `lifted, there is the squad: ${spot(s).toArray()}`); assert.equal(s.under, 0); }
});
test('sitting down, the battlefield comes along when the phone turns past it, but not down', () => {
  const s = new Seat(), q = held(0, -30); s.hold(q); for (let a = 0; a <= 170; a += 0.5) { s.hold(held(-a, -30)); s.step(1 / 60); const p = spot(s); assert.ok(Math.abs(p.x) < s.half + 0.2 && Math.abs(p.z) < s.half + 0.2, `${a}: ${p.toArray()}`); }
  assert.ok(Math.abs(lean(s)) < 12, 'still about level'); const at = looks(s); s.hold(held(-150, -30)); s.step(1 / 60); assert.ok(looks(s).angleTo(at) / RAD > 14, 'turning back is followed at once');
  for (let a = -30; a <= 89; a += 1) { s.hold(held(-150, a)); s.step(1 / 60); } assert.ok(middle(s) < -60, 'up to the ceiling, for somebody who lies down'); for (let a = 89; a >= -90; a -= 1) { s.hold(held(-150, a)); s.step(1 / 60); } run(s, 5); assert.ok(middle(s) < SEAT.low + 1, `${middle(s)}`); assert.ok(s.under > 30);
});
test('sitting down, five minutes of play never bring the battlefield into the lap', () => {
  let q = 7; const R = () => (q = q * 16807 % 2147483647) / 2147483647; for (let game = 0; game < 4; game++) {
    const s = new Seat(), h = s.half; let yaw = 0, pitch = -55, to = V(0, 0, 0), until = 0, lap = 0, worst = 0, aside = 0; s.hold(held(yaw, pitch)); s.cruise = true; const az = (v) => Math.atan2(-v.x, -v.z) / RAD, el = (v) => Math.asin(v.y) / RAD;
    for (let i = 0; i < 300 * 60; i++) { const t = i / 60; if (t > until) { to = V((R() - 0.5) * h * 1.8, 0, (R() - 0.5) * h * 1.8); until = t + 2 + R() * 5; if (R() < 0.08) { lap = t + 1.5; until = t + 5; } }
      if (t < lap) pitch += (-85 - pitch) * 0.08; else { const f = looks(s), g = to.clone().sub(s.eye).normalize(), lim = (v) => Math.max(-1.2, Math.min(1.2, v * 0.12)), dy = az(g) - az(f); yaw += lim(dy - Math.round(dy / 360) * 360); pitch = Math.max(-89, Math.min(60, pitch + lim(el(g) - el(f)))); }
      s.hold(held(yaw, pitch)); s.step(1 / 60, i % 2400 < 200 ? 1 : 0); worst = Math.max(worst, edge(s)); const m = s.middle(V(0, 0, 0)); aside = Math.max(aside, m.angleTo(s.front) / RAD); }
    assert.ok(worst < 56, `the near edge, at its lowest ${worst}`); assert.ok(aside < 26, `away from its place, ${aside}`); }
});
test('flying round keeps the crosshair on the same spot and shows it from the other side', () => {
  const s = new Seat(); s.hold(held(0, -40)); s.hold(held(-9, -36)); run(s, 0.2); const p = spot(s), from = s.eye.clone(); run(s, 4, 1); run(s, 2); assert.ok(spot(s).distanceTo(p) < 0.004, `${spot(s).distanceTo(p)}`);
  const turned = Math.atan2(s.eye.x, s.eye.z) / RAD; assert.ok(turned > 85 && turned < 105, `to the right, ${turned}`); assert.ok(Math.abs(s.eye.length() / from.length() - 1) < 0.12 && Math.abs(s.eye.y - from.y) < 1e-6); assert.equal(s.speed, 0, 'and it comes to a stop'); run(s, 6); assert.ok(Math.abs(lean(s)) < 2, 'level again');
});
test('sitting down, the helicopter flies its own way round, never over the player\'s lap, and the crosshair stays put', () => {
  const s = new Seat(); s.hold(held(0, -30)); s.hold(held(-5, -29)); run(s, 0.2); const p = spot(s), paused = s.round; run(s, 5); assert.equal(s.round, paused, 'not while paused'); s.cruise = true; let off = 0, near = 9, fast = 0;
  for (let i = 0; i < 960 * 60; i++) { const was = s.eye.clone(); s.step(1 / 60); off = Math.max(off, spot(s).distanceTo(p)); fast = Math.max(fast, was.distanceTo(s.eye) * 60); near = Math.min(near, Math.hypot(Math.max(0, Math.abs(s.eye.x) - s.half), Math.max(0, Math.abs(s.eye.z) - s.half))); }
  assert.ok(s.round / RAD > 400, `all the way round, ${s.round / RAD}`); assert.ok(off < 0.001, `${off}`); assert.ok(near > 0.75, `the near edge, ${near}`); assert.ok(fast < 0.04, `slowly, ${fast}`);
  const at = s.round; run(s, 2, -1); assert.ok((at - s.round) / RAD > 35, 'an arrow is much faster'); const then = s.round; run(s, 5); assert.ok(s.round < then - 3 * RAD, 'and the helicopter goes on that way'); assert.ok(spot(s).distanceTo(p) < 0.001);
  // Aimed at the very edge for half a lap, the spot gives way, slowly, so that the battlefield does not come down over the player.
  const e = new Seat(); e.hold(held(0, -30)); for (let a = 0; a < 11; a += 0.1) { e.hold(held(0, -30 - a)); e.step(1 / 60); } e.cruise = true; let rate = 0, low = 0; for (let i = 0; i < 480 * 60; i++) { const was = spot(e); e.step(1 / 60); rate = Math.max(rate, spot(e).distanceTo(was) * 60); low = Math.max(low, middle(e)); } assert.ok(low < SEAT.low + SEAT.sink[1] + 0.1, `${low}`); assert.ok(rate < 0.025, `${rate}`);
});
test('sitting down, the helicopter hovers while shooting, and then only the phone moves the aim', () => {
  const s = new Seat(); s.hold(held(0, -30)); s.cruise = true; run(s, 60); s.hold(held(-6, -33)); s.step(1 / 60); const shoot = (secs, fly = 0) => { for (let i = 0; i < secs * 60; i++) { s.shoot(); s.step(1 / 60, fly); } };
  assert.ok(Math.abs(s.speed) / RAD > 0.3, 'drifting'); shoot(0.9); assert.equal(s.speed, 0, 'soon still'); const e = s.eye.clone(), m = s.middle(V(0, 0, 0)); for (let i = 0; i < 120; i++) { s.hold(held(-6 + 3 * Math.sin(i / 9), -33 + 2 * Math.sin(i / 13))); shoot(1 / 60); } assert.deepEqual(s.eye, e); assert.ok(s.middle(V(0, 0, 0)).angleTo(m) / RAD < 0.05, 'the battlefield stays exactly where it is');
  run(s, 2); assert.equal(s.speed, 0, 'and for a moment after the last shot'); run(s, 0.6); const slow = Math.abs(s.speed); run(s, 0.5); assert.ok(Math.abs(s.speed) > slow && Math.abs(s.speed) / RAD < 0.4, 'off again gently'); run(s, 6); assert.ok(Math.abs(s.speed) / RAD > 0.3); shoot(2, 1); assert.ok(s.speed / RAD > 20, 'the arrows fly it all the same');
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
