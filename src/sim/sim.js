// Deterministic mission simulation. No rendering, no browser, no clock: same seed and inputs, same result.
import { makeRng } from './rng.js';
import { makeLevel, coastAt, TRANSPORTS, MAP, heightAt, flowField, downhill, canSee, isBlocked, cellOf, cellCentre } from './level.js';
import { Aimer } from './aim.js';

export const DT = 1 / 60;
const FORMATION = [[0, 3.2], [-2.3, 1.2], [2.3, 1.2], [-2.3, -1.6], [2.3, -1.6], [0, -3.4]];
const ease = (t) => 1 - (1 - t) ** 2;
const clamp01 = (t) => Math.max(0, Math.min(1, t));

export class Sim {
  constructor({ seed = 1, tuning, options, half = { x: tuning.scale.span / 2, z: tuning.scale.span / 2 } }) {
    this.T = tuning; this.opt = options; this.half = half;
    this.rng = makeRng(seed);
    this.level = makeLevel(options.mission, seed);
    this.aimer = new Aimer(options.aim, tuning);
    this.time = 0; this.phase = 'insert'; this.phaseTime = 0; this.nextId = 1;
    this.enemies = []; this.shots = []; this.events = [];
    this.heading = 0; this.leg = 1; this.progress = 0; this.outcome = null;
    this.nextWave = tuning.director.first; this.lastAngle = 0; this.greeted = false; this.contact = false;
    this.trigger = false; this.flow = new Uint16Array(MAP.w * MAP.h); this.flowAt = -1;
    const { insert } = this.level;
    this.center = { x: insert.from[0], z: insert.from[1] };
    this.transport = { kind: insert.kind, x: this.center.x, z: this.center.z, y: TRANSPORTS[insert.kind].cruise, yaw: 0, visible: true };
    this.squad = Array.from({ length: tuning.squad.count }, (_, i) => ({
      id: i, x: this.center.x, z: this.center.z, yaw: 0, hp: tuning.squad.hp, cool: this.rng.next(), hurtAt: -99, aboard: true, alive: true, moving: false,
    }));
    this.weapons = {};
    for (const k in tuning.weapons) this.weapons[k] = { cool: 0, heat: 0, locked: false, ammo: tuning.weapons[k].mag ?? Infinity, reload: 0 };
    this.stats = { shots: { cannon: 0, rockets: 0, atgm: 0 }, hits: { cannon: 0, rockets: 0, atgm: 0 }, kills: { soldier: 0, soft: 0, armour: 0 }, playerKills: 0, friendlyHits: 0 };
  }
  get alive() { return this.squad.filter((s) => s.alive); }
  get goal() {
    const L = this.level;
    if (this.phase === 'insert') return L.insert.to;
    if (this.phase === 'move1' || this.phase === 'objective') return [0, 0];
    return L.exfil.to;
  }
  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  inView(x, z, margin = 1) { return Math.abs(x - this.center.x) <= this.half.x * margin && Math.abs(z - this.center.z) <= this.half.z * margin; }
  setPhase(p) { this.phase = p; this.phaseTime = 0; this.emit('phase', { phase: p }); }

  // input: { origin, dir, trigger, weapon } with origin and dir in battlefield space.
  step(input) {
    if (this.outcome) return;
    const dt = DT;
    this.time += dt; this.phaseTime += dt;
    this.mission(dt);
    this.moveSquad(dt);
    this.navigate();
    this.director();
    for (const e of this.enemies) this.enemy(e, dt);
    this.enemies = this.enemies.filter((e) => e.hp > 0 && Math.hypot(e.x - this.center.x, e.z - this.center.z) < 230);
    this.player(input, dt);
    this.flyShots(dt);
    const alive = this.alive.length;
    if (alive === 0 || (this.opt.failure === 'any' && alive < this.squad.length)) this.finish('lost');
  }
  // Twice a second: refresh the way to the squad and who has a clear line of sight to it.
  navigate() {
    if (this.time < this.flowAt) return; this.flowAt = this.time + 0.5;
    const c = this.phase === 'insert' ? { x: this.level.route1[0][0], z: this.level.route1[0][1] } : this.center;
    flowField(this.level, c.x, c.z, this.flow);
    for (const e of this.enemies) e.sees = canSee(this.level, e.x, e.z, this.center.x, this.center.z);
  }
  finish(outcome) { if (!this.outcome) { this.outcome = outcome; this.emit('end', { outcome }); } }

  mission(dt) {
    const M = this.T.mission, L = this.level;
    if (this.phase === 'insert') {
      const t = clamp01(this.phaseTime / M.insert);
      this.drive(L.insert.from, L.insert.to, ease(t), L.insert.kind, 1 - ease(t));
      this.center.x = this.transport.x; this.center.z = this.transport.z;
      if (t > 0.6 && !this.greeted) { this.greeted = true; this.spawnGroup(3, 0, 0, Math.atan2(L.route1[1][0] - L.insert.to[0], L.route1[1][1] - L.insert.to[1])); }
      if (t >= 1) {
        for (const s of this.squad) { s.aboard = false; s.x = this.transport.x + this.rng.range(-2, 2); s.z = this.transport.z + this.rng.range(-2, 2); }
        this.path = [L.insert.to, ...L.route1]; this.leg = 1;
        this.setPhase('move1');
      }
    } else if (this.phase === 'move1' || this.phase === 'move2') {
      // The insertion transport leaves the way it came.
      if (this.phase === 'move1' && this.transport.visible) {
        const t = clamp01((this.phaseTime - 3) / 12);
        this.drive(L.insert.to, L.insert.from, t * t, L.insert.kind, t);
        if (t >= 1) this.transport.visible = false;
      }
      if (this.walk(dt)) {
        if (this.phase === 'move1') this.setPhase('objective');
        else this.setPhase('hold');
      }
    } else if (this.phase === 'objective') {
      this.progress = clamp01(this.phaseTime / M.plant);
      if (this.progress >= 1) { this.emit('planted'); this.path = L.route2; this.leg = 1; this.setPhase('move2'); }
    } else if (this.phase === 'hold') {
      const t = clamp01((this.phaseTime - (M.hold - M.transportLead)) / M.transportLead);
      if (t > 0) { this.transport.visible = true; this.drive(L.exfil.from, L.exfil.to, ease(t), L.exfil.kind, 1 - ease(t)); }
      if (t >= 1) this.setPhase('board');
    } else if (this.phase === 'board') {
      if (this.phaseTime >= M.board) { for (const s of this.squad) s.aboard = true; this.setPhase('leave'); }
    } else if (this.phase === 'leave') {
      const t = clamp01(this.phaseTime / M.leave);
      this.drive(L.exfil.to, L.exfil.from, t * t * 0.7, L.exfil.kind, t);
      this.center.x = this.transport.x; this.center.z = this.transport.z;
      if (t >= 1) this.finish('won');
    }
  }
  drive(a, b, t, kind, lift) {
    const tr = this.transport, spec = TRANSPORTS[kind];
    tr.kind = kind; tr.x = a[0] + (b[0] - a[0]) * t; tr.z = a[1] + (b[1] - a[1]) * t;
    tr.y = spec.landed + (spec.cruise - spec.landed) * clamp01(lift * 1.6);
    tr.yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  }
  walk(dt) {
    const S = this.T.squad;
    this.contact = this.enemies.some((e) => Math.hypot(e.x - this.center.x, e.z - this.center.z) < S.contactRange && this.inView(e.x, e.z));
    let step = S.speed * (this.contact ? S.contactSpeed : 1) * dt;
    while (step > 0 && this.leg < this.path.length) {
      const [tx, tz] = this.path[this.leg];
      const dx = tx - this.center.x, dz = tz - this.center.z, d = Math.hypot(dx, dz);
      if (d <= step) { this.center.x = tx; this.center.z = tz; this.leg++; step -= d; continue; }
      const want = Math.atan2(dx, dz);
      this.heading += Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading)) * Math.min(1, dt * 2.5);
      this.center.x += (dx / d) * step; this.center.z += (dz / d) * step; step = 0;
    }
    return this.leg >= this.path.length;
  }
  moveSquad(dt) {
    const S = this.T.squad;
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    const wide = this.phase === 'objective' || this.phase === 'hold' ? 2.1 : 1.5;
    this.squad.forEach((m, i) => {
      if (m.aboard) { m.x = this.transport.x; m.z = this.transport.z; return; }
      if (!m.alive) return;
      const [fx, fz] = FORMATION[i % FORMATION.length];
      let tx = this.center.x + (fx * c + fz * s) * wide, tz = this.center.z + (-fx * s + fz * c) * wide;
      if (this.phase === 'board') { tx = this.transport.x; tz = this.transport.z; }
      const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
      const v = Math.min(d / dt, S.speed * 1.7, d * 3 + 0.2);
      m.moving = d > 0.25;
      if (d > 1e-4) { m.x += (dx / d) * v * dt; m.z += (dz / d) * v * dt; }
      if (this.time - m.hurtAt > S.regenDelay) m.hp = Math.min(S.hp, m.hp + S.regen * dt);
      let target = null, best = S.range;
      for (const e of this.enemies) {
        if (!S.vs[e.type] || !e.sees || !this.inView(e.x, e.z)) continue;
        const r = Math.hypot(e.x - m.x, e.z - m.z); if (r < best) { best = r; target = e; }
      }
      if (target) m.yaw = Math.atan2(target.x - m.x, target.z - m.z); else if (m.moving) m.yaw = this.heading;
      m.cool -= dt;
      if (target && m.cool <= 0) {
        m.cool = S.interval * this.rng.range(0.8, 1.2);
        const hit = this.rng.next() < S.accuracy;
        this.emit('tracer', { from: { x: m.x, y: heightAt(m.x, m.z) + 1.8, z: m.z }, to: { x: target.x + (hit ? 0 : 1.5), y: heightAt(target.x, target.z) + 1.5, z: target.z }, side: 'squad' });
        if (hit) this.hurtEnemy(target, S.damage * S.vs[target.type], null);
      }
    });
  }

  director() {
    const D = this.T.director, k = D.intensity[this.phase];
    if (!k || this.time < this.T.mission.insert + 2) return;
    this.nextWave -= DT;
    if (this.nextWave > 0) return;
    this.nextWave = this.rng.range(...D.interval) / k;
    if (this.enemies.length >= D.maxAlive) return;
    const soft = this.rng.next() < D.softChance ? 1 : 0;
    const armour = this.time > D.armourAfter && this.rng.next() < D.armourChance ? 1 : 0;
    this.spawnGroup(this.rng.int(...D.group), soft, armour);
  }
  openNear(x, z) {
    const outside = (p) => !this.inView(p[0], p[1]);
    for (let r = 0; r <= 4; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const c = cellOf(x + i * MAP.cell, z + j * MAP.cell); if (c < 0 || this.level.block[c] || this.flow[c] > 250) continue;
      const p = cellCentre(c); if (outside(p) || this.phase === 'insert') return p;
    }
    return null;
  }
  spawnGroup(soldiers, soft, armour, fixed = null) {
    // Pick a land bearing well away from the last one, so threats keep changing direction.
    let angle = fixed, x = 0, z = 0, found = false;
    for (let i = 0; i < 24; i++) {
      if (fixed === null) angle = this.lastAngle + this.rng.range(1, 2 * Math.PI - 1);
      const sx = Math.sin(angle), cz = Math.cos(angle);
      const edge = Math.min(this.half.x / Math.max(1e-6, Math.abs(sx)), this.half.z / Math.max(1e-6, Math.abs(cz)));
      const r = edge + this.T.director.spawnBeyondEdge;
      const anchor = fixed === null ? this.center : { x: this.level.insert.to[0], z: this.level.insert.to[1] };
      x = anchor.x + sx * r; z = anchor.z + cz * r;
      // Come in along a street: take the nearest open cell that connects to the squad.
      const spot = this.openNear(x, z);
      if (spot) { [x, z] = spot; found = true; break; }
      if (fixed !== null) break;
    }
    if (!found) return;
    this.lastAngle = angle;
    const add = (type, spread) => {
      const E = this.T.enemies[type];
      let ex = x + this.rng.range(-spread, spread), ez = z + this.rng.range(-spread, spread);
      if (isBlocked(this.level, ex, ez)) { ex = x; ez = z; }
      this.enemies.push({ id: this.nextId++, type, x: ex, z: ez, sees: false, yaw: 0, hp: E.hp,
        cool: this.rng.range(0.3, 1.2), range: E.range * this.rng.range(0.6, 1), born: this.time, seen: false, moving: true, strafe: this.rng.next() < 0.5 ? -1 : 1 });
    };
    for (let i = 0; i < soldiers; i++) add('soldier', 4);
    for (let i = 0; i < soft; i++) add('soft', 5);
    for (let i = 0; i < armour; i++) add('armour', 5);
    this.emit('contact', { x, z, kind: armour ? 'armour' : soft ? 'soft' : 'soldier' });
  }

  enemy(e, dt) {
    const E = this.T.enemies[e.type];
    const dx = this.center.x - e.x, dz = this.center.z - e.z, d = Math.hypot(dx, dz) || 1;
    if (!e.seen && this.inView(e.x, e.z)) { e.seen = true; e.seenAt = this.time; }
    // Enemies must be visibly inside the play area before they stop and shoot.
    const engaged = d < e.range && e.sees && this.inView(e.x, e.z, 0.9);
    let vx = dx / d, vz = dz / d, speed = E.speed;
    if (engaged) { [vx, vz] = [vz * e.strafe, -vx * e.strafe]; speed *= e.type === 'soldier' ? 0.18 : 0.12; }
    else { const next = downhill(this.level, this.flow, e.x, e.z); if (next) { vx = next[0] - e.x; vz = next[1] - e.z; const l = Math.hypot(vx, vz) || 1; vx /= l; vz /= l; } }
    for (const o of this.enemies) {
      if (o === e) continue;
      const ox = e.x - o.x, oz = e.z - o.z, od = Math.hypot(ox, oz) || 0.01, need = E.radius + this.T.enemies[o.type].radius + 0.4;
      if (od < need) { vx += (ox / od) * 0.9; vz += (oz / od) * 0.9; }
    }
    const v = Math.hypot(vx, vz) || 1, sx = (vx / v) * speed * dt, sz = (vz / v) * speed * dt, L = this.level;
    // Slide along walls instead of passing through them.
    if (!isBlocked(L, e.x + sx, e.z + sz)) { e.x += sx; e.z += sz; } else if (!isBlocked(L, e.x + sx, e.z)) e.x += sx; else if (!isBlocked(L, e.x, e.z + sz)) e.z += sz; else e.strafe *= -1;
    const face = engaged ? Math.atan2(dx, dz) : Math.atan2(vx, vz);
    e.yaw += Math.atan2(Math.sin(face - e.yaw), Math.cos(face - e.yaw)) * Math.min(1, dt * 5);
    e.moving = !engaged;
    e.cool -= dt;
    if (!engaged || e.cool > 0) return;
    const targets = this.squad.filter((s) => s.alive && !s.aboard);
    if (!targets.length) return;
    e.cool = E.interval * this.rng.range(0.8, 1.2);
    const t = targets[Math.floor(this.rng.next() * targets.length)];
    const hit = this.rng.next() < E.accuracy;
    const to = { x: t.x + (hit ? 0 : this.rng.range(-3, 3)), y: heightAt(t.x, t.z) + 1.4, z: t.z + (hit ? 0 : this.rng.range(-3, 3)) };
    this.emit('tracer', { from: { x: e.x, y: heightAt(e.x, e.z) + E.height * 1.4, z: e.z }, to, side: e.type });
    if (!hit) return;
    if (E.splash) {
      this.emit('impact', { x: to.x, y: to.y - 1.4, z: to.z, weapon: 'shell' });
      for (const s of targets) { const r = Math.hypot(s.x - t.x, s.z - t.z); if (r < E.splash) this.hurtSquad(s, E.damage * (1 - (r / E.splash) * 0.6)); }
    } else this.hurtSquad(t, E.damage);
  }
  hurtSquad(s, dmg) {
    if (!s.alive || s.aboard) return;
    s.hp -= dmg; s.hurtAt = this.time;
    if (s.hp <= 0) { s.alive = false; this.emit('down', { x: s.x, z: s.z, id: s.id }); }
  }
  hurtEnemy(e, dmg, weapon) {
    if (e.hp <= 0) return;
    e.hp -= dmg;
    if (e.hp <= 0) {
      this.stats.kills[e.type]++; if (weapon) this.stats.playerKills++;
      this.emit('kill', { kind: e.type, x: e.x, z: e.z, yaw: e.yaw, weapon });
    }
  }

  aimTargets() {
    const f = this.T.scale.figure;
    return this.enemies.filter((e) => this.inView(e.x, e.z)).map((e) => ({ x: e.x, y: heightAt(e.x, e.z) + this.T.enemies[e.type].height * f * 0.45, z: e.z }));
  }
  // First thing the ray meets: an enemy, a building or the ground.
  raycast(o, d, enemies = true) {
    let best = 700;
    if (d.y < -1e-4) {
      let t = Math.max(0, (o.y - 14) / -d.y), prev = t; // no ground is higher than 14 m
      for (let k = 0; k < 200 && t < 700; k++) {
        if (o.y + d.y * t <= heightAt(o.x + d.x * t, o.z + d.z * t)) { let lo = prev, hi = t; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (o.y + d.y * m <= heightAt(o.x + d.x * m, o.z + d.z * m)) hi = m; else lo = m; } best = hi; break; }
        prev = t; t += 3;
      }
    }
    for (const b of this.level.buildings) {
      if (Math.abs(b.x - this.center.x) - b.hw > this.half.x || Math.abs(b.z - this.center.z) - b.hd > this.half.z) continue;
      let near = 0, far = best;
      for (const [p, v, lo, hi] of [[o.x, d.x, b.x - b.hw, b.x + b.hw], [o.y, d.y, b.y0, b.y1], [o.z, d.z, b.z - b.hd, b.z + b.hd]]) {
        if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) { far = -1; break; } continue; }
        const a = (lo - p) / v, c = (hi - p) / v; near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c)); if (near > far) break;
      }
      // Ignore the part of a building that is cut away by the edge of the play area.
      if (near <= far && near < best && this.inView(o.x + d.x * near, o.z + d.z * near)) best = near;
    }
    const f = this.T.scale.figure;
    if (enemies) for (const e of this.enemies) {
      if (!this.inView(e.x, e.z)) continue; const E = this.T.enemies[e.type], r = E.radius * f;
      const ox = e.x - o.x, oy = heightAt(e.x, e.z) + E.height * f * 0.45 - o.y, oz = e.z - o.z, along = ox * d.x + oy * d.y + oz * d.z, miss = ox * ox + oy * oy + oz * oz - along * along;
      if (along > 0 && miss < r * r) best = Math.min(best, along - Math.sqrt(r * r - miss) * 0.3);
    }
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
      w.cool -= dt;
      if (W.heatPerShot) { w.heat = Math.max(0, w.heat - W.cool * dt); if (w.locked && w.heat < 0.25) w.locked = false; }
      if (w.reload > 0 && (w.reload -= dt) <= 0) { w.ammo = W.mag; w.reload = 0; this.emit('ready', { weapon: k }); }
    }
    this.aimPoint = null;
    if (!input?.dir) return;
    const o = input.origin, dir = this.aimer.process(o, input.dir, dt, this.aimTargets());
    this.aimPoint = this.raycast(o, dir);
    const key = input.weapon, W = this.T.weapons[key], w = this.weapons[key];
    if (!input.trigger) { this.trigger = false; return; }
    const pressed = !this.trigger; this.trigger = true;
    if (w.cool > 0 || w.locked || w.reload > 0) { if (pressed && w.cool <= 0) this.emit('dry', { weapon: key }); return; }
    if (W.guided && !pressed) return; // one missile per press; rockets ripple while held
    w.cool = W.interval; this.stats.shots[key]++;
    if (W.heatPerShot) { w.heat += W.heatPerShot; if (w.heat >= 1) { w.heat = 1; w.locked = true; this.emit('overheat'); } }
    if (W.mag && --w.ammo <= 0) w.reload = W.reload;
    const a = this.aimPoint, sp = W.spread;
    const to = { x: a.x + this.rng.gauss() * sp, y: a.y, z: a.z + this.rng.gauss() * sp };
    const from = { x: o.x + (a.x - o.x) * 0.08, y: o.y + (a.y - o.y) * 0.08 - 2, z: o.z + (a.z - o.z) * 0.08 };
    const speed = this.opt.shots === 'real' ? W.realSpeed : W.speed;
    this.shots.push({ id: this.nextId++, weapon: key, from, pos: { ...from }, to, speed, age: 0, travelled: 0 });
    this.emit('fire', { weapon: key });
  }
  flyShots(dt) {
    const keep = [];
    for (const s of this.shots) {
      s.age += dt;
      const W = this.T.weapons[s.weapon]; if (W.guided && this.aimPoint) s.to = this.aimPoint;
      const dx = s.to.x - s.pos.x, dy = s.to.y - s.pos.y, dz = s.to.z - s.pos.z, d = Math.hypot(dx, dy, dz);
      const step = s.speed * dt * (W.motor && this.opt.shots !== 'real' ? Math.min(1, W.motor + s.age) : 1);
      s.dir = { x: dx / (d || 1), y: dy / (d || 1), z: dz / (d || 1) };
      if (d <= step || s.age > 6) this.impact(s);
      else { s.pos.x += s.dir.x * step; s.pos.y += s.dir.y * step; s.pos.z += s.dir.z * step; keep.push(s); }
    }
    this.shots = keep;
  }
  impact(s) {
    const p = s.to, W = this.T.weapons[s.weapon];
    if (!this.inView(p.x, p.z)) return; // nothing exists for the player beyond the play area
    this.emit('impact', { x: p.x, y: p.y, z: p.z, weapon: s.weapon });
    let hit = false, useless = false;
    const f = this.T.scale.figure;
    for (const e of this.enemies) {
      const r = Math.max(0, Math.hypot(e.x - p.x, e.z - p.z, Math.max(0, p.y - heightAt(e.x, e.z) - 4)) - this.T.enemies[e.type].radius * f);
      if (r > W.splash) continue;
      const dmg = W.damage * W.vs[e.type] * (1 - (r / W.splash) * 0.6);
      if (dmg > 0) { hit = true; this.hurtEnemy(e, dmg, s.weapon); } else useless = true;
    }
    if (hit) { this.stats.hits[s.weapon]++; this.emit('hit', { weapon: s.weapon }); } else if (useless) this.emit('ricochet');
    const ff = this.opt.friendly === 'off' ? 0 : this.opt.friendly === 'full' ? 1 : this.T.squad.friendlyFire;
    if (!ff) return;
    for (const m of this.squad) {
      const r = Math.hypot(m.x - p.x, m.z - p.z, Math.max(0, p.y - heightAt(m.x, m.z) - 3));
      if (m.alive && !m.aboard && r < W.splash) { this.stats.friendlyHits++; this.hurtSquad(m, Math.min(W.damage, 120) * ff * (1 - (r / W.splash) * 0.6)); this.emit('friendly'); }
    }
  }
}
export const halfExtents = (sizeX, sizeZ, mode, S) => {
  const metres = mode === 'more' ? S.metresPerMetre : S.span / Math.max(sizeX, sizeZ);
  return { metresPerMetre: metres, half: { x: (sizeX / 2) * metres, z: (sizeZ / 2) * metres } };
};
