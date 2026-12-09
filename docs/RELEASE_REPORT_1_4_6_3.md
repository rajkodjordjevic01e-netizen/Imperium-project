# IMPERIUM 1.4.6.3: the AI manages happiness, and more tribes

Built on 1.4.6.2 (UI and audio included). AI changes only, plus the tribe count rule. No other game rule changed.
Tag v1.4.6.3, branch patch-1.4.6.3. Decisions D-159 to D-162. 221 tests pass. Save version unchanged (15).

**Note on versions:** 1.4.6.4 (the Serbian translation pass) was built in parallel, also on 1.4.6.2, so it does not contain these AI changes, and this build does not contain the Serbian pass. Merging them is a small job:
- two changelog/decision-log conflicts
- Serbian for the 3 new AI log lines: tax relief, food purchase, peace reasoning

The decision numbers here (D-159 to D-162) already follow 1.4.6.4's.

## Verdict in one paragraph

The rising data confirmed Rajko's reading: **taxes were not the cause.** In 78% of the risings the province was already on Very Low tax. The drivers were famine, war weariness pulling realm stability under 35, fresh conquest, and debt.

The new AI behaviour removes famine and halves the risings in the first 20 years (70 to 37). Over 150 years, rebellions are only slightly lower: 480 down to 468. The rest of the change went into a much bigger world:
- population 5.6M up to 16.1M
- AI-declared wars 319 up to 470
- battles 10,682 up to 11,642

The share of wars that are civil wars fell from 53% to 41%. War aims met got worse, 33% down to 22%, and the sim is slower: 61 to 70 ms per day.

## What changed

1. **Taxes under stress (D-159).** Every tax band is judged for the war weariness the realm should expect:
   - the average peak of its own last wars (25 before its first war)
   - at least that much when at war or preparing one
   - scaled by threat in peace

   Rules for raising and relieving:
   - A raise must keep the province's stressed happiness at 33 or more, and the realm's stressed stability at 37 or more. Unrest grows below happiness 30 and below stability 35.
   - A realm under the stability line relieves first the provinces that buy stability cheapest.
   - Lost growth is now priced past the 5-year horizon.
2. **Food against famine (D-160).** When the granary would run dry within 45 days, the AI buys 60 days of shortfall on the world market, before any other spending.
3. **Peace prices the risings (D-161).** Each month of war is charged the extra chance of risings that its exhaustion brings over the next quarter. The rate is learned per realm.
4. **Tribes = starting realms / 5 (D-162).** Rounded, between 4 and 12, fixed at world generation, as many as the barbarian camps allow:
   - 20 realms: 4 tribes
   - 30 realms: 6
   - 41 realms: 8
   - 60 realms: 12

   Old saves keep their tribes.

## 150-year run (seed r12, large, 40 AI): run-004 against run-003 (1.4.6)

| Measure | 1.4.6 | 1.4.6.3 |
|---|---|---|
| Rebellions y20 / y50 / y100 / y150 | 70 / 139 / 376 / 480 | **37** / 135 / 364 / **468** |
| Civil wars (share of all wars) | 437 of 828 (53%) | 435 of 1,062 (**41%**) |
| Conquest wars | 390 | **624** |
| Wars declared by the AI | 319 | 470 |
| Battles y100 / y150 | 7,397 / 10,682 | **9,328 / 11,642** |
| Conquests (province changes by war) y150 | 68 | 76 |
| World population y50 / y100 / y150 | 1.4M / 3.1M / 5.6M | **3.0M / 7.3M / 16.1M** |
| Median happiness y150 | 51.7 | **59** |
| Median stability y150 | 63.1 | 61 |
| Realms on Very Low tax / Extortionate (y150) | 7 / 75 of 109 | 28 / 51 of 116 |
| Treasury, months of income y150 | 14.7 | **9.7** |
| Realms in debt y150 | 2.8% | 2.6% |
| Corruption | 4% | 0.6% |
| War aims met | 33% | **22%** (worse) |
| ms per game day | 61 | 70 (worse) |
| Save/load identical | yes | yes |
| Verdict | FAIL, 5 red | FAIL, 7 red |

The 7 reds:
- invariants: nobles above population in one province from y15, a stale field that the game clamps on read; army-count cap in a few realms from y99
- army over its size cap
- iron and wood at their price cap from y102
- early treasury
- slowest day
- war aims
- ms per day

**Warbands (mercenaries)** with 8 tribes instead of 6:

| | 1.4.6 | 1.4.6.3 |
|---|---|---|
| Hires | 39 | 63 |
| Gold | 117k | 189k |

That is about 4 hires a decade instead of 2.6.

**Taxes late in the game:** 51 of 116 realms are still at Extortionate at y150. By then their provinces are large and content (happiness 59, stability 61), so the stress test allows it. These realms are not the ones that rise.

## Why the risings came back after year 40

Famine is gone, and the AI eases taxes and weighs risings at peace. But it now fights 47% more wars, and each conquest brings "Recently conquered" (-30 happiness) and war weariness. In the 20-year replay with the full change, war weariness is the top cause:
- present in 93% of risings
- median weariness 62
- −20 stability

Recent conquest is next. The remaining lever is the war decision itself: how much weariness a planned war will really cost. The plan's estimate (about 10 points) is far below what wars actually reach (about 60). That would be the next step if Rajko wants it.

## The rising breakdown (replay of seed r12, years 1-20, the day before each rising)

### A. Tax change only (first step of 1.4.6.3): 67 risings

#### Happiness the day before (average over all risings)

Median happiness 13; median unrest 150; unrest still rising in 25 (37%).

| Cause | Average points | Share of risings where present |
|---|---|---|
| Famine | -17.5 | 46% |
| Recently conquered | -10.7 | 49% |
| War exhaustion | -10.6 | 97% |
| Stability | -6.8 | 100% |
| Other cultures | -3.4 | 57% |
| Colony distance | -1.7 | 48% |
| No firewood | -1.3 | 25% |
| Foreign culture (100% not accepted) | -0.6 | 12% |
| Quarry and mine work | -0.4 | 37% |
| Foreign culture (96% not accepted) | -0.4 | 7% |
| Taxes: Very High | -0.3 | 1% |
| Foreign culture (99% not accepted) | -0.2 | 4% |
| Foreign culture (97% not accepted) | -0.2 | 4% |
| Foreign culture (95% not accepted) | -0.1 | 3% |
| Taxes: High | -0.1 | 1% |
| Foreign faith (tolerated) | -0.1 | 1% |
| Foreign culture (92% not accepted) | -0.1 | 1% |
| Foreign culture (98% not accepted) | -0.1 | 1% |
| Clergy | +0.0 | 1% |
| University | +0.0 | 1% |
| Garrison | +0.2 | 16% |
| Temple | +0.3 | 6% |
| Taxes: Low | +0.4 | 6% |
| Fortress | +0.4 | 16% |
| Town hall | +0.5 | 16% |
| Houses | +1.1 | 99% |
| Honour | +1.1 | 64% |
| Kingdom modifiers | +2.9 | 30% |
| State faith | +3.9 | 99% |
| Integration effort | +4.5 | 57% |
| Taxes: Very Low | +9.3 | 78% |
| Base | +47.0 | 100% |

#### Realm stability the day before

Median stability 15 (below 35 in 82%: a weak crown adds unrest even in content provinces). Median war exhaustion 37; median legitimacy 58.

| Stability part | Average |
|---|---|
| War exhaustion | -14.8 |
| Famine | -8.9 |
| Average happiness | -6.9 |
| Foreign subjects | -6.1 |
| Debt | -6.0 |
| Recent reform | -2.5 |
| Size of the realm | -2.0 |
| Doubted crown | -0.4 |
| Legitimacy | +1.8 |
| Government & laws | +6.6 |
| Base | +50.0 |

#### What the AI had done (or not)

- Tax band in the province: Very Low 52, Low 4, Moderate 9, High 1, Very High 1.
- Taxes cut in the last 6 months of trouble: 22; raised: 3; unchanged or no record: 42.
- Garrison at the 3% that halves the revolt chance: 18 (27%); none at all: 49. Realms with no soldiers at all: 36.
- Province on the AI's hot list (flagged for garrison and tax relief): 56 (84%). Home-front guard breached: 67.
- Temple in the province: 4; Town Hall: 11; Fortress: 11.
- Treasury the day before, median months of income: 0.8. Gold for relief was there in 0 cases (3+ months).
- AI plan that day: develop 37, defend 22, prepare 5, war 3.

### B. Full 1.4.6.3 (taxes + food + peace): 30 risings

#### Happiness the day before (average over all risings)

Median happiness 24.5; median unrest 146.0; unrest still rising in 8 (27%).

| Cause | Average points | Share of risings where present |
|---|---|---|
| War exhaustion | -14.5 | 93% |
| Recently conquered | -8.8 | 33% |
| Stability | -4.7 | 93% |
| Other cultures | -3.2 | 53% |
| Famine | -2.7 | 7% |
| Colony distance | -1.2 | 37% |
| Quarry and mine work | -1.1 | 60% |
| Foreign faith | -1.0 | 10% |
| Foreign culture (100% not accepted) | -0.5 | 10% |
| Devastation | -0.4 | 7% |
| Overcrowding | -0.4 | 3% |
| Honour | -0.3 | 83% |
| Foreign culture (98% not accepted) | -0.2 | 3% |
| Foreign culture (99% not accepted) | -0.2 | 3% |
| Garrison | +0.1 | 7% |
| Temple | +0.1 | 3% |
| Town hall | +0.3 | 13% |
| Fortress | +0.5 | 13% |
| Taxes: Low | +0.6 | 10% |
| Houses | +1.1 | 100% |
| Integration effort | +2.7 | 33% |
| Kingdom modifiers | +3.0 | 37% |
| State faith | +3.6 | 90% |
| Taxes: Very Low | +9.2 | 77% |
| Base | +47.0 | 100% |

#### Realm stability the day before

Median stability 21.5 (below 35 in 67%: a weak crown adds unrest even in content provinces). Median war exhaustion 62.5; median legitimacy 54.0.

| Stability part | Average |
|---|---|
| War exhaustion | -20.3 |
| Foreign subjects | -3.3 |
| Average happiness | -3.1 |
| Famine | -1.3 |
| Debt | -1.0 |
| Recent reform | -1.0 |
| Size of the realm | -0.8 |
| Doubted crown | -0.3 |
| Legitimacy | +1.0 |
| Government & laws | +5.7 |
| Base | +50.0 |

#### What the AI had done (or not)

- Tax band in the province: Very Low 23, Low 4, Moderate 3.
- Taxes cut in the last 6 months of trouble: 16; raised: 0; unchanged or no record: 14.
- Garrison at the 3% that halves the revolt chance: 3 (10%); none at all: 27. Realms with no soldiers at all: 11.
- Province on the AI's hot list (flagged for garrison and tax relief): 29 (97%). Home-front guard breached: 29.
- Temple in the province: 1; Town Hall: 4; Fortress: 4.
- Treasury the day before, median months of income: 1.15. Gold for relief was there in 1 cases (3+ months).
- AI plan that day: develop 12, defend 9, prepare 4, war 3, coalition 2.

Raw records are in docs/sim-results/1.4.6.3/ (one JSON line per rising, with a 6-month trail).
