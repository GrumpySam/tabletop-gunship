// The men on the canyon's cliffs have sniper rifles. A shot does no more harm than a rifleman's, but it pins the squad: everybody gets behind something that stops
// bullets from up there, and the way ahead is covered at a crawl until the sniper is dead, driven off or blinded by smoke. The squad's own rifles seldom reach them.
// The numbers are `sniper` in tuning.js.

// One who has reached the edge takes a moment to aim, and then fires now and then. Ducking from a near miss, they have to start over.
export function snipe(S, e) {
  const N = S.T.sniper; if (!e.engaged) { e.readyAt = null; return; } e.readyAt ??= S.time + S.rng.range(...N.settle); if (S.time < e.readyAt || e.cool > 0) return;
  S.shootAt(e, N, null); if (!S.smoked(e, S.center)) press(S, e);
}
// A shot from e has come in. One sniper counts as the one who pins the squad for as long as they keep firing, so the marker does not jump about.
export function press(S, e) { const N = S.T.sniper, by = pinner(S); e.shotAt = S.time; S.pin = { until: S.time + N.pin, by: by && S.time - by.shotAt < N.pin ? by : e }; if (!by && S.marching) S.emit('sniper', { x: e.x, z: e.z, id: e.id }); }
// Who is pinning the squad down right now. Nobody can when it is not on its way anywhere.
export const pinner = (S) => S.pin && S.time < S.pin.until && S.pin.by.hp > 0 && S.marching ? S.pin.by : null;
// Each step: is it over? dead: because somebody shot them.
export function relax(S) { if (!S.pin || S.time < S.pin.until && S.pin.by.hp > 0) return; const { by } = S.pin; S.pin = null; if (S.marching) S.emit('unpinned', { x: by.x, z: by.z, dead: by.hp <= 0 }); }
