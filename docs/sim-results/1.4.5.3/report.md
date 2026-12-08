# Run 2: IMPERIUM 1.4.5.3, seed r12, 150 years

large, balanced, 40 AI, observer, difficulty normal. Label: 1.4.5.3 money from silver. Parameters: 52d63a45. Took 57.7 min.

**Verdict: FAIL.** 9 red, 2 amber (red: armyOverCap, debtShare, famineShare, priceAtLimit, treasuryMonths, slowestDay, goalCompletion, popGrowth, msPerDay) (amber: corruptionShare, foodMonths). Targets are **proposed**, not yet approved.

## Health checks

Worst = worst status ever reached. Breach = share of samples spent amber or red. Monthly checks sample 12 times a year.

| Check | Worst | Now | Value now | Breach | First amber | First red |
|---|---|---|---|---|---|---|
| Army over its size cap (monthly checks) | RED | RED | 25 | 31% | y104: 1 (Serene Republic of Marezza army 66193 5052 men, cap 5000) | y105: 11 (Serene Republic of Marezza army 73930 9821 men, cap 8000) |
| Realms in debt (%) | RED | AMBER | 6.9 | 33% | y14: 6.7 (Free Commune of Zlatanica, Free Commune of Kalion, Tribal March of the) | y15: 10 (Župa of Slavovnik, Free Commune of Kalion, Tribal March of the Temuord) |
| Provinces in famine (%) | RED | RED | 18.7 | 7% | y19: 5.9 (23 provinces, e.g. Ilmanesaari, Ethelstead, Karnenen) | y150: 18.7 (95 provinces, e.g. Shirarvan, Hrodenby, Lucrurinum) |
| A good at its world price cap or floor (years in a row) | RED | RED | 66 | 48% | y79: 2 (wood at its cap) | y82: 5 (wood at its cap) |
| Median gold reserve (months of income) | RED | green | 5.1 | 64% | y1: 1.2 | y64: 24.5 |
| Slowest single day (ms) | RED | RED | 428.2 | 73% | y35: 175.9 (day 12683) | y125: 432 (day 45291) |
| AI goals completed (%) | RED | RED | 24.6 | 85% | y2: 91.7 | y142: 24.9 |
| World population growth per year, 5-year average (%) | RED | AMBER | -0.4 | 12% | y15: 5 | y6: 7.4 |
| Average ms per game day (whole run) | RED | RED | 62.4 | 100% |  | y150: 62.4 |
| Median corruption (% of gross income) | AMBER | green | 0 | 35% | y64: 10.1 |  |
| Median food stock (months of use) | AMBER | AMBER | 0.7 | 7% | y1: 0.6 |  |
| Invariant violations | green | green | 0 | 0% |  |  |
| Realm alive with no provinces, or fallen realm owning land | green | green | 0 | 0% |  |  |
| Characters appearing from nothing | green | green | 0 | 0% |  |  |
| AI war declared without an aim | green | green | 0 | 0% |  |  |
| AI realms with no goal for 5+ years (%) | green | green | 0 | 0% |  |  |
| Largest realm's share of owned provinces (%) | green | green | 6.5 | 0% |  |  |
| Realms alive (scaled to the starting count; bands are for 41 at start) | green | green | 72 | 0% |  |  |
| Coin books off (% of world coin) | green | green | 0 | 0% |  |  |
| Years with no war anywhere (flag only) | green | green | 0 | 0% |  |  |
| First gunpowder realm (year) | green | green | 117 | 0% |  |  |
| Save/load gives an identical game | green | green | yes | 0% |  |  |

## Biggest shifts against run 1 (1.4.5.2, seed r12)

At year 150, the latest year both runs reached. Previous verdict FAIL (4 red, 6 amber).

| Metric | Before | Now | Change |
|---|---|---|---|
| economy.univ5Days:med | 1.4 | 33.4 | +2320% |
| ai.goalTypes.order | 1 | 16 | +1500% |
| population.unhappyProvShare | 0.2 | 14.4 | +1420% |
| economy.famineProvShare | 1.8 | 18.7 | +918% |
| economy.debtShare | 0 | 6.9 | +694% |

Checks worse than before: armyOverCap amber -> red, debtShare amber -> red, corruptionShare green -> amber, slowestDay amber -> red, goalCompletion amber -> red, msPerDay amber -> red. Better: none.

## Changed parameters

28 changed:

- data/ai.TAX_POLICY.hoardMonths: (new) -> 12
- data/balance.COIN.abroadIncome: (new) -> 0.06
- data/balance.COIN.abroadStart: (new) -> 0.1
- data/balance.COIN.crownWeight: (new) -> 0.5
- data/balance.COIN.exportMin: (new) -> 0.4
- data/balance.COIN.importShare: (new) -> 0.1
- data/balance.COIN.poolLeak: (new) -> 0.01
- data/balance.COIN.poolSpend: (new) -> 0.02
- data/balance.COIN.poolStart: (new) -> 0.05
- data/balance.COIN.priceMove: (new) -> 0.011111111111111112
- data/balance.COIN.richness[0]: (new) -> 0.5
- data/balance.COIN.richness[1]: (new) -> 1.5
- data/balance.COIN.royalty: (new) -> 0.2
- data/balance.COIN.silverChance.desert: (new) -> 0.04
- data/balance.COIN.silverChance.fertile: (new) -> 0.02
- data/balance.COIN.silverChance.forest: (new) -> 0.03
- data/balance.COIN.silverChance.hills: (new) -> 0.25
- data/balance.COIN.silverChance.mountains: (new) -> 0.4
- data/balance.COIN.silverChance.plains: (new) -> 0.02
- data/balance.COIN.silverChance.steppe: (new) -> 0.03
- data/balance.COIN.silverChance.taiga: (new) -> 0.05
- data/balance.COIN.silverChance.tundra: (new) -> 0.06
- data/balance.COIN.silverRate: (new) -> 0.04
- data/balance.COIN.startMonths: (new) -> 6
- data/balance.COIN.velocity: (new) -> 0.25
- data/balance.COIN.waresShare: (new) -> 0.03
- data/balance.COIN.wear: (new) -> 0.005
- sim/newgame.SAVE_VERSION: 13 -> 14

## Key numbers

| Metric | y10 | y25 | y50 | y75 | y100 | y125 | y150 |
|---|---|---|---|---|---|---|---|
| Realms alive | 42 | 56 | 65 | 58 | 54 | 63 | 72 |
| Largest realm, % of provinces | 4.2 | 4.8 | 4.9 | 5.1 | 5.5 | 5.1 | 6.5 |
| Wars (total) | 20 | 184 | 478 | 703 | 884 | 1160 | 1533 |
| Wars running | 5 | 11 | 13 | 6 | 9 | 10 | 16 |
| Battles (total) | 207 | 629 | 1094 | 2045 | 3125 | 5002 | 7761 |
| Provinces changed owner (total) | 172 | 538 | 994 | 1224 | 1425 | 1839 | 2354 |
| Free cities conquered (total) | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Rebellions (total) | 9 | 118 | 292 | 379 | 463 | 631 | 860 |
| Realms fallen (total) | 8 | 105 | 271 | 365 | 453 | 612 | 832 |
| World population | 1.63M | 2.66M | 5.14M | 9.81M | 17.66M | 27.44M | 31.26M |
| Median province pop | 4541.3 | 4571.7 | 5340.6 | 8615.4 | 17k | 28k | 38k |
| Median happiness | 56 | 51 | 51 | 67 | 64 | 66 | 59 |
| Median stability | 59.4 | 45.5 | 54.6 | 63.6 | 55.6 | 57.7 | 47.3 |
| Median legitimacy | 74.5 | 70.4 | 61.4 | 64.7 | 64.3 | 63.7 | 62 |
| Median honour | 55 | 47.5 | 30 | 14.5 | 10.1 | 18.1 | 17.1 |
| Median house loyalty | 66.4 | 63.3 | 58.3 | 64 | 57 | 57 | 55 |
| Median gold | 40k | 58k | 123k | 310k | 575k | 414k | 113k |
| Treasury, months of income (median) | 5.4 | 7.2 | 18.6 | 28.2 | 27.3 | 19.1 | 5.1 |
| Income per month (median) | 6238.7 | 8178.9 | 8043.2 | 15k | 20k | 25k | 26k |
| University 5, days of income (median) | 37 | 32.8 | 31.8 | 23.6 | 22.9 | 31.5 | 33.4 |
| Corruption, % of income (median) | 0 | 0 | 2 | 14.6 | 16.3 | 5.6 | 0 |
| Coin factor (median) | 1.1 | 1.1 | 0.7 | 0.4 | 0.4 | 0.5 | 0.8 |
| World coin | 7.43M | 15.87M | 34.75M | 60.02M | 86.34M | 110.98M | 141.10M |
| Silver minted (total) | 1.74M | 7.44M | 22.32M | 44.22M | 68.09M | 91.35M | 122.38M |
| Coin paid in from abroad (total) | 8.89M | 20.17M | 40.90M | 52.33M | 59.35M | 76.19M | 137.58M |
| Realms in debt % | 0 | 14.3 | 1.5 | 0 | 1.9 | 7.9 | 6.9 |
| Food stock, months (median) | 2.4 | 1.6 | 2.6 | 2.6 | 2 | 1.6 | 0.7 |
| Food price | 0.4 | 0.4 | 0.5 | 0.5 | 0.5 | 0.5 | 0.4 |
| Wood price | 0.6 | 0.7 | 0.8 | 1.2 | 2.8 | 2.8 | 2.7 |
| Stone price | 0.9 | 0.8 | 0.9 | 1 | 3 | 3 | 1.8 |
| Iron price | 1.3 | 1.3 | 1.4 | 4.5 | 5.6 | 5.6 | 5.6 |
| AI goals completed % | 61.4 | 40.8 | 31.9 | 28.9 | 27.9 | 26.2 | 24.6 |
| Tech tree, leader % | 16.4 | 37.1 | 61.2 | 77.3 | 86.7 | 92 | 96.2 |
| Gunpowder realms | 0 | 0 | 0 | 0 | 0 | 2 | 8 |
| Largest faith, % of provinces | 47.4 | 49.8 | 53.9 | 52.8 | 55.7 | 51.6 | 58.8 |
| Living characters | 928 | 1263 | 2425 | 4686 | 7300 | 9066 | 8593 |
| ms per day (that year) | 12.4 | 28.4 | 40.2 | 64 | 76.3 | 116.7 | 137.7 |

## Events

Per 25-year period: wars 184 / 296 / 232 / 182 / 284 / 387; rebellions 116 / 175 / 88 / 84 / 167 / 229; realms fallen 105 / 166 / 94 / 88 / 159 / 220; treaties broken 68 / 76 / 112 / 89 / 84 / 162.

Wars by aim or goal: civil_war 806, conquest 609, subjugation 128, independence 22, coalition 4.

All chronicle entries: event 15339, treaty 14696, faith 13835, battle 7797, occupation 5022, prisoners 4314, war_join 3536, economy 3229, siege 3009, private_war 1712, war 1569, federation 1256, festival 1149, peace 1141. Kept in events.jsonl: 9686.

Files: params.json, yearly.jsonl, decades.json, events.jsonl, health.json, summary.json. Compare any two runs: `node tools/journal-compare.mjs <dir> <runA> <runB>`.
