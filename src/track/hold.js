// Keeps the play area steady while the phone corrects its idea of the room.
// A correction usually moves the phone's own position and the pin together: nothing should seem to move, so it is followed at once.
// When only the pin moves, the battlefield would visibly jump. Then it glides to the new place instead, most slowly in height.
// Only the pin's heading is used, never its tilt: on a raised table a small tilt would lift one side.
import * as THREE from '../../vendor/three.module.js';
const EASE = 0.3, FLAT = 0.05, HIGH = 0.025, TURN = 0.03, SMALL = 0.0015, TOO_FAR = 0.6; // seconds, metres a second, radians a second, metres
const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const heading = (q) => 2 * Math.atan2(q.y, q.w); // turn about the upright axis
export class Hold {
  constructor() { this.pin = V(); this.off = V(); this.cam = V(); this.vel = V(); this.a = V(); this.b = V(); this.pos = V(); this.quat = new THREE.Quaternion(); this.worst = 0; this.reset(); }
  reset() { this.at = null; this.eased = null; this.off.set(0, 0, 0); this.offYaw = 0; }
  // One AR update: where the pin is and where the phone is. Returns true when both were corrected together.
  add(pinPos, pinQuat, camPos, camQuat, t) {
    const yaw = heading(pinQuat), look = heading(camQuat), gap = this.at === null ? Infinity : t - this.at; let together = false;
    if (gap > 0.4) { this.off.set(0, 0, 0); this.offYaw = 0; this.vel.set(0, 0, 0); this.spin = 0; } // new, or tracking came back: the pin is right
    else if (gap > 0) {
      const guess = this.a.copy(this.cam).addScaledVector(this.vel, gap), turned = wrap(look - this.look - this.spin * gap), moved = this.b.copy(pinPos).sub(this.pin), alone = moved.length(), dy = wrap(yaw - this.yaw);
      if (alone > SMALL || Math.abs(dy) > SMALL) {
        // Where the pin would be if the whole room had been corrected by as much as the phone was.
        const along = guess.sub(this.pin).negate().applyAxisAngle(UP, dy).add(camPos).sub(pinPos).length(); together = along < alone * 0.6 && Math.abs(turned - dy) < 0.03;
        if (!together) { this.off.sub(moved); this.offYaw = wrap(this.offYaw - dy); this.worst = Math.max(this.worst, alone); }
      }
      if (!together) { this.vel.lerp(this.b.copy(camPos).sub(this.cam).divideScalar(gap), 0.6); this.spin += (wrap(look - this.look) / gap - this.spin) * 0.6; }
      if (this.off.length() > TOO_FAR) { this.off.set(0, 0, 0); this.offYaw = 0; }
    } else return false;
    this.pin.copy(pinPos); this.yaw = yaw; this.cam.copy(camPos); this.look = look; this.at = t; return together;
  }
  // Where to draw it at time t.
  get(t) {
    const dt = this.eased === null ? 0 : Math.min(0.1, Math.max(0, t - this.eased)); this.eased = t; const k = 1 - Math.exp(-dt / EASE), flat = Math.hypot(this.off.x, this.off.z);
    if (flat > 0) { const f = Math.min(k, FLAT * dt / flat); this.off.x -= this.off.x * f; this.off.z -= this.off.z * f; }
    const step = (v, max) => v - Math.sign(v) * Math.min(Math.abs(v) * k, max * dt); this.off.y = step(this.off.y, HIGH); this.offYaw = step(this.offYaw, TURN);
    this.pos.copy(this.pin).add(this.off); this.quat.setFromAxisAngle(UP, this.yaw + this.offYaw); return this;
  }
}
