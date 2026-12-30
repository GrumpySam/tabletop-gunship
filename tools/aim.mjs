// Replays aim recordings through each aiming mode.  npm run aim -- recording.json
// With no file it generates SYNTHETIC hand movement, which is a stand-in and not evidence about real hands.
import { readFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
import { Aimer } from '../src/sim/aim.js'; import { makeRng } from '../src/sim/rng.js'; import { TUNING } from '../src/tuning.js'; import { targetAt, SECONDS } from '../src/recorder-path.js';
const DEG = 180 / Math.PI, unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
export function synthetic(seed = 1, { wander = 0.55, tremor = 0.18, delay = 0.15 } = {}) {
  const rng = makeRng(seed), rows = [], dt = 1 / 60, o = [0, 0.55, 0.6]; let nx = 0, ny = 0; const a = Math.sqrt(2 * dt / 0.5) * wander;
  for (let t = dt; t < SECONDS; t += dt) {
    nx += -nx * dt / 0.5 + a * rng.gauss(); ny += -ny * dt / 0.5 + a * rng.gauss();
    const at = (u) => { const p = targetAt(Math.max(0, u)); return [p.x * 0.5, 0.01, p.z * 0.5, p.moving]; }, now = at(t), seen = at(t - delay), v = unit([seen[0] - o[0], seen[1] - o[1], seen[2] - o[2]]);
    const yaw = Math.atan2(v[0], v[2]) + (nx + rng.gauss() * tremor) / DEG, p = Math.asin(v[1]) + (ny + rng.gauss() * tremor) / DEG;
    rows.push([t, ...o, Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p), now[0], now[1], now[2], now[3] ? 1 : 0]);
  }
  return { format: 'gunship-aim-1', source: 'SYNTHETIC', posture: 'none', rows };
}
export function replay(rec, mode, type = 'soldier', weapon = 'cannon', k = TUNING.scale.span) {
  const E = TUNING.enemies[type], reach = TUNING.weapons[weapon].splash + E.radius * TUNING.scale.figure, aimer = new Aimer(mode, TUNING);
  const err = [], raws = [], outs = []; let hits = 0, prev = 0;
  for (const [t, ox, oy, oz, dx, dy, dz, tx, , tz] of rec.rows) {
    const o = { x: ox * k, y: oy * k, z: oz * k }, d = { x: dx, y: dy, z: dz }, T = { x: tx * k, y: E.height * 0.65, z: tz * k };
    const r = aimer.process(o, d, t - prev, [T]); prev = t; raws.push(Math.atan2(d.x, d.z)); outs.push(Math.atan2(r.x, r.z));
    const v = unit([T.x - o.x, T.y - o.y, T.z - o.z]); err.push(Math.acos(Math.min(1, v[0] * r.x + v[1] * r.y + v[2] * r.z)) * DEG);
    if (r.y < 0) { const s = -o.y / r.y; if (Math.hypot(o.x + r.x * s - T.x, o.z + r.z * s - T.z) <= reach) hits++; }
  }
  err.sort((a, b) => a - b); let lag = 0, best = Infinity;
  for (let s = 0; s < 30; s++) { let e = 0; for (let i = 30; i < outs.length; i++) e += (outs[i] - raws[i - s]) ** 2; if (e < best) { best = e; lag = s; } }
  return { onTarget: hits / rec.rows.length, median: err[err.length >> 1], p90: err[Math.floor(err.length * 0.9)], lagMs: mode === 'smooth' ? Math.round(lag * 1000 * rec.rows.at(-1)[0] / rec.rows.length) : 0 };
}
export function report(rec) {
  const out = [`Source: ${rec.source}, ${rec.posture}, ${rec.rows.length} frames`, '', '| Aiming | On target (infantry, autocannon) | Median error | Worst 10% error | Added lag |', '|---|---|---|---|---|'];
  for (const m of ['raw', 'smooth', 'assist']) { const r = replay(rec, m); out.push(`| ${m} | ${(r.onTarget * 100).toFixed(0)}% | ${r.median.toFixed(2)}° | ${r.p90.toFixed(2)}° | ${r.lagMs} ms |`); }
  return out.join('\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.slice(2);
  for (const rec of files.length ? files.map((f) => JSON.parse(readFileSync(f, 'utf8'))) : [synthetic()]) { if (rec.format !== 'gunship-aim-1') throw new Error('Not an aim recording'); console.log(report(rec) + '\n'); }
}
