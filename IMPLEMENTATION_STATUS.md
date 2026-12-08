# Implementation Status

Last updated 2026-12-08 (1.4.4). Categories:

- **Verified:** implemented and checked by automated tests, the headless browser test or the long simulations (evidence column).
- **Partial:** works, but simplified or only lightly verified (reason given).
- **Deferred:** designed or planned, not built.
- **Not implemented:** not started.

## Verified

### 1.4.4 economy 2 "Land, Labour, Market" (2026-12-08)
- Replaces the 1.4.3 land ceiling, job tiers and Land Works. Smooth per-province output curves (rate x crowd x (1 - e^(-n/crowd))), food-driven population with no cap, automatic realm market (realm prices, monthly sell/buy, duty), tax on output value, building prices following world materials, realm-wide AI food plan, save v12 migration. Evidence: `tests/v144.test.js`, `economy.test.js`, one 100-year run (docs/sim-results/1.4.4), browser test.

### 1.4.3 economy rework (2026-12-08, superseded by 1.4.4)
- Land carrying capacity, Land Works (5 levels), Houses 2,500 shelter, smooth growth; job tiers (100/60/25%); realm prices and trade value; AI land/worker/upkeep-budget logic; Gunpowder AI rule; paid garrison desertion in debt/famine; per-day character and house index. Save v11. Tests in tests/v143.test.js; 50-year before/after in docs/RELEASE_REPORT_1_4_3.md.

| Feature | Evidence |
|---|---|
| Seeded procedural world (3 sizes, 5 presets), deterministic, fully connected | `world.test.js`; setup preview in browser test |
| 30–60 independently simulated AI realms | Simulations with 30, 40, 45 and 50 AI realms |
| Real-time clock with pause and 4 speeds; auto-pause on decisions and war | Browser test (240 days at top speed) |
| Economy: workers, jobs, production, taxes, food, storage, debt | `economy.test.js`; simulations (no negative stocks in 9 runs) |
| Population growth, housing, overcrowding, emigration, happiness breakdown | `economy.test.js`; UI tooltips in screenshots |
| Market: finite stock, dynamic prices, fees, transport cap, no round-trip exploit | `economy.test.js`; market screen in browser test |
| Construction: costs, times, queues, requirements, refunds | `construction_research.test.js`; build button in browser test |
| Research: two tracks, prerequisites, effects, queue | `construction_research.test.js` |
| Units, recruitment, training capacity, upkeep | `military.test.js` |
| Army movement, pathfinding, borders, split and merge | `military.test.js`; march order in browser test |
| Battles with zones, counters, terrain, forts, morale; battle reports | `military.test.js`; battle report in browser test |
| Sieges, capture, occupation, peace transfer | `military.test.js`; simulations (900+ sieges in 20 years) |
| Treaties, breaking consequences, alliances called to war | `diplomacy_ai.test.js` |
| Wars, war score, negotiated peace, truces | `diplomacy_ai.test.js`; simulations (41 of 53 wars ended in peace in `sim-d`) |
| Vassals and tribute, independence wars | `diplomacy_ai.test.js`; simulations (33 independence risings in `sim-d`) |
| Federations and coalitions | Simulations (15 federations, 16 coalitions in `sim-d`; 86 coalitions in `sim-i`) |
| AI: independent building, research, recruitment, diplomacy; personalities differ | `diplomacy_ai.test.js`; per-personality outcomes in simulations |
| Explainable AI acceptance | `diplomacy_ai.test.js`; "likely/unlikely ⓘ" reasons on the realm page |
| Rebellions creating new realms | Simulations (2 in `sim-d`, 10 in `sim-i`, rebel realms created) |
| Realms falling, capitals relocating | Simulations (15 falls, 46 capital moves in `sim-d`) |
| Dynasty: births, deaths, marriages, successions | Simulations (6 successions, 31 marriages in `sim-d`); dynasty screen in browser test |
| Government reforms | Simulations (54 reforms in `sim-d`) |
| Barbarian camps and raids; free cities and annexation | Simulations (164 barbarian entries, 74 annexations in `sim-d`) |
| Colonisation | Simulations (125 colonies in `sim-d`) |
| Events with choices for player and AI | Decision dialog in browser test; 1,113 events in `sim-d` |
| Save/load: versioning, checksum, migration, validation, determinism | `persistence.test.js`; IndexedDB round trip in browser test; determinism check in all 9 simulations |
| Autosave (3 rotating slots), manual slots, export/import | Autosave toasts in browser test; save screen screenshot |
| World chronicle, notifications, event log | Screens in browser test |
| Rankings and victory tracking | Rankings screen; victory progress bars on the Kingdom screen |
| Map with 9 modes, borders, labels, army markers, occupation stripes | Screenshots of 6 modes |
| All 21 management screens render without errors | Browser test |
| No audio, no network, no external assets | Code review: no audio APIs, no fetch or XHR, no external URLs |

## Added in 1.1: verified

| Feature | How it was verified |
|---|---|
| Continents, islands, rivers, latitude climate, Extreme size | World-generation unit tests; map screenshots |
| Strata, growth rework, workforce sliders, monthly expenses, corruption, spoilage | Economy unit tests (economy2); 50-year runs on earlier code |
| Building level cap 10 (capital 11) with save conversion | Level-cap unit tests (requirements, conversion, queue refunds, level 11 prestige); browser test |
| Tactical battles, castle sieges, generals, camps, prisoners, gunpowder units | Military unit tests; scripted battle test (`tools/battle-test.mjs`) |
| Fleets, naval battles with wind, AI navies, sea invasions | Unit tests; 364-462 naval battles and 45-89 invasions per 50-year run |
| Seasons, fog of war, minimap, search, hubs, top bar, context menu, settlement scene, flags, unit cards | Browser test screenshots, 0 console errors |
| v1.0.1 saves load | Real v1.0.1 save fixture in the tests, migrated through versions 2, 3 and 4 |
| 1.2 Developer mode: query CLI, modifier traces, AI why-log, snapshots, digests, invariants, in-game panel | `devtools.test.js`; browser test (Ctrl+Shift+D) |
| 1.2 Culture groups, assimilation, accepted cultures, culture map mode | `culture.test.js`; browser test |
| 1.2 Faith: identities, piety, clergy, conversion, holy sites, holy war, excommunication, tolerance, leagues | `faith.test.js`; browser test (Government & faith screen) |
| 1.2 Holy Order Knights (piety cost, cap, faith bonus) and player-founded faiths | `faith.test.js`; browser test (founding dialog) |
| 1.3 Noble houses: loyalty formula, council, gifts, titles, marriages, prison, exile, demands, conspiracies | `nobles.test.js`; browser test (Noble houses screen, demand dialog); 50-year run (see `docs/SIM_REPORT_1_3.md`) |
| 1.3 Barons: crown share, purse building, focus, direct rule slots, levies, admin budget | `nobles.test.js`; browser test (baron province panel) |
| 1.3 Legitimacy, succession laws, Royal Court, Commonwealth rework, Realm Ledger | `nobles.test.js`; browser test (Realm ledger) |
| 1.3 Building reworks (Guildhall guilds, Warehouse, Town Hall) and start fairness | `nobles.test.js`, `economy2.test.js` |
| 1.4 Honour, threat, casus belli, coalitions, Great Power status | `diplomacy14.test.js`, `diplomacy_ai.test.js`; 50-year run (`docs/SIM_REPORT_1_4.md`) |
| 1.4 Great Power actions, prestige spending, envoys | `diplomacy14.test.js`; browser test (right-click as a Great Power) |
| 1.4 Vassal types, liberty, integration; federation council, vault, army | unit tests in `diplomacy14.test.js` and smoke runs; 50-year run |
| 1.4 Spy networks, spymaster, network missions, counter-espionage | `diplomacy14.test.js`; 50-year run |
| 1.4 Private wars, King's Peace, usurper risk | `diplomacy14.test.js`; 50-year run |
| 1.4 Tribes, Retinue cap, camp migration | `diplomacy14.test.js`, `compat_v1.test.js` (old saves); browser test (tribe menu) |
| 1.4 Diplomatic map mode, Shift+1-0 hotkeys, right-click actions, CB choice | browser test (`39e`-`39h` screenshots) |
| 1.2 Seasonal visuals (map, rivers, settlement and battle ground) | `faith.test.js` (tint tables); browser screenshots per season |

| 1.4.2 Realm ranks, native titles, coronations | `ranks.test.js`; 50-year run (rank coronations by the AI) |
| 1.4.2 Gender law, character persistence, kinship, Rival | `characters142.test.js`; 50-year run (no character from nothing) |
| 1.4.2 Autonomous provinces, investment slider, recruiting from chosen provinces, Crown Lands | `nobles.test.js`, `v142.test.js`; browser test; 50-year run |
| 1.4.2 Research slowdown, staged requirements, research screen, pause on completion | `v142.test.js`; 50-year run (tree share by year); browser screenshots |
| 1.4.2 Serbian (Cyrillic, Latin) translation | `v142.test.js`; browser test (language switch screenshots); coverage via `tools/i18n-strings.mjs` |

## Partial

| Feature | What is missing or simplified |
|---|---|
| Last 1.1 balance changes | Trade diminishing returns, gunpowder at 800,000 points and the level cap are covered by tests but were not measured by simulation, because Rajko halted the sims. See `docs/SIM_REPORT_1_1.md`. |
| AI fog of war | The AI judges armies from its own vision, spy reports and rumour, but still knows every province's owner and terrain for pathing. |
| Victory conditions | Tracked and shown; no simulation reached a victory (they are hard by design). |
| Player experience and balance | Judged from simulations and scripted sessions, not human play-testing. See `KNOWN_ISSUES.md`. |
| Accessibility | Keyboard shortcuts and tooltips; no screen-reader labels or high-contrast theme. |
| 1.2 faith balance over a long game | Measured by the single 50-year run only (one seed). Holy-war bonuses apply to all battles while a realm fights a holy war, not only against the other faith (D-054). |

| 1.4 Great Power contests | AI Great Powers contest automatically; the player cannot contest a rival's action by hand. |
| 1.4 Private wars | Fought in the background (no map armies); "killed or jilted member" grudge (+30) not wired. |
| 1.4 Poison wells | Until plague exists (1.7): population, unrest, happiness and food losses only. |
| 1.4.2 Translation | Every screen and game message is in the dictionary (about 2,700 phrases). Names of generated people, places and realms stay as generated; dev panel and settlement debug text stay English. Translations were written by Claude, not checked by a native speaker. |
| 1.4 Vassal and federation orders | In the right-click menu only; the Vassals screen still shows the 1.3 layout. |

## Deferred

All approved but unbuilt features are listed by release in `docs/FEATURES_PLANNED.md`. Rajko rejected a tutorial and advisor alerts; the help screen explains the systems.

## Not implemented (out of scope)

Multiplayer, accounts, monetisation, audio (excluded by the specification), mobile layout.
