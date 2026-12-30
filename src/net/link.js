// A direct link between two phones. They find each other by a shared code through public relays, which only see
// scrambled greetings. After that, everything goes from phone to phone without a server.
import { joinRoom } from '../../vendor/trystero.js';
export const newCode = () => String(1000 + crypto.getRandomValues(new Uint16Array(1))[0] % 9000);
const ROUTE = { host: 'direct, same network', prflx: 'direct, same network or router', srflx: 'direct, over the internet', relay: 'through a relay' };
export class Link {
  constructor(code, on = {}) {
    this.peer = null; const room = this.room = joinRoom({ appId: 'two-phones-one-table', maxUsers: 2, identity: 'none', relayConfig: { warnOnRelayFailure: false } }, String(code));
    this.wire = room.makeAction('m'); this.wire.onMessage((data, { peerId }) => { if (peerId === this.peer) on.message?.(data); });
    room.onPeerJoin(({ peerId }) => { if (this.peer) return; this.peer = peerId; on.join?.(); });
    room.onPeerLeave(({ peerId }) => { if (peerId !== this.peer) return; this.peer = null; on.leave?.(); });
    room.onError((e) => on.error?.(e.code ?? e.message));
  }
  send(data) { if (this.peer) this.wire.send(data, { target: this.peer }).catch(() => {}); }
  // Milliseconds there and back, or null.
  async ping() { try { return this.peer ? await this.room.ping(this.peer) : null; } catch { return null; } }
  // How the two phones reached each other.
  async route() {
    const c = this.peer && this.room.getPeers()[this.peer]?.connection; if (!c) return null; const s = new Map(); (await c.getStats()).forEach((v) => s.set(v.id, v));
    const all = [...s.values()], id = all.find((v) => v.type === 'transport' && v.selectedCandidatePairId)?.selectedCandidatePairId, pair = s.get(id) ?? all.find((v) => v.type === 'candidate-pair' && v.state === 'succeeded' && (v.nominated || v.selected));
    if (!pair) return null; const kinds = [s.get(pair.localCandidateId)?.candidateType, s.get(pair.remoteCandidateId)?.candidateType];
    return ROUTE[['relay', 'srflx', 'prflx', 'host'].find((k) => kinds.includes(k))] ?? `unknown (${kinds.join(', ')})`;
  }
  async close() { this.peer = null; try { await this.room.leave(); } catch { /* already gone */ } }
}
