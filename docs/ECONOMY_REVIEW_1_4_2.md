# IMPERIUM economy review (after 1.4.2)

**Method:** one 50-year run (seed r12, Large, 40 AI), sampled every 5 years. Each figure is the median realm.
**Data and tool:** data in `docs/sim-results/1.4.2/econ-audit-r12-50y.json`; tool `tools/econ-audit.mjs`.
**Purchasing power** means how many days of the realm's own income a purchase costs.

## 1. What the numbers show
| Year | People per province | Gold/day | Wood/day | Iron/day | Building levels per province | University 5 (days of gold) | 1,000 Swordsmen (days of gold / iron) | Soldiers per 1,000 people | Wood stock / storage |
|---|---|---|---|---|---|---|---|---|---|
| 0 | 5,300 | 77 | 58 | 5 | 10 | 122 | 196 / 2,754 | 23 | 1,350 / 13,200 |
| 5 | 15,600 | 392 | 195 | 61 | 34 | 24 | 38 / 244 | 36 | 22,700 / 40,000 |
| 10 | 22,300 | 765 | 283 | 123 | 49 | 12 | 20 / 122 | 32 | 46,900 / 76,600 |
| 20 | 32,800 | 1,235 | 371 | 188 | 74 | 7 | 12 / 80 | 2-6 | 95,700 / 118,800 |
| 50 | 47,100 | 2,595 | 549 | 326 | 129 | 3.4 | 6 / 46 | 7 | 238,800 / 309,600 |

Research rates go from 3.5 civil and 1.7 military points a day to 25 and 29.

## 2. Diagnosis: six linked causes
1. **Population grows far too fast and too high.**
   - Provinces triple in 5 years and grow 9x by year 50. The approved target was 10-20 years to fill a province.
   - On top of the 1% a year natural growth, Farms/Houses bonuses and "settlers drawn by prosperity" stack up.
   - Houses add 3,750 people per level, so a province holds about 44,000.
2. **Everything is paid per worker.** Food, materials, markets and tax are all linear in workers, so income follows population: gold is up 34x by year 50.
3. **Costs stop growing.**
   - A building level costs 1.35-1.57x the previous one, but levels stop at 10.
   - Median provinces have 129 building levels by year 50, nearly fully built out.
   - Technology gold is trivial: under one day of income from year 5 onward.
4. **Armies don't grow with the realm.**
   - Army caps are fixed: 5,000 men plus 1,000 per Palace level, and 2 armies plus 1 per 3 War Academy levels.
   - Soldiers per 1,000 people fall from 23-47 to about 7. Military spending, the natural sink of a war game, stays small.
5. **Materials have no lasting sink.** Once buildings are maxed, wood, stone and iron pile up close to the storage cap. Market prices sit at the floor because everyone over-produces.
6. **The only big gold sink is building upkeep**, at 59% of income by year 50. It grows with buildings, not with the economy, so once building stops the surplus has nowhere to go.

**Net effect:** purchasing power rises about 30-40x over 50 years. A purchase that is a real decision at the start (a University for four months of income) becomes pocket change (three days).

## 3. Design principles (proposed)
- **P1. Decisions stay decisions.** Typical purchases cost a similar number of days of income all game: a building level 20-60 days, a 1,000-man regiment 30-90 days.
- **P2. Development takes a century.** A core province is fully built around years 80-100, not 40-50.
- **P3. Population grows steadily, not explosively.** A province fills in 30-50 years, and its ceiling is about 3-4x its starting size, not 9x.
- **P4. Every resource keeps a use.** Wood, stone and iron are needed for upkeep, armies and fleets after buildings are done.
- **P5. Military size follows the realm.** A larger, richer realm fields more men, so military spending grows with income.
- **P6. Early game feel is kept.** Per-worker output and starting stocks stay as they are, and changes bite mostly in the mid and late game.

## 4. Proposed changes (to be prototyped and measured before shipping)
| | Change | Numbers | Expected effect |
|---|---|---|---|
| A | Lower the population ceiling | Houses +1,500 per level (was 3,750). Settler inflow halved. Farms/Houses growth bonus halved. | About 18,000 people per province at most (3.4x the start). Filling takes about 40 years. The late economy shrinks about 2.5x. Speed improves. |
| B | Steeper building costs | Cost growth per level +0.12 for every building (e.g. Farms 1.35 to 1.47, Palace 1.52 to 1.64). | Level 10 costs about 2.5-3x more. Full build-out moves toward years 80-100. |
| C | Materials in upkeep | Building upkeep becomes 2% a month of the level's gold and 1% of its wood and stone. Fortresses also need iron. | Wood and stone stay useful. Stockpiles stop sitting at the cap, and market prices can leave the floor. |
| D | Armies scale with population (optional) | Army size cap = the larger of today's cap and 1.5% of the realm's population. | Large realms can field and pay for real armies. Gold has a military outlet. War weight grows with size. |
| E | Technology resource costs keep pace | Technology resource growth 1.4 to 1.55 per level (points unchanged). | Research gold stays a real cost in the mid game. |

**How I would test it:**
- Build A, B and C, plus D and E if approved, behind the existing balance constants.
- Run one 50-year game and put the same table side by side with this one.
- Check targets: provinces about 60-70% built at year 50, typical purchases within P1, and no stock at the cap.
- Save version unchanged: saves only need the new constants, and existing buildings and people stay.
