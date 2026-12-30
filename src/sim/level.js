import { makeRng } from './rng.js';

export const COAST_Z = 150;
export const coastAt = (x) => COAST_Z + 5 * Math.sin(x * 0.045) + 2.5 * Math.sin(x * 0.13);
export const COMPOUND = 20; // half-width of the walled compound, centred on the origin

// To add a transport, give it a kind here, a mesh in view/models.js, and use it in MISSIONS.
export const TRANSPORTS = {
  boat: { cruise: 0, landed: 0, sea: true },
  helicopter: { cruise: 16, landed: 0, sea: false },
};

export const MISSIONS = {
  boatIn: {
    insert: { kind: 'boat', from: [-55, 290], to: [-40, 156] },
    route1: [[-40, 141], [-22, 95], [-28, 55], [0, 28], [0, 0]],
    route2: [[0, 0], [0, -28], [28, -62], [22, -105], [58, -148]],
    exfil: { kind: 'helicopter', from: [190, -260], to: [64, -156] },
  },
  heloIn: {
    insert: { kind: 'helicopter', from: [-190, -270], to: [-64, -156] },
    route1: [[-58, -148], [-22, -105], [-28, -62], [0, -28], [0, 0]],
    route2: [[0, 0], [0, 28], [28, 55], [22, 95], [40, 141]],
    exfil: { kind: 'boat', from: [70, 290], to: [40, 157] },
  },
};

const segDist = (x, z, [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};

export function makeLevel(missionKey, seed) {
  const rng = makeRng(seed * 7919 + 17);
  const m = MISSIONS[missionKey];
  const lines = [m.route1, m.route2];
  const props = [];
  for (let i = 0; i < 1500 && props.length < 420; i++) {
    const x = rng.range(-190, 190), z = rng.range(-250, 145);
    const roll = rng.next();
    const kind = roll < 0.5 ? 'tree' : roll < 0.88 ? 'rock' : 'hut';
    const r = kind === 'hut' ? rng.range(3, 4.2) : kind === 'tree' ? rng.range(1.2, 2) : rng.range(0.8, 1.9);
    const h = kind === 'hut' ? 3.2 : kind === 'tree' ? r * 3.2 : r * 0.9;
    if (z > coastAt(x) - 9 || Math.max(Math.abs(x), Math.abs(z)) < COMPOUND + 7) continue;
    let clear = Infinity;
    for (const line of lines) for (let k = 1; k < line.length; k++) clear = Math.min(clear, segDist(x, z, line[k - 1], line[k]));
    if (clear < r + 5) continue;
    if ([m.insert.to, m.exfil.to].some(([lx, lz]) => Math.hypot(x - lx, z - lz) < 15)) continue;
    if (props.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r + 2)) continue;
    props.push({ kind, x, z, r, h, yaw: rng.range(0, Math.PI) });
  }
  // The objective and compound buildings.
  props.push({ kind: 'objective', x: 5, z: 3, r: 2.4, h: 5, yaw: 0 });
  props.push({ kind: 'hut', x: -12, z: -11, r: 3.6, h: 3.2, yaw: 0 });
  props.push({ kind: 'hut', x: 13, z: -12, r: 3.2, h: 3.2, yaw: 0 });
  const cells = new Map();
  for (const p of props) {
    const key = cellKey(p.x, p.z);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(p);
  }
  return { ...m, missionKey, props, cells };
}
const cellKey = (x, z) => `${Math.floor(x / 12)},${Math.floor(z / 12)}`;
export function* propsNear(level, x, z) {
  const cx = Math.floor(x / 12), cz = Math.floor(z / 12);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const c = level.cells.get(`${cx + i},${cz + j}`);
    if (c) yield* c;
  }
}
