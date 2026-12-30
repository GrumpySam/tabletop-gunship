# Experiment record

The runs behind this are in [experiments-data.md](experiments-data.md) and [balance.md](balance.md). The gunner is simulated and its hand shake is synthetic. Nothing here has been measured on a phone or with a person.

| Question | What was seen | Recommendation | Status |
|---|---|---|---|
| Should a larger area enlarge the battlefield, or show more of it? | On a 2.5 m floor, showing more shrinks a soldier from 1.7° to 0.7° of view. It also makes the mission too easy (100% success, against 78%), because enemies have further to walk under fire. | Enlarge | Settled for difficulty. Check on a real floor |
| Scroll speed | At 3.6 m/s, with the walk animation matched to it, ground movement per step is a natural 1.20 m. At 5.2 m/s it is 1.74 m, so feet slide. Success rates overlapped. | 3.6 m/s | Settled for sliding. Feel needs you |
| Play area edge | The hard cut reads as a solid model. The dissolve looks noisy where vehicles cross it. | Hard cut | From screenshots only |
| Aiming | On synthetic hand movement, light assist stayed on target 83% of the time, raw 67%, smoothed 62% with 100 ms of lag. Mission success overlapped across all three. | Light assist. Drop smoothing | Provisional until replayed with your recordings |
| Projectile speed | At real speed rockets are visible for 5 frames, against 26 stylised. Real speed makes the mission much easier (95% success, against 68%), because rockets hit moving targets more often. | Stylised | Settled for visibility and difficulty |
| Threats beyond the edge | You asked for no indication of where enemies come from. Edge markers, spoken directions and directional warning sounds are gone. A callout still says when a vehicle or armour is inbound, without saying where. | None | Your choice |
| How far out to zoom | A 1 m area first showed 60 m of battlefield, then 100 m, and now 160 m. Soldiers are about 1.6° of view. | 160 m | Your choice. Change `span` in `src/tuning.js` |
| Thermal view | Not in the original question list. White targets stand out strongly, but friend and enemy share a colour, so the squad has rings and strobes. | Thermal on the play area only | Unsettled. Needs people |

## Sources and departures from reality

| Weapon | Published figures | In the game |
|---|---|---|
| Autocannon | 850 to 900 m/s, about 120 rounds a minute for a 40 mm ([Bofors L/60](https://en.wikipedia.org/wiki/Bofors_40_mm_L/60_gun)) | 340 m/s, 400 rounds a minute, overheats |
| Rockets | None looked up | 150 m/s, 12 in a pod, about 8 a second. The 700 m/s used for the "real speed" comparison is an estimate |
| ATGM | Mach 1.3, about 445 m/s ([Hellfire](https://en.wikipedia.org/wiki/AGM-114_Hellfire)) | 120 m/s, steered by the crosshair |

Spread and blast sizes were tuned for play. No published figures were found: the Army gunnery manual page that might hold them refused access. Original gun-camera footage was not studied.

AR behaviour follows the [WebXR hit test](https://immersive-web.github.io/hit-test/) and [DOM overlay](https://immersive-web.github.io/dom-overlays/) specifications and [Google's WebXR requirements](https://developers.google.com/ar/develop/webxr/requirements).
