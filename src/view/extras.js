// Draws what only some missions have: circles round the places where heavy weapons are not allowed, the leader's plane, friendly lorries, lamps and gas flames.
import * as THREE from '../../vendor/three.module.js';
import { heightAt } from '../sim/level.js';
const R = Math.random;
export class Extras {
  constructor(stage) {
    const L = stage.sim.level; this.stage = stage; this.flames = L.props.filter((p) => p.kind === 'flare').map((p) => ({ x: p.x, z: p.z, y: heightAt(p.x, p.z) + 20 * p.k, next: 0 }));
    if (L.hot) this.zones(L.hot);
    if (L.evac || L.exfil.kind === 'convoy') this.lorry = stage.inst('lorry', stage.model('convoy'), stage.ours.unit, 4);
    if (L.flee) { const k = 1.2, part = (g) => { const m = new THREE.Mesh(g, stage.pale); m.frustumCulled = false; return m; }; this.plane = new THREE.Group(); this.plane.add(part(stage.model('plane'))); this.props = [-1, 1].map((s) => { const g = new THREE.BoxGeometry(0.16, 2.6, 0.06), m = part(g.toNonIndexed()); g.computeVertexNormals(); const n = m.geometry.attributes.position.count; m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.5), 3)); m.position.set(s * 2.7, 1.45, 3.15); this.plane.add(m); return m; }); this.plane.scale.setScalar(k); this.plane.rotation.order = 'YXZ'; stage.world.add(this.plane); this.shade = stage.inst('wing', new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), stage.pool.shadow.material, 2); }
  }
  // A thick broken circle on the ground round each place, with short strokes pointing in.
  zones(hot) {
    const at = [], quad = (a, b, c, d) => at.push(...a, ...b, ...c, ...b, ...d, ...c), P = (h, a, r) => { const x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r; return [x, heightAt(x, z) + 0.55, z]; };
    for (const h of hot) { const n = Math.round(h.r * 6.283 / 6.5); for (let i = 0; i < n; i++) { const a = i / n * 6.283, w = 6.283 / n; for (let k = 0; k < 3; k++) { const p = a + w * 0.68 * k / 3, q = a + w * 0.68 * (k + 1) / 3; quad(P(h, p, h.r - 0.75), P(h, q, h.r - 0.75), P(h, p, h.r + 0.35), P(h, q, h.r + 0.35)); } if (i % 2 === 0) { const c = a + w * 0.34, s = 0.35 / h.r; quad(P(h, c - s, h.r - 3.1), P(h, c + s, h.r - 3.1), P(h, c - s, h.r - 0.7), P(h, c + s, h.r - 0.7)); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); this.rings = new THREE.Mesh(g, this.stage.paint({ color: 0xffffff, clear: true, opacity: 0.75, double: true })); this.rings.frustumCulled = false; this.rings.renderOrder = 5; this.stage.world.add(this.rings);
  }
  // alarm: the crosshair is on one of them with a heavy weapon.
  warn(alarm) { if (this.rings && this.plane) this.rings.visible = !this.stage.sim.taken && this.stage.sim.flight?.state !== 'roll'; if (this.rings) this.rings.material.uniforms.uTint.value.setScalar(alarm ? (this.stage.time % 0.4 > 0.2 ? 1 : 0.35) : 0.5); }
  // n: how many of each kind are drawn this frame, kept by Stage.
  update(dt, n) {
    const S = this.stage, sim = S.sim, f = sim.T.scale.figure * 0.8, near = (x, z) => sim.inView(x, z, 1);
    if (this.lorry) {
      const list = [...sim.cars.filter((c) => c.state !== 'gone'), ...(sim.transport.kind === 'convoy' && sim.transport.visible ? [sim.transport] : [])]; list.forEach((c, i) => {
        if (i > 3) return; const y = heightAt(c.x, c.z), s = Math.sin(c.yaw), k = Math.cos(c.yaw), pitch = (heightAt(c.x + s * 4, c.z + k * 4) - heightAt(c.x - s * 4, c.z - k * 4)) / 8; (this.m ??= new THREE.Matrix4()).compose((this.v ??= new THREE.Vector3()).set(c.x, y, c.z), (this.q ??= new THREE.Quaternion()).setFromEuler((this.e ??= new THREE.Euler(0, 0, 0, 'YXZ')).set(-Math.atan(pitch), c.yaw, 0)), (this.s ??= new THREE.Vector3()).setScalar(f)); this.lorry.setMatrixAt(i, this.m);
        S.beat?.(12 + i, 1.15, c.x - s * 1.2, y + 7, c.z - k * 1.2, 1.9); if (c.v > 3 && dt && near(c.x, c.z) && R() < dt * 9) S.puffs.smoke(c.x - s * 5, y + 0.6, c.z - k * 5, 1, 1, 3.4, 1.4, 0.3, 0.6);
      }); n.lorry = Math.min(4, list.length);
    }
    if (this.plane && sim.flight) {
      const p = sim.flight.plane, y = heightAt(p.x, p.z) + p.y; this.plane.position.set(p.x, y - 0.1, p.z); this.plane.rotation.set(-Math.min(0.24, p.y * 0.05), p.yaw, this.burnt ? 0.3 : 0); const soon = sim.flight.state === 'roll' ? 1 : sim.flight.state === 'wait' ? Math.max(0.12, 1 - sim.flight.left / 45) : 0; this.turn = (this.turn ?? 0) + dt * soon * 34; for (const m of this.props) m.rotation.z = this.turn;
      S.put(this.shade, 0, p.x, heightAt(p.x, p.z) + 0.3, p.z, p.yaw, 22, 1, 7); S.put(this.shade, 1, p.x, heightAt(p.x, p.z) + 0.3, p.z, p.yaw, 6, 1, 20); n.wing = 2;
      if (sim.flight.state === 'roll' && R() < dt * 14) S.puffs.smoke(p.x - Math.sin(p.yaw) * 9, y + 1, p.z - Math.cos(p.yaw) * 9, 1, 1, 5, 1.6, 0.25, 0.55);
    }
    for (const o of this.flames) if (near(o.x, o.z) && S.time > o.next) { o.next = S.time + 0.05 + R() * 0.07; S.puffs.add(o.x + R() - 0.5, o.y + 1, o.z + R() - 0.5, { vx: 2.4 + R() * 2, vy: 4 + R() * 4, r: [1.5, 0.4], life: 0.5 + R() * 0.3, alpha: 0.7, shade: [1, 0.7] }); }
  }
  // A tank, a well or the refinery goes up.
  inferno({ x, z, r }) {
    const S = this.stage, P = S.puffs, y = heightAt(x, z); if (this.plane) this.burnt = true; S.lamp(x, y + 14, z, 12, 150, 1.8); P.flash(x, y + 6, z, 54, 0.8); P.sparks(x, y + 4, z, 70, 60, 1.2, 2.2); P.smoke(x, y, z, 14, r * 0.8, 40, 8, 0.7, 0.95); P.smoke(x, y + 18, z, 8, r * 0.6, 34, 9, 0.7, 0.9); S.scar(x, y, z, r * 0.8); S.boom = 1;
    for (let i = 0; i < 6; i++) { const a = R() * 6.3, d = R() * r * 0.8; S.fires.push({ x: x + Math.cos(a) * d, y: y + 1, z: z + Math.sin(a) * d, until: S.time + 60, next: 0 }); } for (let i = 0; i < 9; i++) { const a = R() * 6.3, o = 10 + R() * 18; S.toss(null, x, y + 6, z, Math.cos(a) * o, 14 + R() * 18, Math.sin(a) * o, 0.9 + R() * 1.6); }
  }
}
