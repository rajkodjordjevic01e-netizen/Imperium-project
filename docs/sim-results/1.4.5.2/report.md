# Run 1: IMPERIUM 1.4.5.2, seed r12, 150 years

large, balanced, 40 AI, observer, difficulty normal. Label: 1.4.5.2 journal validation (same game as 1.4.5.1). Parameters: 2be0a353. Took 27.3 min.

**Verdict: FAIL.** 4 red, 6 amber (red: famineShare, priceAtLimit, treasuryMonths, popGrowth) (amber: armyOverCap, debtShare, foodMonths, slowestDay, goalCompletion, msPerDay). Targets are **proposed**, not yet approved.

## Health checks

Worst = worst status ever reached. Breach = share of samples spent amber or red. Monthly checks sample 12 times a year.

| Check | Worst | Now | Value now | Breach | First amber | First red |
|---|---|---|---|---|---|---|
| Provinces in famine (%) | RED | green | 1.8 | 8% | y115: 6.7 (32 provinces, e.g. Kuuolahti, Yargoslavl, Pohjniemi) | y128: 17 (82 provinces, e.g. Brodovovo, Pohjkoski, Taiavaara) |
| A good at its world price cap or floor (years in a row) | RED | RED | 55 | 36% | y97: 2 (wood at its cap) | y100: 5 (wood at its cap) |
| Median gold reserve (months of income) | RED | RED | 79.2 | 35% | y1: 1.1 | y106: 24.4 |
| World population growth per year, 5-year average (%) | RED | green | 0.4 | 42% | y13: 4.8 | y6: 5.8 |
| Army over its size cap (monthly checks) | AMBER | AMBER | 4 | 7% | y140: 1 (Regnum of Palinum army 45273 15781 men, cap 15000) |  |
| Realms in debt (%) | AMBER | green | 0 | 1% | y22: 6.4 (Župa of Torište, Ealdormanry of Eadburh, Tribal March of the Ulutai Ho) |  |
| Median food stock (months of use) | AMBER | AMBER | 0.5 | 28% | y1: 0.6 |  |
| Slowest single day (ms) | AMBER | AMBER | 178.5 | 9% | y115: 165.6 (day 41669) |  |
| AI goals completed (%) | AMBER | AMBER | 39.3 | 48% | y2: 86.3 |  |
| Average ms per game day (whole run) | AMBER | AMBER | 29.1 | 100% | y150: 29.1 |  |
| Invariant violations | green | green | 0 | 0% |  |  |
| Realm alive with no provinces, or fallen realm owning land | green | green | 0 | 0% |  |  |
| Characters appearing from nothing | green | green | 0 | 0% |  |  |
| AI war declared without an aim | green | green | 0 | 0% |  |  |
| AI realms with no goal for 5+ years (%) | green | green | 0 | 0% |  |  |
| Largest realm's share of owned provinces (%) | green | green | 5.1 | 0% |  |  |
| Realms alive (scaled to the starting count; bands are for 41 at start) | green | green | 41 | 0% |  |  |
| Years with no war anywhere (flag only) | green | green | 0 | 0% |  |  |
| First gunpowder realm (year) | green | green | 123 | 0% |  |  |
| Save/load gives an identical game | green | green | yes | 0% |  |  |

## Biggest shifts

No earlier finished run to compare with: this run is the baseline.

## Changed parameters

No earlier run: full dump in params.json.

## Key numbers

| Metric | y10 | y25 | y50 | y75 | y100 | y125 | y150 |
|---|---|---|---|---|---|---|---|
| Realms alive | 41 | 46 | 50 | 44 | 40 | 41 | 41 |
| Largest realm, % of provinces | 4 | 5.7 | 5.1 | 5.6 | 5.7 | 5.4 | 5.1 |
| Wars (total) | 15 | 99 | 251 | 336 | 358 | 403 | 451 |
| Wars running | 3 | 7 | 7 | 3 | 1 | 2 | 3 |
| Battles (total) | 228 | 542 | 1346 | 2775 | 4255 | 7493 | 9644 |
| Conquests (total) | 0 | 0 | 1 | 1 | 1 | 1 | 1 |
| Rebellions (total) | 5 | 40 | 98 | 117 | 119 | 125 | 127 |
| Realms fallen (total) | 5 | 38 | 92 | 117 | 123 | 128 | 130 |
| World population | 1.47M | 2.56M | 6.61M | 14.52M | 27.93M | 46.02M | 54.58M |
| Median province pop | 4568.6 | 5632.7 | 11k | 29k | 59k | 95k | 106k |
| Median happiness | 57 | 59.1 | 76 | 94 | 91 | 86 | 83 |
| Median stability | 60.1 | 59.4 | 61.4 | 78.8 | 78.3 | 71.6 | 68.6 |
| Median legitimacy | 70 | 73.6 | 73.3 | 74.6 | 78 | 75.5 | 71.6 |
| Median honour | 55 | 49.5 | 21 | 20.8 | 33.5 | 36.5 | 24 |
| Median house loyalty | 62.8 | 62.1 | 60.5 | 61.3 | 62.3 | 59 | 56.2 |
| Median gold | 36k | 69k | 202k | 576k | 2.90M | 20.52M | 50.80M |
| Treasury, months of income (median) | 4.4 | 4.2 | 4.8 | 5.6 | 11.2 | 61 | 79.2 |
| Income per month (median) | 6855.2 | 18k | 41k | 107k | 202k | 475k | 721k |
| University 5, days of income (median) | 34.6 | 12.2 | 5.7 | 4 | 4.6 | 1.8 | 1.4 |
| Realms in debt % | 0 | 2.2 | 6 | 0 | 0 | 0 | 0 |
| Food stock, months (median) | 2.8 | 2.9 | 2.2 | 1.9 | 1.2 | 0.7 | 0.5 |
| Food price | 0.5 | 0.5 | 0.4 | 0.4 | 0.6 | 1.5 | 2 |
| Wood price | 0.4 | 0.4 | 0.5 | 1 | 2.8 | 2.8 | 2.8 |
| Stone price | 0.7 | 0.5 | 0.5 | 0.8 | 1.8 | 2.8 | 3.4 |
| Iron price | 1 | 0.9 | 1 | 1.3 | 5.6 | 5.6 | 5.6 |
| AI goals completed % | 57.6 | 44.4 | 38.3 | 39 | 41.7 | 40.6 | 39.3 |
| Tech tree, leader % | 14.3 | 31.5 | 55.2 | 72 | 82.5 | 93.4 | 96.5 |
| Gunpowder realms | 0 | 0 | 0 | 0 | 0 | 1 | 7 |
| Largest faith, % of provinces | 48.5 | 47.6 | 52.9 | 50.7 | 52.4 | 51.8 | 50.2 |
| Living characters | 966 | 1296 | 2622 | 4911 | 7585 | 9067 | 8256 |
| ms per day (that year) | 13.8 | 19.3 | 24.7 | 31.6 | 33.3 | 43.4 | 45 |

## Events

Per 25-year period: wars 102 / 159 / 88 / 23 / 51 / 53; conquests 0 / 1 / 0 / 0 / 0 / 0; rebellions 39 / 59 / 19 / 2 / 6 / 2; realms fallen 38 / 54 / 25 / 6 / 5 / 2; treaties broken 56 / 92 / 40 / 25 / 51 / 50.

Wars by aim or goal: conquest 286, civil_war 118, subjugation 53, coalition 18, independence 1.

All chronicle entries: faith 15550, event 10827, battle 9660, treaty 6581, prisoners 5067, occupation 4784, siege 4759, war_join 2488, private_war 2459, great_power 1023, royal_marriage 486, rival 477, war 476, marriage 430. Kept in events.jsonl: 5537.

Files: params.json, yearly.jsonl, decades.json, events.jsonl, health.json, summary.json. Compare any two runs: `node tools/journal-compare.mjs <dir> <runA> <runB>`.
