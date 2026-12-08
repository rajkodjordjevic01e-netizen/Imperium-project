# IMPERIUM 1.4.5 release report: AI 2 "Ruler and Council"

Date: 2026-12-08. Branch `patch-1.4.5` (from v1.4.4), tag `v1.4.5`. Playable zip: `imperium-1.4.5.zip`. The 1.4.4 zip is untouched and stays the fallback. Design: `docs/DESIGN_AI_2.md` (approved). Decisions D-110 to D-123 in `DECISION_LOG.md`.

## Verdict

**The new AI works and passes its own criteria. Two economy criteria fail, and their fixes still need one long run.**

- Every war the AI starts has an aim, about half its aims are reached, almost no realm goes into debt, and taxes stay Moderate or High.
- The game is 12% faster than 1.4.4 at year 100.
- The world is much calmer than in 1.4.4: 74 wars and 23 rebellions in 100 years, against 261 and 126.
- **Fails:** the world food price falls into a glut after year 50, and iron nears the price cap at year 90.
  - The food glut has one clear cause: a hidden 5-million cap on the world market target. I removed it (D-122).
  - The same run also logged 50 invariant warnings from two small bugs, now fixed (D-123).
- **Not confirmed in a long run:** these last fixes are covered by tests only. A fourth 100-year run would break the one-long-run rule, so it waits for your go.

I needed three 100-year runs, not one. The first two found real problems, and each was fixed before the next run (details below).

## What changed

- **The old AI is gone.** `src/ai/ai.js`, `warplan.js`, `naval.js` and `intel.js` were deleted. The AI code that was scattered through faith, festivals, culture, prisoners, spy networks, ranks, vassals and great powers is now part of the new brain.
- **One action registry.** Every system offers its actions in one place:
  - economy, buildings and research;
  - army and fleet;
  - diplomacy, great powers and vassals;
  - faith, culture, espionage and government.

  Each action is valued against its cost in months of income. One rule (D-111): a clearly worthwhile project may draw on every minister's unspent share.
- **The brain**, in this order every month:
  1. Perception (no cheating): what the realm can see, scouting reports or rumour, plus the error of the minister who reads them. Realms in the fog are never targets.
  2. Memory: debts of honour, promises, lessons (no retry against the same realm for 10 years), lost land (remembered 50 years) and grudges.
  3. Goals: 2-3 aims, reviewed every 12-24 months or after a shock, plus a forced "Win this war" goal during any war.
  4. Council: six ministers from the court. An empty seat is an unnamed official with skill 4.
  5. Budget: a reserve of 3 months of upkeep (6 at war), then gold is split between the ministers by goal.
  6. Plans: steps with deadlines (scout, claim, army, allies, declare). A plan is dropped at 1.5x its cost estimate, under 30% odds, or after two missed deadlines.
  7. Daily execution: campaigns, retreat under 0.6 odds, peace terms that serve the war's aim.
- **Personality** comes from the ruler's traits plus the realm's tradition. The old archetype names stay as labels.
- **Difficulty** changes only how well the AI thinks: how far ahead it plans, how often it reviews, how much it misjudges, and whether it coordinates. There is no aggression multiplier and no bonus.
- **Visible to you:**
  - Diplomacy screen: a new "Intentions" box shows a realm's aims if you are allied, married into it, or have a spy network of level 2+ there. Otherwise it says "Unknown intentions".
  - Developer mode (`tools/dev.js` kingdom query): each realm's full mind (goals, plans, council, budget, memory, decision log with reasons).
- **Economy fixes from 1.4.4:**
  - Food plan target 1.10, with 1.00 once stores or granaries are full or grain is cheap at home (D-112, D-121).
  - Lumber Mill, Stone Quarry and Iron Mine take 10% more workers per level before crowding (D-113).
  - AI taxes start at Moderate and stay at Moderate or High (D-114).
  - No cap on the world market target (D-122).
- **Saves:** version 13. 1.4.4 saves load; the old AI state is dropped and each realm rebuilds its mind on the first day.
- **Tests:** 200 pass, including 15 new AI scenario tests (`tests/ai2.test.js`).
- **Serbian strings:** 138 new strings (`src/i18n/sr/ai145.js`).
- **Browser smoke test:** clean, and now checks the Intentions box.
- Government rework renumbered to 1.4.6.

## Pass criteria (from the design), 100-year run on seed r12, Large, 40 AI, observer

| Criterion | Target | Result | |
|---|---|---|---|
| Every AI war has a goal | all | 57 of 57 AI-declared wars carry their aim (conquer 46, reclaim 8, faith 3) | pass |
| Goals completed | 30-70% | 56% (3,063 achieved, 55 failed, 2,314 set aside unmet) | pass |
| Realms in debt | at most 10% | average 1.2% of realms per year, worst year 10.2% (1 of ~10 small rebel realms early on) | pass |
| Speed | at most 1.4.4 + 10% (about 24 ms/day) | 19.0 ms/day average at year 100 (1.4.4: 21.7); AI share 5.5 ms/day; worst day 153 ms | pass |
| World food price after year 70 | at least 60% of base (0.30) | 0.21 at year 70, 0.12 at year 100 | **fail** (cause found and fixed, D-122) |
| Iron below the price cap after year 50 | below 5.6 | highest 5.51, at year 90 | **borderline** |
| Taxes | mostly Moderate or High | 99% of realm-years Moderate (76%) or High (24%) | pass |
| Invariant violations | 0 | 50 | **fail** (two bugs, both fixed, D-123) |
| Save/load deterministic | yes | yes | pass |

## The 100-year run in numbers

Medians per realm unless marked. Raw data is in `docs/sim-results/1.4.5/`, including the AI usage table (`*.ai-usage.md`) and economy rows every 5 years (`econ-audit-100y.jsonl`).

| Year | People per province | Gold a day | University 5 (days of income) | World prices food / wood / stone / iron | ms per day (AI part) | Realms in debt | Wars / rebellions (total) | Happiness | Tax levels (realms) |
|---|---|---|---|---|---|---|---|---|---|
| 5 | 5,437 | 142 | 56.6 | 0.58 / 0.56 / 0.82 / 1.21 | 6.8 (2.2) | 0 of 41 | 2 / 0 | 61 | Low 4, Moderate 37 |
| 25 | 7,433 | 553 | 9.3 | 0.54 / 0.42 / 0.42 / 0.84 | 11.5 (3.2) | 0 of 44 | 20 / 6 | 72 | Moderate 42, High 2 |
| 50 | 16,425 | 1,600 | 4.7 | 0.32 / 0.57 / 0.50 / 1.57 | 14.7 (3.9) | 1 of 45 | 42 / 16 | 91 | Moderate 39, High 6 |
| 75 | 34,479 | 3,351 | 2.0 | 0.19 / 0.63 / 0.53 / 1.14 | 17.2 (4.7) | 0 of 41 | 58 / 17 | 100 | Moderate 40, High 1 |
| 100 | 61,674 | 4,577 | 4.2 | 0.12 / 2.77 / 2.06 / 3.73 | 19.0 (5.5) | 0 of 40 | 74 / 23 | 99 | Moderate 32, High 8 |

Base prices: food 0.5, wood 0.7, stone 0.9, iron 1.4 (cap 4x base).

**Compared with 1.4.4 (same seed):**

| | 1.4.4 | 1.4.5 |
|---|---|---|
| Wars (all kinds) | 261 | 74 |
| Rebellions | 126 | 23 |
| Realms alive / ever existed at year 100 | 63 / 170 | 40 / 67 |
| AI wars declared | 78 | 54 |
| Peace treaties made by the AI | 172 | 40 |
| People per province at year 100 | 31,720 | 61,674 |
| Speed at year 100 | 21.7 ms/day | 19.0 ms/day |
| Gunpowder by year 100 | 10 realms started | nobody started (best 31% of the way) |

- **Why the world is calmer:**
  - Wars now need an aim, a 1.3x army edge and, for most rulers, a claim.
  - A realm rests 3-8 years after a war (D-120).
  - Spies stir revolts only for unscrupulous rulers and against real enemies (D-115, D-120).
  - Taxes no longer sit at Very High (D-114).
- **Happiness 99-100 late:** this follows your principle that a stable realm should be content. It is not forced either way.
- **Faster growth:** with fewer wars and famines, provinces grow about twice as large as in 1.4.4. That is why purchase costs in days of income fall to 2-4 days late. It is also part of why wood, stone and iron get dear after year 85.

## The three long runs (honest account)

1. **Attempt 1, stopped at year 62.**
   - Problem: 332 wars and 403 rebellions by year 60, food at 0.24, and 24 ms/day.
   - Cause: the AI went to war whenever it was clearly stronger, wars occupied provinces, and those provinces revolted once freed.
   - Fix (D-120): rest after war, and vile spy missions only for unscrupulous rulers.
2. **Attempt 2, finished.**
   - Wars, debt, goals and speed passed.
   - Failed: food glut, iron at the cap late, and save/load not deterministic at year 100.
   - Fix (D-121): the food plan follows the grain price and how full the granaries are.
   - I also added tracing to `tools/simulate.js`, so a determinism failure now names the fields that differ. I could not reproduce the save/load mismatch at years 20 or 60.
3. **Attempt 3, the run reported above.**
   - Save/load deterministic.
   - Food still in glut. I traced it to the world market target being capped at 5 million: once the world ate more than that in 60 days, the target stopped growing, so food got cheaper and cheaper for no economic reason. The cap is removed (D-122).
   - 50 invariant warnings, from two bugs (D-123): one realm kept 7 armies on a cap of 5 after losing its academy, and rebel levies were taken from all people, so tiny provinces could end up with more nobles than people.

Between the long runs I tuned with four seeds of 20, 30 and 50 years in parallel. After the last fixes, the 50-year runs kept food at 0.33-0.35 (66-70% of base).

## Known issues (also in KNOWN_ISSUES.md)

- **Food glut and late material prices are not confirmed fixed in a 100-year run.** The cause of the glut is removed. Materials (wood, stone, iron) get dear after year 85 because populations grow large. The Mill, Quarry and Mine +10% room helps, but may not be enough.
- **Population grows twice as fast as in 1.4.4** in this calmer world: 61,700 people per province at year 100, against 31,700. Purchase costs in days of income fall accordingly.
- **The save/load mismatch seen in attempt 2 was not reproduced.** Attempt 3 was deterministic. Tracing is in place if it returns.
- **Spy missions are still frequent** (incite 146, sabotage and others), but now only against enemies and plan targets.
- **AI goals that rarely complete:** Spread the faith (4 of 448), Rule the sea and Break free (0). They are dropped and re-chosen instead.

## How to run

- Unzip `imperium-1.4.5.zip`, then run `node tools/serve.js 8080` in the `imperium` folder and open http://localhost:8080. Plain JavaScript, no install, fully offline.
- Tests: `npm test` (200).
- Developer mode: `node tools/dev.js --save <save> --query "kingdom <name>"` now includes the realm's mind (goals, plans, council, budget, memory, decision log).
- The long run: `node tools/simulate.js --years 100 --seed r12 --ai 40 --size large --mode observer --checkpoint 5 --profile --out <dir> --audit <dir>/econ-audit-100y.jsonl` (about 13 minutes).
