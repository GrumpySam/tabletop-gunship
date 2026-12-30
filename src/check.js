// The phone check: does AR run well here, and can two phones talk directly while it does?
import * as THREE from '../vendor/three.module.js';
import { WebXRTracker } from './track/webxr.js';
import { ViewerTracker } from './track/viewer.js';
import { iPhone, inViewer, ready, open, WHY } from './launch.js';
import { shareText } from './share.js';
import { CODE, letIn, unlocked } from './menu.js';
// Part of the developer page, so behind the same code. A link from the other phone brings it along.
letIn(new URLSearchParams(location.search).get('dev')); if (!unlocked()) location.replace('./?page=dev');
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
$('open').onclick = () => open({ dev: CODE, ...($('code').value ? { code: $('code').value } : {}) });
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
// As much as the game would send: 20 updates a second of about 450 bytes, or 10 when going round by a relay.
const DIRECT = 50, ROUND = 100, SIZE = 450, INVITE = 'Send this page to the other phone'; let tie = null, l = null, timer = 0;
$('code').value = new URLSearchParams(location.search).get('code')?.replace(/\D/g, '').slice(0, 4) ?? '';
const fresh = () => Object.assign(l, { pings: [], gaps: [], last: null, from: performance.now(), route: null, viaDirect: tie.direct });
const pump = () => { clearInterval(timer); timer = setInterval(() => tie?.send(new Uint8Array(SIZE)), tie.direct ? DIRECT : ROUND); };
$('link').onclick = async () => {
  if (tie) { const old = tie; tie = null; clearInterval(timer); finishLink(old); $('link').textContent = 'Link'; $('invite').hidden = true; text('link-note', 'Not linked'); return old.close(); }
  const { Link, newCode } = await import('./net/link.js'); net ??= await import('./net/probe.js'); if (!/^\d{4}$/.test($('code').value)) $('code').value = newCode(); const code = $('code').value;
  l = { began: performance.now(), pings: [], gaps: [], last: null, live: 'waiting', drops: 0 }; const mine = l; $('link').textContent = 'Unlink'; $('invite').hidden = false; $('invite').textContent = INVITE; lines.link = 'code entered, no other phone joined'; text('link-note', `Waiting for the other phone. Enter ${code} there and tap Link.`);
  setTimeout(() => { if (l === mine && !l.from && tie) text('link-note', `Still waiting. The other phone needs to show ${code}, with Link tapped.`); }, 25000);
  tie = new Link(code, {
    join: () => { l.after ??= (performance.now() - l.began) / 1000; $('invite').hidden = true; fresh(); pump(); beat(l); },
    change: () => { if (l.viaDirect !== tie.direct) { fresh(); pump(); } },
    leave: () => { l.drops++; clearInterval(timer); finishLink(tie); l.live = 'other phone left'; text('link-note', 'The other phone left, or the link dropped. Waiting for it to come back.'); },
    message: () => { const now = performance.now(); if (l.last !== null) l.gaps.push(now - l.last); l.last = now; },
    error: (e) => { lines.link = `failed: ${e}`; text('link-note', `Could not link (${e}). Unlink and link again.`); },
  });
};
// The address carries the code, so the other phone only has to tap Link.
$('invite').onclick = (e) => { const u = new URL('check.html', location.href); u.searchParams.set('code', $('code').value); u.searchParams.set('dev', CODE); shareText(e.currentTarget, 'Phone check', u.href, phone); };
let net = null;
async function beat(mine) {
  if (mine.beating) return; mine.beating = true;
  while (tie?.linked && l === mine) { const direct = tie.direct, t = await tie.ping(); if (!tie || l !== mine) break; if (t !== null && direct === tie.direct) l.pings.push(t); l.route = await tie.route().catch(() => null) ?? l.route; if (!tie || l !== mine) break; finishLink(tie); l.live = `linked${tie.direct ? '' : ' (relay)'}, ${ms(t)}`;
    text('link-note', `Linked, ${l.route ?? 'route not known'}. ${ms(mid(l.pings))} there and back.${tie.direct ? '' : tie.blocked ? ` No direct link: ${net.why(tie.mine, tie.theirs)}.` : ' Still trying for a direct link.'}`); await new Promise((r) => setTimeout(r, 1000)); }
  mine.beating = false;
}
function finishLink(t) {
  if (!l?.from) return; const secs = l.gaps.reduce((x, y) => x + y, 0) / 1000;
  lines.link = `linked after ${l.after.toFixed(1)} s, ${l.route ?? 'route not known'}\nThere and back: ${ms(mid(l.pings))}, slowest 5% ${ms(mid(l.pings, 0.95))}\nUpdates: ${secs ? (l.gaps.length / secs).toFixed(1) : '0'} a second arrived (${l.viaDirect ? 1000 / DIRECT : 1000 / ROUND} sent), longest gap ${ms(l.gaps.length ? l.gaps.reduce((x, y) => Math.max(x, y), 0) : null)}, dropped ${l.drops} times${l.viaDirect ? '' : `\nNo direct link: ${t.blocked ? net.why(t.mine, t.theirs) : 'was still being tried'}${t.failed ? ` (${t.failed})` : ''}`}\nThis phone's connection: ${net.tell(t.mine)}\nOther phone's connection: ${net.tell(t.theirs)}`;
}

// ---------- Report ----------
const can = () => { const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'); return [['Device', navigator.userAgent.match(/\(([^)]*)\)/)?.[1] ?? '?'], ['Opened in', inViewer ? 'Variant Launch viewer' : iPhone ? 'iPhone browser' : 'browser'], ['Start-up', lines.state ?? 'not finished'], ['Graphics', `${gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}, fine colour ${gl.getExtension('EXT_color_buffer_float') ? 'full' : gl.getExtension('EXT_color_buffer_half_float') ? 'half' : 'no'}`], ['Screen', `${innerWidth}x${innerHeight} at ${devicePixelRatio}`], ['Direct links', 'RTCPeerConnection' in window ? 'offered' : 'NOT offered'], ['AR', lines.ar ?? 'not tried'], ['Link', lines.link ?? 'not tried']]; };
$('report').onclick = (e) => shareText(e.currentTarget, 'Phone check report', ['Tabletop Gunship phone check', ...can().map(([k, v]) => `${k}: ${v}`)].join('\n'), phone);
