// Marks out a rectangle on a real surface: two corners along one edge, then the depth.
import * as THREE from '../vendor/three.module.js';
import { middle } from './track/scan.js';
export const LIMIT = { min: 0.4, max: 4, lift: 1.4 }, TABLE = 0.75, HEIGHTS = [['As placed', 0], ['Coffee table', 0.45], ['Table', TABLE], ['Counter', 0.95]]; // metres
function tag(n) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'); c.fillStyle = '#ffc23d'; c.beginPath(); c.arc(32, 32, 31, 0, 7); c.fill(); c.fillStyle = '#15191c'; c.font = '700 44px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 32, 35);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false })); s.scale.setScalar(0.07); s.renderOrder = 9; return s;
}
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
  // ---------- Two phones ----------
  // Where the rectangle lies as seen from its first two corners, so that a phone that marks the same two corners can draw
  // it in the same place: from the middle between them, along the edge and out from it. Nothing without corners.
  frame() {
    if (!this.a || !this.b) return null; const e = this.b.clone().sub(this.a), span = e.length(); e.divideScalar(span); const c = this.group.position.clone().sub(this.a.clone().add(this.b).multiplyScalar(0.5));
    return { span, along: c.dot(e), out: c.x * -e.z + c.z * e.x, turn: this.group.rotation.y - Math.atan2(e.x, e.z), x: this.size.x, z: this.size.z, lift: this.lift };
  }
  // The other phone's rectangle. With one set, two corners are enough. area: what frame() gave there.
  match(area) { this.area = area; if (this.step === 'adjust' || this.step === 'c') { if (this.a && this.b) this.fit(); else this.back(); } }
  fit() {
    const { along, out, turn, x, z, lift } = this.area, e = this.b.clone().sub(this.a).normalize(), n = new THREE.Vector3(-e.z, 0, e.x); this.size = { x, z }; this.lift = lift;
    this.group.position.copy(this.a).add(this.b).multiplyScalar(0.5).addScaledVector(e, along).addScaledVector(n, out); this.group.position.y = this.a.y + lift; this.group.rotation.set(0, Math.atan2(e.x, e.z) + turn, 0); this.step = 'adjust'; this.scale();
  }
  // Metres between how far apart the corners are here and on the other phone. More than a few centimetres means they are not the same corners.
  get misfit() { return this.area && this.a && this.b ? this.b.distanceTo(this.a) - this.area.span : 0; }
  swap() { [this.a, this.b] = [this.b, this.a]; this.fit(); }
  // Numbers on the first two corners, so the other player can see which ones they are.
  number() { this.tags ??= [1, 2].map((n) => { const s = tag(n); this.root.add(s); return s; }); [this.a, this.b].forEach((p, i) => { this.tags[i].visible = !!p; if (p) this.tags[i].position.copy(p).setY(p.y + 0.05); }); }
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
    if (point && !this.a) { this.seen = [...(this.seen ?? []), point.y].slice(-20); } if (point && this.a) point.y = this.a.y; this.point = point; this.reticle.visible = !!point && this.step !== 'adjust'; if (!point) { if (this.square && this.step === 'a') this.group.visible = false; return; }
    this.reticle.position.copy(point);
    if (this.square && this.step === 'a') { if (this.scan) this.group.visible = false; else this.here(point); this.reticle.visible = !!this.scan; }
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
    if (!this.point) return; if (this.square && this.step === 'a') return this.quick();
    if (this.step === 'a') { this.a = this.level(this.point.clone()); this.step = 'b'; this.valid = false; }
    else if (this.step === 'b' && this.valid) { this.b = this.point.clone(); this.b.y = this.a.y; if (this.area) this.fit(); else { this.step = 'c'; this.valid = false; } }
    else if (this.step === 'c' && this.valid) this.step = 'adjust';
  }
  // A square metre around this point, facing the player.
  here(p) { const d = this.eye.clone().sub(p); this.size = { x: 1, z: 1 }; this.group.position.copy(p); this.group.rotation.set(0, Math.atan2(d.x, d.z), 0); this.scale(); }
  quick() { if (!this.point) return; this.here(this.level(this.point)); this.quickPlaced = true; this.step = 'adjust'; }
  resize(axis, d) { this.size[axis] = Math.round(clamp(this.size[axis] + d) * 100) / 100; this.scale(); }
  back() { if (this.area && this.step === 'adjust') { this.step = 'b'; this.b = null; this.lift = 0; this.legs.visible = false; return; } if (this.lift) this.raise(0); if (this.quickPlaced) { this.step = 'a'; this.quickPlaced = false; } else this.step = { b: 'a', c: 'b', adjust: 'c' }[this.step]; if (this.step === 'b') this.b = null; if (this.step === 'a') { this.a = null; this.seen = []; this.release(); this.group.visible = false; this.size = { x: 0, z: 0 }; this.valid = true; } }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); }
}
