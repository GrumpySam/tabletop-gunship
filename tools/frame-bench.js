// Measures what one frame costs, for comparing versions. Open the game with ?debug, then in the console:
//   (await import('/tools/frame-bench.js')).bench(game)
// Draws at a phone's resolution with nothing hidden, and waits for the graphics card after each frame.
// A computer's numbers do not predict a phone's frame rate. They only show whether a change made frames cheaper.
export async function bench(game, { width = 2340, height = 1080, frames = 90, level = null, until = (s) => s.phase === 'hold' && s.phaseTime > 24 } = {}) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), R = game.renderer;
  await game.begin('mission', false); await wait(600); document.getElementById('place-set').click(); await wait(200); document.getElementById('place-set').click(); await wait(500);
  R.setAnimationLoop(null); const s = game.sim(), st = game.stage(), sight = game.sight(), gl = R.getContext(), px = new Uint8Array(4), V = game.camera.position.constructor, out = {};
  for (let n = 0; !until(s) && !s.outcome && n < 30000; n++) { for (const m of s.squad) m.hp = 100; s.step(null); if (n % 30 === 0) s.drain(); } s.drain();
  if (level) { sight.set(level); st.puffs.max = level.puffs; } R.setPixelRatio(1); R.setSize(width, height, false); game.camera.aspect = width / height; game.camera.updateProjectionMatrix();
  const draw = () => { const e = game.camera.projectionMatrix.elements; st.look?.(sight.pos, sight.quat, Math.hypot(1 / e[0], 1 / e[5]) / sight.zoom, sight.target.height); st.root.visible = true; const full = sight.draw(game.camera, [game.tracker()?.room]); st.root.visible = !full; R.info.autoReset = true; R.render(game.scene, game.camera); };
  const d = new V(0, 0.03, 0).applyQuaternion(st.root.quaternion).add(st.root.position).sub(game.camera.position).normalize(), yaw = Math.atan2(-d.x, -d.z), pitch = Math.asin(d.y);
  const T = game.tracker(); T.yaw = yaw; T.pitch = pitch; game.camera.rotation.set(pitch, yaw, 0, 'YXZ'); game.camera.updateMatrixWorld();
  for (const [name, zoom] of [['cannon', 3.6], ['atgm', 2]]) {
    const js = [], all = []; let tris = 0, calls = 0; for (let i = 0; i < frames + 20; i++) {
      if (i % 25 === 5) { const a = i; s.emit('impact', { x: s.center.x + Math.sin(a) * 14, y: 9, z: s.center.z + Math.cos(a) * 14, weapon: i % 50 === 5 ? 'atgm' : 'rockets' }); }
      for (const m of s.squad) m.hp = 100; const t = performance.now(); s.step(null); st.update(1 / 60); for (const e of s.drain()) st.handle(e); for (let k = 0; k < 40; k++) sight.track(1, game.camera, zoom, { steadyTau: 0, quickDeg: 1 }); draw(); const c = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const e = performance.now();
      if (i >= 20) { js.push(c - t); all.push(e - t); tris += sight.drawn.tris; calls += sight.drawn.calls; } if (i % 15 === 0) await wait(0);
    }
    const mid = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(2); out[name] = { js: mid(js), total: mid(all), p95: +all[all.length * 0.95 | 0].toFixed(2), tris: tris / frames | 0, calls: calls / frames | 0 };
  }
  out.picture = `${sight.target.width}x${sight.target.height}`; out.gpu = (() => { const x = gl.getExtension('WEBGL_debug_renderer_info'); return x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL); })(); return out;
}
