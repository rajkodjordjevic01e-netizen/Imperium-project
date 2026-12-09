# Technical Architecture

## Stack

- Plain JavaScript ES modules (ES2020+). No framework, no bundler, no transpiler, **no runtime dependencies**.
- Rendering: Canvas 2D for the map; DOM, CSS and inline SVG for the interface. Icons and character portraits are
  generated in code. No image, font or audio files.
- Sound (1.4.6.2): Web Audio. `src/audio/` synthesizes every sound in code (dsp.js toolkit, sounds.js recipes,
  rendered in a Web Worker), plays them through master / effects / ambience buses (engine.js), and listens to the UI
  and watches the game state from outside (game.js, battle.js). The simulation never imports it, so headless runs are
  silent and deterministic. Optional recordings can replace any sound via assets/audio/manifest.json.
- Storage: IndexedDB (saves) and localStorage (preferences).
- Tooling, development only: Node 18+ (`node --test`, static server, simulations) and Playwright with Chrome for the browser test.

## Layout

```
index.html                 entry page (loads src/ui/main.js)
src/core/                  rng.js (seeded mulberry32), util.js (calendar, formatting, resource helpers), modifiers.js
src/data/                  balance tables: terrain, buildings, units, techs, politics (taxes, governments, religions,
                           special resources, personalities, difficulty, presets), characters (traits)
src/world/                 noise.js, names.js (original name generator), generator.js (geography, provinces, adjacency)
src/sim/                   newgame.js (campaign setup), engine.js (daily tick), victory.js (rankings, victories)
src/economy/               economy.js (production, population, happiness, stability), market.js, construction.js, research.js
src/military/              combat.js (battle resolution), armies.js (recruitment, movement, supply, battles, sieges, pillage)
src/diplomacy/             relations.js, treaties.js, wars.js, actions.js (proposals and AI evaluation)
src/dynasty/               characters.js, lifecycle.js (births, deaths, marriages, succession)
src/territory/             expansion.js (annex, colonies, vassals), rebellion.js, barbarians.js
src/intel/                 espionage.js
src/events/                events.js (event engine), history.js (chronicle, notifications, AI activity)
src/ai/                    ai.js (layered AI)
src/persistence/           save.js (serialize, deserialize, migrations, validation)
src/ui/                    main.js, app.js (controller, clock), map.js (MapView), side.js, decisions.js, menu.js,
                           storage.js (IndexedDB slots), dom.js, icons.js, common.js, styles.css,
                           screens/ (realm, build, military, diplomacy, market, dynasty, world, charts, index)
tests/                     node:test suites
tools/                     serve.js, simulate.js, browser-test.mjs, inspect.mjs, quick.mjs, sync.sh
docs/sim-results/          raw simulation output (JSON)
```

About 6,700 lines of game code in 54 modules.

## Simulation model

- **One state object** holds everything: settings, map, provinces, kingdoms, characters, armies, wars, treaties,
  federations, coalitions, relations, market, intel, history, notes, reports, pending decisions, statistics and the RNG
  state. It is plain JSON-compatible data with no classes or cycles, so saving is `JSON.stringify` and the simulation
  needs no DOM.
- **`tick(state)`** advances exactly one day: rebuild the RNG from `state.rngState`, run the daily systems, run monthly
  systems on day boundaries, then store the RNG state again. Rendering never calls game logic. The UI only calls
  `tick()` and the same player-action functions the AI uses (`queueBuilding`, `recruit`, `orderMove`, `propose`, …),
  so the player and the AI play by the same rules.
- **Player actions that need randomness** (event choices, proposals, trades) use `withRng(state, fn)`, which advances
  the same saved RNG stream. Saves therefore stay deterministic.
- **Modifiers:** `computeMods(state, k)` sums technology, government, special resources, ruler traits and timed
  effects into one object. It is recomputed every 5 days or immediately when `k.modsDirty` is set (research complete,
  province transferred, reform).
- **Caches:** per-day caches for military power, threat assessment and neighbour lists (`state._cache`,
  `state._ncache`), excluded from saves.
- **AI scheduling:** each AI evaluates fully every N days (difficulty: 5–20), staggered by realm id. During war it re-aims
  campaigns every 3 days, and handles diplomacy every 30 days.

## UI model

- `App` owns the state, the clock and selection. `frame()` runs on requestAnimationFrame: it accumulates
  `dt × days-per-second`, calls `tick()` while work stays under 40 ms per frame, then redraws.
- After each tick, `afterTick()` turns new notifications into toasts, auto-pauses for pending decisions or war, and
  triggers autosave. The DOM is refreshed at most 4 times per second.
- Screens are registered in `screens/index.js` as `{ title, render(app, arg), headerExtra? }` and are re-rendered from state.
- `MapView` bakes terrain into an offscreen canvas once, caches an overlay keyed by a signature of the map mode and
  ownership, and draws borders, labels, markers and armies. Foreign armies are shown only if visible to the player.

### Localisation (1.4.2)
`src/i18n/i18n.js` translates at the DOM level: a MutationObserver looks up every text node and the tip, title and placeholder attributes. English is the key; `src/i18n/sr/*.js` hold the hand-written Cyrillic dictionary, Latin is transliterated from it. Lookups try exact text, then numbers as `{0}` templates, then regex templates whose captured parts are translated recursively (pure separators like `{0} · {1}` only count when a part translates). `data-no-i18n` skips a subtree. Composed strings (research effect lines) translate their pieces with `t()` in code. Since 1.4.6.4 every matching template competes and the one that leaves the least English wins (template words + translated letters in its parts; ties go to bigger pieces); a part glued to a word or another part may be empty; lists split on newline, ` · `, `; ` and `, ` are translated item by item; "Name 3", "Label:", a trailing ".", symbol or "(note)" and lower-cased chronicle text are handled. `tests/i18n.test.js` fails on any player-facing string in `src/` without Serbian (scanner: `tools/i18n-scan.mjs`, report: `node tools/i18n-strings.mjs --missing`); `tools/i18n-browser-sweep.mjs` plays the game in Serbian and lists anything still shown in English.

### Province management (1.4.2)
`src/territory/autonomy.js` runs every province except the capital and crown lands (`p.direct`) by policy: focus, a gold investment slider into the province purse, tax band. `src/territory/crown.js` handles Crown Lands; `src/culture/ranks.js` realm ranks; `src/dynasty/kin.js` kinship and rivals.

## Saves

`serialize(state)` → `{ format: 'imperium-save', version, checksum: hash(body), body: JSON }`. `deserialize` checks the
format and checksum, runs migrations from the stored version to `SAVE_VERSION`, then runs `validate()` (ownership and
reference integrity). In the browser the text is gzip-compressed with CompressionStream and stored in IndexedDB. The
write goes first to a temporary key and then to the slot in a second transaction.

## Performance

Medium world with 41 realms in Node 22: about 3 ms per simulated day in year 1, 4.3 ms average by year 10 and 11 ms
average by year 20. Main costs are the AI, armies and sieges. A full 20-year campaign takes about 80 s headless. World
generation takes 100–350 ms. See `SIMULATION_REPORT.md`.

## Extending

- Balance: edit `src/data/*.js` and the constant blocks `ECON` (economy.js), `COMBAT` (combat.js) and `MARKET` (market.js).
- New building, unit or technology: add a row to its table. Effects that use existing modifier keys work immediately.
- New event: add an entry to `EVENTS` with `cond`, `weight`, `cooldown`, `text` and `options`.
- New save field: bump `SAVE_VERSION` and add a migration to `MIGRATIONS`.
