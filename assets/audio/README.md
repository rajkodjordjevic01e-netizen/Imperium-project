# Optional sound recordings

IMPERIUM synthesizes all of its sounds in code (src/audio/sounds.js), so this folder can stay empty.

To replace a synthesized sound with a recording, put the file here and list it in `manifest.json`, mapping the
sound id (see Options > Sound > Sound board, or `SOUNDS` in src/audio/sounds.js) to one file or a list of variants:

```json
{ "b.clash": ["clash1.ogg", "clash2.ogg"], "amb.rain": "rain-loop.ogg" }
```

Use only recordings you may use (for example CC0) and note their source and licence in CREDITS.md here.
