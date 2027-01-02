// A quarter of a city with an embassy in its middle. The embassy stands at the back of a walled yard; its staff wait inside, and two lorries wait in the yard.
// They drive out by the south gate. The squad then goes on foot, through the streets, to where it is picked up.
import { ground, lines, land, keep, row, wall } from './ground.js'; import { curve } from './shapes.js';
const PATH = lines({
  south: [[-400, 42], [-200, 40], [0, 41], [200, 40], [400, 43]], far: [[-400, 128], [-150, 126], [100, 130], [400, 127]], north: [[-400, -52], [-200, -50], [0, -51], [200, -50], [400, -53]], top: [[-400, -142], [-100, -140], [150, -143], [400, -140]],
  avenue: [[0, 24], [0, 41], [2, 130], [-2, 220], [0, 318]], west: [[-62, -318], [-60, -142], [-62, -51], [-60, 41], [-62, 128], [-60, 318]], east: [[62, -318], [64, -142], [62, -51], [64, 41], [62, 128], [64, 318]], outerWest: [[-160, -318], [-158, -51], [-160, 41], [-158, 318]], outerEast: [[160, -318], [162, -51], [160, 41], [162, 318]],
});
const PARKS = { in: [[-214, 86], [110, 205]], out: [[110, -208], [-214, -96]] };
const IN = [
  { to: PARKS.in[0], from: [-420, 260], way: [[-200, 80], [-176, 62], [-158, 46], [-124, 41], [-90, 41], [-52, 41], [-20, 41], [-4, 38], [0, 22]] },
  { to: PARKS.in[1], from: [300, 420], way: [[98, 194], [82, 172], [64, 148], [60, 128], [34, 129], [8, 128], [2, 104], [1, 70], [0, 42], [0, 22]] },
];
const OUT = [
  { to: PARKS.out[0], from: [330, -420], way: [[14, 9], [26, 9], [44, 14], [62, 6], [62, -22], [62, -51], [63, -90], [64, -124], [66, -148], [78, -172], [96, -194]] },
  { to: PARKS.out[1], from: [-420, -290], way: [[-14, 9], [-26, 9], [-44, 13], [-60, 2], [-61, -22], [-64, -44], [-80, -51], [-118, -51], [-156, -54], [-178, -68], [-199, -86]] },
];
const CARS = [[-9.5, 9], [10, 10.5]].map(([x, z]) => ({ x, z, yaw: x < 0 ? 0.75 : -0.75 }));
const build = (i, o) => ({
  land: 'embassy', light: true, goal: 'staff', rescue: 6, take: 10, gap: 3.4, sides: [i, o], spare: [...PARKS.in, ...PARKS.out], insert: { kind: 'helicopter', from: IN[i].from, to: IN[i].to }, exfil: { kind: 'helicopter', from: OUT[o].from, to: OUT[o].to },
  route1: curve([...IN[i].way, [0, 0]]), route2: curve([[0, 0], ...OUT[o].way]), evac: { cars: CARS, path: curve([[0, 14], [0, 30], [0, 41], [1, 80], [2, 130], [-2, 220], [0, 312]]) },
});
function make() {
  const G = ground({ base: 3, hills: 0.9, flat: [[0, 0, 46, 90]] });
  return land({ name: 'embassy', ...G, ROAD: 10, ROADS: Object.values(PATH), OBJECTIVE: { x: 0, z: -3.6, yaw: 0, stand: [1.6, -0.6], door: [0, -4.4] }, gate: (ax, az) => ax <= 6 || (ax > 15 && az > 5 && az < 13), lay });
}
function lay(kit) {
  const { rng, m, props, solid, put, building, solidShape, nearRoute, footprint, land: reg, roadDist } = kit, shape = (kind, x, z, yaw, k) => { solidShape(kind, kind, x, z, yaw, k); reg.add(footprint({ kind, x, z, yaw, k })); }, set = (kind, x, z, yaw = 0, k = 1.2, more = {}) => { const p = { kind, x, z, yaw, k, ...more }; props.push(p); reg.add(footprint(p)); };
  shape('embassy', 0, -14.6, 0, 0.98);
  const Y = 20, gates = { south: [[0, Y]], side: [[0, 9]] }, east = m.sides[1] === 0; for (const [a, b, g] of [[[-Y, Y], [Y, Y], gates.south], [[Y, -Y], [Y, Y], east ? gates.side : []], [[-Y, -Y], [-Y, Y], east ? [] : gates.side], [[-Y, -22.6], [Y, -22.6], []]]) wall(props, footprint, 'mudwall', a, b, g);
  for (const [kind, x, z, yaw, k] of [['sandbags', -7.6, 23.5, 0, 1.2], ['sandbags', 7.6, 23.5, 0, 1.2], ['sandbags', east ? 23.6 : -23.6, 14.6, 1.57, 1.1], ['guard', -17, 17, 0, 1], ['crates', 16.6, 3, 0.4, 1.1], ['crates', -16.2, 4, 1.2, 1.1], ['lowwall', -6, 4.5, 1.57, 1], ['lowwall', 6.5, 4.5, 1.57, 1], ['palm', 15.5, 27, 2, 0.9], ['palm', -15.5, 27.5, 0, 1]]) set(kind, x, z, yaw, k);
  keep(kit, [m.route1, m.route2], 2.6);
  // Streets lined with flats, shops and houses.
  const SHOPS = [['shop', 12.4, 11.4, 1.05], ['flat', 16.4, 14, 1], ['shop', 12.4, 11.4, 1.05], ['adobe2', 12, 8.5, 1.2]], FLATS = [['flat', 16.4, 14, 1], ['flat', 16.4, 14, 1.05], ['house3', 12, 11, 1.15], ['shop', 12.4, 11.4, 1]];
  const front = (b, o) => { for (let i = 0; i < 2; i++) { const a = rng.range(-0.4, 0.4) * o.w, x = o.x + o.ux * a + o.nx * (o.set - 1.7), z = o.z + o.uz * a + o.nz * (o.set - 1.7), what = rng.next(); if (what < 0.62) put({ kind: what < 0.26 ? 'car' : what < 0.4 ? 'palm' : what < 0.52 ? 'stall' : 'crates', x, z, k: what < 0.26 ? 1.3 : 1.05, yaw: Math.atan2(o.ux, o.uz) + (what < 0.26 ? rng.range(-0.12, 0.12) : 0), tint: i }, { road: -1.4, gap: 0.3 }); } };
  for (const [key, kinds] of [['south', SHOPS], ['north', FLATS], ['far', SHOPS], ['top', FLATS], ['avenue', FLATS], ['west', SHOPS], ['east', FLATS], ['outerWest', SHOPS], ['outerEast', FLATS]]) for (const s of [-1, 1]) row(kit, PATH[key], s, kinds, { set: 8.8, gap: [1, 7], skip: 0.12, then: front });
  // Behind the fronts: smaller houses, walled yards and palms.
  for (let gx = -390; gx < 390; gx += 17) for (let gz = -312; gz < 312; gz += 17) {
    const x = gx + rng.range(-3, 3), z = gz + rng.range(-3, 3), p = rng.next(), yaw = Math.round(rng.range(0, 4)) * Math.PI / 2 + rng.range(-0.08, 0.08); if (Math.abs(x) < 34 && Math.abs(z) < 34) continue;
    if (p < 0.5 && building(['adobe1', 'house3', 'adobe2', 'shop'][rng.int(0, 3)], x, z, yaw, { road: 1, gap: 2.4, k: 1.05 })) continue; if (nearRoute(x, z, 4) || roadDist(x, z) < 6) continue;
    put({ kind: ['palm', 'acacia', 'crates', 'car', 'palm', 'lowwall', 'bush'][rng.int(0, 6)], x, z, k: rng.range(0.95, 1.3), yaw }, { gap: 0.6 });
  }
  // Barricades and burnt cars in the streets. Vehicles weave between them.
  for (const key of ['south', 'north', 'far', 'top', 'avenue', 'west', 'east']) PATH[key].forEach(([x, z], k, r) => { if (k % 5 !== 2 || !r[k + 1] || Math.hypot(x, z) < 30 || rng.next() < 0.35 || (key === 'avenue')) return; const s = rng.next() < 0.5 ? -1 : 1, l = Math.hypot(r[k + 1][0] - x, r[k + 1][1] - z), ux = (r[k + 1][0] - x) / l, uz = (r[k + 1][1] - z) / l, v = rng.range(2.6, 4) * s, what = rng.int(0, 3); put({ kind: ['car', 'sandbags', 'crates', 'car'][what], x: x - uz * v, z: z + ux * v, yaw: Math.atan2(ux, uz) + rng.range(-0.8, 0.8), k: 1.25, bar: true }, { road: -99, gap: 0.3 }); });
  // The parks where the helicopters come down.
  for (const [a, b] of m.spare) for (let i = 0; i < 16; i++) { const t = i / 16 * 6.283, r = rng.range(25, 30), x = a + Math.sin(t) * r, z = b + Math.cos(t) * r; if (!nearRoute(x, z, 4)) put({ kind: i % 3 ? 'palm' : 'bush', x, z, k: rng.range(1, 1.4), yaw: t }, { road: 0.4, gap: 0.3 }); }
  void solid;
}
export const EMBASSY = { build, ways: { in: ['West park', 'South park'], out: ['North park', 'West stadium'] }, make };
