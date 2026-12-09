# Run 4: IMPERIUM 1.4.6.3, seed r12, 150 years

large, balanced, 40 AI, observer, difficulty normal. Parameters: 52aee1a4. Took 391 min.

**Verdict: FAIL.** 7 red, 4 amber (red: invariants, armyOverCap, priceAtLimit, treasuryMonths, slowestDay, goalCompletion, msPerDay) (amber: debtShare, famineShare, foodMonths, popGrowth). Targets are **proposed**, not yet approved.

## Health checks

Worst = worst status ever reached. Breach = share of samples spent amber or red. Monthly checks sample 12 times a year.

| Check | Worst | Now | Value now | Breach | First amber | First red |
|---|---|---|---|---|---|---|
| Invariant violations | RED | RED | 108 | 90% |  | y15: 1 (strata: province Kyranada nobles 1775 pop 1615.3085153197317) |
| Army over its size cap (monthly checks) | RED | RED | 331 | 79% | y32: 1 (Kingdom of Jorenstad army 14631 10000 men, cap 9000) | y97: 11 (Señorío of Tararares army 66911 11000 men, cap 10000) |
| A good at its world price cap or floor (years in a row) | RED | RED | 5 | 7% | y102: 2 (iron at its cap) | y150: 5 (wood cap 1y, iron cap 5y) |
| Median gold reserve (months of income) | RED | green | 9.7 | 17% | y1: 0.5 | y2: 0.3 |
| Slowest single day (ms) | RED | AMBER | 374.1 | 65% | y53: 165.1 (day 19223) | y141: 411.7 (day 51220) |
| AI wars ended with aim met (%) | RED | RED | 21.9 | 88% | y22: 49 | y42: 29.9 |
| Average ms per game day (whole run) | RED | RED | 70.2 | 100% |  | y150: 70.2 |
| Realms in debt (%) | AMBER | green | 2.6 | 2% | y22: 9.3 (Kneževina of Slavovnik, Župa of Zveceište, Despotate of Ephoia) |  |
| Provinces in famine (%) | AMBER | green | 3 | 2% | y66: 5.7 (25 provinces, e.g. Camenina, Beloets, Vysheozersk) |  |
| Median food stock (months of use) | AMBER | green | 1.9 | 1% | y1: 0.7 |  |
| World population growth per year, 5-year average (%) | AMBER | green | 0.8 | 21% | y16: 3.8 |  |
| Realm alive with no provinces, or fallen realm owning land | green | green | 0 | 0% |  |  |
| Characters appearing from nothing | green | green | 0 | 0% |  |  |
| AI war declared without an aim | green | green | 0 | 0% |  |  |
| AI realms with no goal for 5+ years (%) | green | green | 0 | 0% |  |  |
| Largest realm's share of owned provinces (%) | green | green | 6.7 | 0% |  |  |
| Realms alive (scaled to the starting count; bands are for 41 at start) | green | green | 116 | 0% |  |  |
| Median corruption (% of gross income) | green | green | 0.6 | 0% |  |  |
| Coin books off (% of world coin) | green | green | 0 | 0% |  |  |
| AI wars declared with the Home Front guard breached | green | green | 0 | 0% |  |  |
| Years with no war anywhere (flag only) | green | green | 0 | 0% |  |  |
| First gunpowder realm (year) | green | green | 145 | 0% |  |  |
| Save/load gives an identical game | green | green | yes | 0% |  |  |

Invariant samples: y15 d5700: strata: province Kyranada nobles 1775 pop 1615.3085153197317; y99 d36300: army-count-cap: Regnum of Vesica has 5 armies, cap 3; y99 d36330: army-count-cap: Regnum of Vesica has 5 armies, cap 3; y99 d36360: army-count-cap: Regnum of Vesica has 5 armies, cap 3; y99 d36390: army-count-cap: Regnum of Vesica has 5 armies, cap 3

## Biggest shifts against run 3 (1.4.6, seed r12)

At year 150, the latest year both runs reached. Previous verdict FAIL (5 red, 5 amber).

| Metric | Before | Now | Change |
|---|---|---|---|
| economy.stockMedian.wood | 5221.3 | 32k | +511% |
| population.provincePop | 4582.7 | 24k | +420% |
| population.plagueProvinces | 2 | 9 | +350% |
| economy.taxLevels.0 | 7 | 28 | +300% |
| nobles.nobleRevolts | 0 | 3 | +300% |

Checks worse than before: priceAtLimit green -> red, goalCompletion amber -> red. Better: none.

## Changed parameters

203 changed (first 30; all in params.json):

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
| Realms alive | 35 | 42 | 67 | 87 | 92 | 105 | 116 |
| Largest realm, % of provinces | 5.2 | 6.2 | 5.6 | 6.3 | 6.6 | 7.8 | 6.7 |
| Wars (total) | 49 | 105 | 266 | 472 | 637 | 756 | 907 |
| Wars running | 2 | 4 | 6 | 6 | 8 | 9 | 10 |
| Battles (total) | 578 | 1741 | 4330 | 7153 | 9328 | 10k | 12k |
| Provinces changed owner (total) | 190 | 373 | 642 | 997 | 1190 | 1350 | 1486 |
| Free cities conquered (total) | 5 | 16 | 44 | 64 | 70 | 73 | 76 |
| Rebellions (total) | 22 | 53 | 135 | 258 | 364 | 419 | 468 |
| Realms fallen (total) | 28 | 52 | 109 | 212 | 313 | 355 | 393 |
| World population | 993k | 1.41M | 2.97M | 4.74M | 7.25M | 10.95M | 16.06M |
| Median province pop | 3117.6 | 2656.7 | 3588.9 | 6822.6 | 11k | 18k | 24k |
| Median happiness | 49 | 51 | 50 | 54 | 53 | 58 | 59 |
| Median stability | 50.1 | 50.4 | 48.9 | 56.3 | 57.4 | 57.2 | 61 |
| Median legitimacy | 54.7 | 55.4 | 54.9 | 56 | 57 | 56.1 | 57.9 |
| Median honour | 51.5 | 58.5 | 55.7 | 61.8 | 61.3 | 61.9 | 58.2 |
| Median house loyalty | 49.6 | 49.5 | 49 | 37.5 | 41 | 43 | 47 |
| Median gold | 26k | 62k | 26k | 82k | 92k | 41k | 48k |
| Treasury, months of income (median) | 3.5 | 4.1 | 4.1 | 11.1 | 10 | 10.9 | 9.7 |
| Income per month (median) | 8216.8 | 13k | 6265.1 | 9077.6 | 8243.1 | 4838.1 | 7005.2 |
| University 5, days of income (median) | 33.4 | 42.3 | 64.3 | 35 | 35.1 | 55.8 | 87.4 |
| Corruption, % of income (median) | 0 | 0 | 0 | 0.6 | 0.4 | 0.6 | 0.6 |
| Coin factor (median) | 1.5 | 1.6 | 1.5 | 1.3 | 1.1 | 0.8 | 0.5 |
| World coin | 7.06M | 14.68M | 30.41M | 53.18M | 81.09M | 112.03M | 142.15M |
| Silver minted (total) | 1.46M | 6.24M | 18.66M | 38.07M | 64.19M | 93.77M | 122.85M |
| Coin paid in from abroad (total) | 9.55M | 38.43M | 121.63M | 240.73M | 361.35M | 461.51M | 547.22M |
| Realms in debt % | 0 | 0 | 4.5 | 1.2 | 4.4 | 3.8 | 2.6 |
| Food stock, months (median) | 2.8 | 3.6 | 3.5 | 3.3 | 2.8 | 2.8 | 1.9 |
| Food price | 0.4 | 0.4 | 0.4 | 0.4 | 0.4 | 0.4 | 0.4 |
| Wood price | 0.5 | 0.7 | 0.6 | 0.5 | 0.5 | 0.7 | 2.8 |
| Stone price | 0.6 | 0.6 | 0.7 | 0.7 | 0.6 | 0.9 | 1 |
| Iron price | 1.1 | 3.9 | 1.8 | 1.1 | 1.9 | 2.5 | 5.6 |
| AI war aims met % | 72 | 50.9 | 26.6 | 26.2 | 23.5 | 23.7 | 21.9 |
| Tech tree, leader % | 21 | 44.8 | 66.1 | 79.7 | 87.8 | 93.4 | 93.7 |
| Gunpowder realms | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| Largest faith, % of provinces | 48.4 | 49.4 | 49.2 | 49.2 | 50.4 | 51.5 | 52.2 |
| Living characters | 914 | 1190 | 2052 | 3453 | 4966 | 6264 | 6650 |
| ms per day (that year) | 14.4 | 23.4 | 46.3 | 73.1 | 91.9 | 102.6 | 130.1 |

## Events

Per 25-year period: wars 115 / 195 / 233 / 193 / 142 / 184; rebellions 53 / 82 / 123 / 106 / 55 / 49; realms fallen 52 / 57 / 103 / 101 / 42 / 38; treaties broken 64 / 126 / 93 / 78 / 81 / 154.

Wars by aim or goal: conquest 624, civil_war 435, independence 2, coalition 1.

All chronicle entries: event 18995, occupation 15235, treaty 13273, battle 11668, prisoners 9398, siege 5408, war_join 3870, festival 2043, economy 1746, federation 1375, war 1062, peace 846, private_war 772, great_power 705. Kept in events.jsonl: 7084.

Files: params.json, yearly.jsonl, decades.json, events.jsonl, health.json, summary.json. Compare any two runs: `node tools/journal-compare.mjs <dir> <runA> <runB>`.
