// Time between frames, by the real clock. The timestamps that come with AR frames cannot be relied on to advance
// at the rate of real time, and when they lag the whole game runs in slow motion without any sign of it.
// Callbacks arrive unevenly, so each step is an average, nudged so that the total always matches the real clock.
export class Clock {
  constructor(now = () => performance.now()) { this.now = now; this.last = null; this.even = 0; this.owed = 0; this.raw = 0; this.stamps = 0; this.real = 0; this.stamp = null; }
  // stamp: the time that came with the frame, kept only to report how far it strays.
  tick(stamp = null) {
    const t = this.now(); if (this.last === null) { this.last = t; this.stamp = stamp; return 0; }
    const raw = this.raw = (t - this.last) / 1000; this.last = t; if (stamp !== null && this.stamp !== null) { this.stamps += (stamp - this.stamp) / 1000; this.real += raw; } this.stamp = stamp;
    if (raw > 0.25) { this.even = 0; this.owed = 0; return 0.1; } // the app was away; do not try to catch up
    this.even = this.even ? this.even + (raw - this.even) * 0.1 : raw; this.owed += raw; const dt = Math.max(0, Math.min(this.owed + 0.004, this.even + (this.owed - this.even) * 0.2)); this.owed -= dt; return dt;
  }
}
