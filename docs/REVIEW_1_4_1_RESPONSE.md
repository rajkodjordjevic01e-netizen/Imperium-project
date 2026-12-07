# Response to the 1.4.1 external development review

Date: 2026-12-07. Checked against branch patch-1.4.1 (commit 7a6b39a): 101 JS source files, 15,267 lines, 158 passing tests. The data comes from the 1.4.1 run (seed r12, Large, 40 AI, observer, 50 years) in `docs/sim-results/1.4.1/`.

Approved 1.4.2 scope (Rajko, 2026-12-07):
- AI overhaul
- cumulative stats fix
- unit card information fixes (not art)
- English and Serbian translation
- culture renames and the Drevan group

Only items this response confirms and that fall inside that scope get built in 1.4.2. Everything else is deferred or waits for approval. Sim rule unchanged: one 50-year run per update.

**Status key**
- **Confirmed:** checked in code or data.
- **Partial:** part of the finding holds.
- **Deferred:** valid, but belongs to a later version.
- **Unconfirmed:** not reproduced.

## Summary

| # | Finding | Status | Version | Needs approval |
|---|---|---|---|---|
| 1 | Cumulative statistics | **Confirmed, worse than suspected** | 1.4.2 | No (in scope) |
| 2 | AI claim preparation | Confirmed | 1.4.2 | No (in scope) |
| 3 | Coalition scaling | Confirmed | 1.4.2 | Formula below, in scope |
| 4 | Single-seed validation | Confirmed (by design) | Keep rule | Yes, to change the rule |
| 5 | Unit card information | Confirmed (all 6 points) | 1.4.2 | No (in scope) |
| 6 | Settlement composition | Partial | 2.0 (as agreed) | Yes, to move it earlier |
| 7 | Treasury accumulation | Confirmed, cause known | 1.4.2 telemetry; fix later | Yes, for the fix |
| 8 | Persistent AI objectives | Confirmed | 1.4.2 | No (in scope) |
| 9 | Shared state and types | Partial | Incremental, from 1.4.2 | No |
| 10 | Unit art polish and descriptions | Partial | Descriptions 1.4.2; art polish later | Yes, for art |
| 11 | Personality imbalance | Partial | Re-measure after 1.4.2 | No |
| 12 | Excessive stability | Confirmed | 1.7 crises; partly 1.4.2 | No |
| 13 | Main-thread cost | Confirmed (40 ms budget) | Profile in 1.4.2; worker before 2.0 | Yes, for a worker |
| 14 | Food saturation | Confirmed | 1.6 Seas & Trade | No |
| 15 | Noble opposition | Partial | 1.4.2 (AI uses demands and titles) | No |
| 16 | Piety accumulation | Confirmed | Measure in 1.4.2; sinks later | Yes, for sinks |
| 17 | Naval and tactical AI | Confirmed (known) | 1.5 and 1.6 | No |
| 18 | Technology pacing | Confirmed, on target | None | No |
| 19 | Documentation drift | Partial | 1.4.2 release docs | No |

## Details

### 1. Cumulative statistics: confirmed

**Evidence**
- `yearlyStats` (src/sim/engine.js) and `tools/simulate.js` count events by filtering `state.history`.
- `chronicle()` (src/events/history.js) prunes history above 6,000 entries, keeping only importance 3 or higher plus the newest half.
- Battles at importance 2 are pruned. The "cumulative" battle count goes 1,535 at year 20, then 1,245 at year 25, then 1,543 at year 50. It falls, so it cannot be cumulative.
- Conquests (importance 2) report **0** after 50 years, which is false.
- Treaties, marriages and deaths are undercounted in the same way.

**What is correct**
- Rebellions, wars and peaces are importance 3 or come from `state.wars`, so they are correct.
- The 1.4.1 numbers for battles, conquests, treaties, marriages and deaths are not reliable. Conclusions drawn from them need re-checking.

**Fix (approach A)**
- Add `state.stats.counts[type]`, incremented inside `chronicle()`. Every event already passes through it, so this is the authoritative creation point.
- Sims and yearly stats read the counter.
- Save migration seeds the counters from the history still present and marks them `partial: true`. Old saves never invent events, and the UI or report says "at least".
- History stays bounded at 6,000.

**Tests**
- Counter equals the number of `chronicle()` calls across forced pruning.
- Survives save and load.
- v1 fixture loads with the partial flag.

**Risk and effort:** low risk, small effort.

### 2. AI claim preparation: confirmed

**Evidence**
- `k.warPlan` (src/ai/ai.js, around lines 617-639) holds only a target, a day and a ratio.
- It is cancelled when `canDeclareWar` fails, with no claim step.
- `networksAI` picks `fabricate_claim` by personality (src/intel/networks.js:182), but needs network strength 30 on that target, and the AI does not grow a network on its war target first.
- The run had 36 fabricated claims, but only 8 wars used a claim and 8 had no CB at all.

**Fix (approach A)** extends `warPlan` into stages:
1. Pick a target.
2. Assign agents (network).
3. Fabricate a claim, or use an existing claim, reconquest or holy CB (approach B opportunities are checked first because they are free).
4. Military preparation, including the existing supply purchases.
5. Re-assess.
6. Declare or cancel. Cancel if the target gains allies or a Great Power guarantee, the ratio drops, or the plan passes a timeout of about 24 months.

Each stage is logged to the dev why-log.

**Penalty change:** halving the no-CB penalty for Conquerors and Manipulators is held back. It only gets tried if wars are still too few after the plans work, and as its own change.

**Tests**
- Plan advances through each stage on a scripted 2-realm world.
- Cancels on a new guarantee.
- No declaration without a valid CB for honourable personalities.

**Risk:** more wars could destabilise the economy and AI. Watched by the year-50 run.

**Effort:** medium.

### 3. Coalition scaling: confirmed

**Evidence**
- `coalitionEligible` (src/diplomacy/standing.js:55) uses fixed shares of 8% (with threat 12) and 12% (alone).
- The top realm held about 4-5% of world power at 41 realms, with top threat 43, and there were 0 coalitions.

**The reviewer's warning is right:** "2x and 3x the average share" grows as realms die: 20% and 30% at 10 survivors.

**Proposed formula**
- Count realms with at least 1% of world power, rather than all alive realms.
- `withThreat = clamp(2 / n, 4%, 12%)`
- `alone = clamp(3 / n, 6%, 18%)`

Resulting thresholds:

| Realms | With threat | Alone |
|---|---|---|
| 41 | 4.9% | 7.3% |
| 20 | 10% | 15% |
| 10 or fewer | 12% (capped) | 18% (capped) |

The upper caps keep a late-game giant from escaping by killing smaller realms. A regional rule (approach B) is not needed yet.

**Tests:** small, medium and large worlds, plus an elimination scenario (kill 30 of 40 realms, check the thresholds stay capped).

**Effort:** small.

### 4. Single-seed validation: confirmed, by design

One 50-year run per update is Rajko's standing rule. The review is right that one seed cannot separate a trend from luck.

**Without changing the rule:**
- Add the tracking the review lists to the one run: claims fabricated, plans started and abandoned, wars by personality and CB, conquests, eliminations, coalition eligibility, income versus expenses, and an "AI usage" table.
- Private wars stay reported separately.
- Unit tests cover the mechanics.

**Option for Rajko:** extra seeds on Small and Medium worlds (about 2 minutes each) as release checks, with no change to the single 50-year report. Needs his yes.

### 5. Unit card information: confirmed, all six points (src/ui/unitcard.js)

1. **Iron upkeep missing.** `IRON_UPKEEP` sets `upkeep.iron` (src/data/units.js:56), but the card prints only gold and food.
2. **Mixed units of measure.** Normal troops show "per 100/day". Holy knights show "each/month". The game charges monthly, so every card will show per man per month (gold, food, iron, piety), or per 100 per month, one rule for all.
3. **Misleading bars.**
   - Bars scale to the largest value of any unit, so a Militia's attack is compared with the Cannon's 85.
   - `Math.max(4, …)` draws a sliver for 0 attack (Battering Ram).
   - Fix: bars scale within the unit's class, an exact 0 shows an empty bar, and the number stays printed.
4. **Missing details.** Population per unit (siege 8-14 crew), carry, gunpowder slots and requirements (buildings and techs) are not shown. The data has `pop`, `carry`, `gpSlots` and `req`. Compact cards get pop and requirements; carry and slots go in a detail row.
5. **Tier stars.** Tier stars read as "better". They will be relabelled as an era or tech tier (a tooltip explaining that specialists stay useful), without changing tiers.
6. **Base versus effective values.** Cards show only base stats. Where a realm is known (recruit screen, roster), an "effective" line shows the values after research and modifiers, using the same functions combat uses.

No stats or balance change. Reference cards (Militia, Pikemen, Crossbowmen, Knights, Trebuchet) get before-and-after screenshots at the same size.

### 6. Settlement composition: partial, deferred to 2.0

**Evidence:**
- src/ui/settlement.js uses a fixed `PLOTS` table on a 14x14 grid. Buildings sit on preset plots, so roads and walls do not follow function or terrain.
- "Radial housing" is not accurate for the current file.

**Decision:** Rajko earlier agreed that the settlement scene becomes the building screen in 2.0. The composition rules in the review are good and will be recorded as the 2.0 brief in FEATURES_PLANNED. Doing it earlier needs his decision.

### 7. Treasury accumulation: confirmed, cause known

**Evidence**
- Median treasury months by year: 0.8 at year 15, 4.7 at year 20, 32 at year 25, 79 at year 50.
- SIM_REPORT_1_2 already traced the jump to years 15-20, when realms reach the building level cap of 10. After that, the only spending left is armies, which army caps limit, and the 1.2.1 upkeep.
- Realms then bank about a quarter of their income.

**For 1.4.2:** telemetry only. Monthly income and spending per category per realm goes into the sim report.

**The fix waits on the data.** Likely options are the approved sinks that are not built yet (Royal Court and dowries, drills, fort upkeep, mercenaries, wonders) and AI use of hurry-build, festivals and Great Power actions. There will be no arbitrary gold destruction.

### 8. Persistent AI objectives: confirmed

The same gap as item 2. War plans are the only persistent plan, and they have no stages.

**1.4.2 (approved AI overhaul):**
- Staged plans for war (item 2) and the same plan shape for vassal annexation.
- Personalities become weights on actions instead of on/off lists. Today `networks.js:182` gives Defenders no network missions at all.
- The AI uses neglected mechanics:
  - noble demands, titles and succession laws
  - vassal tribute, annex and release
  - splitting and disbanding armies
  - every spy mission
  - Great Power actions for all personalities
- Fix the auto-managed player realm skipping the festival, faith and culture hooks.

**Each new behaviour gets:**
- a unit test on a scripted world
- a count in the sim's "AI usage" table, so unused mechanics show as 0

**Effort:** large. This is the main 1.4.2 work.

### 9. Shared state and types: partial

**Evidence**
- Mutation helpers already exist for the big transitions: `transferProvince`, `spend` and `addHonor`/`addThreat`, `legitimacyEvent`.
- Some modules still change `k.res` and province fields directly.
- There is no JSDoc type checking, and some lines are very dense.

**Plan (incremental, no big refactor)**
- JSDoc typedefs for Kingdom, Province, Army and Event in one `types.js`.
- `// @ts-check` on files touched in 1.4.2.
- Document the order of the daily, monthly and yearly ticks in docs/ARCHITECTURE.md.
- Split ai.js by responsibility as the overhaul touches it: war planning, economy and politics in separate files.

### 10. Unit art polish and descriptions: partial

**Descriptions** (in 1.4.2 scope as information correctness). Checked against combat code:

| Unit | Claim | Finding | Fix |
|---|---|---|---|
| Crossbowmen | "Armour-piercing" | No `pierce` attribute; the only bonuses are x1.2 vs cavalry and x1.1 vs infantry. False. | Reword |
| Pistoleers | Caracole | True: tactical.js lines 265-272 | Keep, add the reload number |
| Knights | "Devastating shock" | True: charge impact x2.6 (tactical.js:364) | Keep, state the first-impact bonus |
| Cannon | "Shatters walls in days" | Wall damage 110 per round versus Trebuchet 40 | Reword to the number, no promise of how many days |
| Pikemen | Anti-cavalry | True: x2.0 vs cavalry | Keep |

All descriptions are rewritten (Rajko, 2026-12-07: "more clear and uniform") to one structure: identity and role, then strengths, then limits, then recruitment notes (nobility, holy order, Arsenal). Every claim is checked against combat code; no mechanics are added to fit the text and no stats change. Serbian versions follow with the translation. Ability lines are generated from data (bonus, pierce, volleys, wall damage). Flavour text stays short.

**Art polish** (shared stroke widths, palette, framing, silhouettes) is not in 1.4.2 scope. It needs Rajko's go, with reference screenshots first. The minimal geometric style stays in any case.

### 11. Personality imbalance: partial

**Year-50 average provinces by personality:**

| Personality | Avg provinces |
|---|---|
| Diplomat | 13.8 |
| Merchant | 13.3 |
| Expansionist | 13.3 |
| Conqueror | 10.5 |
| Defender | 9.6 |
| Manipulator | 9.2 |

Conquerors trail, but n=2, and there were almost no CB-backed wars. Re-measure after items 2 and 3, with no compensating bonuses.

### 12. Excessive stability: confirmed

Median happiness 86, stability 86 and 8 rebellions in 50 years.

**Partly addressed in 1.4.2:** more wars (item 2), coalitions (item 3), and AI noble demands and succession disputes (item 15).

**Mainly addressed in 1.7:** crises, famine and plague. No blanket modifier changes now.

### 13. Main-thread cost: confirmed

**Evidence**
- `frame()` (src/ui/app.js) runs ticks for up to 40 ms per frame.
- The headless sim averages 30 ms per day, so at high game speed the browser does about 1 tick per frame.

**Plan**
- 1.4.2: add a profiler mode to dev tools (time per system per tick) and record the worst ticks.
- A Web Worker split is considered only if the profile shows rendering is starved, and before 2.0. It needs approval because it changes the structure.

### 14. Food saturation: confirmed

Food price is 0.15 at year 50 (floor territory). It belongs to 1.6 Seas & Trade, which brings regional trade and transport. The 1.4.2 telemetry will add production, consumption and spoilage numbers so the fix starts from data.

### 15. Noble opposition: partial

The mechanics exist from 1.3: demands, conspiracies, private wars (131 in the run) and pretenders. The AI under-uses the crown side of them. Covered by the item 8 neglected-mechanics work. Loyalty modifiers will be audited (dev why-log) before any change.

### 16. Piety accumulation: confirmed

Median piety is 105,565 at year 50, with 43,592 Holy Order Knights world-wide. Spending is clearly too low.

**1.4.2:** piety income and spending go in the telemetry.

**Fix later:** more piety uses, through planned faith mechanics. No caps now.

### 17. Naval and tactical AI: confirmed (known)

Already in the roadmap: battle AI in 1.5 Warfare, naval in 1.6. No change.

### 18. Technology pacing: on target

The gunpowder leader is at 78% at year 50. The approved target is no one at Gunpowder 1 by year 50 and the leader about halfway, with first gunpowder around year 100.

- 78% slightly overshoots "about halfway", but still points to first gunpowder around years 65-70, earlier than the target of about 100.
- Logged as a Low known issue. Re-check after the economy changes.

### 19. Documentation drift: partial

- The architecture counts (101 files, 15,267 lines, 158 tests) are accurate today.
- INTEGRATION_1_1.md says the 20-year treasury was "about 9 months, under the corruption threshold of 12". That was true for 1.1 but is outdated (79 months now), with no note saying so.

**Fix in 1.4.2 docs:**
- Historical reports get a "superseded by" line.
- IMPLEMENTATION_STATUS stays the one current source.
- The sim report gets a generated metrics block, so numbers are not typed by hand.

## 1.4.2 build order

1. Stats counters (item 1), so that every later measurement is correct.
2. Telemetry and the AI usage table (items 4, 7, 14, 16), plus the profiler (item 13).
3. Coalition formula (item 3).
4. AI overhaul: staged plans, weights, neglected mechanics, the player-realm hooks fix (items 2, 8, 15).
5. Unit card information and descriptions (items 5, 10), with screenshots.
6. Translation (English, Serbian Cyrillic, Serbian Latin) and cultures (renames and Drevan), plus the Cultures tab and mixed per-province culture shares with extremely slow assimilation (0.25% a year, 0.5% within the same group).
7. JSDoc types on touched files, ARCHITECTURE.md, docs clean-up (items 9, 19).
8. One 50-year run, report, then ship the imperium-1.4.2 zip and stop.

## Decisions for Rajko

1. **Extra release-check seeds:** Small and Medium worlds, a few minutes each, alongside the single 50-year report.
2. **Coalition formula** as given in item 3, with caps of 12% and 18%.
3. **Unit art polish:** a later pass with reference screenshots first, or skip it.
4. **Settlement composition:** keep it in 2.0 (recommended), or move it earlier.
