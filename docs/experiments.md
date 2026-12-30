# Experiment record

The runs behind this are in [experiments-data.md](experiments-data.md) and [balance.md](balance.md). The gunner is simulated and its hand shake is synthetic. Nothing here has been measured on a phone or with a person.

| Question | What was seen | Recommendation | Status |
|---|---|---|---|
| Should a larger area enlarge the battlefield, or show more of it? | On a 2.5 m floor, showing more shrinks a soldier from 2.1° to 0.8° of view. It also makes the mission too easy (100% success, against 81%), because enemies have further to walk under fire. | Enlarge | Settled for difficulty. Check on a real floor |
| Scroll speed | At 3.2 m/s, ground movement per step matches a natural step for these figures (1.20 m). At 4.8 m/s it is 1.80 m, so feet slide. Success rates overlapped, so speed does not clearly change difficulty. | 3.2 m/s | Settled for sliding. Feel needs you |
| Play area edge | The hard cut reads as a solid model. The dissolve looks noisy where vehicles cross it. | Hard cut | From screenshots only |
| Aiming | On synthetic hand movement, light assist stayed on target 96% of the time, raw 71%, smoothed 66% with 100 ms of lag. Mission success overlapped across all three. | Light assist. Drop smoothing | Provisional until replayed with your recordings |
| Projectile speed | At real speed a 40 mm round is visible for 2 frames, so there is almost nothing to see. Stylised rounds show for 11 frames and missiles for about a second. Success was 79% stylised and 81% real, too close to separate. | Stylised | Settled for visibility |
| Threats beyond the edge | Both markers and callouts work. Which one people notice cannot be simulated. | Markers and callouts together | Unsettled. Needs people |
| How far out to zoom | A 1 m area first showed 60 m of battlefield. You asked for a wider view, so it now shows 100 m. Soldiers went from about 3.1° to 2.0° of view. | 100 m | Your choice. Change `span` in `src/tuning.js` |
| Thermal view | Not in the original question list. White targets stand out strongly, but friend and enemy share a colour, so the squad has rings and strobes. | Thermal on the play area only | Unsettled. Needs people |

## Sources and departures from reality

| Weapon | Published figures | In the game |
|---|---|---|
| 7.62 mm | 853 m/s, usually 3,000 to 4,000 rounds a minute ([M134](https://en.wikipedia.org/wiki/M134_Minigun)) | 430 m/s, about 1,000 visible rounds a minute, each standing for a short burst |
| 40 mm | 850 to 900 m/s, about 120 rounds a minute ([Bofors L/60](https://en.wikipedia.org/wiki/Bofors_40_mm_L/60_gun)) | 215 m/s, 120 rounds a minute, 8-round magazine |
| Missile | Mach 1.3, about 445 m/s ([Hellfire](https://en.wikipedia.org/wiki/AGM-114_Hellfire)) | 80 m/s, steered by the crosshair |

Spread and blast sizes were tuned for play. No published figures were found: the Army gunnery manual page that might hold them refused access. Original gun-camera footage was not studied.

AR behaviour follows the [WebXR hit test](https://immersive-web.github.io/hit-test/) and [DOM overlay](https://immersive-web.github.io/dom-overlays/) specifications and [Google's WebXR requirements](https://developers.google.com/ar/develop/webxr/requirements).
