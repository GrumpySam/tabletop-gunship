// Every number that shapes the game lives here. Distances are battlefield metres, times are seconds.
export const TUNING = {
  scale: {
    span: 280,           // "zoom" mode: the longer side of the play area always shows this many metres
    metresPerMetre: 280, // "more" mode: one real metre always shows this many metres
    figure: 2,           // people and vehicles are drawn (and hit) this much larger than life
  },
  squad: {
    count: 6, hp: 100, speed: 4.2, dash: 2.05, contactSpeed: 0.6, contactRange: 60,
    range: 85, damage: 8, interval: 0.95, accuracy: 0.105,
    regen: 1.2, regenDelay: 5, friendlyFire: 0.35, keepDown: 0.3, uphill: 0.3, // uphill: how much of their accuracy is left against men on top of a cliff
    vs: { soldier: 1, bike: 0.5, soft: 0.35, armour: 0 },
    // Cover stops this share of hits, and steadies the aim. In contact, teams take turns to run this far ahead.
    cover: 0.5, steady: 1.35, bound: { lead: 9, longest: 19, reach: 13, react: 1.6, stagger: [0.35, 0.9], set: 1.3, most: 8 },
    // One machine gunner fires bursts that also make enemies near the target shoot worse for a moment.
    saw: { carrier: 2, burst: [6, 11], interval: 0.11, pause: [0.9, 1.7], damage: 7, accuracy: 0.06, pin: 1.6, pinRadius: 6 },
    // One grenadier fires 40 mm grenades between rifle shots. Everyone carries hand grenades. Smoke is shared.
    launcher: { carrier: 3, cooldown: 20, range: [22, 85], speed: 38, damage: 55, splash: 5.5, scatter: 2.2 },
    grenade: { cooldown: 32, shared: 9, range: [9, 30], speed: 15, damage: 60, splash: 5.5, scatter: 1.4 },
    // Standing crops spoil aim at whoever is in them. hides: the most they can, when the crop is as tall as the person.
    crops: { hides: 0.55, standing: 1.7, crouched: 1 },
    smoke: { cooldown: 34, range: 24, speed: 14, life: 13, radius: 7.5, hides: 0.7 },
    // Two of the squad carry rocket launchers and share a few rounds. They leave a vehicle to the gunship
    // for `wait` seconds after it comes into view, and only then fire on it themselves.
    rpg: { carriers: [1, 4], rounds: 6, wait: 14, cooldown: 16, range: 105, damage: 210, accuracy: 0.75, speed: 75 },
  },
  enemies: {
    soldier: { hp: 30,  speed: 8.4, range: 84, damage: 5.5, interval: 1.5,  accuracy: 0.40, radius: 0.8, height: 1.8, splash: 0 },
    // turn: a car's turning circle, in metres. It has to drive forwards or backwards to turn.
    soft:    { hp: 60,  turn: 7.5, speed: 9.5, range: 92, damage: 7,   interval: 0.55, accuracy: 0.30, radius: 1.9, height: 2.2, splash: 0,
               // Bullets only break a car down: it rolls to a stop and some of the crew jump out. It takes `hp` more, without a pause, to blow it up.
               // cools: how much of that it wins back each second once the firing stops. Rockets, missiles and grenades blow it up at once.
               hulk: { hp: 110, cools: 70, crew: [0, 2] } },
    // Two on each. pull, brake: how hard it gets going and stops. spill: how likely each of them survives being shot off it with bullets.
    // follow: how much of its speed rounds aimed at it make up for by themselves.
    bike:    { hp: 30,  turn: 4.2, speed: 15.5, pull: 9, brake: 15, range: 80, damage: 5, interval: 0.5, accuracy: 0.12, radius: 1, height: 1.7, splash: 0, spill: 0.4, follow: 0.7 },
    armour:  { hp: 600, speed: 6,   range: 105, damage: 34,  interval: 3.4,  accuracy: 0.55, radius: 2.5, height: 2.6, splash: 3 },
    // The canyon has no tanks. An armoured 4x4 with a heavy machine gun takes their place there: see lighter() below. burst: rounds. pause: seconds between bursts.
    light:   { hp: 200, turn: 8.2, speed: 8.5, range: 98, damage: 11, interval: 0.15, burst: [6, 10], pause: [1.3, 2.2], accuracy: 0.36, radius: 2.1, height: 2.5, splash: 0 },
  },
  // The men on the canyon's cliffs. Hurt the squad a little less than riflemen do, but pin it down. settle: seconds to take aim once they are in position. pin: seconds the squad
  // stays down after a shot. pace: metres a second it still moves then. wait: how many times longer it waits between two dashes. lead: how far ahead anyone dashes, in metres.
  sniper: { gun: 'sniper', range: 135, damage: 10, interval: 3.3, accuracy: 0.4, height: 1.8, splash: 0, settle: [1.4, 2.6], pin: 4.6, pace: 0.5, wait: 2.6, lead: 5 },
  // What only the gunship can break: the wall it has to open for the squad in the canyon. One missile does it; rockets or the gun do it too, but take longer.
  // radius, up: what the crosshair catches on, and how high its middle is. hw, hd: half its width and depth.
  works: { wall: { hp: 450, radius: 3.7, up: 1.7, hw: 3.3, hd: 0.5 } },
  // The standard weapon of each slot: cannon is the gun, rockets the rocket, atgm the missile. What the others change is in `arms` below.
  // vs: how much of the damage counts. light is for the armoured 4x4 in the canyon, hard for the wall in the squad's way there: see works above.
  // bullets: no blast, so a car breaks down before it blows up. kick: how hard it shakes the view.
  weapons: {
    // Hold to fire. Overheats.
    cannon:  { id: 'g20', label: 'Drumfire', bullets: true, kick: 0.9, interval: 0.05, damage: 17, splash: 0.7, spread: 0.8, assist: 0.35, speed: 880, realSpeed: 880,
               heatPerShot: 0.015, cool: 0.24, unlock: 0.25, homing: { radius: 2.2, rate: 4 }, vs: { soldier: 1, bike: 0.6, soft: 0.2, light: 0.1, armour: 0, hard: 0.2 },
               // Rounds glance off open ground at a shallow angle: never above `from` degrees, up to `chance` of them at `to` and below.
               ricochet: { from: 50, to: 25, chance: 0.8, speed: [90, 180] } },
    // homing: rounds drift towards an enemy within `radius` metres of where they were aimed, at `rate` metres a second.
    // One rocket, then a reload.
    rockets: { id: 'r70', label: 'Brawler', kick: 4, interval: 0.13, damage: 62, splash: 7.5, spread: 3, speed: 420, realSpeed: 700,
               mag: 1, reload: 1.25, motor: 0.8, homing: { radius: 9, rate: 12, vehiclesFirst: true }, vs: { soldier: 1, bike: 1, soft: 1, light: 1.1, armour: 0.2, hard: 1.8 } },
    // Fire and forget: it flies to where the crosshair was. One per press.
    atgm:    { id: 'm114', label: 'Huntsman', kick: 7, interval: 0.5, damage: 800, splash: 7, spread: 0, speed: 340, realSpeed: 445,
               mag: 1, reload: 5.5, motor: 0.6, single: true, homing: { radius: 9, rate: 12, vehiclesFirst: true }, vs: { soldier: 1, bike: 1, soft: 1, light: 1, armour: 1, hard: 0.7 } },
  },
  arms: {
    // As fast as the 20 mm and one hit for a soldier, but it overheats in half the time. A fifth more heat a shot is enough for that, because it cools all along.
    g25: { damage: 30, heatPerShot: 0.018, kick: 1.1, vs: { soldier: 1, bike: 0.6, soft: 0.2, light: 0.1, armour: 0, hard: 0.13 } },
    // Half as fast, with a wider hit.
    g30: { damage: 55, interval: 0.1, heatPerShot: 0.0385, splash: 1.4, speed: 800, realSpeed: 800, kick: 2.2, vs: { soldier: 1, bike: 0.6, soft: 0.2, light: 0.25, armour: 0, hard: 0.16 } },
    // fire: burns where it lands. damage: a second, for whoever is in it.
    r70f: { damage: 50, splash: 6.5, reload: 1.6, kick: 3.5, vs: { soldier: 1, bike: 1, soft: 1, light: 0.4, armour: 0, hard: 2.4 }, fire: { radius: 6.5, life: 7, damage: { soldier: 16, soft: 14 }, dare: [2, 4] } }, // dare: seconds a driver waits in front of it
    // series: loads one rocket at a time, and can fire whatever is in.
    r57: { damage: 32, splash: 4.5, mag: 7, series: true, reload: 0.5, interval: 0.14, speed: 460, realSpeed: 740, kick: 2, vs: { soldier: 1, bike: 1, soft: 0.7, light: 0.3, armour: 0, hard: 1.25 }, homing: { radius: 7, rate: 10, vehiclesFirst: true } },
    // charge: seconds of holding Fire for each further rocket. Letting go fires them together, spread over a ring of `fan` metres.
    r68: { damage: 52, splash: 7, spread: 1, mag: 5, series: true, reload: 0.9, charge: 0.25, fan: 7.5, kick: 2.5, vs: { soldier: 1, bike: 1, soft: 1, light: 0.5, armour: 0, hard: 1.35 }, homing: { radius: 4, rate: 8, vehiclesFirst: true } },
    // A dart: no blast, so it has to hit.
    r80: { damage: 110, bullets: true, splash: 0.9, spread: 0.4, reload: 0.63, assist: 0.6, speed: 620, realSpeed: 1100, kick: 3.5, vs: { soldier: 1, bike: 1, soft: 1, light: 1.1, armour: 0.85, hard: 0.6 }, homing: { radius: 3.5, rate: 8, vehiclesFirst: true } },
    // steer: it chases the crosshair until it lands, this many metres a second along the ground. Slower, so that there is time to move it.
    m129: { damage: 900, splash: 8.5, speed: 220, realSpeed: 240, steer: 110, homing: { radius: 0, rate: 0 } },
    // burst: goes off `up` metres above the crosshair and throws all its rounds down at the same moment. Damage and splash are for one round.
    m179: { damage: 34, bullets: true, splash: 1.5, reload: 9, homing: { radius: 0, rate: 0 }, vs: { soldier: 1, bike: 1, soft: 0.5, light: 0.1, armour: 0, hard: 0.7 }, burst: { up: 44, rounds: 240, radius: 26 } },
  },
  // The director watches the fight and decides when, how many and what to send. Threat is counted in points.
  director: {
    first: [1, 8], cost: { soldier: 1, bike: 2, soft: 3, armour: 5 },
    threat: [6, 15],     // points it aims to keep on the map: squad in bad shape, squad in full health
    rampTime: 60,        // seconds to build from the low figure to the full one
    gap: [4, 7],         // shortest pause between groups
    group: [3, 5], maxAlive: 16, maxVehicles: 2,
    painLimit: 110,       // recent damage to the squad that makes it back off
    painFade: 6,         // seconds for recent damage to fade
    ease: [5, 8],       // how long it backs off; longer when the squad is hurt
    softChance: 0.25, armourChance: 0.3, armourAfter: 51, armourGap: 35, armourHealth: 0.5, // no armour against a squad below half health
    spawnBeyondEdge: 14, doors: [85, 125], // infantry come out of buildings this far from the squad
    // A share of infantry walk in from the edge of the map. Now and then several groups come at once from evenly spread directions.
    edgeShare: 0.55, surround: { chance: 0.3, after: 51, gap: 50, groups: 3, men: [2, 3] },
    // In the canyon some of them are snipers who come along the rim. far: how far from the squad they kneel. most: on the rim at once.
    // charge: some of them plant one instead, at a place the squad has yet to pass: that far `ahead`, in metres. plant, fuse: seconds until it is ready, and from then until
    // the rock comes down. pace: what is left of the speed of the squad, of one of its soldiers, and of the enemy on the rubble.
    rim: { chance: 0.45, men: [1, 2], most: 5, far: [38, 95], charge: { chance: 0.5, men: [2, 3], ahead: [48, 135], plant: 8, fuse: 3.5, pace: { squad: 0.42, man: 0.55, soldier: 0.6, wheels: 0.4 } } },
    // Motorbikes, also only there. chance: that a group comes on them instead of on foot. gap: seconds between two lots. odds: of one, two, three and four at a time.
    // top: how many of the lots ride along the clifftop. most: people up there at once. stop: how near the others get before they get off. follow: seconds between two bikes.
    // rest: extra seconds until the next enemies for every bike sent. spare: how many more people than planned may come, so that larger groups can. ready: seconds before someone who got off opens fire.
    bikes: { chance: 0.35, gap: 18, odds: [35, 30, 20, 15], top: 0.4, most: 8, stop: [36, 50], follow: [0.45, 0.95], rest: 2, spare: 2, ready: [1.5, 3] },
    // While the squad is on the move, most groups do not attack at once. ambush: wait beside the route ahead, holding fire.
    // stalk: circle round out of range, then wait on the flank. The rest probe. Being shot at, or the squad coming near, springs
    // the whole group. Taking the radar apart and waiting for the pickup rouse everyone.
    // Every mission is dealt its own mix, so nobody can learn it by heart: each of these is multiplied by a number from its range.
    vary: { edgeShare: [0.6, 1.4], softChance: [0.5, 1.5], armourChance: [0.6, 1.5], armourAfter: [0.7, 1.5], surround: [0.5, 1.6], ambush: [0.4, 1.6], stalk: [0.4, 1.6] },
    // Who meets the landing: how likely nobody, one group or two groups are, how far along (0 to 1), and how far round from the way inland (radians).
    welcome: { odds: [0.2, 0.5, 0.3], at: [0.35, 0.9], men: [2, 4], aside: 1.5 },
    plans: { ambush: 0.35, stalk: 0.35, ahead: [60, 95], aside: [14, 30], ring: 98, spring: { ambush: 50, stalk: 68 }, patience: [14, 26], rouse: 2.5 },
    // Every group splits up. base: a few stay together and lay down fire. push: work forward. flank: swing wide around the squad.
    // space: metres kept from others. standoff: how near they come (added to the figure below). hold, dash: seconds between moves. pace: shots.
    roles: {
      base:  { space: 3,  standoff: 6,   hold: [2.6, 5],   dash: [0.5, 0.9], pace: 0.8, fan: 0.5 },
      push:  { space: 8,  standoff: -22, hold: [1, 2.2],   dash: [0.8, 1.5], pace: 1.1, fan: 0.25 },
      flank: { space: 11, standoff: -10, hold: [0.7, 1.5], dash: [1.3, 2.4], pace: 1.1, fan: 1.5, arc: [0.9, 1.9] }, // arc: how far round, in radians
    },
    standoff: 58,        // soldiers fall back, still firing, when the squad gets closer than this
    intensity: { move1: 1, objective: 1.15, load: 1.5, move2: 1.1, trap: 0, fall: 0, close: 0.3, ask: 0.5 }, // trap to ask: the steps on the way out of the canyon. Nobody new turns up while the cliffs come down, and few at the wall, so that the player looks there
  },
  // The last stand at the pickup point. It replaces the director's usual pacing and does not back off.
  finale: {
    maxAlive: 20, maxVehicles: 3,
    gap: [3, 4.4],       // pause between groups; each comes from a new direction
    group: [4, 5],
    // Vehicles come in a new order each time. from: seconds into the hold for the first one. gap: seconds between them.
    vehicles: { kinds: ['soft', 'armour', 'soft', 'armour', 'soft'], from: [4, 10], gap: [6, 9.5] },
    ring: { first: [0.5, 5], men: 15, groups: [4, 6] }, // closes in from every side at once, early on and again for the charge
    rush: [24, 31],      // somewhere in here soldiers stop holding back and charge
    rushStandoff: 24,
    mortar: { first: [3, 9], gap: [1.7, 3.4], warn: 1.5, near: 9, far: 34, damage: 13, splash: 6 },
    mercy: 230,          // recent damage above this skips a group
    // The pickup's guns fire short bursts as it lands, waits and leaves. Mostly noise: they keep heads down more than they kill.
    guns: { interval: 0.06, burst: [10, 20], pause: [0.8, 1.7], damage: 9, accuracy: 0.14, range: 115, pin: 1.2, pinRadius: 6 },
  },
  // What changes when two gunships support the squad. The same fight for one is far too easy for two.
  duo: {
    director: { threat: [9, 22], gap: [3, 5.5], group: [4, 6], maxAlive: 20, maxVehicles: 3, armourGap: 24, armourAfter: 38 },
    finale: { maxAlive: 24, maxVehicles: 4, gap: [2.4, 3.6], group: [4, 6], vehicles: { kinds: ['soft', 'armour', 'soft', 'armour', 'soft', 'armour', 'soft'], from: [3, 7], gap: [4.6, 6.9] } },
  },
  // insert: long enough for the squad to say why they are here. take: getting the part out of the radar. detonate: from then until it blows up.
  // breach: in the canyon. warn: from the squad's shout until the first cliff goes up. apart: from then until the second. wait: from the first until the squad moves up to the compound.
  // The leader's car: metres a second, and how many seconds he loses when it is shot to a stop.
  flee: { car: 10, bonus: 45 },
  mission: { insert: 20, take: 38, detonate: 8, hold: 46, transportLead: 11, board: 7, leave: 11, breach: { warn: 2.6, apart: 2.1, wait: 8.2 } },
  // Every weapon has the same zoom, wide enough to follow the fight, and a button that doubles it.
  // zoom: with the play area on the floor, the phone about 1.4 m above an area 0.9 m long, which is 435 m up in the battlefield.
  // Nearer than that (a raised or larger area) the sight zooms out. ease: 1 would show exactly as much ground as on the floor, 0 would change nothing.
  // least: below this the camera picture would show through. seated: sitting down, where the distance is always about the same.
  view: { zoom: 2, twice: 2, seated: 2.15, height: 435, ease: 0.6, least: 1.5, settle: 8 },
  aim: { steadyTau: 0.045, quickDeg: 0.35, // seconds of steadying per step of zoom; it lets go as the phone turns further than quickDeg from the view
    assistDeg: 1.2, smoothTau: 0.12 },
};
// The numbers for a land without tanks: wherever the game says armour, it means the armoured 4x4.
export function lighter(T) {
  if (T.enemies.armour === T.enemies.light) return T; const swap = (w) => ({ ...w, vs: { ...w.vs, armour: w.vs.light } }), all = (o) => Object.fromEntries(Object.entries(o).map(([k, w]) => [k, w.vs ? swap(w) : w]));
  return { ...T, enemies: { ...T.enemies, armour: T.enemies.light }, weapons: all(T.weapons), arms: all(T.arms) };
}
