// Real surface tracking through WebXR (Chrome on ARCore phones).
// The iPhone's differences are in viewer.js. Another tracker only has to match this class's methods.
import * as THREE from '../../vendor/three.module.js';
import { Clock } from './clock.js';
import { Glide } from './glide.js';
import { Hold } from './hold.js';
const EVERY = 10; // milliseconds: a 120 Hz screen is drawn at 60, a 90 Hz one at 90
export class WebXRTracker {
  static async supported() { try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; } }
  constructor(renderer, scene, camera, overlay) { Object.assign(this, { renderer, scene, camera, overlay }); this.kind = 'ar'; this.last = null; this.hitM = new THREE.Matrix4(); this.pose = new THREE.Matrix4(); this.glide = new Glide(); this.hold = new Hold(); this.asked = 0; this.direct = false; this.smooth = null; }
  // Draw at the screen's own rate, on the page's canvas, instead of with each AR update. Only for when the gunsight covers the screen.
  setDirect(on) { if (on === this.direct) return; this.direct = on; } // the canvas is covered or uncovered once the other way has drawn, so nothing flashes
  cover(on) { const c = this.renderer.domElement; if (this.covered === on) return; this.covered = on; if (c) c.style.visibility = on ? 'visible' : 'hidden'; }
  // The page's canvas does not follow the AR picture's size, for example when the phone is turned after starting.
  fit() {
    const c = this.renderer.domElement, v = this.renderer.xr.getCamera?.().cameras[0]?.viewport; if (!c || !v?.z) return;
    if (c.width !== v.z || c.height !== v.w) { c.width = v.z; c.height = v.w; } if (this.wide !== v.z || this.high !== v.w) { this.wide = v.z; this.high = v.w; this.renderer.setViewport(0, 0, v.z, v.w); }
  }
  asks() { return { requiredFeatures: ['hit-test', 'dom-overlay'], optionalFeatures: ['anchors'], domOverlay: { root: this.overlay } }; }
  eye(pose) { return pose.transform.matrix; } // where the phone is
  awake(session) { return session.visibilityState === 'visible'; }
  // The pin's place as a matrix, or null when it is not known.
  pinned(frame, ref) { return this.xrAnchor && frame.trackedAnchors?.has(this.xrAnchor) ? frame.getPose(this.xrAnchor.anchorSpace, ref)?.transform.matrix ?? null : null; }
  drop(anchor) { try { anchor?.delete?.(); } catch { /* already gone */ } }
  place(pos, quat) { const c = this.camera; c.matrixAutoUpdate = false; c.position.copy(pos); c.quaternion.copy(quat); c.scale.set(1, 1, 1); c.matrix.compose(pos, quat, c.scale); c.matrixWorld.copy(c.matrix); }
  async start({ onFrame, onPose, onEnd }) {
    const xr = this.renderer.xr; xr.enabled = true; xr.setReferenceSpaceType('local'); xr.setFramebufferScaleFactor(0.5); // the camera picture is not affected, only what is drawn over it
    const session = this.session = await navigator.xr.requestSession('immersive-ar', this.asks());
    try {
      this.guard = (e) => e.preventDefault(); this.overlay.addEventListener('beforexrselect', this.guard);
      session.addEventListener('end', () => { this.overlay.removeEventListener('beforexrselect', this.guard); this.renderer.setAnimationLoop(null); xr.enabled = false; this.direct = false; this.cover(true); this.camera.matrixAutoUpdate = true; onEnd(); });
      await xr.setSession(session); this.cover(false);
      this.source = await session.requestHitTestSource({ space: await session.requestReferenceSpace('viewer') });
    } catch (e) { await session.end().catch(() => {}); throw e; }
    const clock = this.clock = new Clock(); let good = -1e9, refreshed = null, updated = null, drawn = -1e9; const P = new THREE.Vector3(), R = new THREE.Quaternion(), one = new THREE.Vector3(), pinP = new THREE.Vector3(), pinR = new THREE.Quaternion(), M = new THREE.Matrix4();
    const refresh = (stamp) => { // stamp: the screen's own time for this refresh, steadier than the moment the call arrives
      const now = performance.now(); if (!this.direct) { if (refreshed !== null) this.smooth?.screen((now - refreshed) / 1000); refreshed = now; return; }
      this.missed = 0; if (stamp - drawn < EVERY) return; drawn = stamp; if (refreshed !== null) this.smooth?.screen((now - refreshed) / 1000); refreshed = now;
      if (this.glide.at === null) return; this.glide.get(now / 1000, P, R); this.place(P, R); const dt = clock.tick(); onFrame(dt); if (!this.direct) return; // onFrame may have switched back
      const was = this.renderer.getRenderTarget(); xr.enabled = false; try { this.fit(); this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.camera); } finally { xr.enabled = true; this.renderer.setRenderTarget(was); } this.cover(true);
    };
    this.renderer.setAnimationLoop((t, frame) => {
      // The browser's ordinary screen refresh also calls this, without an AR frame. Those calls must not touch the clock:
      // the time they used up was lost, and the whole game ran in slow motion.
      if (!frame) return refresh(t);
      const now = performance.now(); if (updated !== null) this.smooth?.ar((now - updated) / 1000); updated = now;
      // Only when AR keeps updating and the page does not. After one long hitch both have waited, and the page is about to catch up.
      this.missed = this.direct ? (this.missed ?? 0) + 1 : 0; if (this.missed > 8 && clock.last !== null && now - clock.last > 400) { this.setDirect(false); this.smooth?.go('off', 'the page stopped refreshing'); } // AR takes over
      const direct = this.direct, dt = direct ? 0 : clock.tick(t);
      const ref = xr.getReferenceSpace(), pose = frame.getViewerPose(ref);
      if (pose && !pose.emulatedPosition) good = now; const tracked = !!pose && now - good < 400 && this.awake(session); // a frame or two without a fix should not stop the game
      if (pose) {
        M.fromArray(this.eye(pose)).decompose(P, R, one);
        // The pin and the phone are read from the same update, so a correction to both can be told from a jump of one.
        const ap = tracked && !pose.emulatedPosition ? this.pinned(frame, ref) : null; let together = false;
        if (ap) { M.fromArray(ap).decompose(pinP, pinR, one); together = this.hold.add(pinP, pinR, P, R, now / 1000); }
        this.glide.add(P, R, now / 1000, together);
      }
      if (pose && !direct) { this.camera.matrixAutoUpdate = false; this.camera.matrix.fromArray(this.eye(pose)); this.camera.matrix.decompose(this.camera.position, this.camera.quaternion, this.camera.scale); this.camera.matrixWorld.copy(this.camera.matrix); }
      this.result = this.source ? frame.getHitTestResults(this.source)[0] ?? null : null; const hp = this.result?.getPose(ref);
      this.point = null; if (hp) { this.hitM.fromArray(hp.transform.matrix); if (this.hitM.elements[5] > 0.9) this.point = new THREE.Vector3().setFromMatrixPosition(this.hitM); }
      if (this.pending) { const go = this.pending; this.pending = null; go(frame, ref); }
      onPose({ tracked }); if (direct) return; onFrame(dt); this.renderer.render(this.scene, this.camera); this.cover(false);
    });
  }
  // Looking for surfaces costs the phone time in every frame, so it stops once the play area is set.
  rest() { this.source?.cancel?.(); this.source = null; this.point = null; }
  async seek() { if (this.source || !this.session) return; const s = this.session; try { this.source = await s.requestHitTestSource({ space: await s.requestReferenceSpace('viewer') }); } catch { /* session ended */ } }
  hit() { return this.point?.clone() ?? null; }
  // Pins a pose to the real world so ARCore can correct drift.
  anchor(position, quaternion) {
    this.unpin(); const mine = this.asked;
    if (typeof XRFrame === 'undefined' || !XRFrame.prototype.createAnchor) return Promise.resolve(null);
    return new Promise((resolve) => { this.pending = (frame, ref) => { if (!frame.createAnchor) return resolve(null); frame.createAnchor(new XRRigidTransform({ x: position.x, y: position.y, z: position.z }, { x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w }), ref).then((a) => { if (mine !== this.asked) { this.drop(a); return resolve(null); } this.xrAnchor = a; resolve(a); }, () => resolve(null)); }; });
  }
  unpin() { this.asked++; this.pending = null; this.drop(this.xrAnchor); this.xrAnchor = null; this.hold.reset(); }
  // Where the pinned pose is now: { pos, quat }, always upright.
  anchorPose() { return this.xrAnchor && this.hold.at !== null ? this.hold.get(performance.now() / 1000) : null; }
  async stop() { this.source?.cancel?.(); this.drop(this.xrAnchor); this.xrAnchor = null; await this.session?.end().catch(() => {}); }
}
