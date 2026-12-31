// Playing from a chair. The phone only has to know which way it points, so there is no camera, no AR and nothing to mark, and it works on
// phones without AR and in Safari on an iPhone. The battlefield hangs in front of the player, far enough away that its near edge is not in their
// lap. The helicopter slowly flies its own way round it, and two buttons fly it faster or the other way, which is what walking round the table does in AR.
import * as THREE from '../../vendor/three.module.js';
import { Clock } from './clock.js';
// The battlefield is 1 metre wide here. gap: from its nearest edge to the helicopter, over the ground, and high: how far above it, both in metres.
// path: the helicopter's own way round, in degrees a second. It is not a plain circle: sway is how much nearer, higher and faster it gets at times,
// as a share. fly: with an arrow held, in degrees a second. ease, level: seconds.
// lens: the width of the view along the screen's long side, in degrees, close to a phone's AR camera. margin: how far past the edge one can aim.
export const SEAT = { size: 1, gap: 0.55, high: 0.88, path: 3.2, sway: { gap: 0.2, high: 0.1, path: 0.35 }, fly: 24, ease: 0.22, level: 2.5, lens: 65, margin: 0.02 };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), UP = V(0, 1, 0), Z = V(0, 0, 1), RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Turns the way the phone points into a view of the battlefield. However it was held when the view was last centred, in a lap, on a sofa or
// lying down, that is where the squad is. From there every degree the phone turns is a degree in the view.
export class Seat {
  constructor(half = SEAT.size / 2) {
    this.half = half; this.round = 0; this.speed = 0; this.flown = 0; this.way = 1; this.cruise = false; this.centred = 0; this.floor = 0; this.eye = V(); this.view = Q(); this.held = Q(); this.turn = Q(); this.fresh = true;
    this.f = V(); this.p = V(); this.a = V(); this.b = V(); this.q = Q(); this.m = new THREE.Matrix4(); this.stand();
  }
  // The way round is a square with well rounded corners, so the near edge stays about as far away at a corner as along a side.
  stand() {
    const s = Math.sin(this.round), c = Math.cos(this.round), t = this.flown, wide = this.half / (s ** 4 + c ** 4) ** 0.25 + SEAT.gap * 2 * this.half * (1 + SEAT.sway.gap * Math.sin(t / 9)), high = SEAT.high * 2 * this.half * (1 + SEAT.sway.high * Math.sin(t / 6.5)); this.eye.set(s * wide, high, c * wide);
  }
  // held: which way the phone points, as the player sees the screen.
  hold(q) { this.held.copy(q); if (this.fresh) { this.fresh = false; this.centre(); } }
  centre() { this.centred++; this.m.lookAt(this.eye, this.p.set(0, 0, 0), UP); this.turn.setFromRotationMatrix(this.m).multiply(this.q.copy(this.held).invert()); this.view.copy(this.turn).multiply(this.held); }
  // Where the crosshair meets the ground, or would if the player did not look over it.
  ground(out) { this.view.copy(this.turn).multiply(this.held); const f = this.f.copy(Z).negate().applyQuaternion(this.view); if (f.y > -0.12) f.setY(-0.12).normalize(); return out.copy(this.eye).addScaledVector(f, (this.floor - this.eye.y) / f.y); }
  // Turns the view so that the crosshair lies on this spot, without moving the phone.
  aimAt(p) { this.view.copy(this.turn).multiply(this.held); this.a.copy(Z).negate().applyQuaternion(this.view); this.b.copy(p).sub(this.eye).normalize(); this.turn.premultiply(this.q.setFromUnitVectors(this.a, this.b)); }
  // fly: -1 left, 1 right, 0 the helicopter's own way, which goes on in the direction last flown. cruise is off while the game is paused.
  step(dt, fly = 0) {
    if (fly) this.way = fly; const own = this.cruise ? this.way * SEAT.path * (1 + SEAT.sway.path * Math.sin(this.flown / 7.5)) : 0; if (this.cruise) this.flown += dt;
    this.speed += ((fly * SEAT.fly || own) * RAD - this.speed) * (1 - Math.exp(-dt / SEAT.ease)); if (!fly && !own && Math.abs(this.speed) < 0.002) this.speed = 0;
    // Flying, the crosshair stays on the same spot on the ground, so a target can be looked at from its other side.
    const p = this.ground(this.p); if (this.speed) { const d = this.speed * dt; this.round += d; this.stand(); this.turn.premultiply(this.q.setFromAxisAngle(UP, d)); }
    // The aim never leaves the battlefield. Turning the phone further moves its resting place along instead, and that also takes out whatever
    // the phone's sense of direction has drifted, and the player shifting in the chair.
    const h = this.half + SEAT.margin, x = clamp(p.x, -h, h), z = clamp(p.z, -h, h), out = x !== p.x || z !== p.z || this.f.y >= -0.12001; if (out) p.set(x, this.floor, z); if (out || this.speed) this.aimAt(p);
    this.straighten(dt, out ? 0.35 : SEAT.level); this.view.copy(this.turn).multiply(this.held);
  }
  // Brings the picture level: slowly, or fast while the aim is held at the edge. It turns about the crosshair, so the aim does not move. Not when looking nearly straight down, where level means little.
  straighten(dt, slow) {
    this.view.copy(this.turn).multiply(this.held); const f = this.f.copy(Z).negate().applyQuaternion(this.view), right = this.a.crossVectors(f, UP), flat = right.length(); if (flat < 0.05) return; right.divideScalar(flat);
    const up = this.b.copy(UP).applyQuaternion(this.view), roll = Math.atan2(up.dot(right), up.dot(this.p.crossVectors(right, f))), much = Math.abs(roll) > 1.2; // much: the phone was turned the other way round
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
