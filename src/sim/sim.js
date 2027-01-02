// Deterministic mission simulation. No rendering, no browser, no clock: same seed and inputs, same result.
import { makeRng } from './rng.js';
import { coastAt, makeLevel, toLocal, toWorld, LAND, OBJECTIVE, TRANSPORTS, MAP, PEAK, heightAt, flowField, downhill, canSee, isBlocked, cellOf, cellCentre, footprint, touching, strength, COMPOUND, MISSIONS } from './level.js';
import { lighter } from '../tuning.js';
import { Aimer } from './aim.js';
import { isCar, heads, pack, sendBikes, arrive, ride, crash, knockOver } from './bikes.js';
import { settle, trap, breach, open, rig, sappers, wait, footing } from './rocks.js';
import { off } from './works.js';
import { snipe, pinner, relax } from './snipers.js';
import { begin, goals, race, caught, loading, seatOf, stepOf, touchOff } from './goals.js';

export const DT = 1 / 60;
// On the move the squad drifts between these loose shapes: a staggered file, a ragged wedge, two groups of three. [across, ahead] in metres.
const SHAPES = [
  [[-3.1, 13], [3.9, 8.5], [-4.4, 3.2], [2.6, -1], [-2.7, -7], [4.2, -11.5]],
  [[0.6, 12], [-4.8, 7.5], [5.4, 5], [-6.8, -0.5], [6.4, -3.2], [-1.5, -9]],
  [[-4, 12.5], [-2, 8.4], [-5.2, 5.4], [3.5, -2.6], [5.4, -6.4], [2.6, -10.4]],
];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => 1 - (1 - t) ** 2;
const clamp01 = (t) => Math.max(0, Math.min(1, t));
// The numbers that change when two gunships support the squad.
const paired = (t) => ({ ...t, director: { ...t.director, ...t.duo.director }, finale: { ...t.finale, ...t.duo.finale } });

// How well each thing stops bullets for someone behind it, 0 to 1. Buildings and wrecks count as 1.
const SHELTER = { wall: 1, brick: 1, container: 1, objective: 1, sandbags: 1, car: 0.9, guard: 0.7, crates: 0.8, stack: 0.7, bale: 0.75, well: 0.8, watertower: 0.6, tree: 0.5, pine: 0.5, poplar: 0.5, mudwall: 1, lowwall: 1, rock: 0.9, rock2: 1, palm: 0.4, acacia: 0.5, stall: 0.4, pipes: 0.85, pump: 0.7, derrick: 0.8, wreck: 1 };
// Things kept in 16 m squares, so looking around one spot stays cheap.
class Nearby {
  constructor() { this.cells = new Map(); }
  add(o) { const r = Math.hypot(o.b.hw, o.b.hd); for (let i = Math.floor((o.b.x - r) / 16); i <= Math.floor((o.b.x + r) / 16); i++) for (let j = Math.floor((o.b.z - r) / 16); j <= Math.floor((o.b.z + r) / 16); j++) { const k = i * 1000 + j; if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(o); } }
  at(x, z, r) { const out = new Set(); for (let i = Math.floor((x - r) / 16); i <= Math.floor((x + r) / 16); i++) for (let j = Math.floor((z - r) / 16); j <= Math.floor((z + r) / 16); j++) for (const o of this.cells.get(i * 1000 + j) ?? []) if (!o.p?.down) out.add(o); return out; }
}

export class Sim {
  constructor({ seed = 1, tuning, options, half = { x: tuning.scale.span / 2, z: tuning.scale.span / 2 }, crew = 1 }) {
    if (MISSIONS[options.mission]?.light) tuning = lighter(tuning); this.plain = tuning; this.setCrew(crew); this.opt = options; this.half = half;
    this.rng = makeRng(seed);
    this.level = makeLevel(options.mission, seed, options.way);
    // cover: what the squad can hide behind. solid: what they must walk around. props: what vehicles can run into.
    this.cover = new Nearby(); this.solid = new Nearby(); this.props = new Nearby();
    for (const b of this.level.buildings) { const o = { b, q: 1, big: true }; this.cover.add(o); this.solid.add(o); }
    for (const p of this.level.props) { const o = { b: footprint(p), p, q: SHELTER[p.kind] ?? 0, need: strength(p) }; if (['tree', 'pine', 'poplar', 'palm', 'acacia'].includes(p.kind)) Object.assign(o.b, { x: p.x, z: p.z, hw: 0.4 * p.k, hd: 0.4 * p.k }); this.props.add(o); if (o.q) this.cover.add(o); if (['wall', 'container', 'objective', 'mudwall', 'rock', 'rock2', 'wreck', 'pump', 'pipes'].includes(p.kind)) this.solid.add(o); }
    this.bound = null; this.aimer = new Aimer(options.aim, tuning);
    this.time = 0; this.phase = 'insert'; this.phaseTime = 0; this.nextId = 1;
    this.enemies = []; this.hulks = []; this.lobs = []; this.smokes = []; this.smokeAt = tuning.mission.insert + 6; this.fragAt = 0; this.pending = []; this.rpgs = []; this.rpgLeft = tuning.squad.rpg.rounds; this.shots = []; this.fires = []; this.events = []; // hulks: cars that have broken down
    this.fell = new Map(); this.rigs = new Map(); this.stage = null; this.through = false; this.works = []; this.pin = null; // rock that has come down, and when; charges on the rim; where the squad is with the blocked canyon; the wall is open; what the gunship has to break now; the sniper who pins the squad down
    this.convoy = []; this.parked = []; this.spilled = []; this.bikesAt = -99; // motorbikes about to come, ones left standing, and riders just thrown off
    this.taken = this.detonated = false; this.freed = []; this.trail = []; this.slots = []; // the part from the radar, or the prisoners are out; the prisoners; where the squad has walked; places to hold
    this.heading = 0; this.leg = 1; this.progress = 0; this.outcome = null;
    this.nextWave = this.rng.range(...tuning.director.first); this.lastAngle = this.rng.range(0, Math.PI * 2); this.contact = false;
    this.mood = 'build'; this.pain = 0; this.easeUntil = 0; this.builtFrom = tuning.mission.insert; this.lastArmour = -99; this.lastAlive = tuning.squad.count;
    this.shells = []; this.finale = null; this.mix = Object.fromEntries(Object.entries(tuning.director.vary).map(([k, r]) => [k, this.rng.range(...r)])); this.welcome = this.greeters();
    this.trigger = false; this.flow = new Uint16Array(MAP.w * MAP.h); this.flowAt = -1; this.ways = { soft: new Uint16Array(MAP.w * MAP.h), armour: new Uint16Array(MAP.w * MAP.h) };
    const { insert } = this.level;
    this.center = { x: insert.from[0], z: insert.from[1] };
    this.transport = { kind: insert.kind, x: this.center.x, z: this.center.z, y: TRANSPORTS[insert.kind].cruise, yaw: 0, v: 0, turn: 0, guns: [], visible: true };
    this.squad = Array.from({ length: tuning.squad.count }, (_, i) => ({
      id: i, x: this.center.x, z: this.center.z, yaw: 0, hp: tuning.squad.hp, cool: this.rng.next(), hurtAt: -99, aboard: true, alive: true, moving: false, rpgAt: tuning.squad.rpg.carriers.includes(i) ? tuning.mission.insert + 4 + i * 2 : Infinity,
    }));
    begin(this); this.weapons = {};
    for (const k in tuning.weapons) this.weapons[k] = { cool: 0, heat: 0, locked: false, ammo: tuning.weapons[k].mag ?? Infinity, reload: 0, loaded: 0, charge: 0 };
    this.stats = { shots: { cannon: 0, rockets: 0, atgm: 0 }, hits: { cannon: 0, rockets: 0, atgm: 0 }, kills: { soldier: 0, soft: 0, armour: 0, bike: 0 }, playerKills: 0, mateKills: 0, friendlyHits: 0 };
  }
  // How many gunships are supporting the squad: 1 or 2. It can change during a mission.
  setCrew(n) { this.crew = n; this.T = n > 1 ? this.both ??= paired(this.plain) : this.plain; }
  get alive() { return this.squad.filter((s) => s.alive); }
  // Whoever has the part from the radar on their back. If they fall, the next one takes it.
  get carrier() { return this.taken && !this.level.rescue ? this.squad.find((s) => s.alive) : undefined; }
  // Who is waiting where the squad lands, and when: nobody, one group, or two smaller ones.
  greeters() {
    const W = this.T.director.welcome, L = this.level, inland = Math.atan2(L.route1[4][0] - L.insert.to[0], L.route1[4][1] - L.insert.to[1]), r = this.rng.next(), n = r < W.odds[0] ? 0 : r < W.odds[0] + W.odds[1] ? 1 : 2, side = this.rng.next() < 0.5 ? -1 : 1;
    return Array.from({ length: n }, (_, i) => ({ at: this.rng.range(...W.at), men: n > 1 ? 2 : this.rng.int(...W.men), angle: inland + (n > 1 ? side * (i ? -1 : 1) * this.rng.range(0.3, W.aside) : this.rng.range(-W.aside, W.aside)) }));
  }
  get goal() {
    const L = this.level;
    if (this.phase === 'insert') return L.insert.to;
    if (this.phase === 'move1' || this.phase === 'objective') return [0, 0];
    return L.exfil.to;
  }
  emit(type, data = {}) { this.events.push({ type, when: this.time, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  inView(x, z, margin = 1) { return Math.abs(x - this.center.x) <= this.half.x * margin && Math.abs(z - this.center.z) <= this.half.z * margin; }
  setPhase(p) {
    this.phase = p; this.phaseTime = 0; this.emit('phase', { phase: p });
    if (this.holding) this.slots = this.posts();
    // Nobody gets up at the same moment. Boarding goes one after another.
    const order = this.alive.map((m) => m.id).sort(() => this.rng.next() - 0.5);
    for (const m of this.alive) { m.waitUntil = this.time + (p === 'board' ? order.indexOf(m.id) * 0.55 : 0) + this.rng.range(0, p === 'board' ? 0.4 : 1.7); m.lookAgain = m.waitUntil + this.rng.range(0, 1.2); m.pauseAt = this.time + this.rng.range(7, 20); }
  }
  // Where to hold a position: one near the middle, one on their own, and two pairs, at uneven distances. [angle, metres]
  posts() {
    const R = this.rng, a = R.range(0, 6.28), pair = (at) => { const r = R.range(7.5, 12.5), t = at + R.range(-0.35, 0.35); return [[t, r], [t + R.range(3, 4.4) / r, r + R.range(-1.8, 1.8)]]; };
    return [[a + 3, R.range(2, 4)], [a + R.range(4, 4.6), R.range(5, 9)], ...pair(a + 0.2), ...pair(a + R.range(2.1, 2.7))];
  }

  // input: { origin, dir, trigger, weapon } with origin and dir in battlefield space.
  step(input) {
    if (this.outcome) return;
    const dt = DT;
    this.time += dt; this.phaseTime += dt; if (this.spilled.length) { this.enemies.push(...this.spilled); this.spilled = []; }
    this.mission(dt); goals(this, dt); if (this.outcome) return; settle(this); sappers(this, dt); relax(this);
    this.moveSquad(dt); this.movePrisoners(dt);
    this.navigate();
    if (this.phase === 'hold' || this.phase === 'board') this.lastStand(dt); else this.director();
    this.pickupGuns(dt);
    this.flyShells(); this.rollHulks(dt);
    for (const e of this.enemies) this.enemy(e, dt);
    this.enemies = this.enemies.filter((e) => e.hp > 0 && !e.gone && Math.hypot(e.x - this.center.x, e.z - this.center.z) < 300);
    this.flyRpgs(dt); this.flyLobs();
    this.player(input, dt);
    this.flyShots(dt); this.flames();
    const alive = this.alive.length;
    if (alive === 0 || (this.opt.failure === 'any' && alive < this.squad.length)) this.finish('lost');
  }
  // Twice a second: refresh the way to the squad and who has a clear line of sight to it.
  navigate() {
    if (this.time < this.flowAt) { // vehicles' routes wait for the next steps, so no single frame does all the work
      const type = this.toMap?.pop(); if (type) flowField(this.level, this.center.x, this.center.z, this.ways[type], this.grid(type)); return;
    }
    this.flowAt = this.time + 0.5;
    const c = this.phase === 'insert' ? { x: this.level.route1[0][0], z: this.level.route1[0][1] } : this.center;
    flowField(this.level, c.x, c.z, this.flow); this.toMap = ['soft', 'armour'].filter((type) => this.enemies.some((e) => e.type === type));
    for (const e of this.enemies) e.sees = e.boss ? false : e.rim ? this.overlooks(e.x, e.z, this.center.x, this.center.z) : canSee(this.level, e.x, e.z, this.center.x, this.center.z);
    for (const e of this.enemies) if (isCar(e) && e.spotAt === undefined && e.sees && this.inView(e.x, e.z)) e.spotAt = this.time;
  }
  // Where each kind of enemy can go.
  grid(type) { return type === 'soft' || (type === 'armour' && this.T.enemies.armour.turn) ? this.level.car : type === 'armour' ? this.level.tank : this.level.block; }
  // Standing its ground, or on the way somewhere?
  get holding() { return this.phase === 'objective' || this.phase === 'load' || this.phase === 'hold' || (!!this.stage && this.stage !== 'close'); }
  get marching() { return this.phase === 'move1' || this.phase === 'move2' || this.stage === 'close'; }
  finish(outcome) { if (!this.outcome) { this.outcome = outcome; this.emit('end', { outcome }); } }

  mission(dt) {
    const M = this.T.mission, L = this.level;
    if (this.phase === 'insert') {
      const t = clamp01(this.phaseTime / M.insert);
      this.arrive(L.insert, ease(t));
      this.center.x = this.transport.x; this.center.z = this.transport.z;
      this.welcome = this.welcome.filter((w) => { if (t < w.at) return true; this.spawnGroup(w.men, 0, 0, w.angle); return false; }); this.arrivals();
      if (t >= 1) {
        this.path = [L.insert.to, ...L.route1]; this.leg = 1;
        this.setPhase('move1'); this.squad.forEach((m, i) => { m.offAt = i ? this.time + i * 0.45 + this.rng.range(0, 0.25) : 0; }); this.unload();
      }
    } else if (this.phase === 'move1' || this.phase === 'move2') {
      // The insertion transport waits until everyone is off, then turns and leaves.
      if (this.phase === 'move1') { this.unload(); if (this.transport.visible && this.phaseTime > 4) { this.depart(L.insert, dt); if (this.phaseTime > 18) this.transport.visible = false; } }
      if (this.phase === 'move2' && !L.rescue && this.phaseTime >= M.detonate) this.blowRadar();
      if (this.phase === 'move1' && L.garrison && !this.guarded && Math.hypot(this.center.x, this.center.z) < Math.hypot(this.half.x, this.half.z) + 20) this.garrison(L.garrison);
      if (this.phase === 'move2' && L.breach && !this.fell.has(0) && this.leg > L.breach.at) return trap(this);
      if ((this.phase === 'move2' || this.phaseTime > 2.4) && this.walk(dt)) {
        if (this.phase === 'move1') this.setPhase('objective');
        else this.setPhase('hold');
      }
    } else if (this.phase === 'breach') breach(this, dt);
    else if (this.phase === 'load') loading(this);
    else if (this.phase === 'objective') {
      this.progress = clamp01(this.phaseTime / (L.take ?? M.take));
      if (this.progress >= 1) { this.taken = true; this.emit('taken'); if (L.rescue) this.free(L.rescue); this.path = L.route2; this.trail = []; this.leg = 1; this.setPhase(L.evac ? 'load' : 'move2'), L.evac && (this.progress = 0); }
    } else if (this.phase === 'hold') {
      const t = clamp01((this.phaseTime - (M.hold - M.transportLead)) / M.transportLead);
      if (t > 0) { const tr = this.transport; if (!tr.visible || !tr.guns.length) { tr.visible = true; tr.out = null; tr.guns = this.mounts(L.exfil.kind); } this.arrive(L.exfil, ease(t)); }
      if (t >= 1) this.setPhase('board');
    } else if (this.phase === 'board') {
      if (this.phaseTime >= M.board) { for (const s of [...this.squad, ...this.freed]) s.aboard = true; this.setPhase('leave'); }
    } else if (this.phase === 'leave') {
      const t = clamp01(this.phaseTime / M.leave);
      this.depart(L.exfil, dt);
      this.center.x = this.transport.x; this.center.z = this.transport.z;
      if (t >= 1) this.finish('won');
    }
  }
  // The charges the squad left behind go off, or the gunship was quicker.
  blowRadar() { if (this.detonated) return; this.detonated = true; this.emit('detonate', { x: OBJECTIVE.x, z: OBJECTIVE.z }); }
  // Transports follow curves and always point where they are going. A boat runs its bow straight up the beach;
  // a helicopter swings round as it slows down. t: how far along, 0 to 1.
  arrive({ from, to, kind, by }, t) {
    const tr = this.transport, spec = TRANSPORTS[kind], a = kind === 'boat' ? Math.PI : Math.atan2(to[0] - from[0], to[1] - from[1]) + 0.75, [px, pz] = by ?? [to[0] - Math.sin(a) * 75, to[1] - Math.cos(a) * 75], u = 1 - t, x0 = tr.x, z0 = tr.z, yaw0 = tr.yaw;
    tr.kind = kind; tr.x = u * u * from[0] + 2 * u * t * px + t * t * to[0]; tr.z = u * u * from[1] + 2 * u * t * pz + t * t * to[1];
    tr.yaw = Math.atan2(u * (px - from[0]) + t * (to[0] - px), u * (pz - from[1]) + t * (to[1] - pz)); tr.y = spec.landed + (spec.cruise - spec.landed) * clamp01(u * 1.6);
    if (LAND.edge) { const low = heightAt(...to); tr.y = Math.max(0, low + (PEAK + 10 - low) * Math.sin(clamp01(u / 0.8) * Math.PI / 2) ** 1.5 - heightAt(tr.x, tr.z)); } // steeply down between the walls at the end
    tr.v = Math.min(45, Math.hypot(tr.x - x0, tr.z - z0) / DT); tr.turn = clamp(wrap(tr.yaw - yaw0) / DT, -1.5, 1.5);
  }
  // A boat backs off the beach, swings its bow round and opens up. A helicopter lifts, turns on the spot, then dips its nose and goes.
  depart({ from: back, away: from = back, kind }, dt) {
    const tr = this.transport, o = (tr.out ??= { t: 0, side: wrap(Math.atan2(from[0] - tr.x, from[1] - tr.z) - tr.yaw) < 0 ? -1 : 1 }); if (!o.t) { tr.v = 0; tr.turn = 0; } o.t += dt;
    const err = wrap(Math.atan2(from[0] - tr.x, from[1] - tr.z) - tr.yaw), way = Math.abs(err) > 2 ? o.side : clamp(err * 1.6, -1, 1); let v, w;
    if (o.far || Math.hypot(from[0] - tr.x, from[1] - tr.z) < 60) { o.far = true; v = tr.v; w = 0; }
    else if (kind === 'convoy') { v = Math.min(13, o.t * 3.4); w = way * 0.9 * Math.min(1, tr.v / 6); }
    else if (kind === 'boat') { v = o.t < 3.6 ? -8 : 27; w = way * (o.t < 3.6 ? 0.4 : 0.8) * Math.min(1, Math.abs(tr.v) / 6); }
    else { let up = clamp01((tr.y - 3) / 5); if (LAND.edge) { o.abs ??= heightAt(tr.x, tr.z) + tr.y; let rim = 0; for (const f of [0, 12, 25, 40, 55]) rim = Math.max(rim, heightAt(tr.x + Math.sin(tr.yaw) * f, tr.z + Math.cos(tr.yaw) * f)); up = clamp01((o.abs - rim - 5) / 8); } v = 36 * up * Math.max(0, Math.cos(err)); w = way * up; }
    tr.v += clamp(v - tr.v, -8 * dt, 8 * dt); tr.turn += clamp(w - tr.turn, -1.3 * dt, 1.3 * dt); tr.yaw += tr.turn * dt;
    if (kind === 'helicopter') { o.climb = Math.min(LAND.edge ? 14 : 7, (o.climb ?? 0) + dt * (LAND.edge ? 7 : 4)); tr.y = Math.min(TRANSPORTS[kind].cruise, tr.y + o.climb * dt); }
    tr.x += Math.sin(tr.yaw) * tr.v * dt; tr.z += Math.cos(tr.yaw) * tr.v * dt;
    if (LAND.edge && kind === 'helicopter') { o.abs = Math.min(PEAK + 14, (o.abs ?? heightAt(tr.x, tr.z) + tr.y) + o.climb * dt); tr.y = Math.max(0, o.abs - heightAt(tr.x, tr.z)); } // straight up until it is over the rim
  }
  // A point given in the transport's own directions: metres to its left and ahead.
  beside(left, front) { const tr = this.transport, c = Math.cos(tr.yaw), s = Math.sin(tr.yaw); return [tr.x + left * c + front * s, tr.z - left * s + front * c]; }
  // Where soldier i gets on and off: over the bow of a boat, through either door of a helicopter.
  hatch(i) { return this.transport.kind === 'convoy' ? stepOf(this, i) : this.transport.kind === 'boat' ? this.beside(i % 2 ? 1.3 : -1.3, 7.5) : this.beside(i % 2 ? 4.6 : -4.6, 0.6 + (i % 3) * 0.5); }
  unload() { for (const m of this.squad) if (m.aboard && this.time >= m.offAt) { m.aboard = false; [m.x, m.z] = this.hatch(m.id); m.yaw = this.transport.yaw; m.waitUntil = 0; } }
  mounts(kind) { return (kind === 'boat' ? [[0, 4.4, 2.6, 0]] : kind === 'convoy' ? [[0, -0.4, 3.1, 0]] : [[1.9, 2.8, 2.7, 1], [-1.9, 2.8, 2.7, -1]]).map(([left, front, up, side], i) => ({ i, left, front, up, side, yaw: side * Math.PI / 2, next: this.time + 1 + i * 0.7, shots: 0 })); } // yaw: relative to the hull
  // The pickup's machine guns: a burst, a short pause, another burst.
  pickupGuns(dt) {
    const tr = this.transport, G = this.T.finale.guns; if (!tr.visible || !tr.guns.length || !this.inView(tr.x, tr.z)) return;
    for (const g of tr.guns) {
      const [x, z] = this.beside(g.left, g.front); if (g.shots <= 0 && this.time >= g.next) {
        let best = G.range; g.target = null; for (const e of this.enemies) { if (e.type === 'armour' || e.hp <= 0 || !this.inView(e.x, e.z)) continue; const d = Math.hypot(e.x - x, e.z - z), a = wrap(Math.atan2(e.x - x, e.z - z) - tr.yaw); if (d < best && (g.side ? Math.sin(a) * g.side > 0.25 : Math.cos(a) > -0.5)) { best = d; g.target = e; } }
        if (g.target) { g.shots = this.rng.int(...G.burst); g.next = this.time; } else g.next = this.time + 0.3;
      }
      const e = g.target; if (!e || g.shots <= 0) continue; if (e.hp <= 0) { g.shots = 0; g.next = this.time + this.rng.range(...G.pause); continue; }
      const off = wrap(Math.atan2(e.x - x, e.z - z) - tr.yaw - g.yaw); g.yaw += clamp(off, -4 * dt, 4 * dt); if (Math.abs(off) > 0.12 || this.time < g.next) continue;
      g.next = this.time + G.interval; if (--g.shots <= 0) { g.next = this.time + this.rng.range(...G.pause); for (const o of this.enemies) if (o.type === 'soldier' && Math.hypot(o.x - e.x, o.z - e.z) < G.pinRadius) o.pinned = this.time + G.pin; }
      const hit = this.rng.next() < G.accuracy, miss = () => (hit ? 0 : this.rng.range(-3.2, 3.2)); if (!this.inView(x, z)) continue;
      this.emit('tracer', { from: { x, y: Math.max(0, heightAt(tr.x, tr.z)) + tr.y + g.up, z }, to: { x: e.x + miss(), y: heightAt(e.x, e.z) + (hit ? 1 : 0.2), z: e.z + miss() }, side: 'door', gun: 'mini', id: g.i }); if (hit) this.hurtEnemy(e, G.damage, null);
    }
  }
  // A place on the route: metres ahead of the middle of the squad (or behind, where it has walked) and to the side.
  along(front, side) {
    let x, z, w, h = this.heading; if (front >= 0 && this.path) { [x, z, w] = this.ahead(front); const [a, b] = this.ahead(front + 2); if (Math.hypot(a - x, b - z) > 0.5) h = Math.atan2(a - x, b - z); }
    else { const n = this.trail.length, q = this.trail[Math.floor(n + front)]; if (q) [x, z, h, w] = q; else { x = this.center.x + Math.sin(h) * front; z = this.center.z + Math.cos(h) * front; } }
    if (w < 7) side *= w / 7; return [x + Math.cos(h) * side, z - Math.sin(h) * side]; // closer together through a gate
  }
  // The way on foot when a wall is between somebody and where they want to be: along the middle of the route, as far as they can walk straight to.
  thread(m, x, z) {
    const P = this.path, near = (a, b) => { let k = 0, d = Infinity; for (let i = Math.max(0, this.leg - 14); i < Math.min(P.length, this.leg + 14); i++) { const q = Math.hypot(P[i][0] - a, P[i][1] - b); if (q < d) { d = q; k = i; } } return k; }, from = near(m.x, m.z), to = near(x, z), s = Math.sign(to - from);
    for (let k = to; k !== from; k -= s) if (this.clear(m.x, m.z, P[k][0], P[k][1])) return P[k]; return P[from];
  }
  // to: only as far as this point of the route.
  walk(dt, to = this.path.length) {
    const S = this.T.squad;
    if (this.enemies.some((e) => Math.hypot(e.x - this.center.x, e.z - this.center.z) < S.contactRange && this.inView(e.x, e.z))) this.lastContact = this.time;
    const sniper = this.pinner; if (sniper) this.lastContact = this.time; this.contact = this.time - (this.lastContact ?? -99) < 2.5; // a short lull is not the end of a fight
    // In a fight the view follows the two teams as they work forward, instead of dragging them along.
    let pace = S.speed; if (this.contact) { const men = this.alive, ax = Math.sin(this.heading), az = Math.cos(this.heading), off = men.reduce((n, m) => n + (m.x - this.center.x) * ax + (m.z - this.center.z) * az, 0) / (men.length || 1); pace = Math.max(0.7, Math.min(S.speed * 0.95, 0.9 + off * 0.75)); }
    if (sniper) pace = Math.min(pace, this.T.sniper.pace);
    if (this.fires.length && this.leg < this.path.length) { const [x, z] = this.ahead(9); if (this.fires.some((f) => Math.hypot(f.b.x - x, f.b.z - z) < f.b.hw + 3)) pace = Math.min(pace, 0.3); } // wait for it to burn down
    if (LAND.falls) { pace *= footing(this, this.center.x, this.center.z, 'squad'); if ((this.rigs.size || this.fell.size) && wait(this)) pace = 0; }
    this.pace = (this.pace ?? S.speed) + (pace - (this.pace ?? S.speed)) * Math.min(1, dt * 2); let step = this.pace * dt;
    while (step > 0 && this.leg < to) {
      const [tx, tz] = this.path[this.leg];
      const dx = tx - this.center.x, dz = tz - this.center.z, d = Math.hypot(dx, dz);
      if (d <= step) { this.center.x = tx; this.center.z = tz; this.leg++; step -= d; continue; }
      const want = Math.atan2(dx, dz);
      this.heading += Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading)) * Math.min(1, dt * 2.5);
      this.center.x += (dx / d) * step; this.center.z += (dz / d) * step; step = 0;
    }
    const last = this.trail[this.trail.length - 1]; if (!last || Math.hypot(last[0] - this.center.x, last[1] - this.center.z) >= 1) { this.trail.push([this.center.x, this.center.z, this.heading, this.path[Math.min(this.leg, this.path.length - 1)]?.[2]]); if (this.trail.length > 24) this.trail.shift(); }
    return this.leg >= this.path.length;
  }
  // The enemy a soldier most needs cover from: the nearest, counting those already shooting as closer.
  threatTo(x, z) {
    if (this.pinner) return this.pinner; let best = Infinity, t = null; for (const e of this.enemies) { if (!this.inView(e.x, e.z)) continue; const d = Math.hypot(e.x - x, e.z - z) - (e.engaged ? 25 : 0) - (e.type === 'armour' ? 15 : 0); if (d < best) { best = d; t = e; } } return t;
  }
  // The sniper on the cliff who keeps the squad from moving on, if there is one.
  get pinner() { return this.pin ? pinner(this) : null; }
  // A point some way along the route from here.
  ahead(far) {
    let x = this.center.x, z = this.center.z, w = 7; for (let k = this.leg; k < this.path.length; k++) { const [a, b, wide = 7] = this.path[k], d = Math.hypot(a - x, b - z); if (d >= far) return [x + (a - x) / d * far, z + (b - z) / d * far, wide]; far -= d; x = a; z = b; w = wide; } return [x, z, w];
  }
  inside(x, z, pad = 0.45) { for (const o of this.solid.at(x, z, 1)) { const [u, v] = toLocal(o.b, x, z); if (Math.abs(u) < o.b.hw + pad && Math.abs(v) < o.b.hd + pad) return o; } for (const f of this.fires) if (Math.abs(x - f.b.x) < f.b.hw + pad && Math.abs(z - f.b.z) < f.b.hd + pad) return f; return null; }
  // Is there a straight way on foot, without a building or wall between?
  clear(ax, az, bx, bz) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.7); for (let i = 1; i <= n; i++) if (this.inside(ax + (bx - ax) * i / n, az + (bz - az) * i / n, 0.2)) return false; return true; }
  // The best place near (x, z) with something solid between it and the threat. Null when open ground is as good.
  findCover(m, x, z, threat, reach) {
    let best = null, score = 0; const others = this.squad.filter((o) => o !== m && o.alive && o.post);
    for (const o of this.cover.at(x, z, reach + 3)) {
      const { b } = o, l = Math.hypot(threat.x - b.x, threat.z - b.z) || 1, ux = (threat.x - b.x) / l, uz = (threat.z - b.z) / l, spots = [];
      if (o.big) { for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (const [a, c] of [[b.hw + 0.8, b.hd - 0.5], [b.hw - 0.5, b.hd + 0.8]]) spots.push(toWorld(b, i * a, j * c)); } // corners, to fire round
      else { const [u, v] = toLocal(b, b.x + ux, b.z + uz), out = Math.min(b.hw / Math.max(1e-3, Math.abs(u)), b.hd / Math.max(1e-3, Math.abs(v))) + 0.85, sx = b.x - ux * out, sz = b.z - uz * out; spots.push([sx, sz]); if (Math.max(b.hw, b.hd) > 1.8) for (const side of [-1.5, 1.5]) spots.push([sx - uz * side, sz + ux * side]); }
      for (const [px, pz] of spots) {
        const d = Math.hypot(px - x, pz - z), value = o.q * (reach + 1) - d; if (d > reach || value <= score) continue;
        const tl = Math.hypot(threat.x - px, threat.z - pz) || 1, hx = (threat.x - px) / tl, hz = (threat.z - pz) / tl; // the cover must be on the threat's side
        const [u0, v0] = toLocal(b, px + hx * 1.7, pz + hz * 1.7); if (Math.abs(u0) > b.hw + 0.7 || Math.abs(v0) > b.hd + 0.7) continue;
        if (others.some((q) => Math.hypot(q.post.x - px, q.post.z - pz) < 1.9) || this.inside(px, pz) || !this.inView(px, pz, 0.9) || !this.clear(m.x, m.z, px, pz)) continue;
        score = value; best = { x: px, z: pz, q: o.q, hx, hz, by: o };
      }
    }
    return best;
  }
  // How much of the enemy's accuracy is left against this soldier.
  shelter(m, e) {
    const fog = this.smoked(e, m) ? 1 - this.T.squad.smoke.hides : 1, shy = this.time < (e.pinned ?? 0) ? 0.55 : 1; return fog * shy * this.behind(m, e) * this.veiled(m);
  }
  // How much of anyone's accuracy is left against someone standing or crouching in a crop.
  veiled(p) { const c = this.level.cropCell(p.x, p.z), h = c < 0 ? 0 : this.level.crops[c] / 100; if (!h) return 1; const C = this.T.squad.crops; return 1 - C.hides * Math.min(1, h / (p.crouch ? C.crouched : C.standing)); }
  // A vehicle leaves nothing standing under its wheels.
  flatten(e) { const L = this.level, a = e.hull ?? e.yaw, s = Math.cos(a) * 1.2, t = -Math.sin(a) * 1.2; for (const o of [-1, 0, 1]) { const c = L.cropCell(e.x + s * o, e.z + t * o); if (c >= 0) L.crops[c] = 0; } }
  // Does the line between two people pass through a smoke cloud?
  smoked(a, b) {
    for (const s of this.smokes) { const r = this.T.squad.smoke.radius * clamp01((this.time - s.at) / 2) * clamp01((s.until - this.time) / 3); if (r < 1.5) continue; const dx = b.x - a.x, dz = b.z - a.z, t = clamp01(((s.x - a.x) * dx + (s.z - a.z) * dz) / (dx * dx + dz * dz || 1)); if (Math.hypot(a.x + dx * t - s.x, a.z + dz * t - s.z) < r) return true; } return false;
  }
  behind(m, e) {
    if (m.moving || !m.post?.q || m.post.by.p?.down) return 1; const l = Math.hypot(e.x - m.x, e.z - m.z) || 1; return (e.x - m.x) / l * m.post.hx + (e.z - m.z) / l * m.post.hz > 0.45 ? 1 - this.T.squad.cover * m.post.q : 1;
  }
  // Fire and movement. Contact: everyone goes to ground and returns fire. Then the rear team gets up one man at a time
  // and dashes past the other, each keeping to the team's own side of the road. Nobody moves again until they are set.
  leapfrog() {
    if (!this.marching || !this.contact) { if (this.bound) { this.bound = null; for (const m of this.squad) { m.post = null; m.next = null; m.waitUntil = this.time + this.rng.range(0.1, 2); } } return; }
    const B = this.T.squad.bound, now = this.time, sniper = this.pinner, wait = sniper ? this.T.sniper.wait : 1, team = (n) => this.alive.filter((m) => m.id % 2 === n), threat = this.threatTo(this.center.x, this.center.z), hx = Math.sin(this.heading), hz = Math.cos(this.heading), along = (m) => (m.x - this.center.x) * hx + (m.z - this.center.z) * hz;
    const spot = (m, far, k, side, reach) => { const [x, z, w] = this.ahead(far), [a, b] = this.ahead(far + 2), l = Math.hypot(a - x, b - z) || 1, ux = l > 0.5 ? (a - x) / l : hx, uz = l > 0.5 ? (b - z) / l : hz, out = side * Math.min(w, 4.2 + (k % 2) * 1.6), px = x - uz * out, pz = z + ux * out; return (threat && this.findCover(m, px, pz, threat, reach)) || { x: px, z: pz, q: 0 }; };
    if (sniper && !this.ducked) this.bound = null; this.ducked = !!sniper; if (!this.bound) { // go to ground where you are
      this.bound = { team: -1, at: now, ready: now + B.react }; for (const m of this.alive) { m.next = null; m.post = null; } for (const m of this.alive) { m.goAt = now + this.rng.range(0, 0.9); m.next = (threat && this.findCover(m, m.x, m.z, threat, sniper ? 11 : 6)) || { x: m.x + hz * (m.id % 2 ? 1 : -1) * -0.8, z: m.z - hx * (m.id % 2 ? 1 : -1) * -0.8, q: 0 }; } return;
    }
    const b = this.bound; for (const m of this.alive) if (m.next && now >= m.goAt) { m.post = m.next; m.next = null; }
    const up = b.team < 0 ? [] : team(b.team), set = up.every((m) => !m.next && !m.moving); if (set) b.setAt ??= now;
    if (b.team < 0 ? now < b.ready : !(set && now - b.setAt > B.set * wait) && now - b.at < B.most * wait) return;
    const mean = (n) => { const men = team(n); return men.length ? men.reduce((s, m) => s + along(m), 0) / men.length : Infinity; }, next = b.team < 0 ? (mean(0) < mean(1) ? 0 : 1) : team(1 - b.team).length ? 1 - b.team : b.team, men = team(next).sort((p, q) => along(q) - along(p)); if (!men.length || sniper && mean(next) > this.T.sniper.lead) return;
    const front = team(1 - next).length ? Math.max(-6, mean(1 - next)) : mean(next), far = Math.max(2, Math.min(front + B.lead, mean(next) + B.longest)); let go = now + 0.15;
    this.bound = { team: next, at: now }; men.forEach((m, k) => { m.next = spot(m, Math.max(1, far - k * 3.2), k, next ? 1 : -1, B.reach); m.goAt = go; go += this.rng.range(...B.stagger); this.squad.filter((o) => o !== m && o.next).forEach((o) => { if (Math.hypot(o.next.x - m.next.x, o.next.z - m.next.z) < 1.6 && o !== m) { m.next = { ...m.next, x: m.next.x - hx * 2.2, z: m.next.z - hz * 2.2, q: 0 }; } }); });
    // Smoke first when the dash would be under heavy fire: on the enemy's side of the ground to cross.
    const G = this.T.squad.smoke, hot = this.enemies.filter((e) => e.engaged); if (sniper && !hot.includes(sniper)) hot.push(sniper); if ((hot.length >= 3 || sniper) && now > this.smokeAt) {
      this.smokeAt = now + G.cooldown * this.rng.range(0.9, 1.2); if (sniper) hot.splice(0, hot.length, sniper); const from = team(1 - next)[0] ?? men[0], tx = hot.reduce((n, e) => n + e.x, 0) / hot.length, tz = hot.reduce((n, e) => n + e.z, 0) / hot.length, [cx, cz] = this.ahead(far * 0.6), l = Math.hypot(tx - cx, tz - cz) || 1, d = Math.min(13, l * 0.4);
      this.lob('smoke', from, cx + (tx - cx) / l * d, cz + (tz - cz) / l * d, G.speed); men.forEach((m) => { m.goAt += 1.4; });
    }
    this.emit('bound', { team: next });
  }
  // Something thrown or fired in an arc.
  lob(kind, m, x, z, speed) {
    const d = Math.hypot(x - m.x, z - m.z), time = Math.max(0.7, d / speed); m.yaw = Math.atan2(x - m.x, z - m.z); if (kind !== 'launcher') m.throwAt = this.time; m.cool = Math.max(m.cool, 0.8);
    const p = { kind, x0: m.x, z0: m.z, x, z, y0: heightAt(m.x, m.z) + 2.6, y1: heightAt(x, z) + 0.2, at: this.time + (kind === 'launcher' ? 0 : 0.35), time, rise: 4.5 * time * time }; this.lobs.push(p); this.emit('lob', { kind, x: m.x, z: m.z, p, by: m.id });
  }
  // Where a flying grenade is now.
  lobAt(p) { const t = clamp01((this.time - p.at) / p.time); return { x: p.x0 + (p.x - p.x0) * t, y: p.y0 + (p.y1 - p.y0) * t + p.rise * t * (1 - t), z: p.z0 + (p.z - p.z0) * t }; }
  flyLobs() {
    this.smokes = this.smokes.filter((s) => s.until > this.time); if (!this.lobs.length) return; const S = this.T.squad;
    this.lobs = this.lobs.filter((p) => {
      if (this.time < p.at + p.time + (p.kind === 'grenade' ? 0.5 : 0)) return true;
      if (p.kind === 'smoke') { this.smokes.push({ x: p.x, z: p.z, at: this.time, until: this.time + S.smoke.life }); this.emit('smoke', { x: p.x, z: p.z }); return false; }
      const G = S[p.kind], at = { x: p.x, z: p.z }; this.emit('impact', { x: p.x, y: p.y1, z: p.z, weapon: p.kind });
      for (const e of [...this.enemies]) { const r = Math.hypot(e.x - p.x, e.z - p.z); if (e.type !== 'armour' && r < G.splash) this.hurtEnemy(e, G.damage * (1 - r / G.splash * 0.6) * (e.type === 'soft' ? 0.5 : 1), p.kind, at); } return false;
    });
  }
  // Grenades go where they catch the most enemies, never close to the squad.
  bestSpot(m, [near, far], splash) {
    let best = null, score = 0; for (const e of this.enemies) { if (e.type === 'armour' || e.rim || !e.sees || !this.inView(e.x, e.z)) continue; const d = Math.hypot(e.x - m.x, e.z - m.z); if (d < near || d > far || this.alive.some((s) => Math.hypot(s.x - e.x, s.z - e.z) < splash + 2.5)) continue; const n = this.enemies.filter((o) => Math.hypot(o.x - e.x, o.z - e.z) < splash).length; if (n > score) { score = n; best = e; } } return best && { e: best, n: score };
  }
  grenades(m) {
    const S = this.T.squad, off = (g) => this.rng.range(-g.scatter, g.scatter); if (m.id === S.launcher.carrier && this.time >= (m.launchAt ?? this.T.mission.insert + 8)) { const G = S.launcher, t = this.bestSpot(m, G.range, G.splash); if (t && (t.n > 1 || this.time > (m.launchAt ?? 0) + 5)) { m.launchAt = this.time + G.cooldown * this.rng.range(0.9, 1.15); this.lob('launcher', m, t.e.x + off(G), t.e.z + off(G), G.speed); return; } }
    const G = S.grenade; if (this.time >= (m.fragAt ?? 0) && this.time >= this.fragAt) { const t = this.bestSpot(m, G.range, G.splash); if (t) { m.fragAt = this.time + G.cooldown * this.rng.range(0.9, 1.2); this.fragAt = this.time + G.shared; this.lob('grenade', m, t.e.x + off(G), t.e.z + off(G), G.speed); } }
  }
  moveSquad(dt) {
    const S = this.T.squad; this.leapfrog();
    const planter = this.alive[0], ring = this.holding, wall = this.stage === 'ask' && this.level.breach; // all-round defence while stationary
    this.squad.forEach((m, i) => {
      if (m.aboard) { m.x = this.transport.x; m.z = this.transport.z; return; }
      if (!m.alive) return;
      const [out, far] = this.slots[i % this.slots.length] ?? [i, 7]; let tx, tz;
      if (this.phase === 'board') { [tx, tz] = this.hatch(i); if (Math.hypot(tx - m.x, tz - m.z) < 1.4) { m.aboard = true; m.moving = false; return; } }
      else if (ring) { tx = this.center.x + Math.sin(out) * far; tz = this.center.z + Math.cos(out) * far; if (wall) { const [x, z] = wall.charge, l = Math.hypot(tx - x, tz - z) || 1; if (l < 11) { tx = x + (tx - x) / l * 11; tz = z + (tz - z) / l * 11; } } } // well away from the wall the gunship is about to open
      else { // each takes up a new shape in their own time, and wanders a little within it
        if (this.time > (m.shapeAt ?? 0)) { m.shape = Math.floor(this.time / 21) % SHAPES.length; m.shapeAt = this.time + this.rng.range(2, 7); }
        const [fx, fz] = SHAPES[m.shape][i % 6], w = this.time * (0.21 + i * 0.023), side = fx + Math.sin(w * 1.3 + i * 2.1) * 1.1, front = fz + Math.cos(w + i * 1.3) * 1.7; [tx, tz] = this.along(front, side); if (this.time > (m.tightAt ?? 0)) { m.tightAt = this.time + 0.3; m.tight = !!this.inside(tx, tz, 0.6); } if (m.tight) [tx, tz] = this.along(front, side * 0.45);
        // Now and then one drops to a knee to cover a side, then jogs to catch up.
        if (!this.bound && this.time > (m.pauseAt ?? 0)) { m.pauseAt = this.time + this.rng.range(9, 24); if (!this.squad.some((o) => o !== m && o.waitUntil > this.time)) m.waitUntil = this.time + this.rng.range(0.9, 2.1); }
      }
      m.planting = this.phase === 'objective' && m === planter; const work = m.planting ? { at: OBJECTIVE.stand, x: OBJECTIVE.x, z: OBJECTIVE.z } : null; if (work) [tx, tz] = work.at;
      // Holding a position: each soldier looks for something solid near their place in the ring, and looks again now and then.
      if (ring && !m.planting && this.time > (m.lookAgain ?? 0)) { m.lookAgain = this.time + this.rng.range(3, 7); const t = this.threatTo(tx, tz); m.post = null; m.post = t ? this.findCover(m, tx, tz, t, 8) : null; }
      if (this.phase === 'board' || m.planting || (!ring && !this.bound)) { m.post = null; m.next = null; } if (m.post) { tx = m.post.x; tz = m.post.z; } const waiting = this.time < (m.waitUntil ?? 0) && !m.post && !m.planting; if (waiting) { tx = m.x; tz = m.z; }
      if (this.level.breach && !waiting && this.path && this.phase !== 'board') { if (this.time > (m.wayAt ?? 0)) { m.wayAt = this.time + 0.2; m.via = Math.hypot(tx - m.x, tz - m.z) < 2 || this.clear(m.x, m.z, tx, tz) ? null : this.thread(m, tx, tz); } if (m.via) [tx, tz] = m.via; }
      const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
      const run = m.post && !ring ? S.speed * (S.dash - 0.08 + (m.id % 3) * 0.07) : S.speed * 1.7; m.fast = m.moving ? Math.min(run, (m.fast ?? 0) + dt * 20) : 1.5; const v = Math.min(d / dt, m.fast, d * 4 + 0.4) * (this.fell.size ? footing(this, m.x, m.z, 'man') : 1);
      m.moving = d > 0.25;
      if (d > 1e-4) this.stride(m, dx / d * v * dt, dz / d * v * dt, tx, tz, dt);
      if (this.time - m.hurtAt > S.regenDelay) m.hp = Math.min(S.hp, m.hp + S.regen * dt);
      let target = null, best = S.range;
      for (const e of this.enemies) {
        if (!S.vs[e.type] || !e.sees || !this.inView(e.x, e.z)) continue;
        const r = Math.hypot(e.x - m.x, e.z - m.z); if (r < best) { best = r; target = e; }
      }
      if (m.planting && !m.moving) { m.yaw = Math.atan2(work.x - m.x, work.z - m.z); m.crouch = true; return; }
      m.target = target ? target.id : 0;
      if (target) m.yaw = Math.atan2(target.x - m.x, target.z - m.z); else if (m.moving) m.yaw = this.heading + Math.sin(this.time * (0.4 + i * 0.05) + i * 2.3) * 0.4; else if (ring) m.yaw = out; else if (waiting) m.yaw = this.heading + (i % 2 ? 0.9 : -0.9);
      m.crouch = !m.moving && this.phase !== 'board';
      if (this.time >= m.rpgAt && !m.moving) this.fireRpg(m); if (!m.moving) this.grenades(m);
      m.cool -= dt; const dash = m.post && d > 1.5; // runners do not shoot, the other team does
      if (dash) m.target = 0;
      if (target && m.cool <= 0 && !dash && !this.smoked(m, target)) {
        const W = m.id === S.saw.carrier ? S.saw : S; if (W === S.saw) { m.belt = (m.belt ?? 0) - 1; if (m.belt < 0) m.belt = this.rng.int(...W.burst); m.cool = m.belt ? W.interval : this.rng.range(...W.pause); for (const e of this.enemies) if (e.type === 'soldier' && Math.hypot(e.x - target.x, e.z - target.z) < W.pinRadius) e.pinned = this.time + W.pin; }
        // The team that is holding fires faster while the other runs.
        else m.cool = S.interval * (this.bound && this.bound.team >= 0 && this.bound.team !== m.id % 2 ? 0.7 : 1) * this.rng.range(0.8, 1.2);
        const hit = this.rng.next() < W.accuracy * (m.post?.q && !m.moving ? S.steady : 1) * (target.type === 'soldier' ? this.veiled(target) : 1) * (target.rim ? S.uphill : 1);
        this.emit('tracer', { from: { x: m.x, y: heightAt(m.x, m.z) + 1.8, z: m.z }, to: { x: target.x + (hit ? 0 : 1.5), y: heightAt(target.x, target.z) + 1.5, z: target.z }, side: 'squad', id: m.id, gun: W === S.saw ? 'saw' : 'rifle' });
        if (hit) this.hurtEnemy(target, W.damage * S.vs[target.type], null);
      }
    });
  }

  // One step on foot. Buildings and walls are walked around; someone stuck for long is let through.
  stride(m, sx, sz, tx, tz, dt) {
    const o = m.stuck > 3 ? null : this.inside(m.x + sx, m.z + sz); if (!o || this.inside(m.x, m.z, 0.2)) { m.x += sx; m.z += sz; m.stuck = Math.max(0, (m.stuck ?? 0) - dt * 0.5); if (!o) m.round = 0; return; }
    const b = o.b, [u, v] = toLocal(b, m.x, m.z), [gu, gv] = toLocal(b, tx, tz), step = Math.hypot(sx, sz), alongV = Math.abs(u) - b.hw > Math.abs(v) - b.hd; m.stuck = (m.stuck ?? 0) + dt;
    m.round ||= alongV ? Math.sign(Math.abs(gv) > b.hd ? gv - v : v || 1) : Math.sign(Math.abs(gu) > b.hw ? gu - u : u || 1); const [x, z] = toWorld(b, u + (alongV ? 0 : m.round * step), v + (alongV ? m.round * step : 0)); if (!this.inside(x, z, 0.3)) { m.x = x; m.z = z; } else m.round *= -1;
  }
  fireRpg(m) {
    const G = this.T.squad.rpg; let target = null, best = -Infinity; if (this.rpgLeft <= 0) return;
    for (const e of this.enemies) {
      if (!isCar(e) || !e.sees || !this.inView(e.x, e.z) || !(this.time - e.spotAt >= G.wait)) continue;
      const r = Math.hypot(e.x - m.x, e.z - m.z), claimed = this.rpgs.some((p) => p.target === e);
      if (r > G.range || r < 9 || (claimed && this.T.enemies[e.type].turn)) continue;
      const v = (e.type === 'armour' ? 20 : 0) - r; if (v > best) { best = v; target = e; }
    }
    if (!target) return;
    m.rpgAt = this.time + G.cooldown * this.rng.range(0.9, 1.15); m.yaw = Math.atan2(target.x - m.x, target.z - m.z);
    const pos = { x: m.x, y: heightAt(m.x, m.z) + 3, z: m.z }, hit = this.rng.next() < G.accuracy, off = () => (hit ? 0 : this.rng.range(3, 6) * (this.rng.next() < 0.5 ? -1 : 1));
    const p = { pos, target, hit, dx: off(), dz: off() }; this.rpgs.push(p); this.rpgLeft--; this.emit('rpg', { x: m.x, z: m.z, left: this.rpgLeft, p, by: m.id });
  }
  flyRpgs(dt) {
    const G = this.T.squad.rpg;
    this.rpgs = this.rpgs.filter((p) => {
      const e = p.target, x = e.x + p.dx - p.pos.x, z = e.z + p.dz - p.pos.z, y = heightAt(e.x, e.z) + 2 - p.pos.y, d = Math.hypot(x, y, z), step = G.speed * dt;
      p.dir = { x: x / (d || 1), y: y / (d || 1), z: z / (d || 1) };
      if (d > step) { p.pos.x += p.dir.x * step; p.pos.y += p.dir.y * step; p.pos.z += p.dir.z * step; return true; }
      this.emit('impact', { x: p.pos.x, y: heightAt(p.pos.x, p.pos.z), z: p.pos.z, weapon: 'rpg' }); if (p.hit) this.hurtEnemy(e, G.damage, null); return false;
    });
  }
  // People on their way out of a doorway or a broken-down car.
  arrivals() {
    arrive(this);
    if (!this.pending.length) return; for (const p of this.pending) if (p.at <= this.time) this.place('soldier', p.car?.x ?? p.x, p.car?.z ?? p.z, p.car ? 3 : 1.2, p.as);
    this.pending = this.pending.filter((p) => p.at > this.time);
  }
  director() {
    const D = this.T.director, k = D.intensity[this.stage ?? this.phase] * (this.level.heat ?? 1);
    if (!k || this.time < this.T.mission.insert + 2) return;
    this.arrivals(); const mix = this.mix;
    this.pain *= Math.exp(-DT / D.painFade); this.nextWave -= DT;
    const health = this.squad.reduce((h, m) => h + (m.alive ? Math.max(0, m.hp) : 0), 0) / (this.squad.length * this.T.squad.hp), alive = this.alive.length;
    // Back off when the squad is being hurt badly or has just lost someone.
    if (this.mood !== 'ease' && (this.pain > D.painLimit || alive < this.lastAlive)) { this.mood = 'ease'; this.easeUntil = this.time + this.rng.range(...D.ease) * (1.5 - 0.5 * health); }
    this.lastAlive = alive;
    if (this.mood === 'ease') { if (this.time < this.easeUntil) return; this.mood = 'build'; this.pain = 0; this.builtFrom = this.time - D.rampTime * 0.4; }
    if (this.nextWave > 0) return;
    const there = this.enemies.filter((e) => !e.guard || e.seen), count = heads(there) + this.pending.length + this.convoy.length * 2, threat = there.reduce((n, e) => n + D.cost[e.type], this.pending.length * D.cost.soldier + this.convoy.length * D.cost.bike); // guards count once the squad gets to them
    const ramp = clamp01((this.time - this.builtFrom) / D.rampTime), want = (D.threat[0] + (D.threat[1] - D.threat[0]) * ramp * health) * k, room = want - threat;
    if (room < D.group[0] || count >= D.maxAlive) { this.nextWave = 0.5; return; }
    const R = D.surround; if (health > 0.55 && this.time > R.after && this.time - (this.ringAt ?? -99) > R.gap / mix.surround && room >= R.groups * R.men[0] && count + R.groups * R.men[1] <= D.maxAlive && this.rng.next() < R.chance * mix.surround) { this.ringAt = this.time; this.nextWave = this.rng.range(...D.gap) * 1.6; if (this.surround(R.groups, this.rng.int(...R.men)) > 1) return; }
    // Fill the gap: perhaps a vehicle, then soldiers with what is left.
    const free = this.enemies.filter(isCar).length < D.maxVehicles;
    const armour = free && health > D.armourHealth && this.time > D.armourAfter * mix.armourAfter && this.time - this.lastArmour > D.armourGap && this.rng.next() < D.armourChance * mix.armourChance ? 1 : 0;
    const soft = free && !armour && this.rng.next() < D.softChance * mix.softChance ? 1 : 0; if (armour) this.lastArmour = this.time;
    const men = Math.max(armour || soft ? 2 : D.group[0], Math.min(D.group[1], Math.floor(room - armour * D.cost.armour - soft * D.cost.soft), D.maxAlive - count));
    this.nextWave = this.rng.range(...D.gap); if (this.stage) return void this.manRim(this.rng.int(...D.rim.men)); // with the canyon shut on both sides, only the cliffs are left
    if (LAND.edge && !armour && !soft && this.bikers(Math.min(D.maxAlive - count, room + D.bikes.spare))) return; if (LAND.edge && !armour && !soft && this.rng.next() < D.rim.charge.chance && rig(this, this.rng.int(...D.rim.charge.men))) return; if (LAND.edge && !armour && !soft && this.rng.next() < D.rim.chance && this.manRim(Math.min(men, this.rng.int(...D.rim.men)))) return; this.spawnGroup(men, soft, armour);
  }
  // What the last stand has in store, drawn afresh each time: which vehicles come when, when the circle closes and when they charge.
  plot(F) {
    const R = this.rng, kinds = [...F.vehicles.kinds].map((k) => [R.next(), k]).sort((a, b) => a[0] - b[0]).map((p) => p[1]), rush = R.range(...F.rush); let at = R.range(...F.vehicles.from);
    return { vehicles: kinds.map((k) => { const v = [at, k]; at += R.range(...F.vehicles.gap); return v; }), rushAt: rush, rings: [R.range(...F.ring.first), rush - 1], next: R.range(0.3, 2.5), mortar: R.range(...F.mortar.first), from: this.time };
  }
  // Hold until the pickup arrives: groups from all sides, vehicles in between, mortars, then a charge.
  lastStand(dt) {
    const D = this.T.director, F = this.T.finale; this.arrivals();
    this.pain *= Math.exp(-dt / D.painFade);
    const f = (this.finale ??= this.plot(F)), t = this.time - f.from;
    const count = heads(this.enemies) + this.pending.length + this.convoy.length * 2, vehicles = this.enemies.filter(isCar).length;
    if (t >= f.vehicles[0]?.[0] && (vehicles < F.maxVehicles || f.vehicles[0][1] === 'soft')) { const kind = f.vehicles.shift()[1]; if (vehicles < F.maxVehicles) this.spawnGroup(0, kind === 'soft' ? 1 : 0, kind === 'armour' ? 1 : 0); }
    if (t >= f.rings[0]) { f.rings.shift(); f.next = t + F.gap[1]; const g = this.rng.int(...F.ring.groups), men = Math.round(F.ring.men / g), n = Math.min(g, Math.floor((F.maxAlive - count) / men)); if (n > 1) this.surround(n, men); }
    if (t >= f.next) {
      f.next = t + this.rng.range(...F.gap) * (this.level.calm ?? 1);
      if (LAND.edge && this.bikers(F.maxAlive - count)) return;
      if (LAND.edge && count < F.maxAlive && this.rng.next() < D.rim.chance && this.manRim(this.rng.int(...D.rim.men))) return;
      if (count < F.maxAlive && this.pain < F.mercy) this.spawnGroup(Math.min(F.maxAlive - count, this.rng.int(...F.group)), 0, 0, null, this.rng.next() < 0.7 ? this.openSide() : null);
    }
    if (!f.rush && t >= f.rushAt) { f.rush = true; this.emit('rush'); }
    if (t >= f.mortar && this.phase === 'hold') {
      const M = F.mortar, a = this.rng.range(0, Math.PI * 2), r = this.rng.range(M.near, M.far); f.mortar = t + this.rng.range(...M.gap);
      const x = this.center.x + Math.sin(a) * r, z = this.center.z + Math.cos(a) * r; this.shells.push({ x, z, at: this.time + M.warn }); this.emit('incoming', { x, z });
    }
  }
  // The middle of the widest gap in the ring of enemies: where the next group closes the circle.
  openSide() {
    const a = this.enemies.map((e) => Math.atan2(e.x - this.center.x, e.z - this.center.z)).sort((p, q) => p - q); if (a.length < 2) return this.rng.range(0, Math.PI * 2);
    let best = 0, at = 0; a.forEach((p, i) => { const gap = (i + 1 < a.length ? a[i + 1] : a[0] + Math.PI * 2) - p; if (gap > best) { best = gap; at = p + gap * this.rng.range(0.3, 0.7); } }); return at;
  }
  flyShells() {
    const M = this.T.finale.mortar; if (!this.shells.length) return;
    this.shells = this.shells.filter((s) => {
      if (this.time < s.at) return true; if (!this.inView(s.x, s.z)) return false;
      this.emit('impact', { x: s.x, y: heightAt(s.x, s.z), z: s.z, weapon: 'mortar' });
      for (const m of this.squad) { const r = Math.hypot(m.x - s.x, m.z - s.z); if (r < M.splash) this.hurtSquad(m, M.damage * (1 - (r / M.splash) * 0.6)); }
      return false;
    });
  }
  openNear(x, z, type = 'soldier') {
    const grid = this.grid(type), way = this.ways[type]; if (way) flowField(this.level, this.center.x, this.center.z, way, grid);
    const outside = (p) => !this.inView(p[0], p[1]);
    for (let r = 0; r <= 4; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const c = cellOf(x + i * MAP.cell, z + j * MAP.cell); if (c < 0 || this.level.block[c] || this.flow[c] > 250 || grid[c] || (way && way[c] > 300)) continue;
      const p = cellCentre(c); if (outside(p) || this.phase === 'insert') return p;
    }
    return null;
  }
  // A doorway: open ground beside a building, out of the squad's sight.
  door(from, anywhere) {
    const [near, far] = this.T.director.doors, L = this.level;
    if (L.holes.length && this.rng.next() < 0.45) { const near0 = L.holes.filter(({ out: [x, z] }) => { const d = Math.hypot(x - from.x, z - from.z), c = cellOf(x, z); return d > near * 0.55 && d < far && !L.block[c] && this.flow[c] < 120 && !canSee(L, x, z, from.x, from.z); }); if (near0.length) return near0[this.rng.int(0, near0.length - 1)].out; } // out of a tunnel
    const list = L.buildings.filter((b) => { const d = Math.hypot(b.x - from.x, b.z - from.z); return d > near && d < far && b.kind && (anywhere || this.inView(b.x, b.z, 0.95)); });
    for (let i = 0; i < 14 && list.length; i++) {
      const b = list[this.rng.int(0, list.length - 1)], s = this.rng.int(0, 3), [x, z] = toWorld(b, [b.hw + 4, -b.hw - 4, 0, 0][s], [0, 0, b.hd + 4, -b.hd - 4][s]), c = cellOf(x, z);
      if (c >= 0 && !L.block[c] && this.flow[c] < 120 && !canSee(L, x, z, from.x, from.z)) return [x, z];
    }
    return null;
  }
  // Roles for a group of n: always someone holding, then a flanker, then someone pushing. All flankers of a group go the same way.
  roles(n) { const side = this.rng.next() < 0.5 ? -1 : 1, set = ['base', 'flank', 'push', 'base', 'flank', 'push']; if (this.rng.next() < 0.4) set.splice(0, 3, 'push', 'flank', 'base'); const P = this.T.director.plans, r = this.rng.next(), sly = P.ambush * this.mix.ambush, plan = this.tense || !this.path ? null : r < sly ? 'ambush' : r < sly + P.stalk * this.mix.stalk ? 'stalk' : null, spot = plan === 'ambush' ? { far: this.rng.range(...P.ahead), out: this.rng.range(...P.aside) * side } : null, group = this.nextId++; return Array.from({ length: n }, (_, i) => ({ role: set[i % set.length], side, plan, spot, group })); }
  // The moments when nobody holds back.
  get tense() { return this.phase === 'objective' || this.phase === 'load' || this.phase === 'breach' || this.phase === 'hold' || this.phase === 'board'; }
  // Holding back: where to go and how fast, or nothing while waiting.
  lurk(e, dx, dz, d, dt) {
    const P = this.T.director.plans, E = this.T.enemies.soldier; if (e.settled) return [0, 0, 0];
    if (e.plan === 'ambush') { const x = e.goal[0] - e.x, z = e.goal[1] - e.z, l = Math.hypot(x, z); if (l < 2 || e.snag > 1.2) { e.settled = this.time; return [0, 0, 0]; } return [x / l, z / l, E.speed * 0.8]; }
    const now = Math.atan2(-dx, -dz), turned = Math.atan2(Math.sin(now - e.bearing), Math.cos(now - e.bearing)) * -e.strafe; if (turned > e.swing || e.snag > 1.2) { e.settled = this.time; return [0, 0, 0]; }
    const inward = Math.max(-1, Math.min(1, (d - P.ring) / 20)), x = dz / d * e.strafe + dx / d * inward, z = -dx / d * e.strafe + dz / d * inward, l = Math.hypot(x, z) || 1; return [x / l, z / l, E.speed * 0.8];
  }
  // The wait is over for this soldier and everyone who came with them.
  spring(e) { for (const o of this.enemies) if (o === e || (e.group && o.group === e.group)) o.plan = null; this.emit('sprung', { x: e.x, z: e.z }); }
  planFor(as, x, z) {
    if (!as?.plan || this.tense) return { plan: null, group: as?.group }; const jitter = () => this.rng.range(-9, 9), out = { plan: as.plan, group: as.group, swing: this.rng.range(0.7, 1.5), snag: 0 };
    if (as.plan === 'ambush') { const [ax, az] = this.ahead(as.spot.far), [bx, bz] = this.ahead(as.spot.far + 3), l = Math.hypot(bx - ax, bz - az), ux = l > 0.5 ? (bx - ax) / l : Math.sin(this.heading), uz = l > 0.5 ? (bz - az) / l : Math.cos(this.heading); out.goal = [ax - uz * as.spot.out + jitter(), az + ux * as.spot.out + jitter()];
      const p = Math.atan2(x - this.center.x, z - this.center.z), q = Math.atan2(out.goal[0] - this.center.x, out.goal[1] - this.center.z); if (Math.cos(p - q) < -0.1) out.plan = 'stalk'; } // they would have to walk past the squad
    return out;
  }
  place(type, x, z, spread, as = null) {
    const E = this.T.enemies[type];
    let ex = x + this.rng.range(-spread, spread), ez = z + this.rng.range(-spread, spread);
    if (isBlocked(this.level, ex, ez, this.grid(type))) { ex = x; ez = z; }
    this.enemies.push({ id: this.nextId++, type, x: ex, z: ez, sees: false, yaw: 0, hp: E.hp, halt: false, nextMove: this.time + this.rng.range(2, 5), panic: 0,
      cool: this.rng.range(0.3, 1.2), range: E.range * this.rng.range(0.7, 1), seen: false, moving: true, strafe: as?.role === 'flank' ? as.side : this.rng.next() < 0.5 ? -1 : 1, role: type === 'soldier' ? as?.role ?? 'base' : null, ...this.planFor(as, ex, ez), bearing: Math.atan2(ex - this.center.x, ez - this.center.z), arc: as?.role === 'flank' ? this.rng.range(...this.T.director.roles.flank.arc) : 0 });
  }
  // Several groups at once, evenly spread around the squad.
  surround(groups, men) {
    if (LAND.edge) return this.closeIn(groups, men);
    const a = this.rng.range(0, Math.PI * 2); let came = 0; for (let i = 0; i < groups; i++) { const before = this.enemies.length; this.spawnGroup(men, 0, 0, null, a + i / groups * Math.PI * 2); if (this.enemies.length > before) came++; } if (came > 1) this.emit('surround'); return came;
  }
  // bearing: come in from the edge of the map on that side.
  spawnGroup(soldiers, soft, armour, fixed = null, bearing = null) {
    // Infantry file out of a building when there is a suitable one. Vehicles drive in from the edge.
    const from = fixed === null ? this.center : { x: this.level.insert.to[0], z: this.level.insert.to[1] }, door = soldiers && bearing === null && this.rng.next() > (fixed !== null ? 0.5 : this.T.director.edgeShare * this.mix.edgeShare) ? this.door(from, fixed !== null) : null;
    if (door) {
      const as = this.roles(soldiers); for (let i = 0; i < soldiers; i++) this.pending.push({ at: this.time + i * this.rng.range(0.5, 0.9), x: door[0], z: door[1], as: as[i] });
      soldiers = 0; if (!soft && !armour) return;
    }
    // Pick a land bearing well away from the last one, so threats keep changing direction.
    let angle = fixed, x = 0, z = 0, found = false; if (LAND.edge) { const way = this.wayIn(soft ? 'soft' : armour ? 'armour' : 'soldier', bearing ?? fixed); if (way) { ({ x, z, angle } = way); found = true; } }
    else for (let i = 0; i < 24; i++) {
      if (bearing !== null && i < 9) angle = bearing + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.13; else if (bearing !== null) break; else if (fixed !== null) angle = fixed + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.22; else angle = this.lastAngle + this.rng.range(1, 2 * Math.PI - 1);
      const sx = Math.sin(angle), cz = Math.cos(angle);
      const edge = Math.min(this.half.x / Math.max(1e-6, Math.abs(sx)), this.half.z / Math.max(1e-6, Math.abs(cz)));
      const r = edge + this.T.director.spawnBeyondEdge;
      const anchor = fixed === null ? this.center : { x: this.level.insert.to[0], z: this.level.insert.to[1] };
      x = anchor.x + sx * r; z = anchor.z + cz * r;
      // Come in along a street: take the nearest open cell that connects to the squad.
      const spot = this.openNear(x, z, soft ? 'soft' : armour ? 'armour' : 'soldier');
      if (spot) { [x, z] = spot; found = true; break; }
    }
    if (!found) return;
    this.lastAngle = angle;
    this.roles(soldiers).forEach((as) => this.place('soldier', x, z, 9, as));
    for (let i = 0; i < soft; i++) this.place('soft', x, z, 5);
    for (let i = 0; i < armour; i++) this.place('armour', x, z, 5);
    this.emit('contact', { x, z, kind: armour ? 'armour' : soft ? 'soft' : 'soldier' });
  }

  enemy(e, dt) {
    const E = this.T.enemies[e.type]; if (e.type === 'bike') return ride(this, e, E, dt); if (e.boss) return race(this, e, dt); if (e.dazed > this.time) { e.moving = e.engaged = e.fleeing = false; e.crouch = true; return; } if (e.rim) return this.onRim(e, E, dt);
    const dx = this.center.x - e.x, dz = this.center.z - e.z, d = Math.hypot(dx, dz) || 1;
    if (!e.seen && this.inView(e.x, e.z)) { e.seen = true; e.seenAt = this.time; }
    // Enemies must be visibly inside the play area before they stop and shoot.
    if (e.plan) {
      const P = this.T.director.plans; if (this.tense) e.rouse ??= this.time + this.rng.range(0, P.rouse); if (e.settled) e.patience ??= this.rng.range(...P.patience);
      if (this.time < e.panic || e.hp < E.hp || (d < P.spring[e.plan] && e.sees) || d < 32 || this.time > (e.rouse ?? Infinity) || this.time - (e.settled ?? Infinity) > e.patience) { if (e.rouse) e.plan = null; else this.spring(e); }
    }
    const calm = !!e.plan, engaged = !calm && d < e.range && e.sees && this.inView(e.x, e.z, 0.9);
    if (engaged) e.sawAt = this.time;
    let vx = dx / d, vz = dz / d, speed = E.speed * (this.time < (e.slowTo ?? 0) ? 0.5 : 1); const grid = this.grid(e.type), tank = e.type === 'armour' && !E.turn, power = tank ? 2 : 1;
    const foot = e.type === 'soldier', R = foot ? this.T.director.roles[e.role] : null, rush = this.finale?.rush, standoff = (rush ? this.T.finale.rushStandoff + (e.id % 5) * 4 : this.T.director.standoff + (e.id % 4) * 3) + (R ? R.standoff * (rush ? 0.4 : 1) : 0);
    // A flanker has further to go round until they are `arc` away from where their group came in. sin, cos of the bearing give the way round.
    const turned = e.arc ? Math.atan2(Math.sin(Math.atan2(-dx, -dz) - e.bearing), Math.cos(Math.atan2(-dx, -dz) - e.bearing)) * -e.strafe : 0, wide = e.arc && turned < e.arc;
    const fleeing = foot && this.time < e.panic;
    // On foot: rush, stop, rush again.
    if (foot && !rush && this.time > e.nextMove) { e.halt = !e.halt; e.nextMove = this.time + (e.halt ? this.rng.range(0.4, 1.3) : this.rng.range(2, 4.5)); }
    if (fleeing) { vx = e.fleeX; vz = e.fleeZ; speed *= 1.15; }
    else if (calm) [vx, vz, speed] = this.lurk(e, dx, dz, d, dt);
    else if (engaged && foot && d < standoff) { vx = -vx + vz * 0.3 * e.strafe; vz = -vz - vx * 0.3 * e.strafe; speed *= 0.45; }
    else if (engaged && rush && foot) { const w = R.fan * (0.7 + (e.id % 3) * 0.3); [vx, vz] = [vx + vz * e.strafe * w, vz - vx * e.strafe * w]; speed *= 0.8; } // fan out and close in from the sides
    else if (engaged && foot) { // hold a spot and shoot, then dash to another, working closer when there is room
      const H = R; if (this.time > (e.shiftAt ?? 0)) { e.dash = e.shiftAt !== undefined && !e.dash; e.shiftAt = this.time + this.rng.range(...(e.dash ? H.dash : H.hold)); if (e.dash && e.role === 'base' && this.rng.next() < 0.5) e.strafe *= -1; }
      if (e.dash) { const w = d < standoff + 4 ? 0 : e.role === 'push' ? 2.2 : wide ? 0.25 : 0.5; [vx, vz] = [vx * w + vz * e.strafe, vz * w - vx * e.strafe]; speed *= 0.95; } else speed = 0;
    } else if (engaged && E.turn) { // drive past, stop and fire, drive on, keeping a fair distance
      if (this.time > (e.shiftAt ?? 0)) { e.rolling = !e.rolling; e.shiftAt = this.time + (e.rolling ? this.rng.range(3, 6) : this.rng.range(1.6, 3)); } const w = clamp((d - 62) / 25, -1, 1) * 0.8; [vx, vz] = [vz * e.strafe + vx * w, -vx * e.strafe + vz * w]; speed *= e.rolling ? 0.6 : 0;
    } else if (engaged) { [vx, vz] = [vz * e.strafe, -vx * e.strafe]; speed *= 0.12; }
    else { const next = E.turn ? this.lane(e, grid) : downhill(this.level, this.ways[e.type] ?? this.flow, e.x, e.z, grid); if (next) { vx = next[0] - e.x; vz = next[1] - e.z; const l = Math.hypot(vx, vz) || 1; vx /= l; vz /= l; } if (foot) { if (!rush && ((e.halt && e.role !== 'flank') || (e.role === 'base' && this.time - (e.sawAt ?? -99) < 6))) speed = 0;  const lane = Math.sin(this.time * 0.6 + e.id * 2.4) * 0.35 + ((e.id % 5) - 2) * 0.2; [vx, vz] = [vx - vz * lane, vz + vx * lane]; if (wide && d < 125) { vx += dz / d * e.strafe * 1.5; vz -= dx / d * e.strafe * 1.5; } } }
    // The push away from others who are too close, looked at every third step.
    let px = e.px ?? 0, pz = e.pz ?? 0; const look = e.px === undefined || (e.id + Math.round(this.time * 60)) % 3 === 0; if (look) px = pz = 0;
    if (look) for (const o of this.enemies) {
      const ox = e.x - o.x, oz = e.z - o.z; if (o === e || ox > 11 || ox < -11 || oz > 11 || oz < -11) continue;
      const od = Math.hypot(ox, oz) || 0.01, need = R && o.role ? Math.max(R.space, 2.4) : E.radius + this.T.enemies[o.type].radius + 0.4;
      if (od < need) { const k = 0.9 * (R ? 2 * (1 - od / need) : 1); px += (ox / od) * k; pz += (oz / od) * k; }
    }
    // Vehicles flatten what they are strong enough for, and edge away from the rest.
    if (e.type !== 'soldier') { const way = e.hull ?? e.yaw, hull = { x: e.x, z: e.z, c: Math.cos(way), s: Math.sin(way), hw: E.radius * 0.8, hd: E.radius * 1.35 }; for (const o of this.props.at(e.x, e.z, 5)) { if (!touching(hull, o.b)) continue; if (o.need <= power) this.crush(o, e); else { const ox = e.x - o.b.x, oz = e.z - o.b.z, l = Math.hypot(ox, oz) || 1; vx += ox / l * 0.6; vz += oz / l * 0.6; } } }
    e.px = px; e.pz = pz;
    // Standing soldiers ignore a little crowding, but step apart when it is real.
    if (foot && !speed && Math.hypot(px, pz) > 0.7) speed = E.speed * 0.35; else if (foot && !speed) px = pz = 0; else { vx += px; vz += pz; } if (foot && speed === E.speed * 0.35 && (px || pz)) { vx = px; vz = pz; }
    if (foot && !speed) vx = vz = 0; // nobody slides while standing still
    if (speed && this.fires.length && !tank) [vx, vz, speed] = this.shy(e, vx, vz, speed);
    if (E.turn) this.steer(e, Math.atan2(vx, vz), speed, dt, grid); else {
    // Everyone takes a moment to get going, to stop and to change direction.
    const v = Math.hypot(vx, vz) || 1, grip = Math.min(1, dt * (foot ? 9 : 2.5)); e.vx = (e.vx ?? 0) + (vx / v * speed - (e.vx ?? 0)) * grip; e.vz = (e.vz ?? 0) + (vz / v * speed - (e.vz ?? 0)) * grip;
    const sx = e.vx * dt, sz = e.vz * dt, L = this.level;
    // Slide along walls instead of passing through them.
    if (!isBlocked(L, e.x + sx, e.z + sz, grid)) { e.x += sx; e.z += sz; } else if (!isBlocked(L, e.x + sx, e.z, grid)) e.x += sx; else if (!isBlocked(L, e.x, e.z + sz, grid)) e.z += sz; else if (calm) e.snag += dt; else if (!e.arc) e.strafe *= -1; else if ((e.snag = (e.snag ?? 0) + dt) > 0.8) e.arc = 0; // no way round on this side
    }
    const running = engaged && foot && e.dash && !rush && d >= standoff, face = (engaged && !fleeing && !running) || (calm && !speed) ? Math.atan2(dx, dz) : e.hull ?? Math.atan2(vx, vz);
    e.yaw += Math.atan2(Math.sin(face - e.yaw), Math.cos(face - e.yaw)) * Math.min(1, dt * 5);
    e.moving = fleeing || (!engaged && speed > 0) || (engaged && foot && (rush || d < standoff || e.dash)) || (foot && speed > 0); e.crouch = foot && !e.moving; if (!foot) this.flatten(e);
    e.cool -= dt; e.engaged = engaged; e.fleeing = fleeing;
    if (engaged && !fleeing && !running && e.cool <= 0) this.shootAt(e, E, R);
  }
  // One shot, or one burst, at somebody in the squad.
  shootAt(e, E, R) {
    const targets = this.squad.filter((s) => s.alive && !s.aboard);
    if (!targets.length) return;
    e.cool = E.interval * (R?.pace ?? 1) * this.rng.range(0.8, 1.2); let t = E.burst && targets.find((s) => s.id === e.at); t ||= targets[Math.floor(this.rng.next() * targets.length)];
    if (E.burst) { e.at = t.id; e.left = (e.left || this.rng.int(...E.burst)) - 1; if (!e.left) { e.at = null; e.cool = this.rng.range(...E.pause); } } // a whole burst goes to one of them
    const hit = this.rng.next() < E.accuracy * this.shelter(t, e);
    const to = { x: t.x + (hit ? 0 : this.rng.range(-3, 3)), y: heightAt(t.x, t.z) + 1.4, z: t.z + (hit ? 0 : this.rng.range(-3, 3)) };
    this.emit('tracer', { from: { x: e.x, y: heightAt(e.x, e.z) + E.height * 1.4, z: e.z }, to, side: e.type, id: e.id, ...((E.gun || E.burst) && { gun: E.gun ?? 'hmg' }) });
    if (!hit) return;
    if (E.splash) {
      this.emit('impact', { x: to.x, y: to.y - 1.4, z: to.z, weapon: 'shell' });
      for (const s of targets) { const r = Math.hypot(s.x - t.x, s.z - t.z); if (r < E.splash) this.hurtSquad(s, E.damage * (1 - (r / E.splash) * 0.6)); }
    } else this.hurtSquad(t, E.damage);
  }
  // The furthest point down the street that a car can drive straight to.
  lane(e, grid) {
    if (e.lane && this.time < e.laneAt && Math.hypot(e.lane[0] - e.x, e.lane[1] - e.z) > 2) return e.lane; e.laneAt = this.time + 0.2;
    let at = null, x = e.x, z = e.z; for (let i = 0; i < 4; i++) { const p = downhill(this.level, this.ways[e.type] ?? this.flow, x, z, grid); if (!p) break; const n = Math.ceil(Math.hypot(p[0] - e.x, p[1] - e.z)); let open = true; for (let k = 1; k < n && open; k++) open = !isBlocked(this.level, e.x + (p[0] - e.x) * k / n, e.z + (p[1] - e.z) * k / n, grid); if (!open && at) break; at = p; [x, z] = p; } return e.lane = at;
  }
  // Cars turn only while rolling, slow down for corners, and back up when there is no room.
  steer(e, want, speed, dt, grid) {
    const E = this.T.enemies[e.type], L = this.level; e.hull ??= want; e.v ??= speed * 0.7; const err = wrap(want - e.hull), now = this.time;
    if (now < (e.slip ?? 0)) { // wedged in for good: ease along the street until there is room again
      const sx = Math.sin(want) * 3 * dt, sz = Math.cos(want) * 3 * dt; e.hull += clamp(err, -1.2 * dt, 1.2 * dt); e.v = 2; if (!isBlocked(L, e.x + sx, e.z + sz, grid)) { e.x += sx; e.z += sz; } else if (!isBlocked(L, e.x + sx, e.z, grid)) e.x += sx; else if (!isBlocked(L, e.x, e.z + sz, grid)) e.z += sz; return;
    }
    if (speed > 0 && Math.abs(err) > 2.1 && Math.abs(e.v) < 4 && now > (e.backTo ?? 0) + 1) e.backTo = now + 1.7;
    const back = speed > 0 && now < (e.backTo ?? 0), goal = speed <= 0 ? 0 : back ? -4 : speed * (1 - 0.6 * Math.min(1, Math.abs(err) / 1.2));
    e.v += clamp(goal - e.v, -10 * dt, 6 * dt); e.wheel = (e.wheel ?? 0) + (clamp(err * 2.2, -1, 1) - (e.wheel ?? 0)) * Math.min(1, dt * 6); const hull = wrap(e.hull + e.wheel * Math.min(Math.abs(e.v) / E.turn, 1.2) * dt);
    const x = e.x + Math.sin(hull) * e.v * dt, z = e.z + Math.cos(hull) * e.v * dt; e.snag = Math.max(0, (e.snag ?? 0) - dt * 0.25);
    if (!isBlocked(L, x, z, grid)) { e.x = x; e.z = z; e.hull = hull; return; }
    e.snag++; e.backTo = e.v < 0 ? 0 : now + 1.2; e.v = 0; if (e.engaged) e.strafe *= -1; if (e.snag > 3) { e.slip = now + 1.6; e.snag = 0; }
  }
  crush(o, e) {
    const p = o.p; p.down = true; if (o.need > 1) e.slowTo = this.time + 0.5; this.emit('crush', { p, kind: p.kind, x: p.x, z: p.z, yaw: e.hull ?? e.yaw, by: e.type });
    // A gap in the yard wall lets everyone else through too.
    if (p.kind === 'wall' || p.kind === 'mudwall') for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = cellOf(p.x + i * MAP.cell, p.z + j * MAP.cell), [x, z] = cellCentre(c); if (Math.hypot(x - p.x, z - p.z) < 3.2 && Math.max(Math.abs(x), Math.abs(z)) < COMPOUND + 2.2) this.level.block[c] = this.level.car[c] = 0; }
  }
  hurtSquad(s, dmg) {
    if (!s.alive || s.aboard) return;
    s.hp -= dmg; s.hurtAt = this.time; this.pain += dmg;
    if (s.hp <= 0) { s.alive = false; this.emit('down', { x: s.x, z: s.z, id: s.id }); }
  }
  // at: where the round landed, so the body can react away from it.
  // who: which gunship fired it, 0 or 1.
  hurtEnemy(e, dmg, weapon, at, who = 0) {
    if (e.hp <= 0) return;
    e.hp -= dmg; if (e.type === 'bike') return e.hp <= 0 ? crash(this, e, weapon, at, who) : undefined;
    if (e.hp <= 0 && this.T.enemies[e.type].hulk && (this.T.weapons[weapon]?.bullets || (!weapon && dmg < 40))) return this.breakDown(e, weapon, who); // bullets, not a blast
    if (e.hp <= 0) {
      this.stats.kills[e.type]++; if (this.T.weapons[weapon]) this.stats[who ? 'mateKills' : 'playerKills']++;
      if (e.type !== 'soldier') this.shelterBy(e, e.type); // wrecks are good cover
      this.emit('kill', { kind: e.type, x: e.x, z: e.z, yaw: e.yaw, weapon, id: e.id, at, body: e, who }); if (e.boss) caught(this, e, true);
    } else if (at && e.type === 'soldier') this.emit('struck', { x: e.x, z: e.z, id: e.id, at });
  }

  // ---------- Prisoners ----------
  // They come out of the cell block, or wherever they are, one after another. They have no weapons and do not take part in the fight.
  free(n) { const [x, z] = OBJECTIVE.stand; this.freed = Array.from({ length: n }, (_, i) => ({ id: 90 + i, x: OBJECTIVE.door?.[0] ?? OBJECTIVE.x - 0.8, z: OBJECTIVE.door?.[1] ?? z, yaw: Math.atan2(x - OBJECTIVE.x, 0.01), hp: 100, alive: true, aboard: false, moving: false, unarmed: true, hidden: i > 0, waitUntil: this.time + 0.4 + i * (this.level.gap ?? 1.3) })); }
  movePrisoners(dt) {
    const S = this.T.squad; this.freed.forEach((p, i) => {
      if (p.gone) return; if (p.aboard) { p.x = this.transport.x; p.z = this.transport.z; return; } if (!p.alive || this.time < p.waitUntil) return; p.hidden = false;
      let tx, tz; const into = this.phase === 'board' || this.phase === 'load'; if (into) [tx, tz] = this.phase === 'load' ? seatOf(this, i) : this.hatch(i); else if (this.holding) { const a = 0.6 + i * 1.6; tx = this.center.x + Math.sin(a) * 1.9; tz = this.center.z + Math.cos(a) * 1.9; } else [tx, tz] = this.along(-2.6 - i * 1.9, i % 2 ? 1.2 : -1.1);
      if ((this.level.breach || this.phase === 'load') && this.phase !== 'board') { if (this.time > (p.wayAt ?? 0)) { p.wayAt = this.time + 0.2; p.via = Math.hypot(tx - p.x, tz - p.z) < 2 || this.clear(p.x, p.z, tx, tz) ? null : this.thread(p, tx, tz); } if (p.via) [tx, tz] = p.via; }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz); if (into && d < (p.via ? 0 : 1.4)) { p.aboard = true; p.gone = this.phase === 'load'; return; }
      if (!p.moving && d < 2.2 && !into) { p.crouch = true; return; } // small shifts are not worth getting up for
      p.moving = d > 0.4; p.crouch = !p.moving; if (!p.moving) return;
      p.fast = Math.min(S.speed * 1.75, (p.fast ?? 0) + dt * 14); const v = Math.min(d / dt, p.fast, d * 3 + 0.4); p.yaw = Math.atan2(dx, dz); this.stride(p, dx / d * v * dt, dz / d * v * dt, tx, tz, dt);
    });
  }
  // Only our own fire can kill a prisoner: the enemy wants them alive.
  spark(weapon, p, who) { touchOff(this, weapon, p, who); }
  hurtPrisoner(p, dmg) { p.hp -= dmg; if (p.hp > 0 || !p.alive) return; p.alive = false; this.emit('down', { x: p.x, z: p.z, id: p.id }); if (this.freed.every((o) => !o.alive)) { this.why = 'prisoners'; this.finish('lost'); } }

  // ---------- The canyon ----------
  garrison(places) { this.guarded = true; const group = this.nextId++; for (const [x, z] of places) { this.place('soldier', x, z, 0.6); Object.assign(this.enemies.at(-1), { plan: 'ambush', settled: this.time, patience: Infinity, guard: true, goal: [x, z], group, swing: 1, snag: 0 }); } }
  // The ways into the play area on foot or on wheels: wherever the canyon floor crosses its edge.
  waysIn(type) {
    const L = this.level, B = this.T.director.spawnBeyondEdge, X = this.half.x + B, Z = this.half.z + B, grid = this.grid(type), way = this.ways[type], out = [], c0 = this.phase === 'insert' ? { x: L.insert.to[0], z: L.insert.to[1] } : this.center; if (way) flowField(L, this.center.x, this.center.z, way, grid); let run = null;
    for (const [ax, az, bx, bz] of [[-X, -Z, X, -Z], [X, -Z, X, Z], [X, Z, -X, Z], [-X, Z, -X, -Z]]) { const n = Math.round(Math.hypot(bx - ax, bz - az) / MAP.cell); for (let i = 0; i < n; i++) {
      const x = c0.x + ax + (bx - ax) * i / n, z = c0.z + az + (bz - az) * i / n, c = cellOf(x, z), ok = c >= 0 && !L.block[c] && !grid[c] && this.flow[c] < 130 && (!way || way[c] < 170);
      if (!ok) run = null; else if (run) run.push([x, z]); else out.push(run = [[x, z]]);
    } }
    return out.map((pts) => { const [x, z] = pts[pts.length >> 1]; return { pts, angle: Math.atan2(x - c0.x, z - c0.z) }; });
  }
  // One of them: the nearest to a bearing, or else a different one from last time.
  wayIn(type, bearing) {
    let list = this.waysIn(type); if (!list.length) return null; const off = (o, a) => Math.abs(wrap(o.angle - a)); if (bearing !== null) list = [list.sort((a, b) => off(a, bearing) - off(b, bearing))[0]]; else { const other = list.filter((o) => off(o, this.lastAngle) > 0.5); if (other.length) list = other; }
    const o = list[this.rng.int(0, list.length - 1)], [x, z] = o.pts[this.rng.int(0, o.pts.length - 1)]; return { x, z, angle: o.angle };
  }
  // From every side a canyon has: up it, down it, out of the side branches and along the rim.
  closeIn(groups, men) {
    const ways = this.waysIn('soldier').map((o) => () => this.spawnGroup(men, 0, 0, null, o.angle)), list = [...ways, () => this.manRim(men), () => this.manRim(men)].map((f) => [this.rng.next(), f]).sort((a, b) => a[0] - b[0]); let came = 0;
    for (const [, f] of list.slice(0, groups)) { const before = this.enemies.length + this.pending.length; f(); if (this.enemies.length + this.pending.length > before) came++; } if (came > 1) this.emit('surround'); return came;
  }
  // Can somebody up at x, z see a place on the floor over the ledges below them?
  overlooks(x, z, tx, tz) { const y = heightAt(x, z) + 2.4, ty = heightAt(tx, tz) + 2, n = Math.ceil(Math.hypot(tx - x, tz - z) / 4); for (let k = 1; k < n; k++) if (heightAt(x + (tx - x) * k / n, z + (tz - z) * k / n) > y + (ty - y) * k / n + 1) return false; return true; }
  // A place on the rim that looks down on the squad, and a straight way to it over the plateau from outside the play area.
  lookout(from = null) {
    const L = LAND, [near, far] = this.T.director.rim.far, c = this.path && this.phase.startsWith('move') ? this.ahead(26) : [this.center.x, this.center.z];
    for (let i = 0; i < 60; i++) {
      const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(near, far), x = c[0] + Math.sin(a) * r, z = c[1] + Math.cos(a) * r, e = L.edge(x, z); if (e < 15 || e > 34 || !L.top(x, z, 1.4) || !this.inView(x, z, 0.9) || !this.overlooks(x, z, ...c)) continue;
      if (from) { if (this.plateau(from.x, from.z, x, z)) return { x, z }; continue; }
      const o = this.over(x, z, a); if (o) return o;
    }
    return null;
  }
  // Is there a straight way between two places up there, without going over the edge or down a gully?
  plateau(ax, az, bx, bz) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.3); for (let k = 0; k <= n; k++) if (!LAND.top(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false; return true; }
  // The straight way over the plateau from outside the play area to a place on the rim, more or less from the direction a.
  over(x, z, a) {
    for (let k = 0; k < 9; k++) {
      const b = a + this.rng.range(-1.1, 1.1), s = Math.sin(b), q = Math.cos(b), go = Math.min((this.half.x + 8 - Math.sign(s) * (x - this.center.x)) / Math.max(1e-6, Math.abs(s)), (this.half.z + 8 - Math.sign(q) * (z - this.center.z)) / Math.max(1e-6, Math.abs(q))), x1 = x + s * go, z1 = z + q * go; if (this.plateau(x, z, x1, z1)) return { x, z, x1, z1 };
    }
    return null;
  }
  manRim(n) {
    if (this.enemies.filter((e) => e.rim).length + n > this.T.director.rim.most) return false; const o = this.lookout(); if (!o) return false; const l = Math.hypot(o.x1 - o.x, o.z1 - o.z) || 1, ux = (o.z1 - o.z) / l, uz = -(o.x1 - o.x) / l, group = this.nextId++;
    for (let i = 0; i < n; i++) { const k = (i - (n - 1) / 2) * this.rng.range(4.5, 7); this.climb(o, ux * k, uz * k, i, { role: 'base', plan: null, group, blind: 0 }); }
    this.emit('contact', { x: o.x1, z: o.z1, kind: 'soldier', rim: true }); return true;
  }
  // One soldier of a group up there. dx, dz: how far beside the others. Where there is no level ground beside them, they stay in line behind the first.
  climb(o, dx, dz, i, as) {
    const l = Math.hypot(o.x1 - o.x, o.z1 - o.z) || 1, x0 = o.x1 + dx * 0.6, z0 = o.z1 + dz * 0.6, beside = LAND.top(o.x + dx, o.z + dz, 1.2) && this.plateau(x0, z0, o.x + dx, o.z + dz), back = Math.min(i * 2.6, l - 1), ux = (o.x1 - o.x) / l, uz = (o.z1 - o.z) / l;
    this.place('soldier', beside ? x0 : o.x1, beside ? z0 : o.z1, 0); const e = this.enemies.at(-1); Object.assign(e, { rim: beside ? [o.x + dx, o.z + dz] : [o.x + ux * back, o.z + uz * back], ...as }); return e;
  }
  // Leaving the rim: straight away from the squad if the plateau allows it, or as near to that as it does. Nobody climbs down.
  retreat(e, a) { for (let i = 0; i < 17; i++) { const b = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.26, s = Math.sin(b), q = Math.cos(b), go = Math.min((this.half.x + 10 - Math.sign(s) * (e.x - this.center.x)) / Math.max(1e-6, Math.abs(s)), (this.half.z + 10 - Math.sign(q) * (e.z - this.center.z)) / Math.max(1e-6, Math.abs(q))); if (this.plateau(e.x, e.z, e.x + s * go, e.z + q * go)) { e.rim = [e.x + s * go, e.z + q * go]; return e.leaving = true; } } return false; }
  // Now and then motorbikes come instead of a group on foot. men: how many people there is room for.
  bikers(men) {
    const B = this.T.director.bikes; if (men < 2 || this.time - this.bikesAt < B.gap || this.rng.next() >= B.chance) return false; const n = Math.min(pack(this), Math.floor(men / 2)), top = this.rng.next() < B.top;
    const sent = sendBikes(this, n, top) || sendBikes(this, n, !top); if (sent) this.nextWave += B.rest * sent; return !!sent;
  }
  // Snipers on the rim walk to a lookout, kneel there and fire down. When the squad has moved on they look for another place, or leave.
  onRim(e, E, dt) {
    if (!e.seen && this.inView(e.x, e.z)) { e.seen = true; e.seenAt = this.time; }
    const N = this.T.sniper, dx = e.rim[0] - e.x, dz = e.rim[1] - e.z, d = Math.hypot(dx, dz), cx = this.center.x - e.x, cz = this.center.z - e.z, away = Math.hypot(cx, cz), ducks = this.time < e.panic; e.engaged = e.fleeing = false; e.cool -= dt; if (d > 0.7 || ducks) e.readyAt = null;
    if (e.seen && !e.leaving && e.sap === undefined && !this.inView(e.x, e.z, 1.12)) { e.gone = true; return; } // the squad has moved on
    if (d > 0.7) { const v = E.speed * 0.9 * dt, want = Math.atan2(dx, dz), x = e.x + dx / d * Math.min(v, d), z = e.z + dz / d * Math.min(v, d); if (!LAND.top(x, z) && LAND.top(e.x, e.z)) { e.rim = [e.x, e.z]; return; } e.x = x; e.z = z; e.moving = true; e.crouch = false; e.yaw += wrap(want - e.yaw) * Math.min(1, dt * 5); if (e.leaving && !this.inView(e.x, e.z, 1.04)) e.gone = true; return; }
    e.moving = false; e.crouch = true; e.yaw += wrap(Math.atan2(cx, cz) - e.yaw) * Math.min(1, dt * 5); if (e.leaving) { e.gone = true; return; }
    if (e.planting) { e.blind = 0; return; } const sees = e.sees && away < N.range; e.blind = sees || e.sap !== undefined ? 0 : e.blind + dt;
    if (e.blind > 5) { const o = this.lookout(e); e.blind = 0; if (o) e.rim = [o.x, o.z]; else this.retreat(e, Math.atan2(-cx, -cz)); return; }
    e.engaged = sees && !ducks && this.inView(e.x, e.z, 0.97); snipe(this, e);
  }

  shelterBy(e, type) { const a = e.hull ?? e.yaw; this.cover.add({ q: 1, b: { x: e.x, z: e.z, c: Math.cos(a), s: Math.sin(a), hw: type === 'armour' ? 1.9 : 1.2, hd: type === 'armour' ? 3.4 : 2.5 } }); }
  // Shot to a standstill. It no longer fights, but whoever is still able to gets out and does.
  breakDown(e, weapon, who = 0) {
    this.stats.kills[e.type]++; if (this.T.weapons[weapon]) this.stats[who ? 'mateKills' : 'playerKills']++;
    const h = this.hulk(e), n = this.rng.int(...this.T.enemies[e.type].hulk.crew), as = this.roles(n); as.forEach((a, i) => this.pending.push({ at: this.time + 0.9 + i * 0.5, car: h, as: { ...a, plan: null } }));
    this.emit('broke', { x: e.x, z: e.z, yaw: h.hull, id: e.id, weapon, who, crew: n, h }); if (e.boss) caught(this, e, false);
  }
  hulk(e) { const hp = this.T.enemies.soft.hulk.hp, h = { id: e.id, x: e.x, z: e.z, hull: e.hull ?? e.yaw, yaw: e.yaw, v: e.v ?? 0, bend: (e.id % 5 - 2) * 0.03, hp, full: hp, hitAt: -99, body: e }; this.hulks.push(h); return h; }
  // Broken-down cars roll on for a moment. The firing has to keep up, or they cool down again.
  rollHulks(dt) {
    for (const h of this.hulks) {
      if (h.v) { h.v = Math.sign(h.v) * Math.max(0, Math.abs(h.v) - 8 * dt); h.hull += h.bend * h.v * dt; const x = h.x + Math.sin(h.hull) * h.v * dt, z = h.z + Math.cos(h.hull) * h.v * dt; if (isBlocked(this.level, x, z, this.level.car)) h.v = 0; else { h.x = x; h.z = z; } }
      if (!h.v && !h.still) { h.still = true; this.shelterBy(h, 'soft'); }
      if (h.hp < h.full && this.time - h.hitAt > 0.6) h.hp = Math.min(h.full, h.hp + this.T.enemies.soft.hulk.cools * dt);
    }
  }
  hurtHulk(h, dmg, weapon, at, who = 0) {
    h.hp -= this.T.weapons[weapon]?.bullets ? dmg : h.full; h.hitAt = this.time; if (h.hp > 0) return; this.hulks = this.hulks.filter((o) => o !== h); this.pending = this.pending.filter((p) => p.car !== h); // nobody else gets out
    this.emit('kill', { kind: 'soft', x: h.x, z: h.z, yaw: h.hull, weapon, id: h.id, at, body: h.body, who, hulk: true });
  }
  // A cannon round that meets the ground nearly level bounces off, flatter and slower than it came. metal: off armour, at any angle.
  glance(s, metal = false) {
    const R = this.T.weapons.cannon.ricochet, p = s.to, r = 1.5, X = p.x - s.from.x, Y = p.y - s.from.y, Z = p.z - s.from.z, l = Math.hypot(X, Y, Z) || 1, nx = metal ? 0 : heightAt(p.x - r, p.z) - heightAt(p.x + r, p.z), nz = metal ? 0 : heightAt(p.x, p.z - r) - heightAt(p.x, p.z + r), n = Math.hypot(nx, 2 * r, nz), N = [nx / n, 2 * r / n, nz / n], into = -(X * N[0] + Y * N[1] + Z * N[2]) / l, angle = Math.asin(clamp(into, -1, 1)) * 180 / Math.PI;
    if (this.rng.next() > (metal ? 0.4 : R.chance * clamp01((R.from - angle) / (R.from - R.to)))) return false;
    const lift = into * (1 + this.rng.range(0.3, 0.85)), a = this.rng.range(-0.32, 0.32), dx = X / l + N[0] * lift, dz = Z / l + N[2] * lift, dir = { x: dx * Math.cos(a) + dz * Math.sin(a), y: Y / l + N[1] * lift, z: dz * Math.cos(a) - dx * Math.sin(a) };
    this.emit('glance', { x: p.x, y: p.y, z: p.z, dir, speed: this.rng.range(...R.speed), who: s.who, metal }); return true;
  }

  aimTargets() {
    const f = this.T.scale.figure;
    return [...this.enemies.filter((e) => this.inView(e.x, e.z)).map((e) => ({ x: e.x, y: heightAt(e.x, e.z) + this.T.enemies[e.type].height * f * 0.45, z: e.z })), ...this.works.map((e) => ({ x: e.x, y: heightAt(e.x, e.z) + this.T.works[e.type].up, z: e.z }))];
  }
  // First thing the ray meets: an enemy, a building or the ground.
  raycast(o, d, enemies = true) {
    let best = 700;
    if (d.y < -1e-4) {
      // The play area is cut out of the land like a piece of cake, so the first ground a ray can meet is where it comes in at the edge.
      let from = 0, to = Infinity; for (const [p, v, h] of [[o.x - this.center.x, d.x, this.half.x], [o.z - this.center.z, d.z, this.half.z]]) { if (Math.abs(v) < 1e-9) { if (Math.abs(p) > h) to = -1; continue; } const a = (-h - p) / v, b = (h - p) / v; from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b)); }
      let t = Math.max(0, (o.y - PEAK) / -d.y, from < to ? from : 0), prev = t;
      for (let k = 0; k < 200 && t < 700; k++) {
        if (o.y + d.y * t <= heightAt(o.x + d.x * t, o.z + d.z * t)) { let lo = prev, hi = t; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (o.y + d.y * m <= heightAt(o.x + d.x * m, o.z + d.z * m)) hi = m; else lo = m; } best = hi; break; }
        prev = t; t += 3;
      }
    }
    for (const b of this.level.buildings) {
      const wide = b.hw + b.hd; if (Math.abs(b.x - this.center.x) - wide > this.half.x || Math.abs(b.z - this.center.z) - wide > this.half.z) continue;
      const [ou, ov] = toLocal(b, o.x, o.z), bc = b.c ?? 1, bs = b.s ?? 0, du = d.x * bc - d.z * bs, dv = d.x * bs + d.z * bc;
      let near = 0, far = best;
      for (const [p, v, lo, hi] of [[ou, du, -b.hw, b.hw], [o.y, d.y, b.y0, b.y1], [ov, dv, -b.hd, b.hd]]) {
        if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) { far = -1; break; } continue; }
        const a = (lo - p) / v, c = (hi - p) / v; near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c)); if (near > far) break;
      }
      // Ignore the part of a building that is cut away by the edge of the play area.
      if (near <= far && near < best && this.inView(o.x + d.x * near, o.z + d.z * near)) best = near;
    }
    const f = this.T.scale.figure;
    if (enemies) for (const e of this.hulks.length ? [...this.enemies, ...this.hulks] : this.enemies) {
      if (!this.inView(e.x, e.z)) continue; const E = this.T.enemies[e.type ?? 'soft'], r = E.radius * f;
      const ox = e.x - o.x, oy = heightAt(e.x, e.z) + E.height * f * 0.45 - o.y, oz = e.z - o.z, along = ox * d.x + oy * d.y + oz * d.z, miss = ox * ox + oy * oy + oz * oz - along * along;
      if (along > 0 && miss < r * r) best = Math.min(best, along - Math.sqrt(r * r - miss) * 0.3);
    }
    if (enemies) for (const e of this.works) { const { radius: r, up } = this.T.works[e.type], ox = e.x - o.x, oy = heightAt(e.x, e.z) + up - o.y, oz = e.z - o.z, along = ox * d.x + oy * d.y + oz * d.z, miss = ox * ox + oy * oy + oz * oz - along * along; if (along > 0 && miss < r * r) best = Math.min(best, along - Math.sqrt(r * r - miss) * 0.3); }
    return { x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best };
  }
  // Can the gunship see this enemy, or is a building in the way?
  visible(o, e) {
    const ty = heightAt(e.x, e.z) + 2.5, dx = e.x - o.x, dy = ty - o.y, dz = e.z - o.z, l = Math.hypot(dx, dy, dz), p = this.raycast(o, { x: dx / l, y: dy / l, z: dz / l }, false);
    return Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) > l - 4;
  }
  player(input, dt) {
    for (const k in this.weapons) {
      const w = this.weapons[k], W = this.T.weapons[k];
      w.cool = Math.max(-dt, w.cool - dt); // what is left over counts towards the next shot, or the rhythm drifts
      if (W.heatPerShot) { w.heat = Math.max(0, w.heat - W.cool * dt); if (w.locked && w.heat < W.unlock) w.locked = false; }
      if (w.reload > 0 && (w.reload -= dt) <= 0) { const none = w.ammo <= 0; w.ammo = W.series ? w.ammo + 1 : W.mag; w.reload = w.ammo < W.mag ? w.reload + W.reload : 0; if (none) this.emit('ready', { weapon: k }); }
      if (k !== input?.weapon) w.loaded = w.charge = 0; // put away with rockets loaded: they stay on board
    }
    this.aimPoint = null;
    if (!input?.dir) return;
    const o = input.origin, dir = this.aimer.process(o, input.dir, dt, this.aimTargets(), input.zoom ?? this.T.view.zoom, this.T.weapons[input.weapon].assist);
    this.aimPoint = this.raycast(o, dir);
    const key = input.weapon, W = this.T.weapons[key], w = this.weapons[key];
    if (W.charge) return this.salvo(!!input.trigger, key, o, dt);
    if (!input.trigger) { this.trigger = false; return; }
    const pressed = !this.trigger; this.trigger = true; if (pressed) w.cool = Math.max(0, w.cool);
    if (w.cool > 1e-6 || w.locked || (W.series ? w.ammo <= 0 : w.reload > 0)) { if (pressed && w.cool <= 0) this.emit('dry', { weapon: key }); return; }
    if (W.single && !pressed) return; // one missile per press; holding Fire keeps the other two going
    w.cool = Math.max(0, w.cool + W.interval); this.stats.shots[key]++;
    if (W.heatPerShot) { w.heat += W.heatPerShot; if (w.heat >= 1) { w.heat = 1; w.locked = true; this.emit('overheat'); } }
    if (W.mag) { w.ammo--; if (W.series ? w.reload <= 0 : w.ammo <= 0) w.reload = W.reload; }
    const a = this.aimPoint, sp = W.spread;
    const to = { x: a.x + this.rng.gauss() * sp, y: a.y + (W.burst?.up ?? 0), z: a.z + this.rng.gauss() * sp };
    this.launch(key, this.muzzle(o, a), to, this.nearAim(a, W));
  }
  muzzle(o, a) { return { x: o.x + (a.x - o.x) * 0.08, y: o.y + (a.y - o.y) * 0.08 - 2, z: o.z + (a.z - o.z) * 0.08 }; }
  // Holding Fire loads one rocket after another. Letting go fires them all at once, spread around the crosshair.
  salvo(on, key, o, dt) {
    const w = this.weapons[key], W = this.T.weapons[key], pressed = on && !this.trigger; this.trigger = on;
    if (on) {
      if (!w.ammo) { if (pressed) this.emit('dry', { weapon: key }); return; }
      w.charge -= dt; if (w.loaded < w.ammo && w.charge <= 0) { w.loaded++; w.charge = W.charge; this.emit('loaded', { n: w.loaded }); } return;
    }
    const n = w.loaded, a = this.aimPoint, r = this.fan(W, n), up = Math.max(0, a.y - heightAt(a.x, a.z)), at = this.rng.range(0, Math.PI * 2); w.loaded = w.charge = 0; if (!n) return;
    w.ammo -= n; if (w.reload <= 0) w.reload = W.reload; this.stats.shots[key] += n; this.volley = n;
    for (let i = 0; i < n; i++) { const t = at + i / n * Math.PI * 2, x = a.x + Math.sin(t) * r + this.rng.gauss() * W.spread, z = a.z + Math.cos(t) * r + this.rng.gauss() * W.spread, to = { x, y: heightAt(x, z) + up, z }; this.launch(key, this.muzzle(o, a), to, this.nearAim(to, W)); }
    this.volley = 1;
  }
  // How far from the crosshair each of n rockets lands.
  fan(W, n) { return n < 2 ? 0 : W.fan * (0.4 + 0.6 * (n - 1) / (W.mag - 1)); }
  // How far from the crosshair this weapon does harm.
  reach(key) { const W = this.T.weapons[key]; return W.burst ? W.burst.radius : W.charge ? W.splash + this.fan(W, this.weapons[key].loaded) : Math.max(W.splash, W.fire?.radius ?? 0); }
  // Roughly the circle its rounds end up in or hurt, for the mark on the ground. Guns and darts do little beyond the spot they hit, so for them it is where the rounds land.
  footprint(key) { const W = this.T.weapons[key]; return W.bullets && !W.burst ? W.splash + W.spread * 2 : this.reach(key); }
  // Puts a round in the air. who: which gunship fired it.
  launch(weapon, from, to, target, who = 0) {
    const W = this.T.weapons[weapon], s = { id: this.nextId++, weapon, from, pos: { ...from }, to, speed: this.opt.shots === 'real' ? W.realSpeed : W.speed, age: 0, travelled: 0, target, who };
    this.shots.push(s); this.emit('fire', { weapon, who, s, arm: W.id, every: W.interval, of: this.volley ?? 1 }); return s;
  }
  // A round fired on the other phone. late: seconds it has already been flying there.
  order({ weapon, from, to, target, late = 0 }) {
    if (this.outcome) return; const s = this.launch(weapon, from, to, target, 1);
    for (let t = DT; t < late; t += DT) if (!this.fly(s, DT)) { this.shots = this.shots.filter((o) => o !== s); return; }
  }
  // The enemy a round will lean towards: the closest one to the aim point that this weapon can hurt.
  nearAim(a, W) {
    let best = null, score = W.homing.radius;
    for (const e of this.works.length ? [...this.enemies, ...this.works] : this.enemies) {
      if (e.hp <= 0 || !W.vs[e.hard ? 'hard' : e.type] || !this.inView(e.x, e.z)) continue;
      const r = Math.hypot(e.x - a.x, e.z - a.z); if (r > W.homing.radius) continue;
      const v = r * (W.homing.vehiclesFirst && e.type !== 'soldier' ? 0.3 : 1); if (v < score) { score = v; best = e; }
    }
    return best;
  }
  home(s, W, dt) {
    const e = s.target; if (!e || e.hp <= 0) return;
    const x = e.x - s.to.x, y = heightAt(e.x, e.z) - s.to.y, z = e.z - s.to.z, d = Math.hypot(x, z), k = Math.min(1, (W.homing.rate + (e.type === 'bike' ? e.v * this.T.enemies.bike.follow : 0)) * dt / (d || 1)); // nobody can lead a target that fast on a phone
    s.to.x += x * k; s.to.y += y * k; s.to.z += z * k;
  }
  // Laser guided: it goes for whatever the crosshair is on now, so it can be moved to another target on the way.
  chase(s, W, dt) { const a = this.aimPoint; if (!a) return; const x = a.x - s.to.x, y = a.y - s.to.y, z = a.z - s.to.z, k = Math.min(1, W.steer * dt / (Math.hypot(x, y, z) || 1)); s.to.x += x * k; s.to.y += y * k; s.to.z += z * k; }
  flyShots(dt) {
    this.shots = this.shots.filter((s) => this.fly(s, dt));
  }
  // Moves one round. False once it has landed.
  fly(s, dt) {
    s.age += dt;
    const W = this.T.weapons[s.weapon]; if (W.steer) this.chase(s, W, dt); else this.home(s, W, dt);
    const dx = s.to.x - s.pos.x, dy = s.to.y - s.pos.y, dz = s.to.z - s.pos.z, d = Math.hypot(dx, dy, dz);
    const step = s.speed * dt * (W.motor && this.opt.shots !== 'real' ? Math.min(1, W.motor + s.age) : 1);
    s.dir = { x: dx / (d || 1), y: dy / (d || 1), z: dz / (d || 1) };
    if (d <= step || s.age > 6) { this.impact(s); return false; }
    s.pos.x += s.dir.x * step; s.pos.y += s.dir.y * step; s.pos.z += s.dir.z * step; return true;
  }
  impact(s) {
    const p = s.to, W = this.T.weapons[s.weapon];
    if (!this.inView(p.x, p.z)) return; // nothing exists for the player beyond the play area
    if (W.burst) return this.airburst(s, W);
    this.emit('impact', { x: p.x, y: p.y, z: p.z, weapon: s.weapon, who: s.who, arm: W.id }); this.nearRadar(p, 6, s.weapon !== 'cannon'); if (this.level.hot) this.spark(s.weapon, p, s.who);
    const { hit, useless, metal } = this.strike(p, W, s.weapon, s.who); this.scare(p, W.splash + 8); if (W.fire && p.y < heightAt(p.x, p.z) + 3) this.ignite(p, W.fire, s);
    if (W.bullets && metal) this.emit('clang', { x: p.x, y: p.y, z: p.z, arm: W.id });
    if (s.weapon === 'cannon' && !hit && (useless || Math.abs(p.y - heightAt(p.x, p.z)) < 0.8)) this.glance(s, useless);
    if (hit) { this.stats.hits[s.weapon]++; this.emit('hit', { weapon: s.weapon, who: s.who }); } else if (useless) this.emit('ricochet', { who: s.who });
  }
  // The radar has to stay whole until the part is out. After that it is fair game.
  nearRadar(p, r, blast) { if (this.level.rescue && this.taken) return; if (Math.hypot(p.x - OBJECTIVE.x, p.z - OBJECTIVE.z) >= r) return; if (this.taken) { if (blast) this.blowRadar(); } else if (this.time > (this.warnAt ?? 0)) { this.warnAt = this.time + 20; this.emit('careful'); } }
  // How much harm our own weapons do to our own men.
  // At the wall the squad has asked for fire close by, and keeps down.
  get ownFire() { return this.opt.friendly === 'off' ? 0 : this.opt.friendly === 'full' ? 1 : this.T.squad.friendlyFire * (this.works.length ? this.T.squad.keepDown : 1); }
  // Does what one round does to everyone near it.
  strike(p, W, weapon, who) {
    let hit = false, useless = false, metal = false; const f = this.T.scale.figure, ff = this.ownFire;
    for (const h of [...this.hulks]) { const r = Math.max(0, Math.hypot(h.x - p.x, h.z - p.z) - this.T.enemies.soft.radius * f); if (r <= W.splash) { hit = metal = true; this.hurtHulk(h, W.damage * W.vs.soft * (1 - (r / W.splash) * 0.6), weapon, { x: p.x, z: p.z }, who); } }
    if (!W.burst) for (const e of this.works) { const r = Math.hypot(off(e, p.x, p.z), Math.max(0, p.y - heightAt(e.x, e.z) - 6)); if (r > W.splash) continue; hit = true; this.hurtWork(e, W.damage * W.vs.hard * (1 - (r / W.splash) * 0.6)); }
    if (this.parked.length && knockOver(this, p, W.splash + this.T.enemies.bike.radius * f, weapon, who)) metal = true;
    for (const e of this.enemies) {
      const r = Math.max(0, Math.hypot(e.x - p.x, e.z - p.z, Math.max(0, p.y - heightAt(e.x, e.z) - 4)) - this.T.enemies[e.type].radius * f);
      if (r > W.splash) continue;
      const dmg = W.damage * W.vs[e.type] * (1 - (r / W.splash) * 0.6);
      if (dmg > 0) { hit = true; metal ||= e.type !== 'soldier'; this.hurtEnemy(e, dmg, weapon, { x: p.x, z: p.z }, who); } else useless = true;
    }
    if (ff) for (const m of this.squad) {
      const r = Math.hypot(m.x - p.x, m.z - p.z, Math.max(0, p.y - heightAt(m.x, m.z) - 3));
      if (m.alive && !m.aboard && r < W.splash) { this.stats.friendlyHits++; this.hurtSquad(m, Math.min(W.damage, 120) * ff * (1 - (r / W.splash) * 0.6)); this.emit('friendly', { who }); }
    }
    if (ff) for (const p2 of this.freed) { const r = Math.hypot(p2.x - p.x, p2.z - p.z, Math.max(0, p.y - heightAt(p2.x, p2.z) - 3)); if (p2.alive && !p2.aboard && r < W.splash) { this.stats.friendlyHits++; this.hurtPrisoner(p2, Math.min(W.damage, 120) * ff * (1 - (r / W.splash) * 0.6)); this.emit('friendly', { who }); } }
    return { hit, useless, metal };
  }
  // The compound's wall. progress: how much of it is gone.
  hurtWork(e, dmg) {
    if (e.hp <= 0) return; const W = this.T.works[e.type]; e.hp -= dmg; e.hitAt = this.time; this.progress = clamp01(1 - e.hp / W.hp);
    if (e.hp <= 0) { this.works = []; open(this); }
  }
  // Anyone on foot who survives a near miss runs from it.
  scare(p, far) {
    let ran = false;
    for (const e of this.enemies) if (e.type === 'soldier' && e.hp > 0) {
      const ax = e.x - p.x, az = e.z - p.z, r = Math.hypot(ax, az);
      if (r < far && this.time > e.panic && this.rng.next() < 0.6) { const a = Math.atan2(ax, az) + this.rng.range(-0.9, 0.9); e.fleeX = Math.sin(a); e.fleeZ = Math.cos(a); e.panic = this.time + this.rng.range(0.8, 1.8); ran = true; }
    }
    for (const e of this.enemies) if (e.type === 'bike' && Math.hypot(e.x - p.x, e.z - p.z) < far + 4 && this.time > (e.swerve ?? 0) + 0.6) { e.swerve = this.time + 0.7; e.way *= -1; } // riders swerve
    if (ran) this.emit('panic', { x: p.x, z: p.z });
  }
  // ---------- Airburst ----------
  // One charge throws all its rounds down at once, spread evenly over the circle. Each one counts by itself.
  airburst(s, W) {
    const { x, y, z } = s.to, B = W.burst, points = []; let hit = false; this.nearRadar(s.to, 6 + B.radius / 2, true);
    for (let i = 0; i < B.rounds; i++) { const a = this.rng.range(0, Math.PI * 2), d = Math.sqrt(this.rng.next()) * B.radius, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (!this.inView(px, pz)) continue; const p = { x: px, y: heightAt(px, pz), z: pz }; points.push(p); if (this.strike(p, W, s.weapon, s.who).hit) hit = true; }
    for (const e of this.works) if (off(e, x, z) < B.radius / 2) { hit = true; this.hurtWork(e, W.damage * W.vs.hard * 12); } // however many of them happen to land on it
    this.emit('burst', { x, y, z, who: s.who, radius: B.radius, points }); this.scare(s.to, B.radius + 8); if (hit) { this.stats.hits[s.weapon]++; this.emit('hit', { weapon: s.weapon, who: s.who }); }
  }
  // ---------- Fire on the ground ----------
  // b: its footprint, so that the squad walks round it as it does round a building.
  ignite(p, F, s) {
    if (p.z > coastAt(p.x) - 2) return; // the sea does not burn
    const f = { b: { x: p.x, z: p.z, hw: F.radius, hd: F.radius, c: 1, s: 0 }, until: this.time + F.life, next: this.time + 0.25, F, weapon: s.weapon, who: s.who, burnt: new Set(), dares: {} }; this.fires.push(f); this.emit('ignite', { x: p.x, z: p.z, r: F.radius, life: F.life });
    const L = this.level; for (let x = -F.radius; x <= F.radius; x += 1) for (let z = -F.radius; z <= F.radius; z += 1) if (Math.hypot(x, z) <= F.radius) { const c = L.cropCell(p.x + x, p.z + z); if (c >= 0) L.crops[c] = 0; }
  }
  // Four times a second everyone in a fire is burnt, and whoever is on foot runs out of it.
  flames() {
    if (!this.fires.length) return; this.fires = this.fires.filter((f) => f.until > this.time); const ff = this.ownFire;
    for (const f of this.fires) {
      if (this.time < f.next) continue; f.next += 0.25; const { x, z, hw: r } = f.b, D = f.F.damage;
      for (const e of [...this.enemies]) { const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz) || 1, burn = D[e.type] ?? (e.type === 'bike' ? D.soldier : 0); if (d > r || !burn || e.hp <= 0) continue; if (e.type === 'soldier') { e.fleeX = dx / d; e.fleeZ = dz / d; e.panic = this.time + 0.7; } this.hurtEnemy(e, burn * 0.25, f.weapon, null, f.who); }
      if (ff) for (const p of this.freed) if (p.alive && !p.aboard && Math.hypot(p.x - x, p.z - z) < r) this.hurtPrisoner(p, D.soldier * 0.25 * ff);
      if (ff) for (const m of this.squad) if (m.alive && !m.aboard && Math.hypot(m.x - x, m.z - z) < r) { if (!f.burnt.has(m.id)) { f.burnt.add(m.id); this.stats.friendlyHits++; this.emit('friendly', { who: f.who }); } this.hurtSquad(m, D.soldier * 0.25 * ff); }
    }
  }
  // Nobody walks into a fire. Soldiers go round it; a driver stops in front of it, and only drives through after losing patience.
  shy(e, vx, vz, speed) {
    const l = Math.hypot(vx, vz) || 1, ux = vx / l, uz = vz / l, foot = e.type === 'soldier';
    for (const f of this.fires) {
      const dx = e.x - f.b.x, dz = e.z - f.b.z, d = Math.hypot(dx, dz) || 1, t = clamp(-(dx * ux + dz * uz), 0, foot ? 3 : 9); if (d < f.b.hw || Math.hypot(dx + ux * t, dz + uz * t) > f.b.hw + (foot ? 0.8 : 1.5)) continue;
      if (foot) { const w = (dz * ux - dx * uz) / d, way = Math.abs(w) < 0.05 ? (e.id % 2 ? 1 : -1) : Math.sign(w); return [dz / d * way + dx / d * 0.35, -dx / d * way + dz / d * 0.35, speed]; }
      if (this.time < (f.dares[e.id] ??= this.time + this.rng.range(...f.F.dare))) return [vx, vz, 0];
    }
    return [vx, vz, speed];
  }
}
export const halfExtents = (sizeX, sizeZ, mode, S) => {
  const metres = mode === 'more' ? S.metresPerMetre : S.span / Math.max(sizeX, sizeZ);
  return { metresPerMetre: metres, half: { x: (sizeX / 2) * metres, z: (sizeZ / 2) * metres } };
};
