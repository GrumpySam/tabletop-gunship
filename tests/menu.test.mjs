import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { volumes, loudness, pack, unpack, PAGES, NORMAL } from '../src/menu.js'; import { picture } from '../src/pictures.js'; import { OPTIONS, defaults, sanitise } from '../src/options.js';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), has = (id) => html.includes(`id="${id}"`);
test('sound levels: untouched is as mixed, muted is silent, odd input is repaired', () => {
  const v = volumes(null); assert.deepEqual(Object.keys(v), ['all', 'voice', 'sfx']); assert.equal(loudness(v.all), 1); assert.equal(loudness({ level: NORMAL, mute: true }), 0); assert.equal(loudness({ level: 0, mute: false }), 0); assert.ok(loudness({ level: 10, mute: false }) > 1.5);
  assert.equal(volumes({ all: { level: 99 }, voice: { level: 'x' }, sfx: null }).all.level, 10); assert.equal(volumes({ voice: { level: 'x' } }).voice.level, NORMAL);
});
test('sound levels survive the trip to the iPhone viewer in the address', () => {
  const v = volumes({ all: { level: 3, mute: false }, voice: { level: 0, mute: false }, sfx: { level: 10, mute: true } }); assert.deepEqual(volumes(unpack(pack(v))), v); assert.deepEqual(volumes(unpack('hello..<b>')), volumes(null));
});
test('the settled look is the standard, and daytime is gone', () => {
  const o = defaults(); assert.deepEqual([o.look, o.shots, o.edge, o.ground], ['full', 'real', 'fade', 'grid']); assert.equal(sanitise({ look: 'day' }).look, 'full'); for (const [k, v] of Object.entries(OPTIONS)) assert.ok(Object.hasOwn(v.values, v.std), k);
});
test('every page, picture and button the code asks for exists', () => {
  for (const p of PAGES) assert.ok(has(p), p); for (const [, p] of html.matchAll(/data-picture="(\w+)"/g)) assert.match(picture(p), /^<svg/); for (const p of ['scan', 'a', 'b', 'c', 'size', 'height', 'turn', 'corners', 'square']) assert.match(picture(p), /^<svg/);
  const ids = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').matchAll(/\$\('([\w-]+)'\)/g); for (const [, id] of ids) assert.ok(has(id) || id === 'page', id); // #page is made while starting assert.ok(!has('go-preview'), 'players only get AR');
  for (const [, k, v] of html.matchAll(/data-(mission|area)="(\w+)"/g)) assert.ok(Object.hasOwn(OPTIONS[k].values, v), v);
});
