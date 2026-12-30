// The city: hills, a street grid, buildings, and the maps enemies use to find their way and see.
import { makeRng } from './rng.js';

export const COAST_Z = 150;
export const coastAt = (x) => COAST_Z + 5 * Math.sin(x * 0.045) + 2.5 * Math.sin(x * 0.13);
export const COMPOUND = 20; // half-width of the walled plaza, centred on the origin
export const BLOCK = 44, STREET = 14; // street centre lines every 44 m, 14 m wide
export const MAP = { x0: -260, z0: -420, cell: 4, w: 130, h: 145 };

const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// Ground height in metres. Rolls between 0 and about 12 inland and flattens to the beach.
export function heightAt(x, z) {
  const shore = coastAt(x) - 4;
  if (z > shore) return Math.max(-3, (shore - z) * 0.25);
  return smooth((shore - 6 - z) / 60) * (6 + 4.5 * Math.sin(x * 0.031 + 1) * Math.cos(z * 0.027) + 1.5 * Math.sin((x + z) * 0.05));
}

// To add a transport, give it a kind here, a mesh in view/models.js, and use it in MISSIONS.
export const TRANSPORTS = {
  boat: { cruise: 0, landed: 0, sea: true },
  helicopter: { cruise: 34, landed: 0, sea: false },
};
// Routes follow the street centre lines.
export const MISSIONS = {
  boatIn: {
    insert: { kind: 'boat', from: [-59, 290], to: [-44, 156] },
    route1: [[-44, 141], [-44, 44], [0, 44], [0, 0]],
    route2: [[0, 0], [0, -44], [44, -44], [44, -140]],
    exfil: { kind: 'helicopter', from: [170, -270], to: [44, -156] },
  },
  heloIn: {
    insert: { kind: 'helicopter', from: [-170, -280], to: [-44, -156] },
    route1: [[-44, -140], [-44, -44], [0, -44], [0, 0]],
    route2: [[0, 0], [0, 44], [44, 44], [44, 141]],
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
  const building = (x, z, w, d) => {
    if (!clearOf(x, z, Math.max(w, d) / 2)) return;
    // Low beside the route and landing zones, so the squad is not hidden from above. Taller further away.
    const near = routeDist(x, z) < 27 || zones.some(([a, b]) => Math.hypot(x - a, z - b) < 48);
    const tall = near ? rng.range(4.5, 8) : rng.next() < 0.2 ? rng.range(18, 27) : rng.range(7, 16);
    const hs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => heightAt(x + i * w / 2, z + j * d / 2));
    buildings.push({ x, z, hw: w / 2, hd: d / 2, y0: Math.min(...hs) - 0.5, y1: heightAt(x, z) + tall, shade: rng.range(0.75, 1.15) });
  };
  for (let i = -6; i < 6; i++) for (let j = -10; j < 4; j++) {
    const cx = (i + 0.5) * BLOCK, cz = (j + 0.5) * BLOCK, roll = rng.next(); // each block is 30 m square
    if (roll < 0.12) { // a park
      for (let k = 0; k < 9; k++) { const x = cx + rng.range(-12, 12), z = cz + rng.range(-12, 12), r = rng.range(1.6, 2.8); if (clearOf(x, z, r)) props.push({ kind: 'tree', x, z, r, h: r * 2.6, yaw: rng.range(0, 3) }); }
    } else if (roll < 0.24) building(cx, cz, 28, 28);
    else if (roll < 0.5) { building(cx - 7.8, cz, 12.4, 28); building(cx + 7.8, cz, 12.4, 28); }
    else for (const a of [-7.8, 7.8]) for (const b of [-7.8, 7.8]) if (rng.next() < 0.9) building(cx + a, cz + b, rng.range(10, 12.4), rng.range(10, 12.4));
    // Parked cars along the kerbs.
    for (let k = 0; k < 3; k++) { const along = rng.range(-13, 13), side = rng.next() < 0.5, x = side ? i * BLOCK + 5.8 : cx + along, z = side ? cz + along : j * BLOCK + 5.8; if (clearOf(x, z, 3)) props.push({ kind: 'car', x, z, r: 1, h: 1, yaw: side ? 0 : Math.PI / 2 }); }
  }
  props.push({ kind: 'objective', x: 9, z: 7, r: 2.4, h: 5, yaw: 0 });

  // block: cells nobody can walk or drive through. tall: cells that stop line of sight.
  const { x0, z0, cell, w, h } = MAP, block = new Uint8Array(w * h), tall = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    if (z > coastAt(x) - 3) block[j * w + i] = 1;
    const ax = Math.abs(x), az = Math.abs(z); // plaza walls, with gates at the four streets
    if ((Math.abs(ax - COMPOUND) < 2.1 && az > 6 && az < COMPOUND + 2) || (Math.abs(az - COMPOUND) < 2.1 && ax > 6 && ax < COMPOUND + 2)) block[j * w + i] = 1;
  }
  for (const b of buildings) for (let j = 0; j < h; j++) {
    const dz = Math.abs(z0 + (j + 0.5) * cell - b.z); if (dz > b.hd + 2) continue;
    for (let i = 0; i < w; i++) { const dx = Math.abs(x0 + (i + 0.5) * cell - b.x); if (dx > b.hw + 2) continue; block[j * w + i] = 1; if (dx < b.hw && dz < b.hd) tall[j * w + i] = 1; }
  }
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
