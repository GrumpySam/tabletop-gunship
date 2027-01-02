// What the player can choose. std is the standard. group: rules and view are in the settings, dev is only on the developer page.
export const OPTIONS = {
  mission:  { std: 'boatIn', label: 'Mission', values: { boatIn: 'Boat in, helicopter out', heloIn: 'Helicopter in, boat out', canyon: 'Canyon rescue', airfield: 'Airfield', oilfield: 'Oil field', embassy: 'Embassy', market: 'Crash site' } },
  way:      { std: 'random', label: 'Way in and out', values: { random: 'Random', 0: 'First in, first out', 1: 'Second in, first out', 2: 'First in, second out', 3: 'Second in, second out' } },
  play:     { std: 'table', label: 'How you play', values: { table: 'Standing, in AR', chair: 'Sitting down' } },
  area:     { std: 'square', label: 'Play area', values: { square: 'Place a square', corners: 'Fit it to a table' } },
  friendly: { std: 'reduced', group: 'rules', label: 'Your fire hurts the squad', values: { off: 'No', reduced: 'A little', full: 'Fully' } },
  failure:  { std: 'wipe', group: 'rules', label: 'The mission fails when', values: { wipe: 'Everyone is lost', any: 'Anyone is lost' } },
  zoom:     { std: 'normal', group: 'view', label: 'Gunsight zoom', values: { wide: 'Wider', normal: 'Normal', close: 'Closer' } },
  aim:      { std: 'assist', group: 'view', label: 'Aiming help', values: { raw: 'None', smooth: 'Steadier', assist: 'Pulls to targets' } },
  scale:    { std: 'zoom', group: 'view', label: 'A larger play area', values: { zoom: 'Makes everything bigger', more: 'Shows more village' } },
  smooth:   { std: 'auto', group: 'view', label: 'Smoother picture in AR', values: { auto: 'Automatic', on: 'On', off: 'Off' } },
  look:     { std: 'full', group: 'dev', label: 'Around the battlefield', values: { full: 'Black, hides the room', table: 'The room' } },
  shots:    { std: 'real', group: 'dev', label: 'Projectiles', values: { real: 'Real speed', stylised: 'Stylised speed' } },
  edge:     { std: 'fade', group: 'dev', label: 'Play area edge', values: { fade: 'Dissolve', hard: 'Hard cut' } },
  ground:   { std: 'grid', group: 'dev', label: 'Ground detail', values: { grid: 'Grid and texture', plain: 'Plain' } },
};
// Whether a mission's card asks for the way in and out.
for (const k in OPTIONS.mission.values) OPTIONS[`pick_${k}`] = { std: 'random', label: 'Route', values: { random: 'Random', choose: 'Choose' } };
export const defaults = () => Object.fromEntries(Object.entries(OPTIONS).map(([k, o]) => [k, o.std]));
export function sanitise(raw) {
  const out = defaults();
  for (const k in out) if (raw && Object.hasOwn(OPTIONS[k].values, raw[k])) out[k] = raw[k];
  return out;
}
