// What stands in the squad's way in the canyon, and only the gunship can break: the wall of the large compound, once rock has closed the road on both sides.
// It is not an enemy: the director does not count it, and the squad's own weapons do nothing to it. A weapon hurts it by its `vs.hard` in tuning.js.
import { toLocal } from './level.js';
const NUMBER = 65002, WHEN = ['close', 'ask']; // an id no soldier ever gets; the stages at which the wall has to be broken
function make(S) {
  const B = S.level.breach, W = S.T.works.wall, yaw = Math.atan2(B.wall[0] - B.charge[0], B.wall[1] - B.charge[1]);
  return { id: NUMBER, type: 'wall', hard: true, x: B.wall[0], z: B.wall[1], yaw, c: Math.cos(yaw), s: Math.sin(yaw), hw: W.hw, hd: W.hd, hp: W.hp, hitAt: -99, sees: true };
}
// Puts it up when it is time, and takes it away when it is not.
export function stand(S) { const on = !S.through && WHEN.includes(S.stage); if (on !== !!S.works.length) S.works = on ? [make(S)] : []; return S.works[0]; }
// Metres from a point on the ground to the nearest part of it.
export const off = (e, x, z) => { const [u, v] = toLocal(e, x, z); return Math.hypot(Math.max(0, Math.abs(u) - e.hw), Math.max(0, Math.abs(v) - e.hd)); };
