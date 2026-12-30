# Sounds

Every file here was generated for this game with ElevenLabs. Names starting `v-` are squad radio lines (voices "Jacob L. - Military & Tactical Commander" and "Admiral Action - Military Man"). Numbered files are takes of the same sound, picked at random. The enemy shouts are deliberately unintelligible.

`src/view/audio.js` plays them. As it loads the guns, hits and explosions it skips silence at the start, evens out their level and overdrives them (`DRIVE`), so that deep sounds still come through a phone's small speaker. If a file is missing, most effects fall back to a synthesised sound.
