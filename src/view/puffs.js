// Soft round particles: flashes, sparks, smoke and dust. Positions and sizes are battlefield metres.
import * as THREE from '../../vendor/three.module.js';
const MAX = 900, R = Math.random;
export class Puffs {
  constructor(clip, k, thermal) {
    this.list = []; this.floor = () => 0; const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage); this.look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('at', this.at); g.setAttribute('look', this.look); g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uArea: clip.uArea, uHalf: clip.uHalf, uK: { value: k }, uHeat: { value: thermal ? 1 : 0 } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 at; attribute vec4 look; uniform mat4 uArea; uniform float uK; varying vec2 vP; varying vec3 vLook; varying vec3 vArea;
        void main() { vP = position.xy; vLook = look.yzw; vec4 w = modelMatrix * vec4(at, 1.0); vArea = (uArea * w).xyz; vec4 p = viewMatrix * w; float r = look.x / uK;
          p.xy += position.xy * r; p.z += min(r * 0.6, -p.z * 0.3); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform vec2 uHalf; uniform float uHeat; varying vec2 vP; varying vec3 vLook; varying vec3 vArea;
        void main() { if (abs(vArea.x) > uHalf.x || abs(vArea.z) > uHalf.y) discard;
          float d = length(vP); if (d > 1.0) discard;
          float lump = 0.5 + 0.25 * sin(vP.x * 4.1 + vLook.z * 40.0) + 0.25 * sin(vP.y * 4.7 - vLook.z * 23.0);
          float a = pow(1.0 - d, 1.3) * mix(lump, 1.0, step(0.93, vLook.y)) * vLook.x; float s = vLook.y;
          vec3 c = uHeat > 0.5 ? vec3(s * s * (1.0 + 3.2 * smoothstep(0.9, 1.0, s))) : mix(vec3(0.2, 0.19, 0.18), vec3(0.62, 0.59, 0.54), min(1.0, s * 1.25)); if (uHeat < 0.5 && s > 0.8) c = mix(vec3(1.3, 0.42, 0.08), vec3(3.2, 2.5, 1.3), (s - 0.8) * 5.0); if (uHeat < 0.5 && vLook.x > 1.5) { c = vec3(0.16, 0.05, 0.04); a *= 0.5; }
          gl_FragColor = vec4(c, min(1.0, a * 1.7));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  // r: [start, end] radius. shade: [start, end], 1 is white hot. fall: metres per second squared.
  add(x, y, z, o) { if (this.list.length >= MAX) this.list.shift(); this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, r: [1, 1], shade: [1, 1], alpha: 1, life: 0.3, age: 0, fall: 0, drag: 0, seed: R(), ...o }); }
  flash(x, y, z, r, life) { this.add(x, y + r * 0.3, z, { r: [r * 0.6, r], life, shade: [1, 0.95] }); }
  sparks(x, y, z, n, speed, r, life) {
    for (let i = 0; i < n; i++) { const a = R() * 6.28, up = 0.35 + R() * 0.65, v = speed * (0.4 + R() * 0.6), out = Math.sqrt(1 - up * up) * v; this.add(x, y + 0.4, z, { vx: Math.cos(a) * out, vz: Math.sin(a) * out, vy: up * v, fall: 14, r: [r * (0.6 + R() * 0.7), r * 0.35], life: life * (0.5 + R() * 0.7), shade: [1, 0.94] }); }
  }
  // Hot droplets thrown away from a hit. They leave marks where they land. dx, dz: which way.
  spray(x, y, z, dx, dz, n, speed, land) {
    for (let i = 0; i < n; i++) { const a = Math.atan2(dx, dz) + (R() + R() - 1) * 1.1, v = speed * (0.25 + R() * 0.85), r = 0.16 + R() * 0.24; this.add(x, y, z, { vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: 2 + R() * speed * 0.7, fall: 17, r: [r, r * 0.7], life: 2, shade: [1, 0.96], alpha: 2, land }); }
    for (let i = 0; i < 4; i++) this.add(x, y, z, { vx: dx * speed * R() * 0.5, vz: dz * speed * R() * 0.5, vy: 1.5 + R() * 2, drag: 3, r: [0.5, 1.5 + R()], life: 0.35 + R() * 0.3, alpha: 0.55, shade: [0.97, 0.7] });
  }
  smoke(x, y, z, n, r0, r1, life, alpha, hot = 0.85, spread = 0.5) {
    for (let i = 0; i < n; i++) { const a = R() * 6.28, d = R() * r1 * spread; this.add(x + Math.cos(a) * d, y + r0 * 0.5 + R() * r1 * 0.25, z + Math.sin(a) * d, { vx: Math.cos(a) * r1 * 0.12 + 0.6, vz: Math.sin(a) * r1 * 0.12, vy: r1 * 0.12, drag: 0.8, r: [r0, r1 * (0.7 + R() * 0.5)], life: life * (0.65 + R() * 0.5), alpha, shade: [hot, 0.5 + R() * 0.12] }); }
  }
  update(dt) {
    let n = 0; const A = this.at.array, L = this.look.array;
    for (const p of this.list) {
      p.age += dt; if (p.age >= p.life || p.age < 0) continue; const t = p.age / p.life, slow = Math.exp(-p.drag * dt);
      p.vy -= p.fall * dt; p.vx *= slow; p.vy *= slow; p.vz *= slow; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.land && p.vy < 0 && p.y <= this.floor(p.x, p.z) + 0.15) { p.land(p.x, p.z); p.age = p.life; continue; }
      const grow = 1 - (1 - t) * (1 - t); A.set([p.x, p.y, p.z], n * 3); L.set([p.r[0] + (p.r[1] - p.r[0]) * grow, p.alpha * Math.min(1, (1 - t) * 1.6), p.shade[0] + (p.shade[1] - p.shade[0]) * Math.min(1, t * 2.2), p.seed], n * 4); n++;
    }
    this.list = this.list.filter((p) => p.age < p.life); this.mesh.geometry.instanceCount = n; this.at.needsUpdate = this.look.needsUpdate = true;
  }
}
