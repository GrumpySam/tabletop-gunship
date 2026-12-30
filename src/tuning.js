// Every number that shapes the game lives here. Distances are battlefield metres, times are seconds.
export const TUNING = {
  scale: {
    span: 280,           // "zoom" mode: the longer side of the play area always shows this many metres
    metresPerMetre: 280, // "more" mode: one real metre always shows this many metres
    figure: 2,           // people and vehicles are drawn (and hit) this much larger than life
  },
  squad: {
    count: 6, hp: 100, speed: 3.6, contactSpeed: 0.6, contactRange: 60,
    range: 85, damage: 8, interval: 0.95, accuracy: 0.105,
    regen: 1.2, regenDelay: 5, friendlyFire: 0.35,
    vs: { soldier: 1, soft: 0.35, armour: 0 },
    // Cover stops this share of hits, and steadies the aim. In contact, teams take turns to run this far ahead.
    cover: 0.5, steady: 1.35, bound: { lead: 9, longest: 19, reach: 13, react: 1.6, stagger: [0.35, 0.9], set: 1.3, most: 8 },
    // One machine gunner fires bursts that also make enemies near the target shoot worse for a moment.
    saw: { carrier: 2, burst: [6, 11], interval: 0.11, pause: [0.9, 1.7], damage: 7, accuracy: 0.06, pin: 1.6, pinRadius: 6 },
    // One grenadier fires 40 mm grenades between rifle shots. Everyone carries hand grenades. Smoke is shared.
    launcher: { carrier: 3, cooldown: 20, range: [22, 85], speed: 38, damage: 55, splash: 5.5, scatter: 2.2 },
    grenade: { cooldown: 32, shared: 9, range: [9, 30], speed: 15, damage: 60, splash: 5.5, scatter: 1.4 },
    smoke: { cooldown: 34, range: 24, speed: 14, life: 13, radius: 7.5, hides: 0.7 },
    // Two of the squad carry rocket launchers and share a few rounds. They leave a vehicle to the gunship
    // for `wait` seconds after it comes into view, and only then fire on it themselves.
    rpg: { carriers: [1, 4], rounds: 6, wait: 14, cooldown: 16, range: 105, damage: 210, accuracy: 0.75, speed: 75 },
  },
  enemies: {
    soldier: { hp: 30,  speed: 6.4, range: 84, damage: 5.5, interval: 1.5,  accuracy: 0.40, radius: 0.8, height: 1.8, splash: 0 },
    soft:    { hp: 60,  speed: 9.5, range: 92, damage: 8,   interval: 0.55, accuracy: 0.30, radius: 1.9, height: 2.2, splash: 0 },
    armour:  { hp: 600, speed: 6,   range: 105, damage: 34,  interval: 3.4,  accuracy: 0.55, radius: 2.5, height: 2.6, splash: 3 },
  },
  weapons: {
    // Hold to fire. Overheats.
    cannon:  { label: 'Autocannon', role: 'Infantry', zoom: 3.6, interval: 0.09, damage: 31, splash: 1.5, spread: 0.7, speed: 880, realSpeed: 880,
               heatPerShot: 0.03, cool: 0.24, homing: { radius: 5, rate: 14 }, vs: { soldier: 1, soft: 0.4, armour: 0 } },
    // homing: rounds drift towards an enemy within `radius` metres of where they were aimed, at `rate` metres a second.
    // One rocket, then a reload.
    rockets: { label: 'Rockets', role: 'Vehicles', zoom: 2.8, interval: 0.13, damage: 62, splash: 7.5, spread: 3, speed: 420, realSpeed: 700,
               mag: 1, reload: 1.25, motor: 0.8, homing: { radius: 9, rate: 12, vehiclesFirst: true }, vs: { soldier: 1, soft: 1, armour: 0.2 } },
    // Fire and forget: it flies to where the crosshair was. One per press.
    atgm:    { label: 'ATGM', role: 'Armour', zoom: 2, interval: 0.5, damage: 800, splash: 7, spread: 0, speed: 340, realSpeed: 445,
               mag: 1, reload: 5.5, motor: 0.6, single: true, homing: { radius: 9, rate: 12, vehiclesFirst: true }, vs: { soldier: 1, soft: 1, armour: 1 } },
  },
  // The director watches the fight and decides when, how many and what to send. Threat is counted in points.
  director: {
    first: 3, cost: { soldier: 1, soft: 3, armour: 5 },
    threat: [6, 15],     // points it aims to keep on the map: squad in bad shape, squad in full health
    rampTime: 60,        // seconds to build from the low figure to the full one
    gap: [4, 7],         // shortest pause between groups
    group: [3, 5], maxAlive: 16, maxVehicles: 2,
    painLimit: 110,       // recent damage to the squad that makes it back off
    painFade: 6,         // seconds for recent damage to fade
    ease: [5, 8],       // how long it backs off; longer when the squad is hurt
    softChance: 0.25, armourChance: 0.3, armourAfter: 45, armourGap: 35, armourHealth: 0.5, // no armour against a squad below half health
    spawnBeyondEdge: 14, doors: [85, 125], // infantry come out of buildings this far from the squad
    standoff: 58,        // soldiers fall back, still firing, when the squad gets closer than this
    intensity: { move1: 1, objective: 1.15, move2: 1.1 },
  },
  // The last stand at the pickup point. It replaces the director's usual pacing and does not back off.
  finale: {
    maxAlive: 24, maxVehicles: 3,
    gap: [3, 4.4],       // pause between groups; each comes from a new direction
    group: [4, 5],
    vehicles: [[7, 'soft'], [15, 'armour'], [24, 'soft'], [31, 'armour'], [38, 'soft']], // seconds into the hold
    rush: 28,            // from here soldiers stop holding back and charge
    rushStandoff: 24,
    mortar: { first: 5, gap: [1.7, 3.4], warn: 1.5, near: 9, far: 34, damage: 16, splash: 6 },
    mercy: 230,          // recent damage above this skips a group
    doorGuns: { interval: 0.11, damage: 16, accuracy: 0.4, range: 95 }, // the pickup covers the squad as it lands
  },
  mission: { insert: 14, plant: 38, detonate: 8, hold: 46, transportLead: 11, board: 5, leave: 7 },
  aim: { steadyTau: 0.045, // seconds of steadying per step of zoom, so magnified hand shake stays usable
    assistDeg: 1.2, smoothTau: 0.12 },
};
