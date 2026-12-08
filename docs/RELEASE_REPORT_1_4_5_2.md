# IMPERIUM 1.4.5.2 release report: Run Journal

Date: 2026-12-08. Branch `patch-1.4.5.2` (from v1.4.5.1), tag `v1.4.5.2`. Zip: `imperium-1.4.5.2.zip`. Tooling only: no gameplay change, saves unchanged (version 13). Decision D-125. 207 tests pass (7 new).

## What it is

Every headless run now records itself (guide: docs/RUN_JOURNAL.md):
- **Parameters:** 2,920 balance numbers from 55 modules, found automatically, with a hash. Changed numbers are listed against the previous run.
- **Metrics:** 80 metrics declared by 9 systems (economy, population, research, AI, war, politics, faith and culture, nobles, engine). A new system adds one file.
- **Tiers:** a yearly row (realm metrics as min / median / max), a full per-realm table every 10 years, and notable events with their reasons.
- **Health:** 20 green / amber / red checks, each with the first breach year and place. Targets are *proposed* until Rajko approves them.
- **Output:** a one-page `report.md` with the verdict, biggest shifts against the last run and key numbers at y10 to y150. `tools/journal-compare.mjs` compares any two runs. All runs are kept in `/mnt/project-files/imperium-sims/journal/`.

## Validation: one 150-year run judged from the journal only

Seed r12, Large, 40 AI, observer. Same game as 1.4.5.1. Took 27 min. Verdict **FAIL** (4 red, 6 amber) under the proposed targets. Evaluated by reading report.md only (5.6 KB).

**What the journal caught:**
- Wood at its price cap from year 97 and iron at its cap too. Stone was close to its cap (3.4 of 3.6) and food reached its cap (2.0) by year 150. This is the known issue, now dated.
- Gold hoarding: a median of 79 months of income at y150 (red from y106). A University 5 costs 1.4 days of income at y150 (35 at y10).
- **New:** late famine. It went red at y128 (82 provinces, 17%) as food stocks fell to 0.5 months and the food price quadrupled.
- Late slowdown: 45 ms/day at y150, worst day 179 ms. Average 29.1 ms/day, amber.
- 4 over-cap army checks after y140, naming the realm and its army.
- Integrity held: 0 invariant violations, deterministic save/load, nobody created from nothing, no AI war without an aim. First gunpowder came at y123, which meets the target.

**What it missed or got wrong (fixed after the run, reporting only):**
- "Conquests" showed 1 for the whole run, because the chronicle's "conquest" type only covers free cities. The journal now counts every province that changes owner, whatever the cause.
- The price check named only the worst good. It now names every good at a limit.

**Open for Rajko (proposals, not applied):**
- Early-game noise: population growth goes red at y6 (5.8%/yr while provinces fill up), and treasury is amber at y1. A 10-year warm-up before these two checks would remove it.
- Cheap buildings (University 5 in days of income) have no target. Suggested: green 10-60 days, amber 5-10, red under 5.

## How to run

Unzip and run `node tools/serve.js 8080` in the `imperium` folder. A journal run is `node tools/simulate.js --years 150 --seed r12 --ai 40 --size large --checkpoint 5 --journal-dir <dir>`. Raw data: `docs/sim-results/1.4.5.2/`.
