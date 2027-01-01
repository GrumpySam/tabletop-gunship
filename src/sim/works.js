// What stands in the squad's way in the canyon, and only the gunship can break: first the bunker on the road, later the wall of the large
// compound. They are not enemies: they never move, the director does not count them, and the squad's own weapons do nothing to them.
// A weapon hurts them by its `vs.hard` in tuning.js.
import { toLocal } from './level.js';
const NUMBER = { bunker: 65001, wall: 65002 }, WHEN = { pinned: 'bunker', close: 'wall', ask: 'wall' }; // ids no soldier ever gets; what has to be broken at each stage
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function make(S, type) {
  const B = S.level.breach, W = S.T.works[type], [x, z] = type === 'bunker' ? B.bunker : B.wall, yaw = type === 'bunker' ? B.faces : Math.atan2(B.wall[0] - B.charge[0], B.wall[1] - B.charge[1]);
  return { id: NUMBER[type], type, hard: true, x, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw), hw: W.hw, hd: W.hd, hull: yaw, gun: yaw, hp: W.hp, cool: 1.4, hitAt: -99, at: null, sees: true };
}
// Puts up what belongs to this stage of the mission, and takes away what does not.
export function stand(S) { const type = S.through ? null : WHEN[S.stage] ?? null; if ((S.works[0]?.type ?? null) !== type) S.works = type ? [make(S, type)] : []; return S.works[0]; }
// Metres from a point on the ground to the nearest part of it.
export const off = (e, x, z) => { const [u, v] = toLocal(e, x, z); return Math.hypot(Math.max(0, Math.abs(u) - e.hw), Math.max(0, Math.abs(v) - e.hd)); };
// The gun on the roof follows whoever it is firing at.
export function swing(S, e, dt) { const m = S.squad.find((o) => o.id === e.at && o.alive) ?? S.center, a = wrap(Math.atan2(m.x - e.x, m.z - e.z) - e.gun); e.gun = wrap(e.gun + clamp(a, -1.6 * dt, 1.6 * dt)); return Math.abs(a) < 0.15; }
// It fires long bursts. Every hit makes the gunner duck for a moment, so shooting at it helps the squad at once.
export function defend(S, dt) { const e = S.works[0]; if (e?.type !== 'bunker') return; const E = S.T.works.bunker; e.cool -= dt; if (swing(S, e, dt) && e.cool <= 0 && Math.hypot(S.center.x - e.x, S.center.z - e.z) < E.range) S.shootAt(e, E, null); }
// What is left of the bunker. Everybody next to it goes with it.
export function crack(S, long = false) {
  const B = S.level.breach, [x, z] = B.bunker; if (B.post.gone) return; B.post.down = B.post.gone = true; if (!long) for (const e of [...S.enemies]) if (Math.hypot(e.x - x, e.z - z) < 8) S.hurtEnemy(e, 400, null, { x, z }); S.emit('cracked', { x, z, long });
}
