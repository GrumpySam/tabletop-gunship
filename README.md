# Tabletop Gunship

A greybox AR game. Mark out a play area on a table or floor, and a special forces squad crosses a hilly Eastern European village while the terrain slides beneath them. Your phone is the attack helicopter: move it to look around, and keep the squad alive.

All shapes and wording are original placeholders. The sounds and voices were generated with ElevenLabs (see `sounds/README.md`). The gunsight view takes its mood from gunship missions in military shooters, and uses no material from any of them.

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

Then tap **Start in AR**, turn the phone sideways, and move it slowly over the surface until a marker appears. Set two corners along one edge, then the depth. **Use 1 m square** skips the corners.

## Controls

| | Phone | Computer preview |
|---|---|---|
| Look | Move the phone | Drag, with W A S D and Q E to move |
| Change weapon | Tap the bottom-left button to rotate | 1, 2, 3 |
| Fire | Hold the bottom-right button | Space |

| Weapon | Zoom | Use it on | Cost |
|---|---|---|---|
| Autocannon | 4× | Infantry and cars | Overheats. Does nothing to armour |
| Rockets | 2× | Vehicles and groups | Unguided. Hold Fire to ripple all 12, then a 2.5 second reload |
| ATGM | 1×, the whole area | Armour | One shot, 5.5 second reload. Keep the crosshair on the target to steer it |

Ticks on the weapon button show which weapons are ready. Zooming in fills the screen with a steadied, magnified gunsight, because a phone's AR camera cannot zoom. At 1× you see the battlefield on your table.

Your squad is marked by flashing strobes. Two of them carry rocket launchers and fire at vehicles by themselves, about every 16 seconds. Nothing marks where enemies will come from. Buildings block sight and gunfire for both sides, so move around to see behind them.

## iPhone

Safari on iPhone has no WebXR, so AR does not run there. **Play without AR** should work by dragging, but has not been tried on an iPhone. A real iPhone version needs another tracker with the same methods as `src/track/webxr.js`. The candidates are the 8th Wall engine, whose licence does not allow it in a paid product that relies mainly on it and requires attribution, or a native app.

## Code

- `src/tuning.js`: every number that shapes the game
- `src/options.js`: player choices and design comparisons
- `src/sim/`: the mission, seeded and independent of the browser
- `src/sim/level.js`: the village, its hills, and how enemies find their way through it
- `src/view/`: drawing and sound
- `src/track/`: AR tracking and the preview without AR
- `tools/`: local server, balance runs, experiments, aim replay

`npm test` runs the tests, `npm run balance` the 200-mission balance check, and `npm run experiments` the design comparisons. None of them need an install. Add `?debug` to the address for frame rate and tracking details, or `?seed=5` to repeat a mission.

To add an insertion method such as a parachute or truck, add an entry to `TRANSPORTS` in `src/sim/level.js`, a shape in `src/view/models.js` and its name to the craft list in `src/view/stage.js`, then use it in `MISSIONS`.

Three.js is included in `vendor/` under its MIT licence.
