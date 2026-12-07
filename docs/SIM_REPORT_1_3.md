# IMPERIUM 1.3 Simulation Report

One 50-year run on the final 1.3 build (new calendar included), **single seed** ("r12"), Large world, balanced preset, 40 AI realms, observer mode. The same seed as the 1.2 run, but the world differs from year 0 because start fairness changes some starting land. One seed is one sample: treat the numbers as indications. Digest: `docs/sim-results/1.3/sim-r12-observer-50y.digest.md`.

An earlier full run on the 30-day calendar (before the calendar change) is kept in `test-output/sim13-pre-calendar` only as a reference; it led to one tuning change (legitimacy regression 5% -> 8%, D-066).

## Health
- Completed 50 years. Save/load gives an identical state. 47 ms per game day at year 50 (1.2: 30). More realms are alive (62 against 51), mostly from noble and peasant revolts, and each carries houses and characters.
- 3 invariant flags: one realm had 4 field armies with a cap of 2 (day 6870), and two tiny provinces had more nobles than people for a moment (rounding at population 48). 107 checks found an army over its size cap (1.2: 10). Neither is traced yet.
- **Bug found and fixed after the run:** a ruined realm (March of Krasraov) sank to -22 million gold. With rioting provinces and no income, the maintenance of its big buildings kept piling up as debt. Now a realm deep in debt stops paying maintenance and its costliest building loses one level a month instead. Covered by a unit test, not by a rerun (one run per update).

## Findings
- **Nobles work as a pressure, not a crisis.** At year 50: median 5 houses per realm, median house loyalty 56, median legitimacy 65. 106 houses loyal, 11 disloyal. 2 noble revolts in 50 years. The AI took 329 provinces under direct rule and every realm pays a Royal Court. All realms kept primogeniture (the AI never changes the law).
- **Legitimacy:** 65 median at the end (the pre-calendar run, with the weaker regression, sat at 89).
- **Gold hoarding is much lower:** median treasury 38 months of income at year 50 (1.2: 91; 1.1: about 172). The 1.2.1 sinks (building costs, upkeep, festivals) and the 1.3 Royal Court spend it. It still rises after year 30.
- **Stability 64, happiness 67** at year 50, inside the 55-70 target for happiness (1.2: 76 / 71).
- **Gunpowder target met:** nobody reached Gunpowder 1; the leader is 62% of the way (others 37-46%), which points to year 80-100.
- **Growth** levels off near 24 million people around year 25, as in 1.2.
- **Personalities:** diplomats remain the largest (17 provinces on average), conquerors the weakest (3 alive, 4 provinces).
- **Faith:** 13 holy wars, 1 founded faith, 42,000 Holy Order Knights, median piety 66,000 (piety is still plentiful).

## Not measured
- Player-facing noble play (demands, gifts, exile) is tested by unit and browser tests only; the observer run has no player.
- The debt-decay fix above.
