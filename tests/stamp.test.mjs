import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { stamp, PAGES } from '../tools/stamp.mjs';
test('both pages name the current version of every file, so phones never mix old and new', () => {
  for (const p of PAGES) { const html = readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n'); assert.ok(html === stamp(p), `${p} is out of date: run node tools/stamp.mjs`); assert.ok(html.indexOf('importmap') < html.indexOf('type="module"')); assert.match(html, /src\/style\.css\?v=\w{8}"/); }
});
