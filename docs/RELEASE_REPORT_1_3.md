# IMPERIUM 1.3 "Nobles & Realm": Release Report

**Deliverable:** `imperium-1.3.zip` (git tag `v1.3`). Saves from 1.0 to 1.2.1 load (save version 8).

## What's new
- **Noble houses** (Court > Noble houses): 4-8 per realm with heads, families, specialties, goals, renown and loyalty (tooltip shows every term). You can give council seats, gifts (500/2,000/5,000), titles and marriages with a dowry, and you can imprison or exile a house's head. Houses make demands. Disloyal houses plot, and a ripe plot becomes a civil war. Cadet branches split off, and the screen shows family trees.
- **Barons**: you rule the capital; barons run the rest at 90% yield (less when disloyal), building by the focus you set (Economy, Military, Growth, Faith). Direct-rule slots come from Palace and Town Hall. Use the province Work tab or right-click.
- **Legitimacy** drifts each month from many sources, and wars, treaties and excommunication change it. High legitimacy helps; low legitimacy brings conspiracies and pretenders. **Succession laws**: Primogeniture, Seniority, Elective, Tanistry. **Royal Court** slider (3-10% of income). **Commonwealth** now needs loyal houses and holds elections by house vote.
- **Realm Ledger**: admin budget bar, stability, nobles and external ties on one page.
- **Buildings**: the Guildhall now houses one specialised guild. The Warehouse also cuts spoilage, pillage losses and army supply loss. The Town Hall now works against unrest.
- **Start fairness**: realms with clearly poorer starting land get an extra province or farms.
- **Calendar**: the game starts in 879 with real month lengths (365-day year).
- **Fix**: a realm deep in debt now lets buildings decay instead of piling up unlimited debt.

## Verified vs partial
- **Verified:** 142 automated tests pass, 17 of them new for 1.3. The headless browser test is clean: it covers the Noble houses and Ledger screens, the baron province panel and the demand dialog. The 50-year run completed, and saving and loading it gives an identical state.
- **Partial:** player-side noble play is checked by tests, not by long play. The debt fix came after the run and is covered by a unit test only. Training Grounds veterancy waits for 1.5, so it keeps its morale bonus for now.

## 50-year run (one seed, Large, 40 AI)
- The median treasury is **38 months of income** at year 50 (1.2: 91).
- Median legitimacy is 65 and median house loyalty 56. There were 2 noble revolts.
- Happiness is 67 and stability 64.
- Nobody has gunpowder at year 50 (the leader is 62% of the way).
- Speed is 47 ms per game day at year 50.
- Details: `docs/SIM_REPORT_1_3.md`.

## Known issues
- Armies over their size cap (107 checks) are not traced yet.
- AI nobles are calm, and the AI never changes its succession law.
- Gold still builds up after year 30.
- Piety is plentiful.
- Full list: `KNOWN_ISSUES.md`.

## How to run
Unzip, then run `node tools/serve.js 8080` and open http://localhost:8080. Tests: `npm test`.
