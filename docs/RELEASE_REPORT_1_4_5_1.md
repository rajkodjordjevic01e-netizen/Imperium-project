# IMPERIUM 1.4.5.1 release report: no rest after war

Date: 2026-12-08. Branch `patch-1.4.5.1` (from v1.4.5), tag `v1.4.5.1`. Zip: `imperium-1.4.5.1.zip`. The 1.4.5 zip is untouched and stays the fallback. Decision D-124.

## What changed

- **The AI no longer rests after a war** (Rajko). The 3-8 year pause from D-120 is removed: a realm goes to war whenever it has an aim and the odds favour it.
- **What still decides a war:**
  - the conquest aim needs a 1.3x army edge;
  - a plan is dropped under 30% odds or at 1.5x its cost;
  - honourable rulers want a claim first;
  - a failed plan is not retried against the same realm for 10 years;
  - truces (5 years) can be broken, at the usual honour and legitimacy cost.
- Nothing else changed. Saves are the same (version 13). 200 tests pass.

## 100-year run (seed r12, Large, 40 AI, observer), against 1.4.5 and 1.4.4

| | 1.4.4 | 1.4.5 | 1.4.5.1 |
|---|---|---|---|
| Wars (all kinds) | 261 | 49 | 358 |
| Rebellions | 126 | 5 | 119 |
| AI wars declared (all with an aim) | 78 | 45 | 246 |
| Battles | | | 4,255 |
| Realms alive / ever existed | 63 / 170 | 43 / 49 | 40 / 163 |
| Largest realm (provinces) | | | 27 |
| Conquest goals achieved / failed | | 4 / 48 | 74 / 212 |
| Goals completed | | 63% | 42% |
| World population at year 100 | | 34.1M | 27.9M |
| Happiness (median, year 100) | | 100 | 91 |
| Median gold, months of income (year 100) | | 3.0M, 17 | 2.9M, 11 |
| Speed at year 100 | 21.7 ms/day | 21.2 ms/day | **32.7 ms/day** |
| Iron / wood at year 100 | | 5.49 / 2.8 | 5.6 / 2.8 (both at the cap) |
| Food lowest after year 70 | | 0.40 | 0.42 |
| Invariant violations / save-load deterministic | | 0 / yes | 0 / yes |

Wars per period: 99 by year 25, 251 by year 50, 336 by year 75, 358 by year 100. Most fighting is in the first 60 years; after that the map settles into ~40 larger realms.

## Verdict

- **The world is warlike again**, a little more than 1.4.4 (358 wars against 261), and conquest now succeeds: 74 conquest goals reached (1.4.5: 4). Many rebel realms rise and fall (163 ever existed).
- **Integrity holds:** 0 invariant violations, deterministic save/load, no debt, food healthy.
- **Speed fails the 1.4.5 target** (24 ms/day): 32.7 ms/day at year 100, worst day 216 ms. More armies and battles cost time; 1.4.2 was 44 ms/day.
- **Still open from 1.4.5:** iron and wood at the price cap late; gold piles up late.

## How to run

Unzip `imperium-1.4.5.1.zip`, run `node tools/serve.js 8080` in the `imperium` folder, open http://localhost:8080. Raw data: `docs/sim-results/1.4.5.1/`.
