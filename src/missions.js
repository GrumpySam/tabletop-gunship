// The mission page: one card for each mission, with the choice whether the way in and out are dealt at random or picked by the player.
import { make, choice } from './menu.js'; import { MISSIONS, pathOf } from './sim/level.js';
export const CARDS = [
  ['boatIn', 'boat', 'Shore landing', 'In by boat, out by helicopter'], ['heloIn', 'helicopter', 'Air assault', 'In by helicopter, out by boat'], ['canyon', 'canyon', 'Canyon rescue', 'Free the prisoners'],
  ['airfield', 'airfield', 'Night airfield', 'Catch the leader before the plane leaves'], ['oilfield', 'oilfield', 'Oil field', 'Free the workers, and mind the tanks'], ['embassy', 'embassy', 'Embassy', 'Get the staff out, then yourselves'], ['market', 'market', 'Crash site', 'Bring the helicopter crew to the convoy'],
];
export const nameOf = (key) => CARDS.find((c) => c[0] === key)[2];

// pick(key): this mission is chosen. options['pick_' + key] says whether its card asks for the route.
export const cards = (options, save, pick) => CARDS.map(([key, img, name, line]) => {
  const go = make('button', { className: 'pickme', onclick: () => pick(key) }, make('b', { textContent: name }), make('span', { textContent: line })); go.dataset.mission = key; go.setAttribute('aria-current', options.mission === key);
  const box = make('article', { className: 'mission' }, go, choice(`Route, ${name}`, { random: 'Random', choose: 'Choose route' }, options[`pick_${key}`], (v) => { options[`pick_${key}`] = v; save(); }));
  box.style.setProperty('--img', `url(../img/${img}.webp)`); return box;
});

// A small map of the chosen way through: north is up, the other ways stay faintly in view.
const NS = 'http://www.w3.org/2000/svg', svg = (tag, at, ...inside) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...inside); return e; };
function map(key, way) {
  const all = [0, 1, 2, 3].map((i) => pathOf(key, i)), pts = all.flatMap((r) => [...r.in, ...r.out]), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0, W = 200, H = 128, m = 18, k = Math.min((W - 2 * m) / w, (H - 2 * m) / h);
  const at = ([x, z]) => [(W - w * k) / 2 + (x - x0) * k, (H - h * k) / 2 + (z - z0) * k], line = (r, cls) => svg('polyline', { class: cls, points: r.map((p) => at(p).map((v) => v.toFixed(1)).join()).join(' ') }), now = all[way], dot = (r, cls, t) => { const [x, y] = at(r[0]), up = at(r[Math.min(4, r.length - 1)])[1] < y - 3, b = svg('text', { x, y: up ? y + 16 : y - 8 }); /* on the side the line does not leave from */ b.textContent = t; return [svg('circle', { class: cls, cx: x, cy: y, r: 4.5 }), b]; };
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'routes', role: 'img', 'aria-label': 'Map of the route, north is up' }, ...all.flatMap((r) => [line(r.in, 'off'), line(r.out, 'off')]), line(now.in, 'in'), line(now.out, 'out'), svg('rect', { class: 'goal', x: at([0, 0])[0] - 4, y: at([0, 0])[1] - 4, width: 8, height: 8 }), ...dot(now.in, 'in', 'IN'), ...dot([...now.out].reverse(), 'out', 'OUT'));
}
// The extra question. changed(way): '0' to '3'. First bit: which way in, second: which way out.
export function route(key, way, changed) {
  const { ways } = MISSIONS[key]; let i = way === 'random' ? 0 : Number(way); const pic = make('div', { className: 'map' }), show = () => { pic.replaceChildren(map(key, i)); changed(String(i)); }, row = (label, names, bit) => make('div', { className: 'set' }, make('span', { textContent: label }), choice(label, { 0: names[0], 1: names[1] }, String(i >> bit & 1), (v) => { i = (i & ~(1 << bit)) | (Number(v) << bit); show(); }));
  show(); return make('div', { className: 'route' }, pic, make('div', { className: 'group' }, row('Way in', ways.in, 0), row('Way out', ways.out, 1)));
}
