// Small binary messages between two phones, and a way to make sure the important ones arrive.
export const STATE = 1, NEWS = 2, ORDERS = 3; // first byte of a message. 78 belongs to the link itself.
const TURN = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export class Out {
  constructor(size = 2048) { this.v = new DataView(new ArrayBuffer(size)); this.at = 0; }
  u8(x) { this.v.setUint8(this.at, x); this.at += 1; return this; }
  u16(x) { this.v.setUint16(this.at, x); this.at += 2; return this; }
  i16(x) { this.v.setInt16(this.at, clamp(Math.round(x), -32768, 32767)); this.at += 2; return this; }
  pos(...m) { for (const x of m) this.i16(x * 50); return this; } // metres, to 2 cm
  near(...m) { for (const x of m) this.u8(clamp(Math.round(x * 8), -127, 127) + 128); return this; } // up to 16 m, to 12 cm
  turn(a) { return this.u16(Math.round(a / TURN * 65536) & 65535); }
  face(a) { return this.u8(Math.round(a / TURN * 256) & 255); }
  bits(...b) { return this.u8(b.reduce((n, x, i) => n + (x ? 1 << i : 0), 0)); }
  raw(b) { new Uint8Array(this.v.buffer).set(b, this.at); this.at += b.length; return this; }
  done() { return new Uint8Array(this.v.buffer.slice(0, this.at)); }
}
// Reading past the end throws, so a damaged message is dropped whole by whoever reads it.
export class In {
  constructor(b) { this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.at = 0; }
  u8() { return this.v.getUint8(this.at++); }
  u16() { this.at += 2; return this.v.getUint16(this.at - 2); }
  i16() { this.at += 2; return this.v.getInt16(this.at - 2); }
  pos() { return this.i16() / 50; }
  near() { return (this.u8() - 128) / 8; }
  turn() { return this.u16() / 65536 * TURN; }
  face() { return this.u8() / 256 * TURN; }
  bits(n = 8) { const x = this.u8(); return Array.from({ length: n }, (_, i) => !!(x & (1 << i))); }
  raw(n) { if (this.at + n > this.v.byteLength) throw new RangeError('short'); const b = new Uint8Array(this.v.buffer, this.v.byteOffset + this.at, n); this.at += n; return b; }
}
// Keeps sending each item until the other side says it has everything up to that one.
const AGAIN = 0.35; // seconds before an unanswered item is sent again
export class Sure {
  constructor() { this.next = 1; this.list = []; }
  add(bytes) { this.list.push({ n: this.next++, bytes, sent: -Infinity }); }
  write(out, now, room) {
    const at = out.at; let count = 0; out.u8(0);
    for (const o of this.list) { if (now - o.sent < AGAIN) continue; if (count === 255 || out.at - at + o.bytes.length + 3 > room) break; o.sent = now; out.u16(o.n).u8(o.bytes.length).raw(o.bytes); count++; }
    out.v.setUint8(at, count);
  }
  heard(upTo) { while (this.list.length && this.list[0].n <= upTo) this.list.shift(); }
}
// The other end: lets each item through once, whatever order they come in.
export class Heard {
  constructor() { this.upTo = 0; this.early = new Set(); }
  read(r, take) { for (let n = r.u8(); n > 0; n--) { const id = r.u16(), b = r.raw(r.u8()); if (this.fresh(id)) take(new In(b)); } }
  fresh(n) { if (n <= this.upTo || this.early.has(n)) return false; this.early.add(n); while (this.early.delete(this.upTo + 1)) this.upTo++; return true; }
}
