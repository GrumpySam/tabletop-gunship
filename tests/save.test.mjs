import test from 'node:test'; import assert from 'node:assert/strict';
import { repair, finished, flown, won, rookie, pack, unpack, meet, tidy, LONGEST, LOADOUTS } from '../src/save.js'; import { SLOTS, standard, fitted, usual } from '../src/arsenal.js';
const pilot = (more = {}) => { const s = repair({ id: 'abcd1234', changed: 1000, call: 'Viper', using: 1, loadouts: [{ name: 'Radar raid', gun: 'g30', rocket: 'r57', missile: 'm129' }], ...more }); finished(s, 'boatIn', true); finished(s, 'heloIn', false); return s; };
test('a new player starts with nothing finished, the first of three standard loadouts chosen', () => {
  const s = repair(null); assert.equal(flown(s), 0); assert.equal(rookie(s), true); assert.equal(s.using, 0); assert.equal(s.call, ''); assert.equal(s.loadouts.length, LOADOUTS); assert.deepEqual(s.loadouts[2], { name: 'Loadout 3', ...standard() }); assert.notEqual(repair(null).id, s.id);
});
test('the first finished mission ends the recommendation, won or lost', () => {
  const s = repair(null); finished(s, 'boatIn', false); assert.equal(rookie(s), false); assert.deepEqual([flown(s), won(s)], [1, 0]); finished(s, 'heloIn', true); assert.deepEqual([flown(s), won(s)], [2, 1]); finished(s, 'nonsense', true); assert.equal(flown(s), 2);
});
test('a backup link brings back exactly the same save, in any alphabet, and stays short', () => {
  for (const call of ['Viper', 'Åsa-Örn', 'Сокол', '鷹', '']) { const s = pilot({ call }); assert.deepEqual(unpack(pack(s)), s); assert.match(pack(s), /^[\w-]+$/); }
  const long = pilot({ call: 'W'.repeat(40), changed: Date.now(), loadouts: Array(3).fill({ name: 'M'.repeat(40), gun: 'g30', rocket: 'r70f', missile: 'm179' }) }); assert.ok(pack(long).length < 400, `${pack(long).length} letters`);
});
test('a cut, changed or foreign link is refused and never throws', () => {
  const p = pack(pilot()); for (let n = 0; n < p.length; n++) assert.equal(unpack(p.slice(0, n)), null, `cut at ${n}`);
  for (const bad of [null, undefined, 5, '', '%%%', 'e30', btoa('[]'), btoa('[1]'), btoa('[1,"abcd1234",1,"x",0,[null],[]]').replace(/=+$/, ''), 'A'.repeat(5000)]) assert.equal(unpack(bad), null, String(bad).slice(0, 20));
});
test('a save that was tampered with is made sound again', () => {
  const s = repair({ id: '<b>', call: '<img src=x onerror=alert(1)>', using: 7, changed: 'x', missions: { boatIn: { played: -4, won: 99 }, __proto__: { played: 3 } }, loadouts: [{ name: '  ', gun: 'constructor', rocket: 'm114', missile: 5 }, null] });
  assert.match(s.id, /^[a-z0-9]{8}$/); assert.doesNotMatch(s.call, /[<>=()]/); assert.ok([...s.call].length <= LONGEST.call); assert.equal(s.using, 0); assert.deepEqual(s.missions.boatIn, { played: 0, won: 0 }); assert.deepEqual(s.loadouts[0], { name: 'Loadout 1', ...standard() });
  assert.equal(repair({ missions: { boatIn: { played: 2, won: 9 } } }).missions.boatIn.won, 2); assert.equal(tidy('  Big   Bird ', 12), 'Big Bird');
});
test('a link never replaces newer progress without asking', () => {
  const mine = pilot(), other = pilot({ id: 'zzzz9999' }); assert.equal(meet(repair(null), mine), 'take'); assert.equal(meet(repair({ changed: 5 }), mine), 'ask', 'somebody chose a loadout here, but has not flown yet'); assert.equal(meet(mine, other), 'ask'); assert.equal(meet(mine, structuredClone(mine)), 'keep');
  assert.equal(meet(pilot({ changed: 2000 }), mine), 'keep', 'an older copy of the same player'); assert.equal(meet(mine, pilot({ changed: 2000 })), 'ask');
});
test('what is in the loadout is what flies, and anything unknown becomes the standard weapon', () => {
  const s = pilot(); assert.equal(fitted(s.loadouts[0]).gun, 'g30'); assert.deepEqual(Object.keys(fitted(s.loadouts[0])), Object.keys(SLOTS)); assert.deepEqual(fitted(null), standard()); assert.deepEqual(fitted({ gun: 'constructor', rocket: 'r99', missile: 7 }), standard()); assert.ok(usual(standard()) && !usual(s.loadouts[0]));
});
