// The pilot page: call sign, record, the three loadouts and the backup link. What a save is and what is allowed in it is in save.js.
import { make, choice } from './menu.js';
import { SLOTS, fitted, standard, usual, equip, tankers } from './arsenal.js';
import { TUNING } from './tuning.js';
import { repair, tidy, flown, won, rookie, pack, unpack, meet, LONGEST } from './save.js';
const KEY = 'gunship.pilot', SAID_NO = 'gunship.pilot.no';
// Names to pick with a tap. Typing is awkward in the iPhone viewer, where the keyboard stays upright while the game lies on its side.
const CALLS = ['Viper', 'Longbow', 'Nomad', 'Havoc', 'Raven', 'Saber', 'Ghost', 'Hammer', 'Falcon', 'Outlaw', 'Specter', 'Mako'], SORTIES = ['Radar raid', 'Tank hunt', 'Night watch', 'Close cover', 'Fire support', 'Heavy metal'];

export class Pilot {
  constructor(store) { this.store = store; const was = store.get(KEY); this.before = !!was; this.data = repair(was); this.kept = true; }
  // Reads what is kept first: the game may be open in a second tab.
  change(edit) { const now = this.store.get(KEY); if (now && this.kept) this.data = repair(now); edit(this.data); this.data.changed = Date.now(); this.write(); }
  write() { this.kept = this.store.set(KEY, this.data); if (this.kept) navigator.storage?.persist?.().catch(() => {}); } // asks the browser not to clear it when space runs low
  take(theirs) { this.data = theirs; this.write(); }
  get loadout() { return this.data.loadouts[this.data.using]; }
  link(base) { return `${base}#pilot=${pack(this.data)}`; }
  // Turning a link down is remembered, because an iPhone brings the same one along each time.
  meet(theirs) { return this.store.get(SAID_NO) === theirs.id + theirs.changed ? 'keep' : meet(this.data, theirs); }
  refuse(theirs) { this.store.set(SAID_NO, theirs.id + theirs.changed); }
}
// The save in an address: after the # in a backup link, so that it is never sent to a server, or handed to the iPhone viewer as a choice.
export const carried = (hash, query) => /^#pilot=/.test(hash) ? { save: unpack(hash.slice(7)) } : query.has('pilot') ? { save: unpack(query.get('pilot')) } : null;
export const summary = (s) => `${s.call || 'No call sign'}, ${flown(s)} mission${flown(s) === 1 ? '' : 's'} finished, ${won(s)} won`;

// A name to type, or to pick with a tap.
function naming(id, label, now, longest, ideas, save) {
  const input = make('input', { id, value: now, maxLength: longest, autocomplete: 'off', spellcheck: false, placeholder: 'Type a name', enterKeyHint: 'done' }), idea = make('button', { textContent: 'Suggest one' });
  input.oninput = () => save(tidy(input.value, longest)); input.onblur = () => { input.value = save(tidy(input.value, longest)); }; input.onkeydown = (e) => { if (e.key === 'Enter') input.blur(); };
  idea.onclick = () => { const others = ideas.filter((n) => n !== input.value); input.value = save(others[Math.floor(Math.random() * others.length)]); };
  return make('div', { className: 'field name' }, make('label', { htmlFor: id, textContent: label }), input, idea);
}
// Fills the page. on.share(button): the backup link is wanted. on.other: a pilot that came by link and was turned down, on.swap(): the player wants that one after all.
export function pilotPage(box, pilot, on) {
  const s = pilot.data, group = (title, ...inside) => make('section', { className: 'group' }, make('h2', { textContent: title }), ...inside), note = (t) => make('p', { className: 'note', textContent: t });
  const kept = note(''), tell = () => { kept.textContent = pilot.kept ? 'Saved on this phone. Clearing the browser\'s data deletes it, and so can not playing for a while on an iPhone. The backup link brings it back, on this phone or another one.' : 'This browser does not keep anything after the page is closed. Use the backup link.'; };
  const call = naming('pilot-call', 'Call sign', s.call, LONGEST.call, CALLS, (v) => { pilot.change((d) => { d.call = v; }); tell(); return v; });
  const first = rookie(s), record = make('p', { textContent: first ? 'No missions finished yet' : `${flown(s)} mission${flown(s) === 1 ? '' : 's'} finished, ${won(s)} won` });
  const loadout = make('div', { className: 'loadout' }), tabs = () => choice('Loadout', Object.fromEntries(pilot.data.loadouts.map((l, i) => [i, l.name])), String(pilot.data.using), (v) => { pilot.change((d) => { d.using = Number(v); }); draw(); });
  const tip = make('div', { className: 'tip' }), tanks = note('');
  // A first mission is best flown with the standard weapons. That is advice: nothing is locked.
  const advise = () => {
    const now = pilot.loadout, plain = usual(now); tip.hidden = !first; tanks.hidden = tankers(equip(TUNING, now).weapons).length > 0; tanks.textContent = 'Nothing in this loadout stops a tank. Huntsman, Piper and Bodkin do.';
    tip.replaceChildren(make('p', { textContent: plain ? 'Your first mission? We recommend the standard weapons. They can handle everything in it.' : 'For a first mission we recommend the standard weapons.' }), ...(plain ? [] : [make('button', { textContent: 'Back to the standard weapons', onclick: () => { pilot.change((d) => { Object.assign(d.loadouts[d.using], standard()); }); draw(); } })]));
  };
  const arm = (i, k, slot, id) => {
    const about = make('p', { className: 'note' }), describe = (w) => about.replaceChildren(make('b', { textContent: w.kind }), `. ${w.what}`), names = Object.fromEntries(Object.entries(slot.weapons).map(([v, w]) => [v, w.name])); describe(slot.weapons[id]);
    return make('div', { className: 'arm' }, make('span', { textContent: slot.label }), choice(slot.label, names, id, (v) => { pilot.change((d) => { d.loadouts[i][k] = v; }); describe(slot.weapons[v]); advise(); tell(); }), about);
  };
  function draw() {
    const i = pilot.data.using, now = pilot.loadout, flies = fitted(now); let bar = tabs();
    const name = naming('pilot-loadout', 'Name', now.name, LONGEST.loadout, SORTIES, (v) => { v ||= `Loadout ${i + 1}`; pilot.change((d) => { d.loadouts[i].name = v; }); const next = tabs(); bar.replaceWith(next); bar = next; tell(); return v; });
    loadout.replaceChildren(bar, name, ...Object.entries(SLOTS).map(([k, slot]) => arm(i, k, slot, flies[k]))); advise();
  }
  const share = make('button', { textContent: 'Get the backup link' }); share.onclick = () => on.share(share); draw(); tell();
  const wide = group('Loadouts', tip, loadout, tanks, note('The loadout you leave selected here is the one you fly with. Two players always fly with the standard weapons.')); wide.classList.add('wide');
  box.replaceChildren(group('Pilot', call, record), wide, group('Backup', kept, make('div', {}, share), ...(on.other ? [make('button', { textContent: `Use the pilot from your link: ${on.other.call || 'no call sign'}`, onclick: on.swap })] : [])));
}
