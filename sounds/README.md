# Sounds

Every file here was generated for this game with ElevenLabs. Names starting `v-` are squad radio lines (voices "Jacob L. - Military & Tactical Commander" and "Admiral Action - Military Man"). Numbered files are takes of the same sound, picked at random. The enemy shouts are deliberately unintelligible.

`src/view/audio.js` plays them. As it loads them it brings every file to a set loudness, measured the way a phone's small speaker plays it, so all takes of a sound match and no radio line is weaker than another. Guns, hits and explosions also lose the silence at their start and are overdriven, so that deep sounds still come through. The `SOUND` table there sets both, and the volumes in `event()` place each sound in the mix. If a file is missing, most effects fall back to a synthesised sound.

The mix, loudest first: radio, explosions, wrecks and launches, your autocannon, the squad's rifles, rounds hitting the ground, ricochets, enemy fire, rotor. Effects step back while someone speaks and have their own compressor; a limiter and a rounded ceiling at the end keep everything from clipping.
