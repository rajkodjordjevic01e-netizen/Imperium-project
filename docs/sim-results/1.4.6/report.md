# Run 3: IMPERIUM 1.4.6, seed r12, 150 years

large, balanced, 40 AI, observer, difficulty normal. Parameters: 71084d87. Took 55.9 min.

**Verdict: FAIL.** 5 red, 5 amber (red: invariants, armyOverCap, treasuryMonths, slowestDay, msPerDay) (amber: debtShare, famineShare, foodMonths, popGrowth, goalCompletion). Targets are **proposed**, not yet approved.

## Health checks

Worst = worst status ever reached. Breach = share of samples spent amber or red. Monthly checks sample 12 times a year.

| Check | Worst | Now | Value now | Breach | First amber | First red |
|---|---|---|---|---|---|---|
| Invariant violations | RED | RED | 24 | 47% |  | y79: 1 (army-count-cap: Carstvo of Slavovnik has 4 armies, cap 2) |
| Army over its size cap (monthly checks) | RED | RED | 23 | 25% | y112: 1 (Carstvo of Slavovnik army 63197 6184 men, cap 6000) | y142: 11 (Jarldom of Holmevag army 81996 10160 men, cap 10000) |
| Median gold reserve (months of income) | RED | AMBER | 14.7 | 47% | y3: 0.7 | y1: 0.5 |
| Slowest single day (ms) | RED | AMBER | 303.2 | 49% | y71: 151.8 (day 25854) | y134: 408.6 (day 48636) |
| Average ms per game day (whole run) | RED | RED | 60.7 | 100% |  | y150: 60.7 |
| Realms in debt (%) | AMBER | green | 2.8 | 0% | y14: 6.3 (Free Commune of Sandslav, Jarldom of Jorarstad, Jarldom of Ulfellund) |  |
| Provinces in famine (%) | AMBER | green | 2.4 | 0% | y14: 5.5 (17 provinces, e.g. Lucrelana, Veseana, Sandslav) |  |
| Median food stock (months of use) | AMBER | green | 2.6 | 1% | y1: 0.8 |  |
| World population growth per year, 5-year average (%) | AMBER | green | 0.9 | 6% | y54: 3.1 |  |
| AI wars ended with aim met (%) | AMBER | AMBER | 32.9 | 82% | y34: 48.9 |  |
| Realm alive with no provinces, or fallen realm owning land | green | green | 0 | 0% |  |  |
| Characters appearing from nothing | green | green | 0 | 0% |  |  |
| AI war declared without an aim | green | green | 0 | 0% |  |  |
| AI realms with no goal for 5+ years (%) | green | green | 0 | 0% |  |  |
| Largest realm's share of owned provinces (%) | green | green | 4.2 | 0% |  |  |
| Realms alive (scaled to the starting count; bands are for 41 at start) | green | green | 109 | 0% |  |  |
| A good at its world price cap or floor (years in a row) | green | green | 0 | 0% |  |  |
| Median corruption (% of gross income) | green | green | 4.1 | 0% |  |  |
| Coin books off (% of world coin) | green | green | 0 | 0% |  |  |
| AI wars declared with the Home Front guard breached | green | green | 0 | 0% |  |  |
| Years with no war anywhere (flag only) | green | green | 0 | 0% |  |  |
| Save/load gives an identical game | green | green | yes | 0% |  |  |
| First gunpowder realm (year) | green | green | none | 0% |  |  |

Invariant samples: y79 d29040: army-count-cap: Carstvo of Slavovnik has 4 armies, cap 2; y79 d29070: army-count-cap: Carstvo of Slavovnik has 4 armies, cap 2; y79 d29100: army-count-cap: Carstvo of Slavovnik has 4 armies, cap 2; y79 d29130: army-count-cap: Carstvo of Slavovnik has 4 armies, cap 2; y79 d29160: army-count-cap: Carstvo of Slavovnik has 4 armies, cap 2

## Biggest shifts against run 2 (1.4.5.3, seed r12)

At year 150, the latest year both runs reached. Previous verdict FAIL (9 red, 2 amber).

| Metric | Before | Now | Change |
|---|---|---|---|
| war.conquests | 0 | 68 | +6800% |
| faith.provincesByFaith.ancestors | 8 | 107 | +1238% |
| politics.unowned | 6 | 64 | +967% |
| politics.governments.feudal_monarchy | 7 | 60 | +757% |
| war.armyFill:med | 6.2 | 36.4 | +489% |

Checks worse than before: invariants green -> red. Better: debtShare red -> amber, famineShare red -> amber, priceAtLimit red -> green, corruptionShare amber -> green, goalCompletion red -> amber, popGrowth red -> amber.

## Changed parameters

403 changed (first 30; all in params.json):

- ai/budget.UPKEEP_BUDGET: 0.7 -> (removed)
- data/ai.AI_DIFFICULTY.easy.allies: false -> (removed)
- data/ai.AI_DIFFICULTY.easy.estErr: 0.2 -> 0.25
- data/ai.AI_DIFFICULTY.easy.exchequerDays: (new) -> 60
- data/ai.AI_DIFFICULTY.easy.goalNoise: 0.5 -> (removed)
- data/ai.AI_DIFFICULTY.easy.opportunism: (new) -> 0.5
- data/ai.AI_DIFFICULTY.easy.plans: (new) -> 2
- data/ai.AI_DIFFICULTY.easy.reviewDays: 90 -> 60
- data/ai.AI_DIFFICULTY.easy.strategyDays: (new) -> 730
- data/ai.AI_DIFFICULTY.hard.allies: false -> (removed)
- data/ai.AI_DIFFICULTY.hard.estErr: 0.04 -> 0.05
- data/ai.AI_DIFFICULTY.hard.exchequerDays: (new) -> 30
- data/ai.AI_DIFFICULTY.hard.goalNoise: 0.1 -> (removed)
- data/ai.AI_DIFFICULTY.hard.opportunism: (new) -> 1
- data/ai.AI_DIFFICULTY.hard.plans: (new) -> 8
- data/ai.AI_DIFFICULTY.hard.strategyDays: (new) -> 365
- data/ai.AI_DIFFICULTY.normal.allies: false -> (removed)
- data/ai.AI_DIFFICULTY.normal.estErr: 0.1 -> 0.12
- data/ai.AI_DIFFICULTY.normal.exchequerDays: (new) -> 30
- data/ai.AI_DIFFICULTY.normal.goalNoise: 0.25 -> (removed)
- data/ai.AI_DIFFICULTY.normal.opportunism: (new) -> 1
- data/ai.AI_DIFFICULTY.normal.plans: (new) -> 4
- data/ai.AI_DIFFICULTY.normal.strategyDays: (new) -> 365
- data/ai.AI_DIFFICULTY.very_hard.allies: true -> (removed)
- data/ai.AI_DIFFICULTY.very_hard.estErr: 0 -> 0.02
- data/ai.AI_DIFFICULTY.very_hard.exchequerDays: (new) -> 15
- data/ai.AI_DIFFICULTY.very_hard.goalNoise: 0.03 -> (removed)
- data/ai.AI_DIFFICULTY.very_hard.opportunism: (new) -> 1
- data/ai.AI_DIFFICULTY.very_hard.plans: (new) -> 12
- data/ai.AI_DIFFICULTY.very_hard.strategyDays: (new) -> 180

## Key numbers

| Metric | y10 | y25 | y50 | y75 | y100 | y125 | y150 |
|---|---|---|---|---|---|---|---|
| Realms alive | 43 | 44 | 55 | 86 | 110 | 108 | 109 |
| Largest realm, % of provinces | 3.7 | 3.7 | 3.9 | 5 | 4.6 | 4.7 | 4.2 |
| Wars (total) | 63 | 108 | 190 | 356 | 531 | 666 | 756 |
| Wars running | 1 | 0 | 3 | 6 | 7 | 6 | 7 |
| Battles (total) | 734 | 1312 | 2588 | 4789 | 7397 | 9546 | 11k |
| Provinces changed owner (total) | 189 | 376 | 539 | 829 | 1121 | 1281 | 1403 |
| Free cities conquered (total) | 10 | 15 | 26 | 46 | 57 | 65 | 68 |
| Rebellions (total) | 36 | 71 | 139 | 259 | 376 | 430 | 480 |
| Realms fallen (total) | 34 | 68 | 125 | 214 | 307 | 363 | 412 |
| World population | 973k | 1.12M | 1.43M | 2.21M | 3.11M | 4.82M | 5.61M |
| Median province pop | 2992.7 | 2505.8 | 2278.8 | 2372.3 | 2831.8 | 3901.8 | 4582.7 |
| Median happiness | 46 | 47 | 48 | 49 | 50 | 49 | 51.7 |
| Median stability | 45.2 | 54.1 | 53.5 | 57.1 | 55.3 | 60.7 | 63.1 |
| Median legitimacy | 54.9 | 59.5 | 55.8 | 55.6 | 56 | 58.2 | 57.3 |
| Median honour | 57 | 71.5 | 82 | 70.7 | 63 | 70 | 74.8 |
| Median house loyalty | 52 | 53 | 48.5 | 47.9 | 50 | 51 | 51.5 |
| Median gold | 33k | 144k | 84k | 82k | 88k | 107k | 171k |
| Treasury, months of income (median) | 4.3 | 13.4 | 8.3 | 14.2 | 10.8 | 14.8 | 14.7 |
| Income per month (median) | 7439.8 | 11k | 21k | 8616.1 | 12k | 9420.1 | 15k |
| University 5, days of income (median) | 30.7 | 21.4 | 28.1 | 37.7 | 40.4 | 30.9 | 37.5 |
| Corruption, % of income (median) | 0 | 2.3 | 0.9 | 2.6 | 0.2 | 1 | 4.1 |
| Coin factor (median) | 1.6 | 1.7 | 1.9 | 1.5 | 1.6 | 1.1 | 1.1 |
| World coin | 7.15M | 14.76M | 27.86M | 42.90M | 60.37M | 79.56M | 100.45M |
| Silver minted (total) | 1.56M | 6.43M | 15.53M | 26.63M | 41.09M | 56.86M | 75.72M |
| Coin paid in from abroad (total) | 9.35M | 35.89M | 113.79M | 223.16M | 348.33M | 450.09M | 583.82M |
| Realms in debt % | 2.3 | 0 | 0 | 0 | 0 | 0.9 | 2.8 |
| Food stock, months (median) | 2.8 | 3.8 | 4 | 3.9 | 3.8 | 3.3 | 2.6 |
| Food price | 0.4 | 0.4 | 0.4 | 0.4 | 0.4 | 0.4 | 0.4 |
| Wood price | 0.4 | 0.3 | 0.7 | 0.4 | 0.5 | 0.6 | 0.8 |
| Stone price | 0.6 | 0.4 | 0.8 | 0.5 | 0.6 | 0.7 | 0.7 |
| Iron price | 1 | 0.9 | 1.4 | 1.1 | 1.3 | 1.3 | 3.8 |
| AI war aims met % | 53.9 | 56.4 | 44.4 | 41 | 38.7 | 35.5 | 32.9 |
| Tech tree, leader % | 19.6 | 35.3 | 51.1 | 68.2 | 81.1 | 89.9 | 95.1 |
| Gunpowder realms | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Largest faith, % of provinces | 45.8 | 46.5 | 46.2 | 44.5 | 44.8 | 45.5 | 46.1 |
| Living characters | 917 | 1167 | 2050 | 3491 | 4725 | 5152 | 5030 |
| ms per day (that year) | 15.1 | 19.8 | 31 | 53.4 | 99.5 | 101.9 | 111.1 |

## Events

Per 25-year period: wars 115 / 85 / 180 / 190 / 152 / 105; rebellions 71 / 68 / 119 / 116 / 56 / 50; realms fallen 68 / 57 / 89 / 93 / 56 / 49; treaties broken 25 / 17 / 59 / 101 / 94 / 53.

Wars by aim or goal: civil_war 437, conquest 390, independence 1.

All chronicle entries: event 18799, occupation 12305, battle 10685, treaty 9456, prisoners 9293, siege 3927, festival 2624, war_join 2539, private_war 1131, federation 1047, economy 903, war 828, coalition 815, great_power 706. Kept in events.jsonl: 6651.

Files: params.json, yearly.jsonl, decades.json, events.jsonl, health.json, summary.json. Compare any two runs: `node tools/journal-compare.mjs <dir> <runA> <runB>`.
