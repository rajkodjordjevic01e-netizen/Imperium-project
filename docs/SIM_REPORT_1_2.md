# IMPERIUM 1.2 Simulation Report

One 50-year run, **single seed** ("r12"), Large world, balanced preset, 40 AI realms, observer mode. One seed is one sample: treat the numbers as indications, not averages. Digest: `docs/sim-results/sim-r12-observer-50y.digest.md`.

## Health
- Completed 50 years. Save/load gives an identical state. About 30 ms per game day on average.
- 50 invariant flags, all the same case: a former capital kept a level-11 building after its capital moved. That is allowed by design, so the check now accepts it.
- 10 checks found an army over its size cap (not yet traced).

## Findings
- **Gunpowder target met:** nobody reached Gunpowder 1 by year 50; the leaders are 34-43% of the way, which points to about year 100-115.
- **Gold hoarding is still the main problem.** The median treasury is about 91 months of income at year 50 (1.1 runs: about 172). It jumps between years 15 and 20, once realms have built everything up to the level cap. Corruption (1% a month above 12 months of income) only settles near 112 months, so it is too weak to stop this. Needs a decision: stronger corruption or new gold sinks.
- **Growth stops at year 15.** Population levels off at about 24-25 million and income at about 200,000 a month. Soldiers peak at 1.3 million in year 15 and fall to about 750,000.
- **Happiness 71 and stability 76 at the end**, a little above the 55-70 target.
- **Personalities:** 24 defenders survive but are small (about 4 provinces each). Only 2 conquerors survive, though they are large.
- **Faith:** the run logged 198 faith events (conversions, holy sites changing hands, leagues, excommunications). The yearly snapshots did not yet record piety, holy wars or Holy Order numbers, so this run cannot measure them. The snapshots now record them (faith section in the digest) for the next update's run.
