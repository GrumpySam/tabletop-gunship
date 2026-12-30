// The magnified gunsight. A phone's AR camera cannot zoom, so above 1x the battlefield is drawn again
// through a narrower lens and covers the camera picture. At 1x the real room shows through.
import * as THREE from '../../vendor/three.module.js';
export class Sight {
  constructor(renderer, scene, thermal) {
    Object.assign(this, { renderer, scene }); this.zoom = 1; this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.fresh = true; this.flash = 0;
    this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = false; this.cam.matrixWorldAutoUpdate = false;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 }); this.clear = new THREE.Color(thermal ? 0x0b0c0c : 0x5d6466);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: this.target.texture }, uPx: { value: new THREE.Vector2() }, uAlpha: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uHeat: { value: thermal ? 1 : 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tMap; uniform vec2 uPx; uniform float uAlpha, uTime, uFlash, uHeat; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tMap, vUv).rgb;
          if (uHeat > 0.5) { // soft focus, bleeding highlights, scan lines and dark corners
            vec3 b = vec3(0.0); for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; b += texture2D(tMap, vUv + vec2(cos(a), sin(a)) * uPx * (i % 2 == 0 ? 1.6 : 3.6)).rgb; }
            b *= 0.125; c = mix(c, b, 0.45) + max(b - 0.45, 0.0) * 0.35;
            c = c * 1.45 * (1.0 + uFlash * 0.8) + uFlash * 0.16;
            c *= 0.97 + 0.03 * sin(gl_FragCoord.y * 1.6 + uTime * 5.0);
            vec2 e = (vUv - 0.5) * vec2(1.0, 0.9); c *= 1.0 - smoothstep(0.32, 0.72, length(e)) * 0.75;
          }
          gl_FragColor = vec4(c, uAlpha);
          #include <colorspace_fragment>
          if (uHeat > 0.5) gl_FragColor.rgb += (fract(sin(dot(floor(gl_FragCoord.xy * 0.6) + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.055;
        }`,
      transparent: true, depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.quad.renderOrder = 999; this.quad.visible = false; scene.add(this.quad);
    this.p = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3();
  }
  // Follow the phone, steadied more the further the sight is zoomed in. Rounds use this same direction.
  track(dt, camera, want, steadyTau) {
    this.zoom = Math.abs(want - this.zoom) < 0.01 ? want : this.zoom + (want - this.zoom) * (1 - Math.exp(-dt / 0.06));
    camera.matrixWorld.decompose(this.p, this.q, this.s);
    const tau = steadyTau * (this.zoom - 1), k = this.fresh || tau < 1e-3 ? 1 : 1 - Math.exp(-dt / tau); this.fresh = false;
    this.pos.lerp(this.p, k); this.quat.slerp(this.q, k); this.flash *= Math.exp(-dt / 0.5); this.mat.uniforms.uTime.value += dt;
  }
  // Call once per frame, just before the normal render. Returns true when the sight covers the whole screen.
  draw(camera, hide) {
    const a = Math.max(0, Math.min(1, (this.zoom - 1.02) / 0.4)); this.quad.visible = false; if (a <= 0) return false;
    const r = this.renderer, xrCam = r.xr.isPresenting ? r.xr.getCamera().cameras[0] : null, lens = xrCam ?? camera;
    this.cam.projectionMatrix.copy(lens.projectionMatrix); const e = this.cam.projectionMatrix.elements; e[0] *= this.zoom; e[5] *= this.zoom; this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
    this.cam.matrixWorld.compose(this.pos, this.quat, this.s.set(1, 1, 1)); this.cam.matrixWorldInverse.copy(this.cam.matrixWorld).invert();
    const v = xrCam?.viewport, size = v ? { x: v.z, y: v.w } : r.getDrawingBufferSize(new THREE.Vector2()), f = Math.min(1, 1440 / Math.max(size.x, size.y)), w = Math.max(4, Math.round(size.x * f)), h = Math.max(4, Math.round(size.y * f));
    if (this.target.width !== w || this.target.height !== h) { this.target.setSize(w, h); this.mat.uniforms.uPx.value.set(1 / w, 1 / h); }
    const old = { target: r.getRenderTarget(), xr: r.xr.enabled, bg: this.scene.background, color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha() }, shown = hide.filter((o) => o?.visible);
    for (const o of shown) o.visible = false; this.scene.background = null; r.xr.enabled = false; r.setRenderTarget(this.target); r.setClearColor(this.clear, 1); r.clear(); r.render(this.scene, this.cam);
    r.setRenderTarget(old.target); r.setClearColor(old.color, old.alpha); r.xr.enabled = old.xr; this.scene.background = old.bg; for (const o of shown) o.visible = true;
    this.mat.uniforms.uAlpha.value = a; this.mat.uniforms.uFlash.value = this.flash; this.quad.visible = true; return a >= 1;
  }
  dispose() { this.quad.removeFromParent(); this.quad.geometry.dispose(); this.mat.dispose(); this.target.dispose(); }
}
