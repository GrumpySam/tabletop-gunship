import * as THREE from '../vendor/three.module.js';
import { TUNING } from './tuning.js';
import { OPTIONS, sanitise, defaults } from './options.js';
import { cards, nameOf, route } from './missions.js';
import { Pages, PAGES, CODE, letIn, lock, unlocked, choice, setting, soundPanel, volumes, loudness, pack, unpack, make } from './menu.js';
import { picture, ICONS } from './pictures.js';
import { Sim, DT, halfExtents } from './sim/sim.js';
import { Stage } from './view/stage.js';
import { Audio } from './view/audio.js';
import { Cues } from './view/cues.js';
import { Dial, POINTS, point, facing } from './compass.js';
import { Sight, zoomFor } from './view/sight.js'; import { taleOf, clock, GOAL_OF } from './story.js'; import { risky } from './sim/goals.js';
import { drawing } from './view/reticle.js';
import { Quality } from './view/quality.js';
import { loadModels } from './view/models.js';
import { Placement, HEIGHTS, LIMIT } from './placement.js';
import { Scan } from './track/scan.js';
import { shareText } from './share.js';
import { Pilot, pilotPage, nameLoadout, carried, summary } from './pilot.js';
import { rookie, finished, pack as packPilot } from './save.js';
import { equip, fitted, tankers } from './arsenal.js';
import { HangarPage } from './hangar/page.js';
import { Recorder } from './recorder.js';
import { FrameLog } from './framelog.js';
import { DesktopTracker } from './track/desktop.js';
import { WebXRTracker } from './track/webxr.js';
import { ViewerTracker } from './track/viewer.js';
import { SeatTracker, SEAT } from './track/seat.js';
import { iPhone, inViewer, ready, open, elsewhere, WHY } from './launch.js';
import { Smooth } from './track/smooth.js';
import { Turned } from './turned.js';
import * as between from './view/between.js';
import { Mirror } from './net/mirror.js';
import { Feed } from './net/feed.js';
import { mapMark } from './net/session.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };
const query = new URLSearchParams(location.search);
// Choices saved before the look was settled are kept, all but the look itself.
const { look: _l, shots: _s, edge: _e, ground: _g, ...before } = store.get('gunship.options') ?? {};
const options = sanitise({ ...(store.get('gunship.choices') ?? before), ...Object.fromEntries(query) });

const phone = matchMedia('(pointer: coarse)').matches, quality = new Quality(phone, query.has('quality') ? Number(query.get('quality')) || 0 : null);
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: !phone, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(phone ? 1.25 : 2, devicePixelRatio));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.01, 30);
const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(1.5, 3, 1); const sky = new THREE.HemisphereLight(0xffffff, 0x8a8d88, 1.7); scene.add(sky, sun);
const audio = new Audio(iPhone), turned = new Turned(inViewer), log = new FrameLog();
// In AR on Android the browser shows one element of the page, and never lets that one be turned. So #app with the controls gets a parent, and the
// picture moves out beside it. Not in the iPhone viewer: it takes the picture out by itself, and hides everything around #app.
if (!inViewer) { const page = document.createElement('div'); page.id = 'page'; $('app').before(page); page.append($('view'), $('app')); }
const pilot = new Pilot(store);
const g = { mode: 'home', what: 'mission', weapon: 'cannon', trigger: false, acc: 0, paused: false, tracked: true };
let tracker, stage, sight, sim, placement, recorder;
let duo = null, feed = null; // two players: the link to the other phone, and what the host sends it
const host = () => !!duo?.host && g.what === 'mission', guest = () => !!duo && !duo.host && g.what === 'mission';

// ---------- Menus ----------
if (query.get('dev')) letIn(query.get('dev'));
if (iPhone) { document.documentElement.classList.add('ios'); $('duo').hidden = true; $('turn').querySelector('p').textContent = 'The game is laid out for landscape. If the screen stays upright, turn off the rotation lock in Control Centre.'; }
const version = document.querySelector('meta[name=version]')?.content ?? 'unknown'; $('version').textContent = `Version ${version}`; $('debug').checked = query.has('debug');
const save = () => store.set('gunship.choices', options);
const vol = volumes(query.has('volume') ? unpack(query.get('volume')) : store.get('gunship.volume')), mix = () => audio.mix(Object.fromEntries(Object.entries(vol).map(([k, v]) => [k, loudness(v)]))); mix();
// After every change the player hears how loud it now is.
const sounds = () => soundPanel(vol, (now, k) => { store.set('gunship.volume', now); mix(); if (g.mode === 'home') audio.start(true); audio.sample(k); });
let posture = 'standing', called = /^\d{4}$/.test(query.get('code') ?? '') ? query.get('code') : null; // called: came in by a link from the other phone
const fill = (id, group) => $(id).replaceChildren(...Object.keys(OPTIONS).filter((k) => OPTIONS[k].group === group && !(iPhone && k === 'smooth')).map((k) => setting(k, options, save)));
// From the hangar on the game is held sideways. A phone that keeps its screen upright gets these pages on their side, as in the mission.
const FLAT = ['hangar', 'missions', 'area', 'sit'], lie = (id) => { const on = inViewer || (phone && !iPhone && FLAT.includes(id)); if (turned.on !== on) turned.use(on); };
if (phone && !iPhone) addEventListener('devicemotion', (e) => { const a = e.accelerationIncludingGravity; if (g.mode === 'home' && turned.way && a?.x != null) turned.update(Math.min(0.1, (e.interval || 16) / 1000), a.x / 9.8, a.y / 9.8); }); // which way round the phone is held
const hangar = new HangarPage(pilot, {
  closer: () => { if (!inViewer) history.pushState({ page: 'hangar' }, ''); }, farther: () => inViewer ? hangar.open() : history.back(), next: () => pages.open(options.play === 'chair' && !duo ? 'sit' : 'area'),
  rename: () => modal('Name this loadout', [nameLoadout(pilot)], [['Done', () => { $('modal').hidden = true; hangar.draw(); }, true]]),
});
const pages = new Pages({ busy: () => g.mode !== 'home', still: inViewer, show: (id) => { if (audio.on) audio.stop(); if (id !== 'hangar') hangar.leave(); lie(id); show(id); }, arrive: {
  hangar: () => hangar.open(),
  home: () => greet(), pilot: () => { $('pilot-title').textContent = g.earned ? 'Choose your call sign' : 'Pilot'; g.earned = false; pilotPage($('pilot-body'), pilot, { hangar: () => pages.open('hangar'), share: (b) => shareText(b, 'Gunship backup link', pilot.link(HERE), phone), other, swap: () => replace(other) }); },
  missions: () => { $('who').replaceChildren(make('small', { textContent: 'Pilot' }), pilot.data.call || 'No call sign'); $('mission-cards').replaceChildren(...cards(options, save, chosen)); },
  area: () => markArea(),
  settings: () => { $('set-sound').replaceChildren(sounds()); fill('set-rules', 'rules'); fill('set-view', 'view'); },
  dev: () => { fill('set-dev', 'dev'); $('posture').replaceChildren(choice('Position', { standing: 'Standing', seated: 'Seated' }, posture, (v) => { posture = v; })); savedPoses(); lobby(); if (iPhone) $('dev-note').textContent = 'Two players does not work on iPhone yet.'; else if (called) { $('duo-code').value = called; pair('guest', called); } called = null; },
} });
// ---------- Pilot ----------
const HERE = location.origin + location.pathname;
let other = null; // iPhone viewer: a pilot from a link that was turned down before
let bring = null; // iPhone, outside the viewer: a save that came by link, to hand over to the viewer, where the game keeps it
function greet() {
  const s = pilot.data;
  $('hello').textContent = bring ? `${summary(bring)}. This pilot comes along when you open the viewer.` : s.call ? `Welcome back, ${s.call}. The squad is waiting for you.` : 'Your phone is the attack helicopter. Keep the squad on the ground alive.';
}
// A backup link was opened, or the iPhone viewer was opened from one.
async function arrived() {
  const came = carried(location.hash, query); if (!came || g.mode !== 'home') return;
  if (iPhone && !inViewer && await ready() !== 'here') { bring = came.save; if (!bring) $('ar-note').textContent = BROKEN; return greet(); }
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  const s = came.save, done = () => { $('modal').hidden = true; pages.open('pilot', 'replace'); }, close = () => { $('modal').hidden = true; };
  if (!s) return inViewer ? undefined : modal('This backup link does not work', [para(BROKEN)], [['Close', close, true]]);
  const what = pilot.meet(s); if (what === 'keep') { if (s.id !== pilot.data.id) { other = s; if (pages.now === 'pilot') pages.open('pilot', ''); } if (!inViewer) modal('Nothing to bring back', [para('This phone already has this pilot, with the same or newer progress.')], [['Close', close, true]]); return; }
  if (what === 'take') { pilot.take(s); return modal(s.call ? `Welcome back, ${s.call}` : 'Your save is back', [para(`${summary(s)}.`)], [['See the pilot page', done], ['Continue', () => { close(); if (pages.now === 'home') greet(); }, true]]); }
  replace(s);
}
function replace(s) {
  const close = () => { $('modal').hidden = true; }; // turned down: an iPhone brings the same link along every time, so there it is remembered
  modal('Replace the pilot on this phone?', [table([['On this phone', summary(pilot.data)], ['In the link', summary(s)]]), para('Only one pilot fits on a phone. The other one is gone unless you have its backup link.')], [['Keep the one on this phone', () => { if (inViewer) { pilot.refuse(s); other = s; } close(); }, true], ['Use the one in the link', () => { pilot.take(s); other = null; close(); pages.open('pilot', 'replace'); }]]);
}
const BROKEN = 'It is incomplete or damaged. Copy the whole link and open it again.';
addEventListener('hashchange', arrived);

// Two phones can only line up by shared corners, so with two players the square is not offered.
function markArea() { for (const b of document.querySelectorAll('[data-area]')) { b.hidden = !!duo && b.dataset.area === 'square'; b.setAttribute('aria-checked', b.dataset.area === (duo ? 'corners' : options.area)); } }
// A mission is chosen: if its card is set to Choose, one more question, then on to the weapons.
function chosen(key) {
  const on = () => { $('modal').hidden = true; options.mission = key; save(); pages.open('hangar'); }; if (options[`pick_${key}`] === 'random') { options.way = 'random'; return on(); }
  let way; modal(`${nameOf(key)}: which way?`, [route(key, options.mission === key ? options.way : 'random', (v) => { way = v; })], [['Back', () => { $('modal').hidden = true; }], ['Choose weapons', () => { options.way = way; on(); }, true]]);
}
for (const b of document.querySelectorAll('[data-area]')) b.onclick = () => { if (!duo) { options.area = b.dataset.area; save(); } markArea(); };
$('dev-standard').onclick = () => { const std = defaults(); for (const k in OPTIONS) if (OPTIONS[k].group === 'dev') options[k] = std[k]; save(); fill('set-dev', 'dev'); };
$('dev-lock').onclick = () => { lock(); pages.open('home', 'replace'); };

let arReady = false, away = false; // away: an iPhone outside the viewer, where the game first has to be opened in it
// Standing is AR. Sitting down needs only the phone's sense of direction, so that also works where there is no AR.
const plays = (how) => { options.play = how; save(); }; if (inViewer) plays('table'); $('play-chair').hidden = inViewer; $('play-chair').disabled = !phone;
$('play').onclick = () => { plays('table'); pages.open(iPhone && !inViewer && !arReady ? 'viewer' : 'missions'); }; $('play-chair').onclick = () => { plays('chair'); pages.open('missions'); };
(iPhone ? ready() : Promise.resolve('here')).then(async (state) => {
  const ok = await WebXRTracker.supported(), b = $('go-ar'); arReady = ok; if (iPhone && pages.now === 'home') greet(); away = !ok && state === 'open'; b.disabled = !ok; b.textContent = ok ? 'Start' : 'AR is not available here'; if (pages.now === 'dev') lobby();
  if (away) {
    const why = elsewhere(); if (why?.sure) { away = 'link'; $('viewer-why').textContent = `${why.text} There the game can open in a small free viewer that shows AR, which iPhone browsers cannot do by themselves.`; $('viewer-steps').hidden = true; } else if (why) $('viewer-note').textContent = why.text;
    $('go-viewer').disabled = false; $('go-viewer').textContent = away === 'link' ? 'Copy the link' : 'Open the viewer'; return;
  }
  if (ok) { if (pages.now === 'viewer') pages.open('missions', 'replace'); return; }
  const text = !isSecureContext ? 'AR needs a secure address. Open the https:// link instead.' : iPhone ? WHY[state] ?? WHY.silent : phone ? 'This phone or browser has no AR, so you can play sitting down. Standing needs Chrome on an Android phone that supports Google Play Services for AR.' : 'This game is played on a phone. Open this page there: Chrome on Android, or Safari on an iPhone.';
  $('ar-note').textContent = $('viewer-note').textContent = $('start-note').textContent = text; $('go-viewer').textContent = 'The viewer is not available'; if (!iPhone) $('play').disabled = true; for (const [id, on] of [['play', false], ['play-chair', phone && !inViewer]]) $(id).classList.toggle('primary', on); // sitting down is what works here
});
async function copyLink() { const u = bring ? `${HERE}#pilot=${packPilot(bring)}` : HERE; try { await navigator.clipboard.writeText(u); $('go-viewer').textContent = 'Copied. Paste it in Safari'; } catch { $('viewer-note').textContent = `Open this address in Safari: ${u}`; } }
// The viewer starts at the missions, with the choices made here.
$('go-viewer').onclick = () => away === 'link' ? copyLink() : open({ ...options, ...Object.fromEntries(query), page: 'missions', volume: pack(vol), ...(unlocked() ? { dev: CODE } : {}), ...(bring || pilot.data.changed ? { pilot: packPilot(bring ?? pilot.data) } : {}) });
$('go-ar').onclick = $('duo-start').onclick = () => begin('mission', true);
const STILL = iPhone ? 'The game may not feel how the phone moves. Close Safari completely, open the game again, and choose Allow.' : 'The game cannot feel how this phone moves. Allow motion sensors for this page in the browser\'s site settings. A phone without a gyroscope cannot play sitting down.';
$('go-sit').onclick = async () => { const asked = SeatTracker.allowed(); text('sit-note', ''); if (await asked) begin('mission', 'seat'); else text('sit-note', STILL); };
$('go-stress').onclick = () => begin('stress', arReady); $('go-record').onclick = () => begin('record', arReady);

// ---------- Sound test ----------
// Only an ear can tell whether an iPhone lets the sound out, so the player says which of three ways can be heard. The game then uses that one.
const WAYS = ['player', 'direct', 'file']; let way = 0, heard = [];
if (inViewer) { $('ear').hidden = false; audio.mode = store.get('gunship.sound')?.mode ?? 'player'; }
function tryWay(n) { way = n; audio.test(WAYS[n]); $('ear-go').hidden = true; $('ear-ask').hidden = false; $('ear-note').textContent = `Sound ${n + 1} of 3: a loud blast${n < 2 ? ', then a radio voice' : ''}. Do you hear it?`; }
function tested(yes) {
  heard[way] = `${way + 1} ${yes ? 'yes' : 'no'}`; if (!yes && way < 2) return tryWay(way + 1);
  audio.stop(); audio.mode = yes && way < 2 ? WAYS[way] : 'player'; store.set('gunship.sound', { mode: audio.mode, test: heard.join(', ') }); $('ear-go').hidden = false; $('ear-ask').hidden = true; $('ear-go').textContent = 'Test the sound again';
  $('ear-note').textContent = !yes ? 'None of the three came through. Check the volume buttons, silent mode and any headphones, then test again.' : way < 2 ? `Good. The game now uses sound ${way + 1}.` : 'Only sound 3 came through, and the game cannot use that one yet. The performance report mentions it.';
}
$('ear-go').onclick = () => { heard = []; tryWay(0); }; $('ear-yes').onclick = () => tested(true); $('ear-no').onclick = () => tested(false);
const savedPoses = () => { $('save-record').hidden = !store.get('gunship.poses'); $('last-report').hidden = !store.get('gunship.report'); $('last-report').textContent = phone ? 'Share last performance report' : 'Copy last performance report'; };

// Asks the phone for something the game can do without, and goes on when there is no answer within ms. Chrome on Android only answers "turn the
// screen sideways" once the screen has turned. If it does not turn, the answer comes when the player leaves full screen, so waiting for it is no good.
const ask = (ms, f) => Promise.race([(async () => f())().catch(() => {}), new Promise((r) => setTimeout(r, ms))]), landscape = () => ask(900, () => screen.orientation?.lock?.('landscape'));
// ar: true for AR, 'seat' for sitting down, false for the preview on a computer.
async function begin(what, ar) {
  const seat = ar === 'seat'; if (ar !== true && matchMedia('(pointer: coarse)').matches) await ask(1500, () => document.documentElement.requestFullscreen?.());
  hangar.drop(); g.what = what; g.mode = 'start'; if (audio.on) audio.stop(); audio.carry(Object.values(fitted(pilot.loadout)), GOAL_OF[options.mission]); audio.start(); show(null); $('ar-note').textContent = '';
  try { await loadModels(); } catch (e) { goHome('home'); $('ar-note').textContent = `The models could not be loaded (${e.message}). Check the connection and try again.`; return; }
  tracker = seat ? new SeatTracker(renderer, scene, camera, () => turned.way) : ar ? inViewer ? new ViewerTracker(renderer, scene, camera, $('app')) : new WebXRTracker(renderer, scene, camera, $('page')) : new DesktopTracker(renderer, scene, camera, $('look'), () => turned.way);
  try { await tracker.start({ onFrame: frame, onPose: ({ tracked }) => { g.tracked = tracked; }, onEnd: () => goHome() }); }
  catch (e) { if (seat) { goHome('sit'); text('sit-note', STILL); return; } goHome('home'); $('ar-note').textContent = `AR could not start (${e?.name ?? 'no reason given'}). Check camera permission${iPhone ? ', then close the viewer and open it again.' : ' and that Google Play Services for AR is up to date.'}`; return; }
  if (seat) { await landscape(); turned.use(true); /* where the screen did not turn, the game lies down by itself */ g.anchored = false; g.area = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), size: { x: SEAT.size, z: SEAT.size }, lift: 0 }; tracker.centre(); return launch(); }
  if (ar) turned.use(true); // Android keeps the screen as it was when AR started, so from here on the game turns itself
  // Works in full screen on Android; where it is refused, the turn-sideways prompt takes over.
  else await landscape();
  startPlacing();
}
$('save-record').onclick = () => {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([localStorage.getItem('gunship.poses')], { type: 'application/json' }));
  a.href = url; a.download = 'aim-recording.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
};
function show(id) { for (const s of [...PAGES, 'place', 'hud', 'modal']) $(s).hidden = s !== id; g.trigger = g.tap = false; $('fire').classList.remove('down'); fly(0); }
let smooth = null; // how the picture reaches the screen in AR
function applySmooth() { tracker?.setDirect?.(!!smooth?.direct); }
function clear() { smooth = null; if (tracker) { tracker.smooth = null; applySmooth(); } stage?.dispose(); stage = null; sight?.dispose(); sight = null; if (tracker) tracker.gain = 1; sim = null; recorder?.dispose(); recorder = null; placement?.dispose(); placement = null; }
// After the first finished mission a player without a call sign is taken to the pilot page to choose one.
function goHome(to = g.what !== 'mission' || duo ? 'dev' : g.earned ? 'pilot' : 'home') { clear(); feed = null; g.waiting = false; duo?.set({ stage: 'lobby', area: null, game: null, fits: 0, paused: false }); audio.stop(); turned.use(inViewer); g.mode = 'home'; g.paused = false; $('stats').hidden = $('turn').hidden = true; tracker = null; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); pages.open(to, 'replace'); }
async function quit() { const t = tracker; if (!t) return goHome(); await t.stop(); if (tracker) goHome(); }

// ---------- Placing the play area ----------
let tab = 'height';
function startPlacing() {
  if (host() || guest()) { feed = null; g.waiting = false; duo.set({ stage: 'placing', area: null, game: null, fits: 0, paused: false }); }
  clear(); g.anchored = false; g.mode = 'place'; g.paused = false; tracker.seek?.(); show('place'); tracker.unpin?.(); placement = new Placement(scene); placement.square = options.area === 'square' && !host() && !guest(); if (guest() && duo.you?.area) placement.match(duo.you.area); if (tracker.kind === 'ar' && !tracker.scanned) placement.scan = new Scan(); if (tracker.room) tracker.room.visible = true; tab = 'height'; tabs.mark(tab); placeUi(); }
// The card on top: a drawing and one short line for what to do now, and how far along it is.
let drawn = ''; function card(name, line) { if (drawn !== name) { drawn = name; $('card-pic').innerHTML = picture(name); } text('place-tip', line); }
function placeUi() {
  const p = placement, done = p.step === 'adjust', scan = !!p.scan, two = host() || guest(), b = $('place-set');
  const steps = [...(tracker.kind === 'ar' && (scan || !tracker.scanned || p.scanned) ? ['scan'] : []), 'a', ...(p.square ? [] : p.area ? ['b'] : ['b', 'c']), 'adjust'], at = steps.indexOf(scan ? 'scan' : p.step);
  $('dots').replaceChildren(...steps.map((_, i) => make('i', { className: i < at ? 'past' : i === at ? 'now' : '' })));
  $('sizer').hidden = !done || guest() || g.waiting; $('tab-height').hidden = tab !== 'height'; $('tab-size').hidden = tab !== 'size'; $('place-swap').hidden = !done || !guest() || g.waiting;
  b.textContent = scan ? 'Skip' : g.waiting ? guest() ? 'Waiting' : 'Start alone' : done ? 'Start' : p.square ? 'Place it' : p.step === 'c' ? 'Set edge' : guest() ? `Set corner ${p.step === 'a' ? 1 : 2}` : 'Set corner'; b.classList.toggle('primary', !scan); if (two) p.number(); $('scan').hidden = !scan;
  heights.mark(Object.keys(LIFTS).find((k) => Math.abs(k - p.lift) < 0.005)); text('size-y', `${Math.round(p.lift * 100)} cm`); text('size-x', `${p.size.x.toFixed(2)} m`); text('size-z', `${p.size.z.toFixed(2)} m`);
}
function placeTip() {
  const p = placement, seen = !!p.point, b = $('place-set'), { x, z } = p.size; $('spin').hidden = !sideways(); text('place-size', '');
  if (sideways() && turned.standing && p.step !== 'adjust') { card('turn', 'Turn the phone sideways.'); if (p.scan) $('scan').firstElementChild.style.transform = `scaleX(${p.scan.part.toFixed(2)})`; return; }
  if (p.scan) { card('scan', p.scan.tip); $('scan').firstElementChild.style.transform = `scaleX(${p.scan.part.toFixed(2)})`; b.disabled = false; return; }
  const small = !p.valid && seen; if (p.step === 'b' && x) text('place-size', small ? `${x.toFixed(2)} m, at least ${LIMIT.min.toFixed(2)}` : `${x.toFixed(2)} m`); if (p.step === 'c') text('place-size', small ? `${z.toFixed(2)} m, at least ${LIMIT.min.toFixed(2)}` : `${x.toFixed(2)} × ${z.toFixed(2)} m`);
  const tip = pairTip(p, seen); if (tip) { card(p.step === 'adjust' ? 'corners' : p.step, tip); b.disabled = g.waiting ? guest() : p.step !== 'adjust' && !(seen && p.valid && (host() || p.area)); return; }
  if (p.step === 'adjust') card(tab, tab === 'height' ? 'Choose the height, then start.' : 'Make it larger or smaller, then start.');
  else if (!seen) card('scan', 'Move slowly over the floor or table.');
  else card(p.square ? 'square' : p.step, p.square ? 'Aim the square where you want to play.' : { a: 'Aim at a near corner of the table.', b: 'Aim at the other near corner.', c: 'Aim at the far edge.' }[p.step]);
  b.disabled = p.step !== 'adjust' && !(seen && p.valid);
}
$('place-set').onclick = async () => { if (placement.scan) { placement.scan = null; placement.scanned = true; return placeUi(); } if (placement.step !== 'adjust') { const first = placement.step === 'a'; placement.set(); if (first) pinPlacing(); return placeUi(); } if ((host() || guest()) && !g.waiting) return offer(); start(); };
async function start() { if (g.locking) return; g.locking = true; try { await lockArea(); } finally { g.locking = false; } }
$('place-swap').onclick = () => { placement.swap(); placeUi(); };
// Pinned from the first corner on, so the rectangle stays put while the rest is being set.
function pinPlacing() { if (placement.step === 'a') return; const s = placement.a ? { position: placement.a, quaternion: camera.quaternion.clone().identity() } : placement.surface(); tracker.anchor(s.position, s.quaternion); }
$('place-back').onclick = () => { if (g.waiting) { g.waiting = false; duo?.set({ stage: 'placing', area: null, fits: 0 }); return placeUi(); } if (placement.step === 'a') quit(); else { placement.back(); if (placement.step === 'a') tracker.unpin?.(); placeUi(); } };
function raise(to) { const was = placement.lift; placement.raise(to); tracker.follow?.(placement.lift - was); placeUi(); }
const tabs = choice('What to adjust', { height: 'Height', size: 'Size' }, tab, (v) => { tab = v; placeUi(); }); $('tabs').append(tabs);
const LIFTS = Object.fromEntries(HEIGHTS.map(([name, lift]) => [lift, name])), heights = choice('Height above the surface', LIFTS, '0', (v) => raise(Number(v))); $('heights').replaceWith(heights); heights.id = 'heights';
// Tap for one step, hold to keep going.
for (const b of document.querySelectorAll('[data-size]')) {
  const [a, d] = b.dataset.size.split(','), go = () => { if (placement?.step !== 'adjust') return stop(); if (a === 'y') raise(placement.lift + Number(d)); else { placement.resize(a, Number(d)); placeUi(); } }; let t = 0; const stop = () => { clearTimeout(t); t = 0; };
  const again = () => { go(); if (t) t = setTimeout(again, 90); };
  b.onpointerdown = () => { stop(); go(); t = setTimeout(again, 400); }; b.onpointerup = b.onpointerleave = b.onpointercancel = stop; b.onclick = (e) => { if (e.detail === 0) go(); }; b.oncontextmenu = (e) => e.preventDefault();
}

async function lockArea() {
  // The anchor stays on the real surface, where tracking is firm. The battlefield is drawn lift metres above it.
  g.area = { ...placement.surface(), size: { ...placement.size }, lift: placement.lift };
  const anchored = await tracker.anchor(g.area.position, g.area.quaternion);
  if (!tracker || g.mode !== 'place') return; g.anchored = !!anchored; launch();
}
// ---------- Two players ----------
// One phone creates the game and runs the mission. The other joins with the code and marks the same two corners.
const CLASH = { 'both created': 'Both phones created a game. Leave it on one of them, then join with the code.', 'both joined': 'Both phones joined. Leave it on one of them and create the game there.', versions: 'The phones have different versions of the game. Reload the page on both, then link again.' };
async function pair(role, code) {
  $('duo-host').disabled = $('duo-join').disabled = true;
  try { const [{ Session }, { Link }] = await Promise.all([import('./net/session.js'), import('./net/link.js')]); if (!duo) duo = new Session(code, role, { change: pairChanged, left: () => { if (g.mode === 'play' && host() && feed) say('The other gunship dropped out', 4, true); }, data: (d) => { if (host()) feed?.take(d); else sim?.take?.(d); } }, (c, on) => new Link(c, on)); }
  catch { $('dev-note').textContent = 'The two-player part could not be loaded. Check the connection and try again.'; }
  $('duo-host').disabled = $('duo-join').disabled = false; lobby();
}
function lobby() {
  $('duo-idle').hidden = !!duo; $('duo-live').hidden = !duo; if (!duo) return; const { linked, clash, here } = duo; $('duo-start').hidden = !here || !!clash; $('duo-start').disabled = !arReady;
  text('duo-show', linked ? '' : duo.code); $('duo-invite').hidden = linked || !duo.host;
  text('duo-note', clash ? CLASH[clash] : here ? `Linked. Tap Start on both phones. ${duo.host ? 'You mark the play area, then the other player marks the same two corners.' : 'The other player marks the play area, then you mark the same two corners.'}` : linked ? 'Linked. Checking the other phone.' : duo.trouble ? `Could not link (${duo.trouble}). Leave, then try again.` : duo.host ? 'Give the other player this code, or send them the link.' : 'Looking for the phone that created this code.');
}
$('duo-host').onclick = async () => { const { newCode } = await import('./net/link.js').catch(() => ({})); if (newCode) pair('host', newCode()); };
$('duo-join').onclick = () => { const code = $('duo-code').value.trim(); if (/^\d{4}$/.test(code)) pair('guest', code); else $('duo-code').focus(); };
$('duo-code').onkeydown = (e) => { if (e.key === 'Enter') $('duo-join').click(); };
$('duo-leave').onclick = () => { const old = duo; duo = null; lobby(); old?.close(); };
$('pause').innerHTML = ICONS.pause;
$('duo-invite').onclick = (e) => { const u = new URL(location.pathname, location.href); u.searchParams.set('code', duo.code); u.searchParams.set('page', 'dev'); u.searchParams.set('dev', CODE); shareText(e.currentTarget, 'Tabletop Gunship, two players', u.href, phone); };
// This phone's area is marked. The host tells the other phone where it lies; the mission starts once both are ready.
function offer() {
  if (host()) { const f = placement.frame(); if (!f) return; duo.areas = (duo.areas ?? Math.floor(Math.random() * 9e5)) + 1; g.waiting = true; duo.set({ stage: 'ready', area: { n: duo.areas, ...f } }); }
  else { g.waiting = true; duo.set({ stage: 'ready', fits: placement.area.n }); }
  pairChanged();
}
function pairTip(p, seen) {
  if (host()) return g.waiting ? duo.here ? 'Show the other player corners 1 and 2. They mark the same two, and the mission starts.' : `Waiting for the other phone. The code is ${duo.code}.` : p.step === 'a' && seen ? 'Aim at a corner you can both find again, such as a corner of the table, and set it.' : null;
  if (!guest()) return null; if (g.waiting) return duo.here ? 'Ready. Waiting for the other player to start.' : 'The link dropped. Reconnecting.'; if (!p.area) return duo.here ? 'The other player is marking the play area. After that, you mark the same two corners.' : 'Waiting for the link to the other phone.';
  if (p.step === 'adjust') { const cm = Math.round(p.misfit * 100); return Math.abs(cm) > 6 ? `Your corners are ${Math.abs(cm)} cm ${cm > 0 ? 'further apart' : 'closer together'} than the other player's. Go back unless they are the same two.` : 'The outline should lie where the other player sees it. On the wrong side? Swap 1 and 2.'; }
  return !seen ? null : p.step === 'a' ? 'Aim at corner 1, the first one the other player set.' : `Aim at corner 2. ${p.size.x.toFixed(2)} m, and it should be ${p.area.span.toFixed(2)} m.`;
}
// Something changed on the other phone, or in the link to it.
function pairChanged() {
  lobby(); if (!duo) return; const you = duo.here ? duo.you : null, me = duo.me;
  if (host()) {
    if (g.waiting && you?.stage === 'ready' && you.fits === me.area?.n) start();
    const in2 = !!sim && !!you && you.stage === 'ready' && you.round === me.game?.round && !!me.game;
    if (in2 && you.join !== feed?.join) { feed = new Feed(sim, you.join); duo.sameMap = you.map === g.map; } // new here, or back after leaving: gets everything that has changed
    if (feed) { if (in2 && sim.crew === 1) { sim.setCrew(2); if (sim.time > 3) say('Second gunship on station', 3); } if (!in2 && sim?.crew === 2) sim.setCrew(1); feed.off = !in2; }
  } else if (guest() && you && tracker) {
    const area = you.area, moved = area?.n !== (g.mode === 'place' ? placement?.area?.n : g.areaN);
    if (g.mode === 'place' && placement) {
      if (!placement.a) placement.area = area;
      else if (area && moved) { // only the height or size changed, and the corners still count; otherwise they have to be marked again
        if (Math.abs(area.span - placement.area.span) > 0.005) return startPlacing(); placement.match(area); if (g.waiting) duo.set({ fits: area.n });
      }
      if (g.waiting && you.stage === 'playing' && you.game && area?.n === me.fits) start();
    } else if (you.stage === 'lobby') { if (g.mode === 'play') { g.mode = 'over'; setFire(false); modal('The other player left', [para('The mission was running on their phone.')], [['Quit', quit, true]]); } }
    else if (moved) return startPlacing();
    else if (you.stage === 'playing' && you.game && you.game.round !== me.round) return launch();
  }
  if (g.mode === 'place' && placement) placeUi();
}
// Tells the other phone where things stand, as often as the link allows.
function pump(ray) {
  if (!duo?.linked || !sim || !(feed || sim.me)) return; const now = performance.now() / 1000; if (now - (g.sentAt ?? 0) < (g.paused ? 0.4 : duo.every - 0.008)) return; g.sentAt = now;
  if (sim.me) return duo.link.send(sim.packet()); if (feed.off) return; feed.lag = (duo.trip ?? 80) / 2000;
  duo.link.send(feed.packet(now, { paused: g.stopped, own: ray && sim.aimPoint ? { eye: ray.origin, aim: sim.aimPoint, weapon: g.weapon } : null }));
}

function launch() {
  const seed = Number(query.get('seed')) || (g.what === 'stress' ? 1 : 1 + Math.floor(Math.random() * 1e6)), game = guest() ? duo.you?.game : null; if (guest() && !game) return;
  clear(); g.cues = new Cues(); feed = null; g.waiting = false; g.began = !host(); g.sentAt = 0; g.paused = false; g.acc = 0; log.reset(); g.time = 0; g.real = 0; g.lost = 0; g.outAt = 0; g.hudAt = 0; g.statsAt = 0; g.up = null; g.zoom = null; g.weapon = 'cannon'; tracker.rest?.();
  const { size, quaternion, lift } = g.area, position = g.area.position.clone(); position.y += lift;
  if (g.what === 'record') { recorder = new Recorder(posture); recorder.root.position.copy(position); recorder.root.quaternion.copy(quaternion); scene.add(recorder.root); recorder.fit(size); g.mode = 'record'; show('hud'); hudFor(false); return; }
  // Two players and the heavy fight test fly with the standard weapons.
  const kit = equip(TUNING, g.what === 'mission' && !host() && !guest() ? pilot.loadout : null); g.told = {}; g.hid = g.hidAt = g.lookAt = g.rimAt = 0; arrows.forEach((b) => b.classList.remove('hint'));
  const opt = { ...options, ...game?.options }, { metresPerMetre, half } = halfExtents(size.x, size.z, opt.scale, TUNING.scale);
  if (guest()) { sim = new Mirror({ seed: game.seed, tuning: kit, options: opt, half, join: duo.me.join + 1 }); g.areaN = duo.me.fits; duo.set({ round: game.round, join: sim.join, map: mapMark(sim.level), paused: false }); }
  else sim = new Sim({ seed, tuning: kit, options: opt, half });
  if (audio.goal !== sim.level.goal) audio.carry([...audio.arms ?? []], sim.level.goal); // the other player chose the mission
  if (host()) { g.map = mapMark(sim.level); duo.rounds = (duo.rounds ?? Math.floor(Math.random() * 9e5)) + 1; duo.set({ stage: 'playing', paused: false, game: { round: duo.rounds, seed, options: opt } }); }
  stage = new Stage(sim, { sizeX: size.x, sizeZ: size.z, metresPerMetre, options }); stage.root.position.copy(position); stage.root.quaternion.copy(quaternion); scene.add(stage.root);
  sight = new Sight(renderer, scene, quality.now); stage.puffs.max = quality.now.puffs;
  if (tracker.setDirect) startSmooth();
  if (tracker.room) tracker.room.visible = options.look !== 'full'; // in AR there is no virtual room to hide
  if (tracker.kind === 'seat' && sim.level.edge) tracker.seat.from(clearSide());
  g.mode = 'play'; show('hud'); hudFor(true); g.brief = taleOf(sim.level).brief(sim.level);
}

// The side from which most of the landing place can be seen between the rocks.
function clearSide() {
  const c = sim.center, seat = tracker.seat, was = seat.round, spots = [[0, 0], [0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]].map(([x, z]) => ({ x: c.x + x, z: c.z + z })); let best = [-1, 0];
  for (let i = 0; i < 24; i++) { const a = i % 2 ? -(i + 1) / 2 : i / 2; seat.round = a * Math.PI / 12; seat.stand(); const e = seat.eye, o = { x: c.x + e.x * stage.k, y: e.y * stage.k, z: c.z + e.z * stage.k }, n = spots.filter((p) => sim.visible(o, p)).length; if (n > best[0]) best = [n, seat.round]; }
  seat.round = was; return best[1];
}
// A phone that failed twice is not asked again for a week.
function startSmooth() { const f = store.get('gunship.smooth'); smooth = tracker.smooth = new Smooth(options.smooth, f?.fails >= 2 && Date.now() - f.at < 6048e5); applySmooth(); }
function smoothChanged(was) {
  applySmooth(); if (was !== 'watch') quality.again(quality.start); log.note(`${smooth.direct ? 'smooth view' : 'drawn with AR'} at ${Math.round(sim.time)} s (${smooth.why})`);
  if (smooth.state === 'on') store.set('gunship.smooth', null); else if (smooth.state === 'off' && was !== 'watch') store.set('gunship.smooth', { fails: (store.get('gunship.smooth')?.fails ?? 0) + 1, at: Date.now() });
}

// ---------- Controls ----------
const WKEYS = Object.keys(TUNING.weapons), wbtn = $('weapon'), arms = () => (sim?.T ?? TUNING).weapons;
wbtn.querySelector('span').replaceChildren(...WKEYS.map(() => document.createElement('i')));
function pick(k) {
  g.weapon = k; const W = arms()[k], next = arms()[WKEYS[(WKEYS.indexOf(k) + 1) % WKEYS.length]];
  text('w-kind', W.kind ?? ''); text('w-name', W.label); wbtn.style.setProperty('--rounds', W.series ? W.mag : 1); text('f-note', W.charge ? 'Hold to load' : '');
  if (W.tip && g.mode === 'play' && !g.told[W.id]) { g.told[W.id] = true; say(W.tip, 4); } $('cross').innerHTML = drawing(W.id); wbtn.setAttribute('aria-label', `Weapon: ${W.label}. Tap for ${next.label}`);
  [...wbtn.querySelector('span').children].forEach((el, i) => el.classList.toggle('sel', WKEYS[i] === k));
}
const rotate = () => { pick(WKEYS[(WKEYS.indexOf(g.weapon) + 1) % WKEYS.length]); audio.cue({ cue: 'switch', weapon: g.weapon, held: true }); };
// Switch on touch-down for speed; the click that follows a touch is ignored, but keyboard clicks count.
wbtn.addEventListener('pointerdown', (e) => { e.preventDefault(); rotate(); });
wbtn.addEventListener('click', (e) => { if (e.detail === 0) rotate(); });
// Twice as close, for every weapon, until it is tapped again. It works while Fire is held with the other thumb.
const twice = (on) => { g.twice = on; $('zoom').setAttribute('aria-pressed', on); };
$('zoom').addEventListener('pointerdown', (e) => { e.preventDefault(); twice(!g.twice); });
$('zoom').addEventListener('click', (e) => { if (e.detail === 0) twice(!g.twice); });
// A quick tap can start and end between frames, so each press is held until one step has used it.
const setFire = (on) => { if (on) { g.tap = true; tracker?.seat?.shoot(); } g.trigger = on; $('fire').classList.toggle('down', on); };
$('fire').addEventListener('pointerdown', (e) => { e.preventDefault(); try { $('fire').setPointerCapture(e.pointerId); } catch { /* not capturable */ } setFire(true); });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) $('fire').addEventListener(n, () => setFire(false));
$('app').addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if (g.mode !== 'play' || e.repeat) return; if (e.code === 'Space') { e.preventDefault(); setFire(true); } const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (i >= 0) pick(WKEYS[i]); if (e.code === 'KeyZ') twice(!g.twice); if (e.code === 'Escape') g.paused ? resume() : pause(); });
addEventListener('keyup', (e) => { if (e.code === 'Space') setFire(false); });
addEventListener('blur', () => setFire(false));
// iPhones silence the page after a phone call or a permission question, and only let it start again as a finger lifts.
for (const e of ['pointerdown', 'pointerup', 'touchend']) addEventListener(e, () => audio.wake(), { passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden && g.mode === 'play' && !g.paused) pause(); if (document.hidden) audio.rest(); else audio.wake(); });

// Sitting down: hold an arrow to fly round the battlefield.
const arrows = $('orbit').querySelectorAll('button'); function fly(way) { if (tracker) tracker.fly = way; arrows.forEach((b, i) => b.classList.toggle('down', way === (i ? 1 : -1))); }
arrows.forEach((b, i) => { b.innerHTML = i ? ICONS.right : ICONS.left; b.onpointerdown = (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* not capturable */ } fly(i ? 1 : -1); }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => fly(0)); });

// ---------- Modal ----------
function modal(title, body, actions) { $('m-title').textContent = title; $('m-body').replaceChildren(...body); $('m-actions').replaceChildren(...actions.map(([t, f, p]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; if (p) b.className = 'primary'; return b; })); $('modal').hidden = false; }
const table = (rows) => { const t = document.createElement('table'); for (const [a, b] of rows) { const r = t.insertRow(); r.insertCell().textContent = a; r.insertCell().textContent = b; } return t; };
const para = (t) => { const p = document.createElement('p'); p.textContent = t; return p; };
// The report stays on this device until the player copies it.
function perfReport() {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), chip = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER), model = navigator.userAgent.match(/\(([^)]*)\)/)?.[1] ?? 'unknown', chrome = navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ?? '?';
  const report = log.report([['Version', version], ['Mode', tracker?.kind === 'ar' ? tracker.viewer ? `AR in the iPhone viewer (tracking: ${tracker.status || 'nothing reported'})` : 'AR' : tracker?.kind === 'seat' ? `sitting down, ${tracker.sense.at === null ? 'direction only' : 'with turning speed'}, resting place moved ${tracker.seat.centred} times` : 'without AR'], ['Mission', `${g.what === 'stress' ? 'heavy fight test' : options.mission}, ${sim.outcome ?? 'not finished'}, ${Math.round(sim.time)} s`], ['Weapons', Object.values(arms()).map((W) => W.id).join(', ')], ['Game speed', `${Math.round(100 * sim.time / (g.real || 1))}% of real time (AR's own clock ran at ${tracker?.clock?.real ? Math.round(100 * tracker.clock.stamps / tracker.clock.real) : '?'}%), stopped ${(g.lost ?? 0).toFixed(1)} s by lost tracking`], ...(host() || guest() ? [['Two players', pairReport()]] : []), ...(smooth ? [['Drawing', `${smooth.direct ? 'smooth, at the screen\'s own rate' : 'with AR'} (${smooth.why}), AR updates ${smooth.every ? Math.round(1 / smooth.every) : '?'} a second`]] : []), ['Device', phoneModel || model], ['Browser', inViewer ? 'Variant Launch viewer' : iPhone ? 'iPhone browser' : `Chrome ${chrome}`], ['Graphics', chip], ['Save', `${pilot.kept ? 'kept' : 'NOT kept'}, ${pilot.before ? 'found from an earlier visit' : 'new this visit'}`], ['Processor threads', navigator.hardwareConcurrency ?? '?'], ['Screen', `${screen.width}x${screen.height} at ${devicePixelRatio.toFixed(2)}`], ...(tracker?.kind === 'ar' ? [['Held', turned.report()]] : []), ...(tracker?.viewer ? [['Sound', `${audio.report()}, sound test: ${store.get('gunship.sound')?.test ?? 'not done'}`]] : []), ['Picture', `${sight.target.width}x${sight.target.height}, quality level ${quality.level}${quality.auto ? '' : ' (fixed)'}`], ['Play area', `${stage.size.x.toFixed(2)} x ${stage.size.z.toFixed(2)} m, raised ${Math.round((g.area?.lift ?? 0) * 100)} cm`], ['Zoom', `${Object.values(TUNING.weapons).map((w) => zoomFor(w.zoom, g.up ?? TUNING.view.height, TUNING.view, TASTE[options.zoom]).toFixed(1)).join(' / ')} (${options.zoom}), phone about ${Math.round((g.up ?? 0) / stage.k * 100)} cm above the battlefield`], ...(tracker?.hold ? [['Steadiness', `${g.anchored ? 'pinned to the room' : 'NOT pinned'}, room scan ${tracker.scanned ? 'finished' : 'skipped'}, largest jump smoothed ${Math.round(tracker.hold.worst * 100)} cm`]] : [])]);
  store.set('gunship.report', report); return report;
}
const pairReport = () => { const t = [...duo.trips].sort((a, b) => a - b), at = (f) => t.length ? `${Math.round(t[Math.floor((t.length - 1) * f)])} ms` : 'not measured'; return `${duo.host ? 'created' : 'joined'}, ${duo.link.direct ? 'direct link' : 'through a relay'}, there and back ${at(0.5)} (slowest 5% ${at(0.95)}), dropped ${duo.drops} times${sim.me ? `, ${(sim.gaps.count / Math.max(1, sim.now() - sim.gaps.from)).toFixed(1)} updates a second, longest gap ${sim.gaps.longest.toFixed(1)} s, shown ${Math.round(sim.delay * 1000)} ms behind` : `, same map on both: ${duo.sameMap === undefined ? 'not checked' : duo.sameMap ? 'yes' : 'NO'}`}`; };
// Android hides the model from the ordinary browser name, but hands it over when asked.
let phoneModel = ''; navigator.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion']).then((v) => { if (v.model) phoneModel = `${v.model}, Android ${v.platformVersion}`; }).catch(() => {});
const copyReport = (button, text) => shareText(button, 'Gunship performance report', text, phone);
const REPORT = phone ? 'Share performance report' : 'Copy performance report', reportButton = () => unlocked() ? [[REPORT, (e) => copyReport(e.currentTarget, perfReport())]] : []; // only with the developer page unlocked
$('last-report').onclick = (e) => copyReport(e.currentTarget, store.get('gunship.report'));
const move = () => tracker?.kind === 'seat' ? ['Centre the view', () => { tracker.centre(); resume(); }] : ['Move the play area', startPlacing];
function pause() { g.paused = true; fly(0); tracker?.moved?.(true); if (sim) for (const w of Object.values(sim.weapons)) w.loaded = 0; // letting go because of the pause does not fire
 if (host() || guest()) duo.set({ paused: true }); setFire(false); g.tap = false; modal('Paused', [sounds()], [['Resume', resume, true], ...(guest() ? [['Mark the corners again', startPlacing]] : [['Restart mission', launch], move()]), ...(sideways() ? [['Flip the screen', () => turned.flip()]] : []), ...(smooth ? [[`Smoother picture: turn ${smooth.direct ? 'off' : 'on'}`, () => { options.smooth = smooth.direct ? 'off' : 'on'; save(); startSmooth(); quality.again(quality.start); log.note(`smoother view turned ${options.smooth} by hand at ${Math.round(sim.time)} s`); resume(); }]] : []), ...reportButton(), ...(tracker?.viewer ? [['No sound? Try another way', (e) => { const n = audio.mode === 'player' ? 1 : 0; audio.test(WAYS[n]); store.set('gunship.sound', { ...store.get('gunship.sound'), mode: WAYS[n] }); e.currentTarget.textContent = `Now sound ${n + 1}. Tap to change`; }]] : []), ['Quit', quit]]); }
function resume() { if (tracker?.moved?.() > 20) tracker.centre(); // the phone was put down or is held in another way now
  g.paused = false; if (host() || guest()) duo.set({ paused: false }); $('modal').hidden = true; }
$('pause').onclick = pause;
function advice() { const n = tankers(arms()); return `${n.length ? `${n.join(' and ')} stop${n.length > 1 ? '' : 's'} tanks.` : 'Nothing you carried stops a tank. Huntsman, Piper and Bodkin do.'} Put rockets into cars before they reach the squad.`; }
function finish() {
  g.mode = 'over'; setFire(false); const s = sim.stats, won = sim.outcome === 'won', f = log.summary();
  const mm = `${Math.floor(sim.time / 60)}:${String(Math.floor(sim.time % 60)).padStart(2, '0')}`, stress = g.what === 'stress';
  const rows = stress ? [] : [['Squad home', `${won ? sim.alive.length : 0} of ${sim.squad.length}`], ...(sim.level.rescue ? [[taleOf(sim.level).row, `${won ? sim.freed.filter((p) => p.alive).length : 0} of ${sim.level.rescue}`]] : []), ['Time', mm], ['Your kills', sim.me ? s.mateKills : s.playerKills], ...(host() || guest() ? [['The other gunship\'s kills', sim.me ? s.playerKills : s.mateKills]] : []), ['Rounds on your own squad', s.friendlyHits]];
  if (f && (stress || unlocked())) rows.push(['Typical frame rate', `${f.medianFps} fps`], ['Slowest 5% of frames', `${f.p95ms} ms or more`]);
  if (stress) rows.push(['Frames over 33 ms', `${f?.slow ?? '-'}%`]);
  if (!stress) { g.earned ||= rookie(pilot.data) && !pilot.data.call; pilot.change((d) => finished(d, sim.level.missionKey, won)); }
  modal(stress ? 'Heavy fight complete' : won ? 'Squad extracted' : taleOf(sim.level).lost?.[sim.why] ? 'Mission failed' : 'Squad lost', [para(stress ? (tracker?.kind === 'ar' ? 'Measured in AR on this phone.' : 'Measured without AR, so this is not an AR result.') : won ? taleOf(sim.level).home(sim) : taleOf(sim.level).lost?.[sim.why] ?? advice()), ...(g.earned ? [para('That was your first mission. Quit when you are ready, and choose your call sign.')] : []), ...(guest() ? [para('The other player starts the next mission.')] : []), table(rows)], guest() ? [['Mark the corners again', startPlacing], ...reportButton(), ['Quit', quit]] : [['Play again', launch, true], ...(tracker?.kind === 'seat' ? [] : [move()]), ...reportButton(), ['Quit', quit]]); perfReport();
}

// ---------- HUD ----------
let sayUntil = 0;
const dial = new Dial($('dial')), inv = new THREE.Quaternion(), ahead = new THREE.Vector3(), above = new THREE.Vector3();
const sideways = () => tracker?.kind === 'ar' || tracker?.kind === 'seat' ? turned.way : 0; // the page lies on its side, the AR picture does not
const top = (v) => sideways() ? v.set(turned.way, 0, 0) : v.set(0, 1, 0); // the way the player sees as up in the picture
function turnDial() { inv.copy(stage.root.quaternion).invert().multiply(sight.quat); dial.update(facing(ahead.set(0, 0, -1).applyQuaternion(inv), top(above).applyQuaternion(inv)), g.time); }
function say(text, secs = 2.6, bad = false) { const c = $('callout'); if (c.textContent !== text || g.time > sayUntil) audio.radio(); c.textContent = text; c.className = bad ? 'on bad' : 'on'; sayUntil = g.time + secs; }
function hudFor(play) { twice(false); wbtn.hidden = $('fire').hidden = $('zoom').hidden = $('pips').hidden = $('dial').hidden = !play; $('orbit').hidden = !play || tracker?.kind !== 'seat'; text('load', ''); dial.clear(); audio.hush(); $('bar').hidden = true; $('mates').hidden = !play || !(host() || guest()); pick('cannon'); $('callout').className = ''; sayUntil = 0; if (play) $('pips').replaceChildren(...sim.squad.map(() => document.createElement('i'))); }
const shown = new WeakMap(), css = (el, k, v) => { let was = shown.get(el); if (!was) shown.set(el, was = {}); if (was[k] !== v) { was[k] = v; el.style.setProperty(k, v); } }; // only touch the page when something changed
const buzz = (p) => { if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(p); };
// What only some missions have: the leader's car and plane, places that must not burn, lorries that drive out.
const GOALS = {
  bosscar: (e) => { const i = point(e.x - sim.center.x, e.z - sim.center.z), [key, name] = POINTS[i]; dial.call(i, g.time); audio.bark('air-car', 5, 'from-' + key); say(`The leader's car, from the ${name}. Stop it with the gun!`, 5, true); buzz([60, 40, 60]); },
  bossout: (e) => { audio.bark('air-out', 5); say(`The car is stopped. That wins us ${e.extra} seconds`, 4); buzz(120); },
  bossaway: () => { audio.bark('air-away', 5); say('The car got through to the plane', 3.4, true); },
  bossdead: () => { audio.bark('air-gone', 6); say('The leader is dead. We needed them alive', 4, true); },
  rolling: () => { audio.bark('air-gone', 6); say('The plane is rolling. We are too late', 5, true); },
  close: () => { audio.bark(sim.level.goal === 'workers' ? 'oil-close' : 'air-careful', 6); say(taleOf(sim.level).close, 4, true); sight.jolt(4); buzz([80, 40, 80]); },
  inferno: () => { if (g.blast !== sim) { g.blast = sim; audio.bark('oil-blast', 6); say('It is all going up!', 3.4, true); } sight.jolt(14); buzz(300); },
  driveoff: () => { const [line, words] = taleOf(sim.level).gone; audio.bark(line, 5); say(words, 3.4); },
};
// The canyon closes on the way out. What the squad is doing about it, step by step.
const SHUT = ['Shut in on both sides', 'Blow open the wall at the marker'], BREACH = { trap: ['Charges on the cliffs', 'The squad is taking cover'], fall: ['The cliffs are coming down', 'Ahead of the squad and behind it'], close: SHUT, ask: SHUT };
const PINNED = ['Squad pinned down by a sniper', 'Shoot the sniper at the marker'];
const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
// On the way in the squad leader says why they are here, what they are after and how it will go. Each line: when it is said, how long it stays, what it says.
const speak = ([first, ...then]) => audio.bark(first, 6, then);
function brief() {
  if (g.spoke !== sim && sim.phaseTime > 0.8 && sim.phaseTime < 3 && speak(taleOf(sim.level).voice(sim.level))) g.spoke = sim;
  while (g.brief?.length && sim.phaseTime > g.brief[0][0]) { const [at, long, line] = g.brief.shift(); if (sim.phaseTime < at + long) say(line, at + long - sim.phaseTime); }
}
function hud() {
  const tale = taleOf(sim.level), sniper = sim.pinner, [a, b] = (sniper && !sim.works[0] && PINNED) || BREACH[sim.phase === 'breach' ? sim.stage ?? 'fall' : ''] || tale.task[sim.phase] || ['', '']; text('task', a); if (sim.phase === 'insert') brief();
  if (g.said !== sim.phase) { g.said = sim.phase; const line = { move1: 'landed', objective: tale.there, hold: 'pickup', leave: 'aboard' }[sim.phase]; if (line) audio.bark(line, 5); g.chatAt = g.time + 18; }
  if (g.time > (g.chatAt ?? 0)) { g.chatAt = g.time + 16 + Math.random() * 14; if (sim.phase === 'move1' || sim.phase === 'move2') audio.bark('spread'); }
  if (g.outAt && g.time > g.outAt) { g.outAt = 0; audio.bark('norpg', 4); say('Squad is out of rockets. Vehicles are yours', 3, true); }
  if (sim.works[0] && g.time > (g.nagAt ?? 0)) { g.nagAt = g.time + 16; if (sim.phaseTime > 8) audio.bark(sim.works[0].type + '-still', 4); } // still waiting for the gunship
  if (sniper && g.time > (g.pinAt ?? 0)) { g.pinAt = g.time + 15; audio.bark('sniper-still', 3); }
  const left = sim.flight?.state === 'wait' && sim.phase === 'move1' ? sim.flight.left : null; if (left !== null && left < 30 && g.late !== sim) { g.late = sim; audio.bark('air-late', 5); say('The plane leaves in 30 seconds!', 3, true); }
  text('detail', sim.flight?.state === 'roll' ? 'The plane is leaving' : b ?? `${left !== null ? `Plane leaves in ${clock(left)}, ` : ''}${Math.round(Math.hypot(sim.goal[0] - sim.center.x, sim.goal[1] - sim.center.z))} m to go${sim.contact ? ', slowed by contact' : ''}`);
  if (sim.phase === 'hold' && g.barks?.length && sim.phaseTime > g.barks[0][0]) { const [, line] = g.barks.shift(); audio.bark(line, 4); if (line === 'inbound') say('Pickup inbound. Hold the line!', 3); }
  const M = TUNING.mission, p = sim.phase === 'objective' || sim.phase === 'load' || sim.works[0] ? sim.progress : sim.phase === 'hold' ? sim.phaseTime / M.hold : 0;
  if ($('bar').hidden !== !p) $('bar').hidden = !p; css($('bar').firstElementChild, 'transform', `scaleX(${p.toFixed(3)})`);
  sim.squad.forEach((m, i) => { const el = $('pips').children[i]; css(el, '--hp', `${Math.round(Math.max(0, m.hp))}%`); el.classList.toggle('out', !m.alive); });
  for (const k of WKEYS) { const w = sim.weapons[k], W = arms()[k], ready = W.heatPerShot ? 1 - w.heat : W.series ? (w.ammo + (w.reload > 0 ? 1 - w.reload / W.reload : 0)) / W.mag : w.reload > 0 ? 1 - w.reload / W.reload : w.ammo / W.mag; const wait = w.locked || (W.series ? !w.ammo : w.reload > 0); wbtn.querySelector('span').children[WKEYS.indexOf(k)].classList.toggle('off', wait); if (k === g.weapon) { css(wbtn.querySelector('u'), 'transform', `scaleX(${ready.toFixed(2)})`); wbtn.classList.toggle('wait', wait); if (W.charge) text('f-note', w.loaded ? `${w.loaded} loaded` : w.ammo ? 'Hold to load' : 'Reloading'); } }
  const ap = sim.aimPoint, near = (list, r) => ap && list.some((e) => Math.hypot(e.x - ap.x, e.z - ap.z) < r);
  const cls = near(sim.alive.filter((m) => !m.aboard), sim.reach(g.weapon)) ? 'friend' : risky(sim, g.weapon, ap) ? 'friend hot' : ''; g.close = !!cls;
  const mark = `cross ${cls}${sight.gauge.was ? ' wait' : ''}`; text('load', g.load ?? ''); if ($('cross').className !== mark) $('cross').className = mark; const hot = risky(sim, g.weapon, ap); stage.extras?.warn(!!hot); text('warn', cls === 'friend' ? 'Squad in blast area' : hot ? 'Only the gun in here' : '');
  turnDial(); masked(); if (g.zoom) text('s-zoom', `${g.zoom.toFixed(1)}×`);
  if (ap) { const o = stage.toSim(org, fwd).origin; text('s-range', `${Math.round(Math.hypot(ap.x - o.x, ap.y - o.y, ap.z - o.z))} m`); }
}
// In the canyon rock can come between the player and the squad. Then the game says which way round is the shorter, and the arrow on that side blinks.
function masked() {
  if (!sim.level.edge || g.time < (g.lookAt ?? 0)) return; g.lookAt = g.time + 0.5; const men = sim.alive.filter((m) => !m.aboard), c = sim.center, seat = tracker?.kind === 'seat'; let way = 0;
  const o = stage.toSim(org, fwd).origin, dx = o.x - c.x, dz = o.z - c.z, goal = sim.works[0] ?? sim.pinner, sees = (a) => { const s = Math.sin(a), k = Math.cos(a), e = { x: c.x + dx * k + dz * s, y: o.y, z: c.z + dz * k - dx * s }; return goal ? sim.visible(e, goal) : men.filter((m) => sim.visible(e, m)).length * 3 >= men.length; }; // while there is something to destroy, that is what has to be in sight
  if (sim.phase === 'insert' || !men.length || sees(0)) g.hid = 0; else if ((g.hid = (g.hid ?? 0) + 0.5) >= 2) for (let d = 10; d <= 120 && !way; d += 10) way = sees(d * Math.PI / 180) ? 1 : sees(-d * Math.PI / 180) ? -1 : 0;
  arrows.forEach((b, i) => b.classList.toggle('hint', seat && way === (i ? 1 : -1)));
  if (way && g.time > sayUntil && g.time > (g.hidAt ?? 0)) { g.hidAt = g.time + 14; say(`Rock hides ${sim.works[0] ? 'the target' : goal ? 'the sniper' : 'your squad'}. ${seat ? 'Fly' : 'Move'} round to the ${way > 0 ? 'right' : 'left'}`, 3.2); }
}
// Left-right position of a battlefield point as the player sees it, for panning sound.
function side(x, z) {
  const d = new THREE.Vector3(x - sim.center.x, 0, z - sim.center.z).applyQuaternion(stage.root.quaternion), f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); f.y = 0; if (f.lengthSq() < 0.01) top(f).applyQuaternion(camera.quaternion).setY(0); f.normalize();
  const ahead = d.dot(f), right = d.x * -f.z + d.z * f.x, l = Math.hypot(ahead, right) || 1;
  return { pan: Math.max(-1, Math.min(1, right / l)) };
}
// What the player hears of the motorbikes: all of them together, from where the nearest one is.
function engines() {
  let how = 0, best = 0, pan = 0, rev = 1; if (g.mode === 'play' && !g.stopped) for (const e of sim.enemies) if (e.type === 'bike') { const near = Math.max(0, 1 - Math.hypot(e.x - sim.center.x, e.z - sim.center.z) / 150), pace = e.look?.pace ?? 0; how += near * near; if (near > best) { best = near; pan = side(e.x, e.z).pan; rev = 0.72 + 0.4 * Math.min(1, pace / TUNING.enemies.bike.speed); } }
  audio.engines(Math.min(1, how ** 0.6), pan, rev);
}
function events() {
  const list = sim.drain(), me = sim.me ?? 0; feed?.note(list);
  for (const e of list) {
    const own = (e.who ?? me) === me; stage.handle(e); const s = e.x !== undefined ? side(e.x, e.z) : e.from ? side(e.from.x, e.from.z) : { pan: 0 };
    if (e.type === 'fire' && !own) { audio.mate(e, side(e.s.to.x, e.s.to.z).pan); continue; }
    audio.event(e, e.type === 'contact' ? 0 : s.pan); // the direction is told in words, and only for vehicles
    if (e.type === 'contact' && e.kind === 'bike') {
      const i = point(e.x - sim.center.x, e.z - sim.center.z), [key, name] = POINTS[i]; dial.call(i, g.time); audio.bark(e.rim ? 'bikes-rim' : 'bikes', 3, 'from-' + key); say(`${e.n > 1 ? 'Motorbikes' : 'Motorbike'} ${e.rim ? 'on the rim, to' : 'from'} the ${name}`, 4);
    } else if (e.type === 'contact' && e.kind !== 'soldier') { // only vehicles are called out with a direction; soldiers still have to be spotted
      const i = point(e.x - sim.center.x, e.z - sim.center.z), [key, name] = POINTS[i]; const light = sim.T.enemies.armour.turn; dial.call(i, g.time); audio.bark(e.kind === 'armour' ? light ? 'guntruck' : 'armour' : 'vehicle', 3, 'from-' + key); say(`${e.kind === 'armour' ? light ? 'Armoured 4x4' : 'Armour' : 'Vehicle'} from the ${name}`, 4);
    }
    if (e.type === 'fire') { sight.jolt(arms()[e.weapon].kick); if (e.weapon !== 'cannon') buzz(e.weapon === 'rockets' ? 22 : 60); else if (g.time > (g.buzzAt ?? 0)) { buzz(12); g.buzzAt = g.time + 0.12; } }
    if (e.type === 'loaded') buzz(10);
    if (e.type === 'burst') { sight.jolt(5); buzz([30, 40, 90]); }
    if (e.type === 'impact' && (e.weapon === 'rockets' || e.weapon === 'atgm') && own) { sight.jolt(e.weapon === 'atgm' ? 9 : arms().rockets.kick - 0.5); if (e.weapon === 'atgm') buzz(120); }
    if (e.type === 'broke' && e.weapon) { audio.bark(e.crew ? 'broke' : 'hit', 2); say(g.hinted ? 'Vehicle knocked out' : 'Vehicle knocked out. Keep firing to blow it up', g.hinted ? 1.8 : 3); g.hinted = true; }
    if (e.type === 'kill' && e.weapon && e.kind === 'bike') { if (!e.hulk) { audio.bark('hit', 2); say('Motorbike down', 1.8); } }
    else if (e.type === 'kill' && e.weapon && e.kind !== 'soldier') { audio.bark('hit', 2); say(e.kind === 'armour' ? sim.T.enemies.armour.turn ? 'Armoured 4x4 destroyed' : 'Good hit, armour is burning' : 'Vehicle destroyed', 1.8); }
    if (e.type === 'lob' && e.kind === 'smoke') { audio.bark('smoke', 3); say('Squad is popping smoke', 2.4); }
    if (e.type === 'lob' && e.kind === 'grenade') audio.bark('frag', 2);
    if (e.type === 'down') { const held = sim.freed.some((p) => p.id === e.id); audio.bark(held ? 'lost-one' : 'down', held ? 5 : 4); say(held ? 'We lost one of the prisoners' : 'Man down, man down', 3, true); buzz([80, 60, 80]); }
    if (e.type === 'contact' && e.rim && e.kind === 'soldier' && g.time > (g.rimAt ?? 0)) { g.rimAt = g.time + 25; audio.bark('rim', 3); say('Snipers on the cliffs. Stop them setting up', 4); }
    // Charges on the rim: a call with a direction, and time to stop it.
    if (e.type === 'rig') { const i = point(e.x - sim.center.x, e.z - sim.center.z), [key, name] = POINTS[i]; dial.call(i, g.time); audio.bark('rigging', 4, 'from-' + key); say(`They are mining the cliff to the ${name}. Take them out!`, 5, true); }
    if (e.type === 'stopped') { audio.bark('hit', 2); say('Cliff charge stopped', 2.4); }
    if (e.type === 'lit') { audio.bark('cliff', 5); say('The charge is lit. Rocks coming down!', 3.2, true); }
    if (e.type === 'fall') { if (e.big) say(e.id ? 'And the cliff behind them!' : 'The cliff ahead is coming down!', 4, true); else { audio.bark('rockslide', 4); say('Rocks on the path. The squad will be slow getting over', 4, true); } sight.jolt(e.big ? 11 : 5); buzz(e.big ? [160, 40, 500, 60, 900, 80, 700, 120, 300] : [60, 40, 120]); }
    if (e.type === 'trap') { audio.bark('trap', 7); say('Charges on both cliffs. Get down!', 3.4, true); buzz([60, 40, 60, 40, 60]); }
    // A sniper has the squad pinned down. Called again only after a while, when the pinning goes on or starts anew.
    if (e.type === 'sniper') { const i = point(e.x - sim.center.x, e.z - sim.center.z), [key, name] = POINTS[i]; dial.call(i, g.time); if (g.time > (g.snipeAt ?? 0)) { g.snipeAt = g.time + 9; audio.bark('sniper', 5, 'from-' + key); } g.pinAt = g.time + 13; say(`Sniper on the ${name} cliff. Squad pinned down!`, 4.5, true); buzz([50, 40, 50]); }
    if (e.type === 'unpinned') { if (e.dead) audio.bark('sniper-down', 4); say(e.dead ? 'Sniper down. The squad is moving again' : 'The squad is moving again', 2.4); }
    if (e.type === 'ask') { audio.bark('wall', 6); g.nagAt = g.time + 18; say('Shut in! Blow a hole in the wall for us', 5.5, true); buzz([60, 40, 60]); }
    if (e.type === 'breach') { audio.bark('through', 6); say('We are through. Move, move!', 3); sight.jolt(8); buzz(200); }
    if (e.type === 'friendly' && own) { audio.bark('check', 3) ; say('Check fire! That is us', 2, true); }
    if (e.type === 'ricochet' && own) say('Rounds bouncing off armour', 1.4, true);
    if (e.type === 'overheat') say('Gun overheated', 1.6, true);
    if (e.type === 'phase' && e.phase === 'move1') say(taleOf(sim.level).go, 5);
    if (e.type === 'careful') { const [line, words] = taleOf(sim.level).careful; audio.bark(line, 3); say(words, 2.6, true); }
    if (e.type === 'taken') { const [line, words] = taleOf(sim.level).taken; audio.bark(line, 5); say(words, 3); buzz(200); }
    if (GOALS[e.type]) GOALS[e.type](e);
    if (e.type === 'detonate') { audio.bark('radar-down', 4); say('Radar destroyed', 2.4); sight.jolt(10); buzz(220); }
    if (e.type === 'phase' && e.phase === 'hold') { say('They are coming from everywhere. Danger close!', 4, true); g.barks = [[4, 'overrun'], [TUNING.mission.hold - TUNING.mission.transportLead + 1, 'inbound']]; }
    if (e.type === 'surround' && !sim.finale) { audio.bark('contact', 3); say('Contacts on all sides!', 2.6, true); }
    if (e.type === 'rush') { audio.bark('charge', 4); say('They are charging! Give us everything', 3.4, true); }
    if (e.type === 'impact' && e.weapon === 'mortar') { sight.jolt(4); buzz(35); if (g.time > (g.mortarAt ?? 0)) { g.mortarAt = g.time + 14; say('Mortars on our position', 1.8, true); } }
    if (e.type === 'rpg') { if (e.left > 0) audio.bark('rpg', 2); else g.outAt = g.time + 1.6; } // the last one: say so once it has flown
    // The first shots after a lull get a call. It never says where they came from.
    if (e.type === 'tracer') { if (e.side !== 'squad') { if (g.time - (g.shotAt ?? -99) > 14) audio.bark('contact', 2); else if (Math.random() < 0.01) audio.bark('fire'); g.shotAt = g.time; } else if (Math.random() < 0.006) audio.bark('mags'); }
    if (e.type === 'end') finish();
  }
}

// ---------- Frame ----------
const portrait = matchMedia('(pointer: coarse) and (orientation: portrait)'); let upright = false; $('turn-skip').onclick = () => { upright = true; }; $('spin').onclick = () => turned.flip();
const fwd = new THREE.Vector3(), org = new THREE.Vector3();
let drawCost = 0; // of the frame before
const TASTE = { normal: 1, wide: 0.82, close: 1.2 };
// Follows the phone's height above the battlefield slowly, so leaning in still brings you closer.
function weaponZoom(dt) {
  const up = Math.max(0, camera.matrixWorld.elements[13] - stage.root.position.y) * stage.k; g.up = g.up === null ? up : g.up + (up - g.up) * (1 - Math.exp(-dt / TUNING.view.settle));
  return g.zoom = zoomFor(tracker.kind === 'seat' ? null : g.up, TUNING.view, TASTE[options.zoom], g.twice);
}
function frame(dt) {
  const began = performance.now(); let ran = false;
  g.time = (g.time ?? 0) + dt; if (g.time > sayUntil) $('callout').classList.remove('on');
  if (tracker?.kind === 'ar') { const e = camera.matrixWorld.elements; turned.update(dt, e[1], e[5]); if (sight) sight.side = !!turned.way; }
  if (tracker?.kind === 'seat') { turned.update(dt, tracker.right, tracker.up); if (sight) sight.side = !!turned.way; if (stage && sim?.aimPoint && !tracker.fly) tracker.seat.floor += (sim.aimPoint.y / stage.k - tracker.seat.floor) * (1 - Math.exp(-dt / 0.25)); } // flying, the view turns about what is under the crosshair
  if (iPhone) { audio.check(); if (audio.stuck === 4 && g.mode === 'play') say('The sound has stopped. Tap the screen', 3); }
  const turn = !upright && portrait.matches && !turned.way; if ($('turn').hidden === turn) $('turn').hidden = !turn;
  const root = stage?.root ?? recorder?.root, ap = tracker?.anchorPose(); if (root && ap) { root.position.copy(ap.pos); root.quaternion.copy(ap.quat); root.position.y += g.area.lift; }
  org.setFromMatrixPosition(camera.matrixWorld); fwd.set(0, 0, -1).transformDirection(camera.matrixWorld);
  if (sight) { sight.track(dt, camera, g.mode === 'play' ? weaponZoom(dt) : 1, TUNING.aim); org.copy(sight.pos); fwd.set(0, 0, -1).applyQuaternion(sight.quat); tracker.gain = 1 / sight.zoom; }
  if (stage && sight) { const e = camera.projectionMatrix.elements; stage.look(sight.pos, sight.quat, Math.hypot(1 / e[0], 1 / e[5]) / sight.zoom, sight.target.height > 8 ? Math.min(sight.target.width, sight.target.height) : 500); }
  if (g.mode === 'place') {
    if (placement.scan && g.tracked) { const p = tracker.hit(); fwd.set(0, 0, -1).transformDirection(camera.matrixWorld); if (placement.scan.add(camera.position, fwd, p)) { placement.scan = null; placement.scanned = tracker.scanned = true; placeUi(); } }
    placement.follow(ap); placement.update(tracker.hit(), camera); placeTip(); }
  if (g.mode === 'record') { if (g.tracked && !g.paused && recorder.update(dt, org, fwd)) { const ok = store.set('gunship.poses', recorder.data(tracker.kind)); g.mode = 'over'; modal(ok ? 'Recording saved' : 'Recording too large to save', [para(ok ? 'Quit, then download it on the developer page.' : 'Free some browser storage and try again.')], [['Record again', launch], ['Quit', quit, true]]); } text('task', 'Follow the target'); text('detail', `${Math.ceil(60 - recorder.t)} s left`); }
  let ray = null; if (stage) {
    // With two players the mission does not stop when one phone loses tracking; that phone just cannot fire.
    const two = host() || guest(), aiming = g.tracked && $('turn').hidden, other = two && duo.here && duo.you.paused && (guest() || feed && !feed.off); if (host() && !g.began) g.began = !!feed || !duo.here || g.time > 10;
    const running = g.mode === 'play' && !g.paused && !other && g.began && (aiming || two); g.stopped = g.mode === 'play' && !running; if (g.stopped !== g.stood) { g.stood = g.stopped; if (g.stopped) audio.still(); else g.cues.again = true; }
    if (two && g.mode === 'play' && !g.paused && g.tracked) { const lost = guest() && sim.silence > 2.5; if (guest() && sim.silence > 20) say('No answer from the other phone. To link again, pause and quit', 0.5, true); else if (other) say('Paused on the other phone', 0.5); else if (!g.began || (guest() && !sim.ready)) say('Waiting for the other phone', 0.5); else if (lost) say('Link lost. Reconnecting', 0.5, true); const on = guest() ? sim.ready && !lost : feed && !feed.off; text('mates', on ? '2 gunships' : guest() ? 'Link lost' : 'On your own'); $('mates').classList.toggle('off', !on); }
    if (g.mode === 'play' && !g.tracked && !g.paused) { g.lost = (g.lost ?? 0) + dt; } if (g.mode === 'play' && !g.tracked) say('Tracking lost. Point at the play area.', 0.5, true);
    if (running) {
      ran = true; log.add(tracker.clock?.raw || dt, sim.enemies.length); g.acc = Math.min(0.1, g.acc + dt); g.real = (g.real ?? 0) + (tracker.clock?.raw ?? dt);
      const was = smooth?.state; if (smooth?.step(tracker.clock.raw, (g.work ?? 0) + drawCost)) smoothChanged(was);
      if (!smooth?.busy && quality.add(tracker.clock?.raw || dt)) { log.note(`level ${quality.level} at ${Math.round(sim.time)} s`); sight.set(quality.now); stage.puffs.max = quality.now.puffs; }
      if (g.what === 'stress') stress();
      ray = stage.toSim(org, fwd); while (g.acc >= DT && !sim.outcome) { g.acc -= DT; between.keep(sim); sim.step({ ...ray, trigger: aiming && (g.trigger || g.tap), weapon: g.weapon, zoom: g.zoom ?? undefined }); g.tap = false; }
      between.show(sim, g.acc / DT, () => { stage.update(dt); stage.aim(aiming ? stage.toSim(org, fwd) : null, g.weapon, dt, g.close); }); events(); engines(); if (sight && sim) { sight.page = { ...(turned.way && !sideways() ? { wide: innerHeight, high: innerWidth } : { wide: innerWidth, high: innerHeight }), way: sideways() }; g.load = sight.gauge.update(dt, g.weapon, sim.weapons[g.weapon], arms()[g.weapon], sight.page); } if (stage?.rocks?.rumble) sight.jolt(stage.rocks.rumble * 8); for (const c of sim ? g.cues.step(sim, g.weapon) : []) audio.cue(c); if (stage?.boom) { sight.flash = Math.max(sight.flash, 0.55); stage.boom = 0; } if (stage && sim && g.time >= (g.hudAt ?? 0)) { g.hudAt = g.time + 0.1; hud(); } // in AR every change here makes the phone redraw a screen-sized layer
    } else between.show(sim, g.acc / DT, () => { stage.update(0); stage.aim(null); }); // paused: nothing moves, but what is in view still changes
    pump(ray);
  }
  if (tracker?.kind === 'seat') { if (ran && g.trigger) tracker.seat.shoot(); g.under = ran && tracker.seat.under > 5 ? (g.under ?? 0) + dt : 0; if (g.under > 0.5) say('Lift the phone. The battlefield is out in front of you', 0.4); } const drawing = performance.now(); g.work = drawing - began; if (!ran) smooth?.reset(); if (ran && sim) log.part(taleOf(sim.level).task[sim.phase]?.[0] ?? sim.phase, tracker.clock?.raw || dt, drawing - began, drawCost, sim.enemies.length);
  // When the sight covers the screen there is no need to draw the battlefield behind it as well.
  scene.matrixWorldAutoUpdate = true; if (stage) { stage.root.visible = true; sight.goal = g.mode === 'play' ? stage.goal : null; const full = sight.draw(camera, [tracker?.room]); drawCost = performance.now() - drawing; stage.root.visible = !full; if (tracker?.room) tracker.room.visible = !full && options.look !== 'full'; scene.matrixWorldAutoUpdate = !full; } // the picture hides everything else, so nothing else needs working out
  if ($('debug').checked && g.time >= (g.statsAt ?? 0)) { g.statsAt = g.time + 0.25; $('stats').hidden = false; const f = log.summary(); $('stats').textContent = `${tracker?.kind ?? ''} ${g.tracked ? 'tracking' : 'NOT TRACKING'}${g.anchored ? ' anchored' : ''}\nframe ${(dt * 1000).toFixed(1)} ms\n${f ? `median ${f.medianFps} fps, p95 ${f.p95ms} ms` : ''}${sight ? `\npicture ${sight.target.width}x${sight.target.height}, level ${quality.level}${quality.auto ? ' auto' : ''}, ${Math.round((sight.drawn?.tris ?? 0) / 1000)}k triangles` : ''}\n${stage ? `1:${stage.k.toFixed(0)}  ${stage.size.x.toFixed(2)} x ${stage.size.z.toFixed(2)} m\nenemies ${sim.enemies.length}  shots ${sim.shots.length}\ndraws ${sight.drawn?.calls ?? 0}  tris ${sight.drawn?.tris ?? 0}` : ''}`; }
}
function stress() {
  for (const m of sim.squad) m.hp = 1e6; if (sim.phase === 'insert') sim.phaseTime = Math.max(sim.phaseTime, 13);
  if (sim.enemies.length + sim.pending.length < 38) sim.spawnGroup(5, 1, 1);
  g.trigger = true; if (Math.floor(g.time) % 3 === 0) pick('rockets'); else pick('cannon');
  if (g.time > 45) { sim.finish('done'); }
}
if (query.has('debug')) window.game = { pilot, hangar, turned, duo: () => duo, feed: () => feed, g, audio, sight: () => sight, options, begin, launch, placement: () => placement, sim: () => sim, stage: () => stage, tracker: () => tracker, camera, renderer, scene, log, placeUi };
loadModels().catch(() => {}); // start early; begin() waits for it and reports any failure
$('hangar').querySelector('.back').onclick = () => hangar.seen ? hangar.on.farther() : pages.back();
{ const to = query.get('page') ?? (called ? 'dev' : null); if (PAGES.includes(to) && to !== 'home') pages.open(to, ''); else greet(); arrived(); }
