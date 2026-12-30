import { runAll, pct } from './pool.mjs';
const n = Number(process.argv[2] ?? 200), policies = ['none', 'cannon', 'rockets', 'atgm', 'mixed'];
const rs = await runAll(policies.map((policy) => ({ policy })), n);
console.log(`Seeded missions per condition: ${n} (half boat-in, half helicopter-in). Gunner aim is synthetic.\n`);
console.log('| Support | Squad succeeds | 95% interval | Mission length when won | Survivors when won | Peak enemies |\n|---|---|---|---|---|---|');
rs.forEach((r, i) => console.log(`| ${policies[i]} | ${pct(r.win)} | ${pct(r.ci[0])}-${pct(r.ci[1])} | ${r.winTime?.toFixed(0) ?? '-'} s | ${r.survivors?.toFixed(1) ?? '-'} of 6 | ${r.maxEnemies} |`));
