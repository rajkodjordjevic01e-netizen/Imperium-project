# IMPERIUM 1.4.7: The Peace Table

Built on 1.4.6.6. Tag v1.4.7, branch patch-1.4.7. Decisions D-166 to D-179. 242 tests pass (16 new). Save version 16; old saves load. Every new string has Serbian. Design: imperium-docs/DESIGN_1_4_7_DIPLOMACY.md. Next: 1.4.8 cleanup release, governments in 1.4.9.

## Verdict in one paragraph

**All three features work in the 150-year run, but the world became much more warlike and the game much slower.**
- The AI uses the peace table well: 29% of peaces carry two or more terms, and land, gold, reparations, broken alliances and renounced claims all appear.
- Federations grow, vote, fill their vaults and fight together.
- Every AI realm picks its own rival.

The price:
- Wars rose from 369 to 983 and rebellions from 209 to 543.
- Median war weariness at year 150 is 60, against 0 in 1.4.6.6.
- 120 realms are alive at the end instead of 60, so there are 12,000 living characters instead of 2,500.
- The game ran at 271 ms per day at the end, against 43 in 1.4.6.6.

I recommend a 1.4.7.1 fix before going on; see the end.

## What changed

1. **Peace table (D-166, D-167).**
   - A peace combines several terms up to the war score, with the approved costs.
   - Casus belli, sphere and Negotiation modifiers apply term by term.
   - The diplomacy screen builds an offer term by term. It shows each term's cost and why, the war-score budget, and the other side's likely answer.
   - AI winners pick the terms worth most per war-score point and fill what is left with gold. AI losers offer the winner's own picks at 80% of the score.
2. **Fix (D-168):** the AI valued occupied enemy land at nothing, so it never asked for provinces in peace. This bug dated from 1.4.6.
3. **Release a province (D-169):** the noble house that holds the province takes the throne of a new realm.
4. **Federations.**
   - Founded by two allies, or by two realms at +50 opinion of each other (D-170). New members by council vote. Member cap = living realms / 6 (3 to 10).
   - The vault has 11 levels with milestones, raised by council vote (D-171, D-172, D-175, D-177).
   - Dues are 5% of income, plus up to 25% voluntary. Arrears cost cohesion.
   - Withdrawals and 2% loans.
   - Player-only Embezzle for the president (D-173).
   - Federation wars against a realm, a coalition or a rival federation (D-174).
   - Rival federations: -10 opinion and a standing casus belli (D-176).
   - The Federation screen and the right-click menu are updated.
5. **Chosen rivals (D-179).** Nobody is assigned a rival.
   - Grace: 12 months at the start, and 1 month after a rival dies or becomes tied to you.
   - After the grace, a realm without a rival loses 0.5 legitimacy and 1 prestige a month.
   - The AI names the rival worth most to it (+20% war score against a likely target, minus the goodwill it gives up). It may change rival after 10 years.

## 150-year run (seed r12, large, 40 AI): run-006 against run-005 (1.4.6.6)

| Measure | 1.4.6.6 | 1.4.7 |
|---|---|---|
| Wars, total y50 / y100 / y150 | 190 / 301 / 369 | 257 / 694 / 983 |
| Wars declared by the AI | 179 | 489 |
| Federation wars | 0 | 106 |
| Battles y150 | 8,076 | 16,467 |
| Provinces changed owner | 955 | 1,882 |
| Rebellions y50 / y100 / y150 | 121 / 175 / 209 | 152 / 413 / 543 |
| Median war weariness y50 / y100 / y150 | 18 / 0 / 0 | 31 / 35 / 60 |
| Realms alive y150 (fallen in total) | 60 (190) | 120 (486) |
| Living characters y150 | 2,515 | 12,104 |
| ms per game day, last year | 43 | 271 |
| World population y150 | 11.6M | 10.3M |
| Median happiness / stability y150 | 54 / 61 | 57 / 49 |
| Treasury, months of income y150 | 15.5 | 8.8 |
| War aims met | 29% | 37% |
| Coin paid in from abroad (total) | 368M | 693M |
| Save/load identical | yes | yes |
| Verdict | FAIL, 4 red | FAIL, 6 red |

The 6 reds: invariants and army over its cap (both were red before), treasury months (red only in years 1 to 2), slowest day, population growth, and ms per day.

**Peace table:**
- 782 peaces, 227 of them with several terms.
- Terms used: cede 170, gold 156, break alliance 97, claims 76, humiliate 60, reparations 43, release province 26, release vassal 24, leave federation 10, prisoners 9.

**Federations:**
- 18 federations at year 150, with 2 to 9 members each.
- The first vault reached level 10 by year 50. At year 150, 7 of 18 vaults are at level 11 and 11 of 18 are at level 8 (common defence) or higher.
- 486 withdrawals, 8 loans, 31 members in arrears, no federation over its member cap.

**Rivals:** the AI named a rival 570 times and changed rival 135 times. Over the whole run, realms spent only 1,028 months in total without a rival, mostly young rebel realms in their grace period.

## Why the world got hotter (my reading, not yet checked with a replay)

- **Federations pull everyone into wars.** A federation war takes every member in, up to 10 realms. Common defence (vault level 8) does the same whenever a member is attacked, with no honour cost. Most vaults reach level 8 during the run.
  - Joins to wars went from 1,399 to 5,856.
  - Coalition entries went from 3,125 to 7,765. From vault level 11 a federation counts as one Great Power, so coalitions form against whole federations.
- **Peace now pays.** Winners take land, gold and reparations together, and the fixed occupied-land bug makes conquest worth more to the AI. AI-declared wars went from 179 to 489, and war aims met rose from 29% to 37%.
- **The rest follows.** More war leads to more weariness, which leads to more risings and more rebel realms, which means more characters and a slower game.
- **Federation trade milestones moved a lot of coin.** The merchant coin flow measured at year 150 rose from 7k to 290k. This needs a look.

## Recommendation for 1.4.7.1

1. Replay the r12 game to measure where the weariness comes from: wars a realm started, federation wars, common defence, coalitions.
2. Then make the smallest fix the data supports. Likely candidates:
   - Common defence only for defensive wars the member did not provoke.
   - Federation wars need the council to vote on the war's cost.
   - Slower vault growth, for example level costs counted against the federation's combined income.
3. Rerun 150 years against run-005 and run-006.

The game slowdown should mostly go away with fewer rebel realms. Character count per realm is the next thing to look at if it does not.

Journal: imperium-sims/journal/run-006_1.4.7_r12_150y (report.md). Full comparison:
```
| Metric | y25 A | y25 B | y50 A | y50 B | y75 A | y75 B | y100 A | y100 B | y150 A | y150 B |
|---|---|---|---|---|---|---|---|---|---|---|
| Realms alive | 39 | 46 | 56 | 67 | 59 | 96 | 56 | 119 | 60 | 120 |
| Largest realm, % of provinces | 4.7 | 9.6 | 7.3 | 6.6 | 7.6 | 5.2 | 7.5 | 6.4 | 7.4 | 4.1 |
| Wars (total) | 33 | 98 | 190 | 257 | 282 | 456 | 301 | 694 | 369 | 983 |
| Wars running | 0 | 4 | 7 | 2 | 2 | 9 | 1 | 8 | 2 | 12 |
| Battles (total) | 645 | 1856 | 3759 | 4368 | 5880 | 8345 | 6315 | 12k | 8076 | 16k |
| Provinces changed owner (total) | 234 | 398 | 631 | 720 | 814 | 1078 | 842 | 1409 | 955 | 1882 |
| Free cities conquered (total) | 5 | 19 | 30 | 45 | 42 | 61 | 45 | 69 | 48 | 76 |
| Rebellions (total) | 12 | 57 | 121 | 152 | 166 | 271 | 175 | 413 | 209 | 543 |
| Realms fallen (total) | 14 | 57 | 106 | 138 | 148 | 228 | 160 | 348 | 190 | 486 |
| World population | 1.17M | 1.32M | 2.24M | 2.48M | 3.44M | 3.85M | 5.52M | 5.68M | 11.61M | 10.28M |
| Median province pop | 2830.6 | 2533.4 | 3090.9 | 3029.7 | 4360.6 | 4552 | 6596.4 | 7655 | 15k | 15k |
| Median happiness | 47 | 49 | 50 | 50 | 52 | 51 | 53 | 54 | 54 | 57 |
| Median stability | 54 | 48.6 | 47.1 | 48 | 60.8 | 54 | 61.3 | 52.7 | 61.1 | 49.1 |
| Median legitimacy | 56.5 | 55.5 | 54.9 | 55.6 | 56.6 | 57.2 | 58.2 | 56.2 | 59.9 | 57.6 |
| Median honour | 63.5 | 59.1 | 58.9 | 61.2 | 66.9 | 57.3 | 79.8 | 62.8 | 100 | 64.4 |
| Median house loyalty | 45.9 | 47.2 | 50.2 | 46.8 | 47 | 43.8 | 50.3 | 45.3 | 48.3 | 44.3 |
| Median gold | 132k | 32k | 14k | 25k | 71k | 30k | 81k | 70k | 154k | 89k |
| Treasury, months of income (median) | 10 | 5.1 | 2.5 | 2.8 | 9.6 | 3.8 | 10.8 | 12.8 | 15.5 | 8.8 |
| Income per month (median) | 11k | 9886.8 | 6502.6 | 6698.2 | 9355.6 | 6903.7 | 8907.7 | 6046.6 | 10k | 14k |
| University 5, days of income (median) | 22.3 | 31.8 | 95.5 | 48.5 | 24 | 51.4 | 56 | 42.9 | 31.6 | 55 |
| Corruption, % of income (median) | 0.9 | 0 | 0 | 0 | 0.3 | 0 | 3.2 | 1.1 | 4 | 0.6 |
| Coin factor (median) | 1.7 | 1.9 | 1.2 | 1.5 | 1.3 | 1.6 | 0.8 | 1.4 | 0.7 | 1 |
| World coin | 15.54M | 14.16M | 30.56M | 28.90M | 50.83M | 48.14M | 77.64M | 72.73M | 132.01M | 128.38M |
| Silver minted (total) | 7.30M | 5.98M | 18.38M | 16.96M | 35.54M | 33.19M | 58.71M | 55.28M | 108.30M | 108.96M |
| Coin paid in from abroad (total) | 35.85M | 38.79M | 134.88M | 118.36M | 244.47M | 230.21M | 274.45M | 363.30M | 368.49M | 692.84M |
| Realms in debt % | 0 | 2.2 | 3.6 | 3 | 3.4 | 3.1 | 0 | 3.4 | 3.3 | 5 |
| Food stock, months (median) | 3.8 | 3.8 | 3.7 | 3.9 | 3.8 | 3.7 | 4.2 | 3.4 | 3.1 | 2.1 |
| Food price | 0.4 | 0.4 | 0.5 | 0.4 | 0.4 | 0.4 | 0.5 | 0.4 | 0.4 | 0.4 |
| Wood price | 0.3 | 0.6 | 0.5 | 0.5 | 0.4 | 0.5 | 0.8 | 0.4 | 0.8 | 0.6 |
| Stone price | 0.5 | 0.6 | 0.4 | 0.7 | 0.5 | 0.6 | 0.9 | 0.5 | 0.9 | 0.7 |
| Iron price | 0.8 | 0.8 | 5.4 | 1.3 | 1 | 1.2 | 3.2 | 0.9 | 2.3 | 5.6 |
| AI war aims met % | 50 | 67.4 | 40.7 | 47.4 | 31.8 | 35.9 | 30.5 | 35.4 | 28.8 | 37.4 |
| Tech tree, leader % | 33.9 | 38.5 | 64 | 62.6 | 80.1 | 78.3 | 88.5 | 85.7 | 95.1 | 96.2 |
| Gunpowder realms | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Largest faith, % of provinces | 46.5 | 48.5 | 39.6 | 51.4 | 39.2 | 52.8 | 38.9 | 52.7 | 39.1 | 51.5 |
| Living characters | 1199 | 1147 | 2196 | 2114 | 3798 | 3957 | 4853 | 6656 | 2515 | 12k |
| ms per day (that year) | 17 | 38 | 31.2 | 72 | 37.9 | 157.2 | 36.5 | 213.9 | 43 | 271.5 |

```
