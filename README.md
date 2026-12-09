# IMPERIUM

An original, single-player, browser-based medieval grand strategy game. You rule one realm on a procedurally generated
continent shared with 30–50 independently simulated AI kingdoms, each with its own personality, economy, armies,
dynasty and memory. The game runs entirely offline in the browser. It has no server, no accounts and no network calls.
Sound effects and ambience (no music, no voices) are synthesized by the game itself; volumes are in Options > Sound.

IMPERIUM is inspired by the systems of browser strategy games such as Imperia Online. It copies no names, art, text,
branding or assets from them. See `ORIGINAL_GAME_RESEARCH.md` for the mechanics studied and `FEATURE_PARITY_MATRIX.md`
for how each one was adapted.

## Play

Requirements: Node.js 18 or newer (only to serve the files), and a modern desktop browser (Chrome, Edge, Firefox or Safari).

```sh
node tools/serve.js          # serves on http://localhost:8080 (or: npm start)
node tools/serve.js 9000     # another port
```

Open the address in a browser. Any static file server works too; ES modules do not load from `file://`.
There is no build step and there are no runtime dependencies.

From the main menu choose **New Campaign**. Pick a seed, world size, world type, number of AI kingdoms (10–60;
the design target is 30–50), difficulty and victory conditions, then **Begin the Campaign**. The in-game
**How to Play** screen (H) explains the systems.

### Controls

| Input | Action |
|---|---|
| Space | Pause / resume |
| 1–4 | Speed: 1, 3, 8 or 20 days per second |
| Left-click | Select a province, army or fleet |
| Right-click | Move the selected army or fleet (armies attack hostile targets); with nothing selected, open the province menu |
| Double-click | View the province's settlement |
| Drag / wheel | Pan / zoom the map |
| K E B R M D T Y L H | Kingdom, Economy, Build, Research, Military, Diplomacy, Trade, dYnasty, Log, Help |
| Esc | Close the open screen, or cancel move mode |

## Saves

- **Autosave** every 6 in-game months (configurable in Settings) into three rotating slots.
- **Manual saves** in unlimited named slots (Save / Load screen).
- Saves are stored in the browser's IndexedDB, gzip-compressed, wrapped with a format tag, version number and checksum.
  Writes go to a temporary key first and are then committed, so a failed save never destroys an earlier one.
- **Export / Import** writes or reads a plain JSON file, so you can move campaigns between computers.
- Older save versions are upgraded through the migration table in `src/persistence/save.js`; corrupted files are rejected
  with a clear message.

## Develop and test

```sh
npm test                                         # 97 unit and integration tests (node --test)
node tools/simulate.js --years 20 --seed demo    # headless campaign with invariant checks (npm run sim -- ...)
node tools/simulate.js --years 5 --mode passive  # player realm that does nothing
node tools/simulate.js --years 5 --mode auto     # player realm run by the AI
node tools/simulate.js --years 50 --seed x --preset rich --continents 3 --checkpoint 5 --chunk-years 10   # long run in resumable chunks
node tools/dethash.mjs "$PWD"                     # numeric state hash of 3 fixed worlds (compare before/after a refactor)
node tools/battle-test.mjs http://localhost:8123 # headless Chrome test of manual land and sea battles
node tools/serve.js 8123 & node tools/browser-test.mjs http://localhost:8123   # headless Chrome UI test (needs Playwright)
```

`tools/browser-test.mjs` needs Playwright and Chrome, which are developer tools only. Set `PLAYWRIGHT_PATH` and
`CHROME` if they are not at the default locations. Screenshots go to `tools/shots/`.

## Documentation

| File | Contents |
|---|---|
| `GAME_DESIGN_DOCUMENT.md` | Rules and formulas of every system |
| `TECHNICAL_ARCHITECTURE.md` | Code layout, tick model, data model, performance |
| `ORIGINAL_GAME_RESEARCH.md` | Mechanics of the inspiration game, with sources and confidence tags |
| `FEATURE_PARITY_MATRIX.md` | Each researched mechanic and how IMPERIUM implements it |
| `IMPLEMENTATION_STATUS.md` | Verified, partial, deferred and missing features |
| `TESTING_REPORT.md` | What was tested and the results |
| `SIMULATION_REPORT.md` | 1, 5, 10 and 20-year simulations and the balance changes they drove |
| `KNOWN_ISSUES.md` | Open problems and limitations |
| `DECISION_LOG.md` | Design and technical decisions with reasons |
| `CHANGELOG.md` | What changed in each version |
| `docs/INTEGRATION_1_1.md` | 1.1 integration pass: how the new systems interact, conflicts found and fixed |
| `docs/SIM_REPORT_1_1.md` | 1.1 simulation findings (3 complete 50-year runs plus partial runs; sims were halted) |
| `docs/FEATURES_PLANNED.md` | Every approved feature not built yet, by release |
| `DEVELOPMENT_LOG.md`, `DEVELOPMENT_ROADMAP.md` | History and next steps (1.2, 1.3, 1.4 plans) |
| `FINAL_REPORT.md` | Final implementation report |
