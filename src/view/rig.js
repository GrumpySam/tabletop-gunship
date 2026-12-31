// The soldiers' skeleton and animation. Poses are described by where the hips, feet and rifle are; the
// knees and elbows follow. Every clip is worked out once and stored in a texture the vertex shader reads.
import * as THREE from '../../vendor/three.module.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), M = () => new THREE.Matrix4();
export const BONES = 14;
const smooth = (t) => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t, rot = (x = 0, y = 0, z = 0) => M().makeRotationFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const about = (at, r, bind) => M().makeTranslation(at.x, at.y, at.z).multiply(r).multiply(M().makeTranslation(-bind.x, -bind.y, -bind.z));
// Two bones from root to target, bending towards pole. sign: which way the joint bulges at rest (+1 knee, -1 elbow).
function limb(root, target, l1, l2, pole, sign, bindRoot, bindMid) {
  const d = target.clone().sub(root), len = Math.max(0.05, Math.min(d.length(), (l1 + l2) * 0.999)); d.normalize();
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), a = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const mid = root.clone().addScaledVector(d, a).addScaledVector(side, h), end = root.clone().addScaledVector(d, len);
  const basis = (from, to) => { const y = from.clone().sub(to).normalize(), z = side.clone().multiplyScalar(sign); z.addScaledVector(y, -z.dot(y)).normalize(); return M().makeBasis(y.clone().cross(z), y, z); };
  return [about(root, basis(root, mid), bindRoot), about(mid, basis(mid, end), bindMid), end];
}
// p, pr: hips position and rotation. sp: chest relative to hips. hd: head pitch. gun: position and rotation.
// fl, fr: ankle position and foot pitch. hl, hr: hands when not holding the rifle (hold goes from 1 to 0).
const BASE = { p: [0, 0.88, 0], pr: [0, 0, 0], sp: [0.08, 0, 0], hd: [0.05, 0], gun: [-0.08, 1.2, 0.24, 0.35, 0.5, 0], fl: [0.12, 0.1, 0.14, 0], fr: [-0.13, 0.1, -0.16, 0.1], kl: [0.15, 0, 1], kr: [-0.15, 0, 1], hl: [0.3, 0.9, 0.2], hr: [-0.3, 0.9, 0.2], hold: [1] };
export function solve(pose) {
  const P = { ...BASE, ...pose }, v = (a) => V(a[0], a[1], a[2]), out = [];
  const hips = about(v(P.p), rot(...P.pr), V(0, 0.95, 0)), waist = V(0, 1.02, 0), neck = V(0, 1.53, 0);
  const chest = hips.clone().multiply(about(waist, rot(...P.sp), waist)); out[0] = hips; out[1] = chest;
  out[2] = about(neck.clone().applyMatrix4(chest), rot(P.hd[0], P.pr[1] + P.sp[1] + P.hd[1], P.pr[2]), neck);
  const gun = out[7] = about(v(P.gun), rot(...P.gun.slice(3)), V());
  for (const [sx, i, grip, free] of [[1, 3, V(0, -0.03, 0.27), P.hl], [-1, 5, V(0, -0.06, -0.03), P.hr]]) {
    const s = V(0.205 * sx, 1.45, 0), at = grip.applyMatrix4(gun).lerp(v(free), 1 - P.hold[0]);
    [out[i], out[i + 1]] = limb(s.clone().applyMatrix4(chest), at, 0.275, 0.295, V(0.55 * sx, -1, -0.35), -1, s, V(0.205 * sx, 1.175, 0));
  }
  for (const [sx, i, f, k] of [[1, 8, P.fl, P.kl], [-1, 11, P.fr, P.kr]]) {
    const h = V(0.105 * sx, 0.93, 0); let end; [out[i], out[i + 1], end] = limb(h.clone().applyMatrix4(hips), v(f), 0.425, 0.405, v(k), 1, h, V(0.105 * sx, 0.505, 0));
    out[i + 2] = about(end, rot(f[3], P.pr[1] * 0.5), V(0.105 * sx, 0.1, 0));
  }
  return out;
}
// One foot through a stride: planted and sliding back under the body, then swung forward.
function foot(ph, x, stride, duty, lift, back = 0) {
  ph = ((ph % 1) + 1) % 1; const a = stride * duty / 2;
  if (ph < duty) { const k = ph / duty, off = Math.max(0, k - 0.65) / 0.35; return [x, 0.1 + off * 0.07, a - 2 * a * k, k < 0.2 ? -0.3 * (1 - k * 5) : off * 0.6]; }
  const k = (ph - duty) / (1 - duty); return [x, 0.17 * (1 - k) + 0.1 * k + lift * Math.sin(Math.PI * k ** 0.75), -a + 2 * a * smooth(k) - back * Math.sin(Math.PI * k) * (1 - k), lerp(0.6, -0.3, k) + Math.sin(Math.PI * k) * 0.55];
}
const wave = (t, k = 1, o = 0) => Math.sin((t * k + o) * Math.PI * 2);
const gait = (stride, duty, lift, back, body) => (t) => ({ fl: foot(t, 0.09, stride, duty, lift, back), fr: foot(t + 0.5, -0.09, stride, duty, lift, back), ...body(t) });
// Keyed clips: [time, pose] pairs, eased between.
const keyed = (keys) => (t) => {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const [ta, a] = keys[i], [tb, b] = keys[i + 1], k = smooth(Math.max(0, Math.min(1, (t - ta) / (tb - ta)))), out = {};
  for (const n in BASE) { const x = a[n] ?? BASE[n], y = b[n] ?? BASE[n]; out[n] = x.map((q, j) => lerp(q, y[j], k)); } return out;
};
const FACE = { p: [0.05, 0.13, 0.35], pr: [1.5, 0.25, 0.1], sp: [0.02, 0.1, 0], hd: [1.25, 0.6], gun: [-0.55, 0.05, 1.0, 0, 1.1, 1.5], fl: [0.24, 0.08, -0.45, 1.5], fr: [-0.16, 0.08, -0.3, 1.4], kl: [0.7, -0.3, 0.3], kr: [-1, -0.2, 0.2], hl: [0.5, 0.05, 1.15], hr: [-0.4, 0.05, 0.75], hold: [0] };
const BACK = { p: [0, 0.13, -0.45], pr: [-1.5, -0.2, 0], sp: [-0.03, 0.1, 0.1], hd: [-1.3, 0.5], gun: [0.6, 0.05, -0.5, 0, 0.6, 1.5], fl: [0.22, 0.09, 0.36, -0.9], fr: [-0.2, 0.12, 0.05, -0.4], kl: [0.3, 1, 0], kr: [-0.5, 1, 0], hl: [0.62, 0.05, -0.8], hr: [-0.5, 0.06, -0.55], hold: [0] };
const AIM = { p: [0, 0.85, 0], pr: [0, 0.25, 0], sp: [0.14, 0.1, 0], hd: [0.05, -0.35], gun: [-0.09, 1.38, 0.24, 0.05, 0, 0] };
const KNEEL = { p: [0, 0.5, -0.05], pr: [0.05, 0.2, 0], sp: [0.16, 0.05, 0], hd: [0.03, -0.2], gun: [-0.09, 1.03, 0.22, 0.02, 0, 0], fl: [0.14, 0.1, 0.3, 0], fr: [-0.13, 0.11, -0.43, 1.0], kr: [-0.1, -1, 0.65] };
// Thrown through the air: limbs loose, the whole body turning over once before it lands.
const LOOSE = { p: [0, 0.95, 0], pr: [-0.3, 0.3, 0.2], sp: [-0.35, 0.3, 0.2], hd: [-0.4, 0.2], gun: [0.85, 1.5, 0.4, 1, 1, 1], fl: [0.42, 0.35, 0.35, -0.3], fr: [-0.3, 0.25, -0.4, 0.6], hl: [0.75, 1.7, -0.1], hr: [-0.7, 1.3, 0.35], hold: [0] };
const LOOSE2 = { ...LOOSE, pr: [0.2, -0.2, -0.2], sp: [0.3, -0.3, -0.2], hd: [0.5, -0.3], fl: [0.3, 0.3, -0.3, 0.5], fr: [-0.42, 0.45, 0.4, -0.3], hl: [0.7, 1.2, 0.4], hr: [-0.75, 1.75, 0] };
const turned = (axis, turns, from, to, lift = 0) => (t, pose) => { const k = smooth(Math.max(0, Math.min(1, (t - from) / (to - from)))), a = turns * Math.PI * 2 * k, p = V(...pose.p); return about(p.clone().add(V(0, lift * Math.sin(Math.PI * k), 0)), M().makeRotationAxis(axis, a), p); };
const X = V(1, 0, 0), Y = V(0, 1, 0);
export const CLIPS = {
  walk: { n: 32, stride: 1.05, f: gait(1.05, 0.62, 0.1, 0, (t) => ({ p: [wave(t) * 0.02, 0.84 + wave(t, 2, 0.1) * 0.018, 0], pr: [0.05, wave(t, 1, 0.25) * 0.09, wave(t) * 0.03], sp: [0.13, wave(t, 1, 0.75) * 0.13, 0], hd: [0.02, wave(t, 1) * 0.12], gun: [-0.06 + wave(t) * 0.012, 1.15 + wave(t, 2) * 0.012, 0.25, 0.42, 0.55, 0] })) },
  stalk: { n: 32, stride: 0.95, f: gait(0.95, 0.64, 0.08, 0, (t) => ({ p: [wave(t) * 0.015, 0.76 + wave(t, 2, 0.1) * 0.012, 0], pr: [0.1, wave(t, 1, 0.25) * 0.06, 0], sp: [0.2, 0.12, 0], hd: [0.05, -0.12], gun: [-0.09, 1.27 + wave(t, 2) * 0.008, 0.28, 0.05, 0, 0] })) },
  run: { n: 32, stride: 1.8, f: gait(1.8, 0.36, 0.27, 0.16, (t) => ({ p: [0, 0.86 + wave(t, 2, 0.18) * 0.045, 0], pr: [0.16, wave(t, 1, 0.25) * 0.16, wave(t) * 0.05], sp: [0.22, wave(t, 1, 0.75) * 0.3, 0], hd: [0, 0], gun: [-0.03 + wave(t) * 0.05, 1.13 + wave(t, 2) * 0.03, 0.28, 0.1, 0.95 + wave(t, 1, 0.75) * 0.18, -0.2] })) },
  // Sprinting between cover: low, leaning well forward, knees high, rifle across the chest.
  dash: { n: 32, stride: 1.9, f: gait(1.9, 0.33, 0.33, 0.2, (t) => ({ p: [wave(t) * 0.015, 0.76 + wave(t, 2, 0.18) * 0.055, 0.04], pr: [0.34, wave(t, 1, 0.25) * 0.2, wave(t) * 0.07], sp: [0.42, wave(t, 1, 0.75) * 0.36, 0], hd: [-0.42, wave(t, 1, 0.25) * 0.1], gun: [-0.02 + wave(t) * 0.07, 1.0 + wave(t, 2) * 0.045, 0.42, 0.3, 1.05 + wave(t, 1, 0.75) * 0.26, -0.3] })) },
  // Changing magazine: the left hand goes down to the pouch and back up to the rifle.
  reload: { n: 40, once: 1.7, f: keyed([[0, KNEEL], [0.14, { ...KNEEL, gun: [-0.05, 0.98, 0.2, -0.45, 0.35, 0.5], hd: [0.4, 0] }], [0.36, { ...KNEEL, gun: [-0.05, 0.96, 0.2, -0.5, 0.35, 0.55], hd: [0.5, 0.15], hl: [0.24, 0.62, 0.1], hr: [-0.09, 0.9, 0.19], hold: [0] }], [0.6, { ...KNEEL, gun: [-0.05, 0.98, 0.2, -0.5, 0.35, 0.55], hd: [0.45, 0], hl: [0.03, 0.88, 0.3], hr: [-0.09, 0.92, 0.19], hold: [0.1] }], [0.72, { ...KNEEL, gun: [-0.05, 1.02, 0.2, -0.4, 0.3, 0.4], hd: [0.3, 0] }], [1, KNEEL]]) },
  aim: { n: 24, f: (t) => ({ ...AIM, p: [0, 0.85 + wave(t) * 0.004, 0], fl: [0.13, 0.1, 0.24, 0], fr: [-0.15, 0.1, -0.22, 0.12] }) },
  kneel: { n: 24, f: (t) => ({ p: [0, 0.5 + wave(t) * 0.004, -0.05], pr: [0.05, 0.2, 0], sp: [0.16, 0.05, 0], hd: [0.03, -0.2], gun: [-0.09, 1.03 + wave(t) * 0.005, 0.22, 0.02, 0, 0], fl: [0.14, 0.1, 0.3, 0], fr: [-0.13, 0.11, -0.43, 1.0], kr: [-0.1, -1, 0.65] }) },
  prone: { n: 16, f: (t) => ({ p: [0, 0.15, -0.3], pr: [1.48, 0, 0], sp: [-0.28 + wave(t) * 0.006, 0, 0], hd: [0.02, 0], gun: [-0.08, 0.34, 0.62, 0.02, 0, 0], fl: [0.3, 0.09, -1.05, 1.35], fr: [-0.24, 0.09, -1.08, 1.35], kl: [0.5, -1, 0], kr: [-0.5, -1, 0] }) },
  throw: { n: 26, once: 0.75, f: keyed([[0, AIM], [0.35, { ...AIM, p: [0, 0.8, -0.08], pr: [-0.1, -0.35, 0], sp: [-0.2, -0.5, 0], hr: [-0.42, 1.55, -0.38], hold: [0.5] }], [0.6, { ...AIM, p: [0, 0.8, 0.08], pr: [0.15, 0.4, 0], sp: [0.35, 0.45, 0], hr: [-0.2, 1.5, 0.62], hold: [0.5] }], [1, AIM]]) },
  plant: { n: 40, f: (t) => ({ p: [0, 0.47, 0], pr: [0.25, 0, 0], sp: [0.5, wave(t) * 0.06, 0], hd: [0.55, 0], gun: [0.02, 0.98, -0.12, 1.35, 0.3, 0.6], fl: [0.14, 0.1, 0.26, 0], fr: [-0.15, 0.11, -0.4, 1], kr: [-0.1, -1, 0.65], hl: [0.12 + wave(t, 2) * 0.04, 0.42 + wave(t, 3) * 0.04, 0.55], hr: [-0.1 + wave(t, 3) * 0.05, 0.4 + wave(t, 2, 0.3) * 0.05, 0.52], hold: [0] }) },
  fall: { n: 30, once: 0.75, f: keyed([[0, AIM], [0.35, { ...AIM, p: [0, 0.55, 0.05], pr: [0.45, 0.2, 0.1], sp: [0.4, 0, 0], hd: [0.7, 0], gun: [-0.2, 0.75, 0.4, 0.8, 0.3, 0.4], hold: [0.6], fl: [0.14, 0.1, 0.05, 0.4], fr: [-0.14, 0.12, -0.25, 0.9], kr: [-0.2, -0.3, 1] }], [0.85, FACE], [1, { ...FACE, p: [0.05, 0.12, 0.38] }]]) },
  drop: { n: 30, once: 0.8, f: keyed([[0, AIM], [0.3, { ...AIM, p: [0, 0.7, -0.15], pr: [-0.45, 0.1, 0], sp: [-0.25, 0.2, 0.1], hd: [-0.5, 0], gun: [0.1, 1.3, 0.1, -0.7, 0.4, 0.5], hold: [0.4], fl: [0.14, 0.1, 0.2, 0], fr: [-0.14, 0.1, 0, 0] }], [0.8, BACK], [1, { ...BACK, p: [0, 0.12, -0.47] }]]) },
  // whole: turns the finished pose as one piece.
  tumble: { n: 44, once: 1.1, whole: turned(X, -1, 0.02, 0.76, 0.5), f: keyed([[0, AIM], [0.14, LOOSE], [0.5, LOOSE2], [0.8, BACK], [0.88, { ...BACK, p: [0, 0.24, -0.45], hl: [0.62, 0.3, -0.7], fl: [0.22, 0.3, 0.3, -0.9] }], [1, BACK]]) },
  flung: { n: 44, once: 1.1, whole: turned(X, 1, 0.02, 0.76, 0.5), f: keyed([[0, AIM], [0.14, LOOSE2], [0.5, LOOSE], [0.8, FACE], [0.88, { ...FACE, p: [0.05, 0.22, 0.35], hr: [-0.4, 0.25, 0.7] }], [1, FACE]]) },
  spin: { n: 34, once: 0.8, whole: turned(Y, 0.55, 0, 0.7), f: keyed([[0, AIM], [0.22, { ...AIM, p: [0, 0.8, -0.05], pr: [-0.25, 0.4, 0.3], sp: [-0.3, 0.7, 0.3], hd: [-0.3, 0.4], hl: [0.7, 1.4, -0.3], gun: [-0.35, 1.35, 0.2, -0.2, -0.8, 0.5], hold: [0.35] }], [0.5, { ...AIM, p: [0, 0.5, 0.05], pr: [0.6, 0.2, 0.3], sp: [0.35, 0.2, 0], hd: [0.6, 0], gun: [-0.5, 0.6, 0.4, 0.5, 0.5, 1], hold: [0], fl: [0.18, 0.1, -0.1, 0.5], fr: [-0.2, 0.12, -0.35, 0.9] }], [0.82, FACE], [1, { ...FACE, p: [0.05, 0.12, 0.38] }]]) },
  jolt: { n: 40, once: 0.95, f: keyed([[0, AIM], [0.09, { ...AIM, sp: [-0.28, 0.3, 0.15], hd: [-0.3, 0.2], hold: [0.8] }], [0.17, { ...AIM, p: [0, 0.8, -0.06], sp: [0.25, -0.3, -0.1], hd: [0.4, -0.2], hold: [0.6] }], [0.26, { ...AIM, p: [0, 0.76, -0.12], pr: [-0.2, 0, 0], sp: [-0.4, 0.35, 0.2], hd: [-0.5, 0.3], hold: [0.3], hl: [0.65, 1.3, 0.1], hr: [-0.6, 1.2, 0.2] }], [0.5, { ...AIM, p: [0, 0.5, -0.25], pr: [-0.7, 0, 0.1], sp: [-0.2, 0.1, 0.1], hd: [-0.4, 0.2], hold: [0], hl: [0.6, 0.8, -0.4], hr: [-0.6, 0.7, -0.3], fl: [0.18, 0.1, 0.25, 0], fr: [-0.18, 0.1, 0.1, 0] }], [0.8, BACK], [1, { ...BACK, p: [0, 0.12, -0.47] }]]) },
  hit: { n: 14, once: 0.32, f: keyed([[0, AIM], [0.3, { ...AIM, p: [0, 0.78, -0.08], pr: [-0.12, 0.3, 0.1], sp: [-0.3, 0.45, 0.2], hd: [-0.35, 0.2] }], [1, { ...AIM, p: [0, 0.78, 0], sp: [0.3, 0.1, 0] }]]) },
  // On a motorbike, steering. The hips are at the bike's middle, the feet on its pegs.
  ride: { n: 16, f: (t) => ({ p: [0, 0.98 + wave(t, 2) * 0.012, -0.12], pr: [0.12, 0, 0], sp: [0.42 + wave(t) * 0.02, 0, 0], hd: [-0.3, 0], hl: [0.34, 1.12, 0.42], hr: [-0.34, 1.12, 0.42], hold: [0], fl: [0.22, 0.38, 0.02, 0.1], fr: [-0.22, 0.38, 0.02, 0.1], kl: [0.55, 0.2, 1], kr: [-0.55, 0.2, 1] }) },
  // Behind, with the rifle up. Drawn with their own seat as the middle, so the body can turn on it.
  pillion: { n: 16, f: (t) => ({ p: [0, 1.02 + wave(t, 2, 0.3) * 0.014, 0], sp: [0.1 + wave(t, 1, 0.2) * 0.02, 0.05, 0], hd: [0.05, -0.1], gun: [-0.09, 1.52 + wave(t, 2, 0.4) * 0.016, 0.24, 0.05, 0, 0], fl: [0.25, 0.44, 0.24, 0.1], fr: [-0.25, 0.44, 0.24, 0.1], kl: [0.7, 0.2, 1], kr: [-0.7, 0.2, 1] }) },
  blown: { n: 36, once: 1.05, f: keyed([[0, AIM], [0.3, { ...BACK, p: [0, 1.75, -0.5], pr: [-1.0, 0.6, 0.6], hl: [0.7, 2.1, -0.5], hr: [-0.6, 2.0, -0.2], fl: [0.35, 1.7, 0.2, -0.4], fr: [-0.3, 1.2, 0.15, 0.3], gun: [0.8, 2.0, 0.4, 1, 1, 1] }], [0.62, { ...BACK, p: [0, 0.22, -1.25], pr: [-1.7, 1.0, 0.2], fl: [0.2, 0.55, -0.5, -0.6], fr: [-0.2, 0.3, -0.45, 0], hl: [0.6, 0.35, -1.8], hr: [-0.5, 0.3, -1.6], gun: [1.3, 0.2, 0.9, 0, 2, 1.5] }], [0.85, { ...BACK, p: [0, 0.13, -1.4], pr: [-1.5, 0.9, 0], fl: [0.55, 0.09, -0.65, -0.9], fr: [0.2, 0.1, -0.55, -0.7], hl: [0.4, 0.05, -2.1], hr: [-0.6, 0.05, -1.7], gun: [1.4, 0.05, 1.0, 0, 2.2, 1.5] }], [1, { ...BACK, p: [0, 0.13, -1.4], pr: [-1.5, 0.9, 0], fl: [0.55, 0.09, -0.65, -0.9], fr: [0.2, 0.1, -0.55, -0.7], hl: [0.4, 0.05, -2.1], hr: [-0.6, 0.05, -1.7], gun: [1.4, 0.05, 1.0, 0, 2.2, 1.5] }]]) },
};
{ let at = 0; for (const c of Object.values(CLIPS)) { c.start = at; at += c.n; } }
export const FRAMES = Object.values(CLIPS).reduce((n, c) => n + c.n, 0);
// phase: 0 to 1 through the clip.
export const frameOf = (clip, phase) => { const c = CLIPS[clip]; return c.start + (c.once ? Math.round(Math.min(1, phase) * (c.n - 1)) : Math.floor((((phase % 1) + 1) % 1) * c.n) % c.n); };
// The same, but as a pair of neighbouring frames and how far it is between them.
export function framesOf(clip, phase) {
  const c = CLIPS[clip]; if (c.once) { const p = Math.max(0, Math.min(1, phase)) * (c.n - 1), i = Math.min(c.n - 2, Math.floor(p)); return [c.start + i, c.start + i + 1, p - i]; }
  const p = (((phase % 1) + 1) % 1) * c.n, i = Math.floor(p) % c.n; return [c.start + i, c.start + (i + 1) % c.n, p - Math.floor(p)];
}
export function bones(clip, t) { const pose = clip.f(t), out = solve(pose); if (!clip.whole) return out; const g = clip.whole(t, { ...BASE, ...pose }); return out.map((m) => g.clone().multiply(m)); }
let texture;
export function rigTexture() {
  if (texture) return texture; const W = BONES * 3, data = new Float32Array(W * FRAMES * 4);
  for (const c of Object.values(CLIPS)) for (let i = 0; i < c.n; i++) bones(c, c.once ? i / (c.n - 1) : i / c.n).forEach((m, b) => { const e = m.elements; for (let r = 0; r < 3; r++) data.set([e[r], e[4 + r], e[8 + r], e[12 + r]], ((c.start + i) * W + b * 3 + r) * 4); });
  texture = new THREE.DataTexture(data, W, FRAMES, THREE.RGBAFormat, THREE.FloatType); texture.needsUpdate = true; return texture;
}
// aAnim: frame, frame to blend towards, blend, twist of the upper body towards the target.
// aPart: 0 draws the whole soldier, otherwise one bit per bone to keep. A broken body is drawn once per piece.
export const RIG_GLSL = `attribute vec3 aRig; attribute vec4 aAnim; attribute float aPart; varying float vGone;
float rigGone() { int m = int(aPart + 0.5), b = int((aRig.z > 0.5 ? aRig.y : aRig.x) + 0.5); return m == 0 || ((m >> b) & 1) == 1 ? 0.0 : 1.0; } uniform highp sampler2D uRig;
mat4 rigBone(float bone, float frame) { int x = int(bone + 0.5) * 3, y = int(frame + 0.5); return transpose(mat4(texelFetch(uRig, ivec2(x, y), 0), texelFetch(uRig, ivec2(x + 1, y), 0), texelFetch(uRig, ivec2(x + 2, y), 0), vec4(0.0, 0.0, 0.0, 1.0))); }
mat4 rigTurn(float bone) { float a = aAnim.w * (bone < 0.5 ? 0.35 : bone < 7.5 ? 1.0 : 0.0), c = cos(a), s = sin(a); return mat4(c, 0.0, -s, 0.0, 0.0, 1.0, 0.0, 0.0, s, 0.0, c, 0.0, 0.0, 0.0, 0.0, 1.0); }
mat4 rigPart(float bone) { return rigTurn(bone) * (rigBone(bone, aAnim.x) * (1.0 - aAnim.z) + rigBone(bone, aAnim.y) * aAnim.z); }
mat4 rigMatrix() { return aRig.z < 0.004 ? rigPart(aRig.x) : rigPart(aRig.x) * (1.0 - aRig.z) + rigPart(aRig.y) * aRig.z; }`;
