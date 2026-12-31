// Every weapon the helicopter can carry: three slots, one weapon in each. The ids go into saves and backup links, so they never change; the names may.
// What each one does is in tuning.js. what: shown where it is chosen. tip: said once in a mission, the first time it is picked up.
// rate: how good it is against soldiers, cars and tanks, and how wide it reaches, from 0 to 5.
export const SLOTS = {
  gun: { label: 'Gun', key: 'cannon', std: 'g20', weapons: {
    g20: { rate: [3, 2, 0, 1], name: 'Drumfire', kind: '20 mm gun', what: 'Keeps firing for a long time before it overheats.' },
    g25: { rate: [4, 3, 0, 1], name: 'Redline', kind: '25 mm gun', what: 'As fast, and one hit stops a soldier. Overheats twice as quickly.' },
    g30: { rate: [4, 4, 0, 2], name: 'Sledge', kind: '30 mm gun', what: 'Half as fast, with heavy rounds that hit a wider spot. Overheats quickly.' } } },
  rocket: { label: 'Rockets', key: 'rockets', std: 'r70', weapons: {
    r70: { rate: [5, 5, 1, 3], name: 'Brawler', kind: '70 mm rocket', what: 'One at a time, with a solid blast. Good against most things.' },
    r70f: { rate: [4, 3, 0, 3], name: 'Cinder', kind: '70 mm fire rocket', what: 'Sets the ground on fire for 7 seconds. Soldiers go round it and drivers wait. Useless against tanks.', tip: 'Cinder burns for 7 seconds. Keep it away from the squad' },
    r57: { rate: [4, 4, 0, 3], name: 'Wolfpack', kind: '57 mm rocket', what: 'Hold to fire seven small ones in a row. They reload one by one. Useless against tanks.', tip: 'Hold Fire to send up to seven in a row' },
    r68: { rate: [5, 4, 0, 5], name: 'Fistful', kind: '68 mm rocket', what: 'Hold to load up to five, let go to fire them together over a wide area. Useless against tanks.', tip: 'Hold Fire to load up to five, let go to fire' },
    r80: { rate: [3, 5, 3, 0], name: 'Bodkin', kind: '80 mm sabot rocket', what: 'A fast dart without a blast, so it has to hit. Reloads twice as fast and gets through a tank in seven.', tip: 'Bodkin has no blast. It has to hit' } } },
  missile: { label: 'Missile', key: 'atgm', std: 'm114', weapons: {
    m114: { rate: [5, 5, 5, 3], name: 'Huntsman', kind: '114 mm missile', what: 'Fire and forget. One stops a tank.' },
    m129: { rate: [5, 5, 5, 4], name: 'Piper', kind: '129 mm laser missile', what: 'Follows your crosshair until it lands, with a wider blast. One stops a tank.', tip: 'Piper follows the crosshair until it lands' },
    m179: { rate: [5, 4, 0, 5], name: 'Downpour', kind: '179 mm airburst', what: 'Bursts high up and showers a very wide circle with tungsten, all at once. Useless against tanks.', tip: 'Downpour covers a wide circle. Keep it away from the squad' } } },
};
export const standard = () => Object.fromEntries(Object.entries(SLOTS).map(([k, s]) => [k, s.std]));
// What a loadout carries: the standard weapon wherever it holds nothing the game knows.
export const fitted = (loadout) => Object.fromEntries(Object.entries(SLOTS).map(([k, s]) => [k, Object.hasOwn(s.weapons, loadout?.[k] ?? '') ? loadout[k] : s.std]));
export const usual = (loadout) => Object.entries(fitted(loadout)).every(([k, id]) => SLOTS[k].std === id);
// The game's numbers with these weapons in place of the standard ones.
export function equip(tuning, loadout) {
  const fit = fitted(loadout), weapons = {}; for (const [k, s] of Object.entries(SLOTS)) { const id = fit[k], w = s.weapons[id]; weapons[s.key] = { ...tuning.weapons[s.key], ...tuning.arms[id], id, label: w.name, kind: w.kind, tip: w.tip }; }
  return { ...tuning, weapons };
}
// The names of the ones that stop a tank.
export const tankers = (weapons) => Object.values(weapons).filter((W) => W.vs.armour >= 0.5).map((W) => W.label);
