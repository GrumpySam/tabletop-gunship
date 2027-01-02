// A market district in an East African port: narrow lanes, flat roofs, stalls everywhere. A friendly helicopter has come down in the square at the origin.
// The squad gets to its crew and brings them to a convoy, which cannot leave the two wide avenues.
import { ground, lines, land, keep, row } from './ground.js'; import { curve } from './shapes.js';
const PATH = lines({
  avenueWest: [[-176, -318], [-176, -160], [-176, 0], [-176, 160], [-176, 318]], avenueNorth: [[-400, -172], [-200, -172], [0, -172], [200, -172], [400, -172]],
  market: [[-176, 26], [-130, 30], [-92, 20], [-56, 26], [-24, 18], [0, 12]], east: [[0, 12], [34, 20], [72, 10], [116, 20], [170, 12], [240, 20], [400, 14]], south: [[0, 12], [6, 46], [-4, 86], [8, 128], [0, 180], [10, 250], [0, 318]], north: [[0, -12], [-8, -46], [4, -86], [-4, -128], [0, -172]],
  cross: [[-176, 100], [-120, 94], [-60, 104], [0, 92], [64, 100], [130, 92], [200, 104], [400, 98]], lane: [[-176, -78], [-116, -84], [-60, -74], [0, -84], [60, -76], [124, -86], [190, -78], [400, -84]], outer: [[116, -172], [124, -86], [118, 20], [130, 92], [122, 200], [126, 318]], inner: [[-92, 20], [-96, -30], [-88, -80], [-94, -172]],
});
const IN = [
  { to: [206, 52], from: [420, 230], way: [[194, 42], [176, 24], [150, 15], [116, 20], [92, 14], [66, 11], [36, 19], [14, 14], [4, 9]] },
  { to: [40, 204], from: [210, 420], way: [[29, 192], [14, 176], [4, 156], [7, 128], [0, 104], [-3, 84], [5, 56], [5, 34], [2, 15]] },
];
const OUT = [
  { exfil: { kind: 'convoy', from: [-176, 250], by: [-176, 140], to: [-176, 26], away: [-176, -330] }, way: [[-8, 11], [-24, 18], [-56, 25], [-92, 20], [-130, 29], [-150, 29], [-163, 27]] },
  { exfil: { kind: 'convoy', from: [224, -172], by: [110, -172], to: [-4, -172], away: [-400, -172] }, way: [[-2, -12], [-8, -46], [-2, -66], [4, -86], [0, -108], [-4, -128], [-3, -146], [-4, -159]] },
];
const build = (i, o) => ({
  land: 'market', light: true, goal: 'crew', heat: 1.45, calm: 0.85, rescue: 3, take: 30, sides: [i, o], spare: [...IN.map((q) => q.to), ...OUT.map((q) => q.exfil.to)], insert: { kind: 'helicopter', from: IN[i].from, to: IN[i].to }, exfil: OUT[o].exfil,
  route1: curve([...IN[i].way, [0, 0]]), route2: curve([[0, 0], ...OUT[o].way]),
});
function make() {
  const G = ground({ base: 3, hills: 1.3, flat: [[0, 0, 30, 70]] });
  return land({ name: 'market', ...G, ROAD: 7, ROADS: Object.values(PATH), OBJECTIVE: { x: 9.5, z: -6, yaw: 0.5, stand: [5.4, -3.2], door: [7.2, -4.4] }, lay });
}
function lay(kit) {
  const { rng, m, props, solid, put, building, solidShape, toWorld, nearRoute, footprint, land: reg, roadDist } = kit, set = (kind, x, z, yaw = 0, k = 1.2, more = {}) => { const p = { kind, x, z, yaw, k, ...more }; props.push(p); reg.add(footprint(p)); };
  // The square, with what the crash has knocked over.
  set('wreck', 9.5, -6, 0.5, 1.25); solid.push([9.5, -6, 3], [7, -11, 3], [12, -1, 3]);
  for (const [kind, x, z, yaw, k] of [['crates', -9, -9, 0.5, 1.2], ['sandbags', -13, 2, 1.6, 1.2], ['car', -15, -14, 0.9, 1.3], ['stall', -12, 9, 0.2, 1.15], ['stall', 14, 15.5, 2.6, 1.15], ['stall', -19, -5, 1.5, 1.15], ['lowwall', 2, -17, 1.57, 1.2], ['lowwall', 18, 5, 0.3, 1.2], ['crates', 20, -14, 1.3, 1.2], ['well', -8, 17, 0, 1.1], ['car', 21, 11, 2.2, 1.3], ['palm', -20, 15, 0, 1.1]]) set(kind, x, z, yaw, k);
  keep(kit, [m.route1, m.route2], 2.5);
  { const b = solidShape('hall', 'mosque', -42, -16, Math.PI / 2, 1.1), [x, z] = toWorld(b, 8.9 * 1.1, 3.3 * 1.1); reg.add(footprint({ kind: 'mosque', x: -42, z: -16, yaw: Math.PI / 2, k: 1.1 })); solidShape('minaret', null, x, z, Math.PI / 2, 1.1).base = b.base; }
  const OLD = [['shop', 12.4, 11.4, 1], ['adobe1', 11.1, 8.5, 1.2], ['adobe2', 12, 8.5, 1.2], ['husk', 15.4, 11.4, 1], ['shop', 12.4, 11.4, 1.05], ['adobe3', 13.1, 6.9, 1.15]], TALL = [['flat', 16.4, 14, 1], ['husk', 15.4, 11.4, 1.05], ['shop', 12.4, 11.4, 1.05], ['flat', 16.4, 14, 0.95]];
  // Stalls and carts in front of the houses, close together in the market itself.
  const front = (busy) => (b, o) => { for (let i = 0; i < 3; i++) { if (rng.next() > busy) continue; const a = (i - 1) * 0.31 * o.w, v = o.set - 1.6, x = o.x + o.ux * a + o.nx * v, z = o.z + o.uz * a + o.nz * v, what = rng.next(); put({ kind: what < 0.68 ? 'stall' : what < 0.8 ? 'crates' : what < 0.9 ? 'car' : 'lowwall', x, z, k: what > 0.8 && what < 0.9 ? 1.25 : 1.05, yaw: Math.atan2(-o.nx, -o.nz) + (what > 0.8 ? Math.PI / 2 : 0), tint: rng.int(0, 5) }, { road: 0, gap: 0.2 }); } };
  for (const [key, kinds, set2, busy] of [['avenueWest', TALL, 11, 0.3], ['avenueNorth', TALL, 11, 0.3], ['market', OLD, 7.2, 0.95], ['east', OLD, 7.2, 0.9], ['south', OLD, 7.2, 0.85], ['north', OLD, 7.2, 0.85], ['cross', OLD, 7.4, 0.5], ['lane', OLD, 7.4, 0.5], ['outer', TALL, 8, 0.4], ['inner', OLD, 7.4, 0.5]]) for (const s of [-1, 1]) row(kit, PATH[key], s, kinds, { set: set2, gap: [0.6, 3.4], skip: 0.07, then: front(busy) });
  // Behind the fronts: a maze of low houses and yards.
  for (let gx = -392; gx < 392; gx += 15) for (let gz = -314; gz < 314; gz += 15) {
    const x = gx + rng.range(-2.5, 2.5), z = gz + rng.range(-2.5, 2.5), p = rng.next(), yaw = Math.round(rng.range(0, 4)) * Math.PI / 2 + rng.range(-0.2, 0.2); if (Math.hypot(x, z) < 30) continue;
    if (p < 0.6 && building(['adobe1', 'adobe2', 'adobe3', 'adobe1'][rng.int(0, 3)], x, z, yaw, { road: 1, gap: 2.2, k: 1.1 })) continue; if (nearRoute(x, z, 4) || roadDist(x, z) < 5) continue;
    put({ kind: ['palm', 'acacia', 'crates', 'lowwall', 'scrub', 'lowwall', 'car'][rng.int(0, 6)], x, z, k: rng.range(0.95, 1.25), yaw }, { gap: 0.5 });
  }
  // Burning tyres and overturned cars across the lanes.
  for (const key of ['market', 'east', 'south', 'north', 'cross', 'lane', 'outer', 'inner']) PATH[key].forEach(([x, z], k, r) => { if (k % 6 !== 3 || !r[k + 1] || Math.hypot(x, z) < 26 || rng.next() < 0.4) return; const s = rng.next() < 0.5 ? -1 : 1, l = Math.hypot(r[k + 1][0] - x, r[k + 1][1] - z), ux = (r[k + 1][0] - x) / l, uz = (r[k + 1][1] - z) / l, v = rng.range(2.2, 3) * s; put({ kind: ['car', 'crates', 'sandbags'][rng.int(0, 2)], x: x - uz * v, z: z + ux * v, yaw: Math.atan2(ux, uz) + rng.range(-0.9, 0.9), k: 1.2, bar: true }, { road: -99, gap: 0.2 }); });
}
export const MARKET = { build, ways: { in: ['East lots', 'South field'], out: ['West avenue', 'North avenue'] }, make };
