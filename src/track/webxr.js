// Real surface tracking through WebXR (Chrome on ARCore phones).
// Another tracker (for example one for iPhone) only has to match this class's methods.
import * as THREE from '../../vendor/three.module.js';
import { Clock } from './clock.js';
export class WebXRTracker {
  static async supported() { try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; } }
  constructor(renderer, scene, camera, overlay) { Object.assign(this, { renderer, scene, camera, overlay }); this.kind = 'ar'; this.last = null; this.hitM = new THREE.Matrix4(); this.pose = new THREE.Matrix4(); }
  async start({ onFrame, onPose, onEnd }) {
    const xr = this.renderer.xr; xr.enabled = true; xr.setReferenceSpaceType('local'); xr.setFramebufferScaleFactor(0.5); // the camera picture is not affected, only what is drawn over it
    const session = this.session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], optionalFeatures: ['anchors'], domOverlay: { root: this.overlay } });
    try {
      this.guard = (e) => e.preventDefault(); this.overlay.addEventListener('beforexrselect', this.guard);
      session.addEventListener('end', () => { this.overlay.removeEventListener('beforexrselect', this.guard); this.renderer.setAnimationLoop(null); xr.enabled = false; this.camera.matrixAutoUpdate = true; onEnd(); });
      await xr.setSession(session);
      this.source = await session.requestHitTestSource({ space: await session.requestReferenceSpace('viewer') });
    } catch (e) { await session.end().catch(() => {}); throw e; }
    const clock = this.clock = new Clock(); let good = -1e9;
    this.renderer.setAnimationLoop((t, frame) => {
      // The browser's ordinary screen refresh also calls this, without an AR frame. Those calls must not touch the clock:
      // the time they used up was lost, and the whole game ran in slow motion.
      if (!frame) return;
      const dt = clock.tick(t);
      const ref = xr.getReferenceSpace(), pose = frame.getViewerPose(ref);
      if (pose && !pose.emulatedPosition) good = clock.last; const tracked = !!pose && clock.last - good < 400 && session.visibilityState === 'visible'; // a frame or two without a fix should not stop the game
      if (pose) { this.camera.matrixAutoUpdate = false; this.camera.matrix.fromArray(pose.transform.matrix); this.camera.matrix.decompose(this.camera.position, this.camera.quaternion, this.camera.scale); this.camera.matrixWorld.copy(this.camera.matrix); }
      this.result = this.source ? frame.getHitTestResults(this.source)[0] ?? null : null; const hp = this.result?.getPose(ref);
      this.point = null; if (hp) { this.hitM.fromArray(hp.transform.matrix); if (this.hitM.elements[5] > 0.9) this.point = new THREE.Vector3().setFromMatrixPosition(this.hitM); }
      if (this.pending) { const go = this.pending; this.pending = null; go(frame, ref); }
      if (this.xrAnchor) { const ap = frame.trackedAnchors?.has(this.xrAnchor) ? frame.getPose(this.xrAnchor.anchorSpace, ref) : null; this.anchorM = ap ? this.pose.fromArray(ap.transform.matrix) : null; }
      onPose({ tracked }); onFrame(dt); this.renderer.render(this.scene, this.camera);
    });
  }
  // Looking for surfaces costs the phone time in every frame, so it stops once the play area is set.
  rest() { this.source?.cancel?.(); this.source = null; this.point = null; }
  async seek() { if (this.source || !this.session) return; const s = this.session; try { this.source = await s.requestHitTestSource({ space: await s.requestReferenceSpace('viewer') }); } catch { /* session ended */ } }
  hit() { return this.point?.clone() ?? null; }
  // Pins a pose to the real world so ARCore can correct drift.
  anchor(position, quaternion) {
    this.xrAnchor?.delete?.(); this.xrAnchor = null; this.anchorM = null;
    if (typeof XRFrame === 'undefined' || !XRFrame.prototype.createAnchor) return Promise.resolve(null);
    return new Promise((resolve) => { this.pending = (frame, ref) => { if (!frame.createAnchor) return resolve(null); frame.createAnchor(new XRRigidTransform({ x: position.x, y: position.y, z: position.z }, { x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w }), ref).then((a) => { this.xrAnchor = a; resolve(a); }, () => resolve(null)); }; });
  }
  anchorPose() { return this.xrAnchor ? this.anchorM : null; }
  async stop() { this.source?.cancel?.(); this.xrAnchor?.delete?.(); this.xrAnchor = null; await this.session?.end().catch(() => {}); }
}
