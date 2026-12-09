# IMPERIUM 1.4.6.1 release report: UI pass

Date: 2026-12-09. Built on 1.4.6 (AI 3 "The Reckoner"). UI only: no rule, balance or save changes (save version stays 15).
Source of the work: imperium-docs/UX_REVIEW.md, steps 1 (quick wins) and 2 (right-click menu v2, province panel), plus the Federation screen. Step 3 (outliner, research tree, battle HUD, UI scale, sortable tables) is not in this release and still needs a go.

## What changed

| Area | Change |
|---|---|
| Typing while the game runs | Side panel and open screens are patched in place instead of rebuilt 4x a second. Typed numbers, open drop-downs, scroll and focus survive. Browser test "typing survives refresh" guards it. |
| Top bar | Four groups (Treasury, Goods, People, Realm); 15 px numbers; monthly change under each value; Nobles + Peasants replace People; a stock that runs out within 3 months turns dark red; Troops tooltip shows the army cap; Federation counter for members. Fits 1366 px. |
| Per month everywhere | Province output, realm province table, army upkeep, tax income, rankings, statistics, spy reports. |
| Right-click menu v2 | Most likely action first ("Attack with 1st Army" at war); side menus: Diplomacy (every proposal with likely/unlikely, plus 1.4.6's "Name X our rival"), Declare war per casus belli, Great Power, Spies, Faith, Vassal, Federation, tribe, Crown & court, Province policy, each army there. Greyed items say why, right under them. |
| Province panel | Status chips; construction queue on every tab; build list with level pips, one-line effect, gold + days on the button, "Can build now" filter; recruit cards show Atk / Def / HP / days. |
| Battles | Your troops blue, enemy red (Options can switch back to flag colours); repeated log lines fold (x9). |
| Federation screen | Diplomacy -> Federation, top-bar counter, or right-click a member. Vault, cohesion drivers, members, council war-vote preview, Federation Army, recent decisions. |
| Small fixes | Drop-downs stay inside the side panel; toasts bottom-left (max 3); map-mode strip with Shift+number tips; legend no longer wraps mid-item; diplomacy column "Treaties" says "none" when empty. |

## Verified

- `npm test`: 210 of 210 pass (on the 1.4.6 base).
- `tools/browser-test.mjs` (full UI walk incl. context menus, Federation screen, typing-survives-refresh, save/load, Serbian Cyrillic/Latin): 0 errors.
- `tools/battle-test.mjs` (manual land, siege and naval battles, auto-resolve reports): 0 errors.
- Top bar fits without overflow at 1366, 1536, 1600 and 1920 px (scrollWidth = clientWidth). Screenshots: imperium-docs/ux/1461/.

## Notes

- One browser-test step (rename an army) failed at first because the 1.4.6 AI wiped out the test player's armies in the scripted war. The test now raises a small army when none is left. Not a game bug.
- Rival pills only show once realms have named rivals, so they don't appear on day 1 screenshots.

## Run

Unzip imperium-1.4.6.1.zip, then `node tools/serve.js 8080` in the `imperium` folder and open http://localhost:8080.
