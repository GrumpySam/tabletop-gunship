// Picks how sharp the gunsight picture is, from how long frames really take on this device.
// Fewer pixels only helps when the graphics chip is the slow part. Some phones hold AR to 30 frames a second
// whatever is drawn, so if the lower settings change nothing, the picture goes back to where it started.
export const LEVELS = [{ px: 1440, samples: 2, puffs: 900 }, { px: 1152, samples: 2, puffs: 700 }, { px: 960, samples: 2, puffs: 520 }, { px: 768, samples: 2, puffs: 380 }, { px: 600, samples: 0, puffs: 260 }];
const WINDOW = 1.2, SLOW = 1 / 48;
export class Quality {
  constructor(phone, fixed = null) { this.auto = fixed === null; this.start = this.level = fixed ?? (phone ? 2 : 0); this.level = this.start = Math.max(0, Math.min(LEVELS.length - 1, this.start)); this.reset(); this.first = null; this.done = false; }
  get now() { return LEVELS[this.level]; }
  reset() { this.times = []; this.sum = 0; this.skip = 0.4; }
  // Call once per frame of play. Returns true when the level has just changed.
  add(dt) {
    if (!this.auto || this.done || dt <= 0) return false;
    if (this.skip > 0) { this.skip -= dt; return false; } // let the change settle first
    this.times.push(dt); this.sum += dt; if (this.sum < WINDOW || this.times.length < 12) return false;
    const mid = this.times.sort((a, b) => a - b)[this.times.length >> 1]; this.reset();
    if (mid <= SLOW) { this.first = null; this.start = this.level; return false; }
    this.first ??= mid;
    if (this.level < LEVELS.length - 1) { this.level++; return true; }
    this.done = true; if (mid > this.first * 0.88 && this.level !== this.start) { this.level = this.start; return true; } return false;
  }
}
