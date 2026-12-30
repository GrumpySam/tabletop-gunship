import test from 'node:test'; import assert from 'node:assert/strict';
import { packet, unpack, Relay } from '../src/net/relay.js'; import { sum, why } from '../src/net/probe.js';

test('relay packets survive being cut up and glued together on the way', () => {
  const a = packet(0x30, new Uint8Array(450).fill(7)), b = packet(0xd0), all = Uint8Array.from([...a, ...b]); assert.equal(a.length, 453);
  for (const cut of [0, 1, 2, 3, 200, 453, 454]) { const [one, left] = unpack(all.slice(0, cut)), [two, rest] = unpack(Uint8Array.from([...left, ...all.slice(cut)])), got = [...one, ...two]; assert.equal(got.length, 2, `cut at ${cut}`); assert.equal(got[0].body.length, 450); assert.equal(got[1].head, 0xd0); assert.equal(rest.length, 0); }
});

// A relay in memory: hands every published packet to everyone, the sender included, as the real ones do.
function hub() { const all = new Set(); return class { constructor() { this.readyState = 1; all.add(this); setTimeout(() => this.onopen(), 1); } send(p) { const k = p[0] >> 4, out = (s, d) => setTimeout(() => s.onmessage?.({ data: Uint8Array.from(d).buffer }), 1); if (k === 1) out(this, [0x20, 2, 0, 0]); else if (k === 8) out(this, [0x90, 3, 0, 1, 0]); else if (k === 3) for (const s of all) out(s, p); } close() { this.readyState = 3; all.delete(this); this.onclose?.(); } }; }
const until = async (f) => { for (let i = 0; i < 300 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); return f(); };
test('two phones with the same code talk through a relay, and a third with another code hears nothing', async () => {
  const Socket = hub(), got = [], stray = [], urls = ['x'], left = []; const a = new Relay('1234', { leave: () => left.push(1) }, { urls, Socket }), b = new Relay('1234', { message: (d) => got.push(d) }, { urls, Socket }), c = new Relay('9999', { message: (d) => stray.push(d) }, { urls, Socket });
  try { assert.ok(await until(() => a.peer && b.peer), 'they find each other'); assert.equal(a.peer, b.me); await a.send(Uint8Array.of(1, 2, 3)); assert.ok(await until(() => got.length)); assert.deepEqual([...got[0]], [1, 2, 3]); assert.ok(await a.ping() >= 0); assert.equal(c.peer, null); assert.equal(stray.length, 0); await b.close(); assert.ok(await until(() => left.length), 'leaving is noticed'); } finally { await Promise.all([a, b, c].map((r) => r.close())); }
});

test('the reason for a missing direct link fits what the phones found, without giving away addresses', async () => {
  const host = 'candidate:1 1 udp 2113937151 192.168.1.20 50000 typ host generation 0', out = (ip, port, from = 50000) => `candidate:2 1 udp 1677729535 ${ip} ${port} typ srflx raddr 0.0.0.0 rport ${from} generation 0`;
  const a = await sum([host, out('203.0.113.5', 50000)], '1234'), b = await sum([host, out('203.0.113.5', 61000)], '1234'), c = await sum([host, out('198.51.100.9', 4000), out('198.51.100.9', 4001)], '1234');
  assert.match(why(a, b), /keeps devices apart/); assert.match(why(a, c), /different internet connections/); assert.match(why({ ...a, type: 'cellular' }, c), /mobile data/); assert.match(why(a, await sum([host], '1234')), /cannot reach the internet/);
  assert.equal(a.strict, false); assert.equal(c.strict, true); assert.doesNotMatch(JSON.stringify(a), /203\.0|192\.168/);
  assert.equal((await sum(['candidate:1 1 udp 2113937151 0a1b.local 50000 typ host'], '1')).local, 'disguised');
});
