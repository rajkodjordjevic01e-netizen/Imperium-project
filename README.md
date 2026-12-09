# IMPERIUM

An original, single-player, browser-based medieval grand strategy game. You rule one realm on a procedurally generated
continent shared with 30 to 50 independently simulated AI kingdoms, each with its own personality, economy, armies,
dynasty, noble houses, faith, culture and memory. The game starts in the year 879 and is built for long campaigns
of a century or more. It runs entirely offline in the browser: no server, no accounts, no network calls.
Sound effects and ambience (no music, no voices) are synthesized by the game itself. The interface is in English,
Serbian Cyrillic and Serbian Latin.

IMPERIUM is inspired by the systems of browser strategy games such as Imperia Online. It copies no names, art, text,
branding or assets from them. See `ORIGINAL_GAME_RESEARCH.md` for the mechanics studied and `FEATURE_PARITY_MATRIX.md`
for how each one was adapted. It is a personal project for one player and is not published anywhere.

**Current release: 1.4.7 "The Peace Table" (2026-12-09).** Plain JavaScript ES modules, zero runtime dependencies,
Canvas map and DOM interface; the simulation core runs both in Node and in the browser.

Quick start:

```sh
node tools/serve.js 8080   # then open http://localhost:8080
npm test                   # run the test suite
```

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
npm test                                         # 242 unit and integration tests (node --test)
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


## Repository layout

| Ref | What it is |
|---|---|
| `main` (default) | The latest release, 1.4.7, plus this README and the `.gitignore` |
| `patch-1.4.7` | 1.4.7 exactly as released (tag `v1.4.7`) |
| `patch-1.1` ... `patch-1.4.6.6` | The working branch of each release; most also carry the matching `vX.Y.Z` tag |
| `patch-1.4.6.1-ui`, `patch-1.4.6.2` | UI pass and sound releases, built in parallel and merged later |
| `master` | The original v1.0 line (v1.0 and v1.0.1) |
| `port-2.0` | The Godot 4 C# rebuild (2.0), pushed separately when ready |

Release zips and long simulation journals are kept outside the repository.

Every release commit is on GitHub. The release tags exist in the local repository; until they are pushed, these are the commits each release was built from:

`v1.0` `d13e0a9` · `v1.0.1` `245cd0a` · `v1.1` `aadf4e4` · `v1.2` `64dbef1` · `v1.2.1` `7aec50a` · `v1.3` `1850233` · `v1.3.1` `f63be00` · `v1.4` `780ae93` · `v1.4.1` `a0e56e2` · `v1.4.2` `5b8facc` · `v1.4.3` `a410ee0` · `v1.4.4` `4ecbad4` · `v1.4.5` `22bb3d0` · `v1.4.5.1` `dafd27f` · `v1.4.5.2` `c0b0558` · `v1.4.5.3` `56c9ad9` · `v1.4.6` `9c9e876` · `v1.4.6.1` `542d270` · `v1.4.6.2` `b4683c3` · `v1.4.6.4` `5ea15d7` · `v1.4.6.3` `6861f2e` · `v1.4.6.5` `8531acd` · `v1.4.6.6` `d4615ff` · `v1.4.7` `f1c802f`

## Project history

The whole game was designed by Rajko and built by Claude in under four days, one version at a time. Rajko designed
the mechanics in conversation, usually as tables with concrete numbers, approved each design before any code was
written, and decided after every release what came next. Each release shipped with a changelog entry, a release
report, numbered entries in `DECISION_LOG.md` and, from 1.2 on, one long headless simulation (50 to 150 game years)
whose findings drove the next step. Dates are UTC.

### Timeline

| Date | Version | What it brought |
|---|---|---|
| 2026-12-06 | **1.0** | First complete game in one day: world generation, economy, military, diplomacy, AI kingdoms, dynasty, events; browser UI with 21 screens; saves; 34 then 97 tests; full documentation set |
| 2026-12-06 | 1.0.1 | Fix: confirm and prompt dialogs always resolved as Cancel |
| 2026-12-07 | **1.1** | Large content update: continents, islands, rivers, latitude climate, seasons, fog of war, Extreme world size; nobles and peasants, workforce sliders, monthly expenses; real-time tactical land and sea battles with illustrated unit cards and generals; fleets and naval wind; sieges with castle battles; late gunpowder; settlement scene; minimap; building cap level 10 (capital 11) |
| 2026-12-07 | **1.2** Faith & Culture | Developer mode (inspector, AI decision log, snapshots); five culture groups; faiths with piety, clergy, conversion, holy sites, holy wars, Holy Order Knights and player-founded faiths; seasonal map visuals |
| 2026-12-07 | 1.2.1 | Gold sinks against hoarding: +10% building gold cost, 2% monthly building upkeep, festivals |
| 2026-12-07 | **1.3** Nobles & Realm | 4 to 8 noble houses per realm with council, demands and conspiracies; barons; active legitimacy; succession laws; Royal Court; Realm Ledger; real calendar from 879 |
| 2026-12-07 | 1.3.1 | Rebel armies obey army caps; garrison levies moved, not copied |
| 2026-12-07 | **1.4** Diplomacy & Intrigue | Honour and casus belli, Great Powers and prestige, vassals and federations, espionage networks, private wars between houses, landless frontier tribes |
| 2026-12-07 | 1.4.1 | Balance: coalitions, tribe raids; honour collapse fixed |
| 2026-12-07 | **1.4.2** | AI overhaul, rank-based realm names and titles with coronations, original culture names and the Drevan group, Serbian translation, autonomous provinces and Crown Lands, slower research, character persistence rules |
| 2026-12-08 | **1.4.3** | Structural economy rework: land carrying capacity, job tiers, realm prices |
| 2026-12-08 | **1.4.4** Economy 2 "Land, Labour, Market" | The 1.4.3 economy scrapped and rebuilt from nature: smooth diminishing returns, food sets population, automatic per-realm market, tax on value |
| 2026-12-08 | **1.4.5** AI 2 "Ruler and Council" | The whole AI replaced: action registry, perception without cheating, memory, aims, a six-minister council, plans with deadlines; difficulty changes only how well it thinks |
| 2026-12-08 | 1.4.5.1 | AI's rest after each war removed: 49 wars in 100 years became 358 |
| 2026-12-08 | 1.4.5.2 Run Journal | Tooling: every long run records parameters, 80 metrics, health checks and a one-page report, comparable run to run |
| 2026-12-08 | **1.4.5.3** Money from silver | Gold is no longer printed: coin comes from silver mines and outside trade and circulates. Hoarding fixed, but rebellions and slowdown got worse |
| 2026-12-09 | **1.4.6** AI 3 "The Reckoner" | The AI nuked and rebuilt again: every option priced in crowns by the game's own formulas; new treaty limits (one rival, 3 allies, 1 federation, 3 pacts); allies never betrayed out of the blue |
| 2026-12-09 | 1.4.6.1 | UI pass: no more wiped input, regrouped top bar, right-click menu v2, province panel, Federation screen, blue-vs-red battles |
| 2026-12-09 | 1.4.6.2 | Sound: 54 synthesized effects and location-based ambience, volume sliders |
| 2026-12-09 | 1.4.6.3 | The AI manages happiness and buys food in time; tribes scale with world size |
| 2026-12-09 | 1.4.6.4 | Serbian for every string since 1.4.5.3; a test now fails on any string without Serbian |
| 2026-12-09 | 1.4.6.5 | 1.4.6.3 and 1.4.6.4 merged into one build |
| 2026-12-09 | 1.4.6.6 | The AI plans wars with their real costs; rebellions over 150 years 468 to 209, twice as fast |
| 2026-12-09 | **1.4.7** The Peace Table | Peace deals combine many terms up to the war score; federations reworked (founding, council votes, 11-level vault, dues, withdrawals, federation wars); every realm chooses its own rival |

Full details for every version: `CHANGELOG.md` and `docs/RELEASE_REPORT_*.md`.

### How the development went

- **Day 1 (2026-12-06):** Rajko asked for a browser grand strategy game inspired by Imperia Online with 30 to 50 AI
  kingdoms. Version 1.0 was built, tested and documented the same day. Rajko then laid out the 1.1 scope in long
  design conversations: population strata, workforce, battles, fleets, climate, seasons.
- **Day 2 (2026-12-07):** the scope grew fast, so Rajko approved splitting it and building "one step at a time":
  1.2 Faith & Culture, 1.3 Nobles & Realm, 1.4 Diplomacy & Intrigue, with 1.5 Warfare, 1.6 Seas & Trade and
  1.7 World & Endgame planned. Versions 1.1 to 1.4.2 all shipped that day, most validated by a 50-year
  simulation (1.4.2 by two 100-year runs). Rajko ordered a stop and restart of the simulations, set the one-long-run-per-release rule, and added
  rules on character persistence, translation and culture.
- **Day 3 (2026-12-08): the economy and the AI.** Long runs showed gold hoarding, goods piling up and a world that
  was too calm. Rajko rejected quick fixes (more sinks and upkeep) and had the economy rebuilt twice, first with
  land and job tiers (1.4.3), then from scratch as "Land, Labour, Market" (1.4.4). He then had the AI replaced
  entirely (1.4.5), removed its post-war rest, added the Run Journal to judge long runs objectively, and made money
  come only from silver (1.4.5.3). The planned 3D visual update was dropped for good that night.
- **Day 4 (2026-12-09): the Reckoner and diplomacy.** Rajko had the whole AI nuked and rebuilt a second time as a
  utility AI that prices every option (1.4.6). The UI pass, sound and the full Serbian translation shipped in
  parallel threads and were merged. Rebellions were traced to war weariness the AI did not expect and halved
  (1.4.6.6). 1.4.7 added the peace table and the federation rework. Its 150-year run showed a much more warlike
  world running at 271 ms per game day late on, so Rajko made speed the priority and approved a full rebuild of the
  game in Godot 4 C# as 2.0, with the JavaScript game frozen at 1.4.7 as its reference.

### Rules Rajko set along the way

- Every mechanic is designed in conversation with concrete numbers and approved before it is built; a design
  document and a short summary come first for each version.
- One version at a time; after each release, wait for his go. One long simulation per release, no short runs.
- Fix causes structurally. No superficial limiters, no forced drama: a stable realm should be happy.
- The AI is not careful: it fights for its interests and exploits the mechanics, but it respects long friendships
  and never betrays allies or pact partners out of the blue. Difficulty changes only how well it thinks, never
  bonuses.
- Persistence: every character and family exists from world creation; later ones are only born to existing parents.
- Every realm has exactly one rival, which it chooses; treaty limits keep diplomacy readable.
- The right-click menu is the main action surface; every new system adds its actions there.
- Every player-facing string has Serbian; the test suite enforces it.
- First gunpowder around year 100 or later. No music. No 3D. Personal use only.

## Roadmap

1. **2.0: Godot 4 C# port (in progress).** A complete rebuild, not a wrapper, with save import from 1.4.7, a
   parity harness against the JavaScript game, and a speed target of 20 ms per game day at year 150. Branch
   `port-2.0`. Then 2.0.1 fixes the 1.4.7 heat (too many wars and rebellions).
2. **1.4.8-era work, carried into the new engine:** cleanup release, then the government rework (a defining
   mechanic for each government type).
3. **Approved for later:** banking (Bank building, realm-to-realm loans), wood and iron scarcity milestones in
   existing techs, the Jade Coast culture group and faith.
4. **1.5 Warfare:** veterancy, equipment tiers, chance-based melee, larger battlefields, supply wagons, mercenaries
   (including elephant riders), one unique unit per culture group, armour-piercing crossbows.
5. **1.6 Seas & Trade:** physical land trade routes and embargoes, pirates, galleons, boarding.
6. **1.7 World & Endgame:** plague, wonders, crises (Nomad Horde from the tribes, Great Famine, Usurper), map layers,
   victory screen.

The full list of approved, unbuilt features is in `DEVELOPMENT_ROADMAP.md` and `docs/FEATURES_PLANNED.md`.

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
