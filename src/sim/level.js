// The village: hills, dirt roads, houses, fields and woods, and the maps enemies use to find their way and see.
import { makeRng } from './rng.js';

export const COAST_Z = 150;
export const coastAt = (x) => COAST_Z + 5 * Math.sin(x * 0.045) + 2.5 * Math.sin(x * 0.13);
export const COMPOUND = 20; // half-width of the walled plaza, centred on the origin
export const ROAD = 7; // width of a dirt road
// Dirt roads as lines of points. The squad's routes run along them.
export const ROADS = [
  [[-44, 146], [-32, 98], [-36, 56], [0, 36], [0, -36], [20, -58], [10, -92], [44, -142], [62, -240], [40, -480]],
  [[0, 36], [42, 50], [54, 92], [44, 146]],
  [[0, -36], [-38, -54], [-54, -94], [-44, -142], [-92, -250], [-70, -480]],
  [[-400, 74], [-210, 58], [-36, 56]], [[42, 50], [200, 66], [400, 40]],
  [[-400, -120], [-190, -98], [-54, -94], [10, -92], [180, -116], [400, -86]],
  [[-190, -98], [-210, 58]], [[180, -116], [200, 66]], [[-92, -250], [62, -240], [300, -270]],
];
export const FIELDS = [[-128, 6, 62, 74], [118, -26, 74, 92], [-122, -160, 70, 76], [122, -178, 78, 74], [128, 100, 70, 40], [-122, 100, 70, 44], [-290, -20, 90, 100], [292, -20, 100, 110], [-20, -190, 60, 60]]; // [x, z, width, depth]
export const MAP = { x0: -400, z0: -480, cell: 4, w: 200, h: 160 };

const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export const PEAK = 18;
// Ground height in metres. Rolls between 0 and PEAK inland and flattens to the beach.
export function heightAt(x, z) {
  const shore = coastAt(x) - 4;
  if (z > shore) return Math.max(-3, (shore - z) * 0.25);
  return smooth((shore - 6 - z) / 60) * (9 + 7.5 * Math.sin(x * 0.031 + 1) * Math.cos(z * 0.027) + 1.5 * Math.sin((x + z) * 0.05));
}

// To add a transport, give it a kind here, a mesh in view/models.js, and use it in MISSIONS.
export const TRANSPORTS = {
  boat: { cruise: 0, landed: 0, sea: true },
  helicopter: { cruise: 34, landed: 0, sea: false },
};
export const MISSIONS = {
  boatIn: {
    insert: { kind: 'boat', from: [-59, 290], to: [-44, 156] },
    route1: [[-44, 141], [-32, 98], [-36, 56], [0, 36], [0, 0]],
    route2: [[0, 0], [0, -36], [20, -58], [10, -92], [44, -140]],
    exfil: { kind: 'helicopter', from: [170, -270], to: [44, -156] },
  },
  heloIn: {
    insert: { kind: 'helicopter', from: [-170, -280], to: [-44, -156] },
    route1: [[-44, -140], [-54, -94], [-38, -54], [0, -36], [0, 0]],
    route2: [[0, 0], [0, 36], [42, 50], [54, 92], [44, 141]],
    exfil: { kind: 'boat', from: [74, 290], to: [44, 158] },
  },
};
const segDist = (x, z, [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};

export function makeLevel(missionKey, seed) {
  const rng = makeRng(seed * 7919 + 17), m = MISSIONS[missionKey], buildings = [], props = [];
  const zones = [m.insert, m.exfil].filter((t) => !TRANSPORTS[t.kind].sea).map((t) => t.to);
  const routeDist = (x, z) => { let d = Infinity; for (const line of [m.route1, m.route2]) for (let k = 1; k < line.length; k++) d = Math.min(d, segDist(x, z, line[k - 1], line[k])); return d; };
  const clearOf = (x, z, r) => z + r < coastAt(x) - 14 && !(Math.abs(x) - r < COMPOUND + 5 && Math.abs(z) - r < COMPOUND + 5) && !zones.some(([a, b]) => Math.hypot(x - a, z - b) < 24 + r);
  const roadDist = (x, z) => { let d = Infinity; for (const r of ROADS) for (let k = 1; k < r.length; k++) d = Math.min(d, segDist(x, z, r[k - 1], r[k])); return d; };
  const inField = (x, z, m = 0) => FIELDS.some(([a, b, w, d]) => Math.abs(x - a) < w / 2 + m && Math.abs(z - b) < d / 2 + m);
  // roof: 'gable' for houses and barns, 'dome' for the church tower. y1 is the height that stops rounds.
  const building = (x, z, w, d, wall, rise, roof = 'gable') => {
    if (!clearOf(x, z, Math.max(w, d) / 2) || roadDist(x, z) < Math.min(w, d) / 2 + ROAD / 2 + 2.5 || inField(x, z, 1)) return false;
    // Keep every wall well back from the road, whatever angle the road runs at.
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (roadDist(x + i * w / 2, z + j * d / 2) < ROAD / 2 + 3) return false;
    if (roof === 'gable' && buildings.some((b) => Math.abs(b.x - x) < b.hw + w / 2 + 3.5 && Math.abs(b.z - z) < b.hd + d / 2 + 3.5)) return false;
    const hs = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([i, j]) => heightAt(x + i * w / 2, z + j * d / 2)), eave = Math.max(...hs) + wall;
    buildings.push({ x, z, hw: w / 2, hd: d / 2, y0: Math.min(...hs) - 0.5, eave, rise, roof, y1: eave + rise * 0.55, shade: rng.range(0.7, 1.2) }); return true;
  };
  // The church stands beside the walled yard, its tower at one end.
  building(40, 2, 13, 24, 8, 6); building(40, 18, 8, 8, 17, 9, 'dome');
  // Houses and barns line the roads, close together in the middle and scattered further out.
  for (const r of ROADS) for (let k = 1; k < r.length; k++) {
    const [ax, az] = r[k - 1], [bx, bz] = r[k], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
    for (let t = 9; t < l; t += rng.range(17, 24)) for (const side of [-1, 1]) {
      const cx = ax + ux * t, cz = az + uz * t, out = Math.hypot(cx, cz);
      if (rng.next() > (out < 150 ? 0.88 : out < 230 ? 0.5 : 0.22)) continue;
      const off = rng.range(12.5, 17), x = cx - uz * off * side, z = cz + ux * off * side, barn = rng.next() < 0.16, along = rng.next() < 0.6 === Math.abs(ux) > Math.abs(uz), a = barn ? rng.range(18, 23) : rng.range(11, 15), b = barn ? rng.range(11, 13) : rng.range(8.5, 11);
      if (!building(x, z, along ? a : b, along ? b : a, barn ? 5.5 : rng.range(4, 5.2), barn ? 5 : rng.range(3.6, 5))) continue;
      const sx = x - uz * 15 * side + rng.range(-5, 5), sz = z + ux * 15 * side + rng.range(-5, 5); if (rng.next() < 0.55) building(sx, sz, rng.range(5.2, 7), rng.range(5.2, 6.5), 3, 2); // a shed behind
      const fx = x - uz * 12 * side, fz = z + ux * 12 * side; // yard fence along the back
      for (let q = -2; q <= 2; q++) { const px = fx + ux * q * 4.4, pz = fz + uz * q * 4.4; if (clearOf(px, pz, 2) && roadDist(px, pz) > 6 && !buildings.some((c) => Math.abs(c.x - px) < c.hw + 2 && Math.abs(c.z - pz) < c.hd + 2)) props.push({ kind: 'fence', x: px, z: pz, r: 1, h: 1, yaw: Math.atan2(ux, uz) }); }
      if (rng.next() < 0.16 && roadDist(cx, cz) < 1) { const px = cx - uz * 4.6 * side, pz = cz + ux * 4.6 * side; if (clearOf(px, pz, 3) && routeDist(px, pz) > 4) props.push({ kind: 'car', x: px, z: pz, r: 1, h: 1, yaw: Math.atan2(ux, uz) }); }
    }
  }
  for (const [x, z, w, d] of FIELDS) for (let k = 0; k < 7; k++) { const a = x + rng.range(-0.42, 0.42) * w, b = z + rng.range(-0.42, 0.42) * d; if (clearOf(a, b, 2)) props.push({ kind: 'bale', x: a, z: b, r: 1.5, h: 1.5, yaw: rng.range(0, 3) }); }
  // Woods close in around the village; single trees stand between the houses.
  const wood = [];
  for (let gx = MAP.x0 + 5; gx < MAP.x0 + MAP.w * MAP.cell - 5; gx += 8.5) for (let gz = MAP.z0 + 5; gz < 135; gz += 8.5) {
    const x = gx + rng.range(-3, 3), z = gz + rng.range(-3, 3), out = Math.hypot(x, z), thick = Math.sin(x * 0.021 + 1.7) * Math.cos(z * 0.019) + 0.5 * Math.sin(x * 0.05 + z * 0.043), deep = out > 105 && thick > 0.3;
    if (!deep && rng.next() > (out < 160 ? 0.13 : 0.05)) continue;
    const r = rng.range(2.6, 4.2); if (!clearOf(x, z, r) || roadDist(x, z) < r + 6.5 || routeDist(x, z) < 15 || inField(x, z, 3) || buildings.some((b) => Math.abs(b.x - x) < b.hw + r + 0.5 && Math.abs(b.z - z) < b.hd + r + 0.5)) continue;
    props.push({ kind: 'tree', x, z, r: r / 1.0, h: r * rng.range(3, 4), yaw: rng.range(0, 3) }); if (deep) wood.push([x, z]);
  }
  props.push({ kind: 'objective', x: 9, z: 7, r: 2.4, h: 5, yaw: 0 });

  // block: cells nobody can walk or drive through. tall: cells that stop line of sight.
  const { x0, z0, cell, w, h } = MAP, block = new Uint8Array(w * h), tall = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    if (z > coastAt(x) - 3) block[j * w + i] = 1;
    const ax = Math.abs(x), az = Math.abs(z); // yard walls, with a gate in the middle of each side
    if ((Math.abs(ax - COMPOUND) < 2.1 && az > 6 && az < COMPOUND + 2) || (Math.abs(az - COMPOUND) < 2.1 && ax > 6 && ax < COMPOUND + 2)) block[j * w + i] = 1;
  }
  for (const b of buildings) for (let j = 0; j < h; j++) {
    const dz = Math.abs(z0 + (j + 0.5) * cell - b.z); if (dz > b.hd + 2) continue;
    for (let i = 0; i < w; i++) { const dx = Math.abs(x0 + (i + 0.5) * cell - b.x); if (dx > b.hw + 2) continue; block[j * w + i] = 1; if (dx < b.hw && dz < b.hd) tall[j * w + i] = 1; }
  }
  for (const [x, z] of wood) { const c = cellOf(x, z); if (c >= 0) block[c] = 1; } // nobody drives through the trees
  return { ...m, missionKey, props, buildings, block, tall };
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
