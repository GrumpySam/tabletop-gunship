// The simulation moves in fixed steps of 1/60 s, but phones draw at their own pace. Without this, some frames
// repeat a position and others skip one, and all movement judders. Each frame shows the moment between the last two steps.
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k, far = 6; // further than this in one step is a jump, not movement
const list = [], things = (s) => { list.length = 0; list.push(s.center, s.transport); for (const m of s.squad) list.push(m); for (const e of s.enemies) list.push(e); for (const h of s.hulks) list.push(h); return list; };
export function keep(s) { for (const o of things(s)) { o.x0 = o.x; o.z0 = o.z; o.yaw0 = o.yaw; o.hull0 = o.hull; } for (const { pos } of s.shots) { pos.x0 = pos.x; pos.y0 = pos.y; pos.z0 = pos.z; } s.transport.y0 = s.transport.y; }
export function show(s, k, draw) {
  k = Math.max(0, Math.min(1, k)); const all = things(s);
  for (const o of all) { o.x1 = o.x; o.z1 = o.z; o.yaw1 = o.yaw; o.hull1 = o.hull; if (o.x0 === undefined || Math.abs(o.x - o.x0) + Math.abs(o.z - o.z0) > far) continue; o.x = o.x0 + (o.x - o.x0) * k; o.z = o.z0 + (o.z - o.z0) * k; if (o.yaw !== undefined) o.yaw = turn(o.yaw0, o.yaw, k); if (o.hull0 !== undefined) o.hull = turn(o.hull0, o.hull, k); }
  const t = s.transport, ty = t.y; if (t.y0 !== undefined) t.y = t.y0 + (t.y - t.y0) * k;
  const flying = s.shots.map(({ pos: p }) => { const real = [p.x, p.y, p.z]; if (p.x0 !== undefined) { p.x = p.x0 + (p.x - p.x0) * k; p.y = p.y0 + (p.y - p.y0) * k; p.z = p.z0 + (p.z - p.z0) * k; } return [p, real]; });
  try { draw(); } finally { for (const o of all) { o.x = o.x1; o.z = o.z1; o.yaw = o.yaw1; if (o.hull1 !== undefined) o.hull = o.hull1; } t.y = ty; for (const [p, r] of flying) [p.x, p.y, p.z] = r; }
}
