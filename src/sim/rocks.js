// Rock brought down on the squad's way, in the canyon only. On the way out a bunker stops the squad. Once the gunship has destroyed it, the enemy blows up the whole
// stretch of cliff above it. That closes the canyon, and the gunship has to open the wall of the compound beside it. Elsewhere, soldiers up on the rim plant smaller charges. If nobody stops them, rubble
// covers the floor there, and everyone is slow on it. Where all this can happen is part of the land: see FALLS in canyon.js.
import { LAND, heightAt, footprint } from './level.js';
import { stand, defend } from './works.js';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export const falling = (S, id) => { if (!S.fell.has(id)) return 0; const f = S.level.falls[id], t = (S.time - S.fell.get(id)) / f.last; return f.big ? Math.max(0, Math.min(1, t)) : ease(t); };

// Brings one down. long: it happened before this phone joined in.
export function bring(S, id, long = false) {
  const f = S.level.falls[id], L = S.level; if (!f || S.fell.has(id)) return; S.fell.set(id, long ? S.time - 99 : S.time);
  const near = L.props.filter((p) => !p.high && Math.hypot(p.x - f.middle[0], p.z - f.middle[1]) < 75).map((p) => [p, heightAt(p.x, p.z)]); LAND.raise(id, 1); for (const [p, y] of near) if (Math.abs(heightAt(p.x, p.z) - y) > (L.edge(p.x, p.z) > 0 ? 0.9 : 1.6)) p.down = p.gone = true; if (!long) LAND.raise(id, 0); // buried, or it stood on what broke away
  for (const c of f.cells.shut) L.block[c] = L.car[c] = L.tank[c] = 1; for (const c of f.cells.tall) L.tall[c] = 1; for (const c of f.cells.rough) L.rough[c] = 1;
  if (f.big) { const under = (o) => L.block[cell(o)] && Math.hypot(o.x - f.middle[0], o.z - f.middle[1]) < 55; S.hulks = S.hulks.filter((h) => !under(h)); S.parked = S.parked.filter((b) => !under(b)); } // wrecks on the road are buried
  const way = f.big ? L.breach.path : [...L.route1, ...L.route2, ...L.breach.path]; for (const r of f.rocks) if (r.big && L.edge(r.x, r.z) < -1 && !way.some(([x, z]) => Math.hypot(x - r.x, z - r.z) < 4.5)) { const o = { b: footprint({ kind: 'rock2', x: r.x, z: r.z, k: r.k, yaw: r.yaw }), q: 1 }; S.cover.add(o); S.solid.add(o); }
  S.emit('fall', { id, x: f.x, z: f.z, big: f.big, long });
}
// Each step: the ground rises while the rock is still coming down.
export function settle(S) { for (const [id, at] of S.fell) if (S.time - at < S.level.falls[id].last + 0.2) LAND.raise(id, falling(S, id)); }
const bury = (S, f) => { for (const e of [...S.enemies]) { const c = S.level, d = Math.hypot(e.x - f.middle[0], e.z - f.middle[1]); if (d < (f.big ? 55 : 34) && (f.big ? c.block : c.rough)[cell(e)] && c.edge(e.x, e.z) < 3 || Math.hypot(e.x - f.brow[0], e.z - f.brow[1]) < (f.big ? 20 : 6) && !e.leaving) S.hurtEnemy(e, 1e4, null, { x: f.middle[0], z: f.middle[1] }); } };
const cell = (e) => { const M = LAND.MAP, i = Math.floor((e.x - M.x0) / M.cell), j = Math.floor((e.z - M.z0) / M.cell); return j * M.w + i; };

// ---------- The great collapse ----------
// The bunker opens fire, and the squad gets no further.
export function halt(S) { const [x, z] = S.level.breach.bunker; S.stage = 'pinned'; S.progress = 0; S.setPhase('breach'); stand(S); S.nextWave = Math.max(S.nextWave, 6); S.emit('pinned', { x, z }); }
function collapse(S) { bring(S, 0); bury(S, S.level.falls[0]); S.path = S.level.breach.path; S.leg = 1; S.stage = 'fall'; S.progress = 0; }
// pinned: until the gunship has destroyed the bunker. still: a moment to see it burn, and then the cliff above it comes down. fall: the squad keeps its head down.
// close, ask: it moves up to the compound and waits there for the gunship to open the wall.
export function breach(S, dt) {
  const B = S.level.breach, M = S.T.mission.breach;
  if (S.through) { S.stage = null; stand(S); return S.setPhase('move2'); }
  if (S.stage === 'pinned') { if (!B.post.gone) return defend(S, dt); S.stage = 'still'; S.works = []; S.stillTo = S.time + M.still; return; }
  if (S.stage === 'still') { if (S.time >= S.stillTo) collapse(S); return; }
  if (S.stage === 'fall') { if (S.time - S.fell.get(0) > M.wait) { S.stage = 'close'; S.progress = 0; stand(S); S.nextWave = Math.max(S.nextWave, 6); S.emit('ask', { x: B.wall[0], z: B.wall[1] }); } return; }
  if (S.stage === 'close') { S.walk(dt, B.stage + 1); if (S.leg > B.stage) { S.stage = 'ask'; S.slots = S.posts(); for (const m of S.alive) m.lookAgain = 0; } }
}
// The hole in the wall.
export function open(S, long = false) {
  if (S.through) return; const B = S.level.breach; S.through = true; for (const c of B.open) S.level.block[c] = S.level.tall[c] = 0; for (const p of B.panels) p.down = p.gone = true;
  const [x, z] = B.wall; if (!long) for (const e of [...S.enemies]) if (Math.hypot(e.x - x, e.z - z) < 9) S.hurtEnemy(e, 400, null, { x: B.charge[0], z: B.charge[1] }); S.emit('breach', { x, z, long });
}

// ---------- Charges on the rim ----------
// The place ahead that a group could still rig before the squad has gone past, or nothing.
export function target(S) {
  const R = S.T.director.rim.charge; if (!S.path || !S.phase.startsWith('move')) return null; let best = null;
  for (const f of S.level.falls) { if (f.big || S.fell.has(f.id) || S.rigs.has(f.id)) continue; const d = gap(S, f); if (d >= R.ahead[0] && d <= R.ahead[1] && S.inView(...f.brow, 0.94) && (!best || d < best.d)) best = { f, d }; }
  return best?.f ?? null;
}
// How far the squad still has to walk to get there. Below zero: it is past, or does not lead there.
function gap(S, f) {
  let x = S.center.x, z = S.center.z, far = 0, best = Infinity, at = -1; for (let k = S.leg; k < S.path.length; k++) { const [a, b] = S.path[k]; far += Math.hypot(a - x, b - z); x = a; z = b; const d = Math.hypot(x - f.x, z - f.z); if (d < best) { best = d; at = far; } } return best < 14 ? at : -1;
}
export function rig(S, n) {
  const f = target(S); if (!f) return 0; const R = S.T.director.rim, [x, z] = f.brow; n = Math.max(2, Math.min(n, R.most - S.enemies.filter((e) => e.rim).length)); if (n < 2) return 0; const way = S.over(x, z, Math.atan2(x - f.x, z - f.z)); if (!way) return 0;
  const l = Math.hypot(way.x1 - x, way.z1 - z) || 1, ox = (way.x1 - x) / l, oz = (way.z1 - z) / l, group = S.nextId++;
  for (let i = 0; i < n; i++) { const k = i ? (i % 2 ? 1 : -1) * S.rng.range(4.5, 7) : 0; S.climb(way, oz * k, -ox * k, i, { role: 'base', plan: null, group, blind: 0, sap: f.id }); }
  S.rigs.set(f.id, { done: 0, fuse: 0 }); S.emit('rig', { id: f.id, x, z }); return n;
}
// One of them kneels over the charge while the others keep watch. Shoot them all and it never goes off.
export function sappers(S, dt) {
  if (!S.rigs.size) return; const R = S.T.director.rim.charge;
  for (const [id, r] of S.rigs) {
    if (r.over) continue; const f = S.level.falls[id], [x, z] = f.brow, men = S.enemies.filter((e) => e.sap === id && e.hp > 0), far = S.path ? gap(S, f) : -1;
    if (r.fuse) { if (S.time < r.fuse) continue; r.over = true; if (far < 6) continue; bring(S, id); bury(S, f); continue; }
    if (!men.length) { r.over = true; S.emit('stopped', { id, x, z }); continue; }
    if (far < 9 || !S.phase.startsWith('move')) { r.over = true; for (const e of men) { e.sap = undefined; e.planting = false; } continue; } // too late: they stay and shoot
    const one = men.reduce((a, e) => Math.hypot(e.x - x, e.z - z) < Math.hypot(a.x - x, a.z - z) ? e : a); for (const e of men) if (e !== one) e.planting = false; one.rim = [x, z];
    if (Math.hypot(one.x - x, one.z - z) < 0.9 && S.time >= one.panic) { one.planting = true; r.done += dt; } else one.planting = false;
    if (r.done >= R.plant) { r.fuse = S.time + R.fuse; for (const e of men) { Object.assign(e, { planting: false, sap: undefined }); S.retreat(e, Math.atan2(x - f.x, z - f.z)); } S.emit('lit', { id, x, z }); }
  }
}
// Is the squad about to walk under rock that is coming down, or about to?
export const wait = (S) => { for (const [id, r] of S.rigs) if (r.fuse && !r.over && gap(S, S.level.falls[id]) < 24) return true; for (const [id, at] of S.fell) if (S.time - at < S.level.falls[id].last && Math.hypot(S.level.falls[id].x - S.center.x, S.level.falls[id].z - S.center.z) < 26) return true; return false; };
// What is left of a walking pace here.
export const footing = (S, x, z, type) => { const c = cell({ x, z }); return S.level.rough[c] ? S.T.director.rim.charge.pace[type] : 1; };
