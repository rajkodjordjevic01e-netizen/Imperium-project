# IMPERIUM 1.4.5.3 release report: Money from silver

Date: 2026-12-08. Branch `patch-1.4.5.3` (from v1.4.5.2), tag `v1.4.5.3`. Zip: `imperium-1.4.5.3.zip` (1.4.5.2 zip stays as the fallback). Design note: docs/DESIGN_COIN.md. Decisions D-126 to D-141. Save version 14 (1.4.5.2 saves load). 215 tests pass (8 new).

**Short verdict: the money part works, the world around it got worse.** Gold is no longer printed, hoarding and runaway income are gone and the coin books balance to the coin. But realms splinter far more often (860 rebellions in 150 years against 127), famine is worse at the end, and the game runs about twice as slow late. I would not make 1.4.5.3 the version to play yet.

## What changed

- **No more printed gold.** Coin enters only from silver mines (deposits fixed by the world seed, mostly mountains and hills; the crown takes a fifth) and from distant buyers paying for goods. It is held by crowns, province funds, the people, federation vaults and the world merchants, and it circulates.
- **Taxes take a share of the people's real coin** (old formula times the coin factor = people's coin against four months of output). Everything the crown spends at home goes back to the people. Debt is unpaid bills and never creates coin.
- **Prices follow the money.** Each realm has a slow-moving price level (its money per unit of real output); building costs and upkeep, troop and fleet upkeep, recruiting and research gold scale with it.
- **World merchants:** the people buy everyday wares from them (3% of their coin a month); the merchants buy the realms' surplus and spend 2% of their purse among the realms. Distant lands buy only what their purse can pay for; real surplus above the world market's norm leaves unpaid.
- **Corruption** stays the 1.4.5.2 rule (1% a month above 12 months of income), so it only bites when a crown hoards.
- **AI:** Treasurer lowers taxes when the chest holds over 12 months in peace; no new money into a province fund holding 2 months of its income; Steward and work plan value silver veins (more where coin is scarce).
- **Fixes:** AI war view relinked on load (save/load determinism); a federation ending without a split pays its vault to the last member; developer-mode alternatives no longer saved.

## Validation: one 150-year run against the 1.4.5.2 baseline

Seed r12, Large, 40 AI, observer. Took 58 min (1.4.5.2: 27). Verdict FAIL (9 red, 2 amber; 1.4.5.2: 4 red, 6 amber) under the still-proposed targets. Run: `imperium-sims/journal/run-002_1.4.5.3_r12_150y`, raw data in docs/sim-results/1.4.5.3.

| Asked for | 1.4.5.2 | 1.4.5.3 |
|---|---|---|
| Gold reserve, months of income (median) y25 / y75 / y150 | 4.2 / 5.6 / **79** | 7.2 / 28 / **5.1** |
| University 5, days of income y10 / y50 / y150 (target 10-60) | 35 / 5.7 / **1.4** | 37 / 32 / **33** |
| Income per month (median) y10 -> y150 | 6.9k -> 721k (105x) | 6.2k -> 26k (4x) |
| Corruption, % of income | 48% at y150 | 0 at y150; peak 16% around y100 |
| Goods at price cap or floor | wood cap from y97 (55 years) | wood cap from y79 (66 years), iron cap from ~y75; food and stone normal |
| Famine, % of provinces | worst 17% (y128), 1.8% at y150 | 18.7% at y150 (red), food stores 0.7 months |
| Realms in debt | worst 6.4% | red around y15-25 (14%), 6.9% at y150 |
| ms per game day (avg / slowest) | 29 / 179 | 62 / 428 |
| Coin books off | n/a | 0% all run |

**Other big differences:** rebellions 860 vs 127 and fallen realms 832 vs 130 (both mostly in the first 50 years and the last 50); world population 31M vs 55M; median happiness 59-67 vs 83-94; AI goals completed 25% vs 39%; army-over-cap checks red from y104 (one merchant republic, an old code path).

## What I read from it

- **Hoarding is fixed by the money itself, not by sinks.** Income grows with the coin that exists (silver minted 122M over 150 years), not with scarcity prices. University 5 costs about a month of income the whole game.
- **Crowns still pile up mid-game** (18-28 months, y50-y100) while the people's coin factor falls to 0.4: the crown holds coin the people need. It unwinds late, but corruption is doing that work.
- **The splintering is the main problem.** A 25-year comparison showed why: fewer Temples, Town Halls and Fortresses get built (about 10 happiness points less) and war exhaustion doubles, so more provinces revolt and rebel realms are born poor. Poorer crowns build less. Not yet fixed.
- **Materials caps are unchanged in kind** (land ceilings on wood, stone and iron, the known structural issue) and come about 20 years sooner.
- **Slowdown** is likely from many more realms, armies and wars rather than the coin code, but I have not profiled it.

## Tuning history

15 forty-year tries. Main lessons: debt must not create coin (try 3 hyperinflation); counting all or none of the treasury in the price level made crowns too poor or hoarders; the world merchants need a steady purse from the people's purchases, or the world market freezes (every price at its cap, tries 9-11 and 13-14) or floods (every price at its floor, try 12). Details in DECISION_LOG D-126 to D-141.

## How to run

Unzip, `node tools/serve.js 8080`, open http://localhost:8080. Tests: `npm test`. Same sim: `node tools/simulate.js --years 150 --seed r12 --size large --ai 40 --mode observer --journal-dir <dir>`.
