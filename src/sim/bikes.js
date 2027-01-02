// Motorbikes, in the canyon only. Two soldiers on each, alone or in a group of up to four. Some race up the riverbed, and their riders get off
// close to the squad. Others ride over the plateau to the edge of the cliff, and their riders fire down from there.
// A bike goes wherever people can walk, so it needs no route of its own: it follows the soldiers' way to the squad.
import { LAND, isBlocked, heightAt } from './level.js';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const isCar = (e) => e.type !== 'soldier' && e.type !== 'bike';
// How many people these enemies are.
export const heads = (list) => list.reduce((n, e) => n + (e.type === 'bike' ? 2 : 1), 0);

// How many bikes come together, 1 to 4.
export function pack(S) { const o = S.T.director.bikes.odds; let r = S.rng.next() * o.reduce((a, b) => a + b, 0); for (let i = 0; i < o.length; i++) if ((r -= o[i]) < 0) return i + 1; return 1; }
// Sends n of them, one shortly after the other. top: over the plateau to the edge of the cliff. Returns how many there will be.
export function sendBikes(S, n, top) {
  const B = S.T.director.bikes, group = S.nextId++; let from, posts = null, goals = null;
  if (top) {
    n = Math.min(n, Math.floor((B.most - heads(S.enemies.filter((e) => e.rim)) - S.convoy.filter((p) => p.rim).length * 2) / 2)); const o = n > 0 && S.lookout(); if (!o) return 0;
    const l = Math.hypot(o.x1 - o.x, o.z1 - o.z) || 1, ox = (o.x1 - o.x) / l, oz = (o.z1 - o.z) / l; from = (i) => { const k = (i - (n - 1) / 2) * 4, p = [o.x1 + oz * k, o.z1 - ox * k]; return LAND.top(...p) ? p : [o.x1, o.z1]; };
    // The bikes stop a little way back from the edge. The riders walk the last few metres and spread out along it.
    const at = (k, back) => { let x = o.x + oz * k + ox * back, z = o.z - ox * k + oz * back; for (let i = 0; i < 8; i++) { if (LAND.top(x, z, 1.2)) return [x, z]; x += ox * 2.5; z += oz * 2.5; } return [o.x + ox * back, o.z + oz * back]; };
    goals = (i) => at((i - (n - 1) / 2) * 9, 8); posts = (i) => [-2.3, 2.3].map((k) => at((i - (n - 1) / 2) * 9 + k, 0));
  } else { const way = S.wayIn('soldier', null); if (!way) return 0; from = () => [way.x, way.z]; }
  let at = S.time; const side = S.rng.next() < 0.5 ? -1 : 1;
  for (let i = 0; i < n; i++) { const [x, z] = from(i); S.convoy.push({ at, x, z, group, i, side, rim: top, goal: goals?.(i), posts: posts?.(i) }); at += S.rng.range(...B.follow); }
  const [x, z] = from(0); S.bikesAt = S.time; S.emit('contact', { x, z, kind: 'bike', n, rim: !!top }); return n;
}
export function arrive(S) {
  if (!S.convoy.length) return; const now = S.convoy.filter((p) => p.at <= S.time); if (!now.length) return; S.convoy = S.convoy.filter((p) => p.at > S.time);
  for (const p of now) { S.place('bike', p.x, p.z, 0); const e = S.enemies.at(-1); Object.assign(e, { group: p.group, i: p.i, way: p.side, v: S.T.enemies.bike.speed * 0.8, stop: S.rng.range(...S.T.director.bikes.stop), snag: 0, wheel: 0, ...(p.rim && { rim: p.goal, posts: p.posts, hull: Math.atan2(p.goal[0] - p.x, p.goal[1] - p.z) }) }); }
}
// One bike, one step.
export function ride(S, e, E, dt) {
  if (e.hp <= 0 || e.gone) return; // shot down earlier in this step
  const L = S.level, B = S.T.director.bikes, cx = S.center.x - e.x, cz = S.center.z - e.z, d = Math.hypot(cx, cz) || 1; if (!e.seen && S.inView(e.x, e.z)) { e.seen = true; e.seenAt = S.time; }
  let tx = S.center.x, tz = S.center.z, steer = 0, slow = 1;
  if (e.rim) { [tx, tz] = e.rim; if (Math.hypot(tx - e.x, tz - e.z) < e.v * e.v / (2 * E.brake) + 1) e.stopping = true; }
  else { [tx, tz] = S.lane(e, L.block) ?? [tx, tz]; if (S.inView(e.x, e.z, 0.92) && d < e.stop && (e.sees || d < e.stop * 0.7)) e.stopping = true; steer = Math.sin(S.time * 1.4 + e.id) * 0.1; }
  const want = Math.atan2(tx - e.x, tz - e.z); e.hull ??= want; const s = Math.sin(e.hull), c = Math.cos(e.hull);
  // Keep clear of the others in the group, and go round what stands in the way.
  for (const o of S.enemies) { if (o === e || o.type !== 'bike') continue; const x = o.x - e.x, z = o.z - e.z, along = x * s + z * c, off = x * c - z * s; if (along > -1 && along < 9 && Math.abs(off) < 2.6) { slow = Math.min(slow, along < 4 ? 0.7 : 0.88); steer -= Math.sign(off || e.way) * 0.22 * (1 - along / 10); } }
  if (!e.rim) for (const o of S.props.at(e.x + s * 5, e.z + c * 5, 6)) { const r = Math.max(o.b.hw, o.b.hd); if (o.p.down || r > 2.6 || o.p.kind === 'scrub' || o.p.kind === 'bush') continue; const x = o.b.x - e.x, z = o.b.z - e.z, along = x * s + z * c, off = x * c - z * s; if (along > 0 && along < 11 && Math.abs(off) < r + 1.3) steer -= Math.sign(off || e.way) * 0.9 * (1 - along / 13); }
  if (S.time < (e.swerve ?? 0)) steer += e.way * 0.55;
  const err = wrap(want + clamp(steer, -0.9, 0.9) - e.hull); if (S.fires.length && !S.shy(e, s, c, 1)[2]) slow = 0;
  e.v = Math.max(0, e.v + clamp((e.stopping ? 0 : E.speed * slow * (1 - 0.6 * Math.min(1, Math.abs(err) / 1.1))) - e.v, -E.brake * dt, E.pull * dt));
  e.wheel += (clamp(err * 2.6, -1, 1) - e.wheel) * Math.min(1, dt * 7); e.hull = wrap(e.hull + e.wheel * Math.min(e.v / E.turn, 2.4) * dt);
  const shut = (a, b) => e.rim ? !LAND.top(a, b) : isBlocked(L, a, b);
  if (S.time < (e.slip ?? 0)) { e.v = 4; e.hull += clamp(wrap(want - e.hull), -3.5 * dt, 3.5 * dt); } // walked round a corner it had run into
  const way = S.time < (e.slip ?? 0) ? want : e.hull, x = e.x + Math.sin(way) * e.v * dt, z = e.z + Math.cos(way) * e.v * dt;
  if (!shut(x, z)) { e.x = x; e.z = z; e.snag = Math.max(0, e.snag - dt * 0.5); } else { if (!shut(x, e.z)) e.x = x; else if (!shut(e.x, z)) e.z = z; e.v *= 1 - Math.min(1, dt * 4); if ((e.snag += dt) > 0.4 && S.time > (e.slip ?? 0)) e.slip = S.time + 1.2; if (e.snag > 2.5) { e.slip = 0; e.stopping = true; } } // no way on: get off here
  // Whoever sits behind fires on the way, without much hope of hitting anything.
  e.engaged = !e.rim && e.sees && d < E.range && S.inView(e.x, e.z, 0.9); e.moving = true; e.yaw += wrap((e.engaged ? Math.atan2(cx, cz) : e.hull) - e.yaw) * Math.min(1, dt * 6); e.cool -= dt; if (e.engaged && e.cool <= 0) S.shootAt(e, E, null);
  S.flatten(e); if (e.stopping && e.v < 0.6) dismount(S, e);
}
// Both get off and carry on as soldiers. The bike stays behind.
export function dismount(S, e) {
  e.gone = true; S.parked.push({ id: e.id, x: e.x, z: e.z, hull: e.hull }); S.emit('parked', { x: e.x, z: e.z, id: e.id, hull: e.hull });
  for (const i of [0, 1]) Object.assign(rider(S, e, i, 0.55), { yaw: e.hull, seat: i, cool: S.rng.range(...S.T.director.bikes.ready), sees: e.sees, seen: e.seen, seenAt: e.seenAt });
}
// Rider 0 steers, rider 1 sits behind.
function rider(S, e, i, out) {
  const side = i ? -1 : 1, s = Math.sin(e.hull), c = Math.cos(e.hull), k = out * side; let x = e.x + c * k, z = e.z - s * k; if (e.rim ? !LAND.top(x, z) : isBlocked(S.level, x, z)) { x = e.x; z = e.z; }
  S.place('soldier', x, z, 0, { role: i ? 'flank' : 'push', side: e.i % 2 ? -e.way : e.way, plan: null, group: e.group }); const m = S.enemies.at(-1); if (e.rim) Object.assign(m, { rim: e.posts[i], role: 'base', blind: 0, arc: 0 }); return m;
}
// Shot from under them. A blast usually kills both. Bullets often leave one lying dazed on the ground, who then gets up and fights.
export function crash(S, e, weapon, at, who) {
  const W = S.T.weapons[weapon], E = S.T.enemies.bike, tally = (type) => { S.stats.kills[type]++; if (W) S.stats[who ? 'mateKills' : 'playerKills']++; }, luck = E.spill * (W && !W.bullets ? 0.25 : 1), ahead = e.v * 0.22;
  tally('bike'); S.emit('kill', { kind: 'bike', x: e.x, z: e.z, yaw: e.hull ?? e.yaw, weapon, id: e.id, at, body: e, who }); e.hull ??= e.yaw;
  for (const i of [0, 1]) {
    if (S.rng.next() < luck) { const m = rider(S, e, i, 1.7), x = m.x + Math.sin(e.hull) * ahead, z = m.z + Math.cos(e.hull) * ahead; S.enemies.pop(); if (e.rim ? LAND.top(x, z) : !isBlocked(S.level, x, z)) { m.x = x; m.z = z; } Object.assign(m, { yaw: e.hull + (i ? 0.7 : -0.6), dazed: S.time + S.rng.range(1.3, 2.4), seen: e.seen, seenAt: e.seenAt }); S.spilled.push(m); continue; } // joins the others in the next step, after this shot is done
    tally('soldier'); const k = i ? -1.2 : 0.4; S.emit('kill', { kind: 'soldier', x: e.x + Math.sin(e.hull) * k, z: e.z + Math.cos(e.hull) * k, yaw: e.hull, weapon, id: S.nextId++, at, body: null, who });
  }
}
// A bike without riders, hit by a round: knocked over, and nothing more.
export function knockOver(S, p, reach, weapon, who) {
  let any = false; for (const b of S.parked) if (Math.hypot(b.x - p.x, b.z - p.z, Math.max(0, p.y - heightAt(b.x, b.z) - 3)) < reach) { b.down = any = true; S.emit('kill', { kind: 'bike', x: b.x, z: b.z, yaw: b.hull, weapon, id: b.id, at: { x: p.x, z: p.z }, body: null, who, hulk: true }); }
  if (any) S.parked = S.parked.filter((b) => !b.down); return any;
}
