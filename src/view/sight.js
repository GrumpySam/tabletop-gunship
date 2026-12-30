// The magnified gunsight. A phone's AR camera cannot zoom, so above 1x the battlefield is drawn again
// through a narrower lens and covers the camera picture. At 1x the real room shows through.
// The picture is then finished like a thermal camera's: glow, automatic gain, soft focus, scan lines, grain.
import * as THREE from '../../vendor/three.module.js';
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', LEVELS = 4;
// The glow starts at a quarter of the picture's size: phones pay for every pixel of every pass.
// Each step halves the picture. rgb carries only what is bright enough to glow, a carries plain brightness.
const DOWN = `uniform sampler2D tMap; uniform vec2 uPx; uniform float uFirst, uKnee; varying vec2 vUv;
  vec4 tap(vec2 o) { vec4 c = min(texture2D(tMap, vUv + o * uPx), vec4(12.0)); if (uFirst > 0.5) { float l = dot(c.rgb, vec3(0.299, 0.587, 0.114)); c = vec4(c.rgb * smoothstep(uKnee, uKnee * 2.2, l), min(l, 2.0)); } return c; }
  void main() { gl_FragColor = tap(vec2(0.0)) * 0.25 + (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.1875; }`;
// Adds the wider glow back on the way up.
const UP = `uniform sampler2D tMap, tWide; uniform vec2 uPx; varying vec2 vUv;
  void main() { vec3 w = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0); w += texture2D(tWide, vUv + o * uPx).rgb * 0.1875; } w += texture2D(tWide, vUv).rgb * 0.25;
    vec4 c = texture2D(tMap, vUv); gl_FragColor = vec4(c.rgb + w * 0.9, c.a); }`;
// One pixel that remembers how bright the scene has been, so the gain takes a moment to recover from a blast.
const METER = `uniform sampler2D tMap, tWas; uniform float uK; varying vec2 vUv;
  void main() { float a = 0.0; for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) a += texture2D(tMap, (vec2(float(x), float(y)) + 0.5) / 4.0).a; gl_FragColor = vec4(vec3(mix(texture2D(tWas, vec2(0.5)).r, a / 16.0, uK)), 1.0); }`;
const FINISH = `uniform sampler2D tMap, tGlow, tSoft, tMeter; uniform vec2 uPx; uniform float uTime, uFlash, uHeat, uKey; varying vec2 vUv;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb, glow = texture2D(tGlow, vUv).rgb; vec2 e = (vUv - 0.5) * vec2(1.0, 0.86); float edge = length(e), tick = floor(uTime * 24.0), grain;
    vec2 cell = floor(gl_FragCoord.xy / max(1.0, 0.0016 / uPx.y * 0.9)); // about the same size on every screen
    grain = hash(cell + tick * 17.0) + hash(cell * 1.7 + tick * 31.0 + 9.0) - 1.0;
    if (uHeat > 0.5) {
      vec3 s = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0); s += texture2D(tMap, vUv + o * uPx * (0.5 + edge * 0.5)).rgb; }
      float l = mix(c.g, s.g * 0.25, 0.5), near = texture2D(tSoft, vUv).a; l = max(0.0, l + (min(l, 1.0) - min(near, 1.0)) * 0.38); // hot shapes get the dark halo of a real sensor
      l *= clamp(uKey / max(0.02, texture2D(tMeter, vec2(0.5)).r), 0.5, 2.6);
      l += glow.g * 0.5 + uFlash * 0.10;
      float v = 1.0 - exp(-l * 1.75); v = mix(v, v * v * (3.0 - 2.0 * v), 0.42);
      v *= 0.955 + 0.045 * sin(gl_FragCoord.y * 3.14159 / max(1.5, 0.00135 / uPx.y)); // scan lines
      v *= 1.0 + 0.030 * (hash(vec2(floor(vUv.y * 240.0), tick)) - 0.5) + 0.025 * smoothstep(0.06, 0.0, abs(fract(vUv.y + uTime * 0.07) - 0.5)); // uneven rows and a slow rolling bar
      v *= 1.0 - smoothstep(0.30, 0.68, edge) * 0.72; c = vec3(v);
    } else { c += glow * 0.22; c = min(c, 1.0) * (1.0 - smoothstep(0.38, 0.75, edge) * 0.4); }
    gl_FragColor = vec4(c, 1.0);
    gl_FragColor = sRGBTransferOETF(gl_FragColor);
    float lum = gl_FragColor.g; gl_FragColor.rgb += grain * (uHeat > 0.5 ? 0.075 * (1.0 - lum * 0.65) + 0.012 : 0.022);
  }`;
// The finished picture is stretched over the screen with a single lookup per screen pixel.
const SHOW = 'uniform sampler2D tMap; uniform float uAlpha; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb, uAlpha); }';
export class Sight {
  // now: { px, samples }, the picture's longest side and its edge smoothing.
  constructor(renderer, scene, thermal, now) {
    this.now = now;
    Object.assign(this, { renderer, scene }); this.zoom = 1; this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.fresh = true; this.flash = 0; this.dt = 1 / 60;
    this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = false; this.cam.matrixWorldAutoUpdate = false;
    const tex = (samples = 0) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: samples > 0 }), u = (value) => ({ value });
    this.makeTarget(); this.out = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.down = Array.from({ length: LEVELS }, () => tex()); this.up = Array.from({ length: LEVELS - 1 }, () => tex()); this.meter = [tex(), tex()]; for (const m of this.meter) m.setSize(1, 1);
    this.clear = new THREE.Color(thermal ? 0x0b0c0c : 0x5d6466); this.metered = false;
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false });
    this.pass = { down: pass(DOWN, { tMap: u(null), uPx: u(new THREE.Vector2()), uFirst: u(0), uKnee: u(thermal ? 0.75 : 0.95) }), up: pass(UP, { tMap: u(null), tWide: u(null), uPx: u(new THREE.Vector2()) }), meter: pass(METER, { tMap: u(null), tWas: u(null), uK: u(1) }) };
    this.mat = pass(FINISH, { tMap: u(this.target.texture), tGlow: u(this.up[0].texture), tSoft: u(this.down[0].texture), tMeter: u(null), uPx: u(new THREE.Vector2()), uTime: u(0), uFlash: u(0), uHeat: u(thermal ? 1 : 0), uKey: u(0.2) }); this.show = pass(SHOW, { tMap: u(this.out.texture), uAlpha: u(0) }); this.show.transparent = true;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.show); this.quad.frustumCulled = false; this.quad.renderOrder = 999; this.quad.visible = false; scene.add(this.quad);
    this.flat = new THREE.Scene(); this.sheet = new THREE.Mesh(this.quad.geometry, this.pass.down); this.sheet.frustumCulled = false; this.flat.add(this.sheet); this.eye = new THREE.Camera();
    this.p = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3();
  }
  // Eleven bits per colour is half the memory traffic of sixteen. Falls back where the phone cannot draw to it.
  makeTarget() {
    this.target?.dispose(); const small = !this.plain; this.target = new THREE.WebGLRenderTarget(4, 4, { ...(small ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType }), samples: this.now.samples, resolveDepthBuffer: false }); this.checked = !small;
    if (this.mat) this.mat.uniforms.tMap.value = this.target.texture;
  }
  set(now) { const redo = now.samples !== this.now.samples; this.now = now; if (redo) this.makeTarget(); }
  // Follow the phone, steadied more the further the sight is zoomed in. Rounds use this same direction.
  track(dt, camera, want, steadyTau) {
    this.zoom = Math.abs(want - this.zoom) < 0.01 ? want : this.zoom + (want - this.zoom) * (1 - Math.exp(-dt / 0.06));
    camera.matrixWorld.decompose(this.p, this.q, this.s); this.dt = dt;
    const tau = steadyTau * (this.zoom - 1), k = this.fresh || tau < 1e-3 ? 1 : 1 - Math.exp(-dt / tau); this.fresh = false;
    this.pos.lerp(this.p, k); this.quat.slerp(this.q, k); this.flash *= Math.exp(-dt / 0.5); this.mat.uniforms.uTime.value = (this.mat.uniforms.uTime.value + dt) % 600;
  }
  run(mat, to) { this.sheet.material = mat; this.renderer.setRenderTarget(to); this.renderer.render(this.flat, this.eye); }
  finish() {
    const { down, up, meter } = this.pass, D = this.down, U = this.up; let from = this.target;
    D.forEach((to, i) => { const n = down.uniforms; n.tMap.value = from.texture; n.uPx.value.set(1 / from.width, 1 / from.height); n.uFirst.value = i ? 0 : 1; this.run(down, to); from = to; });
    for (let i = LEVELS - 2; i >= 0; i--) { const n = up.uniforms, wide = i === LEVELS - 2 ? D[LEVELS - 1] : U[i + 1]; n.tMap.value = D[i].texture; n.tWide.value = wide.texture; n.uPx.value.set(1 / wide.width, 1 / wide.height); this.run(up, U[i]); }
    const n = meter.uniforms, [was, now] = this.meter; n.tMap.value = D[LEVELS - 1].texture; n.tWas.value = was.texture; n.uK.value = this.metered ? 1 - Math.exp(-this.dt / 0.45) : 1; this.metered = true;
    this.run(meter, now); this.meter.reverse(); this.mat.uniforms.tMeter.value = now.texture; this.run(this.mat, this.out);
  }
  // Call once per frame, just before the normal render. Returns true when the sight covers the whole screen.
  draw(camera, hide) {
    const a = Math.max(0, Math.min(1, (this.zoom - 1.02) / 0.4)); this.quad.visible = false; if (a <= 0) return false;
    const r = this.renderer, xrCam = r.xr.isPresenting ? r.xr.getCamera().cameras[0] : null, lens = xrCam ?? camera;
    this.cam.projectionMatrix.copy(lens.projectionMatrix); const e = this.cam.projectionMatrix.elements; e[0] *= this.zoom; e[5] *= this.zoom; this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
    this.cam.matrixWorld.compose(this.pos, this.quat, this.s.set(1, 1, 1)); this.cam.matrixWorldInverse.copy(this.cam.matrixWorld).invert();
    const v = xrCam?.viewport, size = v ? { x: v.z, y: v.w } : r.getDrawingBufferSize(this.size ??= new THREE.Vector2()), f = Math.min(1, this.now.px / Math.max(size.x, size.y)), w = Math.max(4, Math.round(size.x * f)), h = Math.max(4, Math.round(size.y * f));
    if (this.target.width !== w || this.target.height !== h) { this.target.setSize(w, h); this.out.setSize(w, h); this.mat.uniforms.uPx.value.set(1 / w, 1 / h); const half = (n, i) => Math.max(2, Math.round(n / 2 ** (i + 2))); [this.down, this.up].forEach((l) => l.forEach((t, i) => t.setSize(half(w, i), half(h, i)))); }
    const old = { target: r.getRenderTarget(), xr: r.xr.enabled, bg: this.scene.background, color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha() }, shown = hide.filter((o) => o?.visible);
    for (const o of shown) o.visible = false; this.scene.background = null; r.xr.enabled = false; r.setRenderTarget(this.target); r.setClearColor(this.clear, 1); this.mat.uniforms.uFlash.value = this.flash; r.render(this.scene, this.cam);
    if (!this.checked) { this.checked = true; const gl = r.getContext(); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.plain = true; this.makeTarget(); this.target.setSize(w, h); r.setRenderTarget(this.target); r.render(this.scene, this.cam); } }
    this.drawn = { calls: r.info.render.calls, tris: r.info.render.triangles }; this.finish();
    r.setRenderTarget(old.target); r.setClearColor(old.color, old.alpha); r.xr.enabled = old.xr; this.scene.background = old.bg; for (const o of shown) o.visible = true;
    this.show.uniforms.uAlpha.value = a; this.quad.visible = true; return a >= 1;
  }
  dispose() { this.quad.removeFromParent(); this.quad.geometry.dispose(); this.mat.dispose(); this.show.dispose(); for (const m of Object.values(this.pass)) m.dispose(); for (const t of [this.target, this.out, ...this.down, ...this.up, ...this.meter]) t.dispose(); }
}
