// Synthesised placeholder sound. Threat sounds are panned to where the threat is relative to the camera.
export class Audio {
  constructor() { this.last = {}; }
  start() {
    if (!this.ctx) { const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return; this.ctx = new C(); const n = this.ctx.sampleRate; this.noise = this.ctx.createBuffer(1, n, n); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; this.out = this.ctx.createGain(); this.out.gain.value = 0.5; this.out.connect(this.ctx.destination); }
    this.ctx.resume();
  }
  stop() { this.ctx?.suspend(); }
  gate(k, ms) { const t = performance.now(); if (t - (this.last[k] ?? -1e9) < ms) return false; this.last[k] = t; return true; }
  burst(freq, len, vol, pan = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.2), t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); p.pan.value = pan;
    s.connect(f).connect(g).connect(p).connect(this.out); s.start(t, Math.random() * 0.5, len);
  }
  tone(freq, len, vol, pan = 0) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = 'triangle'; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); p.pan.value = pan; o.connect(g).connect(p).connect(this.out); o.start(t); o.stop(t + len); }
  radio() { if (!this.gate('radio', 250)) return; this.burst(5200, 0.07, 0.12); setTimeout(() => this.burst(4200, 0.05, 0.08), 110); }
  event(e, pan) {
    if (e.type === 'fire') e.weapon === 'cannon' ? this.burst(1300, 0.12, 0.5) : e.weapon === 'rockets' ? this.burst(3400, 0.4, 0.4) : this.burst(1700, 0.8, 0.55);
    // Impacts are heard a beat after they are seen, as they would be from altitude.
    if (e.type === 'impact' && e.weapon === 'cannon' && this.gate('ci', 90)) this.burst(700, 0.16, 0.3, pan);
    if (e.type === 'impact' && e.weapon !== 'cannon') setTimeout(() => { this.burst(300, 0.9, 1, pan); this.tone(e.weapon === 'atgm' ? 42 : 58, e.weapon === 'atgm' ? 1 : 0.5, 0.9, pan); }, 160);
    if (e.type === 'tracer' && this.gate('tr' + e.side, 80)) this.burst(3200, 0.04, 0.06, pan);
    if (e.type === 'dry') this.tone(180, 0.08, 0.25);
    if (e.type === 'ready') this.tone(720, 0.1, 0.2);
    if (e.type === 'ricochet' && this.gate('ric', 140)) this.tone(1900, 0.09, 0.12, pan);
    if (e.type === 'contact') { this.tone(e.kind === 'armour' ? 150 : e.kind === 'soft' ? 260 : 430, 0.35, 0.4, pan); setTimeout(() => this.tone(e.kind === 'armour' ? 150 : 430, 0.3, 0.35, pan), 220); }
  }
}
