// The eleven weapons as simple shapes, and how they lie on the hangar floor: missiles nearest the nose, then rockets, then rounds, each layer in a V.
import * as T from '../../vendor/three.module.js';
export const LAYERS = { missile: ['m129', 'm114', 'm179'], rocket: ['r57', 'r68', 'r70', 'r70f', 'r80'], gun: ['g25', 'g20', 'g30'] };
// Puts shapes with their colours into one shape, so that each weapon is drawn in one go. parts: [geometry, colour]
export function merge(parts) {
  const P = [], N = [], C = [], c = new T.Color();
  for (const [geo, colour] of parts) { const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count; c.set(colour); for (const v of g.attributes.position.array) P.push(v); for (const v of g.attributes.normal.array) N.push(v); for (let i = 0; i < n; i++) C.push(c.r, c.g, c.b); }
  const g = new T.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(k, new T.Float32BufferAttribute(a, 3)); return g;
}
const BRASS = 0xb58a3c, OLIVE = 0x57624a, WHITE = 0xc9cfd0, NAVY = 0x2b5c96, RUST = 0x8f3b2a, RED = 0xa33a2a, GOLD = 0xe0a92f, DARK = 0x1c2126, STEEL = 0x5a636a, GLASS = 0x0a1218;
const tube = (r0, r1, l, z, n) => new T.CylinderGeometry(r1, r0, l, n).rotateX(Math.PI / 2).translate(0, 0, z);
const fins = (r, z, len, wide, c) => Array.from({ length: 4 }, (_, i) => { const a = i * Math.PI / 2 + Math.PI / 4; return [new T.BoxGeometry(wide, 0.014, len).rotateZ(a).translate(Math.cos(a) * (r + wide / 2), Math.sin(a) * (r + wide / 2), z), c]; });
const cartridge = (r, l, tip) => ({ r, l, parts: [[tube(r, r, l * 0.6, -l * 0.2, 8), BRASS], [tube(r * 0.84, r * 0.84, l * 0.12, l * 0.15, 8), BRASS], [tube(r * 0.8, r * 0.2, l * 0.3, l * 0.35, 8), tip]] });
const rocket = (r, l, body, tip, band, nose = 2.8, sharp = 0.2) => ({ r: r * 1.15, l: l + r * nose, parts: [[tube(r, r, l, 0, 12), body], ...fins(r, -l / 2 + 0.1, 0.2, r * 0.9, body), [tube(r, r * sharp, r * nose, l / 2 + r * nose / 2, 12), tip], [tube(r * 1.04, r * 1.04, 0.06, l * 0.32, 12), band], [tube(r * 1.04, r * 1.04, 0.03, l * 0.1, 12), band]] });
const missile = (r, l, body, tip, nose, sharp, rods) => ({ r: r * 1.5, l: l + r * nose, parts: [[tube(r, r, l, 0, 18), body], ...fins(r, -l / 2 + 0.14, 0.3, r * 1.1, body), ...fins(r, l * 0.1, 0.34, r * 0.8, body), [tube(r, r * sharp, r * nose, l / 2 + r * nose / 2, 18), tip], [tube(r * 1.03, r * 1.03, 0.07, l * 0.36, 18), GOLD],
  ...(rods ? Array.from({ length: 16 }, (_, i) => { const a = i * Math.PI / 8; return [tube(0.03, 0.03, 0.55, l * 0.26, 5).translate(Math.cos(a) * r * 1.03, Math.sin(a) * r * 1.03, 0), STEEL]; }) : [])] });
export const shapes = () => ({ g20: cartridge(0.042, 0.46, WHITE), g25: cartridge(0.054, 0.56, RUST), g30: cartridge(0.068, 0.7, NAVY),
  r57: rocket(0.062, 0.95, WHITE, OLIVE, GOLD), r68: rocket(0.078, 1.1, OLIVE, WHITE, GOLD), r70: rocket(0.088, 1.25, NAVY, WHITE, GOLD), r70f: rocket(0.088, 1.25, WHITE, RED, RED), r80: rocket(0.092, 1.15, DARK, STEEL, GOLD, 5.5, 0.06),
  m114: missile(0.15, 1.35, OLIVE, GLASS, 1, 0.55), m129: missile(0.165, 1.5, NAVY, GLASS, 1.3, 0.5), m179: missile(0.2, 1.6, DARK, STEEL, 1.6, 0.2, true) });

// apex: how far in front of the hangar's middle the point of the V is. rows: rows of rounds; the outer two guns have one less, so the names behind them stay readable.
const V = { missile: { apex: 2.98, depth: 1.05, half: 4, gap: 0.5, many: 3 }, rocket: { apex: 6.32, depth: 1.35, half: 5.2, gap: 0.34 }, gun: { apex: 9.52, depth: 1, half: 3.9, gap: 0.34, rows: { g20: 3, g25: 2, g30: 2 } } };
// For each weapon: where each piece lies, the patch of floor it covers, and the line its name stands on.
export function spread(kinds) {
  const out = {};
  for (const [slot, ids] of Object.entries(LAYERS)) {
    const L = V[slot], reach = Math.max(...ids.map((id) => kinds[id].l / 2)) + 0.12, line = (x) => L.apex - Math.abs(x) / L.half * L.depth;
    ids.forEach((id, i) => {
      const K = kinds[id], wide = 2 * L.half / ids.length, a = -L.half + i * wide + L.gap / 2, b = a + wide - L.gap, n = L.many ?? Math.floor((b - a) / (K.r * 2.3)), rows = L.rows?.[id] ?? 1, step = K.l * 1.06, front = K.l / 2 + 0.12, back = (rows - 1) * step + K.l / 2 + 0.1, mid = (a + b) / 2, on = Math.abs(mid) < 0.3;
      const spots = []; for (let r = 0; r < rows; r++) for (let j = 0; j < n; j++) { const x = a + (j + 0.5) / n * (b - a); spots.push([x, line(x) - r * step]); }
      const xs = a < 0 && b > 0 ? [a, 0, b] : [a, b], patch = [...xs.map((x) => [x, line(x) + front]), ...xs.slice().reverse().map((x) => [x, line(x) - back])];
      out[id] = { slot, spots, patch, mid, z: line(mid), room: wide - 0.1, base: (x) => (on ? L.apex : line(x)) + reach + 0.1 };
    });
  }
  return out;
}
// How far a point is from a shape on the screen: 0 inside it.
export function away(shape, x, y) {
  let inside = false, d = Infinity;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[j], [bx, by] = shape[i], ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)));
    if ((by > y) !== (ay > y) && x < (ax - bx) * (y - by) / (ay - by) + bx) inside = !inside; d = Math.min(d, Math.hypot(x - ax - ux * t, y - ay - uy * t));
  }
  return inside ? 0 : d;
}
