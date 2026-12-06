# IMPERIUM 1.1 — 50-year simulation findings (2026-12-06)

Build: patch-1.1 at commit 9217df2 (battles, sieges, strata, growth rework, army caps, free garrisons).
Simulator: `tools/simulate.js`, now also checking nobles <= population and army size caps every month.

| Run | World | AI | Mode | Reached |
|---|---|---|---|---|
| s50-c | Medium | 40 | AI-managed player | 50 years (complete) |
| s50-a | Medium | 40 | observer | year 28 (stopped by the 10-minute run limit) |
| s50-b | Large | 50 | observer | year 29 (stopped) |
| s50-d | Extreme | 80 | observer | year 13 (stopped) |

Raw data: `docs/sim-results/1.1/sim-s50-c-auto-50y.json`; the partial runs agree with it on every trend below.

## Healthy
- 0 invariant violations in 50 years (no negative stocks, no orphan provinces/armies, nobles never exceed population).
- Army size caps were never exceeded by any AI army.
- Save/load stays deterministic after 50 years (save is 5.4 MB).
- The world stays alive: 126 wars, 114 peaces, 1,271 battles, 12 rebellions, 37 successions, 201 government changes. The AI-managed player survived with 10 provinces.
- Population growth now levels off: 1.0M -> 9.7M (year 10) -> 16.4M (year 20) -> 20.6M (year 40, flat). Provinces fill in about 20-25 years, close to the 10-20 year target.
- Nobles stay a small elite: 2.4% to 5.1% of population.

## Problems found (to fix in the 1.1 economy pass)
1. **Gold hoarding.** Median treasury is 390k by year 10 and about 2M from year 20 on (richest 6.5M). The AI has nothing worth spending on, so gold stops mattering. Fix: monthly upkeep scaling, real gold sinks (Arsenal, fleets, building maintenance), AI spending its reserves, inflation-style penalty on huge treasuries.
2. **Resource prices collapse to the floor.** Food sits at the 0.13 floor from year 15; wood, stone and iron fall to 0.18/0.23/0.35 by year 30. Supply far outruns demand. Fix: workforce sliders (production tied to workers), more iron uses, raise the floor logic, AI buying before wars.
3. **Gunpowder spreads to everyone.** 35 of 41 realms had it by year 20 and all 41 by year 30. With research rebalance (x1.5 points per level, x3 for gunpowder) and the Arsenal requirement it should stay rare.
4. **Happiness and stability drift too high.** Median happiness 86 and stability ~80 from year 20, so rebellions dry up (none after year 15). Needs stronger late pressure (crowding, upkeep, war exhaustion).
5. **Conquerors lose, builders win.** Conqueror AIs average 5.6 provinces vs 13+ for diplomats, defenders and merchants; the top realm is again a merchant. Few realms ever fall (12 of 53). Conquest needs to pay off better and peaceful snowballing needs a brake.
6. **Late-game slowdown.** Day time grows from ~7 ms in year 1 to 35-55 ms after year 15 (spikes to 0.5 s), driven by many more and bigger armies (48 -> 177, avg 7,300 men) and living characters growing without limit (365 -> 3,901). Extreme was too slow to finish. Fix: profile and cap/prune old characters, cheaper AI army planning, update distant AI less often.
7. Bookkeeping: the "conquests" and "annexations" counters read 0 although provinces change hands; the event names need checking.

Next sim round runs after the economy pass, with all four worlds run to 50 years.
