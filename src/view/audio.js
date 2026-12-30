import { POINTS } from '../compass.js';
// Recorded effects and squad voices from /sounds. Until a file has loaded, a synthesised sound stands in. Threat sounds are panned to where the threat is relative to the camera.
const TAKES = { cannon: 3, rocket: 3, blast: 4, 'big-blast': 3, wreck: 4, rifle: 2, mg: 1, tank: 2, launch: 2, ric: 3, dirt: 2, clang: 3, shout: 3 }, ONE = ['missile', 'breakdown', 'rotor', 'mortar'];
// How hard each effect is overdriven once loaded. That brings the quiet part of a blast forward, and gives deep sounds overtones that a phone's small speaker can play.
const DRIVE = { cannon: 2.2, rocket: 5, blast: 2.6, 'big-blast': 2.8, wreck: 2.2, rifle: 2, mg: 2.4, tank: 2.6, launch: 3, ric: 1.4, dirt: 1.8, clang: 1.4, missile: 2.4, breakdown: 1.8 };
// Makes the most of one recording: silence at the front is skipped, the level is evened out, and the top is rounded off instead of clipped.
export function shape(b, drive) {
  const all = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)); let peak = 0; for (const d of all) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i])); if (!peak) return b;
  const first = Math.min(...all.map((d) => { let i = 0; while (i < d.length && Math.abs(d[i]) < peak * 0.1) i++; return i; })), top = Math.tanh(drive), k = drive / peak, n = b.length, out = Math.round(n * 0.25);
  for (const d of all) for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * k) / top * Math.min(1, (n - i) / out); b.from = Math.max(0, first / b.sampleRate - 0.004); return b;
}
export const LINES = ['norpg', 'contact', 'fire', 'rpg', 'down', 'mags', 'vehicle', 'armour', 'hit', 'check', 'landed', 'objective', 'taken', 'careful', 'pickup', 'aboard', 'spread', 'overrun', 'charge', 'inbound', 'smoke', 'frag', 'broke', 'radar-down', 'brief-why', 'brief-what', 'brief-boat', 'brief-helo', ...POINTS.map(([k]) => 'from-' + k)];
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
    set(this.out, (this.iPhone ? 1.5 : 0.5) * on.all); set(this.voice, on.voice); set(this.sfx, on.sfx); if (this.hum) set(this.hum, this.calm ? 0 : 0.16);
  }
  // Lets the player hear a new level at once. The latest tap wins, so holding on to the button does not pile sounds up.
  sample(k) {
    clearTimeout(this.soon); this.soon = setTimeout(async () => {
      await this.ready; if (!this.on || !this.clips) return; this.taste?.stop(); const b = this.clips[k === 'voice' ? 'v-landed' : 'blast-1']; if (!b) return;
      const s = this.taste = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; g.gain.value = k === 'voice' ? 1 : 0.7; s.connect(g).connect(k === 'voice' ? this.radioIn : this.sfx); s.start();
    }, 160);
  }
  make() {
    const c = this.ctx = new (window.AudioContext ?? window.webkitAudioContext)(); this.pans = null; this.hum = null; this.gunAt = -9; this.quiet = 0; this.taste = null; this.out = c.createGain(); this.voice = c.createGain(); this.sfx = c.createGain(); this.under = c.createGain(); this.voice.connect(this.out); this.sfx.connect(this.under).connect(this.out); // under: turned down a little while someone speaks
    // A limiter, so that blasts do not crackle when turned up. iPhones play three times as loud, so theirs works harder.
    const end = this.end = c.createDynamicsCompressor(); end.threshold.value = this.iPhone ? -12 : -3; end.knee.value = this.iPhone ? 30 : 0; end.ratio.value = this.iPhone ? 12 : 20; end.attack.value = 0.003; end.release.value = 0.12; this.out.connect(end);
    // player: everything goes through an ordinary audio player instead of straight out. iPhones mute the straight way more readily.
    this.stream = null; if (this.mode === 'player' && c.createMediaStreamDestination) { const d = c.createMediaStreamDestination(); end.connect(d); this.stream = d.stream; } else end.connect(c.destination); this.made = this.mode;
    // A narrow, slightly crushed channel makes the voices sound like a radio.
    const hi = c.createBiquadFilter(), lo = c.createBiquadFilter(), dirt = c.createWaveShaper(), g = c.createGain();
    hi.type = 'highpass'; hi.frequency.value = 420; lo.type = 'lowpass'; lo.frequency.value = 3100; dirt.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.6)); g.gain.value = 0.85; hi.connect(lo).connect(dirt).connect(g).connect(this.voice); this.radioIn = hi;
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
  async load() {
    this.clips = {};
    const c = this.ctx, names = [...Object.entries(TAKES).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}-${i + 1}`)), ...ONE, ...LINES.map((l) => 'v-' + l)]; this.total = names.length;
    await Promise.all(names.map(async (n) => { try { const r = await fetch(new URL(`../../sounds/${n}.mp3`, import.meta.url), { cache: 'no-cache' }); if (r.ok) { const b = await c.decodeAudioData(await r.arrayBuffer()), d = DRIVE[n.replace(/-\d+$/, '')]; this.clips[n] = d ? shape(b, d) : b; } } catch { /* the synthesised sound stays in use */ } }));
    this.rotor();
  }
  rotor() { if (!this.clips?.rotor || this.hum) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.clips.rotor; s.loop = true; g.gain.value = this.calm ? 0 : 0.16; s.connect(g).connect(this.sfx); s.start(); this.hum = g; }
  // Five fixed directions shared by every sound, rather than a new one each time.
  at(pan) { const i = Math.round((pan + 1) * 2); this.pans ??= []; if (!this.pans[i]) { const p = this.pans[i] = this.ctx.createStereoPanner(); p.pan.value = i / 2 - 1; p.connect(this.sfx); } return this.pans[i]; }
  // Play a clip, or one of its takes at random. Returns false when it has not loaded.
  clip(name, vol, pan = 0, rate = 1) {
    const b = this.clips?.[TAKES[name] ? `${name}-${1 + Math.floor(Math.random() * TAKES[name])}` : name]; if (!b) return false;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate * (0.95 + Math.random() * 0.1); g.gain.value = vol; s.connect(g).connect(this.at(pan)); s.start(0, b.from ?? 0); return true;
  }
  // A blow to the chest: a deep note that falls away.
  thump(vol, pan = 0, high = 130, low = 38, len = 0.4) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(high, t); o.frequency.exponentialRampToValueAtTime(low, t + len * 0.7); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(this.at(pan)); o.start(t); o.stop(t + len); }
  // The autocannon. Shots are placed on an even beat by the sound clock, because frames are not evenly spaced. When the gun stops, its echo rolls away over the hills.
  gun() {
    const n = this.turn = ((this.turn ?? 0) + 1) % TAKES.cannon, b = this.clips?.[`cannon-${n + 1}`]; if (!b) return false; const c = this.ctx, now = c.currentTime, beat = 0.05, next = (this.gunAt ?? -9) + beat, t = next > now - 0.04 && next < now + 0.09 ? Math.max(next, now) : now + 0.012;
    this.gunAt = t; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = 0.94 + Math.random() * 0.05; g.gain.setValueAtTime(0.44, t); g.gain.exponentialRampToValueAtTime(0.02, t + 0.24); s.connect(g).connect(this.sfx); s.start(t, b.from ?? 0); s.stop(t + 0.25);
    clearTimeout(this.echo); this.echo = setTimeout(() => { if (this.on) { this.clip('cannon', 0.34, -0.5, 0.52); this.clip('blast', 0.1, 0.5, 0.6); } }, 130); return true;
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
    if (now >= this.quiet) { let t = now + 0.08; this.burst(5200, 0.07, 0.12, null); for (const b of this.queue.shift().all) { const s = c.createBufferSource(); s.buffer = b; s.connect(this.radioIn); s.start(t); (this.saying = (this.saying ?? []).filter((o) => o.until > now)).push({ s, until: t + b.duration }); t += b.duration; } this.quiet = t + 0.3; const u = this.under?.gain; if (u) { u.cancelScheduledValues(now); u.setTargetAtTime(0.55, now, 0.06); u.setTargetAtTime(1, t, 0.25); } }
    if (this.queue.length) this.timer = setTimeout(() => this.speak(), Math.max(50, (this.quiet - now) * 1000 + 20));
  }
  // Between missions: whoever is speaking stops too.
  hush() { clearTimeout(this.timer); clearTimeout(this.echo); this.queue = []; for (const { s } of this.saying ?? []) try { s.stop(); } catch { /* already over */ } this.saying = []; this.quiet = 0; const u = this.under?.gain; if (u) { u.cancelScheduledValues(0); u.value = 1; } }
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
    if (e.type === 'lob' && e.kind === 'launcher') { this.burst(520, 0.14, 0.35, pan); this.thump(0.3, pan, 210, 90, 0.12); }
    if (e.type === 'smoke') { this.burst(900, 0.12, 0.3, pan); this.burst(5200, 2.4, 0.2, pan); } // a pop, then the hiss
    if (e.type === 'crush' && this.gate('cr', 120)) this.burst(e.kind === 'fence' || e.kind === 'bush' ? 1500 : 480, 0.35, e.kind === 'fence' ? 0.18 : 0.4, pan);
    if (e.type === 'fire' && e.weapon === 'cannon' && this.gun()) return;
    if (e.type === 'fire' && e.weapon !== 'cannon') { this.thump(e.weapon === 'atgm' ? 0.9 : 0.7, 0, 150, 42, 0.35); this.clip('launch', 0.6, 0, e.weapon === 'atgm' ? 0.62 : 0.78); } // the bang of leaving the tube, then the motor
    if (e.type === 'fire' && !this.clip({ cannon: 'cannon', rockets: 'rocket', atgm: 'missile' }[e.weapon], 0.6, 0, e.weapon === 'atgm' ? 0.78 : 0.95)) e.weapon === 'cannon' ? this.burst(1300, 0.12, 0.5) : e.weapon === 'rockets' ? this.burst(3400, 0.4, 0.4) : this.burst(1700, 0.8, 0.55);
    // Impacts are heard a beat after they are seen, as they would be from altitude.
    if (e.type === 'impact' && e.weapon === 'cannon' && this.gate('ci', 85) && !this.clip('dirt', 0.26, pan, 0.9)) this.burst(700, 0.16, 0.3, pan);
    if (e.type === 'clang' && this.gate('cl', 65)) this.clip('clang', 0.4, pan, 0.9);
    if (e.type === 'glance' && this.gate('ric', 160)) this.clip('ric', 0.18, pan, 0.85 + Math.random() * 0.3); // they ring for a second and pile up, so they are kept well under the gun
    if (e.type === 'broke') { this.clip('breakdown', 0.8, pan, 0.92); this.clip('clang', 0.6, pan, 0.7); this.thump(0.5, pan); }
    if (e.type === 'impact' && e.weapon !== 'cannon') setTimeout(() => { const big = e.weapon === 'atgm'; this.thump(big ? 1 : 0.7, pan, big ? 110 : 140, big ? 30 : 42, big ? 0.8 : 0.45); if (this.clip(big ? 'big-blast' : 'blast', big ? 1 : 0.75, pan, e.weapon === 'shell' ? 1.1 : e.weapon === 'mortar' ? 0.82 : 0.95)) return; this.burst(300, 0.9, 1, pan); this.tone(e.weapon === 'atgm' ? 42 : 58, e.weapon === 'atgm' ? 1 : 0.5, 0.9, pan); }, 160);
    if (e.type === 'tracer' && e.gun === 'mini') { if (this.gate('mini', 62) && !this.clip('mg', 0.3, pan, 1.2)) this.burst(2600, 0.04, 0.08, pan); }
    else if (e.type === 'tracer' && e.side === 'armour') { this.clip('tank', 0.7, pan, 0.9); this.thump(0.5, pan); }
    else if (e.type === 'tracer' && this.gate('tr' + (e.gun ?? e.side === 'squad'), e.gun === 'saw' ? 95 : 170) && !this.clip(e.gun === 'saw' || e.side === 'soft' ? 'mg' : 'rifle', e.gun === 'saw' ? 0.3 : e.side === 'soft' ? 0.34 : e.side === 'squad' ? 0.24 : 0.17, pan, e.side === 'soft' ? 0.72 : e.side === 'soldier' ? 0.86 : 1)) this.burst(3200, 0.04, 0.06, pan);
    if (e.type === 'rpg') { this.clip('launch', 0.55, pan); this.clip('rocket', 0.25, pan, 1.1); }
    if (e.type === 'detonate') { this.thump(1, 0, 100, 28, 1); this.clip('big-blast', 1, 0, 0.9); setTimeout(() => this.clip('wreck', 0.9, 0, 0.9), 350); setTimeout(() => this.clip('clang', 0.5, 0, 0.5), 1700); } // the last one is the antenna coming down
    if (e.type === 'incoming' && !this.clip('mortar', 0.4, pan)) { const c = this.ctx; if (c) { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(420, t + 1.4); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.09, t + 1.2); g.gain.linearRampToValueAtTime(0.001, t + 1.45); o.connect(g).connect(this.sfx); o.start(t); o.stop(t + 1.5); } }
    if (e.type === 'kill' && e.kind !== 'soldier') setTimeout(() => { this.clip('wreck', 0.9, pan, e.kind === 'armour' ? 0.85 : 1); this.thump(0.7, pan, 120, 34, 0.6); }, e.hulk ? 0 : 160);
    if (e.type === 'panic' && this.gate('shout', 2600)) setTimeout(() => this.clip('shout', 0.28, pan), 250);
    if (e.type === 'dry') this.tone(180, 0.08, 0.25);
    if (e.type === 'ready') this.tone(720, 0.1, 0.2);
    if (e.type === 'ricochet' && this.gate('cl', 65)) this.clip('clang', 0.3, pan, 1.1); // no use against armour
    if (e.type === 'contact') { this.tone(e.kind === 'armour' ? 150 : e.kind === 'soft' ? 260 : 430, 0.35, 0.4, pan); setTimeout(() => this.tone(e.kind === 'armour' ? 150 : 430, 0.3, 0.35, pan), 220); }
  }
}
