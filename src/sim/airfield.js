// A tropical airfield at night: a runway lit by lamps, a flight line with hangars, a parking stand where a plane is being made ready, and jungle down to the beach.
// The leader of a militia is on the way to that plane. Everything is in battlefield metres; the plane stands at the origin.
import { ground, lines, land, keep, inBox } from './ground.js'; import { noise } from './shapes.js';
const shore = (x) => 150 + 6 * Math.sin(x * 0.031 + 0.6) + 3 * Math.sin(x * 0.083) + 1.5 * Math.sin(x * 0.21);
export const RUN = [-345, -111, 345, -79], APRON = [-48, -62, 48, 25], TAXI = [[-345, -95, 345, -95], [13, -95, 13, -10], [-160, -58, 160, -58]]; // the runway, the stand in front of the hangars, and the concrete ways between them
const PATH = lines({
  coastRoad: [[-400, 72], [-300, 62], [-200, 66], [-100, 62], [-20, 64], [24, 60], [120, 66], [240, 60], [400, 70]], gate: [[24, 60], [25, 42], [25, 22]],
  beach: [[-44, 141], [-46, 118], [-42, 92], [-34, 64.5]], beachEast: [[78, 140], [70, 112], [62, 86], [58, 62.5]], back: [[-400, -196], [-200, -206], [0, -198], [200, -212], [400, -198]], west: [[-300, 62], [-352, 0], [-372, -95], [-340, -198]], east: [[300, 63], [352, 0], [372, -95], [340, -205]],
});
const IN = [
  { insert: { kind: 'boat', from: [-195, 316], to: [-44, 156] }, way: [[-44, 141], [-46, 118], [-42, 92], [-34, 66], [-24, 46], [-12, 26], [-3, 12]] },
  { insert: { kind: 'helicopter', from: [-395, 190], to: [-212, 12] }, way: [[-197, 15], [-170, 24], [-138, 33], [-104, 33], [-72, 25], [-42, 16], [-16, 7]] },
];
const OUT = [-1, 1].map((s) => ({ exfil: { kind: 'helicopter', from: [s * 330, -330], to: [s * 196, -95] }, way: [[-3, -22], [s * 14, -46], [s * 40, -60], [s * 84, -64], [s * 128, -67], [s * 158, -78], [s * 180, -92]] }));
const PLANE = { x: 13, z: -10, yaw: Math.PI, run: [[13, -50], [10, -80], [-8, -95], [-60, -95], [-340, -95]] };
function build(i, o) {
  const A = IN[i], Z = OUT[o], route1 = lines({ a: [...A.way, [0, 0]] }).a, near = i ? -128 : -44;
  return {
    land: 'airfield', light: true, goal: 'leader', heat: 0.75, calm: 1.5, rescue: 1, take: 12, sides: [i, o], spare: [IN[1].insert.to, ...OUT.map((q) => q.exfil.to)],
    insert: A.insert, exfil: Z.exfil, route1, route2: lines({ a: [[0, 0], ...Z.way] }).a, garrison: [[19, -24], [4, -25], [24, 8], [-14, -18], [14, 14]],
    // The leader's car comes along the coast road, past the squad, and turns in at the gate.
    flee: { time: 92, plane: PLANE, car: { at: Math.round(route1.length * 0.24), path: [[near - 150, 64], ...PATH.coastRoad.filter(([x]) => x > near - 145 && x < 18), [25, 50], [25, 28], [20, 4]] } },
  };
}
function make() {
  const G = ground({ z0: -480, base: 7, hills: 4, flat: [[0, -40, 110, 190], [-170, -95, 90, 170], [170, -95, 90, 170], [-330, -95, 60, 130], [330, -95, 60, 130]], coast: shore });
  const paved = (x, z, r) => inBox(RUN, x, z, r + 4) || inBox(APRON, x, z, r + 1) || inBox([-166, -66, 166, -50], x, z, r);
  return land({ hot: [{ x: PLANE.x, z: PLANE.z, r: 12, kind: 'plane' }],
    name: 'airfield', ...G, ROAD: 6, ROADS: Object.values(PATH), sea: true, coast: shore, OBJECTIVE: { x: PLANE.x, z: PLANE.z, yaw: Math.PI, stand: [8.4, -7.8], door: [10.8, -7.8] },
    free: (x, z, r) => z + r < shore(x) - 14 && !paved(x, z, r), shut: (x, z) => z > shore(x) - 3, lay: (kit) => lay(kit, paved),
  });
}
function lay(kit, paved) {
  const { rng, m, props, solid, put, building, solidShape, nearRoute, clearOf, roadDist, footprint, land: reg } = kit, shape = (kind, x, z, yaw, k) => { solidShape(kind, kind, x, z, yaw, k); reg.add(footprint({ kind, x, z, yaw, k })); }, set = (kind, x, z, yaw = 0, k = 1.2) => { const p = { kind, x, z, yaw, k }; props.push(p); reg.add(footprint(p)); };
  keep(kit, [m.route1, m.route2], 2.8);
  // The flight line: hangars in a row with their doors to the runway.
  for (const s of [-1, 1]) for (const x of [68, 100, 132]) shape('hangar', s * x, -36, Math.PI, 1);
  shape('control', 41, -42, Math.PI, 1.1); shape('block', 70, 4, -Math.PI / 2, 1.1); shape('shed', -60, -6, Math.PI / 2, 1.3);
  for (const [x, z, yaw] of [[17, -10, 0], [13, -13, 0], [13, -6, 0]]) solid.push([x, z, 1]); // nobody walks through the plane
  for (const [kind, x, z, yaw, k] of [['container', -40, -34, 0.1, 1.2], ['container', -36.6, -33.6, 0, 1.2], ['container', 40, 12, Math.PI / 2, 1.2], ['crates', -18, -30, 0.5, 1.3], ['crates', 30, -20, 2, 1.3], ['crates', -24, 2, 1, 1.2], ['crates', 33, 3, 0.3, 1.2], ['sandbags', -11, -12, 2.2, 1.1], ['sandbags', 4, 19, 0, 1.2], ['sandbags', 24, -33, Math.PI, 1.2], ['sandbags', -30, -14, 1.6, 1.1], ['car', -33, 14, 0.4, 1.3], ['car', 34, -8, 2.6, 1.3], ['guard', 33, 30, 0, 1.2], ['guard', -52, 29, 0, 1.2], ['container', -84, -56, Math.PI / 2, 1.2], ['crates', -52, -66, 0.4, 1.3], ['crates', 54, -65, 1.4, 1.3], ['container', 116, -57, Math.PI / 2, 1.2], ['sandbags', 90, -71, Math.PI, 1.3], ['sandbags', -104, -72, Math.PI, 1.3], ['car', -146, -60, 1.2, 1.3], ['car', 148, -61, 1.9, 1.3]]) set(kind, x, z, yaw, k);
  // Lamps along both edges of the runway, closer together at its ends.
  for (let x = RUN[0] + 5; x < RUN[2]; x += 20) for (const z of [RUN[1] - 1.5, RUN[3] + 1.5]) props.push({ kind: 'lamp', x, z, yaw: 0, k: 1.3 });
  // Barracks and huts in the trees, on both sides of the coast road.
  for (const [x, z, yaw] of [[-96, 46, 0], [-122, 48, 0], [-150, 50, 0], [100, 48, 0], [128, 50, 0], [154, 48, 0]]) building('shed', x, z, yaw, { k: 1.5, road: 0 });
  for (let i = 0; i < 26; i++) { const x = rng.range(-330, 330), z = rng.range(78, 118); building(rng.next() < 0.5 ? 'house1' : 'shed', x, z, rng.range(-0.3, 0.3) + Math.PI, { road: 1, gap: 4 }); }
  for (let i = 0; i < 12; i++) building(rng.next() < 0.5 ? 'shed' : 'house2', rng.range(-320, 320), rng.range(-235, -180), rng.range(-0.4, 0.4), { road: 2, gap: 4 });
  // Jungle: palms and broad trees, thick in some places and open in others, never so thick that it hides the squad's way.
  for (let gx = -396; gx < 396; gx += 10.5) for (let gz = -300; gz < 142; gz += 10.5) {
    const x = gx + rng.range(-4.4, 4.4), z = gz + rng.range(-4.4, 4.4), wet = noise(x, z + 200, 60), yaw = rng.range(0, 6.28), p = rng.next(), far = Math.abs(z + 95) > 150 || Math.abs(x) > 260; if (nearRoute(x, z, 6) || !clearOf(x, z, 1)) continue;
    if (p < (far ? 0.34 : 0.3) + wet * 0.28) put({ kind: 'palm', x, z, k: rng.range(0.95, 1.5), yaw }, { gap: 0.1, road: 0.6 }); else if (p < 0.5 + wet * 0.25) put({ kind: p < 0.44 ? 'tree2' : 'tree', x, z, k: rng.range(0.9, 1.4), yaw }, { gap: 0.1, road: 0.8 }); else if (p < 0.86) put({ kind: 'bush', x, z, k: rng.range(1, 2), yaw }, { gap: 0.1, road: 0.5 });
  }
  void paved; void roadDist;
}
export const AIRFIELD = { build, ways: { in: ['Beach, by boat', 'Jungle, by air'], out: ['Runway, west end', 'Runway, east end'] }, make };
