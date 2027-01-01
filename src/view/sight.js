// The magnified gunsight. A phone's AR camera cannot zoom, so above 1x the battlefield is drawn again
// through a narrower lens and covers the camera picture. At 1x the real room shows through.
// The picture is then finished like a thermal camera's: glow, automatic gain, soft focus, scan lines, grain.
// Phones pay dearly for every change of drawing target, so there are only three: the picture, a quarter-size
// copy and a sixteenth-size copy. The finishing is done while putting the picture on the screen.
import * as THREE from '../../vendor/three.module.js';
import { noiseTexture } from './noise.js';
import { Gauge } from './reticle.js';
import { Marker } from './marker.js';
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// Shrinks to a quarter. rgb keeps only what is bright enough to glow, a keeps plain brightness.
const DOWN = `precision mediump float; uniform sampler2D tMap; uniform highp vec2 uPx; uniform float uFirst, uKnee; varying highp vec2 vUv;
  vec4 tap(vec2 o) { vec4 c = min(texture2D(tMap, vUv + o * uPx), vec4(12.0)); if (uFirst > 0.5) { float l = dot(c.rgb, vec3(0.299, 0.587, 0.114)); c = vec4(c.rgb * smoothstep(uKnee, uKnee * 2.2, l), min(l, 2.0)); } return c; }
  void main() { gl_FragColor = (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.25; }`;
// One pixel that remembers how bright the scene has been, so the gain takes a moment to recover from a blast.
const METER = `uniform sampler2D tMap, tWas; uniform float uK; varying vec2 vUv;
  void main() { float a = 0.0; for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) a += texture2D(tMap, (vec2(float(x), float(y)) + 0.5) / 4.0).a; gl_FragColor = vec4(vec3(mix(texture2D(tWas, vec2(0.5)).r, a / 16.0, uK)), 1.0); }`;
const FINISH_VERT = 'varying vec2 vUv; varying float vGain; uniform sampler2D tMeter; uniform float uKey; void main() { vUv = uv; vGain = clamp(uKey / max(0.02, texture2D(tMeter, vec2(0.5)).r), 0.5, 2.6); gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FINISH = `precision mediump float; uniform sampler2D tMap, tGlow, tWide, tNoise; uniform highp vec2 uPx, uGrain, uShift; uniform float uAlpha, uFlash, uRoll, uLine, uSide; uniform vec3 uOurs; varying highp vec2 vUv; varying float vGain;
  void main() {
    vec4 near = texture2D(tGlow, vUv), wide = texture2D(tWide, vUv); vec2 e = (vUv - 0.5) * vec2(1.0, 0.86); float edge = dot(e, e), grain = texture2D(tNoise, vUv * uGrain + uShift).b - 0.5;
      vec4 sharp = texture2D(tMap, vUv + uPx * 0.45) + texture2D(tMap, vUv - uPx * 0.45); float l = sharp.g * 0.5, ours = max(0.0, sharp.b * 0.5 - l); l = max(0.0, l + (min(l, 1.0) - min(near.a, 1.0)) * 0.38); // hot shapes get the dark halo of a real sensor
      ours = ours * vGain + max(0.0, near.b - near.g + (wide.b - wide.g) * 1.9) * 0.55; l = l * vGain + (near.g + wide.g * 1.9) * 0.55 + uFlash * 0.10; // ours: how much of this light comes from your own side
      float v = 1.0 - exp(-l * 1.75); v = mix(v, v * v * (3.0 - 2.0 * v), 0.42);
      highp float down = mix(vUv.y, vUv.x, uSide), row = down * uLine; v *= 0.955 + 0.045 * sin(row); // scan lines
      v *= 1.0 + 0.025 * smoothstep(0.06, 0.0, abs(fract(down + uRoll) - 0.5)); // a slow rolling bar
      vec3 c = mix(vec3(1.0), uOurs, smoothstep(0.2, 0.75, ours / max(l, 0.001))) * (v * (1.0 - smoothstep(0.09, 0.46, edge) * 0.72));
    gl_FragColor = vec4(c, uAlpha);
    #include <colorspace_fragment>
    gl_FragColor.rgb += grain * (0.13 * (1.0 - gl_FragColor.g * 0.65) + 0.02);
  }`;
const BLUE = [0.19, 0.54, 1.25]; // red, green and blue of your own side, as shares of how bright it is
// The zoom to use. height: how far the phone is above the battlefield, in battlefield metres, or null sitting down. taste: the player's own setting. twice: the 2× button.
export function zoomFor(height, view, taste = 1, twice = false) { return Math.max(view.least, taste * (height === null ? view.seated : view.zoom * Math.min(1, Math.max(0.2, height / view.height) ** view.ease))) * (twice ? view.twice : 1); }
export class Sight {
  // now: { px, samples }, the picture's longest side and its edge smoothing.
  constructor(renderer, scene, now) {
    this.now = now; this.beat = 0; Object.assign(this, { renderer, scene }); this.zoom = 1; this.side = false; this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.fresh = true; this.flash = 0; this.dt = 1 / 60; this.time = 0;
    this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = false; this.cam.matrixWorldAutoUpdate = false;
    const tex = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), u = (value) => ({ value });
    this.makeTarget(); this.quarter = tex(); this.wide = tex(); this.meter = [tex(), tex()]; for (const m of this.meter) m.setSize(1, 1);
    this.clear = new THREE.Color(0x0b0c0c); this.metered = false;
    const pass = (fragmentShader, uniforms, vertexShader = VERT) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false });
    this.pass = { down: pass(DOWN, { tMap: u(null), uPx: u(new THREE.Vector2()), uFirst: u(0), uKnee: u(0.75) }), meter: pass(METER, { tMap: u(null), tWas: u(null), uK: u(1) }) };
    this.mat = pass(FINISH, { tMap: u(this.target.texture), tGlow: u(this.quarter.texture), tWide: u(this.wide.texture), tMeter: u(null), tNoise: u(noiseTexture()), uPx: u(new THREE.Vector2()), uGrain: u(new THREE.Vector2()), uShift: u(new THREE.Vector2()), uAlpha: u(0), uFlash: u(0), uRoll: u(0), uLine: u(1), uSide: u(0), uOurs: u(new THREE.Color(...BLUE)), uKey: u(0.2) }, FINISH_VERT); this.mat.transparent = true;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.quad.matrixAutoUpdate = false; this.quad.renderOrder = 999; this.quad.visible = false; scene.add(this.quad); this.gauge = new Gauge(); this.marker = new Marker(); this.goal = null; this.page = { wide: 800, high: 400 }; this.quad.add(this.gauge.mesh, this.marker.mesh);
    this.flat = new THREE.Scene(); this.flat.matrixWorldAutoUpdate = false; this.sheet = new THREE.Mesh(this.quad.geometry, this.pass.down); this.sheet.frustumCulled = false; this.flat.add(this.sheet); this.eye = new THREE.Camera(); this.eye.matrixWorldAutoUpdate = false;
    this.p = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.size = new THREE.Vector2(); this.was = new THREE.Color();
  }
  // Eleven bits per colour is half the memory traffic of sixteen. Falls back where the phone cannot draw to it.
  makeTarget() {
    this.target?.dispose(); const small = !this.plain; this.target = new THREE.WebGLRenderTarget(4, 4, { ...(small ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType }), samples: this.now.samples, resolveDepthBuffer: false }); this.checked = !small;
    if (this.mat) this.mat.uniforms.tMap.value = this.target.texture;
  }
  set(now) { const redo = now.samples !== this.now.samples; this.now = now; if (redo) this.makeTarget(); }
  // Follow the phone, steadied more the further the sight is zoomed in. Rounds use this same direction.
  // aim: { steadyTau, quickDeg }. Small movements are hand shake and are smoothed; a real turn is followed at once.
  track(dt, camera, want, aim) {
    this.zoom = Math.abs(want - this.zoom) < 0.01 ? want : this.zoom + (want - this.zoom) * (1 - Math.exp(-dt / 0.06));
    camera.matrixWorld.decompose(this.p, this.q, this.s); this.dt = dt; this.time = (this.time + dt) % 600;
    const off = this.quat.angleTo(this.q) * 57.3 / aim.quickDeg, tau = aim.steadyTau * (this.zoom - 1) / (1 + off * off), k = this.fresh || tau < 1e-3 ? 1 : 1 - Math.exp(-dt / tau); this.fresh = false;
    this.shake = (this.shake ?? 0) * Math.exp(-dt / 0.07); this.pos.lerp(this.p, k); this.quat.slerp(this.q, k); this.flash *= Math.exp(-dt / 0.5);
  }
  // Recoil and blasts shake the picture, not the aim. n: screen pixels, on a 400 pixel high screen.
  jolt(n) { this.shake = Math.min(12, Math.max(this.shake ?? 0, n)); }
  run(mat, to) { this.sheet.material = mat; this.renderer.setRenderTarget(to); this.renderer.render(this.flat, this.eye); }
  shrink(from, to, first) { const n = this.pass.down.uniforms; n.tMap.value = from.texture; n.uPx.value.set(1 / from.width, 1 / from.height); n.uFirst.value = first; this.run(this.pass.down, to); }
  // Call once per frame, just before the normal render. Returns true when the sight covers the whole screen.
  draw(camera, hide) {
    const a = Math.max(0, Math.min(1, (this.zoom - 1.02) / 0.4)); this.quad.visible = false; if (a <= 0) return false;
    const r = this.renderer, xrCam = r.xr.isPresenting ? r.xr.getCamera().cameras[0] : null, lens = xrCam ?? camera;
    this.cam.projectionMatrix.copy(lens.projectionMatrix); const e = this.cam.projectionMatrix.elements; e[0] *= this.zoom; e[5] *= this.zoom; if (this.shake > 0.05) { const i = this.side ? 9 : 8; e[i] += (Math.random() - 0.5) * this.shake / 400; e[17 - i] += (Math.random() - 0.3) * this.shake / 200; } this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
    this.cam.matrixWorld.compose(this.pos, this.quat, this.s.set(1, 1, 1)); this.cam.matrixWorldInverse.copy(this.cam.matrixWorld).invert(); this.marker.place(this.goal, this.cam, this.dt, this.page);
    const v = xrCam?.viewport; if (v) this.size.set(v.z, v.w); else r.getDrawingBufferSize(this.size); const f = Math.min(1, this.now.px / Math.max(this.size.x, this.size.y)), w = Math.max(4, Math.round(this.size.x * f)), h = Math.max(4, Math.round(this.size.y * f)), n = this.mat.uniforms;
    if (this.target.width !== w || this.target.height !== h) { this.target.setSize(w, h); n.uPx.value.set(1 / w, 1 / h); this.quarter.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); this.wide.setSize(Math.max(2, w >> 4), Math.max(2, h >> 4)); }
    const rows = Math.min(this.size.y, 420); n.uGrain.value.set(rows * this.size.x / this.size.y / 256, rows / 256); n.uSide.value = this.side ? 1 : 0; n.uLine.value = Math.PI * Math.min((this.side ? this.size.x : this.size.y) / 1.5, 330);
    const old = r.getRenderTarget(), xr = r.xr.enabled, bg = this.scene.background, alpha = r.getClearAlpha(), shown = hide.filter((o) => o?.visible); r.getClearColor(this.was);
    for (const o of shown) o.visible = false; this.scene.background = null; r.xr.enabled = false; r.setRenderTarget(this.target); r.setClearColor(this.clear, 1); r.render(this.scene, this.cam);
    if (!this.checked) { this.checked = true; const gl = r.getContext(); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.plain = true; this.makeTarget(); this.target.setSize(w, h); r.setRenderTarget(this.target); r.render(this.scene, this.cam); } }
    this.drawn = { calls: r.info.render.calls, tris: r.info.render.triangles };
    this.shrink(this.target, this.quarter, 1); this.shrink(this.quarter, this.wide, 0);
    if (this.beat++ % 6 === 0) { const m = this.pass.meter.uniforms, [was, now] = this.meter; m.tMap.value = this.wide.texture; m.tWas.value = was.texture; m.uK.value = this.metered ? 1 - Math.exp(-this.dt * 6 / 0.45) : 1; this.metered = true; this.run(this.pass.meter, now); this.meter.reverse(); n.tMeter.value = now.texture; }
    r.setRenderTarget(old); r.setClearColor(this.was, alpha); r.xr.enabled = xr; this.scene.background = bg; for (const o of shown) o.visible = true;
    const tick = Math.floor(this.time * 24); n.uShift.value.set((tick * 0.6180339) % 1, (tick * 0.7548776) % 1); n.uRoll.value = (this.time * 0.07) % 1; n.uFlash.value = this.flash; n.uAlpha.value = a; this.quad.visible = true; return a >= 1;
  }
  dispose() { this.quad.removeFromParent(); this.quad.geometry.dispose(); this.mat.dispose(); this.gauge.mesh.geometry.dispose(); this.gauge.mesh.material.dispose(); this.marker.dispose(); for (const m of Object.values(this.pass)) m.dispose(); for (const t of [this.target, this.quarter, this.wide, ...this.meter]) t.dispose(); }
}
