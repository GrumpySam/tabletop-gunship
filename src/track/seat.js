// Playing from a chair. The phone only has to know which way it points, so there is no camera, no AR and nothing to mark, and it works on
// phones without AR and in Safari on an iPhone. The battlefield hangs in one place in front of the player, far enough out that it is never in
// their lap. The helicopter slowly flies its own way round it, and two buttons fly it faster or the other way, which is what walking round the table does in AR.
import * as THREE from '../../vendor/three.module.js';
import { Clock } from './clock.js';
// The battlefield is 1 metre wide here. gap: from its nearest edge to the helicopter, over the ground, and high: how far above it, both in metres.
// low: the middle of the battlefield is never further below level than this in the room, and sink: how much further it may sink for a while when flying round, freely and at the most, in degrees, and how gently it is held in between, in seconds.
// path: the helicopter's own way round, in degrees a second. It is not a plain circle: sway is how much nearer, higher and faster it gets at times,
// as a share. fly: with an arrow held, in degrees a second. ease, level: seconds.
// hover: shooting brings the helicopter to a stop. stay: how long after the last shot it stays there, on and off: how quickly it stops and starts again, in seconds.
// home: the share of the phone's own movement that also brings the battlefield back to its place, along that movement and across it. Small enough not to be noticed.
// lens: the width of the view along the screen's long side, in degrees, close to a phone's AR camera. margin: how far past the edge one can aim before the battlefield comes along, in degrees.
export const SEAT = { size: 1, gap: 1.05, high: 1.08, low: 30, sink: [3, 10, 9], path: 0.5, sway: { gap: 0.12, high: 0.07, path: 0.35 }, fly: 24, hover: { stay: 2.5, on: 0.2, off: 1.5 }, ease: 0.22, level: 2.5, home: [0.35, 0.12], lens: 65, margin: 3 };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), UP = V(0, 1, 0), Z = V(0, 0, 1), O = V(), RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rise = (v) => Math.asin(clamp(v.y, -1, 1));

// Turns the way the phone points into a view of the battlefield. The squad is where the phone pointed when the view was last centred, or, if that
// was down at the player's lap, straight ahead and SEAT.low below level. From there every degree the phone turns is a degree in the view.
// "Room" is the player's own surroundings, where the phone turns. turn leads from there to the battlefield.
export class Seat {
  constructor(half = SEAT.size / 2) {
    this.half = half; this.round = 0; this.speed = 0; this.flown = 0; this.way = 1; this.cruise = false; this.centred = 0; this.floor = 0; this.eye = V(); this.view = Q(); this.held = Q(); this.was = Q(); this.turn = Q(); this.fresh = true;
    this.front = V(0, 0, -1); // where in the room the middle of the battlefield belongs
    this.hover = 0; this.rest = 0; // hover: 1 while standing still to shoot. rest: seconds left of that
    this.under = 0; // how far below the battlefield the phone points, in degrees
    this.f = V(); this.p = V(); this.a = V(); this.b = V(); this.c = V(); this.d = V(); this.q = Q(); this.r = Q(); this.m = new THREE.Matrix4(); this.stand();
  }
  // The way round is a square with well rounded corners, so the near edge stays about as far away at a corner as along a side.
  stand() {
    const s = Math.sin(this.round), c = Math.cos(this.round), t = this.flown, wide = this.half / (s ** 4 + c ** 4) ** 0.25 + SEAT.gap * 2 * this.half * (1 + SEAT.sway.gap * Math.sin(t / 56)), high = SEAT.high * 2 * this.half * (1 + SEAT.sway.high * Math.sin(t / 40)); this.eye.set(s * wide, high, c * wide);
  }
  // Starts from another side of the battlefield. round: 0 is south of it, a quarter turn east.
  from(round) { this.round = round; this.stand(); this.centre(); }
  // held: which way the phone points, as the player sees the screen.
  hold(q) { this.held.copy(q); if (this.fresh) { this.fresh = false; this.centre(); } }
  centre() {
    this.centred++; this.was.copy(this.held); const f = this.front.copy(Z).negate().applyQuaternion(this.held), low = SEAT.low * RAD, up = this.a.copy(UP).applyQuaternion(this.held); this.q.copy(this.held);
    // Pointing down at a lap: ahead is still ahead. Lying nearly flat it is where the top of the phone points.
    if (f.y < -Math.sin(low)) { const flat = clamp((-f.y - 0.9) / 0.08, 0, 1), x = f.x + up.x * flat, z = f.z + up.z * flat, l = Math.hypot(x, z) || 1; f.set(x / l * Math.cos(low), -Math.sin(low), z / l * Math.cos(low)); this.q.setFromRotationMatrix(this.m.lookAt(O, f, UP)); }
    this.turn.setFromRotationMatrix(this.m.lookAt(this.eye, O, UP)).multiply(this.q.invert()); this.look();
  }
  look() { return this.f.copy(Z).negate().applyQuaternion(this.view.copy(this.turn).multiply(this.held)); }
  // Where the crosshair meets the ground, or would if the player did not look over it.
  ground(out) { const f = this.look(); if (f.y > -0.12) f.setY(-0.12).normalize(); return out.copy(this.eye).addScaledVector(f, (this.floor - this.eye.y) / f.y); }
  // Where something in the battlefield, seen from the helicopter in direction v, is in the room.
  room(v) { return v.applyQuaternion(this.r.copy(this.turn).invert()); }
  middle(out) { return this.room(out.copy(this.eye).negate().normalize()); }
  // Moves the battlefield in the room, about this axis there.
  shift(axis, angle) { this.turn.multiply(this.q.setFromAxisAngle(axis, -angle)); }
  // Called while Fire is held. Then nothing moves the aim but the phone.
  shoot() { this.rest = SEAT.hover.stay; }
  // fly: -1 left, 1 right, 0 the helicopter's own way, which goes on in the direction last flown. cruise is off while the game is paused.
  step(dt, fly = 0) {
    const still = this.rest > 0, H = SEAT.hover; this.rest = Math.max(0, this.rest - dt); this.hover += (still - this.hover) * (1 - Math.exp(-dt / (still ? H.on : H.off))); if (still && this.hover > 0.98) this.hover = 1; const free = 1 - this.hover;
    if (fly) this.way = fly; const own = this.cruise ? this.way * SEAT.path * free * (1 + SEAT.sway.path * Math.sin(this.flown / 48)) : 0; if (this.cruise) this.flown += dt * free;
    this.speed += ((fly * SEAT.fly || own) * RAD - this.speed) * (1 - Math.exp(-dt / SEAT.ease)); if (!fly && !own && Math.abs(this.speed) < 0.002) this.speed = 0;
    // Flying, the crosshair stays on the same spot on the ground, so a target can be looked at from its other side.
    if (this.speed) {
      const h = this.half, p = this.ground(this.p); p.set(clamp(p.x, -h, h), this.floor, clamp(p.z, -h, h)); const at = this.room(this.a.copy(p).sub(this.eye).normalize()), d = this.speed * dt; this.round += d; this.stand();
      this.turn.premultiply(this.q.setFromAxisAngle(UP, d)); this.turn.premultiply(this.q.setFromUnitVectors(at.applyQuaternion(this.turn), this.b.copy(p).sub(this.eye).normalize()));
      // Held on to a spot near the edge for half a lap, the battlefield would come down over the player. Then the spot gives way instead.
      const mid = this.middle(this.c), [free, most, slow] = SEAT.sink, deep = (rise(this.front) - rise(mid)) / RAD; if (deep > free) this.shift(this.d.crossVectors(mid, UP).normalize(), Math.max((deep - free) * (1 - Math.exp(-dt / slow)), deep - most) * RAD);
    }
    this.settle(); const out = this.follow(); this.straighten(dt, out ? 0.35 : SEAT.level); this.look();
  }
  // Brings the battlefield back to its place, hidden in the phone's own movement: a phone held still never sees it move.
  settle() {
    const turned = this.r.copy(this.was).invert().premultiply(this.held); this.was.copy(this.held); if (turned.w < 0) turned.set(-turned.x, -turned.y, -turned.z, -turned.w); const w = this.b.set(turned.x, turned.y, turned.z).multiplyScalar(2), much = w.length(); if (much < 1e-6) return;
    const mid = this.middle(this.c), off = mid.angleTo(this.front); if (off < 1e-4) return; const axis = this.d.crossVectors(mid, this.front).normalize(), along = Math.abs(w.dot(axis));
    this.shift(axis, Math.min(off, (1 - this.hover) * (along * SEAT.home[0] + Math.sqrt(Math.max(0, much * much - along * along)) * SEAT.home[1])));
  }
  // Turned further than the battlefield reaches, the phone takes it along. That also takes out whatever the phone's sense of direction has drifted,
  // and the player turning in the chair. Down it only comes as far as its lowest place: below that, the player looks under it, as under a table.
  follow() {
    const f = this.look(), e = this.eye, h = this.half, wide = Math.hypot(e.x, e.z), ux = -e.x / wide, uz = -e.z / wide, room = SEAT.margin * RAD; let out = false; const before = this.a.copy(this.front).applyQuaternion(this.turn), side = (x, z) => Math.atan2(z * ux - x * uz, x * ux + z * uz); // to the right is positive
    const near = Math.atan2(e.y - this.floor, Math.hypot(e.x - clamp(e.x, -h, h), e.z - clamp(e.z, -h, h))), far = Math.atan2(e.y - this.floor, Math.hypot(Math.abs(e.x) + h, Math.abs(e.z) + h));
    if (Math.hypot(f.x, f.z) > 0.35) {
      // How far it reaches to each side: as deep as the crosshair is, or, looking under it, to its nearest corners.
      let lo = 0, hi = 0; if (rise(f) < -near) for (let i = 0; i < 4; i++) { const v = side((i & 1 ? h : -h) - e.x, (i & 2 ? h : -h) - e.z); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      else { const p = this.ground(this.p), v = side(clamp(p.x, -h, h) - e.x, clamp(p.z, -h, h) - e.z); lo = Math.min(0, v); hi = Math.max(0, v); }
      this.look(); const v = side(f.x, f.z), over = v - clamp(v, lo - room, hi + room); if (over) { this.turn.premultiply(this.q.setFromAxisAngle(UP, over)); out = true; }
    }
    this.look(); const v = rise(f); let over = v - clamp(v, -near - room, -far + room); this.under = 0;
    if (over < 0) { const most = Math.max(0, rise(this.front) + SEAT.low * RAD); if (-over > most) { this.under = (-over - most) / RAD; over = -most; } }
    const right = this.b.crossVectors(f, UP); if (over && right.length() > 0.05) { this.turn.premultiply(this.q.setFromAxisAngle(right.normalize(), -over)); out = true; }
    if (out) { this.room(before); const low = -SEAT.low * RAD; if (rise(before) < low) { const l = Math.hypot(before.x, before.z) || 1; before.set(before.x / l * Math.cos(low), Math.sin(low), before.z / l * Math.cos(low)); } this.front.copy(before); }
    return out;
  }
  // Brings the picture level: slowly, or fast while the battlefield is taken along. It turns about the crosshair, so the aim does not move. Not when looking nearly straight down, where level means little.
  straighten(dt, slow) {
    const f = this.look(), right = this.a.crossVectors(f, UP), flat = right.length(); if (flat < 0.25) return; right.divideScalar(flat);
    const up = this.b.copy(UP).applyQuaternion(this.view), roll = Math.atan2(up.dot(right), up.dot(this.p.crossVectors(right, f))), much = Math.abs(roll) > 1.2 && flat > 0.6; // much: the phone was turned the other way round
    this.turn.premultiply(this.q.setFromAxisAngle(f, -roll * (much ? 1 : (1 - Math.exp(-dt / slow)) * clamp((flat - 0.25) / 0.35, 0, 1))));
  }
}

// ---------- The phone's own sense of direction ----------
const TOP = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), E = new THREE.Euler();
// What the browser reports, as a camera looking out of the back of an upright phone.
export const pointing = (alpha, beta, gamma, out = Q()) => out.setFromEuler(E.set(beta * RAD, alpha * RAD, -gamma * RAD, 'YXZ')).multiply(TOP);
// How far the browser has turned the page. On its side, gravity decides which of the two ways round it is, because phones do not agree on the number.
export function pageAngle(q, said) { const a = ((said % 360) + 360) % 360; if (a % 180 === 0) return a; const right = 2 * (q.x * q.y + q.w * q.z); return Math.abs(right) > 0.35 ? right > 0 ? 90 : 270 : a; }
// Chrome rounds the direction to a tenth of a degree, which is several pixels in the gunsight, and keeps quiet about anything less. The turning speed
// is much finer but slowly runs off. So the speed moves the view, and the direction only pulls it back, by whatever is more than its own rounding.
const PULL = 0.35, ROUND = 0.06 * RAD, LOST = 6 * RAD, AHEAD = 0.025, PLAIN = 0.03; // seconds and radians. PLAIN: smoothing for phones that do not tell their turning speed
export class Sense {
  constructor() { this.quat = Q(); this.said = Q(); this.rate = V(); this.d = Q(); this.v = V(); this.at = this.told = null; }
  // The direction, at time t in seconds.
  point(q, t) { this.said.copy(q); if (this.told === null) this.quat.copy(q); this.told = t; }
  // The turning speed about the phone's own axes, in radians a second.
  turning(x, y, z, t) { const dt = this.at === null ? 0 : Math.min(0.1, t - this.at); this.at = t; if (this.told === null) return; this.go(this.quat, dt); this.rate.set(x, y, z); const off = this.quat.angleTo(this.said); this.quat.slerp(this.said, off > LOST ? 1 : off > ROUND ? (1 - ROUND / off) * (1 - Math.exp(-dt / PULL)) : 0); }
  go(q, dt) { const w = this.rate.length() * dt; if (w > 1e-7) q.multiply(this.d.setFromAxisAngle(this.v.copy(this.rate).normalize(), w)).normalize(); return q; }
  get(t, dt, out) { if (this.at !== null && t - this.at < 0.3) return this.go(out.copy(this.quat), Math.min(AHEAD, Math.max(0, t - this.at))); return out.copy(this.quat.slerp(this.said, 1 - Math.exp(-dt / PLAIN))); }
}
const WAIT = 2500; // milliseconds without a first reading: this phone has no gyroscope, or keeps it to itself
export class SeatTracker {
  // way: whether the page lies on its side, as in turned.js.
  constructor(renderer, scene, camera, way = () => 0) { Object.assign(this, { renderer, scene, camera, way }); this.kind = 'seat'; this.gain = 1; this.fly = 0; this.on = []; this.seat = new Seat(); this.sense = new Sense(); this.said = Q(); this.phone = Q(); this.page = Q(); this.spin = Q(); this.right = 0; this.up = 0; this.readings = 0; }
  // Has to be called straight from a tap: an iPhone asks the player first.
  static async allowed() { const D = globalThis.DeviceOrientationEvent; if (!D) return false; if (typeof D.requestPermission !== 'function') return true; try { return await D.requestPermission() === 'granted'; } catch { return false; } }
  read(e) {
    if (e.alpha === null || e.beta === null || e.gamma === null) return; this.readings++; this.sense.point(pointing(e.alpha, e.beta, e.gamma, this.said), performance.now() / 1000); }
  speed(e) { const r = e.rotationRate; if (r?.alpha == null || r.beta == null || r.gamma == null) return; this.sense.turning(r.alpha * RAD, r.beta * RAD, r.gamma * RAD, performance.now() / 1000); }
  turned(dt = 0) {
    this.sense.get(performance.now() / 1000, dt, this.phone); const angle = pageAngle(this.phone, screen.orientation?.angle ?? globalThis.orientation ?? 0); this.page.copy(this.phone).multiply(this.spin.setFromAxisAngle(Z, -angle * RAD));
    this.right = 2 * (this.page.x * this.page.y + this.page.w * this.page.z); this.up = 1 - 2 * (this.page.x ** 2 + this.page.z ** 2); // how far the page's right and top edges point at the sky
    this.seat.hold(this.spin.setFromAxisAngle(Z, -this.way() * Math.PI / 2).premultiply(this.page));
  }
  async start({ onFrame, onPose }) {
    const listen = (t, n, f) => { t.addEventListener(n, f); this.on.push(() => t.removeEventListener(n, f)); };
    listen(window, 'deviceorientation', (e) => this.read(e)); listen(window, 'devicemotion', (e) => this.speed(e)); listen(window, 'resize', () => this.resize());
    const until = performance.now() + WAIT; while (!this.readings) { if (performance.now() > until) { this.on.forEach((f) => f()); throw new Error('no readings'); } await new Promise((r) => setTimeout(r, 40)); }
    navigator.wakeLock?.request('screen').then((l) => { this.awake = l; }, () => {}); this.camera.matrixAutoUpdate = true; this.camera.scale.set(1, 1, 1); this.resize();
    const clock = this.clock = new Clock(); let drawn = -1e9;
    this.renderer.setAnimationLoop((t) => {
      if (t - drawn < 10) return; drawn = t; const dt = clock.tick(t); // a 120 Hz screen is drawn at 60
      this.turned(dt); this.seat.step(dt, this.fly); this.camera.position.copy(this.seat.eye); this.camera.quaternion.copy(this.seat.view).multiply(this.spin.setFromAxisAngle(Z, this.way() * Math.PI / 2)); this.camera.updateMatrixWorld();
      onPose({ tracked: true }); onFrame(dt); this.renderer.render(this.scene, this.camera);
    });
  }
  resize() { const w = innerWidth, h = innerHeight, c = this.camera, long = Math.tan(SEAT.lens * RAD / 2); this.renderer.setSize(w, h, false); c.aspect = w / h; c.fov = 2 * Math.atan(w > h ? long * h / w : long) / RAD; c.updateProjectionMatrix(); }
  // The phone was put down or taken up in another way: start again from how it is held now.
  centre() { this.turned(); this.seat.centre(); }
  // How far the phone has turned since this was last asked with mark set, in degrees.
  moved(mark) { this.mark ??= Q(); this.turned(); if (mark) this.mark.copy(this.phone); return this.mark.angleTo(this.phone) / RAD; }
  hit() { return null; } async anchor() { return null; } anchorPose() { return null; }
  async stop() { this.renderer.setAnimationLoop(null); this.on.forEach((f) => f()); this.on = []; this.awake?.release?.().catch(() => {}); }
}
