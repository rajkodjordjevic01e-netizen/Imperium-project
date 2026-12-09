# IMPERIUM 1.4.6.2: sound effects and ambience

Built on 1.4.6.1. No music and no voices. Saves are unchanged and the simulation is untouched.

## What's new
- **54 sounds, all synthesized by the game** (src/audio/sounds.js). They render in a background worker in about 2 seconds after the first click, and nothing is downloaded. Free sound libraries are blocked from the build machine, so no CC0 recordings were used (D-154). Any sound can be replaced by a recording later through assets/audio/manifest.json.
- **Interface:** clicks, parchment sounds when menus and dialogs open and close, and a knock when you click a refused action.
- **Events:** construction started and finished, research, monthly coins (at most every 15 s), recruits trained, news chimes and sharper warnings, war drums and a horn, treaty seals, bells (captured city, peace, weddings and coronations), a knell for deaths.
- **Map:** feet or hooves when your army moves, sails, a battle horn and clash, siege rams.
- **Tactical and naval battles:** each weapon has its own sound. Clashes are panned to where the fighting is, and the melee and roar scale with the fight. Also charges, impacts, routs, a fallen general, breaches, rain, a victory or defeat horn, waves, boarding fights and sinking ships.
- **Ambience** follows the centre of the map view: season, climate, terrain, sea, a separate ambience-only rain roll (D-155), snow in northern winters, birds, hill wind and town murmur when zoomed in.
- **Options › Sound:** master, effects and ambience volume, mute, and a sound board. There is also a speaker button in the left bar. Ambience pauses with the game, and all sound stops while the window is hidden (D-156).

## Verified
- 217 unit tests pass. tests/audio.test.js checks that every sound renders finite, audible and unclipped audio, that loops have no seams, the notification and ambience mapping, and that the battle drivers voice a real battle without changing it. It also checks that no simulation file imports the audio code.
- The full browser test (tools/browser-test.mjs) reports 0 errors. A separate browser check confirmed that all sounds render and play, a manual battle runs its loops and effects, and the Sound section and mute button appear.

## Not verified / known limits
- The sounds have not been listened to by a human. Synthesized crowds and battle roar are stylised.
- Sound only starts after the first click or key press, because browsers require it.
