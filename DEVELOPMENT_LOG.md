# Development Log

## 2026-12-06

- **Environment.** Linux container with Node 22, git, Chrome and Playwright available; no network needed at run time.
  Chose plain ES modules with no dependencies (D-001).
- **Research.** Studied the inspiration game's mechanics and wrote `ORIGINAL_GAME_RESEARCH.md` with confidence tags.
- **Core simulation.** World generator (noise, provinces, adjacency, rivers, passes, sea lanes), original name
  generator, campaign setup with 41 realms, economy with workers and jobs, population, happiness, stability, market,
  construction and research.
- **Military.** Units, recruitment, Dijkstra pathing, supply, zone-based battles, sieges, capture, pillage, barbarian armies.
- **Politics.** Relations with memory, treaties, wars and peace, vassals, federations, coalitions, AI proposals with
  reasons, layered AI with six personalities and four difficulty levels, dynasty and succession, governments,
  religions, rebellions, espionage, events, chronicle and victory.
- **Persistence.** Save format with checksum, migrations and validation; determinism across save and load.
- **Tests.** 34 tests. Fixed: barbarians attacking their own camps; the test glob; the AI strategic mode never being set.
- **Balance pass 1.** Fewer and slower wars, stronger forts and garrisons, scaled costs and upkeep, AI market trading.
  The AI was profiled from 4.8 s per 720 days down to about 3 ms per day with caches.
- **Browser UI.** App controller and clock, map renderer, top bar, main menu, campaign setup with live preview,
  province and army panels, decision dialogs, 21 screens.
- **Browser test.** Scripted playthrough in headless Chrome with 55 screenshots. Fixed five bugs: battle report ids,
  retreated armies fighting on, the dynasty heir crash, icon sizing, self-declared war pausing.
- **Simulations.** Built `tools/simulate.js` with invariant and determinism checks. The first 10 and 20-year runs
  showed runaway gold (median 20 million by year 19) and no rebellions.
- **Balance pass 2.** Higher gold costs, a treasury soft cap, realm-size and foreign-subject stability penalties,
  unrest under weak rule, core land after 20 years, lower birth rate. Re-ran 9 simulations: all clean and deterministic.
- **Documentation.** README, design document, architecture, parity matrix, status, testing and simulation reports,
  known issues, decision log, roadmap and final report.
