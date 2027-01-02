// The ground of the flat lands, painted once when a mission starts. Each painter gets the canvas and the tools of Stage.groundTexture, and works in battlefield metres.
// The picture is made thermal afterwards: whatever is a little darker than the roads here ends up much darker.
import { RUN, APRON, TAXI } from '../sim/airfield.js'; import { ROAD, ROADS, MAP, noise } from '../sim/level.js';
const rect = ({ g, X, Z, S }, [x0, z0, x1, z1], colour) => { g.fillStyle = colour; g.fillRect(X(x0), Z(z0), (x1 - x0) * S, (z1 - z0) * S); };
const speckle = ({ spot, blob, rng }, n, size, light, dark, span) => { for (let i = 0; i < n; i++) { const [x, z] = spot(), l = dark + noise(x, z, 55) * span + rng.next() * (light - dark) | 0; blob(x, z, 1.5 + rng.next() * size, `rgba(${l + 5},${l + 4},${l - 10},.2)`); } };
// Joints between slabs of concrete, oil stains and tyre marks.
function slabs(t, [x0, z0, x1, z1], step, tint) { const { g, X, Z, S, rng, blob, plain } = t; rect(t, [x0, z0, x1, z1], tint); if (plain) return; g.strokeStyle = 'rgba(70,70,64,.35)'; g.lineWidth = 0.22 * S; g.beginPath(); for (let x = x0; x <= x1 + 0.1; x += step) { g.moveTo(X(x), Z(z0)); g.lineTo(X(x), Z(z1)); } for (let z = z0; z <= z1 + 0.1; z += step) { g.moveTo(X(x0), Z(z)); g.lineTo(X(x1), Z(z)); } g.stroke(); for (let i = 0; i < (x1 - x0) * (z1 - z0) / 90; i++) blob(x0 + rng.next() * (x1 - x0), z0 + rng.next() * (z1 - z0), 0.5 + rng.next() * 1.6, rng.next() < 0.6 ? 'rgba(96,94,86,.3)' : 'rgba(196,192,180,.3)'); }
const tracks = ({ stroke, blob, rng, plain }, edge, road, rut) => { for (const r of ROADS) { stroke(r, ROAD + 4, edge); } for (const r of ROADS) stroke(r, ROAD - 0.6, road); if (plain) return; for (const r of ROADS) { for (const [x, z] of r) for (let i = 0; i < 4; i++) blob(x + (rng.next() - 0.5) * 9, z + (rng.next() - 0.5) * 9, 0.6 + rng.next() * 2, rng.next() < 0.5 ? 'rgba(120,112,92,.3)' : 'rgba(206,198,174,.3)'); for (const k of [-1.35, 1.35]) stroke(r, 0.9, rut, k); } };
// Trodden, warmer earth round every building.
const worn = ({ L, blob, rng, plain }, n, colour) => { if (!plain) for (const b of L.buildings) if (b.kind) for (let i = 0; i < n; i++) { const a = rng.next() * 6.3, q = Math.hypot(b.hw, b.hd); blob(b.x + Math.cos(a) * q * (0.6 + rng.next() * 0.5), b.z + Math.sin(a) * q * (0.6 + rng.next() * 0.5), 1.6 + rng.next() * 3, colour); } };
// Paved streets: kerbs, a broken line down the middle.
function streets(t, width, kerb, road, line) { const { g, stroke, S, plain, blob, rng } = t; for (const r of ROADS) stroke(r, width + 4.4, kerb); for (const r of ROADS) stroke(r, width, road); if (plain) return; for (const r of ROADS) for (const [x, z] of r) for (let i = 0; i < 2; i++) blob(x + (rng.next() - 0.5) * width, z + (rng.next() - 0.5) * width, 0.5 + rng.next() * 1.8, rng.next() < 0.55 ? 'rgba(84,82,76,.32)' : 'rgba(190,186,174,.25)'); if (line) { g.setLineDash([2.6 * S, 3.4 * S]); for (const r of ROADS) stroke(r, 0.28, line); g.setLineDash([]); } }

export const GROUNDS = {
  airfield(t) {
    const { g, X, Z, S, rng, blob, plain } = t; rect(t, [MAP.x0, MAP.z0, 400, 160], '#70775f'); if (!plain) speckle(t, 9000, 9, 142, 92, 20);
    worn(t, 10, 'rgba(146,136,110,.25)'); tracks(t, 'rgba(140,132,104,.4)', '#a89c7e', 'rgba(108,98,78,.7)');
    for (const [x0, z0, x1, z1] of TAXI.slice(1)) { const r = [Math.min(x0, x1) - 8, Math.min(z0, z1) - 8, Math.max(x0, x1) + 8, Math.max(z0, z1) + 8]; slabs(t, r, 8, '#9b9a90'); }
    slabs(t, APRON, 7.5, '#a3a197'); rect(t, RUN, '#8f908a');
    if (!plain) { // worn rubber at both ends, and the seams the grass has found
      for (let i = 0; i < 700; i++) { const s = rng.next() < 0.5 ? -1 : 1, x = s * (300 - Math.abs(rng.next() - rng.next()) * 150), z = -95 + (rng.next() - 0.5) * 13; g.fillStyle = 'rgba(56,56,52,.16)'; g.fillRect(X(x), Z(z), (8 + rng.next() * 22) * S, 0.6 * S); } for (let i = 0; i < 260; i++) blob(RUN[0] + rng.next() * 690, rng.next() < 0.5 ? RUN[1] : RUN[3], 0.8 + rng.next() * 1.8, 'rgba(112,119,95,.8)');
    }
    g.fillStyle = '#e9e7da'; for (let x = -318; x < 318; x += 26) g.fillRect(X(x), Z(-95.35), 14 * S, 0.8 * S); for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const z = -95 + (i - 3.5) * 3.5 - 0.8; g.fillRect(X(s > 0 ? 312 : -336), Z(z), 24 * S, 1.6 * S); } for (const z of [RUN[1] + 0.8, RUN[3] - 1.3]) g.fillRect(X(RUN[0]), Z(z), 690 * S, 0.45 * S);
    g.strokeStyle = 'rgba(233,222,150,.9)'; g.lineWidth = 0.35 * S; g.beginPath(); g.moveTo(X(13), Z(14)); g.lineTo(X(13), Z(-72)); g.quadraticCurveTo(X(13), Z(-95), X(-14), Z(-95)); g.moveTo(X(-160), Z(-58)); g.lineTo(X(160), Z(-58)); g.stroke(); g.beginPath(); g.arc(X(13), Z(-10), 11.5 * S, 0, 7); g.stroke(); // where the plane stands
  },
  oilfield(t) {
    const { g, X, Z, S, L, rng, blob, plain } = t; rect(t, [MAP.x0, MAP.z0, 400, 320], '#9c937b'); if (!plain) { speckle(t, 9000, 10, 176, 128, 24); g.strokeStyle = 'rgba(178,168,140,.35)'; g.lineWidth = 1.2 * S; for (let i = 0; i < 46; i++) { const x = MAP.x0 + rng.next() * 800, z = MAP.z0 + rng.next() * 640, a = rng.next() * 6.3; g.beginPath(); g.moveTo(X(x), Z(z)); g.quadraticCurveTo(X(x + Math.cos(a) * 60 + 20), Z(z + Math.sin(a) * 60), X(x + Math.cos(a) * 130), Z(z + Math.sin(a) * 130 + 20)); g.stroke(); } } // old wheel tracks
    worn(t, 8, 'rgba(150,140,114,.3)'); tracks(t, 'rgba(160,150,122,.5)', '#b5a987', 'rgba(118,108,86,.7)'); slabs(t, [-22, -22, 30, 22], 8, '#a4a096');
    for (const h of L.hot) { // soaked black, or bunded off on clean concrete
      if (h.kind === 'tanks') slabs(t, [h.x - 20, h.z - 20, h.x + 20, h.z + 20], 10, '#8f8b80'); else if (h.kind === 'plant') slabs(t, [h.x - 14, h.z - 12, h.x + 14, h.z + 12], 7, '#a09c90'); else { slabs(t, [h.x - 7, h.z - 7, h.x + 7, h.z + 7], 7, '#8d887c'); rect(t, [h.x + 8, h.z - 10, h.x + 16, h.z - 3], '#3b382f'); } if (!plain) for (let i = 0; i < 26; i++) blob(h.x + (rng.next() - 0.5) * h.r * 1.7, h.z + (rng.next() - 0.5) * h.r * 1.7, 0.7 + rng.next() * 2.8, 'rgba(44,40,32,.36)');
    }
    if (!plain) for (const p of L.props) if (p.kind === 'pump') for (let i = 0; i < 6; i++) blob(p.x + (rng.next() - 0.5) * 7, p.z + (rng.next() - 0.5) * 7, 0.8 + rng.next() * 2, 'rgba(44,40,32,.34)');
  },
  embassy(t) {
    const { g, X, Z, S, L, rng, blob, plain } = t; rect(t, [MAP.x0, MAP.z0, 400, 320], '#8d897c'); if (!plain) speckle(t, 7000, 7, 158, 112, 18); worn(t, 4, 'rgba(160,154,136,.28)');
    for (const [x, z] of L.spare) { g.fillStyle = '#6f775c'; g.beginPath(); g.arc(X(x), Z(z), 33 * S, 0, 7); g.fill(); if (!plain) for (let i = 0; i < 90; i++) { const a = rng.next() * 6.3, d = Math.sqrt(rng.next()) * 32; blob(x + Math.cos(a) * d, z + Math.sin(a) * d, 1 + rng.next() * 3, rng.next() < 0.5 ? 'rgba(92,102,74,.4)' : 'rgba(136,138,106,.35)'); } g.strokeStyle = '#a59f8c'; g.lineWidth = 2.4 * S; g.beginPath(); g.arc(X(x), Z(z), 22 * S, 0, 7); g.moveTo(X(x - 32), Z(z)); g.lineTo(X(x + 32), Z(z)); g.stroke(); }
    streets(t, 10, '#a5a195', '#8b8a86', 'rgba(226,222,204,.7)'); slabs(t, [-20, -20, 20, 20], 5, '#aaa596'); g.fillStyle = '#6f775c'; for (const r of [[-19, 0, -14, 9], [14.5, 14, 19, 19]]) rect(t, r, '#6f775c'); rect(t, [-4, 20, 4, 34], '#98948a');
  },
  market(t) {
    const { rng, blob, plain, L } = t; rect(t, [MAP.x0, MAP.z0, 400, 320], '#988c74'); if (!plain) speckle(t, 8000, 8, 170, 122, 20); worn(t, 4, 'rgba(172,158,126,.3)');
    for (const [x, z] of L.spare.slice(0, 2)) for (let i = 0; i < 60; i++) { const a = rng.next() * 6.3, d = Math.sqrt(rng.next()) * 30; blob(x + Math.cos(a) * d, z + Math.sin(a) * d, 2 + rng.next() * 4, 'rgba(178,166,136,.35)'); }
    streets(t, ROAD, 'rgba(166,152,122,.6)', '#ae9f7f', null); for (const k of [0, 1]) { const r = ROADS[k], { stroke } = t; stroke(r, 17, '#a39a86'); stroke(r, 13, '#8c8880'); if (!plain) { const { g, S } = t; g.setLineDash([2.6 * S, 3.4 * S]); stroke(r, 0.3, 'rgba(222,216,196,.6)'); g.setLineDash([]); } }
    for (let i = 0; i < 300; i++) { const a = rng.next() * 6.3, d = Math.sqrt(rng.next()) * 25; blob(Math.cos(a) * d, Math.sin(a) * d, 1 + rng.next() * 3, rng.next() < 0.5 ? 'rgba(174,160,128,.35)' : 'rgba(126,114,92,.3)'); }
    // The furrow the helicopter ploughed as it came down, and what it burnt.
    const { g, X, Z, S } = t; g.strokeStyle = 'rgba(64,58,48,.7)'; g.lineWidth = 3.4 * S; g.lineCap = 'round'; g.beginPath(); g.moveTo(X(-3), Z(-28)); g.quadraticCurveTo(X(2), Z(-16), X(9), Z(-7)); g.stroke(); for (let i = 0; i < 60; i++) blob(9 + (rng.next() - 0.5) * 17, -6 + (rng.next() - 0.5) * 17, 0.8 + rng.next() * 2.4, 'rgba(40,38,34,.35)');
  },
};
