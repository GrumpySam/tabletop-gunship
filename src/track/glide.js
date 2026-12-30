// Fills in how the phone moves between AR updates, which many phones only give 30 times a second.
// It carries the last movement on for a moment. When the next update disagrees, the difference is faded out, not jumped.
import * as THREE from '../../vendor/three.module.js';
const GAIN = 0.75, SMOOTH = 0.65, FADE = 0.02, REACH = 0.06; // tried against simulated hand movement; see docs/experiments.md
const Q = () => new THREE.Quaternion(), V = () => new THREE.Vector3();
export class Glide {
  constructor() { this.pos = V(); this.quat = Q(); this.vel = V(); this.spin = V(); this.offP = V(); this.offQ = Q(); this.a = V(); this.b = Q(); this.c = Q(); this.d = Q(); this.v = V(); this.at = null; this.every = 1 / 30; }
  reset() { this.at = null; }
  // Where the movement so far would have led, t in seconds.
  raw(t, pos, quat) {
    const k = GAIN * Math.max(0, Math.min(REACH, t - this.at)); pos.copy(this.pos).addScaledVector(this.vel, k);
    const w = this.spin.length() * k; if (w > 1e-7) quat.setFromAxisAngle(this.v.copy(this.spin).normalize(), w).multiply(this.quat); else quat.copy(this.quat);
  }
  // A new AR update.
  // together: the room was corrected along with the phone, so follow at once and keep the speed.
  add(pos, quat, t, together = false) {
    const gap = this.at === null ? Infinity : t - this.at; if (gap <= 0) return;
    if (together && gap <= 0.2) { this.pos.copy(pos); this.quat.copy(quat); this.offP.set(0, 0, 0); this.offQ.identity(); this.at = t; return; }
    if (gap > 0.2) { this.pos.copy(pos); this.quat.copy(quat); this.vel.set(0, 0, 0); this.spin.set(0, 0, 0); this.offP.set(0, 0, 0); this.offQ.identity(); this.at = t; return; }
    this.get(t, this.a, this.b); this.every += (gap - this.every) * 0.1; const dt = Math.max(this.every, gap * 0.6);
    this.vel.lerp(this.v.copy(pos).sub(this.pos).divideScalar(dt), SMOOTH);
    const d = this.d.copy(quat).multiply(this.c.copy(this.quat).invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const s = Math.hypot(d.x, d.y, d.z), turn = 2 * Math.atan2(s, d.w); this.v.set(d.x, d.y, d.z).multiplyScalar(s > 1e-9 ? turn / s / dt : 0); this.spin.lerp(this.v, SMOOTH);
    this.pos.copy(pos); this.quat.copy(quat); this.at = t; this.offP.copy(this.a).sub(pos); this.offQ.copy(this.b).multiply(this.c.copy(quat).invert());
    if (this.offP.length() > 0.15 || this.offQ.angleTo(this.c.identity()) > 0.35) { this.offP.set(0, 0, 0); this.offQ.identity(); this.vel.set(0, 0, 0); this.spin.set(0, 0, 0); } // AR corrected itself: go straight there
  }
  get(t, pos, quat) {
    this.raw(t, pos, quat); const k = Math.exp(-Math.max(0, t - this.at) / FADE); pos.addScaledVector(this.offP, k);
    quat.premultiply(this.c.identity().slerp(this.offQ, k)).normalize();
  }
}
