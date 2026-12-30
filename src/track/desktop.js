// Preview without AR: a virtual phone over a virtual table. Drag to look, WASD/QE to move.
import * as THREE from '../../vendor/three.module.js';
import { Clock } from './clock.js';
export class DesktopTracker {
  // way: whether the page lies on its side, as in turned.js.
  constructor(renderer, scene, camera, surface, way = () => 0) {
    Object.assign(this, { renderer, scene, camera, surface, way }); this.kind = 'preview'; this.gain = 1; this.keys = new Set(); this.yaw = 0; this.pitch = -0.8; this.pos = new THREE.Vector3(0, 0.78, 0.8); this.on = [];
  }
  async start({ onFrame, onPose }) {
    const table = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.05, 1.8), new THREE.MeshLambertMaterial({ color: 0xb7a58c })); table.position.y = -0.026;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshLambertMaterial({ color: 0xc8ccd0 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.75;
    this.room = new THREE.Group(); this.room.add(table, floor); this.scene.add(this.room); this.scene.background = new THREE.Color(0xdde1e4);
    const listen = (t, n, f, o) => { t.addEventListener(n, f, o); this.on.push(() => t.removeEventListener(n, f, o)); };
    let drag = null;
    listen(this.surface, 'pointerdown', (e) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    listen(window, 'pointermove', (e) => { if (drag?.id !== e.pointerId) return; const x = e.clientX - drag.x, y = e.clientY - drag.y, w = this.way(); this.yaw -= (w ? y * w : x) * 0.0028 * this.gain; this.pitch = Math.max(-1.55, Math.min(0.6, this.pitch - (w ? -x * w : y) * 0.0028 * this.gain)); drag.x = e.clientX; drag.y = e.clientY; });
    listen(window, 'pointerup', (e) => { if (drag?.id === e.pointerId) drag = null; }); listen(window, 'pointercancel', () => { drag = null; });
    listen(window, 'keydown', (e) => this.keys.add(e.code)); listen(window, 'keyup', (e) => this.keys.delete(e.code)); listen(window, 'blur', () => this.keys.clear());
    listen(window, 'resize', () => this.resize()); this.resize();
    const clock = this.clock = new Clock();
    this.renderer.setAnimationLoop((t) => {
      const dt = clock.tick(t);
      if (!this.override) {
        const k = (c) => this.keys.has(c) ? 1 : 0, f = k('KeyW') - k('KeyS'), r = k('KeyD') - k('KeyA'), s = 0.7 * dt;
        this.pos.x += (-Math.sin(this.yaw) * f + Math.cos(this.yaw) * r) * s; this.pos.z += (-Math.cos(this.yaw) * f - Math.sin(this.yaw) * r) * s; this.pos.y = Math.max(0.12, this.pos.y + (k('KeyE') - k('KeyQ')) * s);
      }
      this.camera.position.copy(this.pos); this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); this.camera.updateMatrixWorld();
      onPose({ tracked: true }); onFrame(dt); this.renderer.render(this.scene, this.camera);
    });
  }
  resize() { const side = this.way(), w = side ? innerHeight : innerWidth, h = side ? innerWidth : innerHeight; this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.fov = this.camera.aspect > 1 ? 46 : 62; this.camera.updateProjectionMatrix(); }
  // Where the crosshair meets the surface.
  hit() { const d = new THREE.Vector3(0, 0, -1).transformDirection(this.camera.matrixWorld), o = this.camera.position; if (d.y > -0.02) return null; return o.clone().addScaledVector(d, -o.y / d.y); }
  async anchor() { return null; }
  follow(d) { this.pos.y += d; } // keep looking down on a play area that is raised
  anchorPose() { return null; }
  async stop() { this.renderer.setAnimationLoop(null); this.on.forEach((f) => f()); this.room?.removeFromParent(); this.scene.background = null; }
}
