# Phone and playtest checks

These need a real phone or real people. Nothing on this page has been done yet.

## On your phone, about 15 minutes

1. **Size.** Set a play area to 1.00 m wide and measure it with a tape. Pass: within 3 cm.
2. **Staying put.** Mark a corner with tape, walk around the area once, and check the corner again. Pass: it has not visibly moved. Then mark an area on the floor, tap **Table**, and walk around it: the raised battlefield should stay at the same height too.
3. **Frame rate.** Under "Measure on this phone", run the heavy fight. Also watch the last stand at the pickup, which is the heaviest scene. With `?debug` at the end of the address, a panel shows the frame rate, picture size and quality level. The level starts at 2 and goes up to 5 (the least sharp) if the phone is slow. Add `&quality=0` to `&quality=5` to fix it by hand. When the mission ends (or from the pause menu), tap **Share performance report** and send it to whoever is tuning the game. Pass: 30 fps or better, with few frames over 33 ms.
4. **Controls.** Hold Fire while tapping the weapon button. Pass: both respond, and the phone stays in landscape.
5. **Aim recording.** Record once standing and once seated, downloading each. Then on the computer:

   ```
   npm run aim -- standing.json seated.json
   ```

6. **Zoom.** Follow a running soldier with the gun, then tap **2×** and do it again. Pass: soldiers can be found without it, it is steady enough with it, and nobody feels queasy.
7. **Sound.** Pass: voices are understandable over the guns on the phone's speaker.
8. **Comparisons.** Play a minute of each choice under "Compare design choices" and note your preference.
9. **The save.** Finish a mission, choose a call sign, then close the browser (on iPhone: the viewer) completely and open the game again. Pass: the call sign is at the top of the mission page. On iPhone, try it again after a few days.
10. **Weapons.** In the hangar, fit and fly one mission with Redline, Cinder and Downpour, and one with Sledge, Fistful and Piper. Pass: each feels clearly different from the standard one, holding Fire to load Fistful is understood from the button, and Piper can be steered onto a moving vehicle. Note whether tanks are a problem without a missile that stops them.
11. **The hangar.** Hold the phone both ways, and once with screen rotation locked. Pass: it always reads upright when the phone is held sideways, every weapon opens on the first tap, the mist moves smoothly, and Back from a weapon returns to the whole floor.
12. **Sitting down.** Play one mission from a chair and one lying on a sofa. Pass: the battlefield stays out in front, also after holding the phone in the lap for a while, turning right looks right, the view is steady with and without **2×**, the crosshair stays on the same spot while flying round, and nobody feels queasy. On iPhone, in Safari: it asks about motion once, and the sound plays.
13. **Backup link.** Send the backup link to another phone and open it there. Pass: the same call sign, missions and loadout names.

Also look for:

- Frame rate when a missile goes off during the last stand, with smoke on screen
- Whether grain, glow or splatter make soldiers harder to pick out
- Whether the leapfrogging reads as two teams covering each other

## With three people who have not seen the game

Hand over the phone on the first screen and say only: "Keep the squad alive." Do not help. Write down:

| | Person 1 | Person 2 | Person 3 |
|---|---|---|---|
| Placed the area without help? | | | |
| After a minute: "Where is the squad heading?" Correct? | | | |
| First weapon used on armour | | | |
| Weapon used on armour the second time | | | |
| Fired on the squad by mistake? | | | |
| Lost sight of enemies behind buildings? Did they move to see? | | | |

Pass: all three place the area, say where the squad is heading, and use the missile on armour by the second time.
