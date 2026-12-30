// Every number that shapes the game lives here. Distances are battlefield metres, times are seconds.
export const TUNING = {
  missionSeed: 1,
  scale: {
    span: 100,           // "zoom" mode: the longer side of the play area always shows this many metres
    metresPerMetre: 100, // "more" mode: one real metre always shows this many metres
    figure: 1.6,         // people and vehicles are drawn (and hit) this much larger than life
  },
  squad: {
    count: 6, hp: 100, speed: 3.2, contactSpeed: 0.6, contactRange: 27,
    range: 40, damage: 9, interval: 0.9, accuracy: 0.42,
    regen: 1.2, regenDelay: 5, friendlyFire: 0.35,
    vs: { soldier: 1, soft: 0.35, armour: 0 },
  },
  enemies: {
    soldier: { hp: 30,  speed: 4.2, range: 34, damage: 5.5,  interval: 1.5, accuracy: 0.30, radius: 0.8, height: 1.8, splash: 0 },
    soft:    { hp: 150, speed: 8.5, range: 38, damage: 8,  interval: 0.55, accuracy: 0.30, radius: 2.0, height: 2.2, splash: 0 },
    armour:  { hp: 600, speed: 5, range: 42, damage: 34, interval: 3.4, accuracy: 0.55, radius: 2.7, height: 2.6, splash: 3 },
  },
  weapons: {
    // Real reference: 853 m/s, 3000-4000 rpm. One game round stands for a short burst.
    mg:      { label: '7.62 mm', role: 'Infantry', interval: 0.06, damage: 11, splash: 1.4, spread: 0.8, speed: 430, realSpeed: 853,
               heatPerShot: 0.017, cool: 0.30, vs: { soldier: 1, soft: 0.42, armour: 0 } },
    // Real reference: about 880 m/s, about 120 rpm.
    cannon:  { label: '40 mm', role: 'Vehicles', interval: 0.5, damage: 62, splash: 4.6, spread: 0.6, speed: 215, realSpeed: 880,
               mag: 8, reload: 5, vs: { soldier: 1, soft: 1, armour: 0.42 } },
    // Real reference: about 445 m/s. Steers to the crosshair while in flight, like a laser-guided missile.
    missile: { label: 'Missile', role: 'Armour', interval: 0.5, damage: 800, splash: 4.8, spread: 0, speed: 80, realSpeed: 445,
               mag: 1, reload: 11, vs: { soldier: 1, soft: 1, armour: 1 } },
  },
  director: {
    maxAlive: 26, first: 5, interval: [5.7, 8.3], spawnBeyondEdge: 18,
    group: [3, 5], softChance: 0.6, armourChance: 0.30, armourAfter: 45,
    intensity: { move1: 1, objective: 1.35, move2: 1.25, hold: 1.4 },
  },
  mission: { insert: 14, plant: 38, hold: 26, transportLead: 11, board: 4, leave: 7 },
  aim: { assistDeg: 1.6, smoothTau: 0.12 },
};
