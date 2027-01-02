// An oil field in the desert: wells with their towers, nodding pumps, two tank farms and a small refinery, joined by pipes. Workers are held hostage in the control
// building at the origin. Around the tanks, the wells and the refinery a heavy weapon would set off a disaster: those places are HOT.
import { ground, lines, land, keep } from './ground.js'; import { noise, curve } from './shapes.js';
const PATH = lines({
  main: [[-400, 44], [-300, 52], [-200, 40], [-110, 46], [0, 40], [110, 48], [210, 36], [300, 44], [400, 30]], gate: [[0, 40.5], [0, 26], [0, 12]], back: [[0, -12], [0, -40], [4, -72]],
  north: [[-400, -96], [-270, -84], [-150, -92], [-60, -76], [4, -72], [90, -82], [190, -72], [290, -90], [400, -78]], south: [[14, 42], [22, 90], [12, 140], [26, 210], [20, 318]], west: [[-206, 41], [-214, -20], [-204, -86]], east: [[214, 36], [206, -20], [214, -75]], far: [[-60, -76], [-74, -140], [-66, -220], [-80, -318]],
});
// name: what the warning calls it. kind: what stands there.
export const HOT = [
  { x: -62, z: 2, r: 27, kind: 'tanks' }, { x: 66, z: -28, r: 27, kind: 'tanks' }, { x: 60, z: 82, r: 17, kind: 'plant' }, { x: -44, z: -112, r: 17, kind: 'plant' },
  { x: -126, z: 78, r: 11, kind: 'well' }, { x: -166, z: 4, r: 11, kind: 'well' }, { x: -18, z: 88, r: 11, kind: 'well' }, { x: 54, z: 158, r: 11, kind: 'well' }, { x: 134, z: 6, r: 11, kind: 'well' }, { x: 168, z: -112, r: 11, kind: 'well' }, { x: 50, z: -124, r: 11, kind: 'well' }, { x: -112, z: -170, r: 11, kind: 'well' }, { x: -126, z: -40, r: 11, kind: 'well' }, { x: 152, z: 88, r: 11, kind: 'well' },
];
const IN = [
  { to: [-222, 66], from: [-420, 240], way: [[-207, 62], [-184, 48], [-150, 42], [-112, 45], [-76, 45], [-40, 42], [-14, 36], [-2, 22]] },
  { to: [-8, 212], from: [-170, 420], way: [[3, 200], [16, 180], [14, 150], [16, 118], [20, 90], [15, 60], [4, 36], [0, 20]] },
];
const OUT = [
  { to: [-66, -226], from: [-250, -420], way: [[0, -20], [1, -46], [-4, -72], [-34, -78], [-62, -86], [-74, -120], [-73, -160], [-68, -192], [-67, -211]] },
  { to: [226, -52], from: [440, -230], way: [[0, -20], [1, -46], [12, -74], [50, -79], [92, -82], [134, -78], [172, -73], [200, -66], [212, -59]] },
];
const build = (i, o) => ({
  land: 'oilfield', light: true, goal: 'workers', heat: 0.9, calm: 1.4, rescue: 4, sides: [i, o], spare: [...IN, ...OUT].map((q) => q.to), insert: { kind: 'helicopter', from: IN[i].from, to: IN[i].to }, exfil: { kind: 'helicopter', from: OUT[o].from, to: OUT[o].to },
  route1: curve([...IN[i].way, [0, 0]]), route2: curve([[0, 0], ...OUT[o].way]), garrison: [[-8, 13], [8, 14], [-15, -6], [7, -16], [-5, -17], [24, 2]],
});
function make() {
  const G = ground({ base: 4, hills: 5, flat: [[0, 0, 34, 80], ...HOT.map((h) => [h.x, h.z, h.r, h.r + 34]), ...[...IN, ...OUT].map((q) => [q.to[0], q.to[1], 16, 50])] });
  return land({ name: 'oilfield', ...G, ROAD: 7, ROADS: Object.values(PATH), hot: HOT, OBJECTIVE: { x: 11, z: 0, yaw: -Math.PI / 2, stand: [7.6, 0] }, lay });
}
function lay(kit) {
  const { rng, m, props, solid, put, building, solidShape, nearRoute, clearOf, footprint, land: reg, along, measure, roadDist } = kit, shape = (kind, x, z, yaw, k) => { solidShape(kind, kind, x, z, yaw, k); reg.add(footprint({ kind, x, z, yaw, k })); }, set = (kind, x, z, yaw = 0, k = 1.2, more = {}) => { const p = { kind, x, z, yaw, k, ...more }; props.push(p); reg.add(footprint(p)); return p; };
  keep(kit, [m.route1, m.route2], 2.6);
  // The control building, and things to fight from on its yard.
  shape('cells', 15.2, 0, -Math.PI / 2, 1.1); shape('shed', -14.5, 10, Math.PI / 2, 1.4); shape('shed', -15, -11, Math.PI / 2, 1.2);
  for (const [kind, x, z, yaw, k] of [['container', -11.5, -17, 1.57, 1.2], ['crates', -4.5, 8, 0.6, 1.2], ['crates', 7, 15.5, 2.1, 1.2], ['sandbags', -7.5, 20, 0, 1.3], ['sandbags', 8, 21, 0, 1.3], ['sandbags', -3.5, -20.5, Math.PI, 1.3], ['sandbags', 8, -20.5, Math.PI, 1.3], ['car', -7, -4.5, 0.3, 1.3], ['guard', 18, 18, 0, 1.2], ['guard', -19, 20, 0, 1.2], ['container', 27, 8, 0, 1.2], ['crates', 25, -8, 0.4, 1.2]]) set(kind, x, z, yaw, k);
  const pipe = (pts) => { const M = measure(pts); for (let t = 2.3; t < M.len - 2.3; t += 4.42) { const [x, z, ux, uz] = along(M, t); if (roadDist(x, z) < 6.4 || nearRoute(x, z, 3.4)) continue; set('pipes', x, z, Math.atan2(ux, uz), 1); } };
  for (const h of HOT) {
    if (h.kind === 'tanks') { for (const [a, b] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) shape('tank', h.x + a, h.z + b, 0, 1); for (const s of [-1, 1]) for (const t of [-1, 0, 1]) { set('lowwall', h.x + s * 20, h.z + t * 13, 0, 1, { sz: 2.9 }); set('lowwall', h.x + t * 13, h.z + s * 20, Math.PI / 2, 1, { sz: 2.9 }); } }
    else if (h.kind === 'plant') { shape('column', h.x, h.z - 4, 0, 1.1); shape('column', h.x - 3, h.z + 6, Math.PI, 0.9); set('flare', h.x + 11, h.z + 3, 0, 1); set('container', h.x - 10, h.z, 0, 1.1); }
    else { const out = h.x < 0 ? -1 : 1; /* stores stand on the side away from the pipes */ set('derrick', h.x, h.z, rng.range(-0.15, 0.15), 1); solid.push([h.x, h.z, 3]); set('container', h.x + out * 9.4, h.z + 2, rng.range(-0.2, 0.2), 1); set('crates', h.x - out * 7.4, h.z + 6, rng.range(0, 3), 1.1); set('pipes', h.x + 1, h.z - 7.6, 1.57, 1); }
  }
  // Pipes run from the wells to the tanks, and on to the refinery.
  pipe([[-126, 66], [-112, 30], [-83, 12]]); pipe([[-155, 4], [-120, 6], [-84, 2]]); pipe([[-126, -28], [-104, -14], [-84, -6]]); pipe([[123, 0], [104, -18], [88, -26]]); pipe([[60, 64], [64, 30], [66, -7]]); pipe([[50, -112], [58, -80], [64, -50]]); pipe([[-44, -94], [-52, -60], [-60, -20]]); pipe([[140, 88], [110, 84], [78, 82]]); pipe([[54, 146], [58, 120], [60, 100]]); pipe([[-7, 88], [20, 86], [43, 84]]);
  // Nodding pumps, in loose rows out on the flats.
  for (const [x, z] of [[-96, 88], [-72, 96], [-160, 84], [-190, 92], [-150, -18], [-182, -40], [94, 20], [112, 62], [100, 108], [180, 30], [92, -52], [130, -44], [106, -116], [136, -140], [12, -112], [-16, -140], [-96, -112], [-128, -118], [-34, 128], [-60, 150], [84, 180], [-34, 62], [30, -46], [182, 62]]) { const p = put({ kind: 'pump', x: x + rng.range(-4, 4), z: z + rng.range(-4, 4), yaw: rng.range(0, 6.28), k: 1.15 }, { gap: 1, road: 0.6 }); if (p) solid.push([p.x, p.z, 2]); }
  // Sheds, workshops and stores along the roads.
  for (const line of [PATH.main, PATH.north, PATH.south]) { const M = measure(line); for (const s of [-1, 1]) for (let t = rng.range(10, 40); t < M.len; t += rng.range(34, 74)) { const [x, z, ux, uz] = along(M, t), v = rng.range(12, 17), a = x - uz * s * v, b = z + ux * s * v; if (HOT.some((h) => Math.hypot(a - h.x, b - h.z) < h.r + 9)) continue; building(['shed', 'shed', 'adobe1', 'adobe3', 'barn'][rng.int(0, 4)], a, b, Math.atan2(uz * s, -ux * s), { road: 1.5, gap: 2 }); } }
  // Out on the flats: rock, scrub, stacked pipe and old stores to hide behind.
  for (let gx = -396; gx < 396; gx += 13) for (let gz = -316; gz < 316; gz += 13) {
    const x = gx + rng.range(-5.5, 5.5), z = gz + rng.range(-5.5, 5.5), yaw = rng.range(0, 6.28), p = rng.next(), wet = noise(x, z + 90, 70); if (!clearOf(x, z, 0) || nearRoute(x, z, 4)) continue;
    if (p < 0.1) put({ kind: 'rock', x, z, k: rng.range(0.9, 1.6), yaw }, { gap: 0.4, road: 0.6 }); else if (p < 0.125) { if (put({ kind: 'rock2', x, z, k: rng.range(0.7, 1.1), yaw }, { gap: 0.5, road: 1 })) solid.push([x, z, 2]); } else if (p < 0.34 + wet * 0.2) put({ kind: 'scrub', x, z, k: rng.range(0.9, 1.7), yaw }, { gap: 0.2, road: 0.6 }); else if (p > 0.965) put({ kind: p > 0.982 ? 'container' : 'crates', x, z, k: 1.15, yaw }, { gap: 1, road: 0.8 }); else if (p > 0.95) put({ kind: 'acacia', x, z, k: rng.range(1, 1.4), yaw }, { gap: 0.5, road: 1 });
  }
}
export const OILFIELD = { build, ways: { in: ['West flats', 'South road'], out: ['North flats', 'East road'] }, make };
