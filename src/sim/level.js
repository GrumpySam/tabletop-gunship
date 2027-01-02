// The land the missions happen on: the ground itself, everything that stands on it, and the maps enemies use to find their way and see.
// The village is laid out here. Every other land has a file of its own: canyon.js, airfield.js, oilfield.js, embassy.js, market.js. One land is in use at a time:
// makeLevel() switches to the one its mission needs, and everything exported from here with `let` then belongs to that land.
import { makeRng } from './rng.js';
import { plant } from './crops.js';
import { noise, curve, smooth, nearSeg, measure, along } from './shapes.js';
import { CANYON } from './canyon.js'; import { AIRFIELD } from './airfield.js'; import { OILFIELD } from './oilfield.js'; import { EMBASSY } from './embassy.js'; import { MARKET } from './market.js';
const WORLDS = { canyon: CANYON, airfield: AIRFIELD, oilfield: OILFIELD, embassy: EMBASSY, market: MARKET }; // build, ways: see mission() below. make: lays out the land when somebody goes there
export { noise };

export const COAST_Z = 150;
const shoreline = (x) => COAST_Z + 6 * Math.sin(x * 0.031 + 0.6) + 3 * Math.sin(x * 0.083) + 1.5 * Math.sin(x * 0.21);
export const COMPOUND = 20; // half-width of the walled yard, centred on the origin
// Where the squad does its job, and where whoever does it stands. In the village it is the radar truck.
export let OBJECTIVE = { x: 12, z: 9, yaw: 0.35, stand: [7, 7.5] };
export let ROAD = 7; // width of a dirt road
export let MAP = { x0: -400, z0: -480, cell: 4, w: 200, h: 160 };

// Two long streets, each bending gently, with farms in rows on both sides. One lane joins them through the walled
// yard, others lead to the beach and up the hill. Long even streets are what let plots sit side by side.
const LANES = {
  south: [[-400, 92], [-300, 80], [-200, 64], [-100, 66], [0, 58], [100, 65], [200, 60], [300, 66], [400, 52]],
  ridge: [[-400, -112], [-300, -102], [-200, -90], [-100, -92], [0, -84], [100, -90], [200, -96], [300, -90], [400, -78]],
  yard: [[0, 58], [0, 36], [0, 0], [0, -36], [0, -84]],
  beachWest: [[-44, 141], [-41, 118], [-33, 92], [-30, 60.5]], beachEast: [[30, 60], [34, 90], [42, 118], [44, 146]],
  hillEast: [[28, -85.5], [31, -108], [40, -128], [44, -142]], hillWest: [[-28, -86], [-32, -108], [-40, -128], [-44, -142]],
  northEast: [[44, -142], [58, -190], [56, -244], [46, -330], [44, -480]],
  northWest: [[-44, -142], [-66, -190], [-86, -250], [-78, -350], [-74, -480]],
  farWest: [[-200, -90], [-208, -40], [-199, 12], [-200, 64]], farEast: [[200, -96], [207, -44], [196, 6], [200, 60]],
  north: [[-86, -250], [-20, -240], [56, -244], [180, -262], [300, -268]],
};
const PATH = Object.fromEntries(Object.entries(LANES).map(([k, v]) => [k, curve(v)]));
// Part of a street, from one x to another.
const street = (key, from, to) => { const p = PATH[key].filter(([x]) => x > Math.min(from, to) + 3 && x < Math.max(from, to) - 3); return from < to ? p : p.reverse(); };
export let ROADS = Object.values(PATH);
// Strip fields: long narrow plots side by side. [x, z, width, depth, turn, strips]
const PLOTS = [[-128, -196, 74, 76, 0.3, 6], [130, -196, 84, 66, -0.12, 7], [-300, -10, 110, 84, 0.06, 7], [300, -14, 110, 88, -0.08, 8], [-10, -194, 62, 50, 0.2, 5], [-270, -220, 100, 90, 0.4, 7], [-20, -320, 80, 90, -0.2, 6]];
export let FIELDS = PLOTS.map(([x, z, w, d, yaw, strips], n) => {
  const c = Math.cos(yaw), s = Math.sin(yaw), skew = (k) => 1 + noise(n * 9.1 + k * 3.7, k * 5.3, 1) * 0.16;
  return { x, z, yaw, strips, pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j], k) => { const a = i * w / 2 * skew(k), b = j * d / 2 * skew(k + 4); return [x + a * c + b * s, z - a * s + b * c]; }) };
});
// How far outside a field a point is; negative inside.
const fieldDist = (f, x, z) => { let d = -Infinity; f.pts.forEach(([ax, az], k) => { const [bx, bz] = f.pts[(k + 1) % 4], l = Math.hypot(bx - ax, bz - az); d = Math.max(d, ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l); }); return d; };
const inField = (x, z, m = 0) => FIELDS.some((f) => fieldDist(f, x, z) < m);

export let PEAK = 18; // nothing on the ground is higher than this
const rawHeight = (x, z) => {
  const shore = shoreline(x) - 4; if (z > shore) return Math.max(-3, (shore - z) * 0.25);
  const land = 8.5 + noise(x + 31, z, 95) * 6.5 + noise(x, z + 17, 42) * 2.6 + noise(x, z, 19) * 0.7, flat = smooth((Math.hypot(x, z) - 26) / 34);
  return smooth((shore - 6 - z) / 60) * Math.max(0.5, Math.min(PEAK - 0.5, 8 + (land - 8) * flat));
};
// Heights are kept on an 8 m grid, the same one the ground is drawn with, so feet and wheels meet the surface.
export let STEP = 8;
let HW = MAP.w * MAP.cell / STEP + 1, HH = MAP.h * MAP.cell / STEP + 1, HG = Float32Array.from({ length: HW * HH }, (_, i) => rawHeight(MAP.x0 + (i % HW) * STEP, MAP.z0 + Math.floor(i / HW) * STEP));
export function heightAt(x, z) {
  const u = Math.max(0, Math.min(HW - 1.001, (x - MAP.x0) / STEP)), v = Math.max(0, Math.min(HH - 1.001, (z - MAP.z0) / STEP)), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * HW + i;
  return (HG[p] * (1 - a) + HG[p + 1] * a) * (1 - b) + (HG[p + HW] * (1 - a) + HG[p + HW + 1] * a) * b;
}

// To add a transport, give it a kind here, a mesh in view/models.js, and use it in MISSIONS.
export const TRANSPORTS = {
  boat: { cruise: 0, landed: 0, sea: true },
  helicopter: { cruise: 34, landed: 0, sea: false },
  convoy: { cruise: 0, landed: 0, sea: false },
};
// The village has two places on the beach for the boat and two on the hill for the helicopter. Which ones a mission uses is dealt anew every time.
const back = (r) => [...r].reverse(), yard = (north) => PATH.yard.filter(([, z]) => north ? z < 0 : z > 0);
const LANDINGS = {
  boat: { west: { x: -44, in: [-195, 316], out: [-160, 268], lane: PATH.beachWest }, east: { x: 44, in: [195, 316], out: [160, 268], lane: back(PATH.beachEast) } }, // lane: from the landing place inland
  helicopter: { west: { x: -44, in: [-224, -333], out: [-170, -270], lane: back(PATH.hillWest) }, east: { x: 44, in: [224, -333], out: [170, -270], lane: back(PATH.hillEast) } },
};
export const SIDES = ['west', 'east'], SPOTS = Object.fromEntries(Object.entries(LANDINGS).map(([k, l]) => [k, SIDES.map((s) => [l[s].x, k === 'boat' ? 158 : -156])]));
function village(first, last, inOn, outOn) {
  const A = LANDINGS[first][inOn], B = LANDINGS[last][outOn], up = first === 'boat', gate = up ? ['south', 'ridge'] : ['ridge', 'south'], sea = last === 'boat';
  return {
    sides: [inOn, outOn], spare: SPOTS.helicopter, insert: { kind: first, from: A.in, to: [A.x, up ? 156 : -156] },
    route1: [...A.lane, ...street(gate[0], Math.sign(A.x) * 29, 0), ...(up ? yard(false) : back(yard(true))), [0, 0]],
    route2: [[0, 0], ...(up ? yard(true) : back(yard(false))), ...street(gate[1], 0, Math.sign(B.x) * 29), ...back(B.lane).slice(0, -1), [B.x, sea ? 144 : -140]],
    exfil: { kind: last, from: B.out, to: [B.x, sea ? 159 : -156] },
  };
}
// build(i, o): the mission with one of its two ways in and one of its two ways out. ways: what those are called in the menu.
const COAST = { boat: ['West beach', 'East beach'], helicopter: ['West hill', 'East hill'] }, mission = (build, ways) => ({ ...build(0, 0), build, ways, deal: (rng) => { const i = Math.floor(rng.next() * 4); return build(i & 1, i >> 1); } });
const dealt = (first, last) => mission((i, o) => village(first, last, SIDES[i], SIDES[o]), { in: COAST[first], out: COAST[last] });
export const MISSIONS = {
  boatIn: dealt('boat', 'helicopter'),
  heloIn: dealt('helicopter', 'boat'),
  ...Object.fromEntries(Object.entries(WORLDS).map(([key, w]) => [key, mission(w.build, w.ways)])),
};
// For the map in the menu: where the squad walks. way: '0' to '3', first bit the way in, second the way out.
export const pathOf = (key, way) => { const m = MISSIONS[key].build(way & 1, way >> 1); return { in: [m.insert.to, ...m.route1], out: [...m.route2, m.exfil.to] }; };
// Distance to the nearest road, up to 40 m, on a 2 m grid.
const RW = MAP.w * MAP.cell / 2, RH = MAP.h * MAP.cell / 2;
function roadMap() {
  const RD = new Float32Array(RW * RH).fill(40);
  for (const r of ROADS) for (let k = 1; k < r.length; k++) {
    const a = r[k - 1], b = r[k], i0 = Math.max(0, (Math.min(a[0], b[0]) - 40 - MAP.x0) / 2 | 0), i1 = Math.min(RW - 1, (Math.max(a[0], b[0]) + 40 - MAP.x0) / 2 | 0), j0 = Math.max(0, (Math.min(a[1], b[1]) - 40 - MAP.z0) / 2 | 0), j1 = Math.min(RH - 1, (Math.max(a[1], b[1]) + 40 - MAP.z0) / 2 | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = nearSeg(MAP.x0 + i * 2 + 1, MAP.z0 + j * 2 + 1, a, b)[0]; if (d < RD[j * RW + i]) RD[j * RW + i] = d; }
  }
  return RD;
}
let RD = roadMap();
export const roadDist = (x, z) => { const i = (x - MAP.x0) / 2 | 0, j = (z - MAP.z0) / 2 | 0; return i < 0 || j < 0 || i >= RW || j >= RH ? 40 : RD[j * RW + i]; };

// What differs between the lands. free: may something stand here, with r metres to spare? shut: nature stops everyone here. high: it also blocks the
// view. bare: no crops. gate: does the yard wall leave a gap at this place? lay: puts everything on the map. All in battlefield metres.
export const LANDS = {
  village: { name: 'village', sea: true, free: (x, z, r) => z + r < shoreline(x) - 14, shut: (x, z) => z > shoreline(x) - 3, high: () => false, bare: (x, z) => z > shoreline(x) - 20, coast: shoreline, gate: (ax, az) => Math.min(ax, az) <= 6 },
};
export let LAND = LANDS.village;
Object.assign(LAND, { MAP, STEP, PEAK, ROAD, ROADS, FIELDS, OBJECTIVE, HG, RD });
// The other lands are only worked out when somebody goes there.
export function useLand(name) {
  if (LAND.name === name) return LAND;
  let L = LANDS[name]; if (!L) { L = LANDS[name] = WORLDS[name].make(); ({ MAP, ROADS } = L); L.RD = roadMap(); }
  ({ MAP, STEP, PEAK, ROAD, ROADS, FIELDS, OBJECTIVE, HG, RD } = L); HW = MAP.w * MAP.cell / STEP + 1; HH = MAP.h * MAP.cell / STEP + 1; return LAND = L;
}
// Where the sea begins. A canyon has none.
export const coastAt = (x) => LAND.coast(x);

// Buildings may stand at any angle. These convert between the world and a building's own axes.
export const toLocal = (b, x, z) => { const c = b.c ?? 1, s = b.s ?? 0, dx = x - b.x, dz = z - b.z; return [dx * c - dz * s, dx * s + dz * c]; };
export const toWorld = (b, u, v) => { const c = b.c ?? 1, s = b.s ?? 0; return [b.x + u * c + v * s, b.z - u * s + v * c]; };
// Footprint, wall height and roof rise of each model, in metres before scaling.
const KINDS = { house1: [12.4, 9, 3.5, 3.7], house2: [13.4, 8.6, 3.4, 3.9], house3: [10.6, 8.8, 5.6, 3.1], ruin: [11.2, 9, 3, 0.5], barn: [20, 12, 4.6, 4.4], shed: [6, 5.4, 2.7, 0.4], block: [19, 10, 7.4, 0], nave: [13, 24, 8, 5.2], tower: [7.6, 7.6, 17, 12], adobe1: [11, 8.4, 4.2, 0], adobe2: [11, 8.4, 5.6, 0], adobe3: [13, 6.8, 3.6, 1.2], hall: [14, 12, 6.2, 5], minaret: [3.2, 3.2, 17, 3], cells: [18, 7.6, 4.2, 0],
  hangar: [24, 20, 6, 4], control: [5, 5, 12, 4], tank: [13.2, 13.2, 7, 0.4], column: [9.6, 4.8, 11, 0], embassy: [28, 14, 10.8, 0], flat: [16, 12, 13.4, 0], shop: [12, 9, 4.3, 0], husk: [15, 11, 6.6, 1.5] };
export const BUILD_SCALE = 1.2;
// What each model really covers on the ground, in metres before scaling: [x from, x to, z from, z to], measured
// from the models themselves (a test keeps this in step). Everything on the map reserves this much room.
export const FOOT = {
  house1: [-6.8, 6.8, -4.96, 6.14], house2: [-7.2, 7.09, -5.1, 4.75], house3: [-5.9, 5.9, -4.88, 5.85], ruin: [-5.82, 5.82, -4.72, 4.75], barn: [-10.75, 10.75, -6.6, 6.6], shed: [-3.45, 3.45, -3.23, 3.3], block: [-9.75, 9.75, -5.25, 6.8], church: [-7.15, 7.15, -16.4, 20.75],
  tree: [-2.45, 2.53, -2.44, 2.07], tree2: [-1.96, 2.01, -1.81, 1.48], poplar: [-0.93, 1.23, -0.97, 1.03], pine: [-1.73, 1.78, -1.84, 1.85], bush: [-1.2, 1.43, -1.08, 1.01], bale: [-0.77, 0.77, -0.75, 0.75], stack: [-1.81, 1.81, -1.85, 1.85], fence: [-0.06, 0.12, -2.2, 2.22], brick: [-0.21, 0.21, -2.19, 2.19], pole: [-0.95, 0.95, -0.15, 0.43], well: [-1.05, 1.05, -0.76, 0.76],
  watertower: [-1.95, 1.95, -1.95, 2.01], wall: [-2.05, 2.26, -0.25, 0.25], container: [-1.26, 1.26, -3.05, 3.09], sandbags: [-1.99, 1.99, -1.44, 1.96], guard: [-1.8, 1.8, -1.8, 1.8], crates: [-2.2, 1.94, -0.65, 1.9], objective: [-2.7, 2.7, -3.85, 3.94], car: [-0.83, 0.83, -2.1, 2.1],
  adobe1: [-5.54, 5.54, -4.24, 4.24], adobe2: [-5.5, 6.43, -4.2, 4.24], adobe3: [-6.54, 6.54, -3.41, 3.45], mosque: [-7.04, 10.7, -7, 5.1], cells: [-9, 9, -3.8, 4.85], mudwall: [-0.32, 0.32, -2.21, 2.21], lowwall: [-0.24, 0.24, -2.21, 2.21],
  stall: [-1.8, 1.8, -1.3, 1.3], tent: [-4.2, 4.2, -2.41, 2.6], hangar: [-12.15, 12.15, -10, 10.15], control: [-3.4, 3.4, -3.4, 3.4], lamp: [-0.25, 0.25, -0.25, 0.25], tank: [-7.15, 7.76, -7.15, 8.6], derrick: [-3.3, 3.3, -3.3, 3.3], pump: [-1.1, 1.1, -3.8, 4.4], pipes: [-0.95, 0.95, -2.21, 2.21], flare: [-3.53, 3.5, -2.07, 4.05], column: [-4.65, 5.32, -2.45, 2.45],
  embassy: [-14.09, 14.09, -7.09, 10.8], flat: [-8.04, 8.04, -6.09, 7.1], shop: [-6.04, 6.04, -4.54, 6.6], husk: [-7.5, 7.54, -5.54, 5.54], wreck: [-4.95, 5.75, -9.15, 5.9], cave: [-1.96, 1.96, -0.11, 0.5], rock: [-1.28, 1.22, -1.06, 1.07], rock2: [-2.51, 2.2, -1.91, 1.99], palm: [-2.29, 3.27, -2.43, 2.8], acacia: [-2.32, 2.42, -2.32, 2.42], scrub: [-0.84, 0.86, -0.71, 0.61],
};
const box = (x, z, yaw, hw, hd) => ({ x, z, c: Math.cos(yaw), s: Math.sin(yaw), hw, hd });
// The ground one object covers. k scales it; sx and sz stretch it along its own axes.
export function footprint({ kind, x, z, yaw = 0, k = 1, sx = 1, sz = 1 }) {
  const [x0, x1, z0, z1] = FOOT[kind], b = box(x, z, yaw, (x1 - x0) / 2 * k * sx, (z1 - z0) / 2 * k * sz); [b.x, b.z] = toWorld(b, (x0 + x1) / 2 * k * sx, (z0 + z1) / 2 * k * sz); return b;
}
// Corners of a box, or of a plot, which may be any four-sided shape.
const corners = (b) => b.pts ?? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => toWorld(b, u * b.hw, v * b.hd));
const reachOf = (b) => b.r ?? Math.hypot(b.hw, b.hd);
export const plot = (pts) => { const x = pts.reduce((n, p) => n + p[0], 0) / pts.length, z = pts.reduce((n, p) => n + p[1], 0) / pts.length; return { pts, x, z, r: Math.max(...pts.map((p) => Math.hypot(p[0] - x, p[1] - z))) }; };
// Do two shapes come closer than gap?
export function touching(a, b, gap = 0) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > reachOf(a) + reachOf(b) + gap) return false; const A = corners(a), B = corners(b);
  for (const q of [A, B]) for (let i = 0; i < q.length; i++) { const [px, pz] = q[i], [qx, qz] = q[(i + 1) % q.length], l = Math.hypot(qx - px, qz - pz) || 1, ax = (qz - pz) / l, az = -(qx - px) / l; let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity; for (const [x, z] of A) { const d = x * ax + z * az; a0 = Math.min(a0, d); a1 = Math.max(a1, d); } for (const [x, z] of B) { const d = x * ax + z * az; b0 = Math.min(b0, d); b1 = Math.max(b1, d); } if (a0 >= b1 + gap || b0 >= a1 + gap) return false; }
  return true;
}
// Points around and across a shape, close enough together to notice a road or field edge.
const samples = (b, step = 4) => { const [p, q, r, s] = corners(b), out = [], n = Math.max(1, Math.ceil(Math.max(Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(r[0] - s[0], r[1] - s[1])) / step)), m = Math.max(1, Math.ceil(Math.max(Math.hypot(s[0] - p[0], s[1] - p[1]), Math.hypot(r[0] - q[0], r[1] - q[1])) / step)); for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const u = i / n, v = j / m, mix = (k) => (p[k] * (1 - u) + q[k] * u) * (1 - v) + (s[k] * (1 - u) + r[k] * u) * v; out.push([mix(0), mix(1)]); } return out; };
// How far inside a plot a point is; negative outside.
const depthIn = ({ pts, x: cx, z: cz }, x, z) => { let d = Infinity; pts.forEach(([ax, az], k) => { const [bx, bz] = pts[(k + 1) % pts.length], l = Math.hypot(bx - ax, bz - az) || 1, side = (px, pz) => ((px - ax) * (bz - az) - (pz - az) * (bx - ax)) / l; d = Math.min(d, side(x, z) * Math.sign(side(cx, cz))); }); return d; };
// The land register. Nothing goes on the map without claiming its ground here first.
class Register {
  constructor() { this.cells = new Map(); this.size = 40; }
  near(b, visit) { const r = reachOf(b) + 3, n = this.size; for (let i = Math.floor((b.x - r) / n); i <= Math.floor((b.x + r) / n); i++) for (let j = Math.floor((b.z - r) / n); j <= Math.floor((b.z + r) / n); j++) if (visit(i * 1000 + j)) return true; return false; }
  // lot: the plot this belongs to, whose own boundary does not count. Wires (over) only mind tall things.
  free(b, gap = 0, lot = null) { return !this.near(b, (key) => this.cells.get(key)?.some((o) => o !== lot && !(lot === 'any plot' && o.pts) && !(o.over && !b.high) && !(b.over && !o.high) && touching(o, b, gap))); }
  add(b) { this.near(b, (key) => { if (!this.cells.has(key)) this.cells.set(key, []); this.cells.get(key).push(b); return false; }); return b; }
}
const HIGH = new Set(['house1', 'house2', 'house3', 'barn', 'block', 'church', 'tree', 'tree2', 'poplar', 'pine', 'watertower', 'guard', 'adobe1', 'adobe2', 'adobe3', 'mosque', 'cells', 'palm', 'acacia', 'hangar', 'control', 'tank', 'derrick', 'column', 'embassy', 'flat', 'shop', 'husk', 'flare']);

export function makeLevel(missionKey, seed, way = 'random') {
  const m = way === 'random' ? MISSIONS[missionKey].deal(makeRng(seed * 131 + 7)) : MISSIONS[missionKey].build(way & 1, way >> 1); useLand(m.land ?? 'village'); LAND.fresh?.(); const rng = makeRng(seed * 7919 + 17), buildings = [], props = [], gardens = [], strips = [], drives = [], wires = [], solid = [];
  const zones = [...[m.insert, m.exfil].filter((t) => !TRANSPORTS[t.kind].sea).map((t) => t.to), ...(m.spare ?? [])], route = [...m.route1, ...m.route2], land = new Register();
  const nearRoute = (x, z, r) => route.some((p) => Math.hypot(p[0] - x, p[1] - z) < r);
  const clearOf = (x, z, r) => LAND.free(x, z, r) && !zones.some(([a, b]) => Math.hypot(x - a, z - b) < 24 + r);
  const yard = land.add(box(0, 0, 0, COMPOUND + 8, COMPOUND + 8)); // the walled site and its sandbags
  const within = (lot, x, z) => depthIn(lot, x, z) > 0.7; // inside its own fence
  // Is this ground off the road, off the crops, out of the landing zones and not yet taken?
  const open = (b, { road = 1.2, gap = 0.6, lot = null, crops = false, on = clearOf } = {}) => land.free(b, gap, lot) && samples(b).every(([x, z]) => roadDist(x, z) > ROAD / 2 + road + 0.7 && on(x, z, 0) && (crops || !inField(x, z, 0.5)) && (!lot || within(lot, x, z)));
  // Puts one object down if its ground is free. Returns it, or null.
  const put = (p, rules = {}) => { p = { k: 1, yaw: 0, ...p }; const b = footprint(p); b.high = HIGH.has(p.kind); if (!open(b, rules)) return null; land.add(b); props.push(p); return p; };
  // y1 is the height that stops rounds. shape: which entry of KINDS gives the walls.
  const building = (kind, x, z, yaw, { shape = kind, k = BUILD_SCALE * rng.range(0.95, 1.05), ...rules } = {}) => {
    const b = footprint({ kind, x, z, yaw, k }); b.high = true; if (!open(b, { road: 2, gap: 1.5, ...rules })) return null; land.add(b); return solidShape(shape, kind, x, z, yaw, k);
  };
  const solidShape = (shape, drawn, x, z, yaw, k) => {
    const [w, d, wall, rise] = KINDS[shape], b = { x, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw), hw: w / 2 * k, hd: d / 2 * k, kind: drawn, k }, hs = samples(b).map(([a, c]) => heightAt(a, c)), top = Math.max(...hs);
    Object.assign(b, { base: top - 0.15, y0: Math.min(...hs) - 0.5, eave: top + wall * k, y1: top + (wall + rise * 0.55) * k, shade: rng.range(0.78, 1.12) }); buildings.push(b); return b;
  };
  // Where the squad waits for its pickup: the broken walls of an old farm, laid out in an arc round the spot.
  { const [hx, hz] = m.route2[m.route2.length - 1], [lx, lz] = m.exfil.to; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + 0.2, x = hx + Math.sin(a) * 8.6, z = hz + Math.cos(a) * 8.6, p = { kind: i % 4 === 1 ? 'sandbags' : LAND.lay ? 'lowwall' : 'brick', x, z, k: 1, yaw: i % 4 === 1 ? a : a + Math.PI / 2 }, b = footprint(p); if (Math.hypot(x - lx, z - lz) < 11.5 || (LAND.lay ? !LAND.free(x, z, 1) : z > coastAt(x) - 5) || samples(b, 1).some(([px, pz]) => roadDist(px, pz) < 4.4) || !land.free(b, 0.2)) continue; land.add(b); props.push(p); } }
  // Fence panels are cut to fit a line exactly. trim keeps meeting fences from running into each other.
  const fence = (ax, az, bx, bz, { trim = 0.3, gaps = 0, kind = 'fence' } = {}) => {
    const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, run = l - trim * 2, n = Math.max(1, Math.round(run / 4.42)); if (run < 1.6) return;
    for (let i = 0; i < n; i++) { if (rng.next() < gaps) continue; const t = trim + run * (i + 0.5) / n, p = { kind, x: ax + ux * t, z: az + uz * t, k: 1, sz: run / n / 4.42 * 0.985, yaw: Math.atan2(ux, uz) }, b = footprint(p); if (!land.free(b, -0.015, 'any plot') || (kind === 'lowwall' && [[p.x, p.z], ...corners(b)].some((q) => roadDist(...q) < 3.7))) continue; props.push(p); land.add(b); }
  };
  const wood = [];
  const layVillage = () => {
  // The church stands on the green beside the walled yard. Its tower only adds a shape for rounds and sight.
  for (const [x, z, yaw] of [[45, -9, 0.22], [46, -7, 0.1], [48, -10, 0.15], [50, -8, 0]]) { const nave = building('church', x, z, yaw, { shape: 'nave', k: BUILD_SCALE }); if (!nave) continue; const [a, b] = toWorld(nave, 0, 16 * BUILD_SCALE); solidShape('tower', null, a, b, yaw, BUILD_SCALE).base = nave.base; break; }
  for (const [x, z] of [[-46, 14], [-48, 10], [-50, 6], [-52, 0]]) if (building('block', x, z, Math.PI / 2 - 0.12, { k: BUILD_SCALE })) break;
  for (const [x, z] of [[-66, 34], [-72, 30], [-78, 36], [72, 20], [80, 14]]) if (put({ kind: 'watertower', x, z, k: 1.25, yaw: 0.4 }, { gap: 3 })) { solid.push([x, z, 3]); break; }

  const LINE = Object.fromEntries(Object.entries(PATH).map(([key, r]) => [key, measure(r)]));
  const hedge = (ax, az, bx, bz) => { const l = Math.hypot(bx - ax, bz - az); for (let t = 1.6; t < l - 1.4; t += rng.range(2.7, 3.6)) if (rng.next() < 0.88) { const p = { kind: 'bush', x: ax + (bx - ax) * t / l, z: az + (bz - az) * t / l, k: rng.range(0.75, 1.1), yaw: rng.range(0, 6) }, b = footprint(p); if (land.free(b, 0.05, 'any plot')) { land.add(b); props.push(p); } } };

  // One farmstead, front to back as in the old street villages: the house gable-end to the lane, a yard with a
  // drive beside it, the shed, the barn set crosswise closing the yard, then orchard and vegetable ground.
  const homestead = (lot, ux, uz, nx, nz, deep) => {
    const [f0, f1, b1, b0] = lot.pts, wide = Math.hypot(f1[0] - f0[0], f1[1] - f0[1]), ox = (f0[0] + f1[0]) / 2, oz = (f0[1] + f1[1]) / 2, at = (u, v) => [ox + ux * u + nx * v, oz + uz * u + nz * v], face = Math.atan2(-nx, -nz), inLot = { lot, road: 0.4 };
    const edge = (v, hand) => { let u = 0; while (u < 40 && depthIn(lot, ...at(hand * (u + 0.5), v)) > 0) u += 0.5; return u; }; // how far the plot reaches to one side at a given depth
    const ruin = rng.next() < 0.09, kind = ruin ? 'ruin' : ['house1', 'house2', 'house2', 'house3'][rng.int(0, 3)], first = rng.next() < 0.5 ? 1 : -1, k = BUILD_SCALE * rng.range(0.95, 1.04), [x0, x1, z0, z1] = FOOT[kind];
    let house = null, hand = first, back = 0; const set = rng.range(1.8, 4.2);
    for (const [side, gable] of [[first, rng.next() < 0.78], [-first, true], [first, false], [-first, false]]) {
      const yaw = gable ? Math.atan2(-side * ux, -side * uz) : face, w = (gable ? z1 - z0 : x1 - x0) * k / 2, d = (gable ? x1 - x0 : z1 - z0) * k / 2, mid = footprint({ kind, x: 0, z: 0, yaw, k }), [x, z] = at(side * (Math.min(edge(set, side), edge(set + d * 2, side)) - 1.3 - w), set + d); // the porch looks onto the drive
      house = building(kind, x - mid.x, z - mid.z, yaw, { ...inLot, k }); if (house) { hand = side; back = set + d * 2; break; }
    }
    if (!house) return null;
    const drive = -hand * (Math.min(edge(1, -hand), edge(back, -hand)) - 3.1), slot = (p, u, v, rules) => { const [x, z] = at(u, v); return put({ ...p, x, z, yaw: p.yaw ?? face }, { ...inLot, ...rules }); }, yard = Math.min(deep - 3, back + rng.range(15, 20));
    if (!ruin) drives.push([at(drive, -3.4), at(drive, back * 0.6), at(drive * 0.6, Math.min(deep - 4, back + 5))]);
    // The barn, or on poorer plots a second shed, stands across the far end of the yard.
    let end = back + 3; const barn = !ruin && deep > back + 20 && rng.next() < 0.5;
    if (barn) for (const q of [0.82, 0.74, 0.66]) { const half = 13.2 * q / 2, v = yard + half - 4, [x, z] = at(hand * 0.8, v); if (building('barn', x, z, face, { ...inLot, k: q })) { end = v + half; const e0 = edge(v, 1), e1 = edge(v, -1), reach = 10.75 * q; for (const [e, sd] of [[e0, 1], [e1, -1]]) { const from = sd * (sd * hand * 0.8 + reach + 0.4), to = sd * (e - 0.35); if (sd === hand && Math.abs(to - from) > 1.8) fence(...at(from, v), ...at(to, v), { trim: 0.1 }); } break; } }
    for (const [u, v] of [[hand * (edge(back + 5, hand) - 5.4), back + 5.6], [-hand * (edge(back + 8, -hand) - 5.4), back + 9], [hand * (edge(back + 5, hand) - 5.4), back + 9]]) { if (ruin || rng.next() < 0.15) break; const [x, z] = at(u, v); if (building('shed', x, z, Math.atan2(-Math.sign(u) * ux, -Math.sign(u) * uz), { ...inLot, gap: 1 })) { end = Math.max(end, v + 4.4); break; } }
    if (!ruin) { if (rng.next() < 0.4) slot({ kind: 'car', k: 1.35, tint: rng.int(0, 4), yaw: face + (rng.next() < 0.5 ? Math.PI : 0) }, drive, rng.range(5, 9), { gap: 0.3 }); if (rng.next() < 0.45) slot({ kind: 'well', k: 1.1 }, drive * 0.35, back + 3, { gap: 0.8 }); if (rng.next() < 0.4) slot({ kind: 'stack', k: 1.1 }, -hand * 4, end - 2, { gap: 0.8 }); }
    // Behind the buildings: fruit trees in rows first, sheltered by the barn, then beds across the whole width.
    const rest = deep - end; let bed = 0;
    if (!ruin && rest > 8) { bed = Math.min(rest - 3, rng.range(7, 15)); const v = deep - 1.4 - bed / 2, w = Math.min(edge(v - bed / 2, 1), edge(v + bed / 2, 1)) + Math.min(edge(v - bed / 2, -1), edge(v + bed / 2, -1)) - 3, u = (Math.min(edge(v - bed / 2, 1), edge(v + bed / 2, 1)) - Math.min(edge(v - bed / 2, -1), edge(v + bed / 2, -1))) / 2, [x, z] = at(u, v), b = box(x, z, face, w / 2, bed / 2); if (w > 6 && open(b, { ...inLot, gap: 0.4 })) { land.add(b); gardens.push({ x, z, w, d: bed, yaw: face }); } else bed = 0; }
    for (let v = end + 2.6; v < deep - bed - 3; v += 5.3) for (let u = -Math.floor(edge(v, -1) / 5.3) * 5.3; u < edge(v, 1) - 2.6; u += 5.3) if (rng.next() < 0.72) { const [x, z] = at(u, v); if (!nearRoute(x, z, 9)) slot({ kind: ruin ? 'bush' : 'tree2', k: rng.range(0.85, 1.1), yaw: rng.range(0, 6) }, u, v, { gap: 0.4 }); }
    if (ruin) for (let i = 0; i < 9; i++) slot({ kind: 'bush', k: rng.range(0.9, 1.5), yaw: rng.range(0, 6) }, rng.range(-wide / 2 + 2, wide / 2 - 2), rng.range(2.5, deep - 2.5), { gap: 0.3 });
    return { drive: at(drive, 0), ruin };
  };
  // Land is divided the way it was in life: a row of long plots side by side along the lane. Neighbours share one
  // boundary line, plots run back to a rear path or the open fields, and each family's crop strip carries on beyond.
  const FRONT = 6.4, LONG = 47;
  const survey = (line, side) => {
    const len = line.len, cache = new Map(), post = (t) => { // a boundary: where it leaves the lane, which way it runs, how far back
      if (cache.has(t)) return cache.get(t); const [x, z] = along(line, t), [ax, az] = along(line, Math.max(0, t - 9)), [bx, bz] = along(line, Math.min(len, t + 9)), l = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / l, uz = (bz - az) / l, nx = -uz * side, nz = ux * side;
      const ours = (v) => { const px = x + nx * v, pz = z + nz * v; return roadDist(px, pz) > Math.min(26, v * 0.6) && clearOf(px, pz, 1) && !inField(px, pz, 1.5) && !depthTaken(px, pz); }; let v = FRONT; while (v < FRONT + LONG + 2 && ours(v + 1)) v += 1; // the land nearer to this lane than to any other
      const o = { x, z, ux, uz, nx, nz, deep: Math.min(LONG, v - FRONT - 1.6), at: (d) => [x + nx * (FRONT + d), z + nz * (FRONT + d)] }; cache.set(t, o); return o; };
    let row = []; const close = () => { if (row.length) finishRow(row); row = []; };
    for (let t = rng.range(6, 14); t < len - 8;) {
      const [cx, cz] = along(line, t), dense = 1.2 - smooth((Math.hypot(cx, cz) - 130) / 150) * 0.95 + noise(cx, cz, 60) * 0.2, last = row.at(-1);
      if (rng.next() > dense) { close(); t += rng.range(18, 60); continue; } // open land between groups of farms
      const a = post(t); let took = 0;
      if (a.deep > 17) for (const w of [rng.range(21, 28), 23, 20.5, 19]) {
        if (t + w > len - 5) continue; const b = post(t + w); if (b.deep < 17) continue; const da = last ? last.db : a.deep, db = Math.min(b.deep, da + 16), pts = [a.at(0), b.at(0), b.at(db), a.at(da)]; if (Math.hypot(pts[2][0] - pts[3][0], pts[2][1] - pts[3][1]) < 14 || (b.x - a.x) * a.ux + (b.z - a.z) * a.uz < 12) continue;
        const lot = plot(pts); if (!land.free(lot, -0.15) || samples(lot, 3).some(([x, z]) => roadDist(x, z) < FRONT - 1.6 || !clearOf(x, z, 0) || inField(x, z, 0.8))) continue;
        land.add(lot); row.push({ lot, a, b, da, db }); took = w; break;
      }
      if (took) t += took; else { close(); t += 3; }
    }
    close();
  };
  const depthTaken = (x, z) => !land.free(box(x, z, 0, 0.8, 0.8), 0);
  const finishRow = (row) => {
    const homes = row.map(({ lot, a, b, da, db }) => { const l = Math.hypot(b.at(0)[0] - a.at(0)[0], b.at(0)[1] - a.at(0)[1]), ux = (b.at(0)[0] - a.at(0)[0]) / l, uz = (b.at(0)[1] - a.at(0)[1]) / l, turn = Math.sign(a.nx * -uz + a.nz * ux); return homestead(lot, ux, uz, -uz * turn, ux * turn, Math.min(da, db)); });
    row.forEach(({ a, b, da, db }, i) => { // each line is fenced once, for both neighbours
      const home = homes[i], gaps = home?.ruin || !home ? 0.4 : 0.02, sideLine = (p, d) => { const kind = rng.next(); if (kind < 0.8) fence(...p.at(0), ...p.at(d), { gaps }); else if (kind < 0.93) { fence(...p.at(0), ...p.at(Math.min(d, 22)), { gaps }); hedge(...p.at(23), ...p.at(d)); } else hedge(...p.at(0), ...p.at(d)); };
      if (i === 0) sideLine(a, da); sideLine(b, db);
      const [fx, fz] = a.at(0), [gx, gz] = b.at(0), l = Math.hypot(gx - fx, gz - fz); // along the lane, open at the drive
      const front = { gaps: Math.max(gaps, 0), kind: rng.next() < 0.6 ? 'brick' : 'fence', trim: 0.45 }; // many farms show the street a brick wall
      if (home) { const t = ((home.drive[0] - fx) * (gx - fx) + (home.drive[1] - fz) * (gz - fz)) / l, on = (q) => [fx + (gx - fx) * q / l, fz + (gz - fz) * q / l]; if (t > 4.5) fence(fx, fz, ...on(t - 2.4), front); if (t < l - 4.5) fence(...on(t + 2.4), gx, gz, front); } else fence(fx, fz, gx, gz, front);
      const way = rng.next(); if (way < 0.62) fence(...a.at(da), ...b.at(db), { gaps: gaps + 0.03 }); else if (way < 0.85) hedge(...a.at(da), ...b.at(db));
      // The family's strip of ploughland, unfenced, past the rear path.
      for (const far of [70, 48, 30, 16]) { const p = plot([a.at(da + 4), b.at(db + 4), b.at(db + far), a.at(da + far)]); if (Math.hypot(p.pts[2][0] - p.pts[3][0], p.pts[2][1] - p.pts[3][1]) < 9 || !land.free(p, -0.1) || samples(p, 5).some(([x, z]) => roadDist(x, z) < 9 || !clearOf(x, z, 2) || inField(x, z, 2))) continue; land.add(p); strips.push({ pts: p.pts, crop: rng.int(0, 5) }); break; }
    });
  };
  for (const key of ['south', 'ridge', 'farWest', 'farEast', 'northWest', 'northEast', 'north', 'beachWest', 'beachEast', 'hillEast', 'hillWest']) for (const side of [-1, 1]) survey(LINE[key], side);
  // Power lines follow the main lanes, in the strip between road and plots. A span that would cross a roof or tree is left out.
  for (const key of ['south', 'ridge', 'yard', 'farWest', 'farEast']) {
    let last = null; for (let t = 10; t < LINE[key].len; t += 30) {
      const [ax, az, ux, uz] = along(LINE[key], t), x = ax + uz * 5.2, z = az - ux * 5.2, yaw = Math.atan2(ux, uz), p = { kind: 'pole', x, z, k: 1.1, yaw }, foot = box(x, z, yaw, 0.35, 0.35);
      if (roadDist(x, z) < 4.2 || !clearOf(x, z, 1) || !land.free(foot, 0.1)) { last = null; continue; }
      land.add(foot); props.push(p);
      if (last) { const l = Math.hypot(x - last.x, z - last.z), wire = box((x + last.x) / 2, (z + last.z) / 2, Math.atan2(x - last.x, z - last.z), 1.3, l / 2 - 0.5); wire.over = true; if (land.free(wire, 0.2)) { land.add(wire); wires.push([last, p]); } }
      last = p;
    }
  }
  for (const f of FIELDS) { // round bales in loose rows, and scrub along the edges
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw), u = rng.range(-14, 14); if (rng.next() < 0.8) for (let k = -3; k <= 3; k++) for (const o of [0, 13]) { const a = u + o + rng.range(-1.5, 1.5), b = k * 9 + rng.range(-2, 2), x = f.x + a * c + b * s, z = f.z - a * s + b * c; if (rng.next() < 0.7 && fieldDist(f, x, z) < -3) put({ kind: 'bale', x, z, k: 1.25, yaw: f.yaw + rng.range(-0.5, 0.5) }, { crops: true }); }
    f.pts.forEach(([ax, az], k) => { const [bx, bz] = f.pts[(k + 1) % 4], l = Math.hypot(bx - ax, bz - az); for (let t = 2; t < l; t += rng.range(4, 9)) { const x = ax + (bx - ax) * t / l + rng.range(-1.6, 1.6), z = az + (bz - az) * t / l + rng.range(-1.6, 1.6); if (noise(x, z, 34) < -0.05 || nearRoute(x, z, 12)) continue; const tall = rng.next() < 0.3; put({ kind: tall ? 'tree' : 'bush', x, z, k: tall ? rng.range(0.9, 1.4) : rng.range(1.1, 2), yaw: rng.range(0, 6) }, { crops: true, gap: 0.2 }); } });
  }
  // Woods gather in patches with ragged edges: pine on the high ground, broadleaf below. Poplars line the outer roads.
  for (let gx = MAP.x0 + 5; gx < MAP.x0 + MAP.w * MAP.cell - 5; gx += 7) for (let gz = MAP.z0 + 5; gz < 138; gz += 7) {
    const x = gx + rng.range(-2.4, 2.4), z = gz + rng.range(-2.4, 2.4), out = Math.hypot(x, z), thick = noise(x, z + 200, 82) + noise(x, z, 24) * 0.4 + Math.min(0.25, (out - 130) / 500), deep = out > 88 && thick > 0.3;
    if (rng.next() > (deep ? 0.86 : thick > 0.12 ? 0.16 : out < 170 ? 0.05 : 0.03)) continue;
    if (roadDist(x, z) < 9 || nearRoute(x, z, 15) || inField(x, z, 3)) continue;
    const pine = noise(x + 90, z, 70) > 0.05, kind = pine ? 'pine' : rng.next() < 0.75 ? 'tree' : 'tree2'; const size = rng.range(0.95, 1.5) * (pine ? 1.15 : 1), yaw = rng.range(0, 6); if (put({ kind, x, z, k: size, yaw }, { gap: 0.05 }) || put({ kind, x, z, k: size * 0.7, yaw }, { gap: 0.05 })) { if (deep) wood.push([x, z]); }
    if (!deep && rng.next() < 0.5) put({ kind: 'bush', x: x + rng.range(-5, 5), z: z + rng.range(-5, 5), k: rng.range(0.9, 1.6), yaw: rng.range(0, 6) }, { gap: 0.2 });
  }
  for (const key of ['south', 'ridge', 'north']) PATH[key].forEach(([x, z], k, r) => { if (!k || Math.hypot(x, z) < 125 || noise(x, z, 90) < 0) return; const [px, pz] = r[k - 1], l = Math.hypot(x - px, z - pz) || 1; const side = key.length % 2 ? 1 : -1, a = x + (z - pz) / l * 8.5 * side, b = z - (x - px) / l * 8.5 * side; if (rng.next() < 0.85) put({ kind: 'poplar', x: a, z: b, k: rng.range(1, 1.4), yaw: rng.range(0, 6) }, { gap: 0.3 }); });
  // The yard: a radar site behind concrete walls. Panels are cut to run exactly from gate to corner.
  props.push({ kind: 'objective', ...OBJECTIVE, k: 1.35 });
  const panels = (from, to, line) => { const n = 3, l = (to - from) / n, k = 1.12, sx = l / (4.31 * k) * 0.995; for (let i = 0; i < n; i++) for (const s of [-1, 1]) for (const e of [-1, 1]) { const mid = (from + l * (i + 0.5)) * e, off = 0.105 * k * sx; props.push(line ? { kind: 'wall', x: mid - off, z: s * COMPOUND, k, sx, yaw: 0 } : { kind: 'wall', x: s * COMPOUND, z: mid + off, k, sx, yaw: Math.PI / 2 }); } };
  panels(6.2, COMPOUND + 0.3, true); panels(6.2, COMPOUND - 0.32, false);
  for (const [kind, x, z, yaw, k] of [['container', -16.6, -9.2, 0, 1.2], ['container', -12.6, -16.6, Math.PI / 2, 1.2], ['guard', 16.4, -16.4, 0, 1.2], ['guard', -16.4, 16.4, Math.PI, 1.2], ['crates', -14.8, 4.5, 0.6, 1.3], ['crates', 14.4, -8, 2, 1.3], ['sandbags', -7.5, 8.5, 0, 1], ['sandbags', -8, -6.5, Math.PI, 1], ['sandbags', 7.6, -5, Math.PI / 2 + 0.6, 1], ['brick', 7.4, -13, 1.2, 1], ['brick', -8.5, 0.8, 0.1, 1], ['sandbags', 10.5, 24.5, 0, 1.5], ['sandbags', -10.5, -24.5, Math.PI, 1.5], ['sandbags', 24.6, 10.5, Math.PI / 2, 1.5], ['sandbags', -24.6, -10.5, -Math.PI / 2, 1.5]]) { props.push({ kind, x, z, yaw, k }); if (kind !== 'sandbags' && kind !== 'crates') solid.push([x, z, 3]); }
  };
  if (LAND.lay) LAND.lay({ rng, m, land, props, solid, strips, box, footprint, toWorld, samples, plot, put, building, solidShape, fence, along, measure, nearRoute, clearOf, roadDist });
  else layVillage();

  // block: cells nobody can walk or drive through. tall: cells that stop line of sight.
  const { x0, z0, cell, w, h } = MAP, block = new Uint8Array(w * h), tall = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    if (LAND.shut(x, z)) { block[j * w + i] = 1; if (LAND.high(x, z)) tall[j * w + i] = 1; }
    const ax = Math.abs(x), az = Math.abs(z); // yard walls and their gates
    if (((Math.abs(ax - COMPOUND) < 2.1 && az < COMPOUND + 2) || (Math.abs(az - COMPOUND) < 2.1 && ax < COMPOUND + 2)) && !LAND.gate(ax, az)) block[j * w + i] = 1;
  }
  const walls = block.slice(); // nature and yard walls so far
  for (const b of buildings) {
    const r = Math.hypot(b.hw, b.hd) + 3, i0 = Math.max(0, Math.floor((b.x - r - x0) / cell)), i1 = Math.min(w - 1, Math.floor((b.x + r - x0) / cell)), j0 = Math.max(0, Math.floor((b.z - r - z0) / cell)), j1 = Math.min(h - 1, Math.floor((b.z + r - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const [u, v] = toLocal(b, x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell), du = Math.abs(u), dv = Math.abs(v); if (du < b.hw + 2 && dv < b.hd + 2) block[j * w + i] = 1; if (du < b.hw && dv < b.hd) tall[j * w + i] = 1; }
  }
  // In the canyon, the streets and the fields of the newer maps the squad passes close to houses. Its way stays open right up to their walls.
  if (LAND.lay) for (const way of [m.route1, m.route2, ...(m.breach ? [m.breach.path] : [])]) for (let k = 1; k < way.length; k++) for (let i = 0; i < 24; i++) { const c = cellOf(way[k - 1][0] + (way[k][0] - way[k - 1][0]) * i / 24, way[k - 1][1] + (way[k][1] - way[k - 1][1]) * i / 24); if (c >= 0 && !tall[c] && !walls[c]) block[c] = 0; }
  // Cars also go round anything firmer than a fence. Armour only goes round buildings, big trees and the like.
  const car = block.slice(), tank = block.slice(); for (let c = 0; c < w * h; c++) if (walls[c] && !LAND.shut(...cellCentre(c))) tank[c] = 0;
  for (const p of props) { const need = strength(p), c = need > 1 && p.kind !== 'wall' && p.kind !== 'mudwall' && roadDist(p.x, p.z) > 4.6 ? cellOf(p.x, p.z) : -1; if (c >= 0) { car[c] = 1; if (need > 2) tank[c] = 1; } }
  for (const [x, z] of [...wood, ...solid]) { const c = cellOf(x, z); if (c >= 0) block[c] = 1; } // nobody drives through the trees
  // High walls: nobody goes through them or sees through them. The gates are wherever the squad's own way leads.
  const rough = new Uint8Array(w * h), breach = m.breach ? { ...m.breach, panels: props.filter((p) => p.weak), open: [] } : null;
  { const mine = new Set(); for (const p of props) if (p.high) { const b = footprint(p), n = Math.ceil(b.hd * 2 / 0.7); for (let i = 0; i <= n; i++) { const c = cellOf(...toWorld(b, 0, b.hd * (i / n * 2 - 1))); if (c >= 0 && !block[c]) mine.add(c); } }
    const gates = new Set(); for (const [way, shut] of [[m.route1], breach ? [breach.path, breach.charge] : [m.route2], ...(m.evac ? [[m.evac.path]] : [])]) for (let k = 1; k < way.length; k++) { const [ax, az] = way[k - 1], [bx, bz] = way[k], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5); for (let i = 0; i < n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n, later = shut && Math.hypot(x - shut[0], z - shut[1]) < 7; for (const [i2, j2] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = cellOf(x + i2 * cell, z + j2 * cell), [cx, cz] = cellCentre(c); if (!later && mine.has(c) && (!i2 && !j2 || Math.hypot(cx - x, cz - z) < 3)) gates.add(c); } } }
    if (breach) for (const c of mine) { const [x, z] = cellCentre(c); if (!gates.has(c) && Math.hypot(x - breach.wall[0], z - breach.wall[1]) < 5) breach.open.push(c); }
    for (const c of mine) if (!gates.has(c)) block[c] = car[c] = tank[c] = tall[c] = 1; }
  for (const p of props) if (p.bar) { const b = footprint(p); for (const u of [-0.8, 0, 0.8]) for (const v of [-0.8, 0, 0.8]) { const c = cellOf(...toWorld(b, u * b.hw, v * b.hd)); if (c >= 0) car[c] = 1; } } // barricades: cars weave between them, people climb over
  const { plots, rows, high, cell: cropCell } = plant({ map: MAP, fields: FIELDS, strips, bales: props.filter((p) => p.kind === 'bale'), things: [...props.map(footprint), ...buildings], blocked: (x, z) => roadDist(x, z) < ROAD / 2 + 1.6 || LAND.bare(x, z) || [m.insert.to, m.exfil.to, ...(LAND.lay ? m.spare : [...SPOTS.boat, ...SPOTS.helicopter])].some(([a, b]) => Math.hypot(x - a, z - b) < 14) });
  return { ...m, missionKey, land: LAND.name, sea: !!LAND.sea, hot: LAND.hot ?? null, holes: LAND.holes ?? [], edge: LAND.edge ?? null, ponds: LAND.ponds ?? [], wet: LAND.wet, falls: LAND.falls ?? [], breach, rough, props, buildings, gardens, strips, drives, wires, block, car, tank, tall, plots, rows, crops: high, cropCell };
}
export const cellOf = (x, z) => {
  const i = Math.floor((x - MAP.x0) / MAP.cell), j = Math.floor((z - MAP.z0) / MAP.cell);
  return i < 0 || j < 0 || i >= MAP.w || j >= MAP.h ? -1 : j * MAP.w + i;
};
export const cellCentre = (c) => [MAP.x0 + ((c % MAP.w) + 0.5) * MAP.cell, MAP.z0 + (Math.floor(c / MAP.w) + 0.5) * MAP.cell];
export const isBlocked = (L, x, z, grid = L.block) => { const c = cellOf(x, z); return c < 0 || grid[c] === 1; };
// What it takes to flatten something: 1 any vehicle, 2 only armour, 3 nothing does.
const SOFT = new Set(['lamp', 'fence', 'bush', 'scrub', 'stall', 'tent']), FIRM = new Set(['derrick', 'pump', 'pipes', 'flare', 'wreck', 'container', 'guard', 'watertower', 'objective', 'rock', 'rock2', 'cave']), TREES = new Set(['tree', 'pine', 'poplar']);
export const strength = (p) => SOFT.has(p.kind) ? 1 : FIRM.has(p.kind) || (TREES.has(p.kind) && p.k >= 1.25) ? 3 : 2;
export function canSee(L, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 2.5);
  for (let k = 1; k < n; k++) { const c = cellOf(ax + (bx - ax) * k / n, az + (bz - az) * k / n); if (c >= 0 && L.tall[c]) return false; }
  return true;
}
const QUEUE = new Int32Array(MAP.w * MAP.h);
// Walking distance, in cells, from everywhere to one point. Enemies go downhill on it.
export function flowField(L, x, z, out, block = L.block) {
  const { w, h } = MAP, start = cellOf(x, z); out.fill(65535); if (start < 0) return out;
  const queue = QUEUE, size = w * h; let head = 0, tail = 0; queue[tail++] = start; out[start] = 0;
  // Spreads outwards one step at a time, so the first distance written to a cell is already the shortest.
  while (head < tail) {
    const c = queue[head++], d = out[c] + 1, i = c % w; let n;
    if (i > 0 && out[n = c - 1] === 65535 && !block[n]) { out[n] = d; queue[tail++] = n; }
    if (i < w - 1 && out[n = c + 1] === 65535 && !block[n]) { out[n] = d; queue[tail++] = n; }
    if ((n = c - w) >= 0 && out[n] === 65535 && !block[n]) { out[n] = d; queue[tail++] = n; }
    if ((n = c + w) < size && out[n] === 65535 && !block[n]) { out[n] = d; queue[tail++] = n; }
  }
  return out;
}
export function downhill(L, flow, x, z, block = L.block) {
  const { w } = MAP, c = cellOf(x, z); if (c < 0) return null;
  let best = flow[c], pick = -1;
  for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const n = c + i + j * w; if (n < 0 || n >= flow.length || Math.abs((n % w) - (c % w)) > 1 || block[n]) continue;
    if (i && j && (block[c + i] || block[c + j * w])) continue; // no cutting corners
    if (flow[n] < best) { best = flow[n]; pick = n; }
  }
  return pick < 0 ? null : cellCentre(pick);
}
