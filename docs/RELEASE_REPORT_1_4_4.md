# IMPERIUM 1.4.4 release report: economy 2 "Land, Labour, Market"

Date: 2026-12-08. Branch `patch-1.4.4` (from v1.4.3), tag `v1.4.4`. Playable zip: `imperium-1.4.4.zip`. The 1.4.3 zip is untouched and stays the fallback.

## Verdict

**Mostly a pass, with two late-game imbalances.** Nothing piles up, the AI stays solvent, and the game runs about twice as fast as 1.4.2. Purchase costs in days of income still fall: steeply in the first 30 years (70 to 16 days for University 5) while realms grow and the AI raises taxes, then roughly flat (10-13 days) from year 50 to 100. From year 70 on, food is in glut (world price 0.2, 40% of base) and iron sits at the world price cap (5.6). Both have clear one-number fixes, listed below; I have not applied them, because they need one more long run and your go.

## What changed

- **Removed:** the 1.4.3 land ceiling, job tiers, Land Works, the realm price index and the manual trading role of the market.
- **Player input:** buildings, the capital's worker sliders (Food, Wood, Stone, Iron, Trade) and the tax rate. Other provinces staff themselves.
- **Land and labour:** each sector in each province follows one smooth curve, output = rate × crowd × (1 − e^(−workers/crowd)). The first hands produce most, each further one a little less, never zero. Terrain sets the rate. Production buildings give +8% per level; Farms and Harbor also push the food crowd back 10% per level.
- **Food decides population:** 0.02 food per person a day. There is no cap.
  - Growth per year = natural growth × contentment + 3% × (food ratio − 1) + 0.08% per Houses level.
  - Above shelter (2,500 per Houses level), births fall 30% and people are unhappier.
  - Empty stores bring famine.
- **Automatic realm market:**
  - Each realm's price = world price × its own scarcity.
  - Every month it sells what is above 150 days of use (or 80% of storage) and buys what falls under 30 days.
  - The crown takes duty on sales.
  - The world price follows the world's stock.
- **Gold:** tax = output value at realm prices × tax share (8-32% by tax level), +3% per Town Hall level. Building gold prices follow world material prices. Missing materials are bought automatically when you order a building.
- **AI:** plans food for the whole realm first, puts every other worker where the next one is worth most, and builds Houses when crowded.
- **Saves:** version 12. 1.4.3 saves load, Land Works are refunded in full, and old sliders are re-planned.
- Government rework renumbered to 1.4.5.

## The 100-year run

Seed r12, Large, 40 AI, observer. Results: 0 invariant violations, 0 army-cap breaches, and save/load is deterministic. Raw data is in `docs/sim-results/1.4.4/`.

The figures are medians per realm unless marked. Stock is a share of storage, as food / wood / stone / iron.

| Year | People per province | Gold a day | University 5 (days of income) | Stock (% of storage) | World prices f / w / s / i | ms per day | Realms in debt | Happiness | Gunpowder (qualified / started / best %) |
|---|---|---|---|---|---|---|---|---|---|
| 5 | 5,353 | 140 | 70 | 63 / 28 / 10 / 4 | 0.78 / 0.74 / 1.07 / 1.20 | 6.7 | 1 of 41 | 63 | 0 / 0 / 0 |
| 25 | 6,918 | 439 | 23 | 60 / 15 / 6 / 2 | 0.59 / 0.86 / 1.10 / 1.21 | 10.1 | 2 of 49 | 62 | 0 / 0 / 0 |
| 50 | 11,457 | 612 | 13 | 60 / 10 / 4 / 2 | 0.40 / 0.70 / 0.67 / 1.46 | 15.1 | 2 of 61 | 70 | 0 / 0 / 0 |
| 75 | 22,148 | 1,603 | 10.5 | 60 / 10 / 3 / 2 | 0.21 / 2.24 / 1.50 / 5.60 | 18.4 | 1 of 53 | 80 | 10 / 2 / 18 |
| 100 | 31,720 | 1,755 | 9.9 | 60 / 2 / 3 / 1 | 0.20 / 2.80 / 2.10 / 5.60 | 21.7 | 6 of 63 | 71 | 35 / 10 / 53 |

Base prices are food 0.5, wood 0.7, stone 0.9 and iron 1.4.

- **Wars and rebellions:** 10 wars and 2 rebellions by year 5, 60 and 28 by year 25, 163 and 93 by year 50, 214 and 107 by year 75, and 261 and 126 by year 100.
- **Treasury:** the median realm holds 1.3-4 months of income, so there is no hoarding.
- **Population:** people per province grow about 1.8% a year and level off near 31,000 from year 90 (30,951 at year 90, 31,720 at year 100). That is the land and labour curve limiting growth by itself, with no cap. World population grows 16x, mostly because colonies fill empty land (about 180 owned provinces at year 5, about 490 at year 100).
- **Gunpowder:** the first realms qualify around year 60. The best research reaches 53% at year 100 and gains about 1.4 points a year, so first Gunpowder comes around year 130.

### Against 1.4.2 and 1.4.3

1.4.2 and 1.4.3 were measured over 50 years; the 1.4.2 100-year report gives 44 ms per day at year 100.

| Year 50 | 1.4.2 | 1.4.3 | 1.4.4 |
|---|---|---|---|
| People per province | 47,094 | 14,697 | 11,457 |
| Gold a day | 2,595 | 799 | 612 |
| University 5 (days of income) | 3.4 | 11 | 13.3 |
| Stock, food / wood / stone / iron | 72 / 77 / 85 / 70% | 84 / 83 / 83 / 52% | 60 / 10 / 4 / 2% |
| ms per day | 43 | 22 | 15 |

## Against the yardstick

- **No good piling up: met.** Materials no longer pile up; food stops at the realm's sell level.
- **AI solvent: met.** 0-6 realms are in debt at any time, out of 41-63.
- **Purchase cost roughly flat: partly met.** University 5 falls from 70 to 16 days of income in the first 30 years, then holds at 10-13. The early drop comes from realms growing (more provinces) and the AI raising tax from Moderate to Very High (16% to 25% of output value).

## Open issues (not fixed; need your go and one more long run)

1. **Food glut late (High).**
   - *What happens:* the realm food plan aims for 1.0-1.35 times what is eaten, so realms grow food beyond need and sell it. The world food price falls to 0.2 by year 75.
   - *Fix:* aim for 1.0-1.15.
2. **Materials scarce late, iron at the price cap (Medium).**
   - *What happens:* wood, stone and iron crews have a fixed crowd per province, while use grows with population. By year 75 wood is 3x base and iron is at the 4x cap. Building gold prices sit at the 2x material cap.
   - *This is the "nature" side working:* people outgrow the forest and the mine.
   - *Fix:* crowd for wood and stone also grows a little with population (more hands find more trees), or Lumber Mill, Quarry and Iron Mine push their crowd back 10% per level as Farms do.
3. **Early drop in purchase cost (Low).** Realms grow and the AI moves to Very High tax by year 20. Building prices could follow realm size, but that is a limiter of the kind you rejected, so I left it.

## How to run

Unzip, then run `node tools/serve.js 8080` and open http://localhost:8080. Tests: `npm test` (187 pass). Browser smoke test: 0 errors.
