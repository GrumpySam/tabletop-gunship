// Compass directions on the battlefield. North is -z, the far side of the play area from where it was marked.
export const POINTS = [['n', 'north'], ['ne', 'north-east'], ['e', 'east'], ['se', 'south-east'], ['s', 'south'], ['sw', 'south-west'], ['w', 'west'], ['nw', 'north-west']];
export const bearing = (dx, dz) => Math.atan2(dx, -dz); // clockwise from north
export const point = (dx, dz) => (Math.round(bearing(dx, dz) / (Math.PI / 4)) + 8) % 8;
// Which way is up in the picture. Works when looking straight down too, where the forward direction says nothing.
export const facing = (fwd, up) => bearing(fwd.x + up.x, fwd.z + up.z);
const NS = 'http://www.w3.org/2000/svg', el = (tag, at, text) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (text) e.textContent = text; return e; };
// The small dial in the corner. It turns with the phone; a wedge lights up where a vehicle is coming from.
export class Dial {
  constructor(box) {
    this.svg = el('svg', { viewBox: '-50 -50 100 100', 'aria-hidden': 'true' }); this.turn = el('g', {}); this.svg.append(el('circle', { r: 47, class: 'face' }), this.turn, el('path', { d: 'M0 -7 L5 6 L0 3 L-5 6 Z', class: 'you' })); this.until = POINTS.map(() => 0);
    const at = (r, a) => `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`, H = Math.PI / 8 - 0.03;
    this.wedges = POINTS.map((_, i) => { const a = i * Math.PI / 4, p = el('path', { d: `M${at(14, a - H)} L${at(46, a - H)} A46 46 0 0 1 ${at(46, a + H)} L${at(14, a + H)} Z`, class: 'wedge' }); this.turn.append(p); return p; });
    this.letters = ['N', 'E', 'S', 'W'].map((t, i) => { const e = el('text', { x: 0, y: 0, class: i ? '' : 'north' }, t); this.turn.append(e); return e; }); box.replaceChildren(this.svg);
  }
  call(i, time, secs = 10) { this.until[i] = time + secs; }
  clear() { this.until.fill(0); }
  update(angle, time) {
    this.until.forEach((u, i) => { const on = u > time; if (on !== this.wedges[i].on) { this.wedges[i].on = on; this.wedges[i].classList.toggle('on', on); } });
    const deg = Math.round(angle * 180 / Math.PI / 2) * 2; if (deg === this.deg) return; this.deg = deg; this.turn.setAttribute('transform', `rotate(${-deg})`);
    this.letters.forEach((e, i) => { const a = i * Math.PI / 2; e.setAttribute('transform', `translate(${Math.sin(a) * 34} ${-Math.cos(a) * 34}) rotate(${deg})`); }); // letters stay upright
  }
}
