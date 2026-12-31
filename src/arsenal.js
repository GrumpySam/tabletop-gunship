// Every weapon the helicopter can carry: three slots, one weapon in each. The ids go into saves and backup links, so they never change; the names may.
// ready: it works in the game. The others can already be in a save, and the standard one flies in their place until they are built.
export const SLOTS = {
  gun: { label: 'Gun', std: 'g20', weapons: {
    g20: { name: 'Drumfire', kind: '20 mm gun', ready: true }, g25: { name: 'Redline', kind: '25 mm gun' }, g30: { name: 'Sledge', kind: '30 mm gun' } } },
  rocket: { label: 'Rockets', std: 'r70', weapons: {
    r70: { name: 'Brawler', kind: '70 mm rocket', ready: true }, r70f: { name: 'Cinder', kind: '70 mm fire rocket' }, r57: { name: 'Wolfpack', kind: '57 mm rocket' }, r68: { name: 'Fistful', kind: '68 mm rocket' }, r80: { name: 'Bodkin', kind: '80 mm sabot rocket' } } },
  missile: { label: 'Missile', std: 'm114', weapons: {
    m114: { name: 'Headsman', kind: '114 mm missile', ready: true }, m129: { name: 'Piper', kind: '129 mm laser missile' }, m179: { name: 'Downpour', kind: '179 mm airburst missile' } } },
};
export const standard = () => Object.fromEntries(Object.entries(SLOTS).map(([k, s]) => [k, s.std]));
// What actually flies.
export const fitted = (loadout) => Object.fromEntries(Object.entries(SLOTS).map(([k, s]) => { const id = loadout?.[k]; return [k, Object.hasOwn(s.weapons, id) && s.weapons[id].ready ? id : s.std]; }));
