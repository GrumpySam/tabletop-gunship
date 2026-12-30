// Runs seeded missions across worker threads. Results do not depend on the number of workers.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runMission } from './run.mjs';
import { runPair } from './duo.mjs';
import { TUNING } from '../src/tuning.js';

export function patched(patch = {}) {
  const t = structuredClone(TUNING);
  for (const [path, v] of Object.entries(patch)) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], t)[last] = v; }
  return t;
}
if (!isMainThread) parentPort.on('message', (job) => {
  const { patch, i, ...cfg } = job.cfg;
  const r = (cfg.policies ? runPair : runMission)({ ...cfg, tuning: patched(patch) }); // two policies: two gunships over a relayed link
  parentPort.postMessage({ id: job.id, r: { won: r.won, time: r.time, alive: r.alive, stats: r.stats, maxEnemies: r.maxEnemies } });
});
// conditions: [{ policy, options, half, eye, patch }] -> one summary per condition
export async function runAll(conditions, n) {
  const jobs = [];
  conditions.forEach((c, ci) => { for (let s = 1; s <= n; s++) jobs.push({ id: jobs.length, ci, cfg: { ...c, label: undefined, seed: s, options: { mission: s % 2 ? 'boatIn' : 'heloIn', ...c.options } } }); });
  const out = new Array(jobs.length); let next = 0;
  const count = Math.max(1, Math.min(16, availableParallelism() - 2, jobs.length));
  await Promise.all(Array.from({ length: count }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    const give = () => { if (next < jobs.length) w.postMessage(jobs[next++]); else w.terminate().then(resolve); };
    w.on('message', ({ id, r }) => { out[id] = r; give(); }); w.on('error', reject); give();
  })));
  return conditions.map((c, ci) => summarise(out.filter((_, i) => jobs[i].ci === ci)));
}
function summarise(rs) {
  const n = rs.length, wins = rs.filter((r) => r.won), p = wins.length / n, z = 1.96, den = 1 + z * z / n;
  const mid = (p + z * z / (2 * n)) / den, w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den;
  const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, sum = (k, g) => rs.reduce((x, r) => x + r.stats[k][g], 0);
  return { n, win: p, ci: [Math.max(0, mid - w), Math.min(1, mid + w)], winTime: mean(wins.map((r) => r.time)), survivors: mean(wins.map((r) => r.alive)),
    maxEnemies: Math.max(...rs.map((r) => r.maxEnemies)),
    hitRate: Object.fromEntries(['cannon', 'rockets', 'atgm'].map((k) => [k, sum('shots', k) ? sum('hits', k) / sum('shots', k) : null])) };
}
export const pct = (v) => v === null ? '-' : `${(v * 100).toFixed(0)}%`;
