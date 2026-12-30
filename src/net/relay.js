// The way round when two phones cannot reach each other directly: small messages bounced off public test relays
// (MQTT over a secure WebSocket). Slower than a direct link, and only as dependable as a free test service.
// Everything is scrambled with the shared code, so other users of the relay see noise. A short code can be guessed.
export const RELAYS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
const te = new TextEncoder(), td = new TextDecoder(), str = (s) => { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
export function packet(head, ...parts) { const body = parts.flatMap((p) => [...p]), size = []; let n = body.length; do { size.push((n % 128) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Uint8Array.from([head, ...size, ...body]); }
// Cuts whole packets off the front of what has arrived so far. Returns [packets, what is left].
export function unpack(buf) {
  const out = []; let at = 0;
  for (;;) { let n = 0, k = 1, i = at + 1, b = 128; while (b & 128) { if (i >= buf.length) return [out, buf.slice(at)]; b = buf[i++]; n += (b & 127) * k; k *= 128; } if (i + n > buf.length) return [out, buf.slice(at)]; out.push({ head: buf[at], body: buf.slice(i, i + n) }); at = i + n; if (at >= buf.length) return [out, new Uint8Array(0)]; }
}
const HELLO = 0, PING = 1, PONG = 2, DATA = 3, BYE = 4, QUIET = 8000, REDIAL = 5000;
export class Relay {
  constructor(code, on, { urls = RELAYS, Socket = WebSocket } = {}) {
    this.on = on; this.me = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join(''); this.peer = null; this.heard = 0; this.lines = []; this.asked = new Map(); this.shut = false; this.count = 0;
    this.ready = this.keys(code).then(() => { if (!this.shut) this.lines = urls.map((url) => this.dial({ url }, Socket)); }); this.Socket = Socket; this.timer = setInterval(() => this.tick(), 1000);
  }
  async keys(code) { const raw = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(`two-phones-one-table/${code}`))); this.room = [...raw.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join(''); this.key = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', te.encode(`key/${code}/two-phones-one-table`)), 'AES-GCM', false, ['encrypt', 'decrypt']); }
  dial(line, Socket) {
    Object.assign(line, { up: false, rtt: null, rest: new Uint8Array(0), at: performance.now() }); const ws = line.ws = new Socket(line.url, 'mqtt'); ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(packet(0x10, str('MQTT'), [4, 2, 0, 60], str(`t${this.me}`)));
    ws.onmessage = (e) => { if (line.ws !== ws) return; const add = new Uint8Array(e.data), all = new Uint8Array(line.rest.length + add.length); all.set(line.rest); all.set(add, line.rest.length); const [got, rest] = unpack(all); line.rest = rest; for (const p of got) this.take(line, p); };
    ws.onclose = ws.onerror = () => { if (line.ws === ws) line.up = false; }; return line;
  }
  take(line, { head, body }) {
    if (head >> 4 === 2 && body[1] === 0) return line.ws.send(packet(0x82, [0, 1], str(`${this.room}/#`), [0]));
    if (head >> 4 === 9) { line.up = true; return this.post(line, HELLO); }
    if (head >> 4 !== 3) return; const n = body[0] * 256 + body[1], from = td.decode(body.slice(2, 2 + n)).split('/')[1]; if (from === this.me || (this.peer && from !== this.peer)) return; this.open(line, from, body.slice(2 + n)).catch(() => {}); // not ours, or damaged
  }
  async open(line, from, box) {
    const data = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.slice(0, 12) }, this.key, box.slice(12))), kind = data[0], rest = data.slice(1); if (this.shut || (this.peer && from !== this.peer)) return; this.heard = performance.now();
    if (kind === BYE) return this.lose(); if (kind === HELLO && !this.peer) { this.peer = from; for (const l of this.lines) this.post(l, HELLO); this.on.join?.(); } if (!this.peer) return;
    if (kind === PING) this.post(line, PONG, rest); else if (kind === PONG) { const t = this.asked.get(rest[0]); if (t && t.line === line) { this.asked.delete(rest[0]); line.rtt = performance.now() - t.at; t.done(line.rtt); } } else if (kind === DATA) this.on.message?.(rest);
  }
  async post(line, kind, data = new Uint8Array(0)) {
    if (!line?.up || line.ws.readyState !== 1) return; const plain = new Uint8Array(1 + data.length), iv = crypto.getRandomValues(new Uint8Array(12)); plain[0] = kind; plain.set(data, 1);
    const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, plain)); if (line.ws.readyState === 1) line.ws.send(packet(0x30, str(`${this.room}/${this.me}`), iv, box));
  }
  get best() { return this.lines.filter((l) => l.up).sort((a, b) => (a.rtt ?? 9e3) - (b.rtt ?? 9e3))[0]; }
  send(data) { return this.post(this.best, DATA, data); }
  // Asks along every relay, so the quickest one is always known. Gives the quickest answer.
  ping() { const tries = this.lines.filter((l) => l.up).map((line) => new Promise((done) => { const id = this.count = (this.count + 1) % 256; this.asked.set(id, { line, at: performance.now(), done }); setTimeout(() => { if (this.asked.delete(id)) { line.rtt = null; done(null); } }, 3000); this.post(line, PING, Uint8Array.of(id)); })); return tries.length ? Promise.any(tries.map((p) => p.then((v) => v ?? Promise.reject()))).catch(() => null) : Promise.resolve(null); }
  lose() { if (!this.peer) return; this.peer = null; this.on.leave?.(); }
  tick() { this.beat = (this.beat ?? 0) + 1; for (const l of this.lines) { if (!l.up && performance.now() - l.at > REDIAL) { l.ws.close(); this.dial(l, this.Socket); } if (!this.peer || this.beat % 3 === 0) this.post(l, HELLO); if (this.beat % 25 === 0 && l.up) l.ws.send(Uint8Array.of(0xc0, 0)); } if (this.peer && performance.now() - this.heard > QUIET) this.lose(); }
  async close() { if (this.shut) return; clearInterval(this.timer); await Promise.all(this.lines.map((l) => this.post(l, BYE))); this.shut = true; this.peer = null; for (const l of this.lines) l.ws.close(); }
}
