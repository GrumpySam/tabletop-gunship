// The canyon: a dry riverbed that winds between high rock walls, its course traced from a depth map of a real one. This file holds the
// shape of the rock and what stands in it: a village on the bend, gardens, the prison yard, camps, palms and fallen boulders. It also
// holds the squad's way through, which winds from one walled compound to the next, the places where the rock can be brought down, and the two
// oases where the canyon opens up and the helicopter picks everybody up.
import { noise, curve, smooth, nearSeg, measure, along } from './shapes.js';
import { makeRng } from './rng.js';
// Points were read off the picture. The prison yard, at 335, 262 in the picture, becomes the middle of the map.
const SCALE = 1.1, at = ([x, y, ...rest]) => [(x - 335) * SCALE, (y - 262) * SCALE, ...rest];
// Each branch: x, y in the picture, then half the width of the floor in metres. The first is the canyon itself, from the basin upstream.
const BRANCH = {
  main: [[84, 290, 62], [118, 301, 44], [150, 312, 33], [190, 331, 33], [240, 347, 36], [288, 350, 35], [322, 330, 32], [338, 293, 30], [335, 262, 42], [332, 231, 28], [306, 196, 23], [303, 172, 29], [303, 148, 29], [316, 130, 23], [345, 124, 23], [374, 133, 26], [401, 152, 38], [426, 167, 27], [441, 184, 21], [443, 205, 21], [457, 219, 22], [480, 215, 23], [510, 196, 24], [540, 183, 23], [580, 187, 20], [615, 188, 20], [642, 206, 20], [676, 240, 20], [760, 310, 22]],
  basin: [[-90, 345, 70], [-30, 322, 72], [30, 300, 70], [84, 290, 62]],
  north: [[30, 300, 60], [30, 240, 44], [10, 180, 48], [-20, 110, 56], [-80, 30, 70]], // the green ground on the left of the picture
  finger: [[36, 200, 30], [75, 178, 18], [115, 160, 13], [160, 134, 10], [200, 98, 8], [213, 74, 5]],
  fork: [[401, 152, 34], [421, 124, 16], [434, 108, 20], [450, 90, 27], [468, 74, 20], [488, 60, 12], [540, 36, 12], [600, 4, 13], [660, -40, 14]], // "Soquel Canyon". It opens into a bowl, where a helicopter can land
  south: [[152, 314, 30], [158, 346, 17], [151, 378, 26], [136, 408, 18], [120, 438, 13], [112, 470, 11]], // a side canyon, and the other way in
  // Where the canyon opens up: the two oases.
  oasisE: [[430, 189, 42], [446, 199, 62], [466, 208, 48]], oasisN: [[464, 77, 42], [480, 65, 57], [497, 58, 42]],
  // Side gullies. Short, narrow and blind: this is where people come out of the rock.
  g1: [[176, 322, 16], [172, 296, 8], [180, 276, 6], [176, 262, 4]], g2: [[262, 352, 16], [274, 380, 8], [268, 398, 6], [276, 412, 4]], g3: [[330, 326, 16], [358, 341, 8], [378, 338, 6], [394, 348, 4]],
  g4: [[308, 206, 16], [278, 206, 8], [262, 196, 6], [246, 200, 4]], g6: [[344, 126, 16], [338, 94, 8], [347, 78, 6], [342, 62, 4]],
  g7: [[440, 240, 16], [431, 264, 8], [436, 278, 6], [428, 292, 4]], g8: [[462, 32, 16], [446, 12, 8], [448, -2, 6], [436, -14, 4]],
};
const LINES = Object.fromEntries(Object.entries(BRANCH).map(([k, pts]) => [k, curve(pts.map(at), 8)]));
const HOLES = ['g1', 'g2', 'g3', 'g4', 'g6', 'g7', 'g8'].map((k) => { const l = LINES[k], [x, z] = l.at(-1), [a, b] = l.at(-4); return { x, z, yaw: Math.atan2(a - x, b - z) }; }); // yaw: looking out
// How high the rim stands above the floor. High enough to hide the floor in the narrow parts from anyone who looks across the canyon from low down. Round the oases it is
// lower by this share, and the floor is wide, so that the last fight can be seen from every side.
const WALL = 37, LOWER = 0.42, GREENS = [[446, 200, 62], [480, 66, 57]].map(at), FOOT = 2.3, LEVEL = 2.6; // FOOT: how far up the loose stones at the foot people can walk. LEVEL: how much the ground may rise across 4 m where people walk on the plateau
const MAP = { x0: -400, z0: -400, cell: 4, w: 200, h: 160 }, STEP = 4, W = MAP.w * MAP.cell / STEP + 1, H = MAP.h * MAP.cell / STEP + 1, FAR = 80;
// Metres outside the floor of the nearest branch, negative inside, for every point of the ground grid.
function edges() {
  const E = new Float32Array(W * H).fill(FAR);
  for (const l of Object.values(LINES)) for (let k = 1; k < l.length; k++) {
    const a = l[k - 1], b = l[k], r = Math.max(a[2], b[2]) + FAR, i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - r - MAP.x0) / STEP)), i1 = Math.min(W - 1, (Math.max(a[0], b[0]) + r - MAP.x0) / STEP | 0), j0 = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - r - MAP.z0) / STEP)), j1 = Math.min(H - 1, (Math.max(a[1], b[1]) + r - MAP.z0) / STEP | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const [d, t] = nearSeg(MAP.x0 + i * STEP, MAP.z0 + j * STEP, a, b), s = d - (a[2] + (b[2] - a[2]) * t), p = j * W + i; if (s < E[p]) E[p] = s; }
  }
  return E;
}
// From the foot of the wall to the plateau: loose stones, a cliff, a ledge, a second cliff, a rounded rim. [metres from the floor, share of the height]
const STEPS = [[0, 0], [3, 0.06], [6, 0.38], [9.5, 0.44], [12.5, 0.8], [15.5, 0.87], [19, 1], [70, 1.05]];
const rise = (s) => { if (s <= 0) return 0; for (let i = 1; i < STEPS.length; i++) if (s <= STEPS[i][0]) { const [a, p] = STEPS[i - 1], [b, q] = STEPS[i]; return p + (q - p) * (s - a) / (b - a); } return STEPS.at(-1)[1]; };
// Water has cut ribs into the walls. They get deeper towards the rim, and never touch the floor.
const cut = (n, wide) => Math.max(0, 1 - Math.abs(n) * wide), ribs = (x, z, s) => smooth((s - 2) / 9) * (cut(noise(x + 40, z, 23), 2.6) * 6 + cut(noise(x, z + 80, 52), 3.4) * 9) * (1 - smooth((s - 30) / 40));
const wallAt = (x, z) => WALL * (1 - LOWER * Math.max(...GREENS.map(([a, b, r]) => smooth((r + 78 - Math.hypot(x - a, z - b)) / 55))));
// The water in each oasis. r: how wide. wet: metres outside it, negative in it.
const PONDS = [[424, 212, 16], [476, 41, 15]].map(at).map(([x, z, r]) => ({ x, z, r })), wet = (x, z) => Math.min(...PONDS.map((p) => Math.hypot(x - p.x, z - p.z) - p.r * (1 + 0.22 * noise(x + 11, z, 8))));
// The floor climbs gently upstream.
const floorAt = (x, z) => 1.6 + 5 * smooth((x + 260) / 640) + noise(x, z, 30) * 0.5 + noise(x, z, 13) * 0.25;
const height = (x, z, s) => { const y = floorAt(x, z) + rise(s - ribs(x, z, s)) * (wallAt(x, z) + noise(x + 9, z, 90) * 2.4 + noise(x, z + 50, 34) * 1.1), d = wet(x, z); return d > 4 ? y : y - 1.7 * smooth((4 - d) / 7); };

const world = (x, y) => at([x, y]), lineOf = (l) => l.map(([x, z]) => [x, z]);
// The track wanders from side to side of the riverbed, and runs straight through the yard.
const TRACK = LINES.main.map(([x, z, w], i, l) => {
  const [ax, az] = l[Math.max(0, i - 1)], [bx, bz] = l[Math.min(l.length - 1, i + 1)], d = Math.hypot(bx - ax, bz - az) || 1, off = 6 * Math.sin(i * 0.23 + 0.4) * smooth((w - 14) / 14) * smooth((Math.hypot(x, z) - 32) / 40); return [x + (bz - az) / d * off, z - (bx - ax) / d * off];
});
const nearest = (l, [x, z]) => l.reduce((b, p, i) => Math.hypot(p[0] - x, p[1] - z) < Math.hypot(l[b][0] - x, l[b][1] - z) ? i : b, 0);
const HOME = nearest(TRACK, [0, 0]), START = nearest(TRACK, world(112, 299)), END = nearest(TRACK, world(393, 147));
TRACK[HOME] = [0, 0];
// Places are given as metres along the track and metres to one side of it.
const LINE = measure(TRACK), P = (t, v) => { const [x, z, ux, uz] = along(LINE, Math.max(0, Math.min(LINE.len, t))); return [x - uz * v, z + ux * v]; };
const arc = (x, y) => LINE.at[nearest(TRACK, world(x, y))], part = (t0, t1) => TRACK.filter((_, i) => LINE.at[i] > t0 && LINE.at[i] < t1);
// Barricades close the street through the village, so the squad works its way from compound to compound, crossing the street between them.
// Each point: metres along the track from V, metres to the side, and how far to each side the squad may spread there. Narrow at every gate.
const V = arc(212, 338) - 6, wind = (from, pts, step = 3) => curve(pts.map(([t, v, w]) => [...P(from + t, v), w]), step);
const ZIGZAG = [[-20, 0, 7], [-10, -7, 5], [-4, -14, 2.2], [4, -14.5, 2.2], [13, -14.8, 6], [22, -14.6, 6], [28.5, -12, 2.4], [30.5, -7, 2], [32, -2, 2.4], [36.5, 2.5, 2.4], [38.5, 7, 2], [40, 11.5, 2.4], [46, 14.6, 6], [54, 15, 6], [61, 14.4, 5], [65.5, 11.5, 2.4], [67.5, 7, 2], [69, 2, 2.4], [73.5, -2.5, 2.4], [75.5, -7, 2], [77.5, -11.5, 2.4], [83, -14, 6], [91, -14.4, 6], [98, -14.2, 2.2], [106, -14, 2.2], [114, -8, 5], [124, 0, 7]];
// The compounds. t0, t1: where one begins and ends along the track. s: which side. v0: from the track to its front wall. gates: in the wall
// that faces downstream (in), upstream (out) or the street (road), and where.
const YARDS = [{ t0: V, t1: V + 36, s: -1, v0: 7, gates: [['in', 14.2], ['road', V + 30.5]] }, { t0: V + 33, t1: V + 73, s: 1, v0: 7, gates: [['road', V + 38.5], ['road', V + 67.5]] }, { t0: V + 70, t1: V + 102, s: -1, v0: 7, gates: [['road', V + 75.5], ['out', 14.1]] }];
// The largest compound stands where the enemy blows up the rock walls. It has no gate on the squad's side: that is the wall the gunship has to open.
const B = arc(303, 160) - 19, BLOCK = { t0: B, t1: B + 38, s: 1, v0: 8, gates: [['out', 17]], weak: 17 };
const THROUGH = [[-33, 0, 7], [-25, 3, 6], [-17, 8, 5], [-9, 14, 3], [-3, 17, 2.2], [3, 17, 2.2], [10, 18, 6], [19, 18, 6], [28, 18, 6], [35, 17, 2.2], [42, 17, 2.2], [50, 10, 5], [59, 0, 7]];
// Two places to be set down and two to be picked up. Which ones a mission uses is dealt anew every time. to: where the helicopter stands. from: where it comes
// from, and leaves to. by: the point it steers for first, so that it flies the last stretch along the canyon and not over a wall. way: between there and the track. join: where on the track that is.
const lane = (pts, step = 6) => curve(pts.map((p) => world(...p)), step);
const STARTS = {
  west: { to: TRACK[START], from: [-470, 60], way: [], join: LINE.at[START] },
  south: { to: world(150, 380), from: world(60, 560), by: world(128, 425), way: lane([[152, 367], [157, 348], [160, 330], [168, 321], [176, 325]]), join: arc(176, 325) + 2 },
};
const ENDS = {
  east: { to: world(458, 199), from: world(700, 230), by: world(478, 197), way: [], leave: arc(442, 191) },
  north: { to: world(487, 76), from: world(700, -60), by: world(507, 72), way: lane([[378, 134], [393, 134], [408, 133], [421, 122], [434, 107], [448, 91], [460, 80], [468, 74]]), leave: arc(374, 133) - 2 },
};
const SPOTS = [...Object.values(STARTS), ...Object.values(ENDS)].map((o) => o.to);
const HALT = B - 29; // how far along the track the squad is when the cliffs come down in front of it and behind it
function build(start, end) {
  const A = STARTS[start], Z = ENDS[end], out = (t) => [...part(t, Z.leave + 0.01), ...Z.way], route2 = [[0, 0], ...part(LINE.at[HOME], HALT - 1), P(HALT, 0), ...out(HALT + 1)], path = [...wind(B, THROUGH), ...out(B + 61)];
  return {
    land: 'canyon', light: true, rescue: 4, // how many prisoners there are
    sides: [start, end], spare: SPOTS,
    garrison: [[-5.5, -13], [4.5, -17.5], [-7.5, 22], [7.5, 22.5], [-7.5, -22.5]], // guards who are there from the start
    insert: { kind: 'helicopter', from: A.from, by: A.by, to: A.to }, exfil: { kind: 'helicopter', from: Z.from, by: Z.by, to: Z.to },
    route1: [...A.way, ...part(A.join, V - 21), ...wind(V, ZIGZAG), ...part(V + 125, LINE.at[HOME] - 0.01), [0, 0]], route2,
    // What happens on the way out. at: how far along route2 the squad has come when the enemy brings down the cliffs on both sides of it. path: the only way left, through
    // the compound. stage: where on it the squad waits while the gunship opens the wall.
    // wall: where the hole has to be, and charge: the same place on the squad's side.
    breach: { at: nearest(route2, P(HALT, 0)), path, stage: nearest(path, P(B - 25, 3)), charge: P(B - 1.5, 17), wall: P(B, 17), t: B },
  };
}
const mission = { build: (i, o) => build(Object.keys(STARTS)[i], Object.keys(ENDS)[o]), ways: { in: ['West riverbed', 'South branch'], out: ['East landing', 'North landing'] } };
// Where the rock can come down. The first two are the great ones: one closes the canyon in front of the squad, beside the large compound, the other behind it. At the others, enemies on the rim can plant
// a charge; the rock then lies across the way and slows everyone down. t: metres along the track. s: from which wall. half: half its length. toe: how far past the track. last: seconds it takes to come down.
// The great ones also have tries: how many rocks. spill: how far past the heap loose ones roll.
const FALLS = [{ t: B + 20, s: -1, half: 15, skirt: 9, last: 4.4, big: true, tries: 150, spill: 2.4, slope: 0.42 }, { t: B - 64, s: 1, half: 9, skirt: 8, toe: 46, slope: 0.17, last: 4, big: true, tries: 130, spill: 1.3 }, { t: V - 83, s: -1 }, { t: V - 46, s: 1 }, { t: arc(338, 293), s: -1 }, { t: B + 89, s: 1 }, { t: B + 122, s: -1 }].map((f, id) => ({ half: 7, skirt: 6, toe: 7, last: 2.6, big: false, ...f, id }));
const YARD = 20;
function make() {
  const EDGE = edges(), HG = Float32Array.from(EDGE, (e, p) => height(MAP.x0 + (p % W) * STEP, MAP.z0 + Math.floor(p / W) * STEP, e));
  const edge = (x, z) => { const u = Math.max(0, Math.min(W - 1.001, (x - MAP.x0) / STEP)), v = Math.max(0, Math.min(H - 1.001, (z - MAP.z0) / STEP)), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * W + i; return (EDGE[p] * (1 - a) + EDGE[p + 1] * a) * (1 - b) + (EDGE[p + W] * (1 - a) + EDGE[p + W + 1] * a) * b; };
  // Rock that comes down fills the floor from the foot of the wall and leaves a slope of rubble where the cliff was. add: for each point of the grid, how many metres, and how late in the fall it gets there (0 to 1).
  const BASE = HG.slice(), place = (x, z, t0) => { let d = Infinity, t = 0, v = 0; for (let i = 1; i < TRACK.length; i++) { if (LINE.at[i] < t0 - 45 || LINE.at[i - 1] > t0 + 45) continue; const a = TRACK[i - 1], b = TRACK[i], [q, k] = nearSeg(x, z, a, b); if (q < d) { d = q; t = LINE.at[i - 1] + (LINE.at[i] - LINE.at[i - 1]) * k; v = Math.sign((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) * q; } } return [t, v]; };
  // The ground is a grid of 4 m squares with a height at each corner, so what a square is can be read off exactly.
  // shut: it climbs the cliff, and nobody can walk there. Only the floor itself and the loose stones at its edge are left open.
  const square = (x, z, G) => { const i = Math.floor((x - MAP.x0) / STEP), j = Math.floor((z - MAP.z0) / STEP); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return null; const p = j * W + i, a = G[p], b = G[p + 1], c = G[p + W], d = G[p + W + 1]; return [Math.min(a, b, c, d), Math.max(a, b, c, d), p]; };
  const mid = new Set(); for (const l of Object.values(LINES)) for (let k = 1; k < l.length; k++) for (let i = 0; i < 10; i++) for (const [u, v] of [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]]) { const s = square(l[k - 1][0] + (l[k][0] - l[k - 1][0]) * i / 9 + u, l[k - 1][1] + (l[k][1] - l[k - 1][1]) * i / 9 + v, BASE); if (s) mid.add(s[2]); } // the middle of every branch stays open, however narrow
  const shut = (x, z) => { const s = square(x, z, BASE); return !s || wet(x, z) < 1.2 || !mid.has(s[2]) && (s[1] > floorAt(x, z) + FOOT || edge(x, z) > 4); };
  // top: the plateau above, up to the edge of the cliff, where it is level enough to walk. room: metres to keep from that edge.
  const top = (x, z, room = 0) => { if (room) return top(x, z) && top(x - room, z) && top(x + room, z) && top(x, z - room) && top(x, z + room); const s = square(x, z, HG); return !!s && s[0] > floorAt(x, z) + wallAt(x, z) * 0.8 && s[1] - s[0] < LEVEL; };
  const falls = FALLS.map((f) => {
    const add = new Map(), [cx, cz] = P(f.t, f.s * 20), rng = makeRng(501 + f.id * 37), rocks = [], foot = (t) => { let v = 3; while (v < 60 && edge(...P(t, f.s * v)) < -0.5) v += 0.5; return v; };
    const lift = (x, z, e, above) => {
      const wide = f.big ? 36 : 26, [t, v] = place(x, z, f.t), u = v * f.s + f.toe; if (u <= 0 || e > wide) return 0; const w = smooth((f.half + f.skirt - Math.abs(t - f.t)) / f.skirt) * smooth((wide - e) / 6); if (w <= 0) return 0; const n = noise(x, z, 6);
      // The great one is a steep heap: higher than a house right up to the compound's wall, and from there on up to the bite it has taken out of the cliff.
      const T = f.big ? 5.4 * smooth(u / 4.5) + Math.max(0, u - 4.5) * f.slope + (n * 1.9 + noise(x + 70, z, 13) * 1.6) * smooth(u / 7) + Math.max(0, e) * 0.58 : 0.9 * smooth(u / 5) + Math.max(0, u - 12) * 0.13 + n * 0.45 * smooth(u / 5) + Math.max(0, e) * 1.5;
      return w * (e < 0 ? Math.max(0, T - Math.max(0, above)) : f.big && e > 15 ? Math.min(0, T - above) : T - above);
    };
    const late = (x, z, e) => e > 0 ? 0.16 * (1 - Math.min(1, e / 26)) : Math.min(0.58, 0.2 + 0.4 * (1 - Math.min(1, Math.max(0, place(x, z, f.t)[1] * f.s + f.toe) / 34)) + noise(x, z, 9) * 0.06); // the cliff goes first, then the rubble runs out over the floor
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = MAP.x0 + i * STEP, z = MAP.z0 + j * STEP; if (Math.hypot(x - cx, z - cz) > 75) continue; const p = j * W + i, a = lift(x, z, EDGE[p], BASE[p] - floorAt(x, z)); if (Math.abs(a) > 0.05) add.set(p, [a, late(x, z, EDGE[p])]); }
    const cells = { shut: [], tall: [], rough: [] }; for (let j = 0; j < MAP.h; j++) for (let i = 0; i < MAP.w; i++) { const x = MAP.x0 + (i + 0.5) * MAP.cell, z = MAP.z0 + (j + 0.5) * MAP.cell, e = edge(x, z); if (Math.hypot(x - cx, z - cz) > 75 || e > 1.6) continue; const a = lift(x, z, Math.min(e, 0), 0), c = j * MAP.w + i; if (f.big) { if (a > 1.1) cells.shut.push(c); if (a > 3) cells.tall.push(c); } else if (a > 0.42) cells.rough.push(c); }
    // The boulders: where each comes to rest, where in the cliff it broke loose, and when.
    if (!f.big) for (let i = 0; i < 24; i++) {
      const t = f.t + rng.range(-1, 1) * (f.half + f.skirt * 0.55), back = foot(t), u = f.toe + back, d = 1 + (u + 4) * Math.sqrt(rng.next()), v = f.s * (d - f.toe), [x, z] = P(t, v), big = rng.next() < 0.3, k = big ? rng.range(0.7, 1) : rng.range(0.8, 1.7);
      const [fx, fz] = P(t + rng.range(-3, 3), f.s * (back + rng.range(11, 18))); rocks.push({ x, z, k, big, yaw: rng.range(0, 6.28), fx, fz, wait: rng.range(0, 1.1) + (1 - d / (u + 7)) * 0.35, time: rng.range(1.1, 1.7), spin: rng.range(4, 9) });
    }
    // The great ones: slabs as large as houses, boulders all over the heap, and loose ones that roll on past its ends. A few more come down after the rest.
    else for (let i = 0; i < f.tries; i++) {
      const slab = i < f.tries * 0.1, loose = i >= f.tries * 0.59, t = f.t + rng.range(-1, 1) * (f.half + f.skirt * (loose ? f.spill : slab ? 0.1 : 0.7)), back = foot(t), u = f.toe + back, d = loose ? rng.range(-3, u - 2) : slab ? rng.range(5, u) : rng.range(1.5, u + 12), v = f.s * (d - f.toe), [x, z] = P(t, v); if (loose && (Math.abs(t - f.t) < f.half + f.skirt * 0.6 && d > 0 || edge(x, z) > -1.5 || THROUGH.some((p, k) => k && nearSeg(x, z, P(p[0] + B, p[1]), P(THROUGH[k - 1][0] + B, THROUGH[k - 1][1]))[0] < 5))) continue;
      const big = slab || rng.next() < (loose ? 0.25 : 0.66), k = slab ? rng.range(2.1, 3.1) : loose ? rng.range(0.55, 1.15) : big ? rng.range(0.8, 1.8) : rng.range(0.9, 1.9), after = !slab && i % 11 === 5;
      const [fx, fz] = P(t + rng.range(-4, 4) - (loose ? (t - f.t) * 0.35 : 0), f.s * (back + rng.range(12, 24))); rocks.push({ x, z, k, big, yaw: rng.range(0, 6.28), fx, fz, wait: after ? rng.range(3.4, 5.6) : slab ? rng.range(0.25, 1.5) : rng.range(0.3, 2.3), time: rng.range(1.3, 2.2) * (loose ? 1.25 : 1), spin: rng.range(4, 9) * (slab ? 0.5 : 1) });
    }
    let b = foot(f.t); while (b < 90 && !top(...P(f.t, f.s * b), 1.6)) b += 0.5; const [x, z] = P(f.t, 0), brow = P(f.t, f.s * b); return { ...f, x, z, brow, add, cells, rocks, middle: P(f.t, f.s * (foot(f.t) * 0.45)) };
  });
  const holes = HOLES.map((o) => ({ ...o, out: [o.x + Math.sin(o.yaw) * 5, o.z + Math.cos(o.yaw) * 5] }));
  return {
    name: 'canyon', MAP, STEP, PEAK: Math.ceil(HG.reduce((a, b) => Math.max(a, b), 0)) + 1, ROAD: 5, FIELDS: [], HG, holes, edge,
    ROADS: [TRACK, lineOf(LINES.fork), lineOf(LINES.basin), lineOf(LINES.south)],
    OBJECTIVE: { x: 10, z: 0, yaw: -Math.PI / 2, stand: [7.4, 0] }, // the cell block's door
    free: (x, z, r) => edge(x, z) + r < -1.2 && wet(x, z) > r + 0.4, shut, ponds: PONDS.map((p) => ({ ...p, y: floorAt(p.x, p.z) - 0.55 })), wet, top, ground: floorAt, high: (x, z) => edge(x, z) > 5, bare: (x, z) => edge(x, z) > -2.5 || wet(x, z) < 1, coast: () => 1e6, gate: (ax) => ax <= 6,
    falls, fresh: () => HG.set(BASE), raise: (id, k) => { const f = falls[id], { at, a, d } = f.flat ??= { at: Int32Array.from(f.add.keys()), a: Float64Array.from(f.add.values(), (v) => v[0]), d: Float64Array.from(f.add.values(), (v) => v[1]) }; for (let i = 0; i < at.length; i++) HG[at[i]] = BASE[at[i]] + a[i] * (f.big ? smooth((k - d[i]) / 0.42) : k); }, // k: how much of it has come down, 0 to 1
    lay: (kit) => lay(kit, edge, holes),
  };
}
function lay({ rng, m, land, props, solid, strips, box, footprint, toWorld, samples, plot, put, building, solidShape, fence, roadDist, nearRoute, clearOf }, edge, holes) {
  const L = LINE, any = () => true, pick = (a) => a[rng.int(0, a.length - 1)];
  // The prison yard. A gate at each end, and the canyon's track runs through both.
  const wall = (x0, z0, x1, z1, k = 1.1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 4.86), yaw = Math.atan2(x1 - x0, z1 - z0); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; props.push({ kind: 'mudwall', x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, k, sz: l / n / (4.42 * k) * 0.995, yaw }); } };
  for (const s of [-1, 1]) { wall(s * YARD, -YARD + 0.37, s * YARD, YARD - 0.37); wall(6.4, s * YARD, YARD + 0.35, s * YARD); wall(-6.4, s * YARD, -YARD - 0.35, s * YARD); }
  solidShape('cells', 'cells', 14.2, 0, -Math.PI / 2, 1.1); solidShape('adobe1', 'adobe1', -14.2, 9, Math.PI / 2, 0.95); solidShape('adobe3', 'adobe3', -15.2, -9.4, Math.PI / 2, 0.95);
  for (const [kind, x, z, yaw, k] of [['guard', 16.6, -16.4, 0, 1.2], ['guard', -16.8, 17, Math.PI, 1.2], ['crates', -8.4, -15.6, 0.5, 1.2], ['car', 9.4, 15, 0.35, 1.35], ['well', -7.6, 0.6, 0, 1.1], ['sandbags', 8.6, -14.4, 1.2, 1], ['sandbags', -8.6, 24.8, 0, 1.4], ['sandbags', 8.8, 25, 0, 1.4], ['sandbags', -9, -25, Math.PI, 1.4], ['sandbags', 9.2, -24.8, Math.PI, 1.4]]) { props.push({ kind, x, z, yaw, k }); if (kind === 'guard') solid.push([x, z, 3]); }
  for (const h of holes) { const p = put({ kind: 'cave', x: h.x - Math.sin(h.yaw) * 2.6, z: h.z - Math.cos(h.yaw) * 2.6, k: 1.3, yaw: h.yaw }, { on: any, road: -9 }); if (p) land.add(box(...h.out, 0, 4, 4)); }


  // Places are given as metres along the track and metres to one side of it. How far it is from there to the foot of the wall:
  const from = (t, side) => { const [x, z, ux, uz] = along(L, Math.max(0, Math.min(L.len, t))); return { nx: -uz * side, nz: ux * side, ux, uz, at: (v) => [x - uz * side * v, z + ux * side * v] }; };
  const room = (o) => { let v = 3; while (v < 60 && edge(...o.at(v)) < -1.6) v += 0.5; return v; };
  // The squad's way is kept clear, and so is the street between the compounds where they cross it.
  for (const way of [m.route1, m.breach.path]) for (let i = 1; i < way.length; i++) { const [ax, az] = way[i - 1], [bx, bz] = way[i]; land.add(box((ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), 1.9, Math.hypot(bx - ax, bz - az) / 2)); }
  const high = (a, b, gaps, more = {}) => { // a high wall from a to b with gates in it. gaps: the places it leaves open
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, cut = gaps.map(([x, z]) => (x - a[0]) * ux + (z - a[1]) * uz).sort((p, q) => p - q); let at = 0;
    for (const g of [...cut, l + 2.9]) { const end = Math.min(l, g - 2.9), run = end - at; if (run > 1.2) { const n = Math.max(1, Math.round(run / 4.86)); for (let i = 0; i < n; i++) { const t = at + run * (i + 0.5) / n, p = { kind: 'mudwall', x: a[0] + ux * t, z: a[1] + uz * t, k: 1.1, sz: run / n / (4.42 * 1.1) * 0.995, yaw: Math.atan2(ux, uz), high: true, ...(more.weak && Math.hypot(a[0] + ux * t - more.weak[0], a[1] + uz * t - more.weak[1]) < 3.4 && { weak: true }) }; props.push(p); land.add(footprint(p)); } } at = g + 2.9; }
  };
  for (const y of [...YARDS, BLOCK]) {
    const { t0, t1, s, v0 } = y, at = (t, v) => P(t, s * v), deep = Math.min(...[0, 0.25, 0.5, 0.75, 1].map((k) => room(from(t0 + (t1 - t0) * k, s)))) - 1.2, gate = (w) => y.gates.filter(([k]) => k === w).map(([, v]) => w === 'road' ? at(v, v0) : at(w === 'in' ? t0 : t1, v));
    high(at(t0, v0), at(t1, v0), gate('road')); high(at(t0, v0), at(t0, deep), gate('in'), y.weak && { weak: at(t0, y.weak) }); high(at(t1, v0), at(t1, deep), gate('out')); high(at(t0, deep), at(t1, deep), []);
    // Inside: houses along the back wall, and things to fight from.
    const face = (t) => { const o = from(t, s); return Math.atan2(-o.nx, -o.nz); }; let t = t0 + 2;
    while (t < t1 - 9) { const kind = pick(['adobe1', 'adobe2', 'adobe3']), k = 1.2 * rng.range(0.8, 0.95), w = { adobe1: 11.1, adobe2: 12, adobe3: 13.1 }[kind] * k, d = { adobe1: 8.5, adobe2: 8.5, adobe3: 6.9 }[kind] * k, [x, z] = at(t + w / 2 + 0.4, deep - 1 - d / 2); t += building(kind, x, z, face(t + w / 2), { k, road: 1, gap: 0.4 }) ? w + rng.range(1.5, 6) : 2.5; }
    for (let i = 0; i < 26; i++) { const [x, z] = at(rng.range(t0 + 3, t1 - 3), rng.range(v0 + 2.4, deep - 3)), kind = ['crates', 'lowwall', 'palm', 'sandbags', 'lowwall', 'well', 'car', 'crates', 'scrub'][i % 9]; if (i < 9 || rng.next() < 0.45) put({ kind, x, z, k: kind === 'palm' ? rng.range(0.85, 1.1) : 1.15, yaw: rng.range(0, 6.28) }, { gap: 0.5, road: 0.5 }); }
  }
  // The street beside them is barricaded, first from one side and then from the other.
  [[10, -1], [20, 1], [49, 1], [58, -1], [84, -1], [94, 1]].forEach(([t, s], n) => { [1.7, 5].forEach((v, i) => { const [x, z] = P(V + t + i * 0.8, s * v), o = from(V + t, 1), kind = (n + i) % 3 === 0 ? 'car' : (n + i) % 3 === 1 ? 'sandbags' : 'crates', p = { kind, x, z, k: kind === 'car' ? 1.3 : 1, yaw: Math.atan2(o.ux, o.uz) + (kind === 'car' ? Math.PI / 2 + rng.range(-0.3, 0.3) : rng.range(-0.15, 0.15)), bar: true }; if (land.free(footprint(p), 0)) { props.push(p); land.add(footprint(p)); } }); });
  // Houses stand in a row along the foot of the rock, above the floods, and face the track. Each has a walled yard in front, and neighbours share a wall.
  const row = (t0, t1, side, { dense = 0.9, mosque = false } = {}) => {
    let prayed = !mosque; for (let t = t0; t < t1;) {
      const big = !prayed && t > (t0 + t1) / 2 - 24, w = big ? 27 : rng.range(17, 20.5), a = from(t, side), b = from(t + w, side), c = from(t + w / 2, side), back = Math.min(room(a), room(b), room(c));
      if (!big && rng.next() > dense) { t += w * 0.6; continue; }
      const kind = big ? 'mosque' : pick(['adobe1', 'adobe1', 'adobe2', 'adobe3']), k = big ? 1.1 : 1.2 * rng.range(0.94, 1.03), deep = { adobe1: 8.5, adobe2: 8.5, adobe3: 6.9, mosque: 12.2 }[kind] * k, yaw = Math.atan2(-c.nx, -c.nz); let v = back - 2 - deep / 2, house = null;
      for (const q of [0, 1.5, 3]) { const [x, z] = c.at(v - q); house = building(kind, x, z, yaw, { shape: big ? 'hall' : kind, k, road: 1, gap: 0.7 }); if (house) { v -= q; break; } }
      if (!house) { t += 5; continue; }
      if (big) { const [x, z] = toWorld(house, 8.9 * k, 3.3 * k); solidShape('minaret', null, x, z, yaw, k).base = house.base; prayed = true; }
      const front = v - deep / 2 - 0.4; let yard = front; while (yard > front - 7.5 && [a, b, c].every((o) => roadDist(...o.at(yard - 0.5)) > 4.6)) yard -= 0.5;
      if (front - yard > 2.6 && !big) {
        for (const o of [a, b]) fence(...o.at(Math.min(v, room(o) - 1.5)), ...o.at(yard), { kind: 'lowwall', gaps: 0.05, trim: 0.35 });
        const g0 = from(t + w / 2 - 1.9, side).at(yard), g1 = from(t + w / 2 + 1.9, side).at(yard); fence(...a.at(yard), ...g0, { kind: 'lowwall', gaps: 0.08, trim: 0.35 }); fence(...g1, ...b.at(yard), { kind: 'lowwall', gaps: 0.08, trim: 0.35 });
        const p = from(t + (rng.next() < 0.5 ? 3.6 : w - 3.6), side).at(yard + 3.2); put(rng.next() < 0.6 ? { kind: 'palm', x: p[0], z: p[1], k: rng.range(0.85, 1.1), yaw: rng.range(0, 6) } : { kind: pick(['car', 'crates', 'well']), x: p[0], z: p[1], k: 1.2, yaw: yaw + rng.range(-0.4, 0.4) }, { gap: 0.3, road: 0.3 });
      }
      if (big) for (let i = 0; i < 5; i++) { const [x, z] = from(t + 3 + i * 5.2, side).at(front - 3); put({ kind: 'stall', x, z, k: 1.15, yaw, tint: i }, { road: 0.4, gap: 0.4 }); } // the market, in front of the mosque
      t += w;
    }
  };
  row(V + 75, arc(330, 322), 1, { mosque: true }); row(V - 6, V + 32, 1); row(V + 37, V + 69, -1, { dense: 1 }); row(V + 104, arc(330, 322), -1);
  row(arc(468, 218), arc(556, 184), 1, { dense: 0.7 }); row(arc(468, 218), arc(556, 184), -1, { dense: 0.7 });
  // Gardens on the flat ground: barley and vegetables in plots between low walls, with date palms along the edges.
  const garden = (t, w, side) => {
    const a = from(t, side), b = from(t + w, side), c = from(t + w / 2, side); let v0 = 5; while (v0 < 14 && [a, b, c].some((o) => roadDist(...o.at(v0)) < 5.2)) v0 += 0.5; const v1 = Math.min(room(a), room(b), room(c), v0 + 26) - 3; if (v1 - v0 < 9) return false;
    const lot = plot([a.at(v0), b.at(v0), b.at(v1), a.at(v1)]); if (!land.free(lot, 0.1) || lot.pts.some(([x, z]) => edge(x, z) > -2.4)) return false; land.add(lot);
    for (const [p, q] of [[a.at(v0), b.at(v0)], [a.at(v0), a.at(v1)], [b.at(v0), b.at(v1)], [a.at(v1), b.at(v1)]]) fence(...p, ...q, { kind: 'lowwall', gaps: 0.16, trim: 0.35 });
    for (let v = v0 + 3.4; v < v1 - 3; v += rng.range(5.5, 7.5)) for (const d of [5.2, w - 5.2]) if (rng.next() < 0.62) { const [x, z] = from(t + d, side).at(v); put({ kind: 'palm', x, z, k: rng.range(0.9, 1.25), yaw: rng.range(0, 6) }, { lot, road: 0, gap: 0.3 }); }
    strips.push({ pts: lot.pts, crop: pick([1, 3, 3, 2, 5, 0]) }); return true;
  };
  for (const [p, q] of [[arc(126, 304), arc(206, 336)], [arc(346, 125), arc(372, 132)]]) for (const side of [-1, 1]) for (let t = p; t < q;) { const w = rng.range(17, 25); t += garden(t, w, side) ? w + 0.6 : 5; }
  // The two oases: palms, thorn trees and reeds round the water, and a few small fields between low walls. The middle stays open.
  for (const [n, { x, z, r }] of PONDS.entries()) {
    const [cx, cz, wide] = GREENS[n], spot = (a, d) => [x + Math.sin(a) * d, z + Math.cos(a) * d];
    for (let i = 0; i < 24; i++) { const [a, b] = spot((i + rng.range(-0.35, 0.35)) / 24 * 6.283, r + rng.range(3.4, 10)); put({ kind: 'palm', x: a, z: b, k: rng.range(0.95, 1.35), yaw: rng.range(0, 6) }, { road: 0.5, gap: 0.2 }); }
    for (let i = 0; i < 34; i++) { const [a, b] = spot(rng.range(0, 6.283), r + rng.range(1, 9)); put({ kind: i % 9 === 4 ? 'acacia' : 'scrub', x: a, z: b, k: rng.range(1, 1.7), yaw: rng.range(0, 6) }, { road: 0.9, gap: 0.1 }); }
    for (let i = 0, fields = 0; i < 80 && fields < 4; i++) {
      const a = rng.range(0, 6.283), d = rng.range(26, wide - 10), yaw = rng.range(0, 3.14), w = rng.range(18, 28), h = rng.range(12, 18), c = Math.cos(yaw), s = Math.sin(yaw), px = cx + Math.sin(a) * d, pz = cz + Math.cos(a) * d, lot = plot([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [px + u * w / 2 * c + v * h / 2 * s, pz - u * w / 2 * s + v * h / 2 * c]));
      if (!land.free(lot, 1.2) || samples(box(px, pz, yaw, w / 2, h / 2)).some(([a, b]) => edge(a, b) > -2.4 || wet(a, b) < 3 || roadDist(a, b) < 4.6 || !clearOf(a, b, -4) || nearRoute(a, b, 5))) continue;
      land.add(lot); fields++; lot.pts.forEach((p, k) => fence(...p, ...lot.pts[(k + 1) % 4], { kind: 'lowwall', gaps: 0.3, trim: 0.35 })); strips.push({ pts: lot.pts, crop: pick([1, 3, 3, 0, 2]) });
      for (let k = 0; k < 2; k++) { const [u, v] = [rng.range(-1, 1) * (w / 2 - 3), (k ? 1 : -1) * (h / 2 - 2.6)]; put({ kind: 'palm', x: px + u * c + v * s, z: pz - u * s + v * c, k: rng.range(0.9, 1.2), yaw: rng.range(0, 6) }, { lot, road: 0, gap: 0.3 }); }
    }
  }
  // Camps where the side canyon comes in.
  for (const [x, y, yaw] of [[383, 121, 0.4], [391, 126, 0.1], [420, 178, 2.6], [366, 146, 3.4], [440, 156, -1.2]]) { const [a, b] = world(x, y); put({ kind: 'tent', x: a, z: b, k: 1.25, yaw }, { gap: 1 }); }
  // Fallen rock along the foot of every wall, and enough of it out in the open for people to fight from.
  const boulder = (x, z, big, rules) => { const p = put({ kind: big ? 'rock2' : 'rock', x, z, k: big ? rng.range(0.8, 1.25) : rng.range(0.8, 1.5), yaw: rng.range(0, 6.28) }, { gap: 0.3, road: 0.6, ...rules }); if (p && big) solid.push([x, z, 3]); return p; };
  for (const l of [TRACK, lineOf(LINES.fork), lineOf(LINES.finger), lineOf(LINES.north), lineOf(LINES.basin), lineOf(LINES.south)]) { const M = measure(l); for (const side of [-1, 1]) for (let t = rng.range(0, 8); t < M.len; t += rng.range(5, 13)) { const [x, z, ux, uz] = along(M, t); let v = 3; while (v < 110 && edge(x - uz * side * v, z + ux * side * v) < -2.2) v += 0.5; v -= rng.range(0.4, 2.6); boulder(x - uz * side * v, z + ux * side * v, rng.next() < 0.3); } }
  { let side = 1; for (let t = Math.max(0, L.at[START] - 60); t < Math.min(L.len, L.at[END] + 170); t += rng.range(7, 12)) { side = rng.next() < 0.75 ? -side : side; const o = from(t, side), v = rng.range(5.5, 15), [x, z] = o.at(v), what = rng.next(); if (what < 0.75) boulder(x, z, what < 0.4); else if (what < 0.92) { const [a, b] = from(t + rng.range(4, 9), side).at(v + rng.range(-2, 2)); if (edge(x, z) < -2 && edge(a, b) < -2 && roadDist(x, z) > 4.2 && roadDist(a, b) > 4.2) fence(x, z, a, b, { kind: 'lowwall', gaps: 0.1 }); } else put({ kind: 'sandbags', x, z, yaw: rng.range(0, 6) }, { gap: 0.4 }); } }
  // Thorn trees and scrub, thicker where water stands after rain. A little of it grows on the plateau too.
  for (let gx = MAP.x0 + 5; gx < MAP.x0 + MAP.w * MAP.cell - 5; gx += 9) for (let gz = MAP.z0 + 5; gz < MAP.z0 + MAP.h * MAP.cell - 5; gz += 9) {
    const x = gx + rng.range(-3.6, 3.6), z = gz + rng.range(-3.6, 3.6), e = edge(x, z), wet = noise(x, z + 300, 48), yaw = rng.range(0, 6), p = rng.next();
    if (e < -2.5) { if (p < 0.05 + 0.14 * Math.max(0, wet)) put({ kind: 'acacia', x, z, k: rng.range(1, 1.5), yaw }, { gap: 0.4, road: 1 }); else if (p < 0.42 + wet * 0.3) put({ kind: 'scrub', x, z, k: rng.range(0.9, 1.7), yaw }, { gap: 0.2, road: 0.9 }); }
    else if (e > 24) { const rim = { on: (a, b) => edge(a, b) > 21, road: -9, gap: 0.3 }; if (p < 0.1 + 0.12 * Math.max(0, wet)) put({ kind: 'scrub', x, z, k: rng.range(0.9, 1.6), yaw }, rim); else if (p > 0.95) boulder(x, z, p > 0.985, rim); else if (p > 0.94) put({ kind: 'acacia', x, z, k: rng.range(0.9, 1.2), yaw }, rim); }
  }
}
export const CANYON = { ...mission, make };
