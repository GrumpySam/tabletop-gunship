// The pages around a mission: which leads where, the settings, the sound controls, and the code for the developer page.
import { OPTIONS } from './options.js';
import { picture, ICONS } from './pictures.js';
const $ = (id) => document.getElementById(id);
const PARENT = { home: 'home', viewer: 'home', hangar: 'home', missions: 'hangar', area: 'missions', sit: 'missions', settings: 'home', guide: 'home', pilot: 'home', gate: 'home', dev: 'home' };
export const PAGES = Object.keys(PARENT);
// Keeps players out of the unfinished parts. It is no secret: anyone who reads this file can see it.
export const CODE = '3579';
export const make = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
export const unlocked = () => { try { return sessionStorage.getItem('gunship.dev') === '1'; } catch { return false; } };
const unlock = () => { try { sessionStorage.setItem('gunship.dev', '1'); } catch { /* asks again on the next page */ } };
export const lock = () => { try { sessionStorage.removeItem('gunship.dev'); } catch { /* was not kept */ } };
export const letIn = (code) => { if (code === CODE) unlock(); }; // the code can come in the address, so that a second phone or the iPhone viewer need not ask again

// One row of buttons to choose from. onPick: called with the new value.
export function choice(name, values, now, onPick) {
  const box = make('div', { className: 'seg' }); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', name);
  const mark = (v) => { for (const b of box.children) b.setAttribute('aria-checked', b.value === v); };
  for (const [v, label] of Object.entries(values)) { const b = make('button', { value: v, textContent: label, onclick: () => { mark(v); onPick(v); } }); b.setAttribute('role', 'radio'); box.append(b); }
  mark(now); box.mark = mark; return box;
}

// ---------- Sound ----------
// Ten steps for each channel. Seven is the level the game was mixed at.
export const LOUD = { all: 'All sound', voice: 'Voices', sfx: 'Guns and effects' }, STEPS = 10, NORMAL = 7;
export const volumes = (raw) => Object.fromEntries(Object.keys(LOUD).map((k) => { const v = raw?.[k]; return [k, { level: Number.isInteger(v?.level) ? Math.min(STEPS, Math.max(0, v.level)) : NORMAL, mute: v?.mute === true }]; }));
// For the address, because the iPhone viewer keeps its own settings: 7.7m.10, m for muted.
export const pack = (now) => Object.values(now).map((v) => v.level + (v.mute ? 'm' : '')).join('.');
export const unpack = (s) => { const at = String(s).split('.'); return Object.fromEntries(Object.keys(LOUD).map((k, i) => [k, { level: /^\d+m?$/.test(at[i] ?? '') ? parseInt(at[i], 10) : NaN, mute: /m$/.test(at[i] ?? '') }])); };
export const loudness = ({ level, mute }) => mute ? 0 : (level / NORMAL) ** 1.6;
// onChange(volumes, channel): called after every change, so the player hears it at once.
export function soundPanel(now, onChange) {
  const box = make('div', { className: 'sound' });
  for (const [k, name] of Object.entries(LOUD)) {
    const bar = make('span', { className: 'steps' }, ...Array.from({ length: STEPS }, () => make('i'))), mute = make('button', { className: 'small' }), less = make('button', { className: 'small', textContent: '−' }), more = make('button', { className: 'small', textContent: '+' });
    less.setAttribute('aria-label', `${name}: quieter`); more.setAttribute('aria-label', `${name}: louder`); bar.setAttribute('role', 'img');
    const draw = () => { const v = now[k]; mute.innerHTML = v.mute || !v.level ? ICONS.mute : ICONS.loud; mute.setAttribute('aria-label', `${name}: ${v.mute ? 'unmute' : 'mute'}`); mute.setAttribute('aria-pressed', v.mute); row.classList.toggle('off', v.mute); [...bar.children].forEach((e, i) => e.classList.toggle('on', i < v.level)); bar.setAttribute('aria-label', v.mute ? `${name} is muted` : `${name}: ${v.level} of ${STEPS}`); less.disabled = !v.level; more.disabled = v.level === STEPS; };
    const step = (d) => { const v = now[k]; v.level = Math.min(STEPS, Math.max(0, v.level + d)); v.mute = false; draw(); onChange(now, k); };
    less.onclick = () => step(-1); more.onclick = () => step(1); mute.onclick = () => { now[k].mute = !now[k].mute; draw(); onChange(now, k); };
    const row = make('div', { className: 'vol' }, make('b', { textContent: name }), mute, less, bar, more); draw(); box.append(row);
  }
  return box;
}

// ---------- Pages ----------
// show(id) puts a page on the screen, busy() says whether a mission is on, arrive holds what a page does when it opens.
export class Pages {
  // still: leave the browser's history alone. The iPhone viewer has no back button of its own.
  constructor({ show, busy, arrive = {}, still = false }) {
    Object.assign(this, { show, busy, arrive, still, now: 'home' }); if (!still) history.replaceState(null, '');
    addEventListener('popstate', (e) => { if (!this.busy()) this.open(e.state?.page ?? 'home', ''); });
    for (const b of document.querySelectorAll('[data-page]')) b.onclick = () => this.open(b.dataset.page);
    for (const b of document.querySelectorAll('.back')) b.onclick = () => this.back();
    for (const e of document.querySelectorAll('[data-picture]')) e.innerHTML = picture(e.dataset.picture);
    this.keypad();
  }
  back() { if (!this.still && history.state?.page) history.back(); else this.open(PARENT[this.now], ''); }
  // how: what happens to the browser's own back button: a new step, the same step, or nothing.
  open(id, how = 'push') {
    if (id === 'pilot' && this.now !== id) PARENT.pilot = this.now === 'missions' ? 'missions' : 'home'; // it can be reached from both
    if (id === 'dev' && !unlocked()) id = 'gate'; if (id === 'gate') this.typed('');
    if (how && !this.still && id !== this.now) history[`${how}State`]({ page: id }, ''); this.now = id; this.show(id); $(id).scrollTop = 0; this.arrive[id]?.();
  }
  keypad() {
    for (const n of '1234567890') $('keys').append(make('button', { textContent: n, onclick: () => this.typed(this.code + n) }));
    addEventListener('keydown', (e) => { if (this.now !== 'gate' || this.busy()) return; if (/^\d$/.test(e.key)) this.typed(this.code + e.key); if (e.key === 'Backspace') this.typed(this.code.slice(0, -1)); });
    this.typed('');
  }
  typed(code) {
    const full = code.length >= CODE.length, wrong = full && code !== CODE; this.code = full ? '' : code; [...$('digits').children].forEach((d, i) => d.classList.toggle('on', i < this.code.length));
    $('gate-note').textContent = wrong ? 'That is not the code. Try again.' : 'For testing. Two players and other unfinished parts are here.';
    if (full && !wrong) { unlock(); this.open('dev', 'replace'); }
  }
}
// The settings on one page: a label and its choices.
export const setting = (key, options, save) => make('div', { className: 'set' }, make('span', { textContent: OPTIONS[key].label }), choice(OPTIONS[key].label, OPTIONS[key].values, options[key], (v) => { options[key] = v; save(); }));
