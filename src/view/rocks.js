// Draws the cliff coming down in the canyon: the charges going off high up, the ground rising as the rubble fills the floor, boulders that
// bounce down and stay, the dust, and the hole blown in the compound's wall. What happens where is decided in src/sim/rocks.js.
import * as THREE from '../../vendor/three.module.js';
import { heightAt } from '../sim/level.js';
import { FALL } from '../sim/rocks.js';
import { light } from './paint.js';
const q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
export class Rocks {
  constructor(stage) {
    const most = stage.sim.level.falls.reduce((n, f) => n + f.rocks.length, 0); this.stage = stage; this.falls = []; this.later = [];
    for (const k of ['rock2', 'rock']) { const im = stage.inst('fallen-' + k, stage.model(k), stage.prop, most); im.setColorAt(0, c.set(0xffffff)); }
    { const im = stage.inst('charge', new THREE.BoxGeometry(0.9, 0.5, 0.7), stage.fxMat, 8); im.setColorAt(0, c.set(0xffffff)); }
  }
  start(ev) {
    const S = this.stage, f = S.sim.level.falls[ev.id]; this.falls.push({ f, at: S.time - (ev.long ? 99 : 0), done: false, dust: 0 }); for (const o of S.sim.level.props) if (o.gone && !o.hid) this.hide(o); if (ev.long) return;
    // The charges, one after another along the top, and what they throw out.
    const n = f.big ? 4 : 2, l = Math.hypot(f.brow[0] - f.x, f.brow[1] - f.z) || 1, ux = (f.brow[1] - f.z) / l, uz = -(f.brow[0] - f.x) / l, nx = (f.x - f.brow[0]) / l, nz = (f.z - f.brow[1]) / l;
    for (let i = 0; i < n; i++) this.later.push({ at: S.time + i * 0.17, run: () => {
      const v = (i - (n - 1) / 2) * f.half * 1.5 / Math.max(1, n - 1), x = f.brow[0] + ux * v + nx * 5, z = f.brow[1] + uz * v + nz * 5, y = heightAt(x, z), k = f.big ? 1 : 0.65, P = S.puffs; P.flash(x, y + 2, z, 13 * k, 0.24); S.lamp(x, y + 6, z, 6 * k, 70 * k, 0.4); P.sparks(x, y + 2, z, 14, 30 * k, 0.5, 1.2); P.smoke(x, y, z, 4, 4 * k, 13 * k, 4, 0.55, 0.62, 0.3);
      for (let j = 0; j < 5; j++) S.toss(null, x, y + 2, z, nx * (6 + Math.random() * 12) + (Math.random() - 0.5) * 9, 4 + Math.random() * 9, nz * (6 + Math.random() * 12) + (Math.random() - 0.5) * 9, 0.8 + Math.random() * 1.3, true); if (i === 0) S.boom = f.big ? 0.8 : 0.3;
    } });
  }
  // Something the rock has buried, or that stood where the cliff broke away.
  hide(o) { o.hid = true; const spot = this.stage.spotOf.get(o); if (!spot?.tile || spot.slot !== undefined) return; const ix = spot.tile.geometry.index; ix.array.fill(0, spot.from, spot.from + spot.n); ix.addUpdateRange(spot.from, spot.n); ix.needsUpdate = true; }
  // The squad's own charge: a slab of wall comes down inwards.
  breach(ev) {
    const S = this.stage, L = S.sim.level; for (const o of L.breach.panels) this.hide(o); if (ev.long) return; const { x, z } = ev, y = heightAt(x, z), P = S.puffs, [cx, cz] = L.breach.charge, l = Math.hypot(x - cx, z - cz) || 1, nx = (x - cx) / l, nz = (z - cz) / l;
    P.flash(x, y + 2, z, 17, 0.28); S.lamp(x, y + 5, z, 7, 70, 0.6); P.sparks(x, y + 2, z, 34, 36, 0.7, 1.5); P.smoke(x, y, z, 9, 4, 15, 4.4, 0.6, 0.62, 0.35); S.scar(cx, heightAt(cx, cz), cz, 3.4); S.boom = 1;
    for (let i = 0; i < 20; i++) { const a = (Math.random() - 0.5) * 7; S.toss(null, x - nz * a, y + 0.6 + Math.random() * 3, z + nx * a, nx * (4 + Math.random() * 13) + (Math.random() - 0.5) * 5, 2 + Math.random() * 9, nz * (4 + Math.random() * 13) + (Math.random() - 0.5) * 5, 0.6 + Math.random() * 1.2, true); }
  }
  // The ground follows the rubble. Only the corners that move are sent on to the graphics chip.
  ground(f, last) {
    const S = this.stage, G = S.land, W = G.nx + 1, a = G.inner.geometry.attributes, P = a.position, N = a.shine; let lo = Infinity, hi = 0;
    for (const i of f.add.keys()) { G.pos[i * 3 + 1] = heightAt(G.pos[i * 3], G.pos[i * 3 + 2]); lo = Math.min(lo, i); hi = Math.max(hi, i); }
    const near = new Set(); for (const i of f.add.keys()) for (const j of [i, i - 1, i + 1, i - W, i + W]) near.add(j); const r = G.size;
    for (const i of near) { const y = (j) => G.pos[j * 3 + 1]; p.set(y(i - 1) - y(i + 1), r * 2, y(i - W) - y(i + W)).normalize(); N.array[i] = light(p.x, p.y, p.z) * (last ? 0.94 + 0.12 * Math.random() : 1); }
    lo = Math.max(0, lo - W); hi = Math.min(N.count - 1, hi + W); P.addUpdateRange(lo * 3, (hi - lo + 1) * 3); N.addUpdateRange(lo, hi - lo + 1); P.needsUpdate = N.needsUpdate = true;
    const n = G.block, bx = G.nx / n; for (const b of new Set([...f.add.keys()].flatMap((i) => { const u = i % W, v = i / W | 0; return [[u, v], [u - 1, v], [u, v - 1], [u - 1, v - 1]].filter(([x, z]) => x >= 0 && z >= 0 && x < G.nx && z < G.nz).map(([x, z]) => (z / n | 0) * bx + (x / n | 0)); }))) { const i0 = (b % bx) * n, j0 = (b / bx | 0) * n; let l = 1e9, h = -1e9; for (let v = 0; v <= n; v++) for (let u = 0; u <= n; u++) { const y = G.pos[((j0 + v) * W + i0 + u) * 3 + 1]; l = Math.min(l, y); h = Math.max(h, y); } G.mid[b] = (l + h) / 2; G.far[b] = Math.hypot(r * n * Math.SQRT1_2, (h - l) / 2) + 3; }
    S.stillAt = S.edgeAt = null;
  }
  update(dt, n) {
    const S = this.stage, sim = S.sim, T = S.time, P = S.pool, R = Math.random; for (const o of this.later) if (T >= o.at) { o.run(); o.done = true; } this.later = this.later.filter((o) => !o.done);
    for (const o of this.falls) {
      const { f } = o, age = T - o.at; if (!o.done && (dt || age > 50)) { o.done = age > FALL + 0.3; this.ground(f, o.done); }
      const reach = Math.hypot(f.middle[0] - sim.center.x, f.middle[1] - sim.center.z) - 60 < Math.max(sim.half.x, sim.half.z) * 1.42; if (!reach) continue;
      if (age > 0.4 && age < FALL + 1.2) for (o.dust += dt * (f.big ? 22 : 11); o.dust >= 1; o.dust--) { const r = f.rocks[R() * f.rocks.length | 0], k = f.big ? 1 : 0.7; if (sim.inView(r.x, r.z, 1.04)) S.puffs.add(r.x, heightAt(r.x, r.z) + 1.5, r.z, { vx: (f.x - f.middle[0]) * 0.12, vz: (f.z - f.middle[1]) * 0.12, vy: 2 + R() * 3, drag: 0.7, r: [2.6 * k, (8 + R() * 6) * k], life: 3.4 + R() * 2.6, alpha: 0.42, shade: [0.5, 0.36] }); }
      for (const r of f.rocks) {
        const t = (age - 0.35 - r.wait) / r.time, name = r.big ? 'fallen-rock2' : 'fallen-rock', im = P[name], i = n[name] ?? 0; if (t <= 0 || i >= im.cap) continue; const k = Math.min(1, t), x = r.fx + (r.x - r.fx) * k, z = r.fz + (r.z - r.fz) * k; if (!sim.inView(x, z, 1.05)) continue;
        // Down the cliff in ever smaller hops.
        const hop = k < 1 ? Math.abs(Math.sin(k * k * 9.4)) * (1 - k) * 9 : 0, y = heightAt(x, z) + hop - (k < 1 ? 0 : 0.35 * r.k); if (!S.seen(x, y, z, 5 * r.k)) continue; n[name] = i + 1; const roll = (1 - k) * r.spin;
        im.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromEuler(e.set(roll, r.yaw, roll * 0.6)), s.set(r.k, r.k * (r.big ? 0.8 : 1), r.k))); im.setColorAt(i, c.setScalar(0.34 + (r.yaw % 1) * 0.08));
        if (t >= 1 && !r.down) { r.down = true; if (age < 9 && r.big && R() < 0.5) S.puffs.smoke(x, y, z, 1, 1.4, 5, 2, 0.4, 0.6); }
      }
    }
    // Charges blink: slowly while they are being set, fast once the fuse is lit.
    const blink = (x, z, up, fast) => { if (!sim.inView(x, z)) return; const y = heightAt(x, z) + up, on = (T * (fast ? 7 : 1.6)) % 1 < 0.4, i = n.charge ?? 0; if (!on || i >= P.charge.cap) return; n.charge = i + 1; im.setMatrixAt(i, m.compose(p.set(x, y, z), q.identity(), s.setScalar(1))); im.setColorAt(i, c.setScalar(2.4)); S.puffs.add(x, y + 0.5, z, { r: [fast ? 2.4 : 1.5, 1], life: 0.05, alpha: 0.7 }); }, im = P.charge;
    for (const [id, r] of sim.rigs) if (!r.over && (r.fuse || r.done > 0)) blink(...sim.level.falls[id].brow, 0.4, !!r.fuse); if (sim.stage === 'clear') blink(...sim.level.breach.charge, 1.4, true);
  }
}
