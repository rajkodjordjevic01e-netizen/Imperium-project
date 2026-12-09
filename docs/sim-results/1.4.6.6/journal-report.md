# Run 4: IMPERIUM 1.4.6.6, seed r12, 150 years

large, balanced, 40 AI, observer, difficulty normal. Parameters: 005ea1b9. Took 29 min.

**Verdict: FAIL.** 4 red, 6 amber (red: invariants, armyOverCap, popGrowth, goalCompletion) (amber: debtShare, priceAtLimit, treasuryMonths, foodMonths, slowestDay, msPerDay). Targets are **proposed**, not yet approved.

## Health checks

Worst = worst status ever reached. Breach = share of samples spent amber or red. Monthly checks sample 12 times a year.

| Check | Worst | Now | Value now | Breach | First amber | First red |
|---|---|---|---|---|---|---|
| Invariant violations | RED | RED | 40 | 40% |  | y89: 1 (army-count-cap: Sea-Kingdom of Holmevag has 4 armies, cap 2) |
| Army over its size cap (monthly checks) | RED | RED | 141 | 60% | y60: 1 (County of Barenosa army 26294 10090 men, cap 10000) | y97: 11 (Basileia of Kyreopolis army 28977 11000 men, cap 10000) |
| World population growth per year, 5-year average (%) | RED | green | 2 | 8% | y28: 3.9 | y30: 6.1 |
| AI wars ended with aim met (%) | RED | RED | 28.8 | 82% | y21: 47.6 | y109: 29.9 |
| Realms in debt (%) | AMBER | green | 3.3 | 3% | y10: 5 (Señorío of Barenosa, Jarldom of Grimalund) |  |
| A good at its world price cap or floor (years in a row) | AMBER | green | 0 | 3% | y78: 2 (iron at its cap) |  |
| Median gold reserve (months of income) | AMBER | AMBER | 15.5 | 55% | y1: 0.5 |  |
| Median food stock (months of use) | AMBER | green | 3.1 | 1% | y1: 0.7 |  |
| Slowest single day (ms) | AMBER | green | 131.3 | 5% | y85: 169.1 (day 30903) |  |
| Average ms per game day (whole run) | AMBER | AMBER | 31.2 | 100% | y150: 31.2 |  |
| Realm alive with no provinces, or fallen realm owning land | green | green | 0 | 0% |  |  |
| Characters appearing from nothing | green | green | 0 | 0% |  |  |
| Provinces in famine (%) | green | green | 0 | 0% |  |  |
| AI war declared without an aim | green | green | 0 | 0% |  |  |
| AI realms with no goal for 5+ years (%) | green | green | 0 | 0% |  |  |
| Largest realm's share of owned provinces (%) | green | green | 7.4 | 0% |  |  |
| Realms alive (scaled to the starting count; bands are for 41 at start) | green | green | 60 | 0% |  |  |
| Median corruption (% of gross income) | green | green | 4 | 0% |  |  |
| Coin books off (% of world coin) | green | green | 0 | 0% |  |  |
| AI wars declared with the Home Front guard breached | green | green | 0 | 0% |  |  |
| Years with no war anywhere (flag only) | green | green | 0 | 0% |  |  |
| Save/load gives an identical game | green | green | yes | 0% |  |  |
| First gunpowder realm (year) | green | green | none | 0% |  |  |

Invariant samples: y89 d32700: army-count-cap: Sea-Kingdom of Holmevag has 4 armies, cap 2; y89 d32730: army-count-cap: Sea-Kingdom of Holmevag has 4 armies, cap 2; y89 d32760: army-count-cap: Sea-Kingdom of Holmevag has 4 armies, cap 2; y89 d32790: army-count-cap: Sea-Kingdom of Holmevag has 4 armies, cap 2; y89 d32820: army-count-cap: Sea-Kingdom of Holmevag has 4 armies, cap 2

## Biggest shifts against run 3 (1.4.6, seed r12)

At year 150, the latest year both runs reached. Previous verdict FAIL (5 red, 5 amber).

| Metric | Before | Now | Change |
|---|---|---|---|
| economy.stockMedian.stone | 1377.6 | 20k | +1330% |
| economy.stockMedian.wood | 5221.3 | 33k | +530% |
| economy.stockMedian.iron | 4990.2 | 26k | +419% |
| economy.stockMedian.food | 44k | 146k | +231% |
| population.provincePop | 4582.7 | 15k | +227% |

Checks worse than before: priceAtLimit green -> amber, popGrowth amber -> red, goalCompletion amber -> red. Better: famineShare amber -> green, treasuryMonths red -> amber, slowestDay red -> amber, msPerDay red -> amber.

## Changed parameters

204 changed (first 30; all in params.json):

- audio/dsp.SR: (new) -> 44100
- audio/engine.AUDIO_DEFAULTS.amb: (new) -> 0.6
- audio/engine.AUDIO_DEFAULTS.master: (new) -> 0.8
- audio/engine.AUDIO_DEFAULTS.muted: (new) -> false
- audio/engine.AUDIO_DEFAULTS.sfx: (new) -> 0.8
- audio/engine.AUDIO_DEFAULTS.ui: (new) -> 0.7
- audio/sounds.SOUNDS.amb.birds.loop: (new) -> true
- audio/sounds.SOUNDS.amb.birds.v: (new) -> 1
- audio/sounds.SOUNDS.amb.birds.vol: (new) -> 0.32
- audio/sounds.SOUNDS.amb.market.loop: (new) -> true
- audio/sounds.SOUNDS.amb.market.v: (new) -> 1
- audio/sounds.SOUNDS.amb.market.vol: (new) -> 0.3
- audio/sounds.SOUNDS.amb.rain.loop: (new) -> true
- audio/sounds.SOUNDS.amb.rain.v: (new) -> 1
- audio/sounds.SOUNDS.amb.rain.vol: (new) -> 0.4
- audio/sounds.SOUNDS.amb.sea.loop: (new) -> true
- audio/sounds.SOUNDS.amb.sea.v: (new) -> 1
- audio/sounds.SOUNDS.amb.sea.vol: (new) -> 0.35
- audio/sounds.SOUNDS.amb.wind.loop: (new) -> true
- audio/sounds.SOUNDS.amb.wind.v: (new) -> 1
- audio/sounds.SOUNDS.amb.wind.vol: (new) -> 0.4
- audio/sounds.SOUNDS.amb.winter.loop: (new) -> true
- audio/sounds.SOUNDS.amb.winter.v: (new) -> 1
- audio/sounds.SOUNDS.amb.winter.vol: (new) -> 0.3
- audio/sounds.SOUNDS.b.arrows.lim: (new) -> 3
- audio/sounds.SOUNDS.b.arrows.v: (new) -> 4
- audio/sounds.SOUNDS.b.arrows.vol: (new) -> 0.55
- audio/sounds.SOUNDS.b.bolt.lim: (new) -> 3
- audio/sounds.SOUNDS.b.bolt.v: (new) -> 3
- audio/sounds.SOUNDS.b.bolt.vol: (new) -> 0.5

## Key numbers

| Metric | y10 | y25 | y50 | y75 | y100 | y125 | y150 |
|---|---|---|---|---|---|---|---|
| Realms alive | 41 | 39 | 56 | 59 | 56 | 55 | 60 |
| Largest realm, % of provinces | 3.5 | 4.7 | 7.3 | 7.6 | 7.5 | 7.4 | 7.4 |
| Wars (total) | 20 | 33 | 190 | 282 | 301 | 338 | 369 |
| Wars running | 2 | 0 | 7 | 2 | 1 | 1 | 2 |
| Battles (total) | 417 | 645 | 3759 | 5880 | 6315 | 7308 | 8076 |
| Provinces changed owner (total) | 123 | 234 | 631 | 814 | 842 | 901 | 955 |
| Free cities conquered (total) | 1 | 5 | 30 | 42 | 45 | 48 | 48 |
| Rebellions (total) | 6 | 12 | 121 | 166 | 175 | 192 | 209 |
| Realms fallen (total) | 6 | 14 | 106 | 148 | 160 | 178 | 190 |
| World population | 971k | 1.17M | 2.24M | 3.44M | 5.52M | 7.73M | 11.61M |
| Median province pop | 3147 | 2830.6 | 3090.9 | 4360.6 | 6596.4 | 9473.6 | 15k |
| Median happiness | 50 | 47 | 50 | 52 | 53 | 54 | 54 |
| Median stability | 51.9 | 54 | 47.1 | 60.8 | 61.3 | 61 | 61.1 |
| Median legitimacy | 55.7 | 56.5 | 54.9 | 56.6 | 58.2 | 58.7 | 59.9 |
| Median honour | 56 | 63.5 | 58.9 | 66.9 | 79.8 | 91.8 | 100 |
| Median house loyalty | 50.2 | 45.9 | 50.2 | 47 | 50.3 | 48 | 48.3 |
| Median gold | 43k | 132k | 14k | 71k | 81k | 120k | 154k |
| Treasury, months of income (median) | 4.9 | 10 | 2.5 | 9.6 | 10.8 | 15.1 | 15.5 |
| Income per month (median) | 7266.6 | 11k | 6502.6 | 9355.6 | 8907.7 | 13k | 10k |
| University 5, days of income (median) | 50.2 | 22.3 | 95.5 | 24 | 56 | 31.4 | 31.6 |
| Corruption, % of income (median) | 0 | 0.9 | 0 | 0.3 | 3.2 | 3.4 | 4 |
| Coin factor (median) | 1.5 | 1.7 | 1.2 | 1.3 | 0.8 | 0.5 | 0.7 |
| World coin | 7.50M | 15.54M | 30.56M | 50.83M | 77.64M | 106.29M | 132.01M |
| Silver minted (total) | 1.78M | 7.30M | 18.38M | 35.54M | 58.71M | 84.31M | 108.30M |
| Coin paid in from abroad (total) | 9.03M | 35.85M | 134.88M | 244.47M | 274.45M | 303.69M | 368.49M |
| Realms in debt % | 7.3 | 0 | 3.6 | 3.4 | 0 | 1.8 | 3.3 |
| Food stock, months (median) | 2.9 | 3.8 | 3.7 | 3.8 | 4.2 | 3.8 | 3.1 |
| Food price | 0.4 | 0.4 | 0.5 | 0.4 | 0.5 | 0.5 | 0.4 |
| Wood price | 0.6 | 0.3 | 0.5 | 0.4 | 0.8 | 0.6 | 0.8 |
| Stone price | 0.7 | 0.5 | 0.4 | 0.5 | 0.9 | 0.8 | 0.9 |
| Iron price | 2 | 0.8 | 5.4 | 1 | 3.2 | 3.2 | 2.3 |
| AI war aims met % | 46.2 | 50 | 40.7 | 31.8 | 30.5 | 29.6 | 28.8 |
| Tech tree, leader % | 18.5 | 33.9 | 64 | 80.1 | 88.5 | 91.3 | 95.1 |
| Gunpowder realms | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Largest faith, % of provinces | 46.1 | 46.5 | 39.6 | 39.2 | 38.9 | 39.2 | 39.1 |
| Living characters | 958 | 1199 | 2196 | 3798 | 4853 | 4183 | 2515 |
| ms per day (that year) | 13 | 17 | 31.2 | 37.9 | 36.5 | 36.7 | 43 |

## Events

Per 25-year period: wars 34 / 176 / 107 / 21 / 42 / 33; rebellions 12 / 107 / 47 / 9 / 17 / 17; realms fallen 14 / 92 / 42 / 12 / 18 / 12; treaties broken 13 / 51 / 62 / 10 / 26 / 10.

Wars by aim or goal: conquest 223, civil_war 190.

All chronicle entries: occupation 12718, event 12006, battle 8076, prisoners 6451, treaty 5577, siege 3781, coalition 3125, war_join 1399, federation 1395, festival 1175, private_war 872, great_power 749, economy 431, war 413. Kept in events.jsonl: 7502.

Files: params.json, yearly.jsonl, decades.json, events.jsonl, health.json, summary.json. Compare any two runs: `node tools/journal-compare.mjs <dir> <runA> <runB>`.
