# 1.1 Integration Pass

Date: 2026-12-07. Branch `patch-1.1`.

This pass checked how the 1.1 systems interact with each other and with v1 rules, before the final 50-year simulations.

The planned checks for clergy, noble houses, the piety economy and active legitimacy are not here. Those systems moved to 1.2 (DECISION_LOG D-046) and will get their own integration pass.

## How it was checked

- **Unit tests:** `npm test` runs 97 tests. 48 of them are new focused tests for economy, military, persistence, AI spending, fog, intel and seasons.
- **Browser tests:** `tools/browser-test.mjs` and `tools/battle-test.mjs` run the real UI in headless Chrome, including:
  - setup, every screen and the new hub tabs;
  - top-bar tooltips;
  - the right-click menu and a double-click on the settlement scene;
  - fleets, war, save/load, and manual land and sea battles.
- **Simulation:** a 20-year medium campaign (`--seed integ-20 --mode passive`) found 0 invariant violations, 0 armies over the size cap, and an identical result after a save and reload.
- **Behaviour check for the cleanup:** `tools/dethash.mjs` hashes the numeric state of 3 fixed worlds after 3 years. Tactical and naval battle results were hashed separately. The hashes were identical before and after the code cleanup and the move of balance constants.

## Interactions checked

| Area | What was checked | Result |
|---|---|---|
| Monthly charging | Gold upkeep (armies, paid garrisons, fleets, building maintenance) builds up daily in `upkeepDue` and is paid on day 30. Income and food are daily. | OK. Test: `gold upkeep accrues daily and is charged once a month`. |
| AI vs monthly charging | The AI reserve counts upkeep already owed, so the AI does not spend money it owes at month end. | OK. Test: `AI reserve`. |
| Free garrisons vs upkeep | Only the garrison above the free allotment is paid. The top-bar gold tooltip shows "Paid garrisons" separately. | OK. Tests: `free garrison`, `free garrisons refill`. |
| Strata vs recruitment vs disband | Noble units draw only from nobles. Disbanding at home returns 100% of the men to the right stratum; disbanding abroad returns none. | OK. Tests in `military2.test.js`. |
| Army caps vs split/merge | A merge above the size cap is refused. **Conflict found:** a split refused by the field-army cap had already removed the troops, so the men vanished. | **Fixed.** The cap is checked before any troops move. Test added. |
| Fleets vs continents | The AI tells overseas targets apart by landmass id. In the first version, path search counted blocked land neighbours as overseas, and AI wars collapsed (7 against 22 in a test run). | Fixed during development (D-038). Sea invasions happen in 3-continent worlds. |
| Fleets vs rivers | Only Light ships use river edges. Medium and Heavy ships stay on coast and ocean edges. | OK. Test: `naval.test.js`. |
| Fleets vs monthly upkeep | Fleet gold upkeep is included in the monthly charge and shown on its own line in the gold tooltip. | OK. |
| Fleets vs seasons | Winter slows fleets by 15% and brings storms at sea. A ship sinks when storm damage reaches its full hull. | OK. A wrong sinking condition was fixed during development. |
| Seasons vs economy | Food factors average 1.0 over the year for every climate, so there is no hidden nerf. 6-year runs had no famine. | OK. Test: `food factors average 1`. |
| Seasons vs battles | Snow wets powder and slows troops; rain silences handguns. Weather comes from the season and climate. | OK. Test: `battle weather`. |
| Fog vs map, panels, rankings, reports | One vision function feeds all of them. Fogged provinces show the last-seen owner. Rankings and the diplomacy list show only realms you have met. | OK. Browser screenshots and tests. |
| Fog vs AI | AI war decisions use perceived power: own vision, fading spy reports and rumour (D-041). | **Partial by design.** The AI still knows every province's owner and terrain for pathing and target lists. It does not see true army sizes. Listed in KNOWN_ISSUES. |
| Fog vs settlement scene and context menu | A fogged province's settlement shows "Hidden by the fog of war". The context menu offers realm links only for realms you know. | OK. |
| Save compatibility | A real v1.0.1 save loads through migrations 1→2→3 (strata, landmass ids, fleets, sea graph). | OK. Test: `compat_v1.test.js`. |
| Building texts vs rules | **Conflict found:** several descriptions did not match the code. The Fortress said "+2 happiness" and "towers", the Town Hall claimed stability, and the Temple and University ignored diminishing returns. | **Fixed.** Texts now match the rules. Sieges are walls only; the old "Towers" figure is now labelled "Fire from the walls". |
| Log texts in saves | AI activity logs quote technology descriptions, so changing a description changes the save text but not the game. | Noted. `tools/dethash.mjs` hashes numbers only. |

## Open balance observations (carried into the 50-year report)

- Food prices sit just above the market floor (0.15-0.2 against a floor of 0.125) in most runs. Population-based demand raised them slightly but did not fix it.
- Treasuries grow with income. The 20-year median treasury was about 9 months of income, under the corruption threshold of 12 months, so corruption rarely bites. AI realms still end with large gold reserves in absolute terms.
- In the 20-year run, Merchant and Diplomat realms ended largest (13 provinces on average) and Conquerors smallest (5.5), the same pattern as v1.

See `docs/SIM_REPORT_1_1.md` for the 10 × 50-year results.
