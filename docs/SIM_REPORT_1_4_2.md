# IMPERIUM 1.4.2 Simulation Report

One 50-year run with the same settings as 1.4 and 1.4.1 (seed "r12", Large, balanced, 40 AI, observer), plus 10-year checks on Small (12 AI) and Medium (25 AI). Raw results: `docs/sim-results/1.4.2/`.

## Health
- **50 years:** 0 invariant flags; save and load give the same state; 26 ms per day on average (1.4.1: 30). One army was briefly over its cap in one monthly check.
- **Small and Medium:** clean, with 0 flags, 0 armies over cap and identical save/load.
- **Fixed before this run:** the first 50-year run found two bugs, both fixed and covered by a test (D-094):
  - A realm that fell during a civil war was handed its rebels' provinces.
  - New realms got an incomplete gold ledger, so a loaded save drifted from the original.

## Results (1.4.1 in brackets)
| Year | Tree share (leader / median) | Realms crowned above base rank | Wars so far | Rebellions | Happiness | Treasury (months of income) |
|---|---|---|---|---|---|---|
| 10 | 21% / 18% | 9 | 17 | 7 | 52 | 0.8 |
| 25 | 45% / 37% | 28 | 55 | 31 | 64 | 1.4 |
| 40 | 62% / 48% | 31 | 129 | 90 | 76 | 2.2 |
| 50 | 68% / 55% | 32 | 158 (53) | 105 (8) | 75 (86) | 2.2 (79) |

### Research
- **The pace hits the target.** The strongest realm has 68% of the tree at year 50, and the median realm 55%.
- **Gunpowder:** nobody has it yet. Five realms meet its requirements at year 50, but none has started researching it. A longer run is needed to confirm the year-100 target.

### Character persistence
- **No character was created from nothing** in 50 years (`char_from_nothing` = 0).
- The number of living characters grew from 699 to 2,056, all of them through births.

### Ranks
- AI rulers held 49 coronations to rise in rank. 32 of the 59 surviving realms are above their starting rank.
- On Small maps no realm rose in 10 years. Rank thresholds are counted in provinces, and Small realms stay small.

### A livelier world
- **Wars:** 158 in 50 years, versus 53 in 1.4.1.
- **Rebellions:** 105 (96 of the wars were civil wars), versus 8.
- **Coalitions:** 52 formed. In 1.4.1 they could not form at all on this map size.
- **Vassals:** 19 at the end.
- **Stability:** the median is 66, inside the 55-70 target.
- **Happiness:** ends at 75. That is still above the target, but down from 86.

### Gold
- **Hoarding is gone.** The median treasury is about 2 months of income (1.4.1: 79 months).
- Province investment and the province managers' building now spend about half of all income. Only 0.2% of income is saved.

### AI usage
Full table: `sim-r12-observer-50y.ai-usage.md`.
- The AI uses the new mechanics: 49 rank coronations, 40 crown-land takes, and staged war plans (77 planned, 24 through a claim).
- Nearly every AI war had a casus belli.
- AI realms never robbed a federation vault, poisoned wells or started integrating a vassal.
