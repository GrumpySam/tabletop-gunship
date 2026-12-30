// A link between two phones that share a code. They look for each other directly, through public relays that only see
// scrambled greetings. If no direct link stands after a few seconds, messages go round by a relay instead, and move
// over to the direct link whenever one appears.
import { joinRoom } from '../../vendor/trystero.js';
import { Relay } from './relay.js';
import { probe } from './probe.js';
export const newCode = () => String(1000 + crypto.getRandomValues(new Uint16Array(1))[0] % 9000);
const ROUTE = { host: 'direct, same network', prflx: 'direct, same network or router', srflx: 'direct, over the internet', relay: 'through a relay' }, PATIENCE = 4000, VERDICT = 20000;
const NOTE = 78, te = new TextEncoder(), td = new TextDecoder(); // a message starting with this byte is the phones comparing notes
export class Link {
  constructor(code, on = {}) {
    this.on = on; this.peer = null; this.relay = null; this.mine = null; this.theirs = null; this.failed = null;
    const room = this.room = joinRoom({ appId: 'two-phones-one-table', maxUsers: 2, identity: 'none', relayConfig: { warnOnRelayFailure: false } }, String(code));
    this.wire = room.makeAction('m'); this.wire.onMessage((data, { peerId }) => { if (peerId === this.peer) this.got(data); });
    room.onPeerJoin(({ peerId }) => { if (this.peer) return; const was = this.linked; this.peer = peerId; this.failed = null; this.changed(was); });
    room.onPeerLeave(({ peerId }) => { if (peerId !== this.peer) return; const was = this.linked; this.peer = null; this.changed(was); if (!this.closed) this.detour(code); });
    room.onError((e) => { this.failed = e.code ?? e.message; if (this.failed === 'peer-connect-failed') this.detour(code); else if (!this.linked) on.error?.(this.failed); });
    this.wait = setTimeout(() => { if (!this.peer) this.detour(code); }, PATIENCE); probe(code).then((p) => { this.mine = p; this.compare(); }); this.began = performance.now(); this.notes = setInterval(() => this.compare(), 4000);
  }
  get linked() { return !!(this.peer || this.relay?.peer); }
  get direct() { return !!this.peer; }
  // True once a direct link has had a fair chance.
  get blocked() { return !this.peer && (this.failed === 'peer-connect-failed' || performance.now() - this.began > VERDICT); }
  changed(was) { if (this.linked !== was) this.began = performance.now(); if (this.linked && !was) this.on.join?.(); else if (!this.linked && was) this.on.leave?.(); else if (this.linked) this.on.change?.(); this.compare(); }
  detour(code) { if (this.relay || this.closed) return; let was = false; const turn = () => { const before = was; was = !!this.relay.peer; this.changed(this.direct || before); }; this.relay = new Relay(code, { join: turn, leave: turn, message: (d) => this.got(d) }); }
  got(data) { const b = data instanceof Uint8Array ? data : null; if (b?.[0] === NOTE) { try { this.theirs = JSON.parse(td.decode(b.slice(1))); } catch { /* damaged */ } } else this.on.message?.(data); }
  compare() { if (this.linked && this.mine) { const b = te.encode(JSON.stringify(this.mine)), m = new Uint8Array(b.length + 1); m[0] = NOTE; m.set(b, 1); this.send(m); } }
  send(data) { if (this.peer) this.wire.send(data, { target: this.peer }).catch(() => {}); else if (this.relay?.peer) this.relay.send(data); }
  // Milliseconds there and back, or null.
  async ping() { try { return this.peer ? await this.room.ping(this.peer) : this.relay?.peer ? await this.relay.ping() : null; } catch { return null; } }
  // How the two phones reach each other right now.
  async route() {
    if (!this.peer) return this.relay?.peer ? ROUTE.relay : null;
    const c = this.room.getPeers()[this.peer]?.connection; if (!c) return null; const s = new Map(); (await c.getStats()).forEach((v) => s.set(v.id, v));
    const all = [...s.values()], id = all.find((v) => v.type === 'transport' && v.selectedCandidatePairId)?.selectedCandidatePairId, pair = s.get(id) ?? all.find((v) => v.type === 'candidate-pair' && v.state === 'succeeded' && (v.nominated || v.selected));
    if (!pair) return null; const kinds = [s.get(pair.localCandidateId)?.candidateType, s.get(pair.remoteCandidateId)?.candidateType];
    return ROUTE[['relay', 'srflx', 'prflx', 'host'].find((k) => kinds.includes(k))] ?? `unknown (${kinds.join(', ')})`;
  }
  async close() { this.closed = true; clearTimeout(this.wait); clearInterval(this.notes); this.peer = null; await this.relay?.close(); try { await this.room.leave(); } catch { /* already gone */ } }
}
