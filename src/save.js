// The player's save: call sign, finished missions, three loadouts. One save on each phone and no account. It knows nothing of the screen or of where it is kept.
import { SLOTS, standard } from './arsenal.js';
import { OPTIONS } from './options.js';
export const VERSION = 1, LOADOUTS = 3, LONGEST = { call: 12, loadout: 14 };
const MISSIONS = Object.keys(OPTIONS.mission.values), MOST = 99999;
const count = (v, most = MOST) => Number.isInteger(v) && v > 0 ? Math.min(most, v) : 0;
// Letters of any alphabet, digits and a few signs. Names also come in by links, so this is what keeps odd ones out.
export const tidy = (s, longest) => [...(typeof s === 'string' ? s : '').slice(0, 200).normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'-]/gu, '').replace(/ +/g, ' ').trim()].slice(0, longest).join('').trim();
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => (b % 36).toString(36)).join('');

// Makes a sound save out of anything: nothing at all, an older version, a link somebody changed.
export function repair(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    v: VERSION, id: /^[a-z0-9]{8}$/.test(r.id) ? r.id : newId(), changed: count(r.changed, 8.64e15), call: tidy(r.call, LONGEST.call),
    missions: Object.fromEntries(MISSIONS.map((k) => { const m = r.missions?.[k], played = count(m?.played); return [k, { played, won: Math.min(played, count(m?.won)) }]; })),
    using: Number.isInteger(r.using) && r.using >= 0 && r.using < LOADOUTS ? r.using : 0,
    loadouts: Array.from({ length: LOADOUTS }, (_, i) => { const l = r.loadouts?.[i], std = standard(); return { name: tidy(l?.name, LONGEST.loadout) || `Loadout ${i + 1}`, ...Object.fromEntries(Object.keys(SLOTS).map((k) => [k, Object.hasOwn(SLOTS[k].weapons, l?.[k]) ? l[k] : std[k]])) }; }),
  };
}
export const flown = (s) => Object.values(s.missions).reduce((n, m) => n + m.played, 0), won = (s) => Object.values(s.missions).reduce((n, m) => n + m.won, 0);
// Until the first finished mission, won or lost, the game recommends the standard weapons. It never insists: every loadout can be picked from the start.
export const rookie = (s) => flown(s) === 0;
export function finished(s, mission, victory) { const m = s.missions[mission]; if (!m) return; m.played = Math.min(MOST, m.played + 1); if (victory) m.won = Math.min(m.played, m.won + 1); }

// ---------- Backup link ----------
// The whole save as letters that fit in an address. Short, because the iPhone viewer gets it handed over inside another address.
export function pack(s) {
  const list = [VERSION, s.id, s.changed, s.call, s.using, MISSIONS.map((k) => [k, s.missions[k].played, s.missions[k].won]), s.loadouts.map((l) => [l.name, ...Object.keys(SLOTS).map((k) => l[k])])];
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(list)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
// Null when the link is cut short or is not one of ours.
export function unpack(text) {
  try {
    if (typeof text !== 'string' || text.length > 2000 || !/^[\w-]+$/.test(text)) return null;
    const list = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)))), [v, id, changed, call, using, missions, loadouts] = list;
    if (!Number.isInteger(v) || v < 1 || !/^[a-z0-9]{8}$/.test(id) || !Array.isArray(missions) || !Array.isArray(loadouts)) return null;
    return repair({ id, changed, call, using, missions: Object.fromEntries(missions.map(([k, played, w]) => [k, { played, won: w }])), loadouts: loadouts.map(([name, ...fit]) => ({ name, ...Object.fromEntries(Object.keys(SLOTS).map((k, i) => [k, fit[i]])) })) });
  } catch { return null; }
}
// What to do with a save that came in by a link: 'take' it, 'ask' first because something here would be lost, or 'keep' what is here.
// The same link comes by again each time an iPhone opens the viewer from it, so an older copy of the same player never asks.
export function meet(mine, theirs) {
  if (theirs.id === mine.id) return theirs.changed > mine.changed ? 'ask' : 'keep';
  return mine.changed ? 'ask' : 'take'; // 0: nobody has done anything on this phone yet
}
