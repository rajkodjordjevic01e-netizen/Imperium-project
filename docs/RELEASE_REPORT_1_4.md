# IMPERIUM 1.4 "Diplomacy & Intrigue": Release Report

**Deliverable:** `imperium-1.4.zip` (git tag `v1.4`). Saves from 1.0 to 1.3.1 load (save version 9).

## What's new
- **Honour, threat and casus belli.** Honour (0-100) changes acceptance, stability and who will ally with you. Threat (0-100) drives coalitions. Wars need a casus belli (Claim, Reconquest, Holy war, Border friction, Retribution, Liberation, Coalition, Subjugation); you choose one when you declare. A war without one costs legitimacy and makes peace terms cost double.
- **Great Powers:** the top 5 (8 on Large and Extreme) by power score. They can spend prestige on Enforce Peace, Demand Tribute, Spheres of Influence, Guarantees, Congresses and Arbitration. Every realm can spend prestige on a coronation, a marriage claim, a vassal demand or a federation election.
- **Envoys** (2 + Embassy level) limit how many proposals and actions run at once, for the AI too.
- **Vassals** come in three types (Tributary, Feudal, March), gain liberty and can be integrated peacefully. **Federations** have a council, cohesion, a vault and a Federation Army.
- **Spy networks** per target, a spymaster, and eight new missions (forge a claim, bribe a baron, stir a feud, rob a vault, sabotage roads, expose a forgery, plant false intel, poison wells).
- **Private wars** between your noble houses, and the King's Peace law that bans them.
- **Frontier tribes**: 4-8 named tribes with goodwill toward each realm. You can gift them, hire warbands, trade horses, pay them to raid a rival, marry into them, or settle them as a Tribal March. Warbands and Holy Order Knights share a **Retinue cap**.
- **Interface:** Diplomacy map mode (Shift+5; map modes are on Shift+1 to Shift+0). Right-click a realm, a tribe camp or your capital for the new actions, greyed out with the reason. The Espionage screen shows networks, and the Realm Ledger has a fuller External section.
- **Fixes:** the Negotiation tech now improves peace terms. Legitimacy changes read the balance table. The river defence bonus now applies against attackers who have just crossed a river. Unused code is removed.

## Verified vs partial
- **Verified:** 158 automated tests pass, 16 of them new for 1.4. The headless browser test is clean, including the Diplomacy map mode and the new right-click menus for a realm, a tribe and your capital. The 50-year run completed with 0 invariant flags and 0 armies over their cap, and saving and loading it gives the same state.
- **Partial:** two fixes came after the 50-year run and were checked by a 15-year run only: honour no longer collapses when realms answer calls to arms, and spy missions no longer crash when their target changes. Player-side actions are checked by tests, not long play. Private wars are fought in the background, not with map armies. AI Great Powers contest each other's actions, but you cannot contest by hand yet. Poison wells causes hunger and unrest until plague arrives in 1.7.

## 50-year run (one seed, Large, 40 AI)
- **A calmer world than 1.3.** There were 86 wars (1.3: 357) and 16 rebellions (1.3: 173). Happiness ended at 86 and stability at 84, above the 55-70 target. The causes are fewer barbarian raids, less war exhaustion, and AI realms that no longer start wars without a casus belli.
- **Coalitions:** none formed, because threat stayed under 15.
- **Vassals:** only 4 at the end, since demanding vassalage now costs prestige.
- **Gold:** the median treasury is 61 months of income (1.3: 38).
- **Gunpowder:** nobody has it at year 50. The leader is 76% of the way, which points to about year 65, earlier than the year-100 target.
- **Speed:** 31 ms per game day (1.3: 47).
- Details and a suggested 1.4.1 balance pass: `docs/SIM_REPORT_1_4.md`.

## Known issues
- The world is too calm late in the game (see above).
- Gold builds up again.
- AI nobles are calm, and the AI never changes its succession law.
- Full list: `KNOWN_ISSUES.md`.

## How to run
Unzip, then run `node tools/serve.js 8080` and open http://localhost:8080. Tests: `npm test`.
