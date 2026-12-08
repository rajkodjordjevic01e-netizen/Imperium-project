# IMPERIUM 1.4.5 release report: AI 2 "Ruler and Council"

Date: 2026-12-08. Branch `patch-1.4.5` (from v1.4.4), tag `v1.4.5`. Playable zip: `imperium-1.4.5.zip`. The 1.4.4 zip is untouched and stays the fallback. Design: `docs/DESIGN_AI_2.md` (approved). Decisions D-110 to D-123 in `DECISION_LOG.md`.

## Verdict

**The new AI works and passes its own criteria. Food and the invariant warnings are now fixed and confirmed in a fourth 100-year run. One economy criterion still fails: iron (and wood) reach their price cap late.**

- Every war the AI starts has an aim, the AI reaches 63% of its goals, almost no realm goes into debt, and taxes stay Moderate or High.
- Speed is 21.2 ms/day at year 100, about the same as 1.4.4 (21.7).
- The world is much calmer than in 1.4.4: 49 wars and 5 rebellions in 100 years, against 261 and 126.
- **Confirmed fixed:** the late food glut (D-122; lowest food price after year 70 is 0.40, target 0.30) and the 50 invariant warnings (D-123; now 0).
- **Still fails:** iron touches its cap (5.6) late and ends at 5.49; wood ends at its cap (2.8). Large late populations outrun the mines and mills. Not fixed in 1.4.5; needs your go.
- **New late concern:** gold piles up after year 75 (median 3.0 million, 17 months of income at year 100).

I needed four 100-year runs, not one. The first three found real problems, each fixed before the next run; the fourth, with your OK, confirmed the last fixes (details below).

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

## Pass criteria (from the design), confirming 100-year run on seed r12, Large, 40 AI, observer

| Criterion | Target | Result | |
|---|---|---|---|
| Every AI war has a goal | all | 45 of 45 AI-declared wars carry their aim (conquer 40, faith 3, reclaim 2) | pass |
| Goals completed | 30-70% | 63% (3,155 achieved, 56 failed, 1,801 set aside unmet) | pass |
| Realms in debt | at most 10% | average 0.1% of realms per year, worst year 4.5% | pass |
| Speed | at most 1.4.4 + 10% (about 24 ms/day) | 21.2 ms/day average at year 100 (1.4.4: 21.7); AI share 6.2 ms/day; worst day 142 ms | pass |
| World food price after year 70 | at least 60% of base (0.30) | lowest 0.40; 0.67 at year 100 | pass |
| Iron below the price cap after year 50 | below 5.6 | reaches 5.6 late, 5.49 at year 100 | **fail** |
| Taxes | mostly Moderate or High | 99.6% of realm-years Moderate (85%) or High (14%) | pass |
| Invariant violations | 0 | 0 | pass |
| Save/load deterministic | yes | yes | pass |

## The 100-year run in numbers

Medians per realm unless marked. Raw data is in `docs/sim-results/1.4.5/` (run 4; attempt 3 kept in `attempt3/`), including the AI usage table (`*.ai-usage.md`) and economy rows every 5 years (`econ-audit-100y.jsonl`).

| Year | People per province | Gold a day | University 5 (days of income) | World prices food / wood / stone / iron | ms per day (AI part) | Realms in debt | Wars / rebellions (total) | Happiness | Median gold (months of income) |
|---|---|---|---|---|---|---|---|---|---|
| 5 | 5,437 | 142 | 56.6 | 0.58 / 0.56 / 0.82 / 1.21 | 7.4 (2.3) | 0 of 41 | 2 / 0 | 61 | 14,210 (2.8) |
| 25 | 8,030 | 593 | 8.8 | 0.53 / 0.40 / 0.39 / 0.85 | 12.0 (3.1) | 2 of 44 | 17 / 2 | 73 | 97,856 (5.2) |
| 50 | 18,477 | 2,039 | 2.9 | 0.47 / 0.51 / 0.52 / 0.99 | 15.9 (4.1) | 0 of 43 | 29 / 3 | 100 | 337,708 (5.0) |
| 75 | 38,624 | 4,346 | 2.2 | 0.44 / 0.95 / 0.70 / 1.51 | 19.0 (5.3) | 0 of 43 | 43 / 5 | 100 | 785,606 (5.8) |
| 100 | 72,873 | 6,575 | 2.6 | 0.67 / 2.80 / 1.68 / 5.49 | 21.2 (6.2) | 0 of 43 | 49 / 5 | 100 | 3,014,321 (17.1) |

Base prices: food 0.5, wood 0.7, stone 0.9, iron 1.4 (cap 4x base: wood 2.8, stone 3.6, iron 5.6).

**AI goals by type (achieved / failed / set aside):** alliances 1,193/0/10, prosper 1,184/0/351, expand 284/0/250, secure 194/0/424, learning 148/0/326, rank 101/0/32, faith 26/0/325, order 13/0/9, contain 5/0/0, conquer 4/48/14, recover 3/0/19, reclaim 0/8/1, sea 0/0/24, freedom 0/0/16.

**Compared with 1.4.4 (same seed):**

| | 1.4.4 | 1.4.5 |
|---|---|---|
| Wars (all kinds) | 261 | 49 |
| Rebellions | 126 | 5 |
| Realms alive / ever existed at year 100 | 63 / 170 | 43 / 49 |
| AI wars declared | 78 | 45 |
| Peace treaties made by the AI | 172 | 24 |
| People per province at year 100 | 31,720 | 72,873 |
| Speed at year 100 | 21.7 ms/day | 21.2 ms/day |
| Gunpowder by year 100 | 10 realms started | nobody started (best 61% of the way) |

- **Why the world is calmer:**
  - Wars now need an aim, a 1.3x army edge and, for most rulers, a claim.
  - A realm rests 3-8 years after a war (D-120).
  - Spies stir revolts only for unscrupulous rulers and against real enemies (D-115, D-120).
  - Taxes no longer sit at Very High (D-114).
- **Happiness 100 from year 50:** this follows your principle that a stable realm should be content. It is not forced either way.
- **Conquest is hard:** of 66 conquest goals, 4 succeeded, 48 failed, 14 were set aside. Wars mostly end in white peace, which is why few realms die.
- **Faster growth:** with few wars and no famines, provinces grow over twice as large as in 1.4.4. Purchase costs fall to 2-3 days of income late, and wood and iron reach their caps.

## The four long runs (honest account)

1. **Attempt 1, stopped at year 62.**
   - Problem: 332 wars and 403 rebellions by year 60, food at 0.24, and 24 ms/day.
   - Cause: the AI went to war whenever it was clearly stronger, wars occupied provinces, and those provinces revolted once freed.
   - Fix (D-120): rest after war, and vile spy missions only for unscrupulous rulers.
2. **Attempt 2, finished.**
   - Wars, debt, goals and speed passed.
   - Failed: food glut, iron at the cap late, and save/load not deterministic at year 100.
   - Fix (D-121): the food plan follows the grain price and how full the granaries are.
   - I also added tracing to `tools/simulate.js`, so a determinism failure now names the fields that differ. I could not reproduce the save/load mismatch at years 20 or 60.
3. **Attempt 3, finished (first shipped report).**
   - Save/load deterministic.
   - Food still in glut. I traced it to the world market target being capped at 5 million: once the world ate more than that in 60 days, the target stopped growing, so food got cheaper and cheaper for no economic reason. The cap is removed (D-122).
   - 50 invariant warnings, from two bugs (D-123): one realm kept 7 armies on a cap of 5 after losing its academy, and rebel levies were taken from all people, so tiny provinces could end up with more nobles than people.

4. **Run 4, confirming (your OK), the run reported above.** Same code as shipped, no changes. Food fixed, 0 invariant warnings, deterministic. Iron and wood still reach their caps late; gold piles up after year 75.

Between the long runs I tuned with four seeds of 20, 30 and 50 years in parallel. After the last fixes, the 50-year runs kept food at 0.33-0.35 (66-70% of base).

## Known issues (also in KNOWN_ISSUES.md)

- **Late materials at the price cap:** iron reaches 5.6 and wood 2.8 near year 100 because populations grow very large. The Mill, Quarry and Mine +10% room is not enough. Possible fixes (need your go): more room per level, or crowding that scales with population.
- **Gold piles up late:** median treasury 3.0 million (17 months of income) at year 100, up from 5-6 months at year 75. Rich realms have little left to buy once materials are dear.
- **Population grows over twice as fast as in 1.4.4** in this calmer world: 72,900 people per province at year 100, against 31,700.
- **Very calm late world:** 5 rebellions in 100 years and happiness 100 from year 50. Not forced, but worth watching when governments arrive in 1.4.6.
- **Conquest rarely succeeds:** 4 of 66 conquest goals reached.
- **The save/load mismatch seen in attempt 2 was not reproduced.** Attempts 3 and 4 were deterministic. Tracing is in place if it returns.
- **Spy missions are frequent** (sabotage 540, sabotage roads 262, incite 122 tried), but only against enemies and plan targets.
- **AI goals that rarely complete:** Spread the faith (26 of 351), Rule the sea and Break free (0). They are dropped and re-chosen instead.

## How to run

- Unzip `imperium-1.4.5.zip`, then run `node tools/serve.js 8080` in the `imperium` folder and open http://localhost:8080. Plain JavaScript, no install, fully offline.
- Tests: `npm test` (200).
- Developer mode: `node tools/dev.js --save <save> --query "kingdom <name>"` now includes the realm's mind (goals, plans, council, budget, memory, decision log).
- The long run: `node tools/simulate.js --years 100 --seed r12 --ai 40 --size large --mode observer --checkpoint 5 --profile --out <dir> --audit <dir>/econ-audit-100y.jsonl` (about 14 minutes).
