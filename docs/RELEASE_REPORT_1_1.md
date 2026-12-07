# IMPERIUM 1.1 Release Report

Released 2026-12-07 as `imperium-1.1.zip` (git tag `v1.1`, branch `patch-1.1`). v1.0.1 saves still load.

## How to run

1. Unzip `imperium-1.1.zip`.
2. In the `imperium` folder run `node tools/serve.js 8080` (Node 18 or newer; no install needed, no internet needed).
3. Open http://localhost:8080 in Chrome, Edge or Firefox.

Tests: `npm test` (104 tests). Browser smoke test: `node tools/browser-test.mjs http://localhost:8080` (needs Playwright and Chrome).

## What's in 1.1

- **World:** 1-5 continents with random islands, drainage rivers, latitude climate (cold north, hot south), Extreme size (2x Large), seasons, fog of war.
- **Economy:** nobles and peasants, logistic growth, workforce sliders per province, monthly gold expenses, corruption, food spoilage, hurry construction, research with diminishing returns, starting government choice, Commonwealth endgame government.
- **Level cap:** every building stops at 10, capital buildings at 11 (+2 prestige). Buildings that used to reach 15-25 now give more per level, so a fully built province is as strong as before.
- **Century pacing:** gunpowder aimed at about year 100; trade agreements give diminishing returns.
- **Military:** real-time tactical battles and castle sieges (Auto-resolve or Manual prompt), generals with bodyguards, camps and ammunition, surround and surrender, prisoners, late gunpowder troops from the Arsenal, army caps, free building garrisons, illustrated unit cards.
- **Navies:** three ship types, admirals and flagships, embark and land anywhere on a coast, manual or auto naval battles with wind, AI navies and sea invasions.
- **Interface:** flag designer, hub navigation, top bar with trends and breakdowns, right-click map menu, minimap, search, settlement scene (double-click a province).

Full list: `CHANGELOG.md`.

## Verified vs partial

**Verified** by 104 unit tests, the browser test (0 console errors, save/load round trip) and the scripted battle test: everything listed above, including the v1.0.1 save fixture migrating through save versions 2, 3 and 4.

**Partial:**
- The last balance changes (trade diminishing returns, gunpowder at 800,000 points, the level cap) are tested but **not measured by simulation**, because sims were halted. The single 50-year run in 1.2 will measure them.
- AI fog of war: the AI judges armies by what it sees and spies, but still knows province owners and terrain for pathing.
- Balance is judged from simulations and scripted play, not human play-testing.

Details: `IMPLEMENTATION_STATUS.md`.

## Simulation findings

From 3 complete 50-year runs and 5 partial runs, all on code from before the last fixes (`docs/SIM_REPORT_1_1.md`):
- Stable: 0 invariant violations, save/load identical, about 14 ms per game day at year 50.
- Gold hoarding (about 170 months of income at year 50) came from trade; fixed with diminishing returns (a 30-year check after the fix showed about 9.5 months).
- Gunpowder came at years 17-19; fixed. Estimate with the new cost: first realm around year 70-110 (not measured).
- Navies are active: 364-462 naval battles and 45-89 sea invasions per run.
- Happiness and stability sit inside the target band; conquerors still end smallest.

## Known issues

- Last balance changes not measured by simulation (see above).
- Food trades just above the price floor.
- Conqueror realms end smallest; merchants and diplomats largest.
- The AI uses auto-resolve, never the tactical map, and does not blockade ports.

Full list: `KNOWN_ISSUES.md`.

## What's next

1.2 Faith & Culture, starting with a developer mode for analysis, then one 50-year simulation, its own zip and report. Work stops after 1.2 until Rajko says go. All approved future features are in `docs/FEATURES_PLANNED.md`.
