import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { Sim, DT } from '../src/sim/sim.js'; import { TUNING } from '../src/tuning.js'; import { equip, SLOTS } from '../src/arsenal.js'; import { Cues, WARM } from '../src/view/cues.js'; import { SOUND, Audio } from '../src/view/audio.js';
// Holds a weapon on open ground far from the squad and pulls the trigger when `pull` says so. Returns [second, cue].
const fly = (loadout, weapon, pull, secs) => {
  const sim = new Sim({ seed: 4, tuning: equip(TUNING, loadout), options: { mission: 'boatIn' } }), C = new Cues(), out = []; sim.player = ((f) => (i, dt) => f.call(sim, i, dt))(sim.player);
  for (let n = 0; n * DT < secs && !sim.outcome; n++) { const x = sim.center.x + 60, z = sim.center.z + 60; sim.step({ origin: { x, y: 200, z }, dir: { x: 0, y: -1, z: 0 }, trigger: pull(n * DT), weapon }); for (const c of C.step(sim, weapon)) out.push([sim.time, c]); }
  return out;
}, names = (l) => l.map(([, c]) => c.cue);
test('the gun warns before it overheats, says so when it does, and again when it is ready', () => {
  for (const id of Object.keys(SLOTS.gun.weapons)) {
    const l = fly({ gun: id }, 'cannon', () => true, 32), n = names(l), hot = n.indexOf('overheat'), first = n.indexOf('warm'), end = n.indexOf('cooled'); assert.ok(first >= 0 && first < hot && hot < end, `${id}: ${[...new Set(n)]}`);
    assert.ok(l[hot][0] - l[first][0] > 1.2, `${id}: time to let go after the first warning, ${(l[hot][0] - l[first][0]).toFixed(1)} s`); const beeps = l.slice(first, hot).filter(([, c]) => c.cue === 'warm'); assert.ok(beeps.at(-1)[1].how > 0.8 && beeps[1][0] - beeps[0][0] > (beeps.at(-1)[0] - beeps.at(-2)[0]) * 1.8, 'faster as it gets hotter');
    assert.ok(!n.slice(hot, end).includes('warm'), 'no warning once it has stopped'); assert.ok(l.every(([, c]) => c.arm === id && c.held));
  }
  assert.deepEqual(names(fly({}, 'cannon', (t) => t % 2 < 0.8, 20)), [], 'short bursts never sound a warning'); assert.ok(WARM > 0.5 && WARM < 0.9);
});
test('every rocket and missile is heard being loaded, and ready when it can fire', () => {
  for (const [slot, k] of [['rocket', 'rockets'], ['missile', 'atgm']]) for (const id of Object.keys(SLOTS[slot].weapons)) {
    const W = equip(TUNING, { [slot]: id }).weapons[k], l = fly({ [slot]: id }, k, (t) => t > 1 && t < 1.3 + (W.charge ?? 0), 2.5 + W.reload * W.mag + 2).filter(([, c]) => c.weapon === k), r = l.find(([, c]) => c.cue === 'reload'), done = l.findLast(([, c]) => c.cue === 'ready');
    assert.ok(r && done, `${id}: ${names(l)}`); assert.ok(Math.abs(r[1].secs - W.reload) < 0.05, 'the sound knows how long it takes'); const next = l.find(([t, c]) => t > r[0] && (c.cue === 'in' || c.cue === 'ready')); assert.ok(Math.abs(next[0] - r[0] - W.reload) < 0.05, `${id}: ${next[0] - r[0]}`);
    const loads = l.filter(([, c]) => c.cue === 'reload').length, ins = l.filter(([, c]) => c.cue === 'in' || c.cue === 'ready').length; assert.equal(loads, ins, `${id}: one of each for every round`);
  }
  assert.ok(names(fly({ missile: 'm129' }, 'atgm', (t) => t > 1 && t < 1.2, 4)).includes('guide'), 'steering Piper is heard'); assert.ok(!names(fly({}, 'atgm', (t) => t > 1 && t < 1.2, 4)).includes('guide'));
});
test('after a pause a reload is heard for the time that is left', () => {
  const C = new Cues(), T = equip(TUNING, {}), W = (reload) => ({ time: 0, T, shots: [], weapons: { atgm: { heat: 0, locked: false, ammo: 0, reload } } }); C.step(W(0), 'atgm'); assert.equal(C.step(W(5.5), 'atgm')[0].secs, 5.5); assert.deepEqual(C.step(W(3), 'atgm'), []); C.again = true; assert.equal(C.step(W(3), 'atgm')[0].secs, 3); assert.deepEqual(C.step(W(2.9), 'atgm'), []);
});
test('every sound has its files, and only the weapons on board are loaded', async () => {
  const ids = Object.values(SLOTS).flatMap((s) => Object.keys(s.weapons)); for (const [k, [n, , , arm]] of Object.entries(SOUND)) { for (const f of n ? Array.from({ length: n }, (_, i) => `${k}-${i + 1}`) : [k]) assert.ok(fs.existsSync(new URL(`../sounds/${f}.mp3`, import.meta.url)), f); if (arm) assert.ok(ids.includes(arm), k); }
  const a = new Audio(), got = [], real = globalThis.fetch; globalThis.fetch = async (u) => { got.push(String(u).match(/([\w-]+)\.mp3/)[1]); return { ok: false }; }; a.rotor = () => {}; a.ctx = {};
  try {
    a.carry(['g20', 'r70', 'm114']); await a.load(); assert.ok(got.includes('cannon-1') && got.includes('steam') && !got.some((f) => /^(gun25|gun30|flame|burn|pop|salvo|dart|heavy|hail)/.test(f)));
    a.clips = { 'cannon-1': 1, 'gun25-1': 1 }; got.length = 0; a.carry(['g30', 'r70f', 'm179']); await a.ready; assert.ok(!a.clips['gun25-1'] && a.clips['cannon-1'] && !got.includes('cannon-1'), 'kept and let go'); for (const f of ['gun30-1', 'burn', 'heavy', 'hail-2']) assert.ok(got.includes(f), f);
  } finally { globalThis.fetch = real; }
});
test('ending a mission silences what is still being loaded', () => {
  const a = new Audio(), stopped = []; let now = 0; const P = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  a.on = true; a.cab = {}; a.ctx = { get currentTime() { return now; }, createBufferSource: () => ({ playbackRate: P(), connect: (x) => x, start(t) { this.t = t; }, stop() { stopped.push(this.t); } }), createGain: () => ({ gain: P(), connect: (x) => x }), createOscillator: () => ({ frequency: P(), connect: (x) => x, start() {}, stop() {} }) };
  a.clips = { 'hoist-1': { duration: 3, from: 0, hit: 2 }, 'hoist-2': { duration: 3, from: 0, hit: 2 } }; a.cue({ cue: 'reload', weapon: 'atgm', arm: 'm114', held: true, secs: 5.5 }); assert.equal(a.parts.length, 2); a.hush(); assert.equal(stopped.length, 2); assert.ok(Math.max(...stopped) > 1, 'even the stroke that had not started'); assert.equal(a.parts.length, 0);
});
