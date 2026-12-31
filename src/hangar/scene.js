// The hangar: the helicopter in the mist with everything it can carry on the floor in front of it. It has its own small picture and its own
// renderer, made when the page opens and thrown away before a mission starts, so that nothing of it is left while the game runs.
import * as T from '../../vendor/three.module.js';
import { shapes, spread, merge, away, LAYERS } from './arms3d.js';
import { helicopter } from './helicopter.js';
const AMBER = 0xffc845, PLAIN = 0xf4f6f4, FOV = 33.5, WIDEST = 2.1, TAP = 26; // TAP: how far beside a weapon a finger may land, in points
// Where the camera stands for the whole floor and close to one layer. to: what it looks at.
const VIEW = { all: { at: [0, 4.7, 17.8], to: [0, -0.36, 0] }, missile: { at: [0, 3.5, 9.9], to: [0, -0.7, -3] }, rocket: { at: [0, 3.7, 12.5], to: [0, -1.05, 1] }, gun: { at: [0, 3.4, 14.9], to: [0, -1.05, 4.4] } };
let steps = 0; // how far this phone had to be helped along so far. Kept for the next time the hangar opens.
const ease = (t) => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;

export class Hangar {
  // names: what is painted on the floor for each weapon. onPick(id or null): the player tapped a weapon, or beside them.
  constructor(canvas, names, onPick) {
    this.canvas = canvas; this.names = names; const R = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.25; this.sharp = Math.min(2, devicePixelRatio); this.late = []; this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.scene = new T.Scene(); this.scene.background = new T.Color(0x0a0f14); this.scene.fog = new T.FogExp2(0x101820, 0.034); this.camera = new T.PerspectiveCamera(FOV, 2, 0.1, 90);
    this.from = this.to = VIEW.all; this.t = 1; this.shift = [0, 0]; this.panel = 0; let seed = 7; this.rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.room(); this.mist(); this.arms(); for (let i = 0; i < steps; i++) this.lighten(); this.fit();
    canvas.onclick = (e) => onPick(this.under(e.offsetX, e.offsetY)); // not when the finger lifts: the click that follows would press whatever has just opened under it
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.onLost?.(); });
  }
  async load() { const m = await helicopter(this.renderer.capabilities.getMaxAnisotropy()); if (this.gone) return; this.scene.add(m); this.scene.updateMatrixWorld(true); this.renderer.compile(this.scene, this.camera); }
  // ---------- What is in it ----------
  canvasOf(w, h, draw, repeat) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); return t; }
  blob(g, x, y, r, colour) { const h = g.createRadialGradient(x, y, 0, x, y, r); h.addColorStop(0, colour); h.addColorStop(1, colour.slice(0, 7) + '00'); g.fillStyle = h; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  room() {
    const s = this.scene, rnd = this.rnd, n = 1024;
    const cement = this.canvasOf(n, n, (g) => { g.fillStyle = '#6c7073'; g.fillRect(0, 0, n, n); for (let i = 0; i < 260; i++) this.blob(g, rnd() * n, rnd() * n, 20 + rnd() * 130, rnd() < 0.5 ? '#4a4e5022' : '#8f94961c'); for (let i = 0; i < 16; i++) this.blob(g, rnd() * n, rnd() * n, 12 + rnd() * 42, '#15181a66'); for (let i = 0; i < 6000; i++) { g.fillStyle = rnd() < 0.5 ? '#0002' : '#fff1'; g.fillRect(rnd() * n, rnd() * n, 2, 2); } g.strokeStyle = '#2a2d2f'; g.lineWidth = 5; g.strokeRect(0, 0, n, n); }, true);
    cement.repeat.set(9, 9); const floor = new T.Mesh(new T.PlaneGeometry(64, 64).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: cement, roughness: 0.62, metalness: 0.05 })); s.add(floor);
    const ribs = Array.from({ length: 6 }, (_, k) => [new T.TorusGeometry(13.5, 0.2, 5, 28, Math.PI).scale(1, 0.72, 1).translate(0, 0, -16 + k * 5.2), 0x35424d]);
    s.add(new T.Mesh(merge([...ribs, [new T.PlaneGeometry(40, 16).translate(0, 8, -17), 0x27313a]]), new T.MeshLambertMaterial({ vertexColors: true })));
    s.add(new T.Mesh(new T.CylinderGeometry(13.7, 13.7, 44, 28, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, 0.72, 1), new T.MeshLambertMaterial({ color: 0x1a2229, side: T.BackSide })));
    s.add(new T.HemisphereLight(0x7f9ab0, 0x1b1e20, 0.75));
    for (const [x, y, z, tz, i, c, a] of [[0, 9, 4, 1, 260, 0xcfe4f5, 0.6], [-7, 10, -13, -3, 230, 0x79b0e0, 0.8], [8, 10, -13, -3, 200, 0x8bb9dd, 0.8], [0, 8, 13, 7, 210, 0xffe6c2, 0.75]]) { const l = new T.SpotLight(c, i, 40, a, 0.8, 1.4); l.position.set(x, y, z); l.target.position.set(0, 0, tz); s.add(l, l.target); }
  }
  // Three broad sheets behind the helicopter, each drifting at its own pace. The edges are soft on all sides but the ends, which wrap around.
  mist() {
    const rnd = this.rnd, w = 1024, h = 256, bank = this.canvasOf(w, h, (g) => { for (let i = 0; i < 150; i++) { const x = rnd() * w, r = 26 + rnd() * 62, low = rnd() ** 1.5, y = h - r * 0.7 - low * (h - 2 * r * 0.8); for (const d of [-w, 0, w]) this.blob(g, x + d, Math.max(r, Math.min(h - r, y)), r, '#ffffff1c'); } }, true); bank.wrapT = T.ClampToEdgeWrapping;
    this.banks = [[-15.5, 46, 11, 0.62, 0.0035, 0], [-12, 38, 7, 0.6, -0.0055, 0.37], [-9, 32, 3.8, 0.5, 0.008, 0.71]].map(([z, wide, tall, o, pace, start]) => { const map = bank.clone(); map.needsUpdate = true; map.repeat.set(wide / tall / 5, 1); map.offset.x = start; const m = new T.Mesh(new T.PlaneGeometry(wide, tall), new T.MeshBasicMaterial({ map, color: 0xa9c6da, opacity: o, transparent: true, depthWrite: false, fog: false })); m.position.set(0, tall / 2 - 0.15, z); m.renderOrder = 1; this.scene.add(m); return { map, pace, m }; });
  }
  arms() {
    const s = this.scene, kinds = shapes(), body = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.4 }), m4 = new T.Matrix4(), shade = [[0, -2.2, 7.6, 15, 0.85]]; this.spots = spread(kinds); this.rings = {}; this.paint = {};
    for (const [id, S] of Object.entries(this.spots)) {
      const K = kinds[id], mesh = new T.InstancedMesh(merge(K.parts), body, S.spots.length); S.spots.forEach(([x, z], i) => mesh.setMatrixAt(i, m4.makeTranslation(x, K.r, z))); mesh.frustumCulled = false; s.add(mesh);
      const xs = S.patch.map((p) => p[0]), zs = S.patch.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs); shade.push([(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) * 1.25, (z1 - z0) * 1.2, 0.5]);
      const ring = new T.Mesh(merge(S.patch.map(([ax, az], i) => { const [bx, bz] = S.patch[(i + 1) % S.patch.length]; return [new T.PlaneGeometry(0.055, Math.hypot(bx - ax, bz - az) + 0.055).rotateX(-Math.PI / 2).rotateY(Math.atan2(bx - ax, bz - az)).translate((ax + bx) / 2, 0.02, (az + bz) / 2), 0xffffff]; })), new T.MeshBasicMaterial({ fog: false })); ring.visible = false; s.add(this.rings[id] = ring);
    }
    // One dark patch under everything that lies or stands there, instead of real shadows.
    const soft = this.canvasOf(64, 64, (g) => this.blob(g, 32, 32, 32, '#000000ff')), P = [], U = [], C = []; for (const [x, z, w, d, o] of shade) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { P.push(x + (u - 0.5) * w, 0.012, z - (v - 0.5) * d); U.push(u, v); C.push(1, 1, 1, o); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 4)); s.add(new T.Mesh(g, new T.MeshBasicMaterial({ map: soft, vertexColors: true, transparent: true, depthWrite: false, fog: false })));
    const eye = new T.PerspectiveCamera(FOV, 844 / 390, 0.1, 100); eye.position.set(...VIEW.all.at); eye.lookAt(...VIEW.all.to); eye.updateMatrixWorld(); eye.updateProjectionMatrix(); for (const id in this.spots) this.write(id, eye);
  }
  // Names like road markings: stretched away from the player, so that from where the player stands they have their normal shape and all the same size. The line follows the V, the letters stand upright.
  write(id, eye) {
    const S = this.spots[id], x = S.mid, cap = 11, W = 844, H = 390, text = this.names[id].toUpperCase(), font = '900 104px "Arial Narrow", "Roboto Condensed", "Avenir Next Condensed", Impact, sans-serif', seen = (x, z) => { const v = new T.Vector3(x, 0.016, z).project(eye); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
    const probe = document.createElement('canvas').getContext('2d'); probe.font = font; const long = probe.measureText(text).width + text.length * 5, w = Math.ceil(long) + 60;
    const map = this.canvasOf(w, 140, (g) => { g.font = font; if ('letterSpacing' in g) g.letterSpacing = '5px'; g.lineJoin = 'round'; g.shadowColor = '#000'; g.shadowBlur = 16; g.strokeStyle = 'rgba(8,10,12,.62)'; g.lineWidth = 20; g.strokeText(text, 30, 106); g.shadowBlur = 0; g.fillStyle = '#fff'; g.fillText(text, 30, 106); g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#23282b'; for (let i = 0; i < 90; i++) { g.globalAlpha = this.rnd() * 0.28; g.fillRect(this.rnd() * w, this.rnd() * 140, 1 + this.rnd() * 4, 1 + this.rnd() * 2); } });
    let deep = 0.2; for (let i = 0; i < 12; i++) deep *= cap / (seen(x, S.base(x) + deep)[1] - seen(x, S.base(x))[1]);
    const z = S.base(x) + deep, unit = seen(x + 0.5, z)[0] - seen(x - 0.5, z)[0], wide = Math.min(w * cap / 75 / unit, S.room), per = deep / 75, far = (z) => -new T.Vector3(0, 0.016, z).applyMatrix4(eye.matrixWorldInverse).z;
    const at = (dx, up) => { const z0 = S.base(x + dx) + deep, z1 = z0 - up * per; return [(x + dx) * far(z1) / far(z0), 0.016, z1]; }, q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute([at(-wide / 2, -34), at(wide / 2, -34), at(wide / 2, 106), at(-wide / 2, 106)].flat(), 3)); q.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); q.setIndex([0, 1, 2, 0, 2, 3]);
    const m = this.paint[id] = new T.Mesh(q, new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false })); m.renderOrder = 2; this.scene.add(m);
  }
  // ---------- What the player does with it ----------
  // fitted: the ids of what the loadout carries. seen: the one being looked at, or null.
  mark(fitted, seen) { for (const id in this.rings) { const on = fitted.includes(id); this.rings[id].visible = on || id === seen; this.rings[id].material.color.set(on ? AMBER : PLAIN); this.paint[id].material.color.set(on ? AMBER : PLAIN); } this.dirty = true; }
  // Walks to a weapon, or back to where everything is in view. panel: how many points of the picture's left side are covered.
  look(id, panel = 0) {
    const S = this.spots[id], V = S ? VIEW[S.slot] : VIEW.all, x = S ? S.mid * 0.8 : 0, was = this.pose(); this.from = was; this.to = { at: [x, V.at[1], V.at[2]], to: [x, V.to[1], V.to[2]] }; this.shift = [this.aside(), S ? panel / 2 : null]; this.panel = panel; this.t = this.still ? 1 : 0; this.dirty = true;
  }
  // How far the picture is moved to the right to stay clear of what covers its left side. For the whole floor (null): as far as its outermost name needs.
  aside() { const all = Math.max(15, this.panel + Math.min(0.69 * this.h, 0.328 * this.w) - this.w / 2 || 0), [a, b] = this.shift.map((v) => v ?? all); return mix(a, b, ease(this.t)); }
  pose() { const k = ease(this.t), m = (key) => this.from[key].map((v, i) => mix(v, this.to[key][i], k)); return { at: m('at'), to: m('to') }; }
  // The weapon under a finger: the nearest one within reach.
  under(x, y) {
    const v = new T.Vector3(); let best = null, least = TAP; for (const [id, S] of Object.entries(this.spots)) { const d = away(S.patch.map(([px, pz]) => { v.set(px, 0.1, pz).project(this.camera); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h]; }), x, y); if (d < least) { least = d; best = id; } } return best;
  }
  // ---------- Drawing ----------
  fit() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h || (w === this.w && h === this.h && this.sharp === this.was)) return; this.w = w; this.h = h; this.was = this.sharp; this.renderer.setPixelRatio(this.sharp); this.renderer.setSize(w, h, false); this.dirty = true; }
  frame(dt) {
    this.fit(); if (!this.w) return; if (this.t < 1) { this.t = Math.min(1, this.t + dt / 0.5); this.dirty = true; } if (!this.still) for (const b of this.banks) b.map.offset.x = (b.map.offset.x + b.pace * dt) % 1;
    const c = this.camera, { at, to } = this.pose(), aspect = this.w / this.h; c.aspect = aspect; c.fov = aspect < WIDEST ? 2 * Math.atan(Math.tan(FOV * Math.PI / 360) * WIDEST / aspect) * 180 / Math.PI : FOV; // on a narrower screen it steps back, so the outer weapons stay in view
    c.position.set(...at); c.lookAt(...to); c.setViewOffset(this.w, this.h, -this.aside(), aspect < WIDEST ? this.h * 0.045 : 0, this.w, this.h); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.renderer.render(this.scene, c); this.dirty = false;
  }
  // For a phone that cannot keep up, one step at a time: a coarser picture, no mist, coarser still, and in the end a camera that jumps instead of gliding.
  // Without mist nothing moves by itself, so then the picture is only drawn again when the player does something.
  lighten() { if (this.sharp > 1.5) this.sharp = 1.5; else if (this.banks.length) { for (const b of this.banks) b.m.visible = false; this.banks = []; } else if (this.sharp > 1) this.sharp = 1; else this.still = true; this.dirty = true; }
  // Thirty pictures a second while only the mist moves.
  run() {
    if (this.timer) return; let last = 0, drawn = 0; const tick = (now) => {
      this.timer = requestAnimationFrame(tick); const moving = this.t < 1 || this.dirty; if (document.hidden || (!moving && (this.still || !this.banks.length || now - drawn < 30))) { last = now; return; }
      const dt = Math.min(0.1, drawn ? (now - drawn) / 1000 : 0); this.frame(dt); if (last && now - last < 400) this.late.push(now - last); last = now; drawn = now;
      if (this.late.length >= 15) { const mid = this.late.sort((a, b) => a - b)[7]; this.late = []; if (mid > 40 && steps < 4) { steps++; this.lighten(); } }
    }; this.timer = requestAnimationFrame(tick);
  }
  rest() { cancelAnimationFrame(this.timer); this.timer = 0; }
  dispose() { this.gone = true; this.rest(); this.scene.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose(); m?.normalMap?.dispose(); m?.dispose(); } }); this.renderer.dispose(); this.renderer.forceContextLoss(); }
}
export { LAYERS };
