import { POINTS } from '../compass.js';
// Recorded effects and squad voices from /sounds. Until a file has loaded, a synthesised sound stands in. Threat sounds are panned to where the threat is relative to the camera.
const TAKES = { cannon: 4, rocket: 3, blast: 3, rifle: 3, shout: 3 }, ONE = ['missile', 'big-blast', 'vehicle-blast', 'rpg', 'rotor', 'mortar'];
export const LINES = ['norpg', 'contact', 'fire', 'rpg', 'down', 'mags', 'vehicle', 'armour', 'hit', 'check', 'landed', 'objective', 'freed', 'careful', 'pickup', 'aboard', 'spread', 'overrun', 'charge', 'inbound', 'smoke', 'frag', ...POINTS.map(([k]) => 'from-' + k)];
export class Audio {
  constructor() { this.last = {}; this.queue = []; this.quiet = 0; }
  start() {
    if (!this.ctx) { const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return; this.ctx = new C(); const n = this.ctx.sampleRate; this.noise = this.ctx.createBuffer(1, n, n); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; this.out = this.ctx.createGain(); this.out.gain.value = 0.5; this.out.connect(this.ctx.destination); this.load(); }
    this.on = true; this.ctx.resume();
  }
  wake() { if (this.on && this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }
  stop() { this.on = false; this.hush(); this.ctx?.suspend(); }
  async load() {
    this.clips = {};
    // A narrow, slightly crushed channel makes the voices sound like a radio.
    const c = this.ctx, hi = c.createBiquadFilter(), lo = c.createBiquadFilter(), dirt = c.createWaveShaper(), g = c.createGain();
    hi.type = 'highpass'; hi.frequency.value = 420; lo.type = 'lowpass'; lo.frequency.value = 3100; dirt.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.6)); g.gain.value = 0.85; hi.connect(lo).connect(dirt).connect(g).connect(this.out); this.radioIn = hi;
    const names = [...Object.entries(TAKES).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}-${i + 1}`)), ...ONE, ...LINES.map((l) => 'v-' + l)];
    await Promise.all(names.map(async (n) => { try { const r = await fetch(new URL(`../../sounds/${n}.mp3`, import.meta.url)); if (r.ok) this.clips[n] = await c.decodeAudioData(await r.arrayBuffer()); } catch { /* the synthesised sound stays in use */ } }));
    this.rotor();
  }
  rotor() { if (!this.clips?.rotor || this.hum) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.clips.rotor; s.loop = true; g.gain.value = 0.16; s.connect(g).connect(this.out); s.start(); this.hum = s; }
  // Five fixed directions shared by every sound, rather than a new one each time.
  at(pan) { const i = Math.round((pan + 1) * 2); this.pans ??= []; if (!this.pans[i]) { const p = this.pans[i] = this.ctx.createStereoPanner(); p.pan.value = i / 2 - 1; p.connect(this.out); } return this.pans[i]; }
  // Play a clip, or one of its takes at random. Returns false when it has not loaded.
  clip(name, vol, pan = 0, rate = 1) {
    const b = this.clips?.[TAKES[name] ? `${name}-${1 + Math.floor(Math.random() * TAKES[name])}` : name]; if (!b) return false;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate * (0.95 + Math.random() * 0.1); g.gain.value = vol; s.connect(g).connect(this.at(pan)); s.start(); return true;
  }
  // The autocannon. Shots are placed on an even beat by the sound clock, because frames are not evenly spaced.
  gun() {
    const b = this.clips?.['cannon-1']; if (!b) return false; const c = this.ctx, now = c.currentTime, beat = 0.05, next = (this.gunAt ?? -9) + beat, t = next > now - 0.04 && next < now + 0.09 ? Math.max(next, now) : now + 0.012;
    this.gunAt = t; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = 1.12 + Math.random() * 0.03; g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.02, t + 0.3); s.connect(g).connect(this.out); s.start(t); s.stop(t + 0.31); return true;
  }
  // One voice at a time, and a line is never cut off. Lines wait their turn, the most important first; one that has waited too long is no longer true and is dropped.
  // Chatter (rank 1) does not wait. then: a second clip that belongs to the line, such as a direction.
  bark(line, rank = 1, then = null) {
    const all = [line, then].filter(Boolean).map((l) => this.clips?.['v-' + l]).filter(Boolean), key = 'v-' + line + (then ?? ''); if (!this.clips?.['v-' + line]) return false; const now = this.ctx.currentTime;
    if (this.queue.some((q) => q.key === key) || (rank < 2 && (now < this.quiet || this.queue.length))) return false; if (rank < 3 && !this.gate(key, 9000)) return false;
    this.queue.push({ key, all, rank, by: now + (rank >= 4 ? 10 : 6) }); this.queue.sort((a, b) => b.rank - a.rank); this.queue.length = Math.min(this.queue.length, 4); this.speak(); return true;
  }
  speak() {
    clearTimeout(this.timer); const c = this.ctx, now = c.currentTime; this.queue = this.queue.filter((q) => q.by > now); if (!this.queue.length) return;
    if (now >= this.quiet) { let t = now + 0.08; this.burst(5200, 0.07, 0.12); for (const b of this.queue.shift().all) { const s = c.createBufferSource(); s.buffer = b; s.connect(this.radioIn); s.start(t); t += b.duration; } this.quiet = t + 0.3; }
    if (this.queue.length) this.timer = setTimeout(() => this.speak(), Math.max(50, (this.quiet - now) * 1000 + 20));
  }
  hush() { clearTimeout(this.timer); this.queue = []; }
  gate(k, ms) { const t = performance.now(); if (t - (this.last[k] ?? -1e9) < ms) return false; this.last[k] = t; return true; }
  burst(freq, len, vol, pan = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.2), t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(this.at(pan)); s.start(t, Math.random() * 0.5, len);
  }
  tone(freq, len, vol, pan = 0) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(this.at(pan)); o.start(t); o.stop(t + len); }
  radio() { if (!this.gate('radio', 250)) return; this.burst(5200, 0.07, 0.12); setTimeout(() => this.burst(4200, 0.05, 0.08), 110); }
  // The other gunship's weapons: the same sounds from further off.
  mate(e, pan) { if (e.weapon === 'cannon') { if (this.gate('mate', 95)) this.clip('cannon', 0.13, pan, 0.92); } else this.clip(e.weapon === 'rockets' ? 'rocket' : 'missile', 0.26, pan, 0.92); }
  event(e, pan) {
    if (e.type === 'lob' && e.kind === 'launcher') this.burst(520, 0.14, 0.35, pan);
    if (e.type === 'smoke') { this.burst(900, 0.12, 0.3, pan); this.burst(5200, 2.4, 0.2, pan); } // a pop, then the hiss
    if (e.type === 'crush' && this.gate('cr', 120)) this.burst(e.kind === 'fence' || e.kind === 'bush' ? 1500 : 480, 0.35, e.kind === 'fence' ? 0.18 : 0.4, pan);
    if (e.type === 'fire' && e.weapon === 'cannon' && this.gun()) return;
    if (e.type === 'fire' && !this.clip({ cannon: 'cannon', rockets: 'rocket', atgm: 'missile' }[e.weapon], e.weapon === 'cannon' ? 0.55 : 0.7)) e.weapon === 'cannon' ? this.burst(1300, 0.12, 0.5) : e.weapon === 'rockets' ? this.burst(3400, 0.4, 0.4) : this.burst(1700, 0.8, 0.55);
    // Impacts are heard a beat after they are seen, as they would be from altitude.
    if (e.type === 'impact' && e.weapon === 'cannon' && this.gate('ci', 200)) this.burst(700, 0.16, 0.3, pan);
    if (e.type === 'impact' && e.weapon !== 'cannon') setTimeout(() => { if (this.clip(e.weapon === 'atgm' ? 'big-blast' : 'blast', e.weapon === 'atgm' ? 1 : 0.7, pan, e.weapon === 'shell' ? 1.15 : e.weapon === 'mortar' ? 0.85 : 1)) return; this.burst(300, 0.9, 1, pan); this.tone(e.weapon === 'atgm' ? 42 : 58, e.weapon === 'atgm' ? 1 : 0.5, 0.9, pan); }, 160);
    if (e.type === 'tracer' && e.gun === 'mini') { if (this.gate('mini', 62) && !this.clip('rifle', 0.24, pan, 1.3)) this.burst(2600, 0.04, 0.08, pan); }
    else if (e.type === 'tracer' && this.gate('tr' + (e.gun ?? e.side === 'squad'), e.gun === 'saw' ? 95 : 170) && !this.clip('rifle', e.gun === 'saw' ? 0.26 : e.side === 'squad' ? 0.2 : 0.14, pan, e.side === 'soft' ? 0.8 : e.gun === 'saw' ? 0.88 : 1)) this.burst(3200, 0.04, 0.06, pan);
    if (e.type === 'rpg') this.clip('rpg', 0.5, pan);
    if (e.type === 'detonate') { this.clip('big-blast', 1); setTimeout(() => this.clip('vehicle-blast', 0.9), 350); }
    if (e.type === 'incoming' && !this.clip('mortar', 0.4, pan)) { const c = this.ctx; if (c) { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(420, t + 1.4); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.09, t + 1.2); g.gain.linearRampToValueAtTime(0.001, t + 1.45); o.connect(g).connect(this.out); o.start(t); o.stop(t + 1.5); } }
    if (e.type === 'kill' && e.kind !== 'soldier') setTimeout(() => this.clip('vehicle-blast', 0.8, pan), 200);
    if (e.type === 'panic' && this.gate('shout', 2600)) setTimeout(() => this.clip('shout', 0.28, pan), 250);
    if (e.type === 'dry') this.tone(180, 0.08, 0.25);
    if (e.type === 'ready') this.tone(720, 0.1, 0.2);
    if (e.type === 'ricochet' && this.gate('ric', 140)) this.tone(1900, 0.09, 0.12, pan);
    if (e.type === 'contact') { this.tone(e.kind === 'armour' ? 150 : e.kind === 'soft' ? 260 : 430, 0.35, 0.4, pan); setTimeout(() => this.tone(e.kind === 'armour' ? 150 : 430, 0.3, 0.35, pan), 220); }
  }
}
