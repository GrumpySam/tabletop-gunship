// The phone that joined. Shows the mission the other phone is running, a moment behind it, while its own weapons
// react at once: rounds fly here straight away, and the other phone decides what they hit.
import { Sim, DT } from '../sim/sim.js';
import { OBJECTIVE, heightAt } from '../sim/level.js';
import { bring, open, settle } from '../sim/rocks.js';
import { stand } from '../sim/works.js';
import { press, relax } from '../sim/snipers.js';
import { Out, In, Sure, Heard, NEWS, ORDERS } from './pack.js';
import { PHASES, STAGES, ROCKS, ROCK, TYPES, GUNS, KILLERS, LOBS, PLAIN, SHOOTERS, SHOT, KILL, CRUSH, DOWN, TRACER, LOB, RPG, INCOMING, CONTACT, WORD, SHELL, BROKE, PARKED, GOAL, GOALS, WHYS, CRAFT, FLIGHT } from './feed.js';
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const KEEP = 40, OVER = 0.25, QUIET = 1.5; // updates kept; seconds of guessing ahead when none arrive; seconds without any before the guns wait

export class Mirror extends Sim {
  constructor({ join = 0, now = () => performance.now() / 1000, ...rest }) {
    super({ ...rest, crew: 2 }); this.me = 1; this.join = join; this.now = now; this.snaps = []; this.due = []; this.heard = new Heard(); this.sure = new Sure();
    this.bodies = new Map(); this.gone = new Set(); this.late = []; this.eye = null; this.lastAt = null; this.gaps = { longest: 0, count: 0, from: 0 }; this.held = false; this.delay = 0.2;
  }
  get ready() { return this.snaps.length > 0; }
  // Seconds since anything arrived.
  get silence() { return this.lastAt === null ? 0 : this.now() - this.lastAt; }

  // ---------- Coming in ----------
  take(bytes) {
    try {
      const r = new In(bytes); if (r.u8() !== NEWS || r.u8() !== (this.join & 255)) return false;
      const tick = r.u16(); this.sure.heard(r.u16()); const s = this.read(r, tick), events = [];
      this.heard.read(r, (q) => events.push(this.event(q))); for (let n = r.u8(); n > 0; n--) events.push(this.event(new In(r.raw(r.u8()))));
      this.arrived(s); for (const e of events) if (e) (e.kind === KILL || e.kind === BROKE) && e.who === this.me ? this.act(e) : this.due.push(e); // what this player hit should not wait
      return true;
    } catch { return false; }
  }
  read(r, tick) {
    const s = { t: tick / 60 }; [s.paused, s.contact, s.bound, s.detonated, s.visible, s.taken, s.finale, s.own] = r.bits(); s.phase = PHASES[r.u8()]; s.phaseTime = r.u16() / 60; s.stage = STAGES[r.u8()] ?? null; s.progress = r.u8() / 255; s.leg = r.u8(); s.c = [r.pos(), r.pos()];
    s.craft = CRAFT[r.u8()]; s.tr = [r.pos(), r.pos(), r.pos()]; s.yaw = r.turn(); s.v = r.i16() / 100; s.turn = r.i16() / 1000; s.guns = Array.from({ length: r.u8() }, () => r.face());
    s.squad = this.squad.map(() => { const b = r.bits(); return { b, ...(!b[1] && { x: r.pos(), z: r.pos(), yaw: r.face(), hp: r.u8() }) }; });
    s.freed = !this.level.rescue ? [] : Array.from({ length: r.u8() }, () => { const b = r.bits(); return { b, ...(!b[1] && { x: r.pos(), z: r.pos(), yaw: r.face() }) }; });
    if (this.flight) s.flight = { state: FLIGHT[r.u8()], left: r.u16() / 10, at: [r.pos(), r.pos(), r.pos()], yaw: r.turn(), boss: r.u16() };
    s.cars = this.level.evac || this.level.exfil.kind === 'convoy' ? Array.from({ length: r.u8() }, () => ({ state: r.u8() ? 'gone' : 'go', x: r.pos(), z: r.pos(), yaw: r.turn(), v: r.i16() / 100 })) : [];
    if (s.own) s.own = { eye: { x: r.pos(), y: r.pos(), z: r.pos() }, x: r.pos(), z: r.pos(), weapon: GUNS[r.u8()] ?? 'cannon' };
    s.kills = [r.u8(), r.u8()]; s.friendly = r.u8(); s.enemies = new Map();
    for (let n = r.u8(); n > 0; n--) { const id = r.u16(), b = r.u8(), e = { type: TYPES[b & 3] ?? 'soldier', moving: !!(b & 4), engaged: !!(b & 8), fleeing: !!(b & 16), seen: !!(b & 32), dazed: !!(b & 128), x: r.pos(), z: r.pos(), yaw: r.face() }; if (b & 64) e.hull = r.turn(); s.enemies.set(id, e); }
    return s;
  }
  // Works out how far behind to run: long enough that the next update has nearly always arrived when it is needed.
  arrived(s) {
    const now = this.now(), last = this.snaps.at(-1); if (this.lastAt !== null && !this.held) { const gap = now - this.lastAt; this.gaps.longest = Math.max(this.gaps.longest, gap); this.gaps.count++; } this.lastAt = now; this.gaps.from ||= now;
    const was = this.held; this.held = s.paused; if (was && !s.paused) this.late = []; if (last && s.t <= last.t) return;
    this.snaps.push(s); if (this.snaps.length > KEEP) this.snaps.shift(); if (s.paused) return;
    this.late.push({ off: now - s.t, step: last ? Math.min(0.3, s.t - last.t) : 0.1 }); if (this.late.length > 30) this.late.shift();
    const by = (k) => this.late.map((o) => o[k]).sort((a, b) => a - b), off = by('off'), step = by('step'), q = (a, f) => a[Math.min(a.length - 1, Math.floor(a.length * f))];
    this.base = off[0]; this.delay = clamp(q(step, 0.5) + q(off, 0.9) - off[0] + 0.03, 0.08, 0.5);
  }

  // ---------- Showing it ----------
  step(input) {
    if (this.outcome || !this.ready) return; this.clock(); this.pose(); this.happen(); settle(this); relax(this);
    this.flyShells(); this.rollHulks(DT); this.flyRpgs(DT); this.flyLobs(); this.eye = input?.origin ? { ...input.origin } : null; this.weapon = input?.weapon;
    this.player(input && this.silence > QUIET ? { ...input, trigger: false } : input, DT); this.flyShots(DT);
  }
  // Runs a little fast or slow to stay the right distance behind, and jumps only when far out.
  clock() {
    const last = this.snaps.at(-1).t; if (!this.begun) { this.begun = true; this.time = Math.max(0, last - this.delay); return; }
    const want = Math.min(last + OVER, this.now() - this.base - this.delay), off = want - this.time;
    if (off > 2.5 || off < -2.5) { this.time = want; return; }
    this.time = Math.min(last + OVER, Math.max(this.time, this.time + DT * (1 + clamp(off * 1.5, -0.5, off > 0.5 ? 1.5 : 0.35))));
  }
  pose() {
    const t = this.time; while (this.snaps.length > 2 && this.snaps[1].t <= t) this.snaps.shift();
    const a = this.snaps[0], b = this.snaps[1] ?? a, k = b === a ? 0 : clamp((t - a.t) / (b.t - a.t), 0, 1 + OVER / (b.t - a.t)), now = k >= 1 ? b : a;
    const mix = (p, q) => p + (q - p) * k, go = (o, p, q) => { if (!q || Math.abs(p.x - q.x) + Math.abs(p.z - q.z) > 25) q = p; o.x = mix(p.x, q.x); o.z = mix(p.z, q.z); o.yaw = turn(p.yaw, q.yaw, Math.min(1, k)); };
    this.contact = now.contact; this.bound = now.bound ? {} : null; this.leg = now.leg; this.detonated = now.detonated; this.taken = now.taken; this.finale = now.finale ? this.finale ?? {} : null; this.mate = now.own || null;
    if (now.phase !== this.phase) this.turnTo(now.phase); this.phaseTime = now.phaseTime + Math.max(0, t - now.t); this.stage = now.stage; this.progress = now.phase === 'breach' || now.phase === 'load' ? now.progress : clamp(this.phaseTime / (this.level.take ?? this.T.mission.take), 0, 1); for (const r of this.rigs.values()) if (!r.fuse) r.done = this.rigged(r) ? r.done + DT : 0;
    { const e = stand(this); if (e) { const hp = this.T.works[e.type].hp * (1 - this.progress); if (hp < e.hp - 1) e.hitAt = this.time; e.hp = Math.max(1, hp); } }
    this.center.x = mix(a.c[0], b.c[0]); this.center.z = mix(a.c[1], b.c[1]); Object.assign(this.stats, { playerKills: now.kills[0], mateKills: now.kills[1], friendlyHits: now.friendly });
    const tr = this.transport; tr.visible = now.visible; if (tr.kind !== now.craft) tr.kind = now.craft; const jump = a.craft !== b.craft || Math.hypot(a.tr[0] - b.tr[0], a.tr[2] - b.tr[2]) > 25; [tr.x, tr.y, tr.z] = a.tr.map((p, i) => jump ? now.tr[i] : mix(p, b.tr[i])); tr.yaw = jump ? now.yaw : turn(a.yaw, b.yaw, k); tr.v = now.v; tr.turn = now.turn;
    if (tr.guns.length !== now.guns.length) tr.guns = now.guns.length ? this.mounts(now.craft).slice(0, now.guns.length) : []; tr.guns.forEach((g, i) => { g.yaw = now.guns[i]; });
    this.squad.forEach((m, i) => {
      const p = a.squad[i], q = b.squad[i], n = now.squad[i], [alive, aboard, moving, planting, target, post, held, big] = n.b; m.alive = alive && !m.dead; Object.assign(m, { aboard, moving, planting, target: target ? 1 : 0, post: post ? { q: held ? 1 : 0, by: { big } } : null });
      if (aboard) { m.x = tr.x; m.z = tr.z; } else { go(m, p.b[1] ? q : p, q.b[1] ? p : q); m.hp = n.hp; }
    });
    now.freed.forEach((n, i) => { const p = a.freed[i] ?? n, q = b.freed[i] ?? n, m = this.freed[i] ??= { id: 90 + i, hp: 100, unarmed: true, alive: true, x: n.x, z: n.z, yaw: n.yaw }, [alive, aboard, moving, hidden, crouch] = n.b; m.alive = alive && !m.dead; Object.assign(m, { aboard, moving, hidden, crouch }); if (aboard) { m.x = tr.x; m.z = tr.z; } else go(m, p.b[1] ? n : p, q.b[1] ? n : q); });
    this.enemies = []; for (const id of new Set([...a.enemies.keys(), ...b.enemies.keys()])) {
      if (this.gone.has(id)) continue; const p = a.enemies.get(id), q = b.enemies.get(id), n = now.enemies.get(id) ?? p ?? q; if (k >= 1 && !q) continue; let e = this.bodies.get(id); if (!e) this.bodies.set(id, e = { id, type: n.type, hp: this.T.enemies[n.type].hp, sees: true, panic: 0, ...(n.type === 'soldier' && !n.dazed && this.seat(n, a, b)) });
      go(e, p ?? q, q ?? p); Object.assign(e, { moving: n.moving, engaged: n.engaged, fleeing: n.fleeing, seen: n.seen, dazed: n.dazed }); if (n.hull !== undefined) e.hull = turn((p ?? q).hull ?? n.hull, (q ?? p).hull ?? n.hull, Math.min(1, k)); this.enemies.push(e);
    }
    if (now.flight) { const f = this.flight, p = f.plane, [A, B] = [a.flight, b.flight]; f.state = now.flight.state; f.left = mix(A.left, B.left); [p.x, p.y, p.z] = A.at.map((q, i) => mix(q, B.at[i])); p.yaw = turn(A.yaw, B.yaw, Math.min(1, k)); this.boss = this.enemies.find((e) => e.id === now.flight.boss) ?? null; }
    this.cars = now.cars.map((n, i) => { const c = { ...n }, p = a.cars[i], q = b.cars[i]; if (p && q) go(c, p, q); return c; });
    if (this.bodies.size > 200) for (const [id] of this.bodies) if (!a.enemies.has(id) && !b.enemies.has(id)) this.bodies.delete(id);
  }
  // Somebody who turns up where a motorbike was a moment ago has just got off it. seat: 0 steered, 1 sat behind.
  seat(n, a, b) { for (const s of [a, b]) for (const e of s.enemies.values()) if (e.type === 'bike' && Math.hypot(e.x - n.x, e.z - n.z) < 3) return { seat: (n.x - e.x) * Math.cos(e.hull ?? 0) - (n.z - e.z) * Math.sin(e.hull ?? 0) > 0 ? 1 : 0 }; return null; }
  // Somebody kneeling where the charge goes is setting it.
  rigged(r) { const e = r.at && this.enemies.find((o) => o.type === 'soldier' && Math.hypot(o.x - r.at[0], o.z - r.at[1]) < 1.6); for (const o of this.enemies) if (o.planting && o !== e) o.planting = false; if (e) e.planting = !e.moving; return !!e; }
  turnTo(phase) { this.phase = phase; this.path = phase === 'move1' ? [this.level.insert.to, ...this.level.route1] : phase === 'move2' ? this.through ? this.level.breach.path : this.level.route2 : phase === 'breach' && this.fell.has(0) ? this.level.breach.path : this.path; this.emit('phase', { phase }); }

  // ---------- What happened ----------
  event(r) {
    const kind = r.u8(), e = { kind, t: r.u16() / 60 };
    if (kind === SHOT) return { ...e, weapon: GUNS[r.u8()], to: { x: r.pos(), y: r.pos(), z: r.pos() }, id: r.u16() };
    if (kind === KILL) { Object.assign(e, { id: r.u16(), type: TYPES[r.u8()], weapon: KILLERS[r.u8()] ?? null }); const f = r.u8(); Object.assign(e, { who: f & 1, hulk: !!(f & 4), x: r.pos(), z: r.pos(), yaw: r.face() }); if (f & 2) e.at = [r.near(), r.near()]; return e; }
    if (kind === BROKE) { Object.assign(e, { id: r.u16(), x: r.pos(), z: r.pos(), hull: r.turn(), yaw: r.face(), v: r.i16() / 100, weapon: KILLERS[r.u8()] ?? null }); const f = r.u8(); return { ...e, who: f & 1, crew: f & 2 ? 1 : 0 }; }
    if (kind === CRUSH) return { ...e, prop: r.u16(), yaw: r.face(), by: TYPES[r.u8()] };
    if (kind === DOWN) return { ...e, id: r.u8() };
    if (kind === TRACER) return { ...e, as: SHOOTERS[r.u8()], id: r.u16(), x: r.pos(), z: r.pos() };
    if (kind === LOB) return { ...e, what: LOBS[r.u8()], by: r.u8(), x0: r.pos(), z0: r.pos(), x: r.pos(), z: r.pos(), time: r.u8() / 32 };
    if (kind === RPG) return { ...e, by: r.u8(), x: r.pos(), z: r.pos(), id: r.u16(), tx: r.pos(), tz: r.pos(), dx: r.near(), dz: r.near(), left: r.u8() };
    if (kind === SHELL) return { ...e, x: r.pos(), z: r.pos() };
    if (kind === INCOMING) return { ...e, x: r.pos(), z: r.pos() };
    if (kind === CONTACT) { Object.assign(e, { x: r.pos(), z: r.pos() }); const f = r.u8(); return { ...e, what: TYPES[f & 3], rim: !!(f & 4), n: f >> 3 }; }
    if (kind === PARKED) return { ...e, id: r.u16(), x: r.pos(), z: r.pos(), hull: r.turn() };
    if (kind === ROCK) { const f = r.u8(); return { ...e, what: ROCKS[f & 7], long: f > 7, id: r.u8() }; }
    if (kind === WORD) return { ...e, word: PLAIN[r.u8()], why: WHYS[r.u8()] };
    if (kind === GOAL) return { ...e, what: GOALS[r.u8()], x: r.pos(), z: r.pos(), n: r.u8() };
    return null;
  }
  happen() { if (!this.due.length) return; const now = this.due.filter((e) => e.t <= this.time); if (!now.length) return; this.due = this.due.filter((e) => e.t > this.time); now.sort((a, b) => a.t - b.t); for (const e of now) this.act(e, this.time - e.t > 1); }
  // stale: it came too late to be shown, but what it changed still counts.
  act(e, stale = false) {
    const ground = (x, z, up) => ({ x, y: heightAt(x, z) + up, z });
    if (e.kind === SHOT) { if (stale || !e.weapon || !this.mate) return; const o = this.mate.eye, a = e.to; this.launch(e.weapon, { x: o.x + (a.x - o.x) * 0.08, y: o.y + (a.y - o.y) * 0.08 - 2, z: o.z + (a.z - o.z) * 0.08 }, { ...a }, this.bodies.get(e.id) ?? null, 0); }
    if (e.kind === BROKE) {
      if (this.gone.has(e.id)) return; this.gone.add(e.id); const b = this.bodies.get(e.id); if (b) b.hp = 0; this.enemies = this.enemies.filter((o) => o.id !== e.id); const h = this.hulk({ ...e, look: b?.look, v: stale ? 0 : e.v });
      if (!stale) { this.stats.kills.soft++; this.emit('broke', { x: h.x, z: h.z, yaw: h.hull, id: e.id, weapon: e.weapon, who: e.who, crew: e.crew, h }); } return;
    }
    if (e.kind === PARKED) { this.gone.add(e.id); this.parked.push({ id: e.id, x: e.x, z: e.z, hull: e.hull }); return; }
    if (e.kind === KILL && e.hulk && e.type === 'bike') { const p = this.parked.find((o) => o.id === e.id); this.parked = this.parked.filter((o) => o !== p); if (p && !stale) this.emit('kill', { kind: 'bike', x: p.x, z: p.z, yaw: p.hull, weapon: e.weapon, id: e.id, at: e.at && { x: p.x + e.at[0], z: p.z + e.at[1] }, body: null, who: e.who, hulk: true }); return; }
    if (e.kind === KILL && e.hulk) { const h = this.hulks.find((o) => o.id === e.id); this.hulks = this.hulks.filter((o) => o !== h); if (h && !stale) this.emit('kill', { kind: e.type, x: h.x, z: h.z, yaw: h.hull, weapon: e.weapon, id: e.id, at: e.at && { x: h.x + e.at[0], z: h.z + e.at[1] }, body: h.body, who: e.who, hulk: true }); return; }
    if (e.kind === KILL) {
      if (this.gone.has(e.id)) return; this.gone.add(e.id); const b = this.bodies.get(e.id), shown = b && b.x !== undefined && Math.hypot(b.x - e.x, b.z - e.z) < 8, x = shown ? b.x : e.x, z = shown ? b.z : e.z; if (b) b.hp = 0; this.enemies = this.enemies.filter((o) => o.id !== e.id); if (stale) return;
      this.stats.kills[e.type]++; this.emit('kill', { kind: e.type, x, z, yaw: shown ? b.yaw : e.yaw, weapon: e.weapon, id: e.id, at: e.at && { x: x + e.at[0], z: z + e.at[1] }, body: b, who: e.who });
    }
    if (e.kind === CRUSH) { const p = this.level.props[e.prop]; if (!p || p.down) return; p.down = true; this.emit('crush', { p, kind: p.kind, x: p.x, z: p.z, yaw: e.yaw, by: e.by }); }
    if (e.kind === DOWN) { const m = this.squad[e.id] ?? this.freed.find((p) => p.id === e.id); if (!m) return; m.dead = true; m.alive = false; m.hp = 0; if (!stale) this.emit('down', { x: m.x, z: m.z, id: m.id }); }
    if (e.kind === ROCK) {
      if (e.what === 'fall') { this.rigs.delete(e.id); if (e.id < 2 && this.phase === 'breach') this.path = this.level.breach.path; return bring(this, e.id, stale || e.long); } if (e.what === 'breach') { open(this, stale || e.long); if (this.phase === 'move2') this.path = this.level.breach.path; return; }
      const [x, z] = this.level.falls[e.id]?.brow ?? [0, 0], r = this.rigs.get(e.id) ?? { done: 0, fuse: 0, at: [x, z] }; if (e.what === 'stopped') this.rigs.delete(e.id); else { if (e.what === 'lit') r.fuse = this.time + 3; this.rigs.set(e.id, r); } if (!stale && !e.long) this.emit(e.what, { id: e.id, x, z }); return;
    }
    if (e.kind === WORD) { if (e.word === 'won' || e.word === 'lost') { if (e.why) this.why = e.why; return this.finish(e.word); } if (!stale) this.emit(e.word, { x: OBJECTIVE.x, z: OBJECTIVE.z }); }
    if (stale) return;
    if (e.kind === GOAL) return void this.emit(e.what, { x: e.x, z: e.z, r: e.n, extra: e.n });
    if (e.kind === TRACER && e.as) {
      const [side, gun] = e.as, o = side === 'squad' ? this.squad[e.id] : side === 'door' ? this.transport.guns[e.id] : this.bodies.get(e.id); if (!o || (side !== 'door' && o.x === undefined)) return; let from;
      if (side === 'door') { const [x, z] = this.beside(o.left, o.front); from = { x, y: Math.max(0, heightAt(x, z)) + this.transport.y + o.up, z }; } else from = ground(o.x, o.z, side === 'squad' ? 1.8 : this.T.enemies[side].height * 1.4);
      if (gun === 'sniper' && !this.smoked(o, this.center)) press(this, o);
      this.emit('tracer', { from, to: ground(e.x, e.z, side === 'door' ? 0.5 : 1.4), side, gun: gun ?? (this.T.enemies[side]?.burst ? 'hmg' : undefined), id: e.id });
    }
    if (e.kind === SHELL) this.emit('impact', { ...ground(e.x, e.z, 0), weapon: 'shell' });
    if (e.kind === LOB) { const m = this.squad[e.by], p = { kind: e.what, x0: e.x0, z0: e.z0, x: e.x, z: e.z, y0: heightAt(e.x0, e.z0) + 2.6, y1: heightAt(e.x, e.z) + 0.2, at: e.t + (e.what === 'launcher' ? 0 : 0.35), time: e.time || 0.7, rise: 4.5 * e.time * e.time }; if (m && e.what !== 'launcher') m.throwAt = e.t; this.lobs.push(p); this.emit('lob', { kind: e.what, x: e.x0, z: e.z0 }); }
    if (e.kind === RPG) { const p = { pos: ground(e.x, e.z, 3), target: this.bodies.get(e.id) ?? { x: e.tx, z: e.tz }, dx: e.dx, dz: e.dz }; if (p.target.x === undefined) Object.assign(p.target, { x: e.tx, z: e.tz }); this.rpgs.push(p); this.rpgLeft = e.left; this.emit('rpg', { x: e.x, z: e.z, left: e.left }); }
    if (e.kind === INCOMING) { this.shells.push({ x: e.x, z: e.z, at: e.t + this.T.finale.mortar.warn }); this.emit('incoming', { x: e.x, z: e.z }); }
    if (e.kind === CONTACT) this.emit('contact', { x: e.x, z: e.z, kind: e.what, rim: e.rim, ...(e.what === 'bike' && { n: e.n }) });
  }
  // Damage is decided by the other phone. Here a near miss only makes them flinch.
  hurtEnemy(e, dmg, weapon, at) { if (at && e.hp > 0 && e.type === 'soldier' && !this.gone.has(e.id)) this.emit('struck', { x: e.x, z: e.z, id: e.id, at }); }
  spark() {}
  hurtHulk() {}
  hurtWork() {}
  blowRadar() {}
  hurtSquad() {}

  // ---------- Going out ----------
  launch(weapon, from, to, target, who = this.me) {
    if (who === this.me && this.eye) { const e = target && target.hp > 0 ? target : null, o = new Out(40).u8(GUNS.indexOf(weapon)).u16(e?.id ?? 0).u16(this.stamp()); o.pos(to.x, to.y, to.z).near(e ? to.x - e.x : 0, e ? to.z - e.z : 0); this.sure.add(o.done()); }
    return super.launch(weapon, from, to, target, who);
  }
  stamp() { return Math.floor(this.now() * 250) & 65535; }
  packet(now = this.now()) {
    const a = this.aimPoint, o = new Out().u8(ORDERS).u8(this.join & 255).u16(this.heard.upTo).u16(this.stamp()); if (a && this.eye) o.u8(1).pos(this.eye.x, this.eye.y, this.eye.z, a.x, a.z).u8(Math.max(0, GUNS.indexOf(this.weapon))); else o.u8(0);
    this.sure.write(o, now, 700); return o.done();
  }
}
