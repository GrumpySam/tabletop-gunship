import { SPOKEN } from '../story.js';
import { POINTS } from '../compass.js';
// Recorded effects and squad voices from /sounds. Until a file has loaded, a synthesised sound stands in. Threat sounds are panned to where the threat is relative to the camera.
// The master table: [takes, or 0 for a single file; how hard it is overdriven; how loud it is at volume 1, in decibels]. Overdrive brings the quiet part of a blast forward and gives deep sounds overtones that
// a phone's small speaker can play. Last: the weapon it belongs to, if it is only loaded when that one is carried. The loudness makes all takes of a sound match, so a sound's place in the mix is decided here and by the volumes in event(), not by how a file was recorded.
export const SOUND = { cannon: [3, 2.2, -13], rocket: [3, 5, -12.5], blast: [4, 2.6, -10.5], 'big-blast': [3, 2.8, -5.5], wreck: [4, 2.2, -9], rifle: [2, 2, -12.5], mg: [1, 2.4, -14], tank: [2, 2.6, -12], launch: [2, 3, -11], ric: [3, 1.4, -12.5], dirt: [2, 1.8, -15.5], clang: [3, 1.4, -14.5],
  missile: [0, 2.4, -9], breakdown: [0, 1.8, -9], shout: [3, 0, -14], mortar: [0, 0, -14], rotor: [0, 0, -17], bike: [0, 1.4, -15], crash: [2, 1.8, -11], hmg: [2, 2.2, -12.5], sniper: [2, 2, -11], rockslide: [0, 2, -7], 'cliff-fall': [0, 1.8, -5],
  // Weapons that are not the standard ones.
  gun25: [3, 2.2, -13, 'g25'], gun30: [3, 2.6, -11.5, 'g30'], flame: [2, 2.6, -12.5, 'r70f'], napalm: [2, 3.5, -8.5, 'r70f'], burn: [0, 1.3, -17, 'r70f'], pop: [3, 2.4, -13, 'r57'], salvo: [2, 2.6, -10, 'r68'], dart: [2, 1.8, -13, 'r80'], pierce: [3, 1.6, -12, 'r80'],
  laser: [2, 2.4, -9.5, 'm129'], heavy: [0, 2.6, -8.5, 'm179'], airburst: [3, 1.8, -9, 'm179'], hail: [2, 2, -11, 'm179'],
  // On board: overheating, cooling down, loading, an empty trigger and the weapon switch.
  steam: [0, 1.4, -14], seize: [2, 1.8, -13], sizzle: [0, 1.2, -20], bolt: [2, 1.6, -14], spin: [0, 1.4, -17], slide: [2, 1.6, -16], latch: [2, 1.6, -15], hoist: [2, 2.6, -15], clamp: [2, 2, -13], dry: [2, 1.4, -16], switch: [2, 1.4, -17] }, VOICE = -15;
// What leaving the helicopter sounds like. clip: [name, volume, pitch]. bang: the tube, [volume, pitch]. low: the note under it, [volume, from how high].
const FIRE = {
  r70: { clip: ['rocket', 0.6, 0.95], bang: [0.6, 0.78], low: [0.7, 150] }, r70f: { clip: ['flame', 0.6, 0.85], bang: [0.45, 0.66], low: [0.75, 130] }, r57: { clip: ['pop', 0.5, 0.8], bang: [0.2, 1], low: [0.35, 180] },
  r68: { clip: ['salvo', 0.75, 0.9], bang: [0.5, 0.7], low: [0.9, 130] }, r80: { clip: ['dart', 0.42, 0.58], bang: [0.5, 0.95], low: [0.5, 200] },
  m114: { clip: ['missile', 0.6, 0.78], bang: [0.6, 0.62], low: [0.9, 150] }, m129: { clip: ['laser', 0.62, 0.66], bang: [0.6, 0.57], low: [0.9, 138] }, m179: { clip: ['heavy', 0.7, 0.8], bang: [0.7, 0.52], low: [1, 118] },
};
// The guns: [recording, pitch, volume, seconds until it has died away].
const GUN = { g20: ['cannon', 0.94, 0.44, 0.24], g25: ['gun25', 0.96, 0.46, 0.22], g30: ['gun30', 0.92, 0.62, 0.4] };
const WEIGHT = { g25: 1.1, g30: 0.8, r70f: 0.94, r57: 1.22, r68: 1.08, r80: 1.12, m129: 0.94, m179: 0.82 }; // pitch of the machinery around it: big things sound lower
const PITCH = { r57: 1.3, r68: 1.08, r70f: 0.9, r80: 1.35, m129: 0.92, m179: 0.85 }; // against the standard weapon of the same slot
const TAKES = Object.fromEntries(Object.entries(SOUND).filter(([, [n]]) => n).map(([k, [n]]) => [k, n]));
// Makes the most of one recording: silence at the front is skipped, the level is evened out, and the top is rounded off instead of clipped.
export function shape(b, drive) {
  const all = channels(b); let peak = 0; for (const d of all) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i])); if (!peak) return b;
  let at = 0; { const d = all[0]; for (let i = 0, m = 0; i < d.length; i++) if (Math.abs(d[i]) > m) { m = Math.abs(d[i]); at = i; } } b.hit = at / b.sampleRate; // its loudest moment
  const first = Math.min(...all.map((d) => { let i = 0; while (i < d.length && Math.abs(d[i]) < peak * 0.1) i++; return i; })), top = Math.tanh(drive), k = drive / peak, n = b.length, out = Math.round(n * 0.25);
  for (const d of all) for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * k) / top * Math.min(1, (n - i) / out); b.from = Math.max(0, first / b.sampleRate - 0.004); return b;
}
const channels = (b) => Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
// How loud a recording is to the ear through a phone's small speaker, in decibels: nothing much below 300 Hz, and a little more weight on the high notes. An effect counts by its loudest 0.4 s, speech by its average without the pauses.
export function loudness(b, speech = false) {
  const step = 3, R = b.sampleRate / step, len = Math.floor(b.length / step), hop = Math.round(R / 10), n = Math.ceil(len / hop), // every third sample is plenty to measure by
    e = new Float64Array(n), w = 2 * Math.PI * 300 / R, c = Math.cos(w), a = Math.sin(w) * 0.7071, h = (1 + c) / 2 / (1 + a), p = -2 * c / (1 + a), q = (1 - a) / (1 + a);
  for (const d of channels(b)) { // two cuts below 300 Hz, then a gentle lift above 1.7 kHz
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0, low = 0; const s = 1 - Math.exp(-2 * Math.PI * 1700 / R);
    for (let i = 0; i < len; i++) { const x = d[i * step], y = h * (x - 2 * x1 + x2) - p * y1 - q * y2, z = h * (y - 2 * y1 + y2) - p * z1 - q * z2; x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z; low += s * (z - low); const v = 1.585 * z - 0.585 * low; e[(i / hop) | 0] += v * v / hop; }
  }
  if (b.numberOfChannels === 1) for (let i = 0; i < n; i++) e[i] *= 2; // one channel is played on both sides
  const l = Array.from({ length: Math.max(1, n - 3) }, (_, i) => (e[i] + (e[i + 1] ?? 0) + (e[i + 2] ?? 0) + (e[i + 3] ?? 0)) / 4), top = Math.max(...l), some = speech ? l.filter((v) => v > top * 0.03) : [top];
  return -0.7 + 10 * Math.log10(some.reduce((t, v) => t + v, 0) / some.length + 1e-12);
}
// Brings a recording to the wanted loudness.
export function level(b, want, speech) { const k = 10 ** ((want - loudness(b, speech)) / 20); for (const d of channels(b)) for (let i = 0; i < d.length; i++) d[i] *= k; return b; }
const OWN = { leader: 'air-', workers: 'oil-', staff: 'emb-', crew: 'mkt-' }; // spoken only in one mission
export const LINES = ['norpg', 'contact', 'fire', 'rpg', 'down', 'mags', 'vehicle', 'armour', 'hit', 'check', 'landed', 'objective', 'taken', 'careful', 'pickup', 'aboard', 'spread', 'overrun', 'charge', 'inbound', 'smoke', 'frag', 'broke', 'radar-down', 'cells', 'freed', 'careful-cells', 'lost-one', 'rim', 'bikes', 'bikes-rim', 'guntruck', 'rigging', 'rockslide', 'cliff', 'trap', 'sniper', 'sniper-still', 'sniper-down', 'wall', 'wall-still', 'through', 'brief-why', 'brief-what', 'brief-boat', 'brief-helo', 'rescue-why', 'rescue-what', 'rescue-east', 'rescue-north', ...SPOKEN, ...POINTS.map(([k]) => 'from-' + k)];
// The last step before the speaker: untouched up to 0.6, then rounded off so that it never passes 0.86.
export const ceiling = (x) => { const a = Math.abs(x); return a < 0.6 ? x : Math.sign(x) * (0.6 + 0.26 * Math.tanh((a - 0.6) / 0.26)); };
// Half a second of nothing, as a sound file.
export function nothing(rate) {
  const n = Math.round(rate / 2), b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), word = (at, s) => { for (let i = 0; i < 4; i++) b[at + i] = s.charCodeAt(i); };
  word(0, 'RIFF'); v.setUint32(4, 36 + n, true); word(8, 'WAVE'); word(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); word(36, 'data'); v.setUint32(40, n, true);
  let s = ''; for (const x of b) s += String.fromCharCode(x); return 'data:audio/wav;base64,' + btoa(s);
}
export class Audio {
  // iPhone: silent mode mutes a page's sound unless the page counts as a player of music or film, and AR or a phone call can stop the sound for good.
  constructor(iPhone = false) { this.last = {}; this.queue = []; this.quiet = 0; this.iPhone = iPhone; this.mode = 'direct'; this.stuck = 0; this.renewed = 0; this.level = { all: 1, voice: 1, sfx: 1 }; }
  // calm: only to hear a sample in the menus, so without the rotor.
  start(calm = false) {
    this.calm = calm;
    if (!this.ctx) {
      if (!(window.AudioContext ?? window.webkitAudioContext)) return; if (this.iPhone && navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch { /* older iPhone */ }
      this.make(); const n = this.ctx.sampleRate; this.noise = this.ctx.createBuffer(1, n, n); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; this.ready = this.load();
    }
    this.on = true; this.stuck = 0; this.heard = -1; if (this.made !== this.mode) return this.renew(); this.ctx.resume().catch(() => {}); this.play(); this.mix();
  }
  // The player's levels, 1 as the game was mixed. Voices and everything else each have their own way to the output.
  mix(level = this.level) {
    this.level = level; if (!this.ctx) return; const on = this.testing ? { all: 1, voice: 1, sfx: 1 } : level, t = this.ctx.currentTime, set = (g, v) => g.gain.setTargetAtTime(v, t, 0.02);
    set(this.out, (this.iPhone ? 0.85 : 0.5) * on.all); set(this.voice, on.voice); set(this.sfx, on.sfx); set(this.deep, on.sfx); set(this.cab, on.sfx); if (this.hum) set(this.hum, this.calm ? 0 : 0.16);
  }
  // Lets the player hear a new level at once. The latest tap wins, so holding on to the button does not pile sounds up.
  sample(k) {
    clearTimeout(this.soon); this.soon = setTimeout(async () => {
      await this.ready; if (!this.on || !this.clips) return; this.taste?.stop(); const b = this.clips[k === 'voice' ? 'v-landed' : 'blast-1']; if (!b) return;
      const s = this.taste = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; g.gain.value = k === 'voice' ? 1 : 0.7; s.connect(g).connect(k === 'voice' ? this.radioIn : this.sfx); s.start();
    }, 160);
  }
  make() {
    const c = this.ctx = new (window.AudioContext ?? window.webkitAudioContext)(); this.pans = null; this.hum = null; this.gunAt = -9; this.quiet = 0; this.taste = null; this.out = c.createGain(); this.voice = c.createGain(); this.sfx = c.createGain(); this.under = c.createGain(); this.voice.connect(this.out);
    // Effects: turned down while someone speaks (under), then a compressor of their own. A blast pushes the guns aside for a moment, but never the voices.
    const glue = this.glue = c.createDynamicsCompressor(), even = c.createGain(); glue.threshold.value = -5; glue.knee.value = 6; glue.ratio.value = 2.5; glue.attack.value = 0.008; glue.release.value = 0.16; even.gain.value = 1.05; this.sfx.connect(this.under).connect(glue).connect(even).connect(this.out);
    this.deep = c.createGain(); this.deep.connect(this.out); // the low notes go around the compressor: a small speaker does not play them, and they would only turn the rest down
    this.cab = c.createGain(); this.cab.connect(this.out); // on board: close to the ear, so neither a blast nor a voice pushes it aside
    // Everything: a limiter, then a rounded ceiling just below full scale, so that nothing can crackle however loud it gets.
    const lim = this.end = c.createDynamicsCompressor(), half = c.createGain(), end = c.createWaveShaper(); lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12; half.gain.value = 0.25;
    end.curve = Float32Array.from({ length: 2049 }, (_, i) => ceiling((i / 1024 - 1) * 4)); this.out.connect(lim).connect(half).connect(end);
    // player: everything goes through an ordinary audio player instead of straight out. iPhones mute the straight way more readily.
    this.stream = null; if (this.mode === 'player' && c.createMediaStreamDestination) { const d = c.createMediaStreamDestination(); end.connect(d); this.stream = d.stream; } else end.connect(c.destination); this.made = this.mode;
    // A narrow, slightly crushed channel makes the voices sound like a radio.
    const hi = c.createBiquadFilter(), lo = c.createBiquadFilter(), dirt = c.createWaveShaper(), g = c.createGain();
    hi.type = 'highpass'; hi.frequency.value = 420; lo.type = 'lowpass'; lo.frequency.value = 3100; dirt.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.6)); g.gain.value = 0.7; hi.connect(lo).connect(dirt).connect(g).connect(this.voice); this.radioIn = hi;
    if (this.iPhone) c.onstatechange = () => { if (this.on && this.ctx === c && c.state !== 'running') c.resume().catch(() => {}); };
  }
  // The ordinary player. When it does not carry the sound itself it runs a silent file, because older iPhones need that to count the page as a player.
  play() {
    if (!this.iPhone) return; if (!this.player) { const a = this.player = document.createElement('audio'); a.loop = true; a.disableRemotePlayback = true; a.setAttribute('x-webkit-airplay', 'deny'); a.setAttribute('playsinline', ''); a.onpause = () => { if (this.on && !document.hidden) a.play().catch(() => {}); }; }
    const a = this.player; if ((a.srcObject ?? null) !== this.stream) a.srcObject = this.stream; if (!this.stream && !a.src) a.src = nothing(this.ctx.sampleRate);
    if (a.paused) a.play().then(() => { this.refused = ''; }, (e) => { this.refused = e?.name ?? 'refused'; });
  }
  // Call from a touch: only then may a stopped sound be started again.
  wake() {
    if (!this.on || !this.ctx) return; this.play(); if (this.iPhone && this.stuck > 2) return this.renew();
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  // Start afresh when the sound cannot be brought back. The loaded clips are kept.
  renew() { const old = this.ctx; this.make(); this.renewed++; this.stuck = 0; this.heard = -1; old.close().catch(() => {}); this.ctx.resume().catch(() => {}); this.rotor(); this.mix(); this.play(); }
  // A blast and a radio voice, to find out by ear which way of playing works on this phone. Call from a tap. file: a plain sound file, without the game's own mixing.
  async test(mode) {
    if (mode === 'file') { this.stop(); const a = document.createElement('audio'); a.src = new URL('../../sounds/big-blast-1.mp3', import.meta.url).href; return a.play().catch(() => {}); }
    this.testing = true; const had = this.ctx && this.made === mode; // at the normal level, even when the player has turned the sound off
    this.mode = mode; this.start(); if (had) this.renew(); const c = this.ctx; await this.ready;
    if (this.on && this.ctx === c) { this.clip('big-blast', 1); setTimeout(() => { if (this.on && this.ctx === c) this.clip('v-landed', 1); }, 1100); }
  }
  // Looks once a second. The state can say "running" while nothing plays; the sound clock tells the truth.
  check() {
    if (!this.on || !this.ctx || performance.now() - (this.checked ?? 0) < 1000) return; this.checked = performance.now(); const c = this.ctx, t = c.currentTime; this.stuck = t > this.heard ? 0 : this.stuck + 1; this.heard = t;
    if (this.stuck === 2) (c.state === 'running' ? c.suspend() : Promise.resolve()).then(() => c.resume()).catch(() => {});
  }
  report() { const c = this.ctx; if (!c) return 'not available'; return `${this.stream ? 'through a player' : 'straight'}, ${c.state}, ${this.stuck > 1 ? 'but silent' : 'playing'}, ${Object.keys(this.clips ?? {}).length} of ${this.total ?? '?'} clips loaded, page counts as ${navigator.audioSession?.type ?? 'unknown'}, player ${this.player ? this.player.paused ? `stopped ${this.refused ?? ''}` : 'on' : 'not used'}, restarts ${this.renewed}`; }
  rest() { this.player?.pause(); }
  stop() { this.on = this.testing = false; clearTimeout(this.soon); this.hush(); this.rest(); this.ctx?.suspend().catch(() => {}); }
  // Which weapons are on board and which mission it is. Only their recordings are loaded, and the others are let go.
  carry(ids, goal) { this.arms = new Set(ids); this.goal = goal; if (this.clips) this.ready = this.load(); }
  async load() {
    this.clips ??= {};
    const c = this.ctx, wanted = [...Object.entries(SOUND).filter(([, [, , , arm]]) => !arm || this.arms?.has(arm)).flatMap(([k, [n]]) => n ? Array.from({ length: n }, (_, i) => `${k}-${i + 1}`) : k), ...LINES.filter((l) => !SPOKEN.includes(l) || l.startsWith(OWN[this.goal] ?? '?')).map((l) => 'v-' + l)]; this.total = wanted.length;
    for (const n in this.clips) if (!wanted.includes(n)) delete this.clips[n]; const names = wanted.filter((n) => !this.clips[n]);
    await Promise.all(names.map(async (n) => { try { const r = await fetch(new URL(`../../sounds/${n}.mp3`, import.meta.url), { cache: 'no-cache' }); if (r.ok) { const b = await c.decodeAudioData(await r.arrayBuffer()), [, drive, want] = SOUND[n.replace(/-\d+$/, '')] ?? []; if (drive) shape(b, drive); this.clips[n] = level(b, want ?? VOICE, !want); } } catch { /* the synthesised sound stays in use */ } }));
    this.rotor();
  }
  rotor() { if (!this.clips?.rotor || this.hum) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.clips.rotor; s.loop = true; g.gain.value = this.calm ? 0 : 0.16; s.connect(g).connect(this.sfx); s.start(); this.hum = g; }
  // The engines of all motorbikes together. how: 0 to 1. rev: pitch. The loop only runs while there are any.
  engines(how, pan = 0, rev = 1) {
    let E = this.motor; const b = this.clips?.bike; if (!this.on || !b || (!E && how < 0.02)) return; const c = this.ctx, t = c.currentTime;
    if (!E) { const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g).connect(p).connect(this.sfx); s.start(); E = this.motor = { s, g, p, at: t }; }
    if (how >= 0.02) E.at = t; else if (t - E.at > 1.2) return this.park(); E.g.gain.setTargetAtTime(how * 0.36, t, 0.12); E.p.pan.setTargetAtTime(pan, t, 0.15); E.s.playbackRate.setTargetAtTime(rev, t, 0.1);
  }
  park() { try { this.motor?.s.stop(); } catch { /* already over */ } this.motor = null; }
  // Five fixed directions shared by every sound, rather than a new one each time.
  at(pan) { const i = Math.round((pan + 1) * 2); this.pans ??= []; if (!this.pans[i]) { const p = this.pans[i] = this.ctx.createStereoPanner(); p.pan.value = i / 2 - 1; p.connect(this.sfx); } return this.pans[i]; }
  // Play a clip, or one of its takes at random. Returns false when it has not loaded.
  take(name) { return this.clips?.[TAKES[name] ? `${name}-${1 + Math.floor(Math.random() * TAKES[name])}` : name]; }
  clip(name, vol, pan = 0, rate = 1, wait = 0) {
    const b = this.take(name); if (!b) return false;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate * (0.95 + Math.random() * 0.1); g.gain.value = vol; s.connect(g).connect(this.at(pan)); s.start(wait ? c.currentTime + wait : 0, b.from ?? 0); if (b.duration > 4) this.keep(s, wait + b.duration); return true;
  }
  // Long sounds are remembered, so that hush() can end them.
  keep(s, secs) { const now = this.ctx.currentTime; (this.parts = (this.parts ?? []).filter((o) => o.until > now)).push({ s, until: now + secs }); }
  // The same for a sound on board. by: seconds from now at which its loudest moment falls; it starts late enough for that, or plays faster. rate: the slowest it may play. to: the pitch it glides to.
  board(name, vol, { rate = 1, wait = 0, by = 0, to = 0 } = {}) {
    const b = this.take(name); if (!b) return false; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), from = b.from ?? 0, lead = Math.max(0.02, (b.hit ?? from) - from); if (by) { rate = Math.min(2, Math.max(rate, lead / by)); wait = Math.max(0, by - lead / rate); }
    const t = c.currentTime + wait, until = t + b.duration / Math.min(rate, to || rate); s.buffer = b; s.playbackRate.setValueAtTime(rate, t); if (to) s.playbackRate.exponentialRampToValueAtTime(to, t + b.duration / rate); g.gain.value = vol; s.connect(g).connect(this.cab); s.start(t, from);
    this.keep(s, until - c.currentTime); return true;
  }
  // A warning tone in the cockpit.
  beep(freq, len, vol, wait = 0) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime + wait, o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.setValueAtTime(vol, t + len * 0.7); g.gain.linearRampToValueAtTime(0, t + len); o.connect(g).connect(this.cab); o.start(t); o.stop(t + len + 0.01); }
  // What the weapons on board are doing, from Cues. Weapons that are not in hand are heard more softly.
  cue(e) {
    if (!this.on || !this.ctx) return; const v = e.held ? 1 : e.cue === 'ready' ? 0.75 : 0.5, rate = WEIGHT[e.arm] ?? 1, missile = e.weapon === 'atgm';
    if (e.cue === 'warm') this.beep(740 + 480 * e.how, 0.05, (0.11 + 0.08 * e.how) * v);
    if (e.cue === 'sizzle') this.board('sizzle', (0.15 + 0.5 * e.how) * v);
    if (e.cue === 'overheat') { this.board('seize', 0.8 * v, { rate }); this.board('steam', 0.42 * v, { rate: 0.75, wait: 0.12 }); for (const w of [0.05, 0.29, 0.53]) this.beep(310, 0.15, 0.075 * v, w); }
    if (e.cue === 'cooled') { this.board('bolt', 0.7 * v, { rate }); this.beep(660, 0.07, 0.05 * v, 0.3); this.beep(990, 0.12, 0.05 * v, 0.39); }
    if (e.cue === 'reload' && missile) { const from = 0.9, n = Math.max(1, Math.round((e.secs - from) / 2.3)), each = (e.secs - from) / n; for (let i = 1; i <= n; i++) this.board('hoist', (0.4 + 0.3 * i / n) * v, { rate: 0.6 * rate, by: from + each * i }); } // the hoist takes a few strokes, and the last one brings it home
    if (e.cue === 'reload' && !missile) this.board('slide', (e.series ? 0.45 : 0.75) * v, { rate: 0.8 * rate, by: Math.max(0.12, e.secs - 0.07) });
    if (e.cue === 'in') { this.board('latch', (e.first ? 0.55 : 0.42) * v, { rate: rate * (0.85 + 0.04 * e.n) }); if (e.first) this.beep(620, 0.05, 0.035 * v, 0.03); }
    if (e.cue === 'ready') { this.board(missile ? 'clamp' : 'latch', (missile ? 0.7 : 0.55) * v, { rate: missile ? rate : 0.85 * rate }); if (missile) this.beep(520, 0.09, 0.05 * v, 0.06); this.beep(missile ? 780 : 880, missile ? 0.16 : 0.06, 0.045 * v, missile ? 0.17 : 0.03); }
    if (e.cue === 'switch' && !this.board('switch', 0.7, { rate: { cannon: 1.1, rockets: 1, atgm: 0.85 }[e.weapon] })) this.tone(520, 0.05, 0.15);
    if (e.cue === 'guide') this.beep(e.n ? 1480 : 1240, 0.04, 0.08);
  }
  // A blow to the chest: a deep note that falls away.
  thump(vol, high = 130, low = 38, len = 0.4) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(high, t); o.frequency.exponentialRampToValueAtTime(low, t + len * 0.7); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(this.deep); o.start(t); o.stop(t + len); }
  // The autocannon. Shots are placed on an even beat by the sound clock, because frames are not evenly spaced. When the gun stops, its echo rolls away over the hills.
  // every: seconds between shots. A bigger gun fires slower, deeper and with a longer tail.
  gun(every = 0.05, arm = 'g20') {
    const own = GUN[arm] ?? GUN.g20, [name, rate, loud, tail] = this.clips?.[own[0] + '-1'] ? own : GUN.g20, n = this.turn = ((this.turn ?? 0) + 1) % TAKES[name], b = this.clips?.[`${name}-${n + 1}`]; if (!b) return false; const c = this.ctx, now = c.currentTime, beat = every, next = (this.gunAt ?? -9) + beat, t = next > now - 0.04 && next < now + 0.09 ? Math.max(next, now) : now + 0.012;
    this.row = now - (this.gunAt ?? -9) < 0.25 ? this.row + 1 : 1; this.gunAt = t; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate + Math.random() * 0.05; g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.02, t + tail); s.connect(g).connect(this.sfx); s.start(t, b.from ?? 0); s.stop(t + tail + 0.01); if (arm === 'g30') this.thump(0.34, 120, 48, 0.11);
    clearTimeout(this.echo); this.echo = setTimeout(() => { if (this.on) { this.clip(name, 0.34, -0.5, 0.52); this.clip('blast', 0.1, 0.5, 0.6); if (this.row > 6) this.board('spin', 0.34, { rate: 1.3 * (WEIGHT[arm] ?? 1), to: 0.45 }); } }, every * 1000 + 80); return true;
  }
  // One voice at a time, and a line is never cut off. Lines wait their turn, the most important first; one that has waited too long is no longer true and is dropped.
  // Chatter (rank 1) does not wait. then: clips that belong to the line and follow it, such as a direction.
  bark(line, rank = 1, then = null) {
    const all = [line].concat(then ?? []).map((l) => this.clips?.['v-' + l]).filter(Boolean), key = 'v-' + line + (then ?? ''); if (!this.clips?.['v-' + line]) return false; const now = this.ctx.currentTime;
    if (this.queue.some((q) => q.key === key) || (rank < 2 && (now < this.quiet || this.queue.length))) return false; if (rank < 3 && !this.gate(key, 9000)) return false;
    this.queue.push({ key, all, rank, by: now + (rank >= 4 ? 10 : 6) }); this.queue.sort((a, b) => b.rank - a.rank); this.queue.length = Math.min(this.queue.length, 4); this.speak(); return true;
  }
  speak() {
    clearTimeout(this.timer); const c = this.ctx, now = c.currentTime; this.queue = this.queue.filter((q) => q.by > now); if (!this.queue.length) return;
    if (now >= this.quiet) { let t = now + 0.08; this.burst(5200, 0.07, 0.12, null); for (const b of this.queue.shift().all) { const s = c.createBufferSource(); s.buffer = b; s.connect(this.radioIn); s.start(t); (this.saying = (this.saying ?? []).filter((o) => o.until > now)).push({ s, until: t + b.duration }); t += b.duration; } this.quiet = t + 0.3; const u = this.under?.gain; if (u) { u.cancelScheduledValues(now); u.setTargetAtTime(0.36, now, 0.06); u.setTargetAtTime(1, t, 0.25); } }
    if (this.queue.length) this.timer = setTimeout(() => this.speak(), Math.max(50, (this.quiet - now) * 1000 + 20));
  }
  // The game stands still: a reload that is under way stops as well. Cues starts it again.
  still() { this.park(); for (const { s } of this.parts ?? []) try { s.stop(); } catch { /* already over */ } this.parts = []; }
  // Between missions: whoever is speaking stops too.
  hush() { clearTimeout(this.timer); clearTimeout(this.echo); this.still(); this.queue = []; for (const { s } of this.saying ?? []) try { s.stop(); } catch { /* already over */ } this.saying = []; this.quiet = 0; const u = this.under?.gain; if (u) { u.cancelScheduledValues(0); u.value = 1; } }
  gate(k, ms) { const t = performance.now(); if (t - (this.last[k] ?? -1e9) < ms) return false; this.last[k] = t; return true; }
  // pan: null for the click of the radio, which goes with the voices.
  burst(freq, len, vol, pan = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.2), t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(pan === null ? this.voice : this.at(pan)); s.start(t, Math.random() * 0.5, len);
  }
  tone(freq, len, vol, pan = 0) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(this.at(pan)); o.start(t); o.stop(t + len); }
  radio() { if (!this.gate('radio', 250)) return; this.burst(5200, 0.07, 0.12, null); setTimeout(() => this.burst(4200, 0.05, 0.08, null), 110); }
  // The other gunship's weapons: the same sounds from further off.
  mate(e, pan) { if (e.weapon === 'cannon') { if (this.gate('mate', 95)) this.clip('cannon', 0.13, pan, 0.92); } else this.clip(e.weapon === 'rockets' ? 'rocket' : 'missile', 0.26, pan, 0.85); }
  event(e, pan) {
    if (e.type === 'lob' && e.kind === 'launcher') { this.burst(520, 0.14, 0.35, pan); this.thump(0.3, 210, 90, 0.12); }
    if (e.type === 'smoke') { this.burst(900, 0.12, 0.3, pan); this.burst(5200, 2.4, 0.2, pan); } // a pop, then the hiss
    if (e.type === 'crush' && this.gate('cr', 120)) this.burst(e.kind === 'fence' || e.kind === 'bush' ? 1500 : 480, 0.35, e.kind === 'fence' ? 0.18 : 0.4, pan);
    if (e.type === 'fire' && e.weapon === 'cannon' && this.gun(e.every, e.arm)) return;
    if (e.type === 'fire' && e.weapon === 'rockets' && !this.gate('salvo', 45)) return; // several at once make one sound
    const pitch = PITCH[e.arm] ?? 1, soft = e.arm === 'r57' ? 0.6 : 1;
    if (e.type === 'loaded') { this.board('latch', 0.5, { rate: 0.85 + e.n * 0.07 }); this.beep(380 + e.n * 90, 0.05, 0.05); return; }
    const F = e.type === 'fire' && (FIRE[e.arm] ?? { rockets: FIRE.r70, atgm: FIRE.m114 }[e.weapon]);
    if (F) { this.thump(F.low[0], F.low[1], 42, 0.35); this.clip('launch', F.bang[0], 0, F.bang[1]); if (e.arm === 'r80') this.clip('cannon', 0.4, 0, 1.25); } // the bang of leaving the tube, then the motor. The dart also cracks like a whip
    if (e.type === 'fire' && !(F && (e.arm === 'r68' && e.of < 3 ? this.clip('rocket', 0.6, 0, 1) : this.clip(F.clip[0], F.clip[1], 0, F.clip[2]))) && !this.clip({ cannon: 'cannon', rockets: 'rocket', atgm: 'missile' }[e.weapon], 0.6 * soft, 0, 0.85 * pitch)) e.weapon === 'cannon' ? this.burst(1300, 0.12, 0.5) : e.weapon === 'rockets' ? this.burst(3400, 0.4, 0.4) : this.burst(1700, 0.8, 0.55);
    // Impacts are heard a beat after they are seen, as they would be from altitude.
    if (e.type === 'impact' && e.weapon === 'cannon' && this.gate('ci', 85)) { const big = e.arm === 'g30'; if (!this.clip('dirt', big ? 0.38 : 0.26, pan, big ? 0.66 : 0.9)) this.burst(700, 0.16, 0.3, pan); if (big) this.thump(0.24, 115, 50, 0.13); }
    if (e.type === 'clang' && e.arm === 'r80' && this.clip('pierce', 0.95, pan, 0.88)) return; // straight through the plate
    if (e.type === 'clang' && this.gate('cl', 65)) this.clip('clang', e.arm === 'g30' ? 0.5 : 0.4, pan, e.arm === 'g30' ? 0.72 : 0.9);
    if (e.type === 'glance' && this.gate('ric', 160)) this.clip('ric', 0.18, pan, 0.85 + Math.random() * 0.3); // they ring for a second and pile up, so they are kept well under the gun
    if (e.type === 'broke') { this.clip('breakdown', 0.8, pan, 0.92); this.clip('clang', 0.6, pan, 0.7); this.thump(0.5); }
    if (e.type === 'impact' && e.arm === 'r80') { this.clip('dirt', 0.6, pan, 0.75); this.thump(0.5, 160, 60, 0.2); return; } // a dart does not explode
    if (e.type === 'burst') { this.thump(0.8, 130, 40, 0.5); if (!this.clip('airburst', 0.9, pan, 0.85)) this.clip('blast', 0.8, pan, 1.3); if (!this.clip('hail', 0.85, pan, 1.05, 0.03)) this.burst(3800, 0.6, 0.42, pan); return; } // the crack up high and everything landing, almost as one
    if (e.type === 'ignite' && this.clip('burn', 0.6, pan, 1, 0.45)) return; // as long as the fire
    if (e.type === 'ignite') { this.burst(1100, 1.1, 0.5, pan); const until = performance.now() + e.life * 850, crackle = () => { if (!this.on || performance.now() > until) return; this.burst(500 + Math.random() * 900, 0.12 + Math.random() * 0.25, 0.1 + Math.random() * 0.08, pan); setTimeout(crackle, 90 + Math.random() * 160); }; setTimeout(crackle, 500); return; }
    if (e.type === 'impact' && e.weapon === 'rockets' && !this.gate('hits', 45)) return;
    if (e.type === 'impact' && e.weapon !== 'cannon') setTimeout(() => { const big = e.weapon === 'atgm'; this.thump(big ? 1 : 0.7, big ? 110 : 140, big ? 30 : 42, big ? 0.8 : 0.45); if (e.arm === 'r70f' && this.clip('napalm', 0.65, pan, 0.95)) return; if (this.clip(big ? 'big-blast' : 'blast', big ? 1 : 0.75 * soft, pan, (e.weapon === 'shell' ? 1.1 : e.weapon === 'mortar' ? 0.82 : 0.95) * pitch)) return; this.burst(300, 0.9, 1, pan); this.tone(e.weapon === 'atgm' ? 42 : 58, e.weapon === 'atgm' ? 1 : 0.5, 0.9, pan); }, 160);
    if (e.type === 'tracer' && e.gun === 'mini') { if (this.gate('mini', 62) && !this.clip('mg', 0.23, pan, 1.2)) this.burst(2600, 0.04, 0.08, pan); }
    else if (e.type === 'tracer' && e.gun === 'hmg') { if (this.gate('hmg', 110) && !this.clip('hmg', 0.62, pan, 0.95)) this.burst(1500, 0.09, 0.25, pan); }
    else if (e.type === 'tracer' && e.gun === 'sniper') { if (this.gate('sniper', 240) && !this.clip('sniper', 0.6, pan, 0.94 + Math.random() * 0.1)) { this.burst(2100, 0.22, 0.4, pan); this.thump(0.3, 190, 70, 0.14); } } // one crack that rings along the rock
    else if (e.type === 'tracer' && e.side === 'armour') { this.clip('tank', 0.7, pan, 0.9); this.thump(0.5); }
    else if (e.type === 'tracer' && this.gate('tr' + (e.gun ?? e.side === 'squad'), e.gun === 'saw' ? 95 : 170) && !this.clip(e.gun === 'saw' || e.side === 'soft' ? 'mg' : 'rifle', e.gun === 'saw' ? 0.3 : e.side === 'soft' ? 0.34 : e.side === 'squad' ? 0.24 : 0.17, pan, e.side === 'soft' ? 0.72 : e.side === 'soldier' ? 0.86 : 1)) this.burst(3200, 0.04, 0.06, pan);
    if (e.type === 'rpg') { this.clip('launch', 0.55, pan); this.clip('rocket', 0.25, pan, 1.1); }
    if (e.type === 'detonate') { this.thump(1, 100, 28, 1); this.clip('big-blast', 1, 0, 0.9); setTimeout(() => this.clip('wreck', 0.9, 0, 0.9), 350); setTimeout(() => this.clip('clang', 0.5, 0, 0.5), 1700); } // the last one is the antenna coming down
    if (e.type === 'fall' && !e.long && e.big) { for (let i = 0; i < 4; i++) setTimeout(() => this.thump(0.9 - i * 0.12, 95, 28, 0.9), i * 260); this.clip('big-blast', 0.7, pan, 0.8); if (!this.clip('cliff-fall', 1, pan * 0.4, 1)) this.clip('rockslide', 1, 0, 0.94); return; }
    if (e.type === 'fall' && !e.long) { this.thump(0.7, 95, 28, 1); if (!this.clip('rockslide', 0.62, pan, 1.12)) this.clip('big-blast', 0.9, pan, 0.8); return; }
    if (e.type === 'breach' && !e.long) { this.thump(1, 120, 32, 0.8); this.clip('big-blast', 0.95, pan, 1.05); setTimeout(() => this.clip('dirt', 0.8, pan, 0.55), 260); return; }
    if (e.type === 'incoming' && !this.clip('mortar', 0.4, pan)) { const c = this.ctx; if (c) { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(420, t + 1.4); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.09, t + 1.2); g.gain.linearRampToValueAtTime(0.001, t + 1.45); o.connect(g).connect(this.sfx); o.start(t); o.stop(t + 1.5); } }
    if (e.type === 'kill' && e.kind === 'bike') { this.clip('crash', e.hulk ? 0.45 : 0.8, pan, 0.95); if (!e.hulk) this.thump(0.35, 140, 50, 0.25); return; }
    if (e.type === 'kill' && e.kind !== 'soldier') setTimeout(() => { this.clip('wreck', 0.9, pan, e.kind === 'armour' ? 0.85 : 1); this.thump(0.7, 120, 34, 0.6); }, e.hulk ? 0 : 160);
    if (e.type === 'panic' && this.gate('shout', 2600)) setTimeout(() => this.clip('shout', 0.28, pan), 250);
    if (e.type === 'dry') { this.beep(190, 0.07, 0.04); if (!this.board('dry', 0.6)) this.tone(180, 0.08, 0.25); }
    if (e.type === 'ricochet' && this.gate('cl', 65)) this.clip('clang', 0.3, pan, 1.1); // no use against armour
    if (e.type === 'contact') { this.tone(e.kind === 'armour' ? 150 : e.kind === 'soft' ? 260 : 430, 0.35, 0.4, pan); setTimeout(() => this.tone(e.kind === 'armour' ? 150 : 430, 0.3, 0.35, pan), 220); }
  }
}
