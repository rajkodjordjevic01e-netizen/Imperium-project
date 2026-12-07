# IMPERIUM 1.4.2: two 100-year runs

Two runs on Large maps with 40 AI realms, using seeds "r12" and "m7". Raw data is in `docs/sim-results/1.4.2-100y/`.

## Health: no bugs found
| | r12 | m7 |
|---|---|---|
| Invariant flags (checked every 30 days) | 0 | 0 |
| Save/load gives identical state | yes | yes |
| Army-over-cap checks | 1 (single case since year 30) | 0 |
| Characters created from nothing | 0 | 0 |
| Living characters, year 100 | 3,215 | 3,160 |
| Speed, average / year 100 | 43 / 43 ms per day | 44 / 44 ms per day |
| Slowest single day | 1.1 s | 0.8 s |

## Anomalies
1. **Gunpowder never starts.** Nobody had researched or even begun Gunpowder by year 100, although 45 realms meet its technology requirements.
   - *Cause:* a 1.1 AI rule starts Gunpowder only when no other military technology is left. Since the 1.4.2 slowdown that never happens, because the leader still has 10% of the tree unresearched at year 100.
   - *Arithmetic:* Gunpowder costs 800,000 points. The leader makes about 47-57 military points a day from year 60, so the research takes about 40-45 years.
   - *Effect:* a realm that started once it was ready (about year 55-60) would finish around year 100. That matches the target, so the cost is right and only the AI rule blocks it.
2. **Happiness creeps up late.** The median is 75-78 at year 50 and 81-86 at years 60-100, against a target of 55-70. Stability follows it to 77-79.
3. **Threat rises without matching coalitions.** The highest threat reaches 80-84 by year 100, but only 1-2 coalitions are active at a time. There were 102 and 41 coalition events over the century.
4. **Late slowdown:** from 25 ms per game day at year 50 to 44 at year 100. 13,000-15,000 days took over 40 ms. The probable cause is the growing number of living characters (3,200) and realms (57-67).
5. **Telemetry gap.** The "conquests" counter only counts free cities taken (3 and 11 in total). Land ceded at peace is not counted, so conquest volume is not measurable yet.

## Healthy trends
- **Research:** the leader has 68% of the tree at year 50 and 88-90% at year 100. The median realm has 53-55% and 76-78%.
- **Wars:** 242 and 347 in total, steady through the century. Civil wars are about half of them. There were 138 and 209 rebellions, and 17-26 vassals at the end.
- **Gold:** treasuries stay at 2-3 months of income, and corruption never triggers. Absolute gold is 400,000-500,000 because incomes are large.
- **Population:** grows fast until year 50 (20 million), then levels off at 24 million.
- **Food:** prices stay near the floor (0.16-0.23), as known.
- **Ranks:** 32-34 realms are above their base rank from year 40 onward.
- **Governments:** Feudal Monarchy dominates (48-58 realms). There are a few Absolute Monarchies and 1-2 Imperial Administrations. No realm ever became a Merchant Republic, Theocracy or Commonwealth, which is input for the 1.4.3 government rework.
