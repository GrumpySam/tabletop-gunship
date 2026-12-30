// Records how a real hand follows a target. Positions are relative to the play area; no camera images.
import * as THREE from '../vendor/three.module.js';
import { COLOR } from './view/models.js';
import { SECONDS, targetAt } from './recorder-path.js';
export class Recorder {
  constructor(posture) { this.posture = posture; this.t = 0; this.rows = []; this.root = new THREE.Group(); this.target = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 20), new THREE.MeshLambertMaterial({ color: COLOR.hostile })); this.root.add(this.target); }
  fit(size) { this.size = size; const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(size.x, size.z).rotateX(-Math.PI / 2)), new THREE.LineBasicMaterial({ color: COLOR.goal })); this.root.add(e); }
  update(dt, o, d) {
    this.t += dt; const p = targetAt(Math.min(this.t, SECONDS - 0.01)); this.target.position.set(p.x * this.size.x / 2, 0.01, p.z * this.size.z / 2); this.root.updateMatrixWorld();
    const inv = this.root.matrixWorld.clone().invert(), lo = o.clone().applyMatrix4(inv), ld = d.clone().transformDirection(inv), r = (v) => Math.round(v * 1e5) / 1e5;
    this.rows.push([this.t, lo.x, lo.y, lo.z, ld.x, ld.y, ld.z, this.target.position.x, this.target.position.y, this.target.position.z, p.moving ? 1 : 0].map(r)); return this.t >= SECONDS;
  }
  data(source) { return { format: 'gunship-aim-1', source, posture: this.posture, size: this.size, columns: ['t', 'ox', 'oy', 'oz', 'dx', 'dy', 'dz', 'tx', 'ty', 'tz', 'moving'], rows: this.rows }; }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}
