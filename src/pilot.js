// The pilot page: call sign, record and the backup link. The loadouts are chosen in the hangar. What a save is and what is allowed in it is in save.js.
import { make } from './menu.js';
import { SLOTS, fitted } from './arsenal.js';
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
// The name of the loadout in use.
export const nameLoadout = (pilot) => { const i = pilot.data.using; return naming('pilot-loadout', `Name, up to ${LONGEST.loadout} letters`, pilot.loadout.name, LONGEST.loadout, SORTIES, (v) => { v ||= `Loadout ${i + 1}`; pilot.change((d) => { d.loadouts[i].name = v; }); return v; }); };
// Fills the page. on.hangar(): to the weapons. on.share(button): the backup link is wanted. on.other: a pilot that came by link and was turned down, on.swap(): the player wants that one after all.
export function pilotPage(box, pilot, on) {
  const s = pilot.data, group = (title, ...inside) => make('section', { className: 'group' }, make('h2', { textContent: title }), ...inside), note = (t) => make('p', { className: 'note', textContent: t });
  const kept = note(''), tell = () => { kept.textContent = pilot.kept ? 'Saved on this phone. Clearing the browser\'s data deletes it, and so can not playing for a while on an iPhone. The backup link brings it back, on this phone or another one.' : 'This browser does not keep anything after the page is closed. Use the backup link.'; };
  const call = naming('pilot-call', 'Call sign', s.call, LONGEST.call, CALLS, (v) => { pilot.change((d) => { d.call = v; }); tell(); return v; });
  const first = rookie(s), record = make('p', { textContent: first ? 'No missions finished yet' : `${flown(s)} mission${flown(s) === 1 ? '' : 's'} finished, ${won(s)} won` });
  const share = make('button', { textContent: 'Get the backup link' }); share.onclick = () => on.share(share); tell();
  const flies = fitted(pilot.loadout), arms = group('Weapons', make('p', {}, make('b', { textContent: pilot.loadout.name }), `: ${Object.entries(SLOTS).map(([k, slot]) => slot.weapons[flies[k]].name).join(', ')}`), make('div', {}, make('button', { textContent: 'Go to the hangar', onclick: on.hangar })));
  box.replaceChildren(group('Pilot', call, record), arms, group('Backup', kept, make('div', {}, share), ...(on.other ? [make('button', { textContent: `Use the pilot from your link: ${on.other.call || 'no call sign'}`, onclick: on.swap })] : [])));
}
