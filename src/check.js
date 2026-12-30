// The phone check: does AR run well here, and can two phones talk directly while it does?
import * as THREE from '../vendor/three.module.js';
import { WebXRTracker } from './track/webxr.js';
import { ViewerTracker } from './track/viewer.js';
import { iPhone, inViewer, ready, open, WHY } from './launch.js';
import { shareText } from './share.js';
const $ = (id) => document.getElementById(id), text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
const phone = matchMedia('(pointer: coarse)').matches, mid = (a, q = 0.5) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(q * a.length))] : null, ms = (v) => v === null ? 'not measured' : `${Math.round(v)} ms`;
const lines = { ar: null, link: null };

// ---------- AR ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, alpha: true }); renderer.setPixelRatio(Math.min(1.25, devicePixelRatio));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.01, 30);
const ring = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.024, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
const mark = new THREE.Group(); mark.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.2, 0.1, 0.2).translate(0, 0.05, 0)), new THREE.LineBasicMaterial({ color: 0xffc23d })), new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.4 }))); scene.add(ring, mark);
let tracker = null, a = null;
(iPhone ? ready() : Promise.resolve('here')).then(async (state) => {
  const ok = await WebXRTracker.supported(), away = !ok && state === 'open', b = $('ar'); b.disabled = !ok; b.textContent = ok ? 'Start AR' : 'AR not available here'; $('open').hidden = !away;
  $('note').textContent = away ? 'iPhones need a small viewer for AR. Tap the button, then tap Open. Nothing is installed.' : ok ? '' : iPhone ? WHY[state] ?? WHY.silent : 'AR needs Chrome on an Android phone, or an iPhone. The link can still be tested here.'; lines.state = `${state}, AR ${ok ? 'available' : 'not available'}`;
});
$('open').onclick = () => open($('code').value ? { code: $('code').value } : {});
$('ar').onclick = async () => {
  a = { began: performance.now(), steps: [], found: null, lost: 0, losses: 0, tracked: true, set: null, wide: 0, travel: 0, was: null }; mark.visible = ring.visible = false; tracker = new (inViewer ? ViewerTracker : WebXRTracker)(renderer, scene, camera, $('app'));
  $('home').hidden = true; $('live').hidden = false;
  try { await tracker.start({ onFrame: frame, onPose: ({ tracked }) => { if (!tracked && a.tracked) a.losses++; a.tracked = tracked; }, onEnd: ended }); } catch (e) { lines.ar = `could not start: ${e?.name ?? ''} ${e?.message ?? e ?? 'no reason given'}`; $('note').textContent = `AR ${lines.ar}`; ended(); }
};
function frame() {
  const now = performance.now(), raw = tracker.clock?.raw, p = tracker.hit(); if (raw) a.steps.push(raw * 1000); if (!a.tracked) a.lost += raw ?? 0; if (innerWidth > innerHeight) a.wide++;
  if (p && a.found === null) a.found = (now - a.began) / 1000; ring.visible = !!p; if (p) ring.position.copy(p);
  if (a.was) { const d = camera.position.distanceTo(a.was); if (d < 0.5) a.travel += d; } a.was = (a.was ?? new THREE.Vector3()).copy(camera.position);
  const pin = tracker.anchorPose(); if (pin) { mark.position.copy(pin.pos); mark.quaternion.copy(pin.quat); }
  if (now < (a.next ?? 0)) return; a.next = now + 250; const left = a.set ? Math.ceil(30 - (now - a.set) / 1000) : 0;
  text('tip', !a.tracked ? 'Tracking lost. Point at the table and move slowly.' : !a.set ? p ? 'Put the ring on the table and set the marker.' : 'Move the phone slowly over a table until a ring appears.' : left > 0 ? `Walk around the box. It should stay put. ${left} s` : 'Done. Tap Finish.'); $('set').disabled = !p;
  text('stats', `${Math.round(1000 / (mid(a.steps.slice(-120)) ?? 1000))} fps\n${a.tracked ? 'tracking' : 'NOT TRACKING'} ${tracker.status ?? ''}\n${renderer.domElement.width} x ${renderer.domElement.height}${innerWidth > innerHeight ? '' : ' upright'}\n${tie ? l.live : 'not linked'}`);
}
$('set').onclick = async () => { const p = tracker?.hit(); if (!p) return; mark.position.copy(p); mark.quaternion.identity(); mark.visible = true; a.pinned = !!await tracker.anchor(p, mark.quaternion.clone()); a.set = performance.now(); };
$('stop').onclick = () => tracker?.stop();
function ended() {
  if (tracker?.clock) { const s = a.steps.slice(30); lines.ar = `ran ${Math.round((performance.now() - a.began) / 1000)} s, ${mid(s) ? Math.round(1000 / mid(s)) : '?'} fps, slowest 5% ${ms(mid(s, 0.95))}\nSurface found: ${a.found === null ? 'never' : `after ${a.found.toFixed(1)} s`}\nMarker: ${a.set ? `${a.pinned ? 'pinned' : 'NOT pinned'}, largest jump ${Math.round(tracker.hold.worst * 100)} cm, phone moved ${a.travel.toFixed(1)} m` : 'never set'}\nTracking: lost ${a.losses} times, ${a.lost.toFixed(1)} s${tracker.status ? `, last reported ${tracker.status}` : ''}\nSideways: ${Math.round(100 * a.wide / Math.max(1, a.steps.length))}% of the time, picture ${renderer.domElement.width}x${renderer.domElement.height}`; }
  tracker = null; $('live').hidden = true; $('home').hidden = false;
}

// ---------- Link ----------
// As much as the game would send: 20 updates a second of about 450 bytes.
const EVERY = 50, SIZE = 450; let tie = null, l = null, timer = 0;
$('code').value = new URLSearchParams(location.search).get('code')?.replace(/\D/g, '').slice(0, 4) ?? '';
$('link').onclick = async () => {
  if (tie) { finishLink(); await tie.close(); tie = null; $('link').textContent = 'Link'; $('invite').hidden = true; return text('link-note', 'Not linked'); }
  const { Link, newCode } = await import('./net/link.js'); if (!/^\d{4}$/.test($('code').value)) $('code').value = newCode(); const code = $('code').value;
  l = { began: performance.now(), pings: [], gaps: [], got: 0, bytes: 0, last: null, live: 'waiting', drops: 0 }; $('link').textContent = 'Unlink'; $('invite').hidden = false; $('invite').textContent = INVITE; text('link-note', `Waiting for the other phone. Enter ${code} there and tap Link.`); const mine = l; setTimeout(() => { if (l === mine && !l.from && !l.failed && tie) text('link-note', `Still waiting. The other phone needs to show ${code}, with Link tapped.`); }, 20000); lines.link = `code entered, no other phone joined`;
  tie = new Link(code, {
    join: async () => { l.failed = false; $('invite').hidden = true; l.after ??= (performance.now() - l.began) / 1000; l.from = performance.now(); l.last = null; clearInterval(timer); timer = setInterval(() => tie?.send(new Uint8Array(SIZE)), EVERY); beat(); },
    leave: () => { l.drops++; clearInterval(timer); finishLink(); l.live = 'other phone left'; text('link-note', 'The other phone left.'); },
    message: (d) => { const now = performance.now(); if (l.last !== null) l.gaps.push(now - l.last); l.last = now; l.got++; l.bytes += d.byteLength ?? 0; },
    error: (e) => { if (tie?.peer) return; l.failed = true; lines.link = `failed: ${e}`; text('link-note', e === 'peer-connect-failed' ? 'The phones found each other, but could not connect directly. Put both on the same Wi-Fi with any VPN off, then unlink and link again.' : `Could not link (${e}). Unlink and link again.`); },
  });
};
const INVITE = 'Send this page to the other phone';
// The address carries the code, so the other phone only has to tap Link.
$('invite').onclick = (e) => { const u = new URL('check.html', location.href); u.searchParams.set('code', $('code').value); shareText(e.currentTarget, 'Phone check', u.href, phone); };
async function beat() {
  while (tie?.peer) { const t = await tie.ping(); if (t !== null) l.pings.push(t); l.route ??= await tie.route().catch(() => null); finishLink(); l.live = `linked, ${ms(t)}`; text('link-note', `Linked, ${l.route ?? 'route not known'}. ${ms(mid(l.pings))} there and back.`); await new Promise((r) => setTimeout(r, 1000)); }
}
function finishLink() { if (l?.from) lines.link = `linked after ${l.after.toFixed(1)} s, ${l.route ?? 'route not known'}\nThere and back: ${ms(mid(l.pings))}, slowest 5% ${ms(mid(l.pings, 0.95))}\nUpdates: ${(l.gaps.length / Math.max(0.05, l.gaps.reduce((x, y) => x + y, 0) / 1000)).toFixed(1)} a second arrived, longest gap ${ms(l.gaps.length ? l.gaps.reduce((x, y) => Math.max(x, y), 0) : null)}, dropped ${l.drops} times`; }

// ---------- Report ----------
const can = () => { const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'); return [['Device', navigator.userAgent.match(/\(([^)]*)\)/)?.[1] ?? '?'], ['Opened in', inViewer ? 'Variant Launch viewer' : iPhone ? 'iPhone browser' : 'browser'], ['Start-up', lines.state ?? 'not finished'], ['Graphics', `${gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}, fine colour ${gl.getExtension('EXT_color_buffer_float') ? 'full' : gl.getExtension('EXT_color_buffer_half_float') ? 'half' : 'no'}`], ['Screen', `${innerWidth}x${innerHeight} at ${devicePixelRatio}`], ['Direct links', 'RTCPeerConnection' in window ? 'offered' : 'NOT offered'], ['AR', lines.ar ?? 'not tried'], ['Link', lines.link ?? 'not tried']]; };
$('report').onclick = (e) => shareText(e.currentTarget, 'Phone check report', ['Tabletop Gunship phone check', ...can().map(([k, v]) => `${k}: ${v}`)].join('\n'), phone);
