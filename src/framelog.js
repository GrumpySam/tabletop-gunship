export class FrameLog {
  reset() { this.all = []; this.fight = []; this.cached = null; }
  constructor() { this.reset(); }
  add(dt, enemies) { if (dt <= 0) return; if (this.all.length > 40000) this.all.splice(0, 20000); this.all.push(dt); if (enemies >= 10) this.fight.push(dt); }
  // Prefers frames from heavy fighting, when there are enough of them to mean something.
  summary() {
    const src = this.fight.length > 120 ? this.fight : this.all; if (src.length < 30) return null;
    if (this.cached && performance.now() - this.cachedAt < 500) return this.cached;
    const s = src.slice(-6000).sort((a, b) => a - b), at = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    this.cachedAt = performance.now();
    return (this.cached = { frames: src.length, medianFps: Math.round(1 / at(0.5)), p95ms: Math.round(at(0.95) * 1000), slow: Math.round(100 * s.filter((d) => d > 0.0345).length / s.length) });
  }
}
