# Simulation Report

All numbers in this report come from real runs of `tools/simulate.js` on 2026-12-06, after balance pass 2.
The raw per-year output of every run is in `docs/sim-results/*.json`. Nothing here is estimated or invented.

## Method

`tools/simulate.js` creates a campaign with the same code the browser uses and calls `tick()` once per in-game day.
Every 30 days it checks invariants:

- every resource of every realm is a finite number, and food, wood, stone and iron are never negative;
- every living realm owns its capital and at least one province, and dead realms own nothing;
- province ownership agrees in both directions (province → owner, owner → province list);
- no province has a negative or non-finite population or garrison;
- every army stands on a valid province, has non-negative unit counts and belongs to a living realm;
- no active war has a fallen participant.

At the end it serialises the state, loads it back, runs **both** copies for 60 more days and compares hashes of the
two states (save/load determinism). The run exits with an error if any check fails.

Modes: `observer` (all realms AI-controlled), `passive` (the player realm exists but never acts), `auto` (the player
realm is handed to the AI, as with the in-game "Let advisors run the realm" option).

## Results

All 9 runs finished with **0 invariant violations** and **identical states after save/load** (`true` in every row).

| Run | Years | Realms start → alive at end | World / difficulty / mode | Wars | Peace treaties | Battles | Rebellions | Successions | Federations founded | Coalitions | Annexations | Colonies | Gov. reforms | Realms fallen | Largest realm (provinces) | Median gold at end | Save size (KB, uncompressed) | Violations | Deterministic |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| sim-a | 1 | 41 → 41 | medium / normal / observer | 0 | 0 | 4 | 0 | 0 | 4 | 0 | 0 | 7 | 0 | 0 | 6 | 1,058 | 1653 | 0 | true |
| sim-b | 5 | 41 → 41 (incl. 2 rebel-born) | medium / normal / observer | 15 | 13 | 166 | 2 | 1 | 7 | 0 | 0 | 29 | 1 | 2 | 9 | 2,438 | 2183 | 0 | true |
| sim-c | 10 | 41 → 31 | medium / normal / observer | 39 | 29 | 694 | 0 | 2 | 12 | 0 | 68 | 92 | 28 | 10 | 23 | 18,518 | 2781 | 0 | true |
| sim-d | 20 | 41 → 28 (incl. 2 rebel-born) | medium / normal / observer | 53 | 41 | 1478 | 2 | 6 | 15 | 16 | 74 | 125 | 54 | 15 | 31 | 291,599 | 3390 | 0 | true |
| sim-e | 5 | 41 → 41 | medium / normal / passive | 12 | 11 | 129 | 0 | 1 | 3 | 0 | 9 | 31 | 3 | 0 | 9 | 3,055 | 2117 | 0 | true |
| sim-f | 5 | 41 → 41 | medium / normal / auto | 8 | 7 | 113 | 0 | 1 | 9 | 0 | 12 | 32 | 5 | 0 | 11 | 2,703 | 2180 | 0 | true |
| sim-g | 10 | 51 → 39 (incl. 1 rebel-born) | large / very_hard / observer | 46 | 30 | 1114 | 1 | 5 | 14 | 10 | 89 | 172 | 46 | 13 | 32 | 11,266 | 3942 | 0 | true |
| sim-h | 10 | 31 → 30 | small / easy / observer | 13 | 11 | 181 | 0 | 2 | 5 | 6 | 51 | 75 | 25 | 1 | 18 | 202,167 | 1829 | 0 | true |
| sim-i | 20 | 46 → 32 (incl. 10 rebel-born) | large / hard / observer | 83 | 59 | 1622 | 10 | 10 | 7 | 86 | 0 | 3 | 74 | 24 | 39 | 1,424,769 | 4136 | 0 | true |

Event counts are read from the world chronicle. The chronicle keeps all major entries but trims minor ones once it
exceeds 6,000 entries, so in the longest, largest runs (`sim-i`) counts of minor entry types such as colonies and
annexations are **undercounts**. Wars, peace treaties, rebellions, falls and successions are major entries and are exact.

### 20 years, medium world, 40 AI realms, normal difficulty (`sim-d`)

| Year | Realms alive | Population | Median income/day | Median gold | Soldiers | Active wars | Wars so far | Alliances | Vassals | Federations | Coalitions | Median provinces | Max provinces | Median stability | Wood price | Iron price |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 41 | 899,970 | 100.7 | 1,095 | 48,722 | 0 | 0 | 15 | 0 | 5 | 0 | 4 | 5 | 63 | 0.39 | 1.2 |
| 2 | 41 | 931,547 | 122.2 | 1,309 | 60,255 | 0 | 4 | 22 | 2 | 5 | 0 | 4 | 6 | 63 | 0.43 | 1.51 |
| 3 | 41 | 990,011 | 144.5 | 1,567 | 66,038 | 1 | 7 | 26 | 2 | 5 | 0 | 4 | 6 | 64 | 0.27 | 1.47 |
| 4 | 41 | 1,065,525 | 167.2 | 1,711 | 71,474 | 2 | 10 | 23 | 1 | 5 | 0 | 4 | 6 | 65 | 0.28 | 1.42 |
| 5 | 41 | 1,179,249 | 228.2 | 2,349 | 84,330 | 1 | 11 | 24 | 0 | 5 | 0 | 4 | 6 | 67 | 0.29 | 1.75 |
| 6 | 41 | 1,303,968 | 295.5 | 2,504 | 97,629 | 2 | 17 | 27 | 1 | 5 | 0 | 5 | 8 | 69 | 0.44 | 1.3 |
| 7 | 40 | 1,452,516 | 391.1 | 4,123 | 116,856 | 0 | 17 | 27 | 1 | 5 | 0 | 5 | 8 | 71 | 0.46 | 1.3 |
| 8 | 39 | 1,678,995 | 455.3 | 5,201 | 141,544 | 0 | 18 | 27 | 1 | 5 | 0 | 6 | 10 | 73 | 0.46 | 1.28 |
| 9 | 38 | 2,011,106 | 596.7 | 6,020 | 165,177 | 2 | 20 | 29 | 1 | 5 | 0 | 7 | 10 | 74 | 0.5 | 1.17 |
| 10 | 37 | 2,390,556 | 782.6 | 8,143 | 179,374 | 1 | 23 | 35 | 2 | 5 | 0 | 7 | 20 | 67 | 0.67 | 1.23 |
| 11 | 36 | 2,837,915 | 1057.1 | 10,374 | 197,270 | 2 | 25 | 46 | 3 | 6 | 0 | 8 | 22 | 69 | 0.69 | 0.92 |
| 12 | 33 | 3,330,392 | 1169.9 | 12,489 | 166,172 | 4 | 29 | 41 | 4 | 5 | 1 | 9 | 25 | 65 | 0.67 | 1.06 |
| 13 | 32 | 3,746,356 | 1689.6 | 21,747 | 182,861 | 3 | 34 | 47 | 6 | 5 | 1 | 9 | 28 | 70 | 0.64 | 0.76 |
| 14 | 30 | 4,353,549 | 1982 | 66,980 | 204,771 | 4 | 37 | 44 | 6 | 4 | 0 | 11 | 28 | 72 | 0.62 | 0.78 |
| 15 | 30 | 4,926,957 | 2150.2 | 69,842 | 213,234 | 4 | 41 | 49 | 4 | 4 | 0 | 11 | 28 | 75 | 0.61 | 0.59 |
| 16 | 30 | 5,535,609 | 2643.3 | 237,046 | 258,218 | 5 | 44 | 48 | 4 | 4 | 0 | 11 | 28 | 79 | 0.67 | 0.62 |
| 17 | 30 | 6,227,580 | 3014.1 | 274,075 | 285,466 | 6 | 46 | 48 | 4 | 4 | 0 | 11 | 28 | 80 | 0.64 | 0.43 |
| 18 | 29 | 6,894,439 | 3366.1 | 315,842 | 286,448 | 6 | 50 | 42 | 3 | 4 | 1 | 11 | 28 | 74 | 0.67 | 0.39 |
| 19 | 28 | 7,406,809 | 3856.3 | 356,462 | 317,788 | 5 | 51 | 36 | 3 | 4 | 1 | 12 | 31 | 73 | 0.7 | 0.45 |
| 20 | 28 | 8,158,338 | 3972.4 | 291,599 | 326,638 | 3 | 53 | 36 | 3 | 4 | 1 | 13 | 31 | 69 | 0.71 | 0.41 |

### 20 years, large world, 45 AI realms, hard difficulty (`sim-i`), every second year

| Year | Realms alive | Population | Median income/day | Median gold | Active wars | Wars so far | Max provinces | Median stability |
|---|---|---|---|---|---|---|---|---|
| 2 | 46 | 1,077,075 | 118.8 | 1,334 | 1 | 2 | 6 | 65 |
| 4 | 46 | 1,397,124 | 209.3 | 2,887 | 0 | 9 | 10 | 67 |
| 6 | 44 | 2,186,751 | 430.9 | 3,712 | 4 | 22 | 25 | 63 |
| 8 | 43 | 3,203,206 | 760.3 | 9,591 | 3 | 33 | 29 | 66 |
| 10 | 43 | 4,324,785 | 1246.2 | 183,374 | 1 | 36 | 30 | 78 |
| 12 | 40 | 5,766,148 | 1847 | 328,402 | 4 | 45 | 33 | 81 |
| 14 | 38 | 7,498,215 | 2452.1 | 516,583 | 6 | 57 | 32 | 74 |
| 16 | 33 | 9,512,307 | 4605.8 | 1,169,175 | 1 | 64 | 33 | 82 |
| 18 | 35 | 11,374,987 | 4191.3 | 979,486 | 3 | 76 | 33 | 69 |
| 20 | 32 | 13,483,655 | 5354 | 1,424,769 | 3 | 82 | 39 | 73 |

## What the runs show

**The world stays alive and keeps changing.** Over 20 years in `sim-d`, 53 wars were fought and 41 ended in negotiated
peace, 15 realms fell, two rebel realms were born, 33 vassals rose for independence, 48 treaties were broken, 54
governments were reformed and 16 coalitions formed against dominant powers. The largest realm reached 31 of about 385
provinces (8%); no realm ran away with the map. World population grew about 9× in 20 years as realms built houses,
colonised and annexed, which is fast for a medieval setting (see `KNOWN_ISSUES.md`). In `sim-i` (hard, large) the coalition mechanism
fired 86 times and rebellions 10 times.

**Personalities matter.** In every long run the Merchant realms ended up largest (average 16–23 provinces at 10–20
years) and Conquerors lost the most members (`sim-g`: 2 of 7 survived 10 years; `sim-i`: 3 of 8 survived 20 years).
Expansionists colonise most in the early years. This is plausible (wealth buys armies, aggression invites
coalitions), but Merchants may be somewhat too strong; see `KNOWN_ISSUES.md`.

**A passive player survives the early game.** With the player realm doing nothing (`sim-e`), it was still alive with its
4 starting provinces after 5 years. Before balance pass 1 a passive realm was usually conquered within about two
years. When the AI runs the player realm (`sim-f`) it grew to 5 provinces in 5 years, in line with the AI median.

**The market works but is lopsided.** Food trades near its price floor in every run (food surpluses are common).
Wood, stone and iron move with demand: early wood and stone shortages push prices up, and they ease as realms build
lumber mills and quarries.

## Balance changes made because of these simulations

| Finding (before the change) | Change | Result (after) |
|---|---|---|
| Gold grew exponentially: median treasury 1.9 million by year 10 and 20 million by year 19, while wood and stone were the real bottleneck. AIs had nothing to spend gold on. | Gold share of building costs ×2.5, research gold ×2 (DECISION_LOG D-021). Treasury soft cap: gold above 90 days of gross income (min 6,000) loses 1% of the excess per day, shown in the UI as "treasury waste" (D-021). AI army size allowed up to 7–10.5% of population (was 6–9%). | Median treasury 18.5k at year 10 and about 290k at year 20, roughly 70 days of income. Growth now tracks income instead of compounding. |
| No rebellions in 20 years; median stability rose to about 90 as realms grew. | Stability penalties for realm size (−0.6 per province above 6) and for foreign-culture or foreign-faith subjects; −6 happiness in foreign-culture provinces; unrest grows in every province when stability is below 35, faster in non-core and foreign lands; conquered provinces become core after 20 years; birth rate 4.2% → 3.6% a year (D-022). | 2 rebellions in `sim-d`, 10 in `sim-i`; median stability stayed between 63 and 80 in `sim-d`. |
| Retreated armies kept fighting in the province they had left (found by the browser test). | `fieldBattles` only counts armies still in the province. | One battle per engagement instead of 4 on the same day. |

## Performance

Measured in a single process on the build machine (Node 22, one core), medium world, 41 realms. These are average
milliseconds of simulation per in-game day, cumulative from the start of the run:

| After year | 1 | 5 | 10 | 15 | 20 |
|---|---|---|---|---|---|
| ms per day | 3.0 | 3.3 | 4.3 | 7.8 | 11.2 |

At the fastest UI speed (20 days per second) year 20 costs about 225 ms of simulation per real second, so the game
stays responsive. The browser clock also caps simulation work at 40 ms per frame. World generation takes 100–350 ms.
The `ms/day` values printed in `docs/sim-results` were recorded while 9 runs shared the machine and are inflated.
The large hard-difficulty world (46 realms, 20 years) is the slowest case. Its cost grows with the number of active
armies and sieges.

## How to reproduce

```sh
node tools/simulate.js --years 20 --seed sim-d --ai 40 --size medium --difficulty normal --mode observer
node tools/simulate.js --years 20 --seed sim-i --ai 45 --size large  --difficulty hard   --mode observer
node tools/simulate.js --years 5  --seed sim-e --mode passive
```

The same seed and settings give the same results.
