# Tabletop Gunship

An AR game with an early-2000s military look. Mark out a play area on a table or floor, and a special forces squad crosses a hilly Eastern European village while the terrain slides beneath them. They are there to take the processor out of a new enemy radar, blow the radar up, and bring the part home. Your phone is the attack helicopter: move it to look around, and keep them alive.

The models are original, built by a Blender script (`tools/build_models.py`), except the trees, bushes and crops, which are low-poly shapes made in code (`src/view/plants.js`). Soldier movement is worked out in code. The sounds and voices were generated with ElevenLabs (see `sounds/README.md`). The gunsight view takes its mood from gunship missions in military shooters, and uses no material from any of them.

## Play on an Android phone

**Open https://grumpysam.github.io/tabletop-gunship/ in Chrome.** It updates by itself a minute or two after each push to `main`.

You need Chrome on a phone that supports [Google Play Services for AR](https://developers.google.com/ar/devices).

**From a computer over USB.** Use this to try changes before pushing them.

1. On the phone, turn on Developer options, then USB debugging. Connect it by USB and accept the prompt.
2. On the computer, start the game server:

   ```
   node tools/serve.mjs
   ```

3. In Chrome on the computer, open `chrome://inspect/#devices`, choose **Port forwarding**, add port `8080` to `localhost:8080`, and tick **Enable port forwarding**.
4. In Chrome on the phone, open `http://localhost:8080`.

AR needs `https` or `localhost`, so opening the computer's network address on the phone will not work.

Then tap **Play standing**, choose a mission, and choose how to mark the play area:

- **Place a square**: aim, and tap once. It starts at 1 by 1 metre.
- **Fit it to a table**: set the two near corners, then the far edge.

Tap **Start** and hold the phone sideways. A short room scan comes first, which helps the phone hold the battlefield steady; you can skip it. A card at the top shows each step with a drawing. Last comes the height: **Coffee table**, **Table** or **Counter** lifts the battlefield above the floor, and − and + set any height up to 1.4 m. **Size** changes width and depth.

## Sitting down

**Play sitting down** needs no AR, no camera and no marking, so it also works in Safari on an iPhone without the extra viewer, and on phones without AR. Hold the phone up in front of you, in a chair, on a sofa or lying down, and tap **Start**: the squad is where the phone points at that moment. The battlefield stays there, out in front of you. It is never lower than 30 degrees below level, so it cannot end up in your lap; if the phone points under it, the game says to lift it. Turn the phone to aim. The helicopter stays where it is. Hold one of the two **Fly round** arrows to fly it round the battlefield; let go and it stops. The crosshair stays on the same spot on the ground meanwhile. Turning the phone further to the side than the battlefield reaches takes it along. **Centre the view** is in the pause menu.

On an iPhone, answer **Allow** when it asks about motion. The game in Safari and the game in the viewer each keep their own pilot; the one from Safari is offered to the viewer when it opens. The phone needs a gyroscope. Two players only works standing. The numbers are in `src/track/seat.js`.

## Controls

| | |
|---|---|
| Look | Move the phone. Sitting down: turn it |
| Go round the battlefield | Walk. Sitting down: hold a **Fly round** arrow |
| Change weapon | Tap the bottom-left button |
| Fire | Hold the bottom-right button |
| Look closer | Tap **2×** above Fire, and again to go back. Every weapon has the same zoom, wide enough to follow the whole fight |
| Sound, restart, move the play area | The pause button, top right |

**Settings** on the start page has the sound, the mission rules, and the view and aiming. All sound, the voices, and the guns and effects each have their own level and mute button, also in the pause menu.

| Weapon | Use it on | Cost |
|---|---|---|
| Gun: **Drumfire**, 20 mm | Soldiers and cars | 20 rounds a second, overheats after 16 seconds. Does nothing to tanks |
| Redline, 25 mm | Soldiers | As fast, one hit stops a soldier, overheats twice as quickly |
| Sledge, 30 mm | Soldiers and cars | Half as fast, heavier rounds with a wider hit, overheats quickly |
| Rockets: **Brawler**, 70 mm | Vehicles and groups | One rocket, then a 1.25 second reload |
| Cinder, 70 mm fire | Closing off a way in | The ground burns for 7 seconds. Soldiers go round it, drivers stop and wait |
| Wolfpack, 57 mm | Several small targets | Hold for up to seven in a row. They reload one by one |
| Fistful, 68 mm | Groups | Hold to load up to five, let go to fire them together over 3 to 4 times the area |
| Bodkin, 80 mm sabot | Single vehicles, tanks | No blast, so it has to hit. Seven stop a tank. Reloads twice as fast |
| Missile: **Huntsman**, 114 mm | Tanks | One shot, 5.5 second reload. Fire and forget: it flies to where you aimed |
| Piper, 129 mm laser | Moving tanks | Follows the crosshair until it lands. Wider blast |
| Downpour, 179 mm airburst | Everything but tanks | Bursts high up and throws 240 tungsten rounds down at once, over a circle 52 metres across. 9 second reload |

You carry one of each kind. The ones in bold are the standard weapons. The numbers are in `src/tuning.js`, the names in `src/arsenal.js`.

While the weapon in hand cannot fire, its sight dims and a ring round the crosshair fills up, with **Reloading** or, for an overheated gun, **Cooling** under it. When it can fire again the ring jumps outwards and it says **Ready**. Weapons with several rounds have a ring in as many pieces. Ticks on the weapon button show which weapons are ready. The zoom eases out when the battlefield is raised or larger, so it does not feel too close; **Gunsight zoom** in the settings makes it wider or closer. Zooming in fills the screen with a steadied, magnified gunsight, because a phone's AR camera cannot zoom. You see the battlefield on your table while placing it, before the sight takes over.

Every weapon has its own sight. The ring under it lies on the ground and is roughly as wide as what that weapon affects: a small spot for the guns and Bodkin, the blast for rockets and missiles, a ring that grows with each rocket you load for Fistful, and a wide circle for Downpour. The sight turns orange and the ring pulses when your own squad is inside.

Enemy vehicles are called out by compass direction, by voice and on the dial at the top right. N, E, S and W stand around the play area; north is the far side from where you marked it. Soldiers arrive unannounced. The squad also calls out when it throws smoke or a hand grenade. Radio lines wait their turn, so they do not cut each other off.

Grain and root crops grow in the fields. Vehicles flatten them and leave tracks, and soldiers leave fainter trails. Anyone standing in a crop is harder for soldiers to hit, more so in tall grain or when crouching. It makes no difference to your own weapons.

The gun stops a car first: it rolls to a halt, steams, and its crew may climb out. Keep firing and it explodes; stop, and it cools down again. A rocket destroys it outright. Rounds that meet the ground at a shallow angle can skip off it.

Rockets and missiles lean slightly towards an enemy close to where you aimed, to make up for hand shake. The guns barely do. Piper does not at all: it follows your aim.

There are six maps and seven missions. Tap one to play it. Each card has a switch: **Random** draws the way in and the way out in the background, **Choose route** asks which two you want and shows them on a small map. The weapons come after that.

The first three are the village and the canyon. *Shore landing* and *Air assault* are the radar raid in the village, by boat or by helicopter. *Canyon rescue* is in a desert canyon. The village has two places on the beach for the boat and two on the hill for the helicopter. Which ones a mission uses is drawn anew each time, and the squad leader says where the pickup will be. The canyon has two places to land, west and south, and two to be picked up, east and north, drawn the same way.

| Mission | What the squad has to do | What is different |
| --- | --- | --- |
| Night airfield | Take a militia leader alive before their plane leaves | The plane leaves after about a minute and a half. Stop the leader's car with the gun and you win 45 seconds. A missile would kill them, and the mission is lost. Only the gun near the plane, too |
| Oil field | Free four workers | Marked circles round the tanks, the wells and the refinery. Only the gun inside them: the first heavy hit at the edge is a warning, the next one, or one right in the middle, sets it all off |
| Embassy | Get six staff into two lorries, then walk out | The squad holds the yard while the staff board, the lorries drive away, and then it is the squad's turn |
| Crash site | Get a helicopter crew of three out of a market district | A convoy of three armoured lorries picks everybody up on a wide avenue |

Each of the four has two ways in and two ways out, so four routes. Near a marked circle the crosshair turns red with a heavy weapon, and the game says "Only the gun in here".

On the way in the squad leader explains why they are there and how the mission will go. The radar has to stay whole until they have the part, so there is a warning if you fire at it. After that their charge destroys it, or you can do it yourself.

In the canyon the squad lands on the dry riverbed. The street through the village is barricaded, so they wind through walled compounds on both sides of it to the yard where four prisoners are held, cut open the cells and take them further up the canyon to the helicopter. Only your own fire can hurt the prisoners; if all four are lost, so is the mission. The walls are about 37 m high, and lower round the two oases where the helicopter lands. From low down and from the side they hide the floor in the narrow parts; at the pickup the squad can be seen from every side, also by a player who sits. There is always a side that shows the squad: when rock hides them, the game says which way round is shorter. Some enemies come out of side gullies or fire from the rim. The cliffs themselves are closed to them: nobody walks up or down one, and those on top stop at the edge.

On the way out the enemy blows up the cliffs on both sides of the squad: first the one ahead, two seconds later the one behind. Lights blink along the top of both just before. The heaps reach from wall to wall, so there is no way on and no way back. The squad then asks you to blow a hole in the wall of the large compound beside it. A yellow marker shows the spot, or points the way when it is out of view, and a bar shows how much damage the wall has taken. Once it is open they go through. Few new enemies turn up meanwhile, and your own fire hurts the squad less there, because they keep down. One Huntsman missile opens the wall; the other weapons need longer. The layout is in `src/sim/canyon.js` (`FALLS`, `BLOCK`), the order of events in `src/sim/rocks.js`, and the settings are `works` and `mission.breach` in `src/tuning.js`.

The soldiers on the cliffs have sniper rifles. They do no more harm than a rifleman, but a shot pins the squad: everybody gets behind cover and moves at about half a metre a second until the sniper is dead, driven off or blinded by smoke. The squad says which cliff, the yellow marker points to the sniper, and the squad can hardly hit anyone up there itself. The settings are `sniper` and `director.rim` in `src/tuning.js`, the rules in `src/sim/snipers.js`.

Soldiers on the rim sometimes carry a charge to a place above the squad's path. The game says so and a light blinks where they work. They need about 8 seconds, and then a short fuse burns. Shoot them before that and nothing happens. If the rocks come down, the squad climbs over them at less than half its pace. The settings are `director.rim.charge` in `src/tuning.js`.

Only the village has tanks. In their place come armoured 4x4s: pickups with steel plates and a heavy machine gun on the roof that fires in bursts. They drive like cars. One missile stops one, or three standard rockets, or the 30 mm gun; the lighter guns need long, steady fire. The settings are `enemies.light` in `src/tuning.js`.

Motorbikes come only in the canyon, alone or up to four together, with two soldiers on each. Some race up the riverbed, and their riders get off 30 to 45 metres from the squad. Others ride over the plateau to the edge of the cliff, and their riders fire down from there. The squad radio says which direction they come from, and the compass marks it. A blast usually kills both riders; bullets often leave one dazed on the ground, who then gets up and fights. The settings are `director.bikes` and `enemies.bike` in `src/tuning.js`, the rules in `src/sim/bikes.js`.

Everything on your side is blue: the squad, their boat and helicopters, and their flashing strobes. Enemies are white. Two of them carry rocket launchers, with six rockets between them. They leave each vehicle to you for 14 seconds before firing on it, and call out when the rockets are gone. A director decides when enemies arrive, how many and what kind. It backs off when the squad is badly hurt or loses someone, and builds up while they are healthy. Every mission also draws its own opening, directions, vehicles and last stand, so no two play out alike.

The pickup is a last stand: groups close in from all sides with vehicles and mortars, then charge. The director does not hold back there, apart from skipping a group when the squad is taking very heavy damage. The pickup's machine guns fire short bursts as it lands, waits and leaves; they are mostly for show.

In a firefight the squad takes cover and splits into two teams. One holds and fires while the other dashes past it, one soldier at a time. One soldier carries a machine gun and one a 40 mm grenade launcher. All of them have hand grenades, and the squad shares smoke that hides whoever is behind it. All the grenades are on long cooldowns, set in `src/tuning.js`.

Armour flattens walls, small trees, poles and fences. Cars only get through fences and bushes, and drive round the rest. Houses and big trees stop both.

Enemies come out of buildings and in from the edges of the map, sometimes from several sides at once. Each group splits up: some hold and lay down fire, some push closer, some swing round the flank. While the squad is moving, many wait in ambush or circle to a flank first. They all attack while the part is being taken out and during the wait for pickup.

Nothing marks where enemies will come from. Buildings block sight and gunfire for both sides, so move around to see behind them.

## Hangar and loadouts

After the mission comes the hangar: the helicopter in the mist, with all eleven weapons on the floor in front of it. Tap a weapon to walk up to it and see what it is good against, then **Fit this one**. The weapons that fly have an amber outline. There are three loadouts at the top, each with a gun, a rocket and a missile, and the pencil names the one that is chosen. **Continue** goes on.

Everything is open from the first game. Until the first mission is finished, the game recommends the standard weapons, with one button back to them. It also says when nothing in a loadout can stop a tank. Two players always fly with the standard weapons.

The hangar is held sideways, like the mission. It is loaded when it opens and thrown away when a mission starts (`src/hangar/`), so it takes nothing from the game. A phone that cannot keep up gets a coarser picture and no mist, and one that cannot draw it at all gets the weapons as a list. The plan behind it is in [docs/plan-hangar.md](docs/plan-hangar.md).

`node tools/loadouts.mjs 40` flies whole missions with twelve different loadouts and compares the results.

## Pilot

**Pilot** on the start page has the call sign, the missions finished and the backup link. The save, loadouts included, is kept on the phone, without an account. Quitting a mission halfway does not count as finishing it. Clearing the browser's data deletes the save. On iPhone it is kept inside the AR viewer, and Apple deletes that after a while without use.

**Get the backup link** puts the whole save in a link. Opening it brings the pilot back, on the same phone or another one. If there is already a pilot on that phone, the game asks before replacing it. Anyone who has the link gets a copy of the pilot. The save sits after the `#` in the link, so opening it does not send the save to the web server. On iPhone it is then handed to the viewer as part of the page's address, which Variant and the web server do see.

## Developer page

**Developer** at the bottom of the start page asks for a code. Behind it are the parts that are for testing or not finished: two players, the performance report, the frame rate display, the heavy fight, the design choices, aim recording and the phone check. It stays unlocked until the tab is closed. While it is, the pause and end screens can share the performance report too.

The code only keeps players out. This page is public, so anyone who reads its source can find the code (`CODE` in `src/menu.js`).

## Two players

This is on the developer page. Two phones over the same table, two gunships, one squad. **Tested between two browser pages and in an AR emulator, not yet on two real phones.** It is meant for two Android phones; iPhone is not ready for it.

1. On the faster phone, tap **Create a two-player game**. It shows a four-digit code. This phone runs the mission.
2. On the other phone, open the link that **Send the link to the other phone** shares, or type the code and tap **Join**.
3. Tap **Start** on both phones.
4. The first player marks the play area as usual, starting with two corners that are easy to find again, such as two corners of the table. They then show as numbers 1 and 2.
5. The second player marks the same two corners in the same order. The rest is copied, the height included, and the mission starts on both.

An arc on the ground shows where the other gunship is aiming. Pausing on one phone pauses both. If the second player drops out, the mission goes on and they can come back into it. If the first player's page closes, the mission is gone. The enemy comes in larger numbers than for one player.

How it works: the first phone runs the only real mission (`src/sim/`) and sends what changes about ten times a second (`src/net/feed.js`). The second builds the same map from the same seed and shows the mission about 0.2 seconds late (`src/net/mirror.js`). Its own shots leave at once, and the first phone decides what they hit. The settings under `duo` in `src/tuning.js` make it harder for two.

The phones link directly when the network allows it. Otherwise messages go round by free public test relays, scrambled with a key made from the code. That is fine for trying it out, but there are only 9,000 codes, so someone who tried could get into a game, and the relays promise nothing. A finished game needs a relay of its own and longer codes.

## iPhone

Safari on iPhone gives web pages no AR. The game uses [Variant Launch](https://launch.variant3d.com/) instead: **Play** first explains this, and **Open the viewer** then opens the same page in Variant's small viewer (an Apple App Clip) that has it, with nothing to install. **It has started and been played on a real iPhone. Lying sideways and the sound have been reworked since, and have only been tested on a computer with Variant's own code.**

Good to know:

- The viewer only opens from an ordinary Safari tab. In Chrome or inside another app, the page offers to copy its link instead.
- The viewer's screen stays upright, so the game lies on its side there from the first screen on, like other landscape games (`src/turned.js`). Turn the phone to match. If it is the wrong way round in AR it flips by itself, and **Flip screen** does it by hand.
- **No sound? Test it** in the settings plays up to three sounds, each a different way, and asks which one you hear. The game then uses that way. In a mission, the pause menu has **No sound? Try another way**. The performance report says which way was used and what the test found.
- Two players is switched off on iPhone for now.

It is switched on for `grumpysam.github.io`. To serve the game from another address:

1. In the Launch dashboard, authorise that address, or use a Launch project of your own.
2. For your own project, put its SDK key in `KEY` at the top of `src/launch.js`. The key is visible to anyone who opens the page. That is how it is meant to work, because it only answers on authorised addresses.

On iPhones and iPads, the page then loads Variant's script, which sends Variant the key, the page's address and the browser type. Android phones and computers never contact Variant. The free plan covers 3,000 page views a month.

## Phone check

[`check.html`](check.html), reached from the developer page, tests whether AR runs well on a phone, and whether two phones can talk to each other directly, which helps the two-player mode. Open it on both phones, enter the same four digits, start AR and share the report. The phones find each other through public relays. If they cannot connect directly, their messages go through a free public test relay instead (HiveMQ, or EMQX as backup), and the page says why. Relays see the phones' internet addresses. Messages are scrambled with the four-digit code, which hides them from passers-by but could be guessed. A finished two-player mode should have a relay of its own, because the free ones promise nothing.

## Code

- `src/tuning.js`: every number that shapes the game
- `src/options.js`: player choices and design comparisons
- `src/missions.js`: the mission cards and the choice of a route
- `src/menu.js`: the pages around a mission, the settings, the sound controls and the developer code
- `src/save.js`: what a save holds, how it is checked and repaired, and the backup link. `src/pilot.js` is its page, `src/arsenal.js` the list of weapons
- `src/pictures.js`: the drawings in the menus and for marking the play area
- `img/`: menu pictures, taken from the game itself
- `src/sim/`: the mission, seeded and independent of the browser
- `src/sim/level.js`: the village, its hills, and how enemies find their way through every map
- `src/sim/airfield.js`, `oilfield.js`, `embassy.js`, `market.js`: the four newer maps, with the tools they share in `src/sim/ground.js`. What is special about their missions is in `src/sim/goals.js`, every text and spoken line in `src/story.js`. `src/view/places.js` holds their buildings, `src/view/grounds.js` their ground, `src/view/extras.js` the plane, the lorries and the marked circles
- `src/sim/canyon.js`: the canyon, traced from a depth map of a real one, and everything that stands in it. `src/view/desert.js` holds its buildings and plants, `src/view/sand.js` its ground
- The village is planned like an old street village: farm plots side by side along two long streets, each boundary fenced once for both neighbours, with yards, orchards, beds and crop strips behind. Everything reserves its measured footprint before it is placed, and a test fails if two things overlap
- `src/view/`: drawing and sound. `rig.js` holds the soldiers' skeleton and movement
- `models/`: the finished models, made by `tools/build_models.py`
- `src/track/`: AR tracking and the preview without AR. `webxr.js` is Android, `viewer.js` holds the iPhone's differences
- `src/launch.js`: opens the iPhone viewer
- `src/turned.js`: lays the page on its side where the screen stays upright: in the iPhone viewer, and on Android when AR was started with the phone upright
- `src/net/`: the link between two phones. `link.js` connects them directly with [Trystero](https://github.com/dmotz/trystero), `relay.js` is the way round, `probe.js` works out why a direct link failed
- `tools/stamp.mjs`: run `node tools/stamp.mjs` after any change to `src/`, before committing. It marks each file with its version in both pages, so a phone never mixes old and new files after an update. A test fails if it was forgotten. The start page and the performance report show the version
- `src/sim/works.js`, `src/view/works.js`, `src/view/marker.js`: the wall that only the player can break, how it looks, and the marker that points to it or to a sniper
- `src/sim/rocks.js`, `src/view/rocks.js`: the cliffs that come down, and the men who blow them up. `src/sim/snipers.js`: how a sniper pins the squad
- `src/sim/bikes.js`, `src/view/bike.js`: the canyon's motorbikes, how they ride and what they look like
- `tools/`: local server, balance runs, experiments, aim replay

`npm test` runs the tests, `npm run balance` the 200-mission balance check, and `npm run experiments` the design comparisons. None of them need an install. Add `?debug` to the address for frame rate and tracking details, or `?seed=5` to repeat a mission. To test on a computer without AR, add `?debug` and run `game.begin('mission', false)` in the browser's console: drag to look, W A S D and Q E to move, 1 to 3 for the weapons, Space to fire.

To add an insertion method such as a parachute or truck, add an entry to `TRANSPORTS` in `src/sim/level.js`, a shape in `tools/build_models.py` and its name to the craft list in `src/view/stage.js`, then use it in `MISSIONS`.

To rebuild the models after changing the script, run this with Blender 5.2:

```
blender --background --factory-startup --python-exit-code 1 --python tools/build_models.py -- models
```

Three.js is included in `vendor/` under its MIT licence.

## Speed on phones

`node tools/old-phone.mjs` stands in for an old phone. It plays the last stand in a hidden Chrome or Edge with the processor slowed down and no graphics card, and compares the cost of a frame with fixed limits. Add `--loadout g25,r70f,m179` to have it fire those three weapons instead. It cannot copy a real graphics chip, heat, or AR's camera and tracking, so reports from real phones still matter.

## Drawing in AR

Phones often limit AR to 30 pictures a second. The gunsight hides the camera picture anyway, so a phone with power to spare draws it at the screen's own rate and uses AR only for tracking. The game watches for a second, tries it for three, and keeps it only if the phone keeps up. If the phone slows down later, it goes back. A phone that fails twice is not tried again for a week. **Smoother picture in AR** in the settings, or the button in the pause menu, sets it by hand.
