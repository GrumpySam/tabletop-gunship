// Marks out a rectangle on a real surface: two corners along one edge, then the depth.
import * as THREE from '../vendor/three.module.js';
import { middle } from './track/scan.js';
export const LIMIT = { min: 0.4, max: 4, lift: 1.4 }, TABLE = 0.75, HEIGHTS = [['Surface', 0], ['Coffee table', 0.45], ['Table', TABLE], ['Counter', 0.95]]; // metres
const clamp = (v) => Math.min(LIMIT.max, Math.max(LIMIT.min, v));
export class Placement {
  constructor(scene) {
    this.lift = 0; this.step = 'a'; this.size = { x: 0, z: 0 }; this.point = null; this.valid = true;
    this.group = new THREE.Group(); this.fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.28 }));
    this.edge = new THREE.LineSegments(new THREE.EdgesGeometry(this.fill.geometry), new THREE.LineBasicMaterial({ color: 0xffc23d })); this.group.add(this.fill, this.edge); this.group.visible = false;
    // When raised: legs down to the real surface and the outline left on it, so the height can be judged.
    this.legs = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.55 })); this.legs.frustumCulled = false; this.legs.visible = false; this.group.add(this.legs);
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.024, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff })); this.reticle.visible = false;
    this.root = new THREE.Group(); this.root.add(this.group, this.reticle); scene.add(this.root);
  }
  // The pin placed with the first corner. When the phone corrects its map, everything marked so far moves with it.
  follow(pin) {
    if (!pin || this.step === 'a') return; const q = this.q ??= new THREE.Quaternion();
    if (!this.pin) { this.pin = { pos: pin.pos.clone(), back: pin.quat.clone().invert() }; return; }
    this.root.quaternion.copy(q.copy(pin.quat).multiply(this.pin.back)); this.root.position.copy(this.pin.pos).negate().applyQuaternion(q).add(pin.pos); this.root.updateMatrixWorld(true);
  }
  release() { this.pin = null; this.root.position.set(0, 0, 0); this.root.quaternion.identity(); this.root.updateMatrixWorld(true); }
  // Where the real surface under the rectangle is, in the room.
  surface() { this.root.updateMatrixWorld(true); const position = this.group.getWorldPosition(new THREE.Vector3()); position.y -= this.lift; return { position, quaternion: this.group.getWorldQuaternion(new THREE.Quaternion()) }; }
  update(point, camera) {
    this.eye = this.root.worldToLocal(camera.position.clone()); if (point) this.root.worldToLocal(point);
    if (point && !this.a) { this.seen = [...(this.seen ?? []), point.y].slice(-20); } if (point && this.a) point.y = this.a.y; this.point = point; this.reticle.visible = !!point && this.step !== 'adjust'; if (!point) return;
    this.reticle.position.copy(point);
    if (this.step === 'b') { const d = point.clone().sub(this.a); this.size.x = Math.min(LIMIT.max, d.length()); this.valid = d.length() >= LIMIT.min; this.layout(this.a, point, 0.004); }
    if (this.step === 'c') { const e = this.b.clone().sub(this.a).normalize(), n = new THREE.Vector3(-e.z, 0, e.x), depth = point.clone().sub(this.a).dot(n); this.size.z = Math.min(LIMIT.max, Math.abs(depth)); this.valid = Math.abs(depth) >= LIMIT.min; this.layout(this.a, this.b, Math.sign(depth) * Math.max(0.004, this.size.z)); }
  }
  layout(a, b, depth) {
    const e = b.clone().sub(a); if (e.lengthSq() < 1e-6) return; e.normalize(); const n = new THREE.Vector3(-e.z, 0, e.x);
    const c = a.clone().addScaledVector(e, this.size.x / 2).addScaledVector(n, depth / 2), toCam = this.eye.clone().sub(c), z = n.clone().multiplyScalar(toCam.dot(n) < 0 ? -1 : 1);
    this.group.position.copy(c); this.group.rotation.set(0, Math.atan2(z.x, z.z), 0); this.scale(Math.abs(depth));
  }
  scale(z = this.size.z) { this.group.visible = true; for (const m of [this.fill, this.edge]) { m.scale.set(this.size.x, 1, z); m.position.y = 0.002; } this.stand(z); }
  stand(z) {
    this.legs.visible = this.lift > 0; if (!this.lift) return; const x = this.size.x / 2, d = z / 2, y = -this.lift, c = [[-x, -d], [x, -d], [x, d], [-x, d]], p = []; c.forEach(([a, b], i) => { const [e, f] = c[(i + 1) % 4]; p.push(a, 0, b, a, y, b, a, y, b, e, y, f); });
    this.legs.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  }
  // Metres above the surface the rectangle was marked on.
  raise(to) { to = Math.min(LIMIT.lift, Math.max(0, Math.round(to * 100) / 100)); this.group.position.y += to - this.lift; this.lift = to; this.scale(); }
  // One reading of the surface can be a few centimetres off, so the height is the middle of the latest ones close to it.
  level(p) { const near = (this.seen ?? []).filter((y) => Math.abs(y - p.y) < 0.06); if (near.length) p.y = middle(near); return p; }
  set() {
    if (!this.point) return;
    if (this.step === 'a') { this.a = this.level(this.point.clone()); this.step = 'b'; this.valid = false; }
    else if (this.step === 'b' && this.valid) { this.b = this.point.clone(); this.b.y = this.a.y; this.step = 'c'; this.valid = false; }
    else if (this.step === 'c' && this.valid) this.step = 'adjust';
  }
  quick() { if (!this.point) return; const d = this.eye.clone().sub(this.level(this.point)); this.size = { x: 1, z: 1 }; this.group.position.copy(this.point); this.group.rotation.set(0, Math.atan2(d.x, d.z), 0); this.scale(); this.quickPlaced = true; this.step = 'adjust'; }
  resize(axis, d) { this.size[axis] = Math.round(clamp(this.size[axis] + d) * 100) / 100; this.scale(); }
  back() { if (this.lift) this.raise(0); if (this.quickPlaced) { this.step = 'a'; this.quickPlaced = false; } else this.step = { b: 'a', c: 'b', adjust: 'c' }[this.step]; if (this.step === 'a') { this.a = null; this.seen = []; this.release(); this.group.visible = false; this.size = { x: 0, z: 0 }; this.valid = true; } }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}
