# Experiment record

The runs behind this are in [experiments-data.md](experiments-data.md) and [balance.md](balance.md). The gunner is simulated and its hand shake is synthetic. Nothing here has been measured on a phone or with a person.

The figures in the table predate the faster rounds, homing and the director. [balance.md](balance.md) is current.

| Question | What was seen | Recommendation | Status |
|---|---|---|---|
| Should a larger area enlarge the battlefield, or show more of it? | On a 2.5 m floor, showing more shrinks a soldier from 0.9° to 0.4° of view at 1×, and success falls from 85% to 30%. | Enlarge | Settled for difficulty. Check on a real floor |
| Scroll speed | At 3.6 m/s, with the walk animation matched to it, ground movement per step is a natural 1.20 m. At 5.2 m/s it is 1.74 m, so feet slide, and the mission gets easier (93% success, against 72%). | 3.6 m/s | Settled for sliding. Feel needs you |
| Play area edge | The hard cut reads as a solid model. The dissolve looks noisy where vehicles cross it. | Hard cut | From screenshots only |
| Aiming | On synthetic hand movement, light assist stayed on target 74% of the time, raw 38%, smoothed 34% with 100 ms of lag. Smoothing cut mission success to 33%; raw and assist were level at 70% and 72%. | Light assist. Drop smoothing | Provisional until replayed with your recordings |
| Projectile speed | At real speed rockets are visible for 5 frames, against 26 stylised. Real speed makes the mission much easier (100% success, against 72%), because rockets hit moving targets more often. | Was stylised. Played on a phone, that felt too slow, so rounds now fly close to real speed | Your choice. The figures here are from the slower version |
| Threats beyond the edge | You asked for no indication of where enemies come from. Edge markers, spoken directions and directional warning sounds are gone. A callout still says when a vehicle or armour is inbound, without saying where. | None | Your choice |
| Vehicle directions | You later asked for a rough direction for vehicles. | Compass dial, letters around the arena and a spoken direction, for vehicles and armour only | Your choice |
| Fences and trees | Trees were 74% of the village's triangles, fences 8%. Fences became thin solid boards and pines three cones; other foliage was simplified and faces pointing at the ground were dropped. On the old-phone test: triangles 95,000 to 66,000, draws 39 to 30 (48 before larger map tiles). Script time did not measurably change. | Simple shapes. See-through billboards were not tried | Edit `panel` in `src/view/models.js` |
| Plants from scratch, and crops | Trees, bushes and crops were redesigned as 21 to 64 triangle shapes, with leaf detail from one texture lookup. On the old-phone test, two runs each: 58,000 triangles against 66,000, and no measurable change in script or graphics time. Success in 16 simulated missions per weapon stayed within its margin of error. | Kept | Shapes in `src/view/plants.js`, rows in `src/sim/crops.js`, cover in `squad.crops` in `src/tuning.js` |
| How far out to zoom | A 1 m area first showed 60 m of battlefield, then 100 m, 160 m, and now 280 m. | 280 m | Your choice. Change `span` in `src/tuning.js` |
| Zoom per weapon | In the reference video each gun has its own zoom, the fastest-firing gun being closest. A phone's AR camera cannot zoom, so the battlefield is drawn again as a full-screen gunsight, steadied against hand shake. First tried at 4×, 2× and 1×: on a phone, rockets and ATGM felt too far out. Those zooms were then 3.6×, 2.8× and 2×. In a playtest the guns showed too little of the battlefield, so all weapons got the missile's, and a button doubles it. | 2× for every weapon, 4× with the button | Settled by a playtest |
| Engagement distance | Soldiers used to open fire at 25 to 50 m. In the video, fights cross fields and tree lines, roughly 50 to 100 m by the size of the houses. Soldiers now appear 85 to 125 m out, hold where they open fire, and fall back if the squad closes within 58 m. | 50 to 100 m | A rough estimate by eye from one video |
| When enemies arrive | A fixed random timer either overwhelmed the player or, with fewer enemies, let the squad win 70% of missions with no support. A director now sets the pace from the squad's health, recent damage and the enemies already out. Each enemy counts for more: squad accuracy is lower, enemy accuracy higher. | Director | Needs a person. The simulated gunner aims better than a hand-held phone |
| The last stand | The pickup used to be paced like the rest of the mission. It now has its own schedule: up to 20 enemies, vehicles on a timetable, mortars and a final charge. In simulation, aim decides the result: with all three weapons the squad wins 100% of missions with sharp aim, 98% with clumsy aim and 52% with poor aim (48 missions each). | Keep, then tune from play | Needs a person |
| Thermal view | Not in the original question list. White targets stand out strongly, but friend and enemy shared a colour. Strobes were not enough: people new to this kind of game could not tell them apart. Your own side is now blue. | Thermal, with your own side in blue | Settled by a playtest |

## Sources and departures from reality

- **Village layout.** The street-village plan follows published descriptions: houses gable-end to the lane at the front of the plot, the barn crosswise at the back and the orchard behind it (villages near Knyszyn Forest, Poland), plots running back from one long street ([linear settlement](https://en.wikipedia.org/wiki/Linear_settlement)), and strips continuing behind the house ([Waldhufendorf](https://en.wikipedia.org/wiki/Waldhufendorf), a German type). The sources gave no historical plot widths, so 19 to 28 m is a choice.
- **Smoke** hides soldiers from enemies but shows up in the infrared view, so the player can see it. Real thermal sights see through ordinary smoke.


| Weapon | Published figures | In the game |
|---|---|---|
| Autocannon | 850 to 900 m/s, about 120 rounds a minute for a 40 mm ([Bofors L/60](https://en.wikipedia.org/wiki/Bofors_40_mm_L/60_gun)) | 880 m/s, about 670 rounds a minute, slight homing, overheats |
| Rockets | None looked up | 420 m/s, slight homing, one at a time with a 1.25 s reload. The 700 m/s used for the "real speed" comparison is an estimate |
| ATGM | Mach 1.3, about 445 m/s ([Hellfire](https://en.wikipedia.org/wiki/AGM-114_Hellfire)) | 340 m/s, fire and forget, slight homing |

Spread and blast sizes were tuned for play. No published figures were found: the Army gunnery manual page that might hold them refused access. Real gun-camera footage was not studied. The look, zoom steps, movement and effects follow [a video of Call of Duty 4's gunship mission](https://www.youtube.com/watch?v=1eXVxxqIk7Y), watched frame by frame; nothing was copied from it. Enemies running from near misses is an inference from its captions.

The simulated gunner's hand shake is reduced by the square root of the zoom, and it is taken to use the 2× button. Those are assumptions, not measurements.

AR behaviour follows the [WebXR hit test](https://immersive-web.github.io/hit-test/) and [DOM overlay](https://immersive-web.github.io/dom-overlays/) specifications and [Google's WebXR requirements](https://developers.google.com/ar/develop/webxr/requirements).

## Filling in phone movement between AR updates

Many phones update AR 30 times a second while the screen refreshes at 60. Simulated hand-held aim (sway, tremor and quick turns, two minutes) compared ways to fill the gap. "Uneven" is the error in movement from one picture to the next, in degrees.

| Method | Uneven | Off by |
|---|---|---|
| Hold the last position | 0.119 | 0.14 |
| Show everything one update late | 0.045 | 0.23 |
| Carry the movement on at 75% (used) | 0.045 | 0.09 to 0.11 |

With a 40 ms camera delay the order was the same. The hand movement was synthetic, so this still needs a check on a real phone.

## Making people and vehicles stand out

The same video was studied again, this time measuring brightness from 0 (black) to 255 (white) in still frames.

| In the video | Brightness |
|---|---|
| People | 176 to 229, typically 205 |
| Running engines | 201 to 224 |
| Roads | 118 to 146 |
| Open ground | 75 to 150 |
| Ploughed fields | 67 to 82 |
| Parked, cold cars | 10 to 58 |
| Roofs | about 33 |
| Trees | 9 to 26 |

People and running engines are the only white things in it. In the game, walls, fences and the church were as white as a soldier, and the ground was lighter than in the video. Everything that is not alive or running was darkened, and people and vehicles were made hotter. Measured in the game over fixed views and positions, with the gun selected:

| | Before | Now |
|---|---|---|
| Ground, typical | 138 | 77 |
| Soldiers above their surroundings: typical, weakest tenth | 89, 73 | 146, 122 |
| Cars above their surroundings: typical, weakest tenth | 93, 77 | 149, 137 |
| Tanks above their surroundings: typical, weakest tenth | 87, 77 | 154, 142 |

Counted from the brightest part of each, 70 soldiers, 35 cars and 35 tanks per version. These are pictures from a computer, not from a phone in daylight.

## Playing from a chair

Somebody in a chair sees the battlefield from one side only. In 18 simulated missions, this share of the enemies on the map stood behind a building, by how steeply the player looks down:

| Angle | 25° | 35° | 45° | 55° | 70° |
|---|---|---|---|---|---|
| Hidden | 14% | 10% | 7% | 6% | 4% |

Looking from another side showed nearly all of them. So the view is 48° down, as for somebody standing at a table, and the player can fly round. Three ways to do that, 60 missions each at 45°:

| The view | Hidden | Missions won |
|---|---|---|
| Stays where it is | 7.9% | 100% |
| Circles by itself, 3° or 8° a second | 9.0%, 8.5% | 100%, 100% |
| Goes round when most enemies are hidden | 7.7% | 100% |

Circling by itself showed no more, and it keeps every target moving, so the view stays put until the player holds an arrow. The simulated gunner wins every time, so this says nothing about how hard it is for a person.

Chrome rounds the direction of the phone to 0.1°, several pixels in the gunsight. Its turning speed is finer but runs off. With made-up hand movement, four minutes:

| The view follows | Uneven, degrees a picture | Off by |
|---|---|---|
| The direction, smoothed | 0.064 | 0.21° |
| The turning speed, pulled back by the direction (used) | 0.045 | 0.14° |

Not measured on a real phone: how far the direction drifts in a mission, and whether the view feels steady.

### Further away, and flying its own way

Playing from a chair, the near edge of the battlefield felt as if it was in the player's lap. It was 17 cm away over the ground, 77° down, and a corner passed right underneath. The view was moved back, and the helicopter now flies slowly round by itself, which was asked for.

| | Before | Now, over three minutes |
|---|---|---|
| Near edge, over the ground | 0.17 m, corners underneath | 0.50 m, at least 0.33 m |
| Looking down at the near edge | 77° | 61°, at most 71° |
| Looking down at the middle | 48° | 39°, from 33° to 44° |
| Movement of the crosshair with the phone held still | 0 | under 1 mm |

The way round is a square with rounded corners that also comes nearer and higher at times. One lap took just under two minutes, two and a half laps in a mission, which was too strong in a playtest. A quarter of that still made people miss, so it is now 0.5 degrees a second, less than half a lap in a mission, and the helicopter hovers while Fire is held and for 2.5 seconds after. A simulated player with a shaking hand kept the crosshair within 1.5 m of a standing enemy 33% of the time before, 39% with the hover, and 41% with a helicopter that never moves. It goes on in the direction last flown with the arrows, and stops while the game is paused.

### Why it still came down into the lap

A simulated player sat for an hour in all: aiming at random places, and now and then letting the phone sink. Moving the battlefield back had not been enough, because its place in the room wandered. Three things moved it:

- It began wherever the phone pointed, which for somebody holding a phone like a book is 50 to 60 degrees down.
- Pointing the phone below its near edge pulled it down, and it stayed there.
- Flying round holds the crosshair on one spot. With a spot at the near edge, half a lap later the rest of the battlefield lay nearer than that spot.

Now it has a fixed place, with its middle at most 30 degrees below level. Whatever shifts it is made up again as part of the phone's own movements, by up to a third of them, so it is not seen to move. It is also twice as far away, 1.05 m instead of 0.55 m from the near edge. The zoom makes up for that, so it does not look smaller than in the missile's view before.

| Degrees below level in the room | Before | Now |
|---|---|---|
| Near edge, half the time | 68 | 44 |
| Near edge, at the worst | 89 | 51 |
| Middle, at the worst | 74 | 36 |
| Middle to one side, at the worst | 90 | 12 |
| Time with the near edge more than 60 down | 79% | 0% |

The price: held dead still on the near edge, the crosshair slowly gives way while the helicopter flies on, by at most 4 battlefield metres a second. Near the middle it stays exactly where it is.
