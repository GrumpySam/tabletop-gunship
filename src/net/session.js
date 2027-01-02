// Two phones agreeing on a game. Each keeps telling the other where it stands, so nothing depends on any one message arriving.
//   stage: lobby, placing, ready (area marked), playing
//   guest also sends: fits (which area it has marked), round (which mission it shows), join (how often it has come in), map
//   host also sends: area (where the play area lies from the two corners) and game (round, seed, options)
import { TUNING } from '../tuning.js';
import { sanitise } from '../options.js';
import { STATE } from './pack.js';
const te = new TextEncoder(), td = new TextDecoder(), hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
export const VERSION = `1-${hash(JSON.stringify(TUNING))}`; // both phones must run the same numbers
// Do both phones hold the same map? Rounded, so only real differences count.
export const mapMark = (L) => hash([...L.props.map((p) => `${p.kind}${p.x.toFixed(1)},${p.z.toFixed(1)}`), ...L.buildings.map((b) => `${b.x.toFixed(1)},${b.z.toFixed(1)}`)].join(';'));
export const SHARED = ['mission', 'way', 'friendly', 'failure', 'scale', 'shots']; // choices that belong to the mission rather than to one phone
const num = (v, a, b) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : a), whole = (v) => Math.floor(num(v, 0, 1e9));
// Only known fields with sane values get through.
export function clean(raw) {
  const o = { v: String(raw.v).slice(0, 24), role: raw.role === 'host' ? 'host' : 'guest', stage: ['lobby', 'placing', 'ready', 'playing'].includes(raw.stage) ? raw.stage : 'lobby', paused: raw.paused === true, round: whole(raw.round), join: whole(raw.join), fits: whole(raw.fits), map: String(raw.map ?? '').slice(0, 12), area: null, game: null };
  const a = raw.area, m = raw.game; if (a) o.area = { n: whole(a.n), span: num(a.span, 0, 9), along: num(a.along, -9, 9), out: num(a.out, -9, 9), turn: num(a.turn, -9, 9), x: num(a.x, 0.4, 4), z: num(a.z, 0.4, 4), lift: num(a.lift, 0, 1.4) };
  if (m) { const all = sanitise(m.options); o.game = { round: whole(m.round), seed: whole(m.seed), options: Object.fromEntries(SHARED.map((k) => [k, all[k]])) }; } return o;
}
export class Session {
  // link: (code, handlers) => something with linked, direct, send, ping and close
  constructor(code, role, on, link) {
    this.code = code; this.role = role; this.on = on; this.you = null; this.trip = null; this.trips = []; this.drops = 0;
    this.me = { v: VERSION, role, stage: 'lobby', paused: false, round: 0, join: Math.floor(Math.random() * 60000), fits: 0, map: '', area: null, game: null };
    this.link = link(`game-${code}`, { join: () => { this.say(); on.change?.(); }, change: () => on.change?.(), leave: () => { this.drops++; this.you = null; on.left?.(); on.change?.(); }, message: (d) => this.got(d), error: (e) => { this.trouble = e; on.change?.(); } });
    this.beat = setInterval(() => this.say(), 1000); this.clock = setInterval(() => this.measure(), 3000);
  }
  get linked() { return !!this.link?.linked; }
  get host() { return this.role === 'host'; }
  // Why these two cannot play together, if so.
  get clash() { return !this.you ? null : this.you.role === this.role ? (this.host ? 'both created' : 'both joined') : this.you.v !== VERSION ? 'versions' : null; }
  // The other phone is here and can play with this one.
  get here() { return this.linked && !!this.you && !this.clash; }
  set(patch) { Object.assign(this.me, patch); this.say(); }
  say() { if (!this.linked) return; const b = te.encode(JSON.stringify(this.me)), m = new Uint8Array(b.length + 1); m[0] = STATE; m.set(b, 1); this.link.send(m); }
  got(d) { if (!(d instanceof Uint8Array) || !d.length) return; if (d[0] !== STATE) return this.on.data?.(d); let you; try { you = clean(JSON.parse(td.decode(d.subarray(1)))); } catch { return; } const was = JSON.stringify(this.you); this.you = you; if (JSON.stringify(you) !== was) this.on.change?.(); }
  async measure() { if (!this.linked) return; const t = await this.link.ping(); if (t === null || t === undefined) return; this.trips.push(t); if (this.trips.length > 400) this.trips.shift(); this.trip = [...this.trips.slice(-5)].sort((a, b) => a - b)[Math.floor(Math.min(5, this.trips.length) / 2)]; }
  // Seconds between updates: a free relay takes about ten a second, a direct link more.
  get every() { return this.link?.direct ? 0.05 : 0.1; }
  async close() { clearInterval(this.beat); clearInterval(this.clock); if (this.linked) { this.me.stage = 'lobby'; this.say(); } this.closed = true; await this.link?.close(); }
}
