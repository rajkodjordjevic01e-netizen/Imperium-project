# Testing Report

Last full run: 2026-12-06, Node 22, Chrome (headless) on Linux. All results below were observed, not assumed.

## 1. Automated unit and integration tests — `npm test`

**34 tests, 34 passing, 0 failing** (about 2.6 s).

| File | What it proves |
|---|---|
| `tests/world.test.js` | World generation is deterministic per seed; every province is reachable; a campaign creates the requested realms with capitals, rulers and armies; terrain changes output and movement. |
| `tests/economy.test.js` | Production scales with employed workers and buildings; food is eaten by people and armies, and shortages starve; taxes trade gold for happiness; unemployment appears and is untaxed; population follows housing and food; market prices rise when bought and fall when sold, with fees and limits; buy-and-sell round trips cannot create gold. |
| `tests/construction_research.test.js` | Construction pays, takes time and raises the level; prerequisites, capital-only and resources are enforced; costs grow with level and cancellation refunds; research has prerequisites, costs, duration and real effects. |
| `tests/military.test.js` | Larger armies win; terrain and forts favour defenders; counters work (pikes beat cavalry, cavalry rides down archers); casualties are bounded and battles reproducible; recruitment needs buildings, resources, people and time; upkeep is paid daily; armies path around borders and split/merge preserve troops; sieges wear walls and capture occupies, and peace transfers the province. |
| `tests/diplomacy_ai.test.js` | Treaties are created, expire, and breaking them has consequences; war declarations call allies; peace creates truces; AI acceptance is explained and depends on relations; vassals pay monthly tribute; peace evaluation follows war score and exhaustion; AI realms build, research, recruit and conduct diplomacy on their own; personalities lead to different behaviour. |
| `tests/persistence.test.js` | Save/load round trip preserves the full state; a loaded campaign continues identically; corrupted saves are rejected and old versions migrate; validation catches inconsistent ownership. |

One test assertion was changed during balance pass 2. "AI conducts diplomacy" used to count treaties in force at day 720.
After the economic rebalance, trade agreements arrive later, and that seed had only 3 non-truce treaties in force.
The test now counts diplomatic acts over the period (treaties signed, marriages, federations, coalitions, vassalage,
peace deals). Across three seeds the old measure gave 3, 12 and 11.

## 2. Headless browser test — `tools/browser-test.mjs`

Drives the real UI in headless Chrome at 1600×900 through Playwright and fails on any page error or console error.

Steps: main menu → campaign setup (seed typed) → start → help screen → every management screen (help, realm, economy,
build, research, military, battles, diplomacy, vassals, market, espionage, dynasty, government, rankings, history,
log, saves, settings) → a foreign realm's page → the four province tabs (overview, build, recruit, garrison) → queue
a building through the button → select the starting army → declare war on a neighbour and march on its province →
war screen → run the clock at top speed for 12 real seconds → five map modes → the pending-decision dialog → battle
report → save and reload through IndexedDB → back to the main menu with "Continue".

Latest result: **0 errors**; 240 in-game days simulated in the browser in 12 s; save/load round trip in IndexedDB
returned the same day and 41 realms; 55 screenshots written to `tools/shots/` (not committed).

Bugs this test found, all fixed:

1. Battle reports lost the realm ids of attacker and defender (the combat result overwrote them), so "my battles" and the report screen showed nothing for the player.
2. An army that retreated after losing kept fighting in the province it had left, producing four battles on one day.
3. The dynasty screen crashed (heir lookup returns `{ heir, claim }`).
4. SVG icons had no intrinsic size and rendered huge in some panels.
5. Declaring war yourself auto-paused the game on the next day.

Screenshots were reviewed by eye for layout and legibility: main menu, setup with world preview, map in several modes,
kingdom overview, research tree, recruitment tab, realm page with diplomatic actions, decision dialog, market,
diplomacy list, battle report and army panel.

## 3. Long simulations — `tools/simulate.js`

Nine headless campaigns (1, 5, 10 and 20 years; small, medium and large worlds; 30–50 AI realms; easy to very hard;
observer, passive-player and AI-player modes) with invariant checks every month and a save/load determinism check at
the end. **All nine passed with zero invariant violations and identical states after save/load.** Details and numbers
are in `SIMULATION_REPORT.md`.

## 4. Not tested

- Browsers other than Chrome (Firefox, Safari, Edge). The code uses only standard APIs: ES modules, Canvas 2D,
  IndexedDB, CompressionStream (Chrome 80+, Firefox 113+, Safari 16.4+).
- Touch screens and small displays. The layout targets desktop widths of at least 1100 px.
- Real-time browser sessions longer than one in-game year. Long-run behaviour is covered by the headless simulations,
  which use the same code.
- IndexedDB quota exhaustion and private-browsing modes that disable IndexedDB. Export/import to a file is the fallback.
- Accessibility with screen readers or keyboard-only play beyond the shortcuts.
- Human play-testing for fun and difficulty. Balance has only been judged from simulations and short scripted sessions.
