// Small line drawings for the menus and for marking the play area. White is the room, amber is what the player does.
// The surface is seen from where the player stands. u: left to right, v: near to far, both 0 to 1.
const at = (u, v, up = 0) => [16 + 30 * v + (128 - 60 * v) * u, 74 - 44 * v - up];
const pts = (list) => list.map((p) => p.map((n) => n.toFixed(1)).join()).join(' ');
const shape = (list, cls) => `<polygon class="${cls}" points="${pts(list)}"/>`, line = (list, cls = 'l') => `<polyline class="${cls}" points="${pts(list)}"/>`;
const box = (u0, v0, u1, v1, up = 0) => [at(u0, v0, up), at(u1, v0, up), at(u1, v1, up), at(u0, v1, up)];
const table = () => shape(box(0, 0, 1, 1), 'top') + line([[16, 74], [16, 79], [144, 79], [144, 74]]) + line([[23, 79], [23, 99]]) + line([[137, 79], [137, 99]]);
const floor = () => shape(box(-0.12, -0.3, 1.12, 1.15), 'top') + [0.25, 0.75].map((u) => line([at(u, -0.3), at(u, 1.15)], 'f')).join('') + [0.05, 0.6].map((v) => line([at(-0.12, v), at(1.12, v)], 'f')).join('');
const aim = ([x, y]) => `<g class="a"><circle cx="${x}" cy="${y}" r="7"/><path d="M${x - 12} ${y}h7M${x + 5} ${y}h7M${x} ${y - 12}v7M${x} ${y + 5}v7"/></g>`;
const dot = (n, [x, y]) => `<circle class="d" cx="${x}" cy="${y}" r="8.5"/><text x="${x}" y="${y}">${n}</text>`;
// An arrow from a to b, with a head at the end, or at both ends.
const arrow = (a, b, both = false) => { const t = Math.atan2(b[1] - a[1], b[0] - a[0]), head = ([x, y], k) => `M${x - Math.cos(t + 0.6) * 7 * k} ${y - Math.sin(t + 0.6) * 7 * k}L${x} ${y}L${x - Math.cos(t - 0.6) * 7 * k} ${y - Math.sin(t - 0.6) * 7 * k}`; return `<path class="a" d="M${a}L${b}${head(b, 1)}${both ? head(a, -1) : ''}"/>`; };
const phone = (x, y, w, h, inside = '') => `<rect class="p" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="5"/>${inside}`;
const button = (x, y, w, h, on) => `<rect class="${on ? 'b' : 'q'}" x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/>`;
const hud = (left, right) => phone(80, 52, 140, 76) + button(16, 66, 30, 18, left) + button(114, 66, 30, 18, right) + `<path class="l" d="M72 52h16M80 44v16"/>`;
const DRAWN = {
  square: () => floor() + shape(box(0.24, 0.1, 0.76, 0.8), 'z') + aim(at(0.5, 0.42)),
  corners: () => table() + shape(box(0, 0, 1, 1), 'z') + dot(1, at(0, 0)) + dot(2, at(1, 0)) + dot(3, at(0.5, 1)),
  scan: () => floor() + phone(80, 52, 46, 25) + `<path class="a" d="M44 66Q34 52 44 38M116 66Q126 52 116 38M37 39l7-1 2 7M123 39l-7-1-2 7"/>`,
  a: () => table() + aim(at(0, 0)),
  b: () => table() + dot(1, at(0, 0)) + arrow(at(0.1, 0), at(0.88, 0)) + aim(at(1, 0)),
  c: () => table() + shape(box(0, 0, 1, 0.62), 'z') + dot(1, at(0, 0)) + dot(2, at(1, 0)) + arrow(at(0.5, 0.1), at(0.5, 0.8)) + aim(at(0.5, 1)),
  size: () => floor() + shape(box(0.2, 0.1, 0.8, 0.85), 'z') + arrow(at(0.22, -0.08), at(0.78, -0.08), true) + arrow(at(0.9, 0.12), at(0.92, 0.86), true),
  height: () => shape(box(0.12, 0.05, 0.88, 0.85), 'g') + [[0.12, 0.05], [0.88, 0.05], [0.88, 0.85], [0.12, 0.85]].map(([u, v]) => line([at(u, v), at(u, v, 24)], 'g')).join('') + shape(box(0.12, 0.05, 0.88, 0.85, 24), 'z') + arrow([150, 74], [150, 44]),
  turn: () => `<rect class="g" x="66" y="24" width="28" height="56" rx="5"/>` + phone(80, 52, 62, 32) + `<path class="a" d="M112 26Q126 34 127 50M121 44l6 7 5-8"/>`,
  look: () => floor() + shape(box(0.24, 0.1, 0.76, 0.8), 'z') + phone(80, 24, 44, 24) + arrow([52, 24], [30, 24]) + arrow([108, 24], [130, 24]),
  chair: () => '<path class="g" d="M54 34v44h42M96 78v18M54 78v18"/><circle class="l" cx="70" cy="22" r="8"/><path class="l" d="M68 32L66 70H94L98 94M69 42L82 54L98 48"/><path class="b" d="M98 36l5 1-3 18-5-1z"/><path class="a" d="M108 44L132 38M108 50L134 58" stroke-dasharray="3 5"/>',
  turnaim: () => phone(80, 52, 62, 32) + aim([80, 52]) + arrow([42, 52], [20, 52]) + arrow([118, 52], [140, 52]) + arrow([80, 30], [80, 12]) + arrow([80, 74], [80, 92]),
  fly: () => shape(box(0.24, 0.16, 0.76, 0.84), 'z') + '<path class="a" d="M30 74Q80 118 130 74M34 86l-5-13 13 2M126 86l5-13-13 2"/>',
  weapon: () => hud(true, false),
  fire: () => hud(false, true) + aim([80, 52]),
  open1: () => phone(80, 52, 50, 92) + line([[64, 22], [96, 22]]) + line([[64, 30], [88, 30]]) + button(62, 58, 36, 14, true),
  open2: () => phone(80, 52, 50, 92) + shape([[56, 58], [104, 58], [104, 97], [56, 97]], 'top') + line([[63, 67], [82, 67]]) + button(63, 78, 34, 12, true),
  open3: () => phone(80, 52, 112, 62) + shape(box(0.26, 0.12, 0.74, 0.78), 'z') + aim(at(0.5, 0.42)),
};
export const picture = (name) => `<svg class="pic" viewBox="0 0 160 104" aria-hidden="true">${DRAWN[name]()}</svg>`;
const icon = (d) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, HORN = 'M4 9.5h3.5L12 5.5v13l-4.5-4H4z';
export const ICONS = { loud: icon(HORN + 'M15.5 9q2 3 0 6M18.5 6.5q3.6 5.5 0 11'), mute: icon(HORN + 'M16 9.5l5 5M21 9.5l-5 5'), flip: icon('M5 10a7.5 7.5 0 0 1 13.5-2.5M19 14a7.5 7.5 0 0 1-13.5 2.5M19 3.5v4.5h-4.5M5 20.500v-4.500h4.500'), left: icon('M15 4.500l-7.500 7.500 7.500 7.500'), right: icon('M9 4.500l7.500 7.500-7.500 7.500'), pause: icon('M8.500 5.500v13M15.500 5.500v13') };
