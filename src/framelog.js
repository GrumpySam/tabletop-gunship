export class FrameLog {
  reset() { this.all = []; this.fight = []; this.cached = null; this.parts = {}; this.notes = []; }
  constructor() { this.reset(); }
  add(dt, enemies) { if (dt <= 0) return; if (this.all.length > 40000) this.all.splice(0, 20000); this.all.push(dt); if (enemies >= 10) this.fight.push(dt); }
  // What each part of the mission cost. logic and draw: milliseconds of processor time in our own code; the rest of a frame is the graphics chip or waiting.
  part(name, dt, logic, draw, enemies) { if (dt <= 0) return; const p = (this.parts[name] ??= { t: [], logic: 0, draw: 0, enemies: 0 }); if (p.t.length < 20000) p.t.push(dt); p.logic += logic; p.draw += draw; p.n = (p.n ?? 0) + 1; p.enemies = Math.max(p.enemies, enemies); }
  note(text) { this.notes.push(text); }
  // Plain text to send to whoever is tuning the game. facts: [[label, value]]
  report(facts) {
    const lines = ['Tabletop Gunship performance report', ...facts.map(([a, b]) => `${a}: ${b}`), '', 'Part of mission: typical fps | slowest 5% | frames over 34 ms | logic ms | draw ms | most enemies'];
    for (const [name, p] of Object.entries(this.parts)) { const s = [...p.t].sort((a, b) => a - b), at = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))]; lines.push(`${name}: ${Math.round(1 / at(0.5))} | ${Math.round(at(0.95) * 1000)} ms | ${Math.round(100 * s.filter((d) => d > 0.0345).length / s.length)}% | ${(p.logic / p.n).toFixed(1)} | ${(p.draw / p.n).toFixed(1)} | ${p.enemies}`); }
    lines.push('', `Quality changes: ${this.notes.join(', ') || 'none'}`); return lines.join('\n');
  }
  // Prefers frames from heavy fighting, when there are enough of them to mean something.
  summary() {
    const src = this.fight.length > 120 ? this.fight : this.all; if (src.length < 30) return null;
    if (this.cached && performance.now() - this.cachedAt < 500) return this.cached;
    const s = src.slice(-6000).sort((a, b) => a - b), at = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    this.cachedAt = performance.now();
    return (this.cached = { frames: src.length, medianFps: Math.round(1 / at(0.5)), p95ms: Math.round(at(0.95) * 1000), slow: Math.round(100 * s.filter((d) => d > 0.0345).length / s.length) });
  }
}
