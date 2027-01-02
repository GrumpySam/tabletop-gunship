# Sounds

Every file here was generated for this game with ElevenLabs. Names starting `v-` are squad radio lines (voices "Jacob L. - Military & Tactical Commander" and "Admiral Action - Military Man"). Numbered files are takes of the same sound, picked at random. The enemy shouts are deliberately unintelligible.

`src/view/audio.js` plays them. As it loads them it brings every file to a set loudness, measured the way a phone's small speaker plays it, so all takes of a sound match and no radio line is weaker than another. Guns, hits and explosions also lose the silence at their start and are overdriven, so that deep sounds still come through. The `SOUND` table there sets both, and the volumes in `event()` place each sound in the mix. If a file is missing, most effects fall back to a synthesised sound.

Each of the eleven weapons has its own sound when it fires, and where it matters when it hits. `FIRE` and `GUN` in `audio.js` say which files a weapon uses. Only the files of the weapons on board are loaded; the last value in a `SOUND` row names the weapon.

| Weapon | Files |
|---|---|
| Drumfire, Brawler, Huntsman (standard) | `cannon`, `rocket`, `missile` |
| Redline, Sledge | `gun25`, `gun30` |
| Cinder | `flame` leaving, `napalm` landing, `burn` for as long as the fire |
| Wolfpack, Fistful | `pop`, `salvo` |
| Bodkin | `dart`, `pierce` going through armour |
| Piper, Downpour | `laser`, `heavy`, then `airburst` and `hail` |

The canyon: `hmg-1` and `hmg-2` are the armoured 4x4's heavy machine gun, `rockslide` is rock coming down, `cliff-fall` the great collapse, `sniper-1` and `sniper-2` a rifle shot from the cliffs. The squad calls: `v-guntruck` (followed by a direction), `v-rigging` (men with a charge on the rim, followed by a direction), `v-cliff` (it is about to go), `v-rockslide`, `v-trap` (charges on both cliffs), `v-sniper` (pinned down, followed by a direction), `v-sniper-still` (a reminder) and `v-sniper-down` (moving again), `v-wall` (open the wall for us) and `v-wall-still`, and `v-through`. `v-rescue-east` and `v-rescue-north` are the briefing, by where the pickup will be.

Motorbikes: `bike` is one engine loop for all of them, louder as the nearest gets closer and higher as it goes faster. `crash` is one going down.

On board, `src/view/cues.js` watches the weapons and `Audio.cue()` plays what the crew would hear:

| When | Sound |
|---|---|
| The gun is nearly too hot | Beeps that get faster and higher, and a `sizzle` |
| It overheats | `seize`, `steam` and a buzzer |
| It has cooled down | `bolt` and two rising notes |
| A long burst ends | `spin`, slowing down |
| A rocket is being loaded, one is in, or all are | `slide`, `latch`, `latch` with a note |
| A missile is being loaded, and ready | `hoist`, timed so that the last clunk falls when it can fire, then `clamp` with two notes |
| Fire is pressed with nothing to fire | `dry` |
| Changing weapon | `switch` |
| Piper is being steered | Two soft alternating notes |

These go straight to the output, so neither a blast nor the radio pushes them aside. A weapon that is not in hand is heard more softly. They stop when the game is paused, and a reload goes on for the time it has left.

The mix, loudest first: radio, explosions, wrecks and launches, your autocannon, overheating, a weapon being ready, reloading, the squad's rifles, rounds hitting the ground, ricochets, enemy fire, rotor. Effects step back while someone speaks and have their own compressor; a limiter and a rounded ceiling at the end keep everything from clipping.

The four newer missions each have a prefix and load only their own lines: `v-air-` (night airfield), `v-oil-` (oil field), `v-emb-` (embassy), `v-mkt-` (crash site). `-why` and `-what` are the briefing, `-there` is said as the squad sets off, `-taken` when they have the people, `-careful` and `-close` when your fire lands too near. The airfield also has `-car`, `-out` and `-away` for the leader's car, and `-late` and `-gone` for the plane. `v-oil-blast` is the oil field going up, `v-emb-load` and `v-emb-go` are the lorries.
