import test from 'node:test'; import assert from 'node:assert/strict';
import { WebXRTracker } from '../src/track/webxr.js'; import { ViewerTracker } from '../src/track/viewer.js'; import { wrongWay } from '../src/turned.js'; import { nothing } from '../src/view/audio.js';
const make = (C) => Object.assign(Object.create(C.prototype), { overlay: 'app', poor: null, xrAnchor: null });

test('in the iPhone viewer the game copes with what the viewer leaves out', () => {
  const v = make(ViewerTracker), a = make(WebXRTracker);
  assert.equal(v.awake({}), true, 'the viewer never says whether it is visible'); assert.equal(a.awake({ visibilityState: 'hidden' }), false); assert.equal(v.awake({ visibilityState: 'hidden' }), false);
  v.poor = performance.now() - 500; assert.equal(v.awake({}), true, 'a short wobble does not stop the game'); v.poor = performance.now() - 5000; assert.equal(v.awake({}), false, 'lost tracking does');
  assert.deepEqual(a.asks().requiredFeatures, ['hit-test', 'dom-overlay']); assert.ok(v.asks().requiredFeatures.includes('local'));
});

test('in the iPhone viewer positions come from where the viewer keeps them up to date', () => {
  const v = make(ViewerTracker), pose = { transform: { matrix: 'inverted' }, views: [{ transform: { matrix: 'right' } }] }; assert.equal(v.eye(pose), 'right'); assert.equal(make(WebXRTracker).eye(pose), 'inverted');
  const anchor = { anchorSpace: 's', modelMatrix: 'corrected' }, frame = { trackedAnchors: new Set([anchor]), getPose: () => ({ transform: { matrix: 'first' } }) };
  assert.equal(v.pinned(frame, 'ref'), null); v.xrAnchor = anchor; assert.equal(v.pinned(frame, 'ref'), 'corrected'); delete anchor.modelMatrix; assert.equal(v.pinned(frame, 'ref'), 'first');
  frame.trackedAnchors.clear(); assert.equal(v.pinned(frame, 'ref'), null);
});

test('the page knows where the AR viewer cannot open, and only blocks the button when that is certain', async () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'iPhone', platform: 'iPhone', maxTouchPoints: 5 }, configurable: true });
  try {
    const { elsewhere } = await import('../src/launch.js'), safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
    assert.equal(elsewhere('safari', safari), null); assert.equal(elsewhere(null, safari), null); assert.equal(elsewhere('launch-viewer', 'Variant Launch'), null);
    assert.equal(elsewhere('ios-chrome', safari.replace('Version/18.0', 'CriOS/140.0')).sure, true); assert.equal(elsewhere('wk-instagram', safari).sure, true); assert.equal(elsewhere('private-safari', safari).sure, false); assert.equal(elsewhere('wkwebview', safari).sure, false);
  } finally { Object.defineProperty(globalThis, 'navigator', was); }
});

test('in the viewer the screen is only flipped when the phone is clearly held the other way', () => {
  assert.equal(wrongWay(0.7, 1), false); assert.equal(wrongWay(-0.7, 1), true); assert.equal(wrongWay(0.7, -1), true); assert.equal(wrongWay(-0.7, -1), false);
  for (const right of [-0.4, 0, 0.4]) for (const way of [0, 1, -1]) assert.equal(wrongWay(right, way), false, 'upright, or looking down at the table');
});

test('the silent file that keeps iPhone sound alive is a valid sound file', () => {
  const [head, data] = nothing(48000).split(','), b = Buffer.from(data, 'base64'); assert.equal(head, 'data:audio/wav;base64');
  assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 16), 'RIFFWAVEfmt '); assert.equal(b.readUInt32LE(4), b.length - 8); assert.equal(b.readUInt32LE(24), 48000); assert.equal(b.readUInt32LE(40), b.length - 44); assert.ok(b.subarray(44).every((x) => x === 128));
});
