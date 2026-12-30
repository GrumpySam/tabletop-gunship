// AR on iPhone, inside the Variant Launch viewer. It answers the same calls as Android's Chrome, except that:
//   the camera picture is behind the page, so the page must be see-through and the canvas must stay visible;
//   the picture is the page's canvas, at whatever size the page gave it;
//   the phone's own position comes out inverted, so it is taken from the view, as the drawing library does;
//   it says nothing about being hidden, and reports lost tracking through an event;
//   a pin's corrected place is only on the pin itself.
// All of this was read from the viewer's open code (github.com/Variant3d/v-launch-sdk).
import { WebXRTracker } from './webxr.js';
const PATIENCE = 1500; // milliseconds of poor tracking before the game stops: a quick turn is over sooner
export class ViewerTracker extends WebXRTracker {
  constructor(...a) { super(...a); this.setDirect = null; this.viewer = true; this.poor = null; }
  cover() {}
  asks() { const a = super.asks(); return { ...a, requiredFeatures: ['local', ...a.requiredFeatures] }; }
  eye(pose) { return (pose.views[0] ?? pose).transform.matrix; }
  awake(session) { return (session.visibilityState ?? 'visible') === 'visible' && (this.poor === null || performance.now() - this.poor < PATIENCE); }
  pinned(frame, ref) { const m = super.pinned(frame, ref); return m && (this.xrAnchor.modelMatrix ?? m); }
  size() { const c = this.renderer.domElement, w = Math.round(innerWidth * this.scale), h = Math.round(innerHeight * this.scale); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
  async start(on) {
    const page = document.documentElement.classList, r = this.renderer; this.scale = r.getPixelRatio(); r.setSize(innerWidth, innerHeight); r.setRenderTarget(null);
    const quality = (e) => { this.status = String(e.detail?.status ?? ''); this.poor = /normal/i.test(this.status) ? null : this.poor ?? performance.now(); };
    const turned = () => { this.size(); setTimeout(() => this.size(), 400); }; // the new size is not always known straight away
    const done = () => { page.remove('through'); removeEventListener('vlaunch-ar-tracking', quality); removeEventListener('resize', turned); };
    page.add('through'); addEventListener('vlaunch-ar-tracking', quality); addEventListener('resize', turned);
    try { await super.start({ ...on, onEnd: () => { done(); on.onEnd(); } }); } catch (e) { done(); throw e; }
  }
}
