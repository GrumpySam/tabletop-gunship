// The village: hills, dirt roads, houses, strip fields and woods, and the maps enemies use to find their way and see.
import { makeRng } from './rng.js';

const wrapNoise = (() => { const r = makeRng(77), t = Float32Array.from({ length: 4096 }, () => r.next() * 2 - 1); return (i, j) => t[((i & 63) + (j & 63) * 64)]; })();
// Smooth random bumps between -1 and 1. size: metres between bumps.
export function noise(x, z, size) {
  x /= size; z /= size; const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (wrapNoise(i, j) * (1 - a) + wrapNoise(i + 1, j) * a) * (1 - b) + (wrapNoise(i, j + 1) * (1 - a) + wrapNoise(i + 1, j + 1) * a) * b;
}
export const COAST_Z = 150;
export const coastAt = (x) => COAST_Z + 6 * Math.sin(x * 0.031 + 0.6) + 3 * Math.sin(x * 0.083) + 1.5 * Math.sin(x * 0.21);
export const COMPOUND = 20; // half-width of the walled yard, centred on the origin
export const OBJECTIVE = { x: 12, z: 9, yaw: 0.35 }; // the radar truck
export const ROAD = 7; // width of a dirt road
export const MAP = { x0: -400, z0: -480, cell: 4, w: 200, h: 160 };

// Bend a line of points into a curve that still passes through each of them.
function curve(pts, step = 6) {
  const out = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[Math.min(pts.length - 1, k + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let i = 0; i < n; i++) { const t = i / n, q = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); out.push([q(0), q(1)]); }
  }
  out.push(pts[pts.length - 1]); return out;
}
const LANES = {
  beachWest: [[-44, 141], [-31, 122], [-39, 98], [-30, 74], [-34, 55], [-16, 45], [0, 36]],
  yard: [[0, 36], [0, 0], [0, -36]],
  hillEast: [[0, -36], [5, -48], [21, -60], [22, -78], [11, -94], [17, -112], [35, -124], [44, -142]],
  beachEast: [[0, 36], [17, 41], [39, 49], [45, 68], [58, 90], [49, 118], [44, 146]],
  hillWest: [[0, -36], [-16, -43], [-37, -53], [-41, -74], [-54, -94], [-57, -118], [-44, -142]],
  northEast: [[44, -142], [66, -190], [58, -244], [42, -330], [44, -480]],
  northWest: [[-44, -142], [-72, -190], [-94, -250], [-78, -350], [-74, -480]],
  west: [[-400, 80], [-300, 70], [-214, 55], [-150, 68], [-90, 61], [-34, 55]],
  east: [[39, 49], [92, 60], [142, 52], [198, 66], [300, 56], [400, 42]],
  ridge: [[-400, -126], [-290, -106], [-192, -99], [-120, -106], [-54, -94], [-20, -99], [11, -94], [62, -103], [122, -119], [182, -115], [290, -100], [400, -84]],
  farWest: [[-192, -99], [-206, -42], [-196, 8], [-214, 55]], farEast: [[182, -115], [197, -60], [186, 2], [198, 66]],
  north: [[-94, -250], [-20, -236], [58, -244], [180, -264], [300, -270]],
  lane1: [[45, 68], [80, 88], [122, 86]], lane2: [[-41, -74], [-78, -60], [-118, -68]], lane3: [[-39, 98], [-76, 104], [-104, 94]], lane4: [[62, -103], [78, -72], [74, -44]], // farm tracks
};
const PATH = Object.fromEntries(Object.entries(LANES).map(([k, v]) => [k, curve(v)]));
export const ROADS = Object.values(PATH);
// Strip fields: long narrow plots side by side. [x, z, width, depth, turn, strips]
const PLOTS = [[-124, 4, 78, 66, 0.12, 6], [126, -24, 76, 78, -0.2, 7], [-128, -164, 74, 80, 0.35, 6], [128, -190, 84, 72, -0.15, 7], [138, 116, 62, 30, 0.1, 4], [-150, 112, 60, 34, -0.12, 4], [-292, -18, 100, 96, 0.08, 7], [292, -20, 110, 108, -0.1, 8], [-14, -186, 62, 52, 0.25, 5], [-270, -210, 100, 90, 0.4, 7], [-20, -320, 80, 90, -0.2, 6]];
export const FIELDS = PLOTS.map(([x, z, w, d, yaw, strips], n) => {
  const c = Math.cos(yaw), s = Math.sin(yaw), skew = (k) => 1 + noise(n * 9.1 + k * 3.7, k * 5.3, 1) * 0.16;
  return { x, z, yaw, strips, pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j], k) => { const a = i * w / 2 * skew(k), b = j * d / 2 * skew(k + 4); return [x + a * c + b * s, z - a * s + b * c]; }) };
});
// How far outside a field a point is; negative inside.
const fieldDist = (f, x, z) => { let d = -Infinity; f.pts.forEach(([ax, az], k) => { const [bx, bz] = f.pts[(k + 1) % 4], l = Math.hypot(bx - ax, bz - az); d = Math.max(d, ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l); }); return d; };
const inField = (x, z, m = 0) => FIELDS.some((f) => fieldDist(f, x, z) < m);

const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export const PEAK = 18;
const rawHeight = (x, z) => {
  const shore = coastAt(x) - 4; if (z > shore) return Math.max(-3, (shore - z) * 0.25);
  const land = 8.5 + noise(x + 31, z, 95) * 6.5 + noise(x, z + 17, 42) * 2.6 + noise(x, z, 19) * 0.7, flat = smooth((Math.hypot(x, z) - 26) / 34);
  return smooth((shore - 6 - z) / 60) * Math.max(0.5, Math.min(PEAK - 0.5, 8 + (land - 8) * flat));
};
// Heights are kept on an 8 m grid, the same one the ground is drawn with, so feet and wheels meet the surface.
export const STEP = 8;
const HW = MAP.w * MAP.cell / STEP + 1, HH = MAP.h * MAP.cell / STEP + 1, HG = Float32Array.from({ length: HW * HH }, (_, i) => rawHeight(MAP.x0 + (i % HW) * STEP, MAP.z0 + Math.floor(i / HW) * STEP));
export function heightAt(x, z) {
  const u = Math.max(0, Math.min(HW - 1.001, (x - MAP.x0) / STEP)), v = Math.max(0, Math.min(HH - 1.001, (z - MAP.z0) / STEP)), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * HW + i;
  return (HG[p] * (1 - a) + HG[p + 1] * a) * (1 - b) + (HG[p + HW] * (1 - a) + HG[p + HW + 1] * a) * b;
}

// To add a transport, give it a kind here, a mesh in view/models.js, and use it in MISSIONS.
export const TRANSPORTS = {
  boat: { cruise: 0, landed: 0, sea: true },
  helicopter: { cruise: 34, landed: 0, sea: false },
};
export const MISSIONS = {
  boatIn: {
    insert: { kind: 'boat', from: [-59, 290], to: [-44, 156] },
    route1: [...PATH.beachWest, [0, 0]], route2: [[0, 0], ...PATH.hillEast.slice(0, -1), [44, -140]],
    exfil: { kind: 'helicopter', from: [170, -270], to: [44, -156] },
  },
  heloIn: {
    insert: { kind: 'helicopter', from: [-170, -280], to: [-44, -156] },
    route1: [...[...PATH.hillWest].reverse(), [0, 0]], route2: [[0, 0], ...PATH.beachEast.slice(0, -1), [44, 144]],
    exfil: { kind: 'boat', from: [74, 290], to: [44, 159] },
  },
};
const segDist = (x, z, [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
// Distance to the nearest road, up to 40 m, on a 2 m grid.
const RW = MAP.w * MAP.cell / 2, RH = MAP.h * MAP.cell / 2, RD = new Float32Array(RW * RH).fill(40);
for (const r of ROADS) for (let k = 1; k < r.length; k++) {
  const a = r[k - 1], b = r[k], i0 = Math.max(0, (Math.min(a[0], b[0]) - 40 - MAP.x0) / 2 | 0), i1 = Math.min(RW - 1, (Math.max(a[0], b[0]) + 40 - MAP.x0) / 2 | 0), j0 = Math.max(0, (Math.min(a[1], b[1]) - 40 - MAP.z0) / 2 | 0), j1 = Math.min(RH - 1, (Math.max(a[1], b[1]) + 40 - MAP.z0) / 2 | 0);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = segDist(MAP.x0 + i * 2 + 1, MAP.z0 + j * 2 + 1, a, b); if (d < RD[j * RW + i]) RD[j * RW + i] = d; }
}
export const roadDist = (x, z) => { const i = (x - MAP.x0) / 2 | 0, j = (z - MAP.z0) / 2 | 0; return i < 0 || j < 0 || i >= RW || j >= RH ? 40 : RD[j * RW + i]; };

// Buildings may stand at any angle. These convert between the world and a building's own axes.
export const toLocal = (b, x, z) => { const c = b.c ?? 1, s = b.s ?? 0, dx = x - b.x, dz = z - b.z; return [dx * c - dz * s, dx * s + dz * c]; };
export const toWorld = (b, u, v) => { const c = b.c ?? 1, s = b.s ?? 0; return [b.x + u * c + v * s, b.z - u * s + v * c]; };
// Footprint, wall height and roof rise of each model, in metres before scaling.
const KINDS = { house1: [12.4, 9, 3.5, 3.7], house2: [13.4, 8.6, 3.4, 3.9], house3: [10.6, 8.8, 5.6, 3.1], ruin: [11.2, 9, 3, 0.5], barn: [20, 12, 4.6, 4.4], shed: [6, 5.4, 2.7, 0.4], block: [19, 10, 7.4, 0], nave: [13, 24, 8, 5.2], tower: [7.6, 7.6, 17, 12] };
export const BUILD_SCALE = 1.2;

export function makeLevel(missionKey, seed) {
  const rng = makeRng(seed * 7919 + 17), m = MISSIONS[missionKey], buildings = [], props = [], gardens = [], wires = [], solid = [];
  const zones = [m.insert, m.exfil].filter((t) => !TRANSPORTS[t.kind].sea).map((t) => t.to), route = [...m.route1, ...m.route2];
  const nearRoute = (x, z, r) => route.some((p) => Math.hypot(p[0] - x, p[1] - z) < r);
  const clearOf = (x, z, r) => z + r < coastAt(x) - 14 && !(Math.abs(x) - r < COMPOUND + 5 && Math.abs(z) - r < COMPOUND + 5) && !zones.some(([a, b]) => Math.hypot(x - a, z - b) < 24 + r);
  const inside = (x, z, r) => buildings.some((b) => { if (Math.abs(x - b.x) > 24 || Math.abs(z - b.z) > 24) return false; const [u, v] = toLocal(b, x, z); return Math.abs(u) < b.hw + r && Math.abs(v) < b.hd + r; });
  const apart = (a, b, gap) => { for (const q of [a, b]) for (const [ax, az] of [[q.c, -q.s], [q.s, q.c]]) { const reach = (o) => o.hw * Math.abs(o.c * ax - o.s * az) + o.hd * Math.abs(o.s * ax + o.c * az); if (Math.abs((a.x - b.x) * ax + (a.z - b.z) * az) > reach(a) + reach(b) + gap) return true; } return false; };
  // y1 is the height that stops rounds. drawn: which model to show, if any.
  const building = (kind, x, z, yaw, { join = false, drawn = kind, gap = 3.5 } = {}) => {
    const [w, d, wall, rise] = KINDS[kind], k = BUILD_SCALE * rng.range(0.94, 1.06), b = { x, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw), hw: w / 2 * k, hd: d / 2 * k, kind: drawn, k };
    if (join) b.k = BUILD_SCALE, b.hw = w / 2 * BUILD_SCALE, b.hd = d / 2 * BUILD_SCALE;
    if (!clearOf(x, z, Math.min(b.hw, b.hd)) || inField(x, z, 2)) return null;
    const spots = []; for (const i of [-1, -0.5, 0, 0.5, 1]) for (const j of [-1, 0, 1]) spots.push(toWorld(b, i * b.hw, j * b.hd));
    if (spots.some(([a, c]) => roadDist(a, c) < ROAD / 2 + 3.2 || !clearOf(a, c, 0) || inField(a, c, 0.5))) return null;
    if (!join && buildings.some((o) => !apart(o, b, gap))) return null;
    const hs = spots.map(([a, c]) => heightAt(a, c)), top = Math.max(...hs); Object.assign(b, { base: top - 0.15, y0: Math.min(...hs) - 0.5, eave: top + wall * b.k, y1: top + (wall + rise * 0.55) * b.k, shade: rng.range(0.78, 1.12) });
    buildings.push(b); return b;
  };
  // The church stands on the green beside the walled yard. The tower only adds a shape for rounds and sight.
  const nave = building('nave', 45, -9, 0.22, { join: true, drawn: 'church' }); if (nave) { const [x, z] = toWorld(nave, 0, 16 * BUILD_SCALE), t = building('tower', x, z, 0.22, { join: true, drawn: null }); if (t) t.base = nave.base; }
  building('block', -46, 14, Math.PI / 2 - 0.12, {});
  // Homesteads string out along the lanes: tight and irregular in the middle, thinning into the fields.
  for (const r of ROADS) for (const side of [-1, 1]) {
    let next = rng.range(4, 18), run = 0;
    for (let k = 1; k < r.length; k++) {
      const [ax, az] = r[k - 1], [bx, bz] = r[k], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
      for (; next < run + l; ) {
        const t = next - run, cx = ax + ux * t, cz = az + uz * t, out = Math.hypot(cx, cz), dense = 0.95 - smooth((out - 85) / 120) * 0.85 + noise(cx, cz, 60) * 0.35; next += rng.range(15, 27);
        if (rng.next() > dense) { next += rng.range(4, 22); continue; }
        const nx = -uz * side, nz = ux * side, kind = ['house1', 'house1', 'house2', 'house2', 'house3', 'barn', 'ruin'][rng.next() < 0.85 ? rng.int(0, 4) : rng.next() < 0.6 ? 5 : 6];
        // Fronts face the lane; about a third stand gable-end on, the old way.
        const off = rng.range(kind === 'barn' ? 19 : 14, kind === 'barn' ? 26 : 23), face = Math.atan2(-nx, -nz), yaw = face + rng.range(-0.16, 0.16) + (rng.next() < 0.35 ? Math.PI / 2 : 0), b = building(kind, cx + nx * off, cz + nz * off, yaw);
        if (!b) { next -= rng.range(2, 8); continue; }
        const at = (u, v) => [b.x + ux * u + nx * v, b.z + uz * u + nz * v]; // u along the lane, v away from it
        if (rng.next() < 0.7) { const [x, z] = at(rng.range(-10, 10), rng.range(13, 20)); building('shed', x, z, face + rng.range(-0.3, 0.3) + (rng.next() < 0.5 ? Math.PI / 2 : 0), { gap: 2 }); }
        if (rng.next() < 0.75) { // the plot: fence, vegetable beds, fruit trees
          const w = rng.range(11, 15), back = rng.range(20, 28), front = -off + 6.4, line = (u0, v0, u1, v1) => { const n = Math.floor(Math.hypot(u1 - u0, v1 - v0) / 4.4); for (let q = 0; q < n; q++) { const f = (q + 0.5) / n, [x, z] = at(u0 + (u1 - u0) * f, v0 + (v1 - v0) * f), [x1, z1] = at(u1, v1), [x0, z0] = at(u0, v0); if (rng.next() < 0.94 && clearOf(x, z, 2) && roadDist(x, z) > 5.4 && !inside(x, z, 1.2) && !inField(x, z)) props.push({ kind: 'fence', x, z, k: 1, yaw: Math.atan2(x1 - x0, z1 - z0) }); } };
          line(-w, front, -w, back); line(w, back, w, front); line(w, back, -w, back); line(-w, front, -2.5, front); line(3.5, front, w, front);
          const [gx, gz] = at(rng.range(-4, 4), back - 6); if (clearOf(gx, gz, 6) && roadDist(gx, gz) > 9) gardens.push({ x: gx, z: gz, w: rng.range(9, 15), d: rng.range(6, 9), yaw: face });
          for (let q = rng.int(1, 4); q > 0; q--) { const [x, z] = at(rng.range(-w + 2, w - 2), rng.range(8, back - 1)); if (clearOf(x, z, 2) && roadDist(x, z) > 6.5 && !inside(x, z, 2.4) && !nearRoute(x, z, 9)) props.push({ kind: 'tree2', x, z, k: rng.range(0.8, 1.15), yaw: rng.range(0, 6) }); }
          if (rng.next() < 0.3) { const [x, z] = at(rng.range(-8, 8), rng.range(9, 16)), pick = rng.next() < 0.5 ? 'stack' : 'well'; if (clearOf(x, z, 2) && !inside(x, z, 2.2) && roadDist(x, z) > 7) props.push({ kind: pick, x, z, k: 1.15, yaw: rng.range(0, 6) }); }
        }
        if (rng.next() < 0.2) { const px = cx + nx * 5.4, pz = cz + nz * 5.4; if (clearOf(px, pz, 3) && !nearRoute(px, pz, 4.6) && !inside(px, pz, 3)) props.push({ kind: 'car', x: px, z: pz, k: 1.35, yaw: Math.atan2(ux, uz) + (rng.next() < 0.5 ? Math.PI : 0) + rng.range(-0.1, 0.1), tint: rng.int(0, 4) }); }
      }
      run += l;
    }
  }
  // Power lines follow the main lanes.
  for (const key of ['beachWest', 'hillEast', 'west', 'east', 'ridge', 'hillWest']) {
    const r = PATH[key]; let last = null, run = 0, next = 10;
    for (let k = 1; k < r.length; k++) { const [ax, az] = r[k - 1], [bx, bz] = r[k], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
      while (next < run + l) { const t = next - run, x = ax + ux * t + uz * 5.6, z = az + uz * t - ux * 5.6, yaw = Math.atan2(ux, uz); next += 31; if (roadDist(x, z) < 4.4 || !clearOf(x, z, 1) || inside(x, z, 1)) { last = null; continue; } const p = { kind: 'pole', x, z, k: 1.1, yaw }; props.push(p); if (last) wires.push([last, p]); last = p; }
      run += l; }
  }
  for (const f of FIELDS) { // round bales in loose rows, and scrub along the edges
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw), u = rng.range(-14, 14); if (rng.next() < 0.8) for (let k = -3; k <= 3; k++) for (const o of [0, 13]) { const a = u + o + rng.range(-1.5, 1.5), b = k * 9 + rng.range(-2, 2), x = f.x + a * c + b * s, z = f.z - a * s + b * c; if (rng.next() < 0.7 && fieldDist(f, x, z) < -3 && clearOf(x, z, 2)) props.push({ kind: 'bale', x, z, k: 1.25, yaw: f.yaw + rng.range(-0.5, 0.5) }); }
    f.pts.forEach(([ax, az], k) => { const [bx, bz] = f.pts[(k + 1) % 4], l = Math.hypot(bx - ax, bz - az); for (let t = 2; t < l; t += rng.range(4, 9)) { const x = ax + (bx - ax) * t / l + rng.range(-1.6, 1.6), z = az + (bz - az) * t / l + rng.range(-1.6, 1.6); if (noise(x, z, 34) < -0.05 || !clearOf(x, z, 2) || roadDist(x, z) < 8 || inside(x, z, 2.5) || nearRoute(x, z, 12)) continue; const tall = rng.next() < 0.3; props.push({ kind: tall ? 'tree' : 'bush', x, z, k: tall ? rng.range(0.9, 1.4) : rng.range(1.1, 2), yaw: rng.range(0, 6) }); } });
  }
  // Woods gather in patches with ragged edges: pine on the high ground, broadleaf below. Poplars line the outer roads.
  const wood = [];
  for (let gx = MAP.x0 + 5; gx < MAP.x0 + MAP.w * MAP.cell - 5; gx += 7.5) for (let gz = MAP.z0 + 5; gz < 138; gz += 7.5) {
    const x = gx + rng.range(-3.4, 3.4), z = gz + rng.range(-3.4, 3.4), out = Math.hypot(x, z), thick = noise(x, z + 200, 82) + noise(x, z, 24) * 0.4 + Math.min(0.25, (out - 130) / 500), deep = out > 88 && thick > 0.3;
    if (rng.next() > (deep ? 0.86 : thick > 0.12 ? 0.16 : out < 170 ? 0.05 : 0.03)) continue;
    if (!clearOf(x, z, 3) || roadDist(x, z) < 9 || nearRoute(x, z, 15) || inField(x, z, 3) || inside(x, z, 4)) continue;
    const pine = noise(x + 90, z, 70) > 0.05, kind = pine ? 'pine' : rng.next() < 0.75 ? 'tree' : 'tree2'; props.push({ kind, x, z, k: rng.range(0.95, 1.55) * (pine ? 1.15 : 1), yaw: rng.range(0, 6) }); if (deep) wood.push([x, z]);
    if (!deep && rng.next() < 0.5) props.push({ kind: 'bush', x: x + rng.range(-4, 4), z: z + rng.range(-4, 4), k: rng.range(0.9, 1.6), yaw: rng.range(0, 6) });
  }
  for (const key of ['west', 'east', 'ridge', 'north']) PATH[key].forEach(([x, z], k, r) => { if (!k || Math.hypot(x, z) < 125 || noise(x, z, 90) < 0) return; const [px, pz] = r[k - 1], l = Math.hypot(x - px, z - pz) || 1; const side = key.length % 2 ? 1 : -1, a = x + (z - pz) / l * 8.5 * side, b = z - (x - px) / l * 8.5 * side; if (rng.next() < 0.85 && clearOf(a, b, 2) && roadDist(a, b) > 7 && !inside(a, b, 3)) props.push({ kind: 'poplar', x: a, z: b, k: rng.range(1, 1.4), yaw: rng.range(0, 6) }); });
  if (clearOf(-66, 34, 3) && !inside(-66, 34, 3)) props.push({ kind: 'watertower', x: -66, z: 34, k: 1.25, yaw: 0.4 });
  // The yard: a radar site behind concrete walls.
  props.push({ kind: 'objective', ...OBJECTIVE, k: 1.35 });
  for (const s of [-1, 1]) for (const t of [-1, 1]) for (const k of [8.45, 13.05, 17.65]) props.push({ kind: 'wall', x: t * k, z: s * COMPOUND, k: 1.12, yaw: 0 }, { kind: 'wall', x: s * COMPOUND, z: t * k, k: 1.12, yaw: Math.PI / 2 });
  for (const [kind, x, z, yaw, k] of [['container', -15.6, -11, 0.05, 1.2], ['container', -12.4, -13.5, 1.45, 1.2], ['guard', 16.6, -16.4, 0.8, 1.2], ['guard', -16.4, 16.4, -2.3, 1.2], ['crates', -14.5, 5, 0.6, 1.3], ['crates', 14.5, -8, 2, 1.3], ['sandbags', 9.5, 24.5, 0, 1.5], ['sandbags', -9.5, -24.5, Math.PI, 1.5], ['sandbags', 24.6, 9.5, Math.PI / 2, 1.5], ['sandbags', -24.6, -9.5, -Math.PI / 2, 1.5]]) { props.push({ kind, x, z, yaw, k }); if (kind !== 'sandbags' && kind !== 'crates') solid.push([x, z, 3]); }

  // block: cells nobody can walk or drive through. tall: cells that stop line of sight.
  const { x0, z0, cell, w, h } = MAP, block = new Uint8Array(w * h), tall = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    if (z > coastAt(x) - 3) block[j * w + i] = 1;
    const ax = Math.abs(x), az = Math.abs(z); // yard walls, with a gate in the middle of each side
    if ((Math.abs(ax - COMPOUND) < 2.1 && az > 6 && az < COMPOUND + 2) || (Math.abs(az - COMPOUND) < 2.1 && ax > 6 && ax < COMPOUND + 2)) block[j * w + i] = 1;
  }
  for (const b of buildings) {
    const r = Math.hypot(b.hw, b.hd) + 3, i0 = Math.max(0, Math.floor((b.x - r - x0) / cell)), i1 = Math.min(w - 1, Math.floor((b.x + r - x0) / cell)), j0 = Math.max(0, Math.floor((b.z - r - z0) / cell)), j1 = Math.min(h - 1, Math.floor((b.z + r - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const [u, v] = toLocal(b, x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell), du = Math.abs(u), dv = Math.abs(v); if (du < b.hw + 2 && dv < b.hd + 2) block[j * w + i] = 1; if (du < b.hw && dv < b.hd) tall[j * w + i] = 1; }
  }
  for (const [x, z] of [...wood, ...solid]) { const c = cellOf(x, z); if (c >= 0) block[c] = 1; } // nobody drives through the trees
  return { ...m, missionKey, props, buildings, gardens, wires, block, tall };
}
export const cellOf = (x, z) => {
  const i = Math.floor((x - MAP.x0) / MAP.cell), j = Math.floor((z - MAP.z0) / MAP.cell);
  return i < 0 || j < 0 || i >= MAP.w || j >= MAP.h ? -1 : j * MAP.w + i;
};
export const cellCentre = (c) => [MAP.x0 + ((c % MAP.w) + 0.5) * MAP.cell, MAP.z0 + (Math.floor(c / MAP.w) + 0.5) * MAP.cell];
export const isBlocked = (L, x, z) => { const c = cellOf(x, z); return c < 0 || L.block[c] === 1; };
export function canSee(L, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 2.5);
  for (let k = 1; k < n; k++) { const c = cellOf(ax + (bx - ax) * k / n, az + (bz - az) * k / n); if (c >= 0 && L.tall[c]) return false; }
  return true;
}
// Walking distance, in cells, from everywhere to one point. Enemies go downhill on it.
export function flowField(L, x, z, out) {
  const { w, h } = MAP, start = cellOf(x, z); out.fill(65535); if (start < 0) return out;
  const queue = new Int32Array(w * h); let head = 0, tail = 0; queue[tail++] = start; out[start] = 0;
  while (head < tail) {
    const c = queue[head++], i = c % w, j = (c / w) | 0, d = out[c] + 1;
    if (i > 0 && !L.block[c - 1] && out[c - 1] > d) { out[c - 1] = d; queue[tail++] = c - 1; }
    if (i < w - 1 && !L.block[c + 1] && out[c + 1] > d) { out[c + 1] = d; queue[tail++] = c + 1; }
    if (j > 0 && !L.block[c - w] && out[c - w] > d) { out[c - w] = d; queue[tail++] = c - w; }
    if (j < h - 1 && !L.block[c + w] && out[c + w] > d) { out[c + w] = d; queue[tail++] = c + w; }
  }
  return out;
}
export function downhill(L, flow, x, z) {
  const { w } = MAP, c = cellOf(x, z); if (c < 0) return null;
  let best = flow[c], pick = -1;
  for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const n = c + i + j * w; if (n < 0 || n >= flow.length || Math.abs((n % w) - (c % w)) > 1 || L.block[n]) continue;
    if (i && j && (L.block[c + i] || L.block[c + j * w])) continue; // no cutting corners
    if (flow[n] < best) { best = flow[n]; pick = n; }
  }
  return pick < 0 ? null : cellCentre(pick);
}
