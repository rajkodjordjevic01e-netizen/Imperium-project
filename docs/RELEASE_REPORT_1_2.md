# IMPERIUM 1.2 Faith & Culture: Release Report

Released 2026-12-07 as `imperium-1.2.zip` (git tag `v1.2`, branch `patch-1.2`). Saves from 1.0, 1.1 and earlier load (save version 6).

## How to run
Unzip, then in the `imperium` folder run `node tools/serve.js 8080` and open http://localhost:8080. Tests: `npm test` (124). Browser test: `node tools/browser-test.mjs http://localhost:8080`.

## What's in 1.2
- **Developer mode:** `tools/dev.js` query CLI, modifier traces, AI why-log, yearly snapshots and digests, invariant checks; in game Ctrl+Shift+D.
- **Culture:** five geography-based groups (Imperial, Highland, Maritime, Northern, Southern) with 11 named cultures, bonuses, a foreign-culture penalty, assimilation, accepted cultures, relations flavour, setup pick and a culture map mode.
- **Faith:** faith identities, piety, clergy, conversion, three holy sites per faith, missionaries, holy wars, excommunication, tolerance and religious leagues (right-click menu and Government & faith screen).
- **Holy Order Knights** (paid in piety, faith bonus, white caparisons) and **player-founded faiths** (name, colour, 2 of 7 tenets, founding wars).
- **Seasonal visuals:** map tints per season and climate, frozen and muddy rivers, seasonal ground in settlement and battle scenes.

## Verified vs partial
- **Verified:** all of the above by 124 unit tests and the browser test (0 errors, screenshots of the faith screen, founding dialog and four seasons), plus one 50-year run (completes, deterministic save/load).
- **Partial:** faith balance over a long game is unmeasured (the run did not record piety or holy wars; recording is now added). Several spec readings are recorded in DECISION_LOG D-054 to D-056, notably piety action costs set in the thousands because temple income is large, and holy-war bonuses applying to all of a realm's battles during a holy war.

## Simulation (one seed, see docs/SIM_REPORT_1_2.md)
Gunpowder target met (nobody by year 50, leaders 34-43%). Gold hoarding remains: median treasury 91 months of income at year 50 (172 in 1.1), jumping once realms are built out. Growth stops around year 15. Happiness 71 and stability 76, slightly above target.

## Known issues
See KNOWN_ISSUES.md. Main open item: gold hoarding needs a decision (stronger corruption or new gold sinks).
