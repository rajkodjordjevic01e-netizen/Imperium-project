# Decision Log

Decisions taken autonomously during development, with the reason for each. The newest are at the bottom.

| ID | Decision | Reason |
|---|---|---|
| D-001 | Plain JavaScript ES modules, no framework, no build step, no runtime dependencies. | Runs offline from any static server, never breaks because of a dependency, and the same simulation code runs in Node (tests, simulations) and the browser. |
| D-002 | Canvas for the map, hand-built DOM, CSS and SVG for the interface. | The map needs per-pixel terrain and fast redraws; the panels are mostly text and tables, where the DOM is simpler and accessible. |
| D-003 | Fixed-step daily tick (`tick(state)`) separate from the render clock. | Simulation results do not depend on frame rate or speed; headless simulations and the browser behave identically. |
| D-004 | 30-day months and 360-day years. | Simple monthly and yearly scheduling with no calendar edge cases. |
| D-005 | Seeded mulberry32 RNG with its state stored in the save. | Same seed gives the same world; a loaded game continues exactly as the original would have (verified by tests and by every simulation run). |
| D-006 | Real time with pause and five speeds (0, 1, 3, 8, 20 days per second) instead of the original's real-world-hours timers. | The specification asks for single-player real time with pause; days-based timings compress the original's long timers into a playable session. |
| D-007 | Procedural continent from value noise, carved into about 385 provinces (medium) with adjacency, rivers, coasts, mountain passes and sea lanes. | An original map with mechanical geography; sea lanes guarantee every landmass is reachable. |
| D-008 | All names come from an original syllable generator for five invented cultures. | No real or copied place or realm names. |
| D-009 | Population works in buildings (jobs) and taxes are taken from employed workers. | Mirrors the researched employment economy and makes unemployment and housing meaningful. |
| D-010 | Market with finite shared stock and price elasticity, a fee, and a monthly transport cap. | Prices respond to everyone's trades; round-trip trading cannot create gold (tested). |
| D-011 | Battles resolved in zones (left, centre, right, reserve, ranged, siege) over rounds, with morale and flight. | Close to the researched battle model while staying explainable in a report. |
| D-012 | Sieges wear down walls and supplies; assault only when walls are breached or the attacker has overwhelming numbers. | Early tests showed realms falling too fast; fortresses must matter. |
| D-013 | Relations have five directional dimensions (trust, hostility, fear, respect, alignment) plus decaying memories of events. | Lets AI decisions be explained ("they remember you broke a treaty") and gives diplomacy history. |
| D-014 | AI in layers (strategic mode, economic, military, diplomatic, internal), weighted by six personalities. | Distinct, readable behaviour per realm; each decision writes a reason to an activity feed. |
| D-015 | Difficulty changes AI decision quality (re-planning interval, noise, threat accuracy, coordination), never resources. The bonus fields exist but are 0. | The specification forbids cheating AI. |
| D-016 | Rebellions create real new realms (up to 90 in total). | Rebels then use every normal system (diplomacy, war, AI). |
| D-017 | Governments and religions are new systems, not copied. | The original has no such systems in the researched version (see research notes). |
| D-018 | Saves: JSON body, gzip in IndexedDB, checksum, version number, migration table, atomic temp-then-commit writes, plus JSON export/import. | Corruption is detected, old saves upgrade, a failed write never destroys an older save, and campaigns can be moved between machines. |
| D-019 | Caches for military power, threats and neighbours, per day, excluded from saves; modifiers recomputed every 5 days or when marked dirty. | AI was 4.8 s per 720 days before; now the whole game runs at 3–11 ms per day. |
| D-020 | Balance pass 1: costs ×1.6, lower tax rates, higher upkeep, war gating (no wars before day 360, post-peace cooldown, ratio and score thresholds), stronger starting garrisons. | Early runs had runaway wars, fast collapses and inflated resources. A passive player realm was conquered in about two years. |
| D-021 | Balance pass 2 (economy): gold share of building costs ×2.5 and research gold ×2; treasury soft cap of 90 days of gross income (minimum 6,000) with 1% of the excess lost per day ("treasury waste", shown in the UI); AI armies may reach 7–10.5% of population. | 10- and 20-year simulations showed exponential gold growth (median 20 million gold by year 19) while wood and stone were the bottleneck. After the change treasuries track income. |
| D-022 | Balance pass 2 (cohesion): stability penalties for realm size and foreign subjects, unhappiness in foreign-culture provinces, unrest growth under weak stability, conquered land becomes core after 20 years, birth rate 4.2% → 3.6%. | Long runs had no rebellions and stability near 90 in large realms. |
| D-023 | Battle reports store realm ids as `attK` / `defK`. | The combat result object's `attacker` / `defender` fields overwrote the realm ids; found by the browser test. |
| D-024 | The player's own actions do not trigger the auto-pause on war. | Declaring war yourself paused the clock on the next day. |
| D-025 | Foreign army sizes are shown only as rough public estimates; precise numbers need spy reports, which are labelled confirmed, estimated, outdated or unreliable. | The specification asks for intelligence reliability; the map hides foreign armies outside your sight. |
| D-026 | AI realms judge foreign military power from true values blurred by a difficulty-dependent error (threat accuracy), not through the espionage system. | Running a full intelligence model for 40+ AIs would cost a lot of time and add little visible behaviour. This is a deliberate simplification; it is listed in KNOWN_ISSUES. |
| D-027 | Victories are recorded and announced, and the campaign continues. | The player can pursue several victories and keep playing. |
| D-028 | No external pushes or pull requests without Rajko's approval; the git history lives in `/mnt/project-files/imperium`. | Instruction from the project owner. |
