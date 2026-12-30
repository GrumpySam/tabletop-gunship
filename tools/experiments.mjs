import { runAll, pct } from './pool.mjs'; import { TUNING as T } from '../src/tuning.js'; import { halfExtents } from '../src/sim/sim.js'; import { synthetic, report } from './aim.mjs';
const n = Number(process.argv[2] ?? 60), conds = [], add = (c) => conds.push({ policy: 'mixed', ...c }) - 1;
const sizes = [0.6, 1, 1.6, 2.5], scale = [];
for (const mode of ['zoom', 'more']) for (const s of sizes) {
  const { metresPerMetre: k, half } = halfExtents(s, s, mode, T.scale), eye = s > 1.2 ? { x: 0, y: 1.3, z: s / 2 + 0.2 } : { x: 0, y: 0.55, z: s / 2 + 0.1 };
  const dist = Math.hypot(eye.y, eye.z);
  scale.push({ mode, s, k, deg: 2 * Math.atan(1.8 * T.scale.figure / k / 2 / dist) * 57.3, cm: T.squad.speed / k * 100, i: add({ half, eye: { x: 0, y: eye.y * k, z: eye.z * k }, options: { scale: mode } }) });
}
const speeds = [2.6, 3.6, 5.2].map((v) => ({ v, i: add({ patch: { 'squad.speed': v } }) }));
const aims = ['raw', 'smooth', 'assist'].map((m) => ({ m, i: add({ options: { aim: m } }) }));
const shots = ['real', 'stylised'].map((m) => ({ m, i: add({ options: { shots: m } }) }));
const r = await runAll(conds, n), w = (i) => `${pct(r[i].win)} (${pct(r[i].ci[0])}-${pct(r[i].ci[1])})`;
console.log(`Missions per condition: ${n}. Gunner aim is synthetic. Win rates show a 95% interval.\n\n## 1. Larger play area\n\n| Mode | Area | Scale | Soldier's apparent height | Scroll speed on the surface | Squad succeeds |\n|---|---|---|---|---|---|`);
for (const x of scale) console.log(`| ${x.mode === 'zoom' ? 'Enlarge' : 'Show more'} | ${x.s} m | 1:${x.k.toFixed(0)} | ${x.deg.toFixed(1)}° | ${x.cm.toFixed(1)} cm/s | ${w(x.i)} |`);
console.log('\n## 2. Scroll speed\n\nA natural step for these figures is about 1.20 m. Feet appear to slide when the ground moves much more or less than that per step.\n\n| Squad speed | Surface speed at 1:160 | Ground per animated step | Squad succeeds | Mission length |\n|---|---|---|---|---|');
for (const x of speeds) console.log(`| ${x.v} m/s | ${(x.v / T.scale.span * 100).toFixed(1)} cm/s | ${(x.v / (9.4 / Math.PI)).toFixed(2)} m | ${w(x.i)} | ${r[x.i].winTime?.toFixed(0) ?? '-'} s |`);
console.log(`\n## 3. Aiming\n\n${report(synthetic())}\n\n| Aiming | Squad succeeds | Autocannon hits | Rocket hits | ATGM hits |\n|---|---|---|---|---|`);
for (const x of aims) console.log(`| ${x.m} | ${w(x.i)} | ${pct(r[x.i].hitRate.cannon)} | ${pct(r[x.i].hitRate.rockets)} | ${pct(r[x.i].hitRate.atgm)} |`);
console.log('\n## 4. Projectiles\n\nFlight time is over 130 battlefield metres. Frames are at 30 fps.\n\n| Speed | Autocannon | Rockets | ATGM | Squad succeeds | Rocket hits |\n|---|---|---|---|---|---|');
for (const x of shots) { const f = (k) => { const W = T.weapons[k], t = 130 / (x.m === 'real' ? W.realSpeed : W.speed); return `${t.toFixed(2)} s, ${Math.floor(t * 30)} frames`; }; console.log(`| ${x.m} | ${f('cannon')} | ${f('rockets')} | ${f('atgm')} | ${w(x.i)} | ${pct(r[x.i].hitRate.rockets)} |`); }
