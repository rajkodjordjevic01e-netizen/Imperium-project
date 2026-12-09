# IMPERIUM 1.4.6 release report: AI 3 "The Reckoner"

Date: 2026-12-09. Branch `patch-1.4.6` (from v1.4.5.3), tag `v1.4.6`. Zip: `imperium-1.4.6.zip` (the 1.4.5.2 and 1.4.5.3 zips stay as fallbacks). Design: docs/DESIGN_AI_3.md. Decisions D-142 to D-153. Save version 15 (older saves load; the old AI state is dropped). 210 tests pass.

**Short verdict: the AI now fights, spends and keeps its word, but the world it makes is too restless and too thinly peopled.** Wars and battles are above the 1.4.5.1 levels I promised, gold no longer piles up for decades, nobody broke the friendship rule and save/load is exact. But half of all wars are civil wars (480 rebellions in 150 years), the AI meets its war aim only a third of the time, and the world ends with 5.6 million people (1.4.5.3: 31 million). The main cause found after the run: the AI pushes taxes to the top band (75 of 109 realms at Extortionate by year 150), which keeps happiness near 50 and growth near 1% a year. That is the first thing to fix.

## What changed

- **A new AI, built from scratch.** Every choice (build, recruit, research, treaties, spies, warbands, war, peace, taxes) is priced in crowns against what the realm is worth, using the game's own formulas. A yearly strategy picks a plan (develop, prepare a war, contain a power, seek freedom), a monthly exchequer spends gold on the best worth per crown, armies and diplomats act daily. The old AI (about 2,400 lines across 20 files) is gone.
- **Friendship rule (Rajko):** allies, pact partners until the pact ends, and friends of 10 years are never attacked without a grievance; an alliance ends only after a year of opinion under -40 or a breach of faith by the ally. Checked by a 20-year test; no breach in any run.
- **New diplomacy rules for every realm, the player included:**

| Rule | Numbers |
|---|---|
| Rival | exactly one; opinion -30 both ways; war score x1.2 against it; no alliance, pact or marriage with it; can be changed every 10 years |
| Limits | 3 allies, 1 federation, 3 coalitions, 3 non-aggression pacts (10 years), 3 defensive pacts (10 years), 2 royal marriages |
| Royal marriages | improve relations; no longer forbid war |
| Separate peace | the war leader makes peace for its side; a junior partner may leave alone: trust -30 and hostility +10 with its war allies, 3-year truces with the enemy side |
| Great Power suspicion | neighbours -15 opinion; coalition threat threshold -4; coalition share x0.75; coalition acceptance +15; AI attack hazard x1.5 |

- **Fixes:** price level capped at 4x (realms with occupied land saw x300 prices); land taken back from rebels no longer counts as newly conquered (one province rose 7 times in 3 years); hired warbands no longer trip the army-cap check.
- **Journal:** warbands hired, gold spent on them, men under contract; AI odds calibration (wars and aims met by the odds declared).

## Validation: one 150-year run against 1.4.5.2 and 1.4.5.3

Seed r12, Large, 40 AI, observer. Took 56 min. Verdict FAIL (5 red, 5 amber) under the still-proposed targets; 1.4.5.2 had 4 red, 1.4.5.3 9 red. Run: `imperium-sims/journal/run-003_1.4.6_r12_150y`, copy in docs/sim-results/1.4.6.

| | 1.4.5.2 | 1.4.5.3 | **1.4.6** | Target |
|---|---|---|---|---|
| Wars at y100 / y150 | 358 / 451 | 884 / 1,533 | **531 / 756** | at least 1.4.5.1 (358 at y100): **met** |
| Battles at y100 / y150 | 4,255 / 9,644 | 3,125 / 7,761 | **7,397 / 10,682** | at least 1.4.5.1: **met** |
| Civil wars, share of wars | 25% | 51% | **53%** | at most 15%: **missed** |
| Rebellions (150 years) | 127 | 860 | **480** | at most 200: **missed** |
| Realms alive at y150 (41 at start) | 41 | 72 | **109** | |
| AI war aims met | n/a | 25% | **33%** (54% at y10) | at least 50%: **missed** |
| Wars declared with the home front breached | n/a | n/a | **0** (674 held back) | 0: **met** |
| Treasury, months of income y25 / y75 / y150 | 4.2 / 5.6 / 79 | 7.2 / 28 / 5.1 | **13 / 14 / 15** | 2-12: **missed, narrowly** |
| Corruption at y150 | 48% | 0 | **4%** | at most 5%: **met** |
| Realms in debt at y150 | low | 6.9% | **2.8%** | at most 5%: **met** |
| World population y150 | 54.6M | 31.3M | **5.6M** | |
| Median happiness y150 | 83 | 59 | **52** | |
| ms per game day, average / year 150 | 29 / 45 | 62 / 138 | **61 / 111** | AI at most 8: **missed** |
| Save/load identical | yes | yes | **yes** | |

**Mercenaries (tribe warbands, the only kind until 1.5):** 39 hires in 150 years, 117,000 gold; none under contract at the yearly samples (they run one year). Few tribes (6), goodwill 40 and camps under 600 men keep this rare.

**Odds against outcomes (conquest wars):** declared at 50-60% odds: 11% met; 60-70%: 24%; 70-80%: 47%; 80-90%: 58%. The AI learns this and asks for better odds as the game goes on, but the sums still overrate attacking.

**Army checks:** 23 army-size-cap and 24 army-count-cap violations late in the run (two realms). Not yet traced.

## What I read from it

- **The AI is aggressive, as asked.** More wars and battles than 1.4.5.1, no long freezes (an early version stopped all wars after year 9: every garrison of the target and its allies counted as if it marched, and 124 of 265 neighbour pairs were locked by permanent defensive pacts; both fixed).
- **Taxes are the next problem.** The tax hill-climb takes every band that does not push a province to the edge of revolt. Realms sit at Extortionate, happiness stays near 50, population barely grows, and war exhaustion then tips provinces into revolt. The splinter realms are poor and rise again. This is an AI pricing fault (growth and the revolt margin are valued too low), not a rule fault.
- **War aims fail mostly by stalemate** (white peace), not by defeat.
- **Speed** is the same as 1.4.5.3 (the coin economy and the larger number of realms dominate); the AI itself was not profiled separately.

## Recommended next step (needs Rajko's go)

A small AI fix release (number to be set; 1.4.6.1 is the UI pass, 1.4.6.2 audio): price taxes against growth over the realm's horizon and keep a wider revolt margin; then one more 150-year run. Expected: fewer rebellions and much more population. Until then, 1.4.5.2 remains the calmest version to play; 1.4.6 is the most warlike.
