import test from 'node:test'; import assert from 'node:assert/strict'; import * as THREE from '../vendor/three.module.js';
import { Body, Ragdolls } from '../src/view/ragdoll.js'; import { bones, CLIPS, BONES } from '../src/view/rig.js'; import { paint, OURS } from '../src/view/paint.js'; import { makeRng } from '../src/sim/rng.js';
const thrown = (i, R, { slope = () => 0, wall } = {}) => { const a = R() * 6.3, k = 0.35 + R() * 0.65, clip = ['aim', 'run', 'kneel', 'prone', 'dash'][i % 5], b = new Body({ from: bones(CLIPS[clip], R()), x: 0, y: slope(0, 0), z: 0, yaw: R() * 6.3, size: 2 }), dir = [Math.sin(a), Math.cos(a)]; b.push(...dir, 13.5 * k, 11.5 * Math.sqrt(k), (R() - 0.5) * 12, (R() - 0.5) * 7, R); return { b, dir, slope, wall }; };
const settle = ({ b, slope, wall }, each) => { while (!b.asleep) { b.step(1 / 60, slope, wall); each?.(b); assert.ok(b.age < 7); } };
const apart = (b, i, j) => Math.hypot(b.P[i * 3] - b.P[j * 3], b.P[i * 3 + 1] - b.P[j * 3 + 1], b.P[i * 3 + 2] - b.P[j * 3 + 2]);

test('a body thrown by a blast flies away from it, stays in one piece and comes to rest on the ground', () => {
  const R = makeRng(4).next.bind(makeRng(4)); for (let i = 0; i < 60; i++) {
    const t = thrown(i, R, { slope: i % 3 ? () => 0 : (x, z) => 0.25 * x + 0.1 * z }), { b, dir } = t; settle(t, () => { if (b.age > 0.3) for (const [p, q, l] of [[10, 12, 0.81], [0, 10, 0.85], [2, 3, 0.775], [3, 6, 0.55]]) assert.ok(Math.abs(apart(b, p, q) / l - 1) < 0.12, `bone ${p}-${q} ${apart(b, p, q)}`); });
    assert.ok(b.mid.x * dir[0] + b.mid.z * dir[1] > 0.8, 'away from the blast'); const high = b.mid.y - t.slope(b.mid.x, b.mid.z); assert.ok(high > 0 && high < 0.75, `lies down, ${high}`); assert.ok(b.landed > 0); const still = b.P.slice(); b.step(1, t.slope); assert.deepEqual(b.P, still, 'and costs nothing more');
  }
});
test('a wall stops a thrown body', () => { const R = makeRng(9).next.bind(makeRng(9)); for (let i = 0; i < 20; i++) { const b = new Body({ from: bones(CLIPS.aim, 0), x: 0, y: 0, z: 0, yaw: 0, size: 2 }); b.push(1, 0, 13, 9, -3, 1, R); settle({ b, slope: () => 0, wall: (x) => x > 3 ? [-1, 0] : null }); assert.ok(b.mid.x > 1 && b.mid.x < 4.2, `${b.mid.x}`); } });
test('limp bodies are posed like soldiers, and places are only taken from bodies that have gone cold', () => {
  const D = new Ragdolls(), add = () => D.add({ look: { clip: 'run', ph: 0.4 }, x: 5, y: 0, z: 5, yaw: 1, size: 2 }), first = add(), from = bones(CLIPS.run, 0.4), c = Math.cos(1), s = Math.sin(1);
  // Upright and untouched, every point near a joint is where the soldier's own pose has it.
  for (const [bone, x, y, z] of [[0, 0.1, 0.9, 0], [1, 0.2, 1.45, 0], [8, 0.105, 0.52, 0], [9, 0.105, 0.12, 0], [3, 0.205, 1.2, 0], [4, 0.205, 0.9, 0], [2, 0, 1.7, 0.02], [12, -0.105, 0.12, 0]]) {
    const w = new THREE.Vector3(x, y, z).applyMatrix4(from[bone]), o = first.slot * BONES * 12 + bone * 12, g = [0, 1, 2].map((r) => D.data[o + r * 4] * x + D.data[o + r * 4 + 1] * y + D.data[o + r * 4 + 2] * z + D.data[o + r * 4 + 3]), got = [first.mid.x + g[0] * 2, first.mid.y + g[1] * 2, first.mid.z + g[2] * 2], want = [5 + (w.x * c + w.z * s) * 2, w.y * 2, 5 + (w.z * c - w.x * s) * 2];
    assert.ok(Math.hypot(...got.map((v, i) => v - want[i])) < 0.2, `bone ${bone}: ${got} ${want}`); }
  for (let i = 1; i < 16; i++) assert.ok(add()); assert.equal(add(), null, 'full, and all still moving'); for (let i = 0; i < 60 * 20; i++) D.step(1 / 60, () => 0); assert.ok(add(), 'the coldest gives up its place'); assert.equal(D.slots.filter((b) => b).length, 16); assert.ok(!D.data.some(Number.isNaN));
});
test('only your own side is marked blue, and as bright as before', () => {
  const clip = { uFade: { value: 0 } }, tint = (o) => paint(clip, { vcol: true, rim: true, ...o }).uniforms.uTint.value; assert.deepEqual(tint({}).toArray(), [1, 1, 1]); const [r, g, b] = tint({ color: OURS }).toArray(); assert.equal(r, 1); assert.equal(g, 1); assert.equal(b, 2);
});
