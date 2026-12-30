// Every number that shapes the game lives here. Distances are battlefield metres, times are seconds.
export const TUNING = {
  scale: {
    span: 280,           // "zoom" mode: the longer side of the play area always shows this many metres
    metresPerMetre: 280, // "more" mode: one real metre always shows this many metres
    figure: 2,           // people and vehicles are drawn (and hit) this much larger than life
  },
  squad: {
    count: 6, hp: 100, speed: 3.6, contactSpeed: 0.6, contactRange: 60,
    range: 85, damage: 9, interval: 0.9, accuracy: 0.34,
    regen: 1.2, regenDelay: 5, friendlyFire: 0.35,
    vs: { soldier: 1, soft: 0.35, armour: 0 },
    // Two of the squad carry launchers. They pick vehicles themselves and reload slowly.
    rpg: { carriers: [1, 4], cooldown: 16, range: 105, damage: 210, accuracy: 0.75, speed: 75 },
  },
  enemies: {
    soldier: { hp: 30,  speed: 6.4, range: 84, damage: 5.5, interval: 1.5,  accuracy: 0.30, radius: 0.8, height: 1.8, splash: 0 },
    soft:    { hp: 60,  speed: 9.5, range: 92, damage: 8,   interval: 0.55, accuracy: 0.30, radius: 1.9, height: 2.2, splash: 0 },
    armour:  { hp: 600, speed: 6,   range: 105, damage: 34,  interval: 3.4,  accuracy: 0.55, radius: 2.5, height: 2.6, splash: 3 },
  },
  weapons: {
    // Hold to fire. Overheats.
    cannon:  { label: 'Autocannon', role: 'Infantry', zoom: 4, interval: 0.15, damage: 31, splash: 2.4, spread: 1.1, speed: 340, realSpeed: 880,
               heatPerShot: 0.05, cool: 0.24, vs: { soldier: 1, soft: 0.4, armour: 0 } },
    // Unguided. Hold to ripple the whole pod; they spread and land where they land.
    rockets: { label: 'Rockets', role: 'Vehicles', zoom: 2, interval: 0.13, damage: 62, splash: 5, spread: 3, speed: 150, realSpeed: 700,
               mag: 12, reload: 2.5, motor: 0.8, vs: { soldier: 1, soft: 1, armour: 0.2 } },
    // Steers to the crosshair while in flight. One per press.
    atgm:    { label: 'ATGM', role: 'Armour', zoom: 1, interval: 0.5, damage: 800, splash: 4.4, spread: 0, speed: 120, realSpeed: 445,
               mag: 1, reload: 5.5, motor: 0.35, guided: true, vs: { soldier: 1, soft: 1, armour: 1 } },
  },
  director: {
    maxAlive: 30, first: 5, interval: [4.1, 5.9], spawnBeyondEdge: 14, doors: [85, 125], // infantry come out of buildings this far from the squad
    standoff: 58, // soldiers fall back, still firing, when the squad gets closer than this
    maxVehicles: 2, // alive at once
    group: [4, 6], softChance: 0.2, armourChance: 0.14, armourAfter: 45,
    intensity: { move1: 1, objective: 1.35, move2: 1.25, hold: 1.4 },
  },
  mission: { insert: 14, plant: 38, hold: 26, transportLead: 11, board: 5, leave: 7 },
  aim: { steadyTau: 0.03, // seconds of steadying per step of zoom, so magnified hand shake stays usable
    assistDeg: 1.2, smoothTau: 0.12 },
};
