// Why can two phones not reach each other directly? Each looks at its own connection, and they compare notes.
const servers = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }], WAIT = 5000;
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
const net = (ip) => ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; // an IPv6 home shares the first half
// Reads the lines a browser lists for itself. Addresses never leave this phone: only a scrambled print of them does.
export async function sum(candidates, code) {
  const o = { local: 'none', outside: false, strict: false, prints: [] }, ports = new Map(), seen = new Set();
  for (const c of candidates) { const p = c.split(' '), ip = p[4], kind = p[7]; if (!ip || p[2]?.toLowerCase() !== 'udp') continue;
    if (kind === 'host') o.local = ip.endsWith('.local') ? (o.local === 'plain' ? 'plain' : 'disguised') : 'plain';
    if (kind === 'srflx') { o.outside = true; seen.add(net(ip)); const from = p[p.indexOf('rport') + 1], set = ports.get(`${ip.includes(':')}${from}`) ?? new Set(); set.add(p[5]); ports.set(`${ip.includes(':')}${from}`, set); } }
  o.strict = [...ports.values()].some((s) => s.size > 1); o.prints = await Promise.all([...seen].map((ip) => hash(`${code}/${ip}`))); return o;
}
export async function probe(code) {
  const list = []; let pc; try { pc = new RTCPeerConnection({ iceServers: servers }); pc.createDataChannel('probe'); const done = new Promise((r) => { pc.onicecandidate = (e) => e.candidate ? e.candidate.candidate && list.push(e.candidate.candidate) : r(); setTimeout(r, WAIT); }); await pc.setLocalDescription(await pc.createOffer()); await done; } catch { /* reported as nothing found */ } finally { pc?.close(); }
  return { ...await sum(list, code), type: navigator.connection?.type ?? 'unknown' };
}
export function why(a, b) {
  if (!a || !b) return 'not known yet'; const same = a.prints.some((p) => b.prints.includes(p)), mobile = [a, b].some((x) => x.type === 'cellular');
  if (!a.outside || !b.outside) return `${a.outside ? 'the other phone' : 'this phone'} cannot reach the internet the way direct links need. A VPN or a strict network does that`;
  if (mobile) return 'one phone is on mobile data. Put both on the same Wi-Fi';
  if (!same) return 'the phones are on different internet connections, or one uses a VPN. Put both on the same Wi-Fi with VPNs off';
  if (a.local === 'disguised' || b.local === 'disguised') return 'same connection, but the phones cannot look up each other\'s hidden local address. Guest Wi-Fi and some routers block that';
  return 'same connection, but the router keeps devices apart. Guest Wi-Fi often does, and routers call it "isolation"';
}
export const tell = (x) => x ? `${x.type}, local address ${x.local}, internet address ${x.outside ? 'found' : 'NOT found'}${x.strict ? ', strict router' : ''}` : 'not known';
