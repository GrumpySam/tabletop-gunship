// Player-facing choices and experiment toggles. The first value in each list is the default.
export const OPTIONS = {
  mission:  { label: 'Mission', values: { boatIn: 'Boat in, helicopter out', heloIn: 'Helicopter in, boat out' } },
  friendly: { label: 'Your fire hurts the squad', values: { reduced: 'Reduced', off: 'Off', full: 'Full' } },
  failure:  { label: 'Mission fails when', values: { wipe: 'Squad is wiped out', any: 'Anyone is lost' } },
  look:     { label: 'Gunsight view', values: { table: 'Thermal on the play area', full: 'Thermal full screen, hides the room', day: 'Daylight colours' } },
  zoom:     { label: 'Gunsight zoom', values: { normal: 'Normal', wide: 'Wider', close: 'Closer' } },
  scale:    { label: 'Larger play area', values: { zoom: 'Enlarges the battlefield', more: 'Shows more battlefield' }, test: true },
  aim:      { label: 'Aiming', values: { assist: 'Light assist', raw: 'Raw crosshair', smooth: 'Smoothed' }, test: true },
  smooth:   { label: 'Smoother view in AR', values: { auto: 'On if the phone keeps up', on: 'Always', off: 'Never' } },
  shots:    { label: 'Projectiles', values: { stylised: 'Stylised speed', real: 'Real speed' }, test: true },
  edge:     { label: 'Play area edge', values: { hard: 'Hard cut', fade: 'Dissolve' }, test: true },
  ground:   { label: 'Ground detail', values: { grid: 'Grid and texture', plain: 'Plain' }, test: true },
};
export function defaults() {
  return Object.fromEntries(Object.entries(OPTIONS).map(([k, o]) => [k, Object.keys(o.values)[0]]));
}
export function sanitise(raw) {
  const out = defaults();
  for (const k in out) if (raw && Object.hasOwn(OPTIONS[k].values, raw[k])) out[k] = raw[k];
  return out;
}
