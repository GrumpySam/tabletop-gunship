// Bodies thrown by an explosion. Each is fourteen joints held together by the lengths of the bones between them, falling, bending
// and sliding on the ground. It starts from the pose the soldier was in, and once it lies still it costs nothing more.
// Only looks: the simulation knows nothing about it, and two phones may show the same body landing differently.
import * as THREE from '../../vendor/three.module.js';
import { BONES, CLIPS, bones } from './rig.js';
const STEP = 1 / 60, PULL = 17, ROUNDS = 5, SLOTS = 16; // PULL: metres per second squared, the same as for loose pieces. SLOTS: bodies kept at once
// Where each joint is on an upright soldier, the bone that carries it, and how thick the body is there.
const JOINTS = [[0.105, 0.93, 0, 0, 0.11], [-0.105, 0.93, 0, 0, 0.11], [0, 1.12, 0, 1, 0.13], [0.205, 1.45, 0, 1, 0.1], [-0.205, 1.45, 0, 1, 0.1], [0, 1.74, 0.02, 2, 0.12],
  [0.205, 1.175, 0, 3, 0.06], [-0.205, 1.175, 0, 5, 0.06], [0.205, 0.88, 0, 4, 0.05], [-0.205, 0.88, 0, 6, 0.05], [0.105, 0.505, 0, 8, 0.07], [-0.105, 0.505, 0, 11, 0.07], [0.105, 0.1, 0, 9, 0.07], [-0.105, 0.1, 0, 12, 0.07]];
const N = JOINTS.length, HIPL = 0, HIPR = 1, WAIST = 2, SHL = 3, SHR = 4, HEAD = 5, ELL = 6, ELR = 7, HAL = 8, HAR = 9, KNL = 10, KNR = 11, ANL = 12, ANR = 13;
const rest = (a, b) => Math.hypot(...[0, 1, 2].map((k) => JOINTS[a][k] - JOINTS[b][k]));
// Joint to joint: the least and most they can be apart, as a share of the distance on an upright soldier. The first ones are the bones.
const LINKS = [...[[HIPL, HIPR], [HIPL, WAIST], [HIPR, WAIST], [WAIST, SHL], [WAIST, SHR], [SHL, SHR], [SHL, ELL], [ELL, HAL], [SHR, ELR], [ELR, HAR], [HIPL, KNL], [KNL, ANL], [HIPR, KNR], [KNR, ANR]].map(([a, b]) => [a, b, 1, 1]),
  [HEAD, SHL, 0.86, 1.04], [HEAD, SHR, 0.86, 1.04], [HEAD, WAIST, 0.88, 1.01], // the neck
  [HIPL, SHL, 0.74, 1.04], [HIPR, SHR, 0.74, 1.04], [HIPL, SHR, 0.74, 1.04], [HIPR, SHL, 0.74, 1.04], // the back bends and twists only so far
  [KNL, SHL, 0.42, 1.2], [KNR, SHR, 0.42, 1.2], [KNL, HIPR, 0.85, 1.35], [KNR, HIPL, 0.85, 1.35], // the hips
  [HIPL, ANL, 0.42, 0.995], [HIPR, ANR, 0.42, 0.995], [SHL, HAL, 0.4, 0.995], [SHR, HAR, 0.4, 0.995], [KNL, KNR, 0.7, 4], [ANL, ANR, 0.6, 6], [HAL, HAR, 0.5, 9]].map(([a, b, lo, hi]) => [a, b, lo * rest(a, b), hi * rest(a, b)]);
const v = () => new THREE.Vector3(), X = v(), Y = v(), Z = v(), A = v(), B = v(), C = v(), F = v(), O = v();
const at = (P, i, out) => out.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);

export class Body {
  // from: a pose, as the bone matrices of rig.js. x, y, z, yaw: where the soldier stands. size: how large soldiers are drawn.
  constructor({ from, x, y, z, yaw, size }) {
    this.size = size; this.P = new Float32Array(N * 3); this.W = new Float32Array(N * 3); this.age = 0; this.left = 0; this.still = 0; this.asleep = false; this.landed = 0; this.mid = v();
    const c = Math.cos(yaw), s = Math.sin(yaw); JOINTS.forEach(([a, b, d, bone], i) => { A.set(a, b, d).applyMatrix4(from[bone]); this.P[i * 3] = x + (A.x * c + A.z * s) * size; this.P[i * 3 + 1] = y + A.y * size; this.P[i * 3 + 2] = z + (A.z * c - A.x * s) * size; }); this.W.set(this.P); this.middle();
  }
  middle() { at(this.P, HIPL, A).add(at(this.P, HIPR, B)); this.mid.copy(at(this.P, SHL, B)).add(at(this.P, SHR, C)).add(A).multiplyScalar(0.25); }
  // Thrown along dx, dz at so many metres a second, and upwards. turn: how fast it goes over, in radians a second. The trunk catches the most of the blast, and the limbs trail behind it.
  push(dx, dz, along, upwards, turn, twist, R = Math.random) {
    this.asleep = false; this.still = 0; for (let i = 0; i < N; i++) {
      const k = i <= SHR ? 1 : 0.62 + R() * 0.5, rx = this.P[i * 3] - this.mid.x, ry = this.P[i * 3 + 1] - this.mid.y, rz = this.P[i * 3 + 2] - this.mid.z;
      const ax = dz * turn, az = -dx * turn, vx = dx * along * k + twist * rz - az * ry, vy = upwards * k + az * rx - ax * rz, vz = dz * along * k + ax * ry - twist * rx; // the turn is about a line lying across the throw
      this.W[i * 3] = this.P[i * 3] - vx * STEP; this.W[i * 3 + 1] = this.P[i * 3 + 1] - vy * STEP; this.W[i * 3 + 2] = this.P[i * 3 + 2] - vz * STEP;
    }
  }
  // height: the ground. wall(x, y, z): what a body flies into, as [x, z] pointing out of it, or null.
  step(dt, height, wall) {
    if (this.asleep) return; this.left = Math.min(0.1, this.left + dt); while (this.left >= STEP && !this.asleep) { this.left -= STEP; this.one(height, wall); }
  }
  one(height, wall) {
    const { P, W, size } = this; this.age += STEP; let quick = 0; const fall = PULL * STEP * STEP;
    for (let i = 0; i < N * 3; i += 3) for (let k = 0; k < 3; k++) { const was = P[i + k], d = clamp((was - W[i + k]) * 0.996, 0.45); W[i + k] = was; P[i + k] = was + d - (k === 1 ? fall : 0); }
    this.middle(); const m = this.mid, r = 1.2, h = height(m.x, m.z), gx = (height(m.x + r, m.z) - h) / r, gz = (height(m.x, m.z + r) - h) / r; // the ground under a body is taken as one slope
    const out = this.age > 0.05 ? wall?.(m.x, m.y - h, m.z) : null; if (out) for (let i = 0; i < N * 3; i += 3) { const into = Math.min(0, (P[i] - W[i]) * out[0] + (P[i + 2] - W[i + 2]) * out[1]); for (const [k, o] of [[0, out[0]], [2, out[1]]]) { P[i + k] += o * 0.06; W[i + k] += o * (0.06 + into * 1.08); } }
    for (let n = 0; n < ROUNDS; n++) {
      for (const [a, b, lo, hi] of LINKS) {
        const i = a * 3, j = b * 3, x = P[j] - P[i], y = P[j + 1] - P[i + 1], z = P[j + 2] - P[i + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-6, want = d < lo * size ? lo * size : d > hi * size ? hi * size : d; if (want === d) continue;
        const k = (d - want) / d / 2; P[i] += x * k; P[i + 1] += y * k; P[i + 2] += z * k; P[j] -= x * k; P[j + 1] -= y * k; P[j + 2] -= z * k;
      }
      this.bend();
      for (let i = 0; i < N; i++) { const o = i * 3, floor = h + gx * (P[o] - m.x) + gz * (P[o + 2] - m.z) + JOINTS[i][4] * size; if (P[o + 1] < floor) P[o + 1] = floor; }
    }
    for (let i = 0; i < N; i++) { // rubbing along the ground, and how fast it still goes
      const o = i * 3, floor = h + gx * (P[o] - m.x) + gz * (P[o + 2] - m.z) + JOINTS[i][4] * size; if (P[o + 1] <= floor + 0.02) {
        const down = W[o + 1] - P[o + 1]; if (i <= HEAD && !this.landed && this.age > 0.12) this.landed = Math.max(0.01, down / STEP); W[o] += (P[o] - W[o]) * 0.17; W[o + 2] += (P[o + 2] - W[o + 2]) * 0.17; W[o + 1] = P[o + 1] - Math.max(0, down) * 0.12; }
      quick = Math.max(quick, Math.abs(P[o] - W[o]) + Math.abs(P[o + 1] - W[o + 1]) + Math.abs(P[o + 2] - W[o + 2]));
    }
    this.still = quick < 0.5 * STEP ? this.still + STEP : 0; if (this.still > 0.35 || this.age > 6) { this.asleep = true; this.middle(); }
  }
  // Knees fold only backwards and elbows only forwards: a joint on the wrong side of its limb is pushed through to the right one.
  bend() {
    const P = this.P; this.facing(F); for (const [a, b, c, way] of [[HIPL, KNL, ANL, 1], [HIPR, KNR, ANR, 1], [SHL, ELL, HAL, -1], [SHR, ELR, HAR, -1]]) {
      let off = 0; for (let k = 0; k < 3; k++) off += (P[b * 3 + k] - (P[a * 3 + k] + P[c * 3 + k]) / 2) * F.getComponent(k) * way; if (off >= 0) continue;
      for (let k = 0; k < 3; k++) { const g = F.getComponent(k) * way * off * 0.35; P[b * 3 + k] -= g; P[a * 3 + k] += g / 2; P[c * 3 + k] += g / 2; }
    }
  }
  // Which way the chest faces.
  facing(out) { const P = this.P; at(P, SHL, A).sub(at(P, SHR, B)); at(P, SHL, C).add(at(P, SHR, B)).multiplyScalar(0.5).sub(at(P, WAIST, B)); return out.crossVectors(A, C).normalize(); }
  // The joints as bone matrices, three rows a bone, around the body's middle and at a soldier's natural size.
  write(data, from) {
    const P = this.P, k = 1 / this.size, p = (i, out) => at(P, i, out).sub(this.mid).multiplyScalar(k), front = this.facing(v()), limb = v(), hang = v(), one = v(), two = v(), side = v();
    // Puts a bone at `here`, with its length along `up` and its front near `ahead`. x, y, z: where that point is on an upright soldier.
    const put = (bone, here, up, ahead, x, y, z) => {
      Y.copy(up).normalize(); Z.copy(ahead).addScaledVector(Y, -ahead.dot(Y)); if (Z.lengthSq() < 1e-6) Z.set(Y.y, -Y.x, 0); Z.normalize(); X.crossVectors(Y, Z); const o = from + bone * 12;
      for (let r = 0; r < 3; r++) { const a = X.getComponent(r), b = Y.getComponent(r), c = Z.getComponent(r); data[o + r * 4] = a; data[o + r * 4 + 1] = b; data[o + r * 4 + 2] = c; data[o + r * 4 + 3] = here.getComponent(r) - a * x - b * y - c * z; }
    };
    const hipL = p(HIPL, v()), hipR = p(HIPR, v()), waist = p(WAIST, v()), shL = p(SHL, v()), shR = p(SHR, v()), head = p(HEAD, v()), low = hipL.clone().add(hipR).multiplyScalar(0.5), neck = shL.clone().add(shR).multiplyScalar(0.5);
    one.copy(waist).sub(low); side.copy(hipL).sub(hipR); put(0, low, one, O.crossVectors(side, one), 0, 0.93, 0); two.copy(neck).sub(waist); side.copy(shL).sub(shR); put(1, waist, two, O.crossVectors(side, two), 0, 1.12, 0);
    limb.copy(head).sub(neck); put(2, neck, limb, front, 0, 1.45, 0); for (let i = 0; i < 12; i++) data[from + 84 + i] = 0; // the rifle has gone its own way
    for (const [a, b, c, sx, up, down, foot, way] of [[SHL, ELL, HAL, 1, 3, 4, 0, -1], [SHR, ELR, HAR, -1, 5, 6, 0, -1], [HIPL, KNL, ANL, 1, 8, 9, 10, 1], [HIPR, KNR, ANR, -1, 11, 12, 13, 1]]) {
      p(a, one); p(b, two); p(c, hang); side.copy(two).addScaledVector(one, -0.5).addScaledVector(hang, -0.5).multiplyScalar(way); if (side.length() < 0.03) side.lerp(front, 0.7); else side.addScaledVector(front, 0.02); const aheadX = side.clone(), x = (way > 0 ? 0.105 : 0.205) * sx;
      limb.copy(one).sub(two); put(up, one, limb, aheadX, x, way > 0 ? 0.93 : 1.45, 0); limb.copy(two).sub(hang); put(down, two, limb, aheadX, x, way > 0 ? 0.505 : 1.175, 0);
      if (foot) { limb.normalize(); O.copy(aheadX).addScaledVector(limb, -aheadX.dot(limb)).normalize(); side.copy(limb).multiplyScalar(0.8).addScaledVector(O, 0.6); aheadX.copy(O).multiplyScalar(0.8).addScaledVector(limb, -0.6); put(foot, hang, side, aheadX, x, 0.1, 0); } // the toes hang down
    }
  }
}
const clamp = (t, most) => Math.max(-most, Math.min(most, t));

// The bodies of one battlefield. Their poses are in a small texture of their own, laid out like the one the walking soldiers read.
export class Ragdolls {
  constructor() { this.data = new Float32Array(BONES * 12 * SLOTS); this.texture = new THREE.DataTexture(this.data, BONES * 3, SLOTS, THREE.RGBAFormat, THREE.FloatType); this.texture.needsUpdate = true; this.slots = new Array(SLOTS).fill(null); }
  // look: how the soldier was last drawn. null when every place is taken by a body that has not yet gone cold.
  add({ look, x, y, z, yaw, size }) {
    let slot = this.slots.indexOf(null); if (slot < 0) { let old = 0; this.slots.forEach((b, i) => { if (b.asleep && b.age + b.lain > old) { old = b.age + b.lain; slot = i; } }); if (slot < 0 || old < 9) return null; this.slots[slot].gone = true; }
    const clip = CLIPS[look?.clip] ? CLIPS[look.clip] : CLIPS.aim, ph = look?.ph ?? 0, body = new Body({ from: bones(clip, clip.once ? Math.max(0, Math.min(1, ph)) : ((ph % 1) + 1) % 1), x, y, z, yaw, size }); body.slot = slot; body.lain = 0; this.slots[slot] = body; body.write(this.data, slot * BONES * 12); this.texture.needsUpdate = true; return body;
  }
  drop(body) { if (this.slots[body.slot] === body) this.slots[body.slot] = null; }
  step(dt, height, wall) { if (!dt) return; for (const b of this.slots) { if (!b) continue; if (b.asleep) { b.lain += dt; continue; } b.step(dt, height, wall); b.middle(); b.write(this.data, b.slot * BONES * 12); this.texture.needsUpdate = true; } }
}
