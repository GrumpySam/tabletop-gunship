// The hangar page: which loadout, what it carries, and one weapon up close. The scene behind it is in scene.js and only loaded when the page opens.
// On a phone that cannot draw the scene the same choices are shown as a list.
import { make, choice } from '../menu.js';
import { SLOTS, fitted, standard, usual, equip, tankers } from '../arsenal.js';
import { TUNING } from '../tuning.js';
import { rookie } from '../save.js';
const $ = (id) => document.getElementById(id), GROUND = { gun: 'Guns', rocket: 'Rockets', missile: 'Missiles' }, SCALE = ['Soldiers', 'Cars', 'Tanks', 'Area'];
const ALL = Object.fromEntries(Object.entries(SLOTS).flatMap(([slot, s]) => Object.entries(s.weapons).map(([id, w]) => [id, { ...w, id, slot }]))), NAMES = Object.fromEntries(Object.values(ALL).map((w) => [w.id, w.name]));
export const NO_TANKS = 'Nothing in this loadout stops a tank. Huntsman, Piper and Bodkin do.';

export class HangarPage {
  // on.closer(): a weapon is about to be shown up close, on.farther(): back to all of them, on.next(): on to the missions, on.rename().
  constructor(pilot, on) { Object.assign(this, { pilot, on, seen: null, flat: false }); $('hangar-name').onclick = () => on.rename(); }
  get order() { return this.scene ? this.layers[ALL[this.seen].slot] : Object.keys(SLOTS[ALL[this.seen].slot].weapons); }
  open() { this.seen = null; this.up = true; this.draw(); this.start(); }
  // The scene stays as it is while the player is on another page, and goes when a mission starts.
  leave() { this.up = false; this.scene?.rest(); }
  drop() { this.leave(); this.scene?.dispose(); this.scene = null; }
  async start() {
    if (this.flat) return; if (this.scene) { this.scene.run(); return; } if (this.building) return; this.building = true; $('hangar-wait').hidden = false;
    try {
      const { Hangar, LAYERS } = await import('./scene.js'); this.layers = LAYERS;
      // A canvas whose drawing was thrown away cannot be used again.
      const old = $('hangar-view'), canvas = old.cloneNode(); old.replaceWith(canvas); const scene = new Hangar(canvas, NAMES, (id) => id ? this.look(id) : this.seen && this.on.farther());
      scene.onLost = () => { if (this.scene === scene) this.list(); }; this.scene = scene; this.mark(); scene.look(this.seen, this.panel()); scene.t = 1; if (this.up) scene.run(); await scene.load();
    } catch (e) { console.warn('No hangar scene:', e); if (!this.scene) this.list(); } finally { this.building = false; $('hangar-wait').hidden = true; }
  }
  list() { this.scene?.rest(); this.scene = null; this.flat = true; this.seen = null; if (this.up) this.draw(); }
  look(id) { if (!this.seen) this.on.closer(); this.seen = id; this.draw(); }
  step(d) { const o = this.order; this.look(o[(o.indexOf(this.seen) + d + o.length) % o.length]); }
  fit(id) { this.pilot.change((d) => { d.loadouts[d.using][ALL[id].slot] = id; }); }
  panel() { return ($('hangar-side').firstElementChild?.offsetWidth ?? 0) + 14; }
  mark() { this.scene?.mark(Object.values(fitted(this.pilot.loadout)), this.seen); }
  draw() {
    const { pilot, seen } = this, now = pilot.loadout, flies = fitted(now), w = seen && ALL[seen], note = (t) => make('p', { className: 'note', textContent: t });
    // low: a phone held sideways with the browser's address bar in view
    $('hangar-title').textContent = w ? GROUND[w.slot] : 'Hangar'; $('hangar').classList.toggle('near', !!w); $('hangar').classList.toggle('flat', this.flat); const { clientWidth: wide, clientHeight: high } = $('hangar'); $('hangar').classList.toggle('tight', wide < 2 * high); $('hangar').classList.toggle('low', high < 376); $('hangar-list').hidden = !this.flat;
    $('hangar-tabs').replaceChildren(choice('Loadout', Object.fromEntries(pilot.data.loadouts.map((l, i) => [i, l.name])), String(pilot.data.using), (v) => { pilot.change((d) => { d.using = Number(v); }); this.draw(); }));
    // A first mission is best flown with the standard weapons. That is advice: nothing is locked.
    const plain = usual(now), soft = !tankers(equip(TUNING, now).weapons).length, advice = [];
    if (rookie(pilot.data)) advice.push(make('div', { className: 'tip' }, make('p', { textContent: plain ? 'First mission? These three are what we recommend.' : soft ? 'Nothing here stops a tank.' : 'We recommend the standard weapons first.' }), ...(plain ? [] : [make('button', { className: 'small', textContent: 'Use standard', onclick: () => { pilot.change((d) => { Object.assign(d.loadouts[d.using], standard()); }); this.draw(); } })])));
    else if (soft) advice.push(make('p', { className: 'tip', textContent: NO_TANKS }));
    const go = make('button', { className: 'primary' });
    if (w) {
      const has = flies[w.slot] === seen, arrow = (d, t, label) => { const b = make('button', { className: 'small', textContent: t, onclick: () => this.step(d) }); b.setAttribute('aria-label', label); return b; };
      const bars = w.rate.map((v, i) => { const b = make('span', { className: 'bar' }, make('span', { textContent: SCALE[i] }), make('span', { className: 'five' }, ...Array.from({ length: 5 }, (_, k) => make('i', { className: k < v ? 'on' : '' })))); b.setAttribute('role', 'img'); b.setAttribute('aria-label', `${SCALE[i]}: ${v} of 5`); return b; });
      $('hangar-side').replaceChildren(make('div', { className: 'info' }, make('div', { className: 'turn' }, arrow(-1, '‹', 'Previous weapon'), make('div', {}, make('small', { textContent: w.kind }), make('b', { textContent: w.name })), arrow(1, '›', 'Next weapon')), make('p', { textContent: w.what }), ...bars));
      go.textContent = has ? 'Fitted' : 'Fit this one'; go.disabled = has; go.onclick = () => { this.fit(seen); this.on.farther(); };
    } else {
      $('hangar-side').replaceChildren(...(this.flat ? [] : Object.values(flies).map((id) => make('button', { className: 'pick', onclick: () => this.look(id) }, make('small', { textContent: ALL[id].kind }), make('b', { textContent: ALL[id].name })))), ...(this.flat ? [] : advice));
      if (this.flat) $('hangar-list').replaceChildren(...advice, ...Object.entries(SLOTS).map(([slot, s]) => { const id = flies[slot]; return make('section', { className: 'group arm' }, make('h2', { textContent: s.label }), choice(s.label, Object.fromEntries(Object.entries(s.weapons).map(([v, a]) => [v, a.name])), id, (v) => { this.fit(v); this.draw(); }), make('p', { className: 'note' }, make('b', { textContent: ALL[id].kind }), `. ${ALL[id].what}`)); }), note('This phone cannot show the hangar itself, so here are the weapons as a list.'));
      go.textContent = 'Choose mission'; go.onclick = () => this.on.next();
    }
    $('hangar-go').replaceChildren(go); this.mark(); this.scene?.look(seen, this.panel());
  }
}
