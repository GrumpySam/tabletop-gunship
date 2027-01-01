// Shows the player what the squad needs destroyed: pulsing corner brackets round it while it is in the picture, otherwise an arrow near the crosshair that points the
// way there. Drawn over the picture, and placed with the same lens, so it never lags behind.
import * as THREE from '../../vendor/three.module.js';
export const MARK = { least: 26, most: 105, pad: 1.15, ring: 104, room: 30, edge: [0.8, 0.74], colour: 0xffc23d }; // smallest and largest half width of the brackets, in screen pixels, and the room round the target; how far the arrow is from the crosshair, and its room; how much of the picture counts as in view: not what lies behind the buttons and texts along its edges
const P = new THREE.Vector3(), Q = new THREE.Vector3();
// Where a point of the world is in the picture. x, y: -1 to 1. Behind the phone it gives the way to turn.
export function spot(point, cam) {
  const e = cam.projectionMatrix.elements; P.copy(point).applyMatrix4(cam.matrixWorldInverse); const d = -P.z, w = Math.max(0.0001, Math.abs(d)), x = (e[0] * P.x + e[8] * P.z) / w, y = (e[5] * P.y + e[9] * P.z) / w;
  return d > 0 ? { x, y, far: d, in: Math.abs(x) < MARK.edge[0] && Math.abs(y) < MARK.edge[1] } : { x: e[0] * P.x / w, y: e[5] * P.y / w, far: w, in: false };
}
export class Marker {
  constructor() {
    const u = (value) => ({ value }); this.goal = null; this.time = 0; this.u = { uAt: u(new THREE.Vector2()), uSize: u(new THREE.Vector2()), uWay: u(0), uTurn: u(new THREE.Vector2(1, 0)), uHalf: u(40), uRoom: u(50), uArrow: u(0), uPulse: u(0), uColour: u(new THREE.Color(MARK.colour)) };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'uniform vec2 uSize, uAt; uniform float uWay; varying vec2 vP; void main() { vP = position.xy; vec2 p = uWay == 0.0 ? vP : vec2(vP.y, -vP.x) * uWay; gl_Position = vec4(uAt + p * uSize, 0.0, 1.0); }',
      fragmentShader: `precision highp float; uniform float uHalf, uRoom, uArrow, uPulse; uniform vec2 uTurn; uniform vec3 uColour; varying vec2 vP;
        float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
        float chevron(vec2 p, float w, float h, float t) { p.x = abs(p.x); vec2 a = vec2(0.0), b = vec2(w, h), q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)) - t; }
        void main() {
          vec2 p = vP * uRoom; float d;
          if (uArrow > 0.5) { p = vec2(p.x * uTurn.y - p.y * uTurn.x, p.x * uTurn.x + p.y * uTurn.y); p.y += uPulse * 4.0 - 2.0; d = min(chevron(vec2(p.x, 13.0 - p.y), 14.0, 13.0, 2.6), chevron(vec2(p.x, 1.0 - p.y), 14.0, 13.0, 2.6)); }
          else {
            float h = uHalf + uPulse * 5.0, arm = max(8.0, h * 0.34); vec2 q = abs(p); d = min(box(q - vec2(h - arm * 0.5, h), vec2(arm * 0.5 + 1.5, 1.7)), box(q - vec2(h, h - arm * 0.5), vec2(1.7, arm * 0.5 + 1.5)));
            d = min(d, chevron(vec2(p.x, p.y - h - 7.0 - uPulse * 3.0), 8.0, 7.0, 2.2));
          }
          float on = 1.0 - smoothstep(-0.7, 0.7, d), dark = (1.0 - smoothstep(0.4, 2.6, d)) * 0.5, a = max(on, dark); if (a < 0.01) discard; gl_FragColor = vec4(uColour * on / a, a);
          #include <colorspace_fragment>
        }` })); Object.assign(this.mesh, { frustumCulled: false, matrixAutoUpdate: false, renderOrder: 1001, visible: false });
  }
  // goal: { point, r }: the middle of the target and how large it is, in the world of the phone, or null. page: { wide, high, way }, the screen in pixels and which way up the player holds it.
  place(goal, cam, dt, { wide, high, way = 0 }) {
    this.time += dt; this.mesh.visible = !!goal; if (!goal) return null; const u = this.u, s = spot(goal.point, cam), e = cam.projectionMatrix.elements, pulse = 0.5 + 0.5 * Math.sin(this.time * 6.5); u.uWay.value = way; u.uPulse.value = pulse; u.uArrow.value = s.in ? 0 : 1;
    if (s.in) { const half = Math.max(MARK.least, Math.min(MARK.most, goal.r * MARK.pad * e[5] / s.far * high / 2)); u.uHalf.value = half; u.uRoom.value = half + 26; u.uAt.value.set(s.x, s.y); }
    else { const x = s.x * wide, y = s.y * high, l = Math.hypot(x, y) || 1, a = x / l, b = y / l; u.uRoom.value = MARK.room; u.uAt.value.set(a * MARK.ring * 2 / wide, b * MARK.ring * 2 / high); way ? u.uTurn.value.set(-b * way, a * way) : u.uTurn.value.set(a, b); } // turned as the player sees it
    u.uSize.value.set(2 * u.uRoom.value / wide, 2 * u.uRoom.value / high); return s;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
