// The armoured 4x4 of the canyon: a pickup with steel plates bolted on and a heavy machine gun behind shields on the roof. Built low-poly like
// the motorbike. Real metres, facing +z, wheels on the ground at y = 0. In infrared the engine, the wheels and the gunner show most.
import { Mesh, tone } from './plants.js';
import { bar, wheel } from './bike.js';
export const TURRET = [0, 2.06, -0.55]; // where the gun turns
export function truck() {
  const m = new Mesh(), plate = tone(0.62), dark = tone(0.3), hot = tone(0.97), cab = tone(0.7);
  for (const x of [-0.93, 0.93]) for (const z of [1.62, -1.55]) wheel(m, z, 0.52, 0.34, 8, x);
  bar(m, dark, [0, 0.72, 2.35], [0, 0.72, -2.4], 1.7, 0.34); // chassis
  bar(m, hot, [0, 1.12, 2.3], [0, 1.26, 0.98], 1.72, 0.52); // bonnet, over the engine
  bar(m, plate, [0, 1.05, 2.62], [0, 1.05, 2.34], 2.02, 0.78); bar(m, dark, [0, 0.62, 2.86], [0, 0.62, 2.66], 1.9, 0.26); // front plate and bumper
  bar(m, cab, [0, 1.42, 1.02], [0, 2, 0.5], 1.86, 0.16); bar(m, dark, [0, 1.62, 0.92], [0, 1.86, 0.7], 1.3, 0.2); // sloping windscreen with a slit
  bar(m, plate, [0, 1.46, 0.72], [0, 1.46, -1.02], 2, 1.12); bar(m, cab, [0, 2.03, 0.56], [0, 2.03, -1.1], 1.8, 0.1); // cab with side plates, and the roof
  for (const s of [-1, 1]) { bar(m, plate, [s * 0.98, 1.24, -1.02], [s * 0.98, 1.24, -2.5], 0.12, 0.74); bar(m, dark, [s * 1.02, 1.66, 0.42], [s * 1.02, 1.66, -0.1], 0.06, 0.26); bar(m, dark, [s * 1.02, 1.66, -0.34], [s * 1.02, 1.66, -0.84], 0.06, 0.26); } // sides of the bed, and the windows
  bar(m, plate, [0, 1.24, -2.42], [0, 1.24, -2.54], 1.96, 0.74); bar(m, dark, [0, 0.98, -1.04], [0, 0.98, -2.42], 1.84, 0.12); bar(m, tone(0.5), [0.35, 1.2, -1.3], [0.35, 1.2, -2], 0.8, 0.4); // tailgate, floor and a crate
  bar(m, hot, [-0.7, 0.5, -1.9], [-0.7, 0.5, -2.62], 0.12, 0.12); return m.done(); // exhaust
}
export function turret() {
  const m = new Mesh(), plate = tone(0.62), steel = tone(0.8), man = tone(1);
  bar(m, plate, [0, 0.1, 0.5], [0, 0.1, -0.5], 1.1, 0.14); // ring
  for (const s of [-1, 1]) { bar(m, plate, [s * 0.4, 0.5, 0.62], [s * 0.4, 0.5, 0.54], 0.52, 0.72); bar(m, plate, [s * 0.63, 0.46, 0.56], [s * 0.6, 0.46, -0.28], 0.07, 0.62); } // shields, with a gap for the gun
  bar(m, man, [0, 0.42, -0.02], [0, 0.42, -0.36], 0.5, 0.62); bar(m, man, [0, 0.9, 0.02], [0, 0.9, -0.26], 0.27, 0.32); // the gunner
  bar(m, steel, [0, 0.6, 0.95], [0, 0.6, 0.18], 0.17, 0.2); bar(m, steel, [0, 0.62, 2.2], [0, 0.62, 0.95], 0.08, 0.08); bar(m, steel, [0.2, 0.52, 0.6], [0.2, 0.52, 0.3], 0.2, 0.22); return m.done(); // receiver, barrel, ammunition box
}
