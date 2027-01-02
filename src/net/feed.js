// The phone that runs the mission. Sends the other phone what is happening and carries out the shots it fires.
import { Out, In, Sure, Heard, NEWS, ORDERS } from './pack.js';
export const PHASES = ['insert', 'move1', 'objective', 'move2', 'hold', 'board', 'leave', 'breach', 'load'], STAGES = [null, 'trap', 'fall', 'close', 'ask'], TYPES = ['soldier', 'soft', 'armour', 'bike'], GUNS = ['cannon', 'rockets', 'atgm'];
export const KILLERS = [null, ...GUNS, 'grenade', 'launcher'], LOBS = ['grenade', 'smoke', 'launcher'], PLAIN = ['taken', 'detonate', 'surround', 'rush', 'won', 'lost', 'trap', 'ask'];
export const SHOOTERS = [['squad', 'rifle'], ['squad', 'saw'], ['soldier', 'sniper'], ['soldier'], ['soft'], ['armour'], ['door', 'mini'], ['bike']];
export const SHOT = 1, KILL = 2, CRUSH = 3, DOWN = 4, TRACER = 5, LOB = 6, RPG = 7, INCOMING = 8, CONTACT = 9, WORD = 10, SHELL = 11, BROKE = 12, PARKED = 13, ROCK = 14, GOAL = 15; // ROCK: a charge on the rim, or rock that came down, or the hole in the wall
// What only some missions have: the leader's car and plane, places that burn, lorries driving off. WHYS: why the mission was lost.
export const GOALS = ['bosscar', 'bossout', 'bossaway', 'bossdead', 'rolling', 'close', 'inferno', 'driveoff'], WHYS = [null, 'plane', 'leader', 'blast', 'prisoners'], CRAFT = ['helicopter', 'boat', 'convoy'], FLIGHT = ['wait', 'roll'];
export const ROCKS = ['rig', 'stopped', 'lit', 'fall', 'breach'];
const ROOM = 520, LOOSE = 30, code = (list, x) => Math.max(0, list.indexOf(x)), at = (kind, when) => new Out(40).u8(kind).u16(Math.round(when * 60));
// A car that broke down, and how it was rolling at that moment.
const broken = (h, e, when) => at(BROKE, when).u16(h.id).pos(h.x, h.z).turn(h.hull).face(h.yaw).i16(h.v * 100).u8(code(KILLERS, e.weapon)).u8((e.who ?? 0) + (e.crew ? 2 : 0));
const parked = (b, when) => at(PARKED, when).u16(b.id).pos(b.x, b.z).turn(b.hull); // a motorbike its riders have left
const rock = (what, id, when, long = false) => at(ROCK, when).u8(ROCKS.indexOf(what) + (long ? 8 : 0)).u8(id);
const word = (w, when, why) => at(WORD, when).u8(PLAIN.indexOf(w)).u8(code(WHYS, why)).done(), goal = (e) => at(GOAL, e.when).u8(GOALS.indexOf(e.type)).pos(e.x ?? 0, e.z ?? 0).u8(Math.round(e.extra ?? e.r ?? 0)).done();
// How each event is written down. Tracers may get lost on the way; the rest are sent until they arrive.
const WRITE = {
  fire: (e) => e.who ? null : at(SHOT, e.when).u8(code(GUNS, e.weapon)).pos(e.s.to.x, e.s.to.y, e.s.to.z).u16(e.s.target?.id ?? 0),
  kill: (e) => { const o = at(KILL, e.when).u16(e.id).u8(code(TYPES, e.kind)).u8(code(KILLERS, e.weapon)).u8(e.who + (e.at ? 2 : 0) + (e.hulk ? 4 : 0)).pos(e.x, e.z).face(e.yaw); return e.at ? o.near(e.at.x - e.x, e.at.z - e.z) : o; },
  broke: (e) => broken(e.h, e, e.when),
  parked: (e) => parked(e, e.when),
  rig: (e) => rock('rig', e.id, e.when), stopped: (e) => rock('stopped', e.id, e.when), lit: (e) => rock('lit', e.id, e.when), fall: (e) => rock('fall', e.id, e.when), breach: (e) => rock('breach', 0, e.when),
  down: (e) => at(DOWN, e.when).u8(e.id),
  lob: (e) => at(LOB, e.when).u8(code(LOBS, e.kind)).u8(e.by).pos(e.p.x0, e.p.z0, e.p.x, e.p.z).u8(Math.min(255, Math.round(e.p.time * 32))),
  rpg: (e) => at(RPG, e.when).u8(e.by).pos(e.x, e.z).u16(e.p.target.id).pos(e.p.target.x, e.p.target.z).near(e.p.dx, e.p.dz).u8(e.left),
  impact: (e) => e.weapon === 'shell' ? at(SHELL, e.when).pos(e.x, e.z) : null, // every other blast works itself out on the other phone
  incoming: (e) => at(INCOMING, e.when).pos(e.x, e.z),
  contact: (e) => at(CONTACT, e.when).pos(e.x, e.z).u8(code(TYPES, e.kind) + (e.rim ? 4 : 0) + ((e.n ?? 0) << 3)),
};
const crushed = (i, yaw, by, when) => at(CRUSH, when).u16(i).face(yaw).u8(code(TYPES, by)).done();

export class Feed {
  // join: which time the other phone has come in. Anything meant for an earlier time is ignored.
  constructor(sim, join) {
    this.sim = sim; this.join = join; this.sure = new Sure(); this.heard = new Heard(); this.loose = []; this.lag = 0.05; this.shots = 0; this.off = false;
    this.props = new Map(sim.level.props.map((p, i) => [p, i])); for (const id of sim.fell.keys()) this.sure.add(rock('fall', id, 0, true).done()); if (sim.through) this.sure.add(rock('breach', 0, 0, true).done()); for (const [id, r] of sim.rigs) if (!r.over) this.sure.add(rock(r.fuse ? 'lit' : 'rig', id, sim.time, true).done());
    sim.level.props.forEach((p, i) => { if (p.down && !p.gone) this.sure.add(crushed(i, 0, 'soft', sim.time)); }); for (const h of sim.hulks) this.sure.add(broken(h, {}, 0).done()); for (const b of sim.parked) this.sure.add(parked(b, 0).done());
  }
  note(events) {
    for (const e of events) {
      if (this.off && (e.type === 'fire' || e.type === 'tracer')) continue; // nobody is listening; keep only what changed the mission
      if (e.type === 'tracer') { if (this.loose.length < LOOSE) this.loose.push(at(TRACER, e.when).u8(SHOOTERS.findIndex(([s, g]) => s === e.side && (!g || g === e.gun))).u16(e.id).pos(e.to.x, e.to.z).done()); }
      else if (e.type === 'crush') this.sure.add(crushed(this.props.get(e.p), e.yaw, e.by, e.when));
      else if (e.type === 'end') this.sure.add(word(e.outcome === 'won' ? 'won' : 'lost', e.when, this.sim.why));
      else if (PLAIN.includes(e.type)) this.sure.add(word(e.type, e.when));
      else if (GOALS.includes(e.type)) this.sure.add(goal(e));
      else { const o = WRITE[e.type]?.(e); if (o) this.sure.add(o.done()); }
    }
  }
  // Everything that moves, plus what has happened since the last one. own: where this phone's gunship is and what it aims at.
  packet(now, { paused = false, own = null } = {}) {
    const S = this.sim, tr = S.transport, o = new Out().u8(NEWS).u8(this.join & 255).u16(Math.round(S.time * 60)).u16(this.heard.upTo);
    o.bits(paused, S.contact, S.bound, S.detonated, tr.visible, S.taken, S.finale, own?.aim).u8(code(PHASES, S.phase)).u16(Math.round(S.phaseTime * 60)).u8(STAGES.indexOf(S.stage)).u8(Math.round(S.progress * 255)).u8(S.leg).pos(S.center.x, S.center.z);
    o.u8(code(CRAFT, tr.kind)).pos(tr.x, tr.y, tr.z).turn(tr.yaw).i16(tr.v * 100).i16(tr.turn * 1000).u8(tr.guns.length); for (const g of tr.guns) o.face(g.yaw);
    for (const m of S.squad) { o.bits(m.alive, m.aboard, m.moving, m.planting, m.target, m.post, m.post?.q, m.post?.by?.big); if (!m.aboard) o.pos(m.x, m.z).face(m.yaw).u8(Math.max(0, Math.ceil(Math.min(200, m.hp)))); }
    if (S.level.rescue) { o.u8(S.freed.length); for (const p of S.freed) { o.bits(p.alive, p.aboard, p.moving, p.hidden, p.crouch, false, false, false); if (!p.aboard) o.pos(p.x, p.z).face(p.yaw); } }
    if (S.flight) { const f = S.flight, p = f.plane; o.u8(code(FLIGHT, f.state)).u16(Math.round(f.left * 10)).pos(p.x, p.y, p.z).turn(p.yaw).u16(S.boss?.id ?? 0); }
    if (S.level.evac || S.level.exfil.kind === 'convoy') { o.u8(S.cars.length); for (const c of S.cars) o.u8(c.state === 'gone' ? 1 : 0).pos(c.x, c.z).turn(c.yaw).i16(c.v * 100); }
    if (own?.aim) this.sight(o, own);
    o.u8(Math.min(255, S.stats.playerKills)).u8(Math.min(255, S.stats.mateKills)).u8(Math.min(255, S.stats.friendlyHits));
    const list = S.enemies.slice(0, 80); o.u8(list.length); for (const e of list) { o.u16(e.id).u8(code(TYPES, e.type) + (e.moving ? 4 : 0) + (e.engaged ? 8 : 0) + (e.fleeing ? 16 : 0) + (e.seen ? 32 : 0) + (e.hull !== undefined ? 64 : 0) + (e.dazed > S.time ? 128 : 0)).pos(e.x, e.z).face(e.yaw); if (e.hull !== undefined) o.turn(e.hull); }
    this.sure.write(o, now, ROOM); o.u8(this.loose.length); for (const b of this.loose) o.u8(b.length).raw(b); this.loose = []; return o.done();
  }
  sight(o, { eye, aim, weapon }) { o.pos(eye.x, eye.y, eye.z, aim.x, aim.z).u8(code(GUNS, weapon)); }
  // What the other gunship is aiming at and has fired. True if the message made sense.
  take(bytes) {
    try {
      const r = new In(bytes), S = this.sim; if (r.u8() !== ORDERS || r.u8() !== (this.join & 255)) return false;
      this.sure.heard(r.u16()); const clock = r.u16(), aiming = r.u8();
      if (aiming) { const eye = { x: r.pos(), y: r.pos(), z: r.pos() }; S.mate = { eye, x: r.pos(), z: r.pos(), weapon: GUNS[r.u8()] ?? 'cannon' }; } else S.mate = null;
      this.heard.read(r, (q) => {
        const weapon = GUNS[q.u8()], id = q.u16(), fired = q.u16(), x = q.pos(), y = q.pos(), z = q.pos(), dx = q.near(), dz = q.near(), e = id ? S.works.find((o) => o.id === id) ?? S.enemies.find((o) => o.id === id) : null, eye = S.mate?.eye; this.shots++; if (!weapon || !eye) return;
        // Aimed at an enemy: the shot keeps its place next to that enemy, who has moved a little since it was seen there.
        const to = e ? { x: e.x + dx, y, z: e.z + dz } : { x, y, z };
        const from = { x: eye.x + (to.x - eye.x) * 0.08, y: eye.y + (to.y - eye.y) * 0.08 - 2, z: eye.z + (to.z - eye.z) * 0.08 };
        S.order({ weapon, from, to, target: e, late: Math.min(0.4, ((clock - fired) & 65535) * 0.004 + this.lag) });
      });
      return true;
    } catch { return false; }
  }
}
