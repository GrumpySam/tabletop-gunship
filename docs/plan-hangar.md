# Plan: player save, weapon loadouts and the hangar

Status: steps 1 to 4 are built, and the sounds of step 5. The helicopter is the one built in code (`src/hangar/helicopter.js`).

## What the player sees

1. Play, hangar, mission, play area, from the very first game. Nothing is locked. The hangar has three loadouts. Each has a name and holds one gun, one rocket and one missile.
2. Until the first finished mission the game recommends the standard weapons: they are fitted already and marked as recommended, and picking others brings up a reminder with one button back to them. The player can always choose otherwise.
3. When the first mission ends, won or lost, the player is asked for a call sign. Quitting halfway does not count.
4. Tapping a weapon in the V brings the camera closer and shows what it is good against. "Fit this one" puts it in the loadout.

## Saving, on Android and iPhone

One save on the phone, no sign-in: call sign, missions finished, three loadouts, which one is in use, a version number and the time of the last change.

| | Where it is kept | Risk | Answer |
|---|---|---|---|
| Android | Chrome, on the phone | Lost if the player clears site data | Ask Chrome to keep it, and offer the backup link |
| iPhone | Inside the AR viewer, because the mission ends there. Safari cannot see it | Apple deletes the viewer's data after a spell without use | Hangar and missions live inside the viewer. A backup link holds the whole save and restores it on any phone |

Online accounts could come later on top of the same save. They need a service with its own account and running costs, and rules for personal data.

To check on a real iPhone first: that the save is still there after the viewer has been closed and opened again.

## Weapons

Four enemy types in the table: soldiers, cars, light armour, heavy armour. Light armour has its numbers, but the vehicle is not built.
Hits: direct hits to stop one, run in the game's own code (`tests/arms.test.mjs`). Starred numbers are worked out, because there is no such vehicle to fire at yet.

| Weapon | How it fires | Soldier | Car | Light armour | Heavy armour | Extra |
|---|---|---|---|---|---|---|
| **Drumfire**, 20 mm (standard) | 20 a second, overheats after 16 s | 2 | 18 | no | no | |
| Redline, 25 mm | 20 a second, overheats after 8 s | 1 | 10 | barely* | no | |
| Sledge, 30 mm | 10 a second, overheats after 7 s | 1 | 6 | 18* | no | blast twice as wide |
| **Brawler**, 70 mm rocket (standard) | one, 1.25 s reload | 1 | 1 | 6* | 49 | |
| Cinder, 70 mm fire rocket | one, 1.6 s reload | 1 | 2 | no | no | burns 7 s; soldiers and drivers avoid it |
| Wolfpack, 57 mm rocket | up to 7 in a row, reloads one by one, 0.5 s each | 1 | 3 | barely* | no | smaller blast |
| Bodkin, 80 mm sabot rocket | one, 0.63 s reload | 1 | 1 | 2* | 7 | no blast: has to hit |
| Fistful, 68 mm rocket | hold to load up to 5, let go to fire them all, reloads one by one, 0.9 s each | 1 | 2 | 12* | no | covers about 3.5 times the area |
| **Huntsman**, 114 mm missile (standard) | fire and forget, 5.5 s reload | 1 | 1 | 1* | 1 | |
| Piper, 129 mm laser missile | follows the crosshair until it lands, 5.5 s reload | 1 | 1 | 1* | 1 | can switch target in flight |
| Downpour, 179 mm airburst missile | bursts above the crosshair and rains about 100 tungsten rounds, 9 s reload | 9 in 10 of those under it | 9 in 10 of those under it | barely* | no | falls over a circle 36 m across; the 114 mm covers 14 m |

The names are made up. The player sees the name first and the size as a small line above it, in the hangar and on the weapon button in the mission.

What the trials showed:

- Doubling the heat per shot makes the 25 mm overheat after 2.7 s, not 8, because cooling runs all the time. The heat per shot goes up by a fifth instead.
- The 20 mm needs two hits on a soldier. A 25 mm that is only a little stronger also needs two, so it has to stop a soldier with one to feel different.
- Airburst: 40 rounds over 36 m stop only 4 in 10 soldiers, 70 stop 7 in 10, 100 stop 8 in 10. Over 52 m even 100 stop only 5 to 6 in 10. So about 100 rounds over 36 m. Enemies usually keep about 58 m from the squad, which leaves room to use it, but not close to our own men. The rounds are worked out one by one and drawn as one effect, to stay fast on older phones.
- The simulated gunner won 16 of 16 missions with every loadout that can stop a tank. Loadouts that cannot won 75 to 94 in 100 and lost more of the squad, so the hangar says so (`tools/loadouts.mjs`). It aims better than people do.

## Build order

Each step goes live by itself and can be played.

1. **Save.** Call sign, finished missions, three loadouts, backup link, iPhone check. Built.
2. **Weapon slots and the simpler weapons.** 25 mm, 30 mm, 57 mm, 80 mm. Picked from a list on the pilot page until the hangar is there. Built.
3. **Weapons that behave differently.** Fire on the ground, 68 mm loading, laser missile, airburst missile. Built, with first sounds.
4. **Hangar.** Helicopter in dark blue and black camouflage, mist, cement floor, weapons in a V, loadouts, the recommendation for a first mission. Loaded only when opened, so missions start as fast as now. On an upright phone it lies on its side, as the mission does. Built: 39 draws and 33,000 triangles, 30 pictures a second with a processor 8 times slower.
5. **Finish.** Sounds (built: every weapon has its own, with cues for reloading, overheating and being ready), balance runs for every weapon, old-phone speed test, How to play. Two players keep the standard weapons until loadouts are tested there.

## How the weapons lie in front of the helicopter

The weapons lie loose on the cement in layers, as in the owner's pictures 2, 3 and 5: missiles nearest the nose, then rockets, then rounds for the guns. The guns either side have two rows of rounds so the names above them stay clear. Mist drifts behind the helicopter and there are no visible light beams. Names are painted on the floor, and what is fitted has an amber outline.
The middle and the bottom of the screen stay free: the three fitted weapons are buttons down the left side.

Chosen by the owner out of five: missiles fanned out round the nose, rockets in a V, rounds in a V in front of them. Pictures: docs/img/hangar.webp and docs/img/hangar-rockets.webp.
A tap goes to the nearest weapon, which gives every weapon at least 48 points of height. 44 is the least that is comfortable for a finger.

## Helicopter model

A modern Apache, landed, but more angular and beefier than the real one: flat hard-edged panels, a wide body with big wedge-shaped side bays, eight-sided engines, thick wings, a heavy brow over the sensors, fat tyres. Dark blue and black splinter camouflage with straight edges.

- Pose: dead on from the front and level, both wings evenly loaded, with the weapons in a V in front of it (the owner's picture 2), seen from low down (picture 4).
- Nose, the part that matters most: two sensor drums side by side, one with a slatted window and one with two round lenses, and the small night-vision turret above them. The gun is slung between the wheels.
- Also: stepped canopy of flat panes, a rocket pod and four missiles under each wing, radar dome on the mast, four blades.
- Nothing may cover the nose: labels and buttons stay along the top and bottom.

Built from flat panels in code. A model made with Meshy was tried in the hangar on 31 December 2026 and turned down by the owner: not good enough in quality. The weapons are simple shapes, also built in code.
