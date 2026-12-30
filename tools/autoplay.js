// Lets a bot play through the real on-screen buttons. On a ?debug page without AR, run in the console:
//   (await import('/tools/autoplay.js')).autoplay(game)
export function autoplay(game) {
  const fire = document.getElementById('fire'), btn = document.getElementById('weapon'), keys = ['cannon', 'rockets', 'atgm'], log = [];
  let down = false;
  const ev = (n) => fire.dispatchEvent(new PointerEvent(n, { pointerId: 1, bubbles: true }));
  const tick = () => {
    const s = game.sim(), t = game.tracker(), st = game.stage();
    if (!s || !t || !st || s.outcome) { if (down) ev('pointerup'); return; }
    if (log.at(-1)?.[0] !== s.phase) log.push([s.phase, Math.round(s.time)]);
    const eye = st.toSim(t.pos, new game.camera.position.constructor(0, -1, 0)).origin;
    let best = null, top = -Infinity;
    for (const e of s.enemies) {
      if (!s.inView(e.x, e.z, 0.97) || !s.visible(eye, e)) continue;
      const v = { armour: 42, soft: 28, soldier: 14 }[e.type] - Math.hypot(e.x - s.center.x, e.z - s.center.z);
      if (v > top) { top = v; best = e; }
    }
    const V = game.camera.position.constructor;
    const p = best ? new V((best.x - s.center.x) / st.k, 0.012 + s.aimTargets().find((q) => q.x === best.x && q.z === best.z).y / st.k, (best.z - s.center.z) / st.k) : new V(0, 0, 0);
    const d = p.applyQuaternion(st.root.quaternion).add(st.root.position).sub(t.pos).normalize();
    const yaw = Math.atan2(-d.x, -d.z), pitch = Math.asin(d.y);
    t.yaw += (yaw - t.yaw) * 0.15; t.pitch += (pitch - t.pitch) * 0.15;
    let want = false;
    if (best) {
      const w = s.weapons;
      const k = best.type === 'armour' ? (w.atgm.reload <= 0 ? 2 : 1) : best.type === 'soft' && w.rockets.reload <= 0 ? 1 : 0;
      while (game.g.weapon !== keys[k]) btn.click();
      want = Math.abs(yaw - t.yaw) + Math.abs(pitch - t.pitch) < 0.012 && !(k === 2 && down);
    }
    if (want !== down) { down = want; ev(want ? 'pointerdown' : 'pointerup'); }
    requestAnimationFrame(tick);
  };
  tick();
  return log;
}
