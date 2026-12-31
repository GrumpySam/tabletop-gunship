import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { shapes, spread, away, merge, LAYERS } from '../src/hangar/arms3d.js'; import { SLOTS, standard, tankers, equip } from '../src/arsenal.js'; import { TUNING } from '../src/tuning.js';
const kinds = shapes(), floor = spread(kinds), all = Object.entries(SLOTS).flatMap(([slot, s]) => Object.entries(s.weapons).map(([id, w]) => [id, slot, w])), read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('every weapon lies on the hangar floor, in the layer of its slot', () => {
  assert.deepEqual(Object.keys(floor).sort(), all.map(([id]) => id).sort()); for (const [id, slot] of all) { assert.equal(floor[id].slot, slot); assert.ok(LAYERS[slot].includes(id)); assert.ok(floor[id].spots.length >= 3, id); }
});
test('no two weapons share a patch of floor, and every piece lies inside its own', () => {
  const list = Object.entries(floor); for (const [id, S] of list) for (const [x, z] of S.spots) for (const [other, O] of list) { const d = away(O.patch, x, z); if (other === id) assert.equal(d, 0, `${id} outside its patch`); else assert.ok(d > 0, `${id} lies on ${other}`); }
});
test('the standard weapons lie in the middle of their layers', () => { for (const id of Object.values(standard())) if (floor[id]) assert.ok(Math.abs(floor[id].mid) < 1.1, id); });
test('a finger beside a weapon is measured from its edge', () => { const box = [[0, 0], [10, 0], [10, 10], [0, 10]]; assert.equal(away(box, 5, 5), 0); assert.equal(away(box, 13, 14), 5); assert.equal(away(box, -4, 5), 4); });
test('joined shapes keep every corner and its colour', () => { for (const [id, K] of Object.entries(kinds)) { const g = merge(K.parts), n = K.parts.reduce((s, [p]) => s + (p.index ? p.index.count : p.attributes.position.count), 0); for (const k of ['position', 'normal', 'color']) assert.equal(g.attributes[k].count, n, `${id} ${k}`); assert.ok(g.attributes.position.array.every(Number.isFinite), id); } });
test('the bars tell the truth: 0 to 5, and only what stops a tank scores high against one', () => {
  for (const [id, slot, w] of all) { assert.equal(w.rate.length, 4, id); for (const v of w.rate) assert.ok(Number.isInteger(v) && v >= 0 && v <= 5, id); const stops = tankers(equip(TUNING, { ...standard(), [slot]: id }).weapons).includes(w.name); assert.equal(w.rate[2] >= 3, stops, `${w.name} against tanks`); }
});
test('the hangar scene is only loaded when it is opened', () => { for (const f of ['src/main.js', 'src/hangar/page.js', 'src/menu.js', 'src/pilot.js']) assert.doesNotMatch(read(f), /^import .*hangar\/(scene|helicopter|arms3d)|^import .*'\.\/(scene|helicopter|arms3d)/m, f); assert.match(read('src/hangar/page.js'), /await import\('\.\/scene\.js'\)/); });
