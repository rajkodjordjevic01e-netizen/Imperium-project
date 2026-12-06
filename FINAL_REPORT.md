# IMPERIUM — Final Implementation Report

Date: 2026-12-06. Code: `/mnt/project-files/imperium` (local git repository, nothing pushed anywhere).
Screenshots from the automated browser run are in `docs/screenshots/`.

## Summary

IMPERIUM is a complete, playable, single-player medieval grand strategy game that runs offline in the browser with no
dependencies and no audio. A campaign is set on a seeded procedural continent with 30–50 independently simulated
AI realms (10–60 allowed). Every system in the specification has a working implementation. Most are verified by
automated tests, a scripted headless-browser playthrough and nine long simulations of up to 20 years. The rest are
listed below as partial, deferred or not implemented. Nothing in this report is estimated: every number comes from a run.

## How it was verified

| Check | Result |
|---|---|
| Unit and integration tests (`npm test`) | 34 of 34 pass |
| Headless Chrome playthrough (`tools/browser-test.mjs`) | 0 errors across setup, every screen, building, marching to war, 240 days at top speed, decisions, battle report, IndexedDB save and load |
| Long simulations (`tools/simulate.js`), 9 runs: 1, 5, 10, 20 years; 30–50 AI realms; easy to very hard; observer, passive-player and AI-player modes | 0 invariant violations; a reloaded save continued identically in all 9 |
| Performance (medium world, 41 realms) | 3 ms per simulated day in year 1, 11 ms average by year 20; 20 days per second stays smooth |

## Feature status

### Verified (tested by one or more of the checks above)

World generation (3 sizes, 5 presets, terrain, rivers, coasts, passes, sea lanes, special resources) · real-time clock
with pause and speeds · economy with workers, jobs, taxes, food, storage, debt · population, housing, happiness and
unrest · shared market with dynamic prices, fees and limits · construction (23 buildings) · research (34 technologies,
two tracks) · 12 unit types, recruitment, upkeep · movement, pathfinding, supply · zone-based battles with terrain,
forts, counters, morale and battle reports · sieges, assaults, starvation, occupation · pillage · relations with
memory · 10 treaty types and their breaking · wars with goals, war score and negotiated peace · vassals, tribute and
independence wars · federations · coalitions · layered AI with 6 personalities and 4 difficulty levels that change
decision quality only · explainable AI answers · characters, marriages, deaths, successions, regencies · 6 governments ·
3 faiths and 5 cultures · stability, legitimacy, administrative capacity, overextension · rebellions that create new
realms · barbarian camps and raids · free cities and annexation · colonisation · 14 events with choices · world
chronicle, notifications, rankings, victory tracking · save/load with versions, checksum, migrations, validation,
autosave, slots, export and import · map with 9 modes · main menu, campaign setup with world preview and difficulty
inspector, side panels, decision dialogs and 21 management screens.

The specification asked for 27 screens. IMPERIUM has 21 full-screen panels plus 6 other views: main menu, campaign
setup, load screen, map, province panel and army panel. Decision dialogs come on top of those.

### Partial

- **Espionage:** all missions and intel-reliability labels work, but there is no dedicated unit test, and AI realms do not
  use their own spy reports when judging rivals (they use blurred true values, D-026).
- **Victory conditions:** tracked and displayed; none was reached in simulation, and they are checked only for the human player.
- **Fog of war:** foreign armies are hidden and foreign figures are estimates; borders are always visible.
- **Balance:** tuned from simulations, not human play-testing. Late-game growth is fast and Merchant AIs dominate long runs.

### Deferred

Fleets and naval battles (armies cross sea lanes instead) · seasons and weather (weather only as events) · trading
posts and military posts · minimap · tutorial or advisor.

### Not implemented (out of scope)

Multiplayer, accounts, monetisation, mobile layout. Audio is excluded by the specification.

## Notable decisions (full list in `DECISION_LOG.md`)

- Zero dependencies and no build step, so the same code runs in the browser and in Node simulations (D-001, D-003).
- Difficulty never gives the AI resources, only better decisions (D-015).
- Balance pass 2 was driven by the simulations. Before it, median treasuries reached 20 million gold by year 19 and
  realms never rebelled. Gold costs were raised, a visible treasury soft cap was added, and stability now suffers in
  large, diverse realms (D-021, D-022).

## Originality

All names come from an original syllable generator. All icons and portraits are drawn in code. All text, numbers and
formulas were written for this project. No names, art, branding or assets of Imperia Online or any other game are used.
`FEATURE_PARITY_MATRIX.md` shows which mechanics were adapted and how.

## Open issues

See `KNOWN_ISSUES.md`. The most important: fast late-game growth, Merchant dominance in long runs, food stuck at its
price floor, iron stockpiles, and a test pass that covered Chrome only.

## Run it

```sh
node tools/serve.js   # then open http://localhost:8080
```
