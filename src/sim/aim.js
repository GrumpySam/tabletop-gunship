// Turns the phone's pointing direction into the direction rounds travel.
const len = (v) => Math.hypot(v.x, v.y, v.z);
const norm = (v) => { const l = len(v) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };

export class Aimer {
  constructor(mode, tuning) { this.mode = mode; this.t = tuning.aim; this.s = null; }
  // targets: [{x, y, z}] in the same space as origin.
  // zoom: a magnified sight needs less help, so the assist narrows with it.
  process(o, d, dt, targets, zoom = 1, share = 1) {
    if (this.mode === 'smooth') {
      if (!this.s) this.s = { ...d };
      const k = 1 - Math.exp(-dt / this.t.smoothTau);
      this.s = norm({ x: this.s.x + (d.x - this.s.x) * k, y: this.s.y + (d.y - this.s.y) * k, z: this.s.z + (d.z - this.s.z) * k });
      return this.s;
    }
    if (this.mode === 'assist') {
      let best = null, bestDot = Math.cos((this.t.assistDeg * share / Math.sqrt(zoom) * Math.PI) / 180);
      for (const t of targets) {
        const v = norm({ x: t.x - o.x, y: t.y - o.y, z: t.z - o.z });
        const dot = v.x * d.x + v.y * d.y + v.z * d.z;
        if (dot > bestDot) { bestDot = dot; best = v; }
      }
      if (best) return best;
    }
    return d;
  }
}
