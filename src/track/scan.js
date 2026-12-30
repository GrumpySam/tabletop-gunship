// Before marking: has the phone seen enough of the room to know where it is and how high the surface is?
// It wants to look in several directions, move a little (depth comes from moving) and get the same height again and again.
const VIEWS = 8, SPOTS = 14, MOVE = 0.35, STEADY = 15, SAME = 0.02;
export const middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
export class Scan {
  constructor() { this.views = new Set(); this.spots = new Set(); this.heights = []; this.moved = 0; this.from = null; this.done = false; }
  // eye: the phone. fwd: where it looks. point: where that meets a surface, or null. All in metres.
  add(eye, fwd, point) {
    if (this.done) return true;
    if (this.from) { const d = Math.hypot(eye.x - this.from.x, eye.y - this.from.y, eye.z - this.from.z); if (d > 0.04) { if (d < 0.5) this.moved += d; this.from = { x: eye.x, y: eye.y, z: eye.z }; } } else this.from = { x: eye.x, y: eye.y, z: eye.z };
    if (Math.abs(fwd.y) < 0.95) this.views.add(`${Math.floor(Math.atan2(fwd.x, fwd.z) / (Math.PI / 9))},${fwd.y < -0.5 ? 0 : 1}`);
    if (point) { this.spots.add(`${Math.floor(point.x / 0.15)},${Math.floor(point.z / 0.15)}`); this.heights.push(point.y); if (this.heights.length > STEADY) this.heights.shift(); }
    this.steady = this.heights.length >= STEADY && Math.max(...this.heights) - Math.min(...this.heights) < SAME;
    return this.done = this.views.size >= VIEWS && this.spots.size >= SPOTS && this.moved >= MOVE && this.steady;
  }
  get part() { return (Math.min(1, this.views.size / VIEWS) + Math.min(1, this.spots.size / SPOTS) + Math.min(1, this.moved / MOVE) + (this.steady ? 1 : 0)) / 4; }
  get tip() {
    return !this.spots.size ? 'Scan the room: point at the floor or table and move the phone slowly.' : this.views.size < VIEWS ? 'Look slowly left and right, so the phone learns the room around you.' : this.moved < MOVE ? 'Take a small step sideways while looking at the surface.' : this.spots.size < SPOTS ? 'Sweep over the whole area you want to play on.' : 'Hold on the surface for a moment.';
  }
}
