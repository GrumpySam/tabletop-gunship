// What makes the missions differ once the squad is on its way: a plane that leaves on time with the man they are after, places where heavy
// weapons set off a disaster, people who drive off in cars, and a convoy for a pickup. A mission asks for these in its own land's file:
// flee: { time, car: { at, path }, plane: { x, z, yaw, run } }   hot: [{ x, z, r }]   evac: { cars: [{ x, z, yaw }], path }   exfil: { kind: 'convoy', away }
import { heightAt } from './level.js';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const GAP = 13, FLOOD = 2.6; // metres between the cars of a convoy; seconds a disaster is seen before the mission ends

export function begin(S) {
  const F = S.level.flee, E = S.level.evac; S.cars = []; S.doom = null; S.burst = []; S.boss = null; S.chased = S.scared = false; S.tail = [];
  S.flight = F ? { left: F.time, state: 'wait', plane: { ...F.plane, y: 0, v: 0, leg: 0 } } : null;
  if (F?.car) S.setOff = F.car.at + S.rng.int(-3, 4); // not at the same moment every time
  if (E) S.cars = E.cars.map((c) => ({ ...c, v: 0, leg: 0, state: 'wait' }));
}
// The mission is lost, but the player still sees why.
export const lose = (S, why, wait = FLOOD) => { S.doom ??= { at: S.time + wait, why }; };

// ---------- Where heavy weapons are not allowed ----------
// reach: how far a blast carries beyond the place it lands.
export const hotAt = (level, x, z, reach = 0) => level.hot?.find((h) => Math.hypot(x - h.x, z - h.z) < h.r + reach);
const reachOf = (W) => W.burst ? W.splash * 0.5 : 0;
// Would this weapon do harm there? (Once the leader is caught nobody minds about the plane.) The warning at the crosshair and the rule itself both ask here.
export const risky = (S, slot, p) => slot === 'cannon' || !p || (S.taken && S.level.flee) ? null : hotAt(S.level, p.x, p.z, reachOf(S.T.weapons[slot])) ?? null;
export function touchOff(S, slot, p, who) {
  if (S.doom) return; const h = risky(S, slot, p); if (!h) return;
  // At the edge of such a place, and for the first time: a fire and a fright. After that, or right among the tanks, there is no second chance.
  if (!S.scared && Math.hypot(p.x - h.x, p.z - h.z) > h.r * 0.62) { S.scared = true; S.emit('close', { x: p.x, z: p.z, who }); return; }
  // One goes up, and the fire runs on to the others close by.
  const near = S.level.hot.filter((o) => Math.hypot(o.x - h.x, o.z - h.z) < 75).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z));
  S.burst = near.slice(0, 5).map((o, i) => ({ at: S.time + i * 0.42, x: o.x, z: o.z, r: o.r, who })); lose(S, 'blast', 3.4);
}
function chain(S) {
  S.burst = S.burst.filter((b) => {
    if (S.time < b.at) return true; S.emit('inferno', { x: b.x, z: b.z, r: b.r });
    for (const e of [...S.enemies]) if (Math.hypot(e.x - b.x, e.z - b.z) < b.r + 6) S.hurtEnemy(e, 999, null, { x: b.x, z: b.z }); return false;
  });
}

// ---------- The leader and the plane ----------
// Follows a line of points. Returns false at its end.
function follow(o, path, speed, grip, dt) {
  const p = path[o.leg]; if (!p) return false; const dx = p[0] - o.x, dz = p[1] - o.z, d = Math.hypot(dx, dz); if (d < Math.max(2.4, o.v * 0.3)) { o.leg++; return o.leg < path.length; }
  const turn = clamp(wrap(Math.atan2(dx, dz) - o.yaw), -grip * dt, grip * dt); o.yaw = wrap(o.yaw + turn); o.v += clamp(speed * (1 - Math.min(0.6, Math.abs(turn / dt) * 0.35)) - o.v, -7 * dt, 4 * dt); o.x += Math.sin(o.yaw) * o.v * dt; o.z += Math.cos(o.yaw) * o.v * dt; return true;
}
function flight(S, dt) {
  const F = S.level.flee, f = S.flight; if (!f) return;
  if (S.phase === 'move1') {
    if (F.car && !S.chased && S.leg > S.setOff) { S.chased = true; const [x, z] = F.car.path[0], [a, b] = F.car.path[1]; S.place('soft', x, z, 0.1); const e = S.boss = S.enemies.at(-1); Object.assign(e, { x, z, yaw: Math.atan2(a - x, b - z), boss: true, v: 11, leg: 1, sees: false, seen: true }); e.hull = e.yaw; S.emit('bosscar', { x, z }); }
    if (f.state === 'wait') { f.left -= dt; if (f.left <= 0) { f.left = 0; f.state = 'roll'; S.emit('rolling'); lose(S, 'plane', 9); } }
  }
  if (f.state === 'roll') { const p = f.plane; if (!follow(p, F.plane.run, 30, 0.9, dt)) { p.leg = F.plane.run.length; p.v = Math.min(42, p.v + 9 * dt); p.x += Math.sin(p.yaw) * p.v * dt; p.z += Math.cos(p.yaw) * p.v * dt; } if (p.v > 27) p.y = Math.min(40, p.y + (p.v - 25) * 0.55 * dt); }
  const e = S.boss; if (e && (e.hp <= 0 || e.gone || !S.enemies.includes(e))) S.boss = null;
}
// The car with the leader in it keeps to the road and stops for nobody.
export function race(S, e, dt) { const P = S.level.flee.car.path; e.moving = true; e.sees = false; if (!follow(e, P, S.T.flee.car, 1.9, dt)) { e.gone = true; S.emit('bossaway'); } e.hull = e.yaw; e.turret = e.yaw; }
// Its tyres and engine are shot to pieces: he runs for it, and loses time. Anything heavier kills him.
export function caught(S, e, wrecked) { S.boss = null; if (wrecked) { lose(S, 'leader'); S.emit('bossdead', { x: e.x, z: e.z }); } else { S.flight.left += S.T.flee.bonus; S.emit('bossout', { x: e.x, z: e.z, extra: S.T.flee.bonus }); } }

// ---------- People who leave in cars ----------
export const seatOf = (S, i) => { const c = S.cars[i % S.cars.length], s = i % (2 * S.cars.length) < S.cars.length ? 1 : -1; return [c.x + Math.cos(c.yaw) * 2.8 * s - Math.sin(c.yaw) * 1.5, c.z - Math.sin(c.yaw) * 2.8 * s - Math.cos(c.yaw) * 0.6]; };
// The squad holds the yard until everybody who can still walk is in.
export function loading(S) {
  const left = S.freed.filter((p) => p.alive && !p.aboard); S.progress = S.freed.length ? 1 - left.length / S.freed.length : 1; if (S.phaseTime > 60) for (const p of left) Object.assign(p, { aboard: true, gone: true });
  if (left.length || S.sentAt) { if (S.sentAt && S.time > S.sentAt + 3.2) S.setPhase('move2'); return; }
  S.sentAt = S.time; S.emit('driveoff'); S.cars.forEach((c, i) => { c.goAt = S.time + 0.6 + i * 1.5; });
}
function cars(S, dt) {
  const tr = S.transport, E = S.level.evac;
  if (E) { for (const c of S.cars) if (c.goAt && S.time >= c.goAt && c.state !== 'gone') { c.state = 'go'; if (!follow(c, E.path, 11, 1.7, dt)) c.state = 'gone'; } return; }
  // The cars behind the first one drive where it has driven.
  if (tr.kind !== 'convoy' || !tr.visible) { if (S.cars.length) S.cars = []; S.tail = []; return; }
  const T = S.tail; if (!T.length) for (let d = GAP * 2 + 6; d > 0; d -= 1) T.push([tr.x - Math.sin(tr.yaw) * d, tr.z - Math.cos(tr.yaw) * d]); const l = T.at(-1); if (Math.hypot(tr.x - l[0], tr.z - l[1]) > 0.5) T.push([tr.x, tr.z]); if (T.length > 400) T.splice(0, 100);
  S.cars = [1, 2].map((n) => { let d = Math.hypot(tr.x - T.at(-1)[0], tr.z - T.at(-1)[1]), i = T.length - 1; const want = n * GAP; while (i > 0 && d < want) { d += Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]); i--; } const [x, z] = T[i], q = T[Math.min(T.length - 1, i + 3)]; return { x, z, yaw: Math.atan2(q[0] - x, q[1] - z) || tr.yaw, v: tr.v, state: 'go' }; });
}
// Which car soldier i gets into or out of, and at which side.
export const stepOf = (S, i) => { const all = [S.transport, ...S.cars], c = all[i % all.length], s = Math.floor(i / all.length) % 2 ? -1 : 1, k = Math.cos(c.yaw), n = Math.sin(c.yaw); return [c.x + k * 2.8 * s - n * 1.2, c.z - n * 2.8 * s - k * 1.2]; };

export function goals(S, dt) { flight(S, dt); cars(S, dt); if (S.burst.length) chain(S); if (S.doom && S.time >= S.doom.at) { S.why = S.doom.why; S.finish('lost'); } }
export const groundOf = (o) => heightAt(o.x, o.z) + (o.y ?? 0);
