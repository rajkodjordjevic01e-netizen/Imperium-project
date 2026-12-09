# Changelog

## 1.4.7 (2026-12-09): The Peace Table

- **Peace table:** a peace now combines several terms up to the war score: cede provinces (10 + 3x value, +30 for a capital), lump-sum gold (1 point per 150 gold, capped at their treasury), reparations for 5 or 10 years, vassalize, break an alliance (no re-alliance for 10 years), leave a federation or coalition, release a vassal, release a province (its noble house takes the throne), humiliate, free prisoners, renounce claims. Casus belli, sphere and Negotiation modifiers apply per term. The diplomacy screen has a peace table to build offers term by term, with costs, the war-score budget and the other side's likely answer. The AI prices every term and builds its own baskets.
- **Federations reworked:** founded by two allies or two realms at +50 opinion, which name it; new members by council vote; at most living realms / 6 members (3 to 10); one federation per realm. Vault of 11 levels (5k to 850k gold, capacity 20k to 2.3M) raised by council vote, each level with a milestone (bail-outs, tax-free trade, war fund, theft guard, envoy, 2% loans, embezzlement exposed, common defence, +5% trade, cohesion floor 40, Grand Treasury as a Great Power). Dues 5% of income a month plus up to 25% voluntary (more vote weight); arrears cost cohesion and block withdrawals. Withdrawals by power-weighted vote, up to 30% of the vault scaled by power, one request per realm every 3 months. Federation wars against a realm, a coalition or a rival federation; every federation is rival to every other (-10 opinion, standing casus belli). President-only Embezzle for the player. Federation screen and right-click menu updated.
- **Rivals are chosen:** nobody gets a rival assigned. 12 months of grace at the start (old saves: 12 months from loading) and 1 month after your rival dies or becomes tied to you; after that, -0.5 legitimacy and -1 prestige every month without a rival. The AI picks its own.
- **Fix:** the AI valued occupied enemy land at nothing and so never demanded provinces in peace.
- Save version 16 (old saves load). Serbian for every new string. Decisions D-166 to D-179. Report: docs/RELEASE_REPORT_1_4_7.md.

## 1.4.6.6 (2026-12-09): wars planned with their real costs; war weariness starts later

- **War weariness costs nothing up to 15 points** (was from 0): happiness -0.25 and stability -0.35 per point above 15; Anti-War Protests from 60 (was 45).
- **The AI plans wars with their real costs:** the men a war will cost count toward expected weariness, calibrated on what wars really added, and conquered land is priced with the chance it rises again (learned).
- 150 years: rebellions 468 -> 209, civil wars 435 -> 190, 31 ms per day (was 70); but AI wars 470 -> 179 and battles 11,642 -> 8,076. Report: docs/RELEASE_REPORT_1_4_6_6.md.

## 1.4.6.5 (2026-12-09): 1.4.6.3 and 1.4.6.4 in one build

- Merges the AI happiness fix and tribe rule (1.4.6.3) with the Serbian translation pass (1.4.6.4); Serbian added for the two new AI log lines. No game changes beyond the two releases. Report: docs/RELEASE_REPORT_1_4_6_5.md.

## 1.4.6.4 (2026-12-09): Serbian for everything since 1.4.5.3

- **Every string added since 1.4.5.3 now has Serbian (Cyrillic, and Latin through the Options switch):** money from silver, the Reckoner AI (rivals, treaty limits, separate peace, war leader peace, plans and reasons in each realm's activity feed), the 1.4.6.1 interface (right-click menu v2 with all side menus, province panel chips and build list, top bar Nobles/Peasants/Federation, Federation screen, Cultures tab, battle colours option) and 1.4.6.2 sound (Options > Sound, sound board, mute button). About 450 new phrases (src/i18n/sr/v146.js, v1464.js).
- **Older English that still showed in Serbian is gone too**, found by playing the game in Serbian in a browser: building one-line effects, unit card requirements and upkeep, government modifiers, map legends, character pickers (kinship, traits), chronicle lines for battles, prisoners, spies, events and treaties, the AI's decisions and reasons.
- **Smarter matching for sentences the game puts together** (battle lines, lists, "Barracks 2", optional pieces, lower-cased names in the chronicle), so whole sentences come out in Serbian instead of half-translated.
- **New test** tests/i18n.test.js fails on any player-facing string in the code without a Serbian version, on placeholders that differ between English and Serbian, and on English words left in a Serbian line. tools/i18n-browser-sweep.mjs plays the game in Serbian and lists anything still shown in English.
- Names stay as generated (D-157). A few English lines were reworded so they translate whole (D-158). No save change; the simulation is untouched. Report: docs/RELEASE_REPORT_1_4_6_4.md.

## 1.4.6.3 (2026-12-09): the AI manages happiness, and more tribes

- **The AI looks after its people.** Taxes are set for the war weariness the realm should expect (learned from its own past wars, higher when it prepares a war), so it lowers taxes ahead of a war and never raises them into discontent or a shaky crown; lost population growth now counts past the five-year horizon. It buys food on the world market before its granary runs dry, and when it weighs peace it counts the risings another month of war would bring. No game rules changed.
- **Tribes scale with the world:** starting realms / 5, between 4 and 12 (20 realms 4, 40 realms 8, 60 realms 12), fixed at world generation. Existing saves keep their tribes.
- Report: docs/RELEASE_REPORT_1_4_6_3.md (decisions D-159 to D-162).

## 1.4.6.2 (2026-12-09): sound effects and ambience

- **The game has sound.** No music and no voices. Every sound is synthesized by the game (54 sounds, rendered in the background when the game starts, nothing downloaded): interface clicks and parchment for menus and dialogs; building, research, coins at the monthly income, recruits trained, chimes for news (sharper for warnings), war drums and horn for a declaration of war, a seal stamp for treaties, bells for a captured city, peace, weddings and coronations, a knell for deaths; on the map, marching feet or hooves when your army moves, sails, a battle horn and clash, siege rams.
- **Battles:** arrow volleys, crossbows, handguns, cannon and catapults where they are fired, sword clashes and shield knocks panned to where the fighting is, a melee and crowd roar that grow with the size of the fight, hooves when cavalry charges, impact on a charge, routs, a fallen general, wall breaches, rain in rainy battles, and a victory or defeat horn. Naval battles: waves, volleys, boarding, sinking ships.
- **Ambience** follows what the camera looks at: season, climate, terrain, sea, a local rain that comes and goes, snow hush in northern winters, birds in spring and summer, wind in hills and mountains, a town murmur when zoomed in on a town.
- **Options > Sound:** master, effects and ambience volumes, mute (also a speaker button in the left bar), and a sound board to listen to every sound. Sound pauses with the game and when the window is hidden.
- Recordings can replace any synthesized sound later through assets/audio/manifest.json (see assets/audio/README.md). No save change; the simulation is untouched.

## 1.4.6.1 (2026-12-09): UI pass (from docs UX_REVIEW.md)

- **Typing no longer gets wiped while the game runs.** The side panel and open screens were rebuilt 4 times a second; they are now patched in place, so typed numbers, open drop-downs, scroll and focus survive. A browser test checks it.
- **Top bar in four groups** (Treasury · Goods · People · Realm), bigger numbers (15 px, labels 10.5 px), monthly change under each value without "/mo". **People is replaced by Nobles and Peasants.** A stock that runs out within 3 months turns dark red. Fits a 1366 px screen (icons hide under 1500 px, labels under 1280 px).
- **Every resource figure is per month:** province output, the realm province table, army upkeep, tax income, rankings, realm statistics and spy reports.
- **Right-click menu v2:** the most likely action first (attack with an army when at war), long groups folded into side menus (Diplomacy with every proposal and its likely/unlikely read, Declare war per casus belli, Great Power / Prestige, Spies, Faith, Vassal, Federation, tribe, Crown & court, Province policy, each army standing there). Greyed-out items say why right under them.
- **Province panel:** status chips (people/shelter, happiness, unrest, fort and garrison, armies), the construction queue on every tab, build list with level pips, a one-line effect, gold and days on the button and a "Can build now" filter; recruit cards show Atk / Def / HP / days.
- **Battles:** your troops are always blue and the enemy red (standards keep the flag colours; Options can switch back to flag colours). Repeated log lines fold ("Spearmen break and run! ×9").
- **Federation screen** (Diplomacy → Federation, the Federation counter in the top bar for members, or right-click a member → Federation): vault (gold / capacity, level, next level and when it is raised, where it is kept, what each member paid in, deposit buttons), cohesion with each monthly driver, members (power, council weight, opinion of the president, rivals), the council (how each member would vote on a federation war against a chosen realm; the president can put it to the vote), the Federation Army (size, place, upkeep, desertion risk) and recent decisions. No rule changes.
- Smaller fixes: governor and general drop-downs stay inside the side panel; toasts sit bottom-left above the legend (max 3); the map-mode bar has a solid strip and shows its Shift+number key; legend entries no longer wrap mid-item; the diplomacy table column is "Treaties" and says "none" when empty.
- Built on 1.4.6: the new "Name X our rival" item sits at the end of the Diplomacy side menu (with "X is your rival" when it already is); the rival pills and "Make a separate peace" from 1.4.6 are unchanged. Report: docs/RELEASE_REPORT_1_4_6_1.md.

## 1.4.6 (2026-12-09): AI 3 "The Reckoner"

- **The whole AI is rebuilt from scratch.** Every option a realm has (build, recruit, research, treaties, spies, war, peace, taxes) is priced in crowns against what the realm is worth, using the game's own formulas; a yearly strategy, a monthly exchequer and daily execution. Allies, pact partners and old friends are never attacked out of the blue. Design: docs/DESIGN_AI_3.md (D-142 to D-153). Save version 15 (old AI state is dropped on load).
- **New diplomacy rules for every realm:** one rival; at most 3 allies, 1 federation, 3 coalitions, 3 non-aggression pacts and 3 defensive pacts (10 years each), 2 royal marriages (which no longer forbid war); the war leader makes peace for its side, a junior partner may make a separate peace at a cost in trust; Great Powers make their neighbours suspicious.
- **Fixes:** price level capped at 4x; a crushed rising no longer resets "Recently conquered" (endless re-risings); warbands no longer trip the army-cap check.
- Report: docs/RELEASE_REPORT_1_4_6.md.

## 1.4.5.3 (2026-12-08): money from silver

- **Gold is no longer printed.** Coin comes only from silver mines and distant buyers and circulates between crowns, province funds, the people, vaults and the world merchants. Taxes take a share of the people's real coin; spending at home pays them back; debt never creates coin; a slow price level per realm scales gold costs and upkeep. Design: docs/DESIGN_COIN.md (D-126 to D-141). Save version 14. 150-year run: reserves 5 months and University 5 at 33 days of income at y150 (1.4.5.2: 79 months, 1.4 days), corruption 0, but many more rebellions, more famine late and about 2x slower. Report: docs/RELEASE_REPORT_1_4_5_3.md.

## 1.4.5.2 (2026-12-08): Run Journal (tooling only)

- **Long headless runs record themselves.** Parameters dumped automatically, 80 metrics registered by 9 systems, yearly / 10-yearly / event tiers, 20 green-amber-red health checks with first-breach year and place, a one-page end report compared against the previous run, and `tools/journal-compare.mjs` for any two runs. Guide: docs/RUN_JOURNAL.md. No gameplay change; saves unchanged (version 13). 150-year validation: docs/RELEASE_REPORT_1_4_5_2.md.

## 1.4.5.1 (2026-12-08): no rest after war

- **The AI goes to war whenever it has an aim and the odds favour it.** The 3-8 year rest after each war (1.4.5) is removed. 100-year run: 358 wars and 119 rebellions (1.4.5: 49 and 5), conquest succeeds far more often; the game is slower late (32.7 ms/day at year 100). Report: docs/RELEASE_REPORT_1_4_5_1.md.

## 1.4.5 (2026-12-08): AI 2 "Ruler and Council"

- **The whole AI is new; the old one is removed.** Every AI realm now thinks like a ruler with a council: it sees only what it can see, remembers, picks a few aims, plans the steps, budgets its gold and then acts daily. Design: docs/DESIGN_AI_2.md.
- **One action registry:** every system (economy, buildings, research, army, fleet, diplomacy, great powers, vassals, faith, culture, espionage, government) offers its actions to the AI in one place. Each action is scored by what it is worth to the realm against what it costs, in months of income.
- **Perception without cheating:** strength of other realms comes from vision, spy reports or rumour, with a minister's skill error on top; realms beyond the fog are never targets.
- **Memory:** debts of honour, promises, lessons (a failed plan is not retried against the same realm for 10 years), lost land (remembered 50 years) and grudges.
- **Goals:** 2-3 aims at a time (Prosper, Secure the realm, Restore order, Recover finances, Conquer, Avenge, Reclaim lost land, Expand peacefully, Rise in rank, Spread the faith, Build alliances, Contain a rival, Break free, Rule the sea, Advance learning) plus a forced "Win this war" in every war. Reviewed every 12-24 months or after a shock.
- **Council:** six ministers (Treasurer, Steward, Marshal, Chancellor, Spymaster, Priest) from the court; a minister's skill sets how well they judge; an empty seat is an unnamed official. Gold above a reserve (3 months of upkeep, 6 at war) is split between them by the aims; a clearly worthwhile big project can draw on every share.
- **Plans with steps and deadlines** (scout, claim, army, allies, declare), dropped when too costly, when the odds fall under 30% or after two missed deadlines. After a war a realm rests 3-8 years before choosing another.
- **Personality** comes from the ruler's traits plus the realm's tradition; the old archetype names stay as labels. A new ruler can change a realm's course.
- **Difficulty changes only how well the AI thinks** (how far it plans, how often it reviews, how much it misjudges, whether it coordinates). No aggression multiplier, no bonuses.
- **You can see it:** the diplomacy screen shows a realm's intentions if you are allied, married into it or have a spy network of level 2+ there ("Unknown intentions" otherwise). Developer mode shows each realm's full mind (aims, plans, council, budget, memory, decision log with reasons).
- **Economy fixes from 1.4.4:** food plan aims at 1.10x need (1.20 at war or when stores are low, 1.00 when full); Lumber Mill, Stone Quarry and Iron Mine take 10% more workers per level before crowding; AI taxes start and stay Moderate in peace (High at most in debt or war).
- Save version 13; 1.4.4 saves load (the old AI state is dropped and each realm rebuilds its mind on the first day). Government rework renumbered to 1.4.6.

## 1.4.4 (2026-12-08): economy 2 "Land, Labour, Market"

- **New economy, old one removed:** no land ceiling, no job tiers, no Land Works. You build, set the capital's worker sliders and the tax rate; everything else runs itself.
- **Land and labour:** each sector's output follows one smooth curve per province: the first workers produce most, each further one a little less, never zero. Terrain, Farms, Harbor and the other production buildings (+8% a level) move the curve.
- **Food decides population:** 0.02 food per person a day. A surplus lets provinces grow, a deficit slows them, empty stores bring famine. Houses give shelter, growth and happiness; above shelter people have fewer children and are unhappier, but there is no cap.
- **Automatic realm market:** each realm sets its own prices from the world price and its own stores, sells gluts and buys shortages every month. Duty on sales goes to the crown. Shown in Realm > Economy (realm price, days in store, last month abroad).
- **Tax on value:** gold is a share of everything produced, valued at realm prices (Town Hall +3% a level). Building prices follow world material prices; missing materials are bought when you order.
- **AI:** plans food for the whole realm first, then puts each worker where the next one is worth most; builds Houses when crowded.
- Save version 12; 1.4.3 saves load (Land Works refunded in full). Government rework renumbered to 1.4.5.

## 1.4.3 (2026-12-08): structural economy rework

- **Land feeds people:** each province has a land carrying capacity (terrain fertility, size, river, coast, capital). Population stops near the lower of land and shelter. Houses now give 2,500 shelter per level (was 3,750).
- **Land Works** (new building, levels 1-5): Forest Clearing, Irrigation, Drainage or Terraces by terrain, +10% land per level. Agriculture adds +3% land per level.
- **Steady growth:** growth slows smoothly toward the ceiling. The Farms/Houses growth bonus is 0.05% a month per level (was 0.3%), and settlers are halved. People above the land drift away slowly.
- **Job tiers:** each sector has a number of good jobs per province (farms by land, mines and mills by size, markets by people). The next as many give 60% output, the rest 25%. Auto and AI staffing put each worker where the next one is worth most.
- **Realm prices:** full stores make goods cheap (price index 1.6 empty to 0.4 full). Merchant gold follows the realm's trade value. Shown in Realm > Economy.
- **AI:** builds Land Works when the land is full, stops overbuilding Houses and job slots nobody can use well, and starts Gunpowder as soon as it qualifies.
- **Performance:** characters and noble houses are indexed per day instead of scanned (late game about twice as fast).
- Save version 11; 1.4.2 saves load and settle gently. Government rework renumbered to 1.4.4.

## 1.4.2 (2026-12-07): AI, ranks, autonomy, research, Serbian

- **AI overhaul:** staged war plans (claim, prepare, re-assess, cancel); personality weights for Great Power actions, spies, private wars and tribes; vassal tribute, wards and release; titles and succession laws; army split and dismiss. Coalition thresholds scale with the number of realms.
- **Telemetry:** cumulative event counters that survive chronicle pruning (save v10), gold ledger shares, AI usage table, profiler sections, tech-tree share in sims.
- **Unit cards:** class-relative bars, monthly upkeep incl. iron and piety, requirements, crew/carry/slots, effective values, tier label; verified descriptions; art polish.
- **Cultures:** renamed cultures with their own name pools and native titles; new Drevan group (Rasan, Volodan, Lechan); Tarkhai tribes; mixed culture shares with slow assimilation (0.25% a year); Cultures tab. Swordsmen are raised from peasants.
- **Ranks:** realm names and ruler titles by rank (e.g. Župa / Kneževina / Carstvo); rise by coronation, fall after two years too small or when the capital is lost; a new dynasty must be crowned within 5 years. Title in the top bar.
- **Characters:** gender law per culture; no character appears from nothing after world creation (counted and checked); houses marry on their own; you choose which of your kin marries; kinship labels and a Rival bond; every picker shows family line and loyalty.
- **Autonomous provinces:** only the capital (and crown lands) is managed by hand; other provinces follow their policy (focus, gold investment slider 0-200%, tax). Direct rule removed.
- **Recruiting:** choose which provinces give the manpower.
- **Crown Lands:** a few provinces beside the capital ruled by the crown, with per-government variants.
- **Research:** much slower (higher costs, staged University/War Academy requirements, outer schools count half); reorganised research screen; notification and pause on completion.
- **Language:** English, Serbian Cyrillic and Serbian Latin (Options or the language button).
- Government rework moved to 1.4.3.

## 1.4.1 (2026-12-07): balance

- Tribes start less friendly (goodwill 20) and raid more often.
- Spheres of influence raise threat (+1), and attacking another Great Power's sphere member raises it by 2.
- Coalitions form from threat 12 (was 15).
- Fixes found by the 1.4 run: honouring a call to arms no longer counts as breaking your treaties with the other side (honour had collapsed), and spy missions no longer crash when their target changes.

## 1.4 (2026-12-07): Diplomacy & Intrigue

Saves from 1.0 to 1.3.1 load (save version 9). Old honour converts to the new 0-100 scale; old vassals become Feudal vassals; barbarian camps become the new tribes.

### Standing and casus belli
- **Honour 0-100** and **threat 0-100** with real jobs: honour changes acceptance, stability and who will ally with you (under 30, nobody); threat drives coalitions and fades in peace.
- **Casus belli**: Claim, Reconquest, Holy war, Border friction, Retribution, Liberation, Coalition, Subjugation. Each has its own threat and honour cost and makes some peace terms cheap. War without one: -10 legitimacy, terms cost double, their allies always join. Pick the casus belli when you declare war.
- **One coalition rule**: threat 15 with 8% of world power, or 12% of world power alone.

### Great Powers
- **Power score** from military, income, population, land, technology and prestige; the top 5 (8 on Large and Extreme) are Great Powers and gain +1 prestige a month.
- **Actions** (prestige): Enforce Peace, Demand Tribute, Sphere of Influence, Guarantee, Congress, Arbitrate. A rival Great Power may contest; the stronger wins. Refusing a demand gives the Great Power a casus belli.
- **Prestige spending**: demand vassalage 20, coronation 30 (+10 legitimacy, once per 10 years), marriage claim 15, host a federation election 10.
- **Envoys**: 2 + Embassy level; each proposal or action ties one up for 30 days. Embassy also +5 acceptance per level, and at level 5 shows the casus belli rivals hold against you.

### Vassals and federations
- **Vassal types**: Tributary (20% tribute), Feudal (15% and a levy), March (no tribute, +20% defence). Liberty uses the shared loyalty formula; vassals over 80 liberty rise. Peaceful integration over 5 years.
- **Federations**: council votes, cohesion, a vault (2% deposits, levels 1-5, can be sacked or robbed) and a Federation Army paid by the vault; common market (lower market fee).

### Espionage
- **Spy networks** (0-100) per target, built by assigned agents and a **spymaster** (+3% success per Intrigue point). Agents can be caught: executed, turned or traded.
- **New missions**: fabricate claim, bribe a baron, stir a feud, steal from a federation vault, sabotage roads, expose forgery, plant false intel, poison wells. An exposed plot gives the victim a casus belli.

### Noble houses
- **Private wars**: grudges between neighbouring houses lead to war at 70. Allow, arbitrate, forbid (legitimacy 60) or back a side. **King's Peace** law bans them at -5 loyalty per house. A house holding over 40% of the realm's nobles plots faster.

### Frontier tribes
- A fixed set of **named tribes** (4-8 by map size) live in camps in the wilds; a destroyed camp scatters the tribe and it rebuilds elsewhere. No camps spawn at random any more.
- **Goodwill**: above 50 they stop raiding you. Gift gold or iron, hire a warband, trade horses (-20% Light Cavalry), pay them to raid a rival, marry into the chieftain's kin (absorb the tribe after 10 years), or settle them on your frontier as a **Tribal March** vassal.
- **Retinue cap**: Holy Order Knights and warbands share 40% of the army size cap (+5% per Palace level).

### Interface
- **Diplomatic map mode** (Shift+5): spheres, federation and coalition stripes, Great Power crowns. Map modes now have hotkeys Shift+1 to Shift+0.
- **Right-click** a realm, a tribe camp or your capital for the new actions, greyed out with the reason and with costs shown.
- Espionage screen shows networks and agents; the Realm Ledger has a fuller External section.

### Fixes
- The Negotiation technology now improves peace terms (5% cheaper demands per level).
- Legitimacy changes from wars, lost capitals, broken treaties and excommunication read the balance table and notify you.
- River crossings: the +15% defence now applies against attackers who just crossed a river (it used to apply to any battle in a river province).
- Unused code removed.

## 1.3.1 (2026-12-07): rebel army caps

- A rising's Rebel Host now obeys the rebel realm's army caps (size and number of armies). Extra men stay in the rebel capital's garrison. Source of the over-cap armies in the 1.3 run (25-year recheck: 3 over-cap armies before, 0 after).
- Fix: a rising used to copy half of each garrison into the host without removing it, which doubled those men. It now moves them.

## 1.3 (2026-12-07): Nobles & Realm

Saves from 1.0 to 1.2.1 load (save version 8); old realms get their noble houses on load.

### Noble houses
- **4 to 8 houses per realm**, each with a head, family, specialty (Martial, Mercantile, Pious, Scholarly, Intrigue), goal, renown and loyalty. The loyalty tooltip lists every term.
- **Council** of 3 seats plus 1 per 2 Palace levels: +10 loyalty and a bonus by the house's specialty.
- **Actions**: gifts (500/2,000/5,000), titles, marriages with a dowry, imprison or release the head, exile. Court > Noble houses.
- **Demands**: houses ask for a seat, gold, a title or land; refusing is a grievance that fades over 5 years.
- **Conspiracies**: houses under 30 loyalty plot; when a plot ripens, the disloyal houses' lands rise in a civil war.
- **Cadet branches** split from large houses; new houses appear as realms grow. Family trees on the Noble houses screen.

### Barons
- You rule the capital directly; **barons run every other province** and pass on 90% of its yield (less if disloyal). They spend the rest building by the province's **focus** (Economy, Military, Growth, Faith).
- **Direct rule** for full yield and work sliders: 1 slot plus 1 per 3 Palace levels and 1 per 5 Town Hall levels; the house resents it. Grant provinces back to houses.
- Disloyal barons send no noble levies. Baron, focus and direct rule are in the province Work tab and the right-click menu; baron provinces fly the house banner in the settlement scene.

### Legitimacy, succession, court
- **Active legitimacy**: monthly drift from Palace, loyal and disloyal houses, faith unity, heir and regency, Royal Court; one-off changes from wars, holy wars, lost capitals, broken treaties and excommunication. 80+ gives stability and tax; under 50 hurts; under 30 brings pretenders.
- **Succession laws**: Primogeniture, Seniority, Elective (houses vote), Tanistry (tribes). Changing law costs legitimacy and stability.
- **Royal Court** spending slider (3-10% of income) buys legitimacy and loyalty.
- **Commonwealth** now needs Civil Law 8, University 11 and 3 houses loyal for 10 years (no gunpowder); its elections are a house vote.
- **Realm Ledger** (Court hub): admin budget bar with its breakdown, stability, nobles and external ties on one page.

### Calendar
- The game now starts in **879** and uses **real month lengths** (28-31 days, 365-day years). Monthly income and charges fall on the first of each month. Old saves keep every duration and show their dates on the new calendar.

### Buildings and world
- **Guildhall** houses one guild (Smiths, Masons, Carpenters, Merchants, Bakers) that boosts one product strongly; pick it in the Work tab or leave it on Auto.
- **Warehouse** also cuts food spoilage, pillage losses and army supply loss nearby. **Town Hall** is the local counter to unrest.
- **Admin budget**: direct rule and recent annexations cost extra administration.
- **Start fairness**: realms with clearly poorer starting land get an extra province (or farms).
- Vassal liberty uses the same loyalty formula as noble houses.

## 1.2.1 (2026-12-07): gold balance

- Every building costs 10% more gold (other resources unchanged); building maintenance rises with it. Against gold hoarding found in the 1.2 50-year run.
- Building maintenance doubled: 2% of the gold price of a building's current level each month (was 1%).
- **Festivals**: spend one month of gold income for +10 happiness in every province for a year (Taxation panel or right-click your province). AI realms hold them when their treasury overflows or their people are unhappy.
- More gold sinks are scheduled with later versions: Royal Court and gifts to noble houses (1.3), training drills, fortification upkeep and mercenaries (1.5), wonders (1.7).

## 1.2 (2026-12-07)

Saves from 1.0, 1.1 and earlier 1.2 builds load (save version 6).

### Developer mode
- `tools/dev.js` query CLI, causal modifier traces, AI decision log with scored alternatives, yearly snapshots, diffs, outlier detection, invariant checks with context, markdown digests and a system interaction map (`docs/DEV_MODE.md`). In game: Ctrl+Shift+D.

### Culture
- **Five culture groups** placed by geography: Imperial (central plains), Highland (hills and mountains), Maritime (coasts and islands), Northern (cold north), Southern (deserts and the hot south), each with 2-3 named cultures and its own bonuses and weaknesses.
- **Foreign culture**: -5 happiness and -10% tax in provinces whose culture the ruler does not share or accept. Provinces assimilate about 1% a year (twice as fast within a group, faster with Temple, Town Hall and nobles).
- **Accepted cultures**: 1 plus 1 per 3 Palace levels; accept from the Realm screen or the right-click menu.
- Same culture group +5 relations, opposite groups (Northern and Southern, Imperial and Highland) -5.
- Pick your culture group at setup; your start is placed in a matching region. New **Culture** map mode.
- Armies campaigning in the hot south now suffer summer heat attrition (Southern realms are immune; Northern realms ignore winter attrition).

### Faith
- **Faith identities**: Radiant Faith +10% tax and +2 stability (holy wars cost 50% more piety); Old Covenant +10% research and +3 diplomatic acceptance, -5 morale; Way of the Ancestors +10 morale and +10% noble growth, -5% trade.
- **Piety**, a new resource: 60 a month per Temple level in every province you hold, +1 per 100 clergy, +20% under Theocracy, +15% with a pious ruler, +50% during a holy war, -25% when tolerant, +25 per holy site of your faith. Above a year of income, 10% of the excess fades each month.
- **Clergy**: about 1% of the people, capped at 60 per Temple level. They pay no tax, add up to +4 happiness and speed conversion.
- **Conversion**: provinces of another faith convert toward yours (2% a year, +3% per Temple level, plus clergy). Lands without a ruler, or under a tolerant one, drift toward neighbouring temples.
- **Holy sites**: three per faith. Holding one of your faith gives piety and prestige; losing it costs 5 stability. The AI goes after realms holding its holy sites. Shown as ✦ on the map.
- **Piety actions** (right-click a province or realm; greyed with the reason): missionaries (600 piety, +25% conversion, also into bordering provinces), holy war (5,000 piety; no prestige loss; co-religionists and your league may join; +10 morale, +5% attack, half war exhaustion; +500 piety for the winners), excommunication (the head of the faith only; 6,000 piety; five years as a foreign faith, -10 stability, open to holy war). Proclaim tolerance and found or join your faith's **league** on the Government & faith screen.
- **Holy Order Knights**: Knight stats in white caparisons, raised from nobles at a Temple 5+, 30 piety each, 2.2 piety a month upkeep. 80 per Temple level in the realm. A faith bonus raises their attack and toughness (+2% per realm of the faith, up to 20%; +1% per 2% of world power held by the faith, up to 15%) and morale (+5 per holy site you hold, up to 15). Without piety, 10% desert each month.
- **Found your own faith**: needs a Temple 10 and 50,000 piety. Choose a name, a colour and 2 of 7 tenets (Warrior Creed, Prosperity, Scholarly, Fertile, Iron Discipline, Zealous, Monastic). Your realm and provinces convert at once and your capital becomes the first holy site, and the strongest realm of every other faith declares a holy war on you. Survive them all for 5 years of +10 happiness and faster spread, +20 legitimacy and wary neighbours; lose one and you return to your old faith with half your piety. The AI founds a faith only when strong, stable, at peace and very devout.
- Piety in the top bar with a monthly breakdown.

### Seasons
- The map changes with the seasons: green spring, golden summer with a drought-brown south, autumn colours, snow in winter. Rivers freeze in the cold north in winter and run muddy in spring and autumn. Settlement scenes and battlefields take their ground colour from the season and climate; northern battlefields lie under snow in winter.

## 1.1 (2026-12-07)

Patch 1.1 is a large content and balance update. v1.0 / v1.0.1 saves still load (they are migrated through save versions 2, 3 and 4).

### World
- **Continents**: a setup option for 1 to 5 continents separated by ocean channels, with kingdoms shared out fairly between them.
- **Islands**: random small islands (seeded count and sizes, unclaimed at the start).
- **Rivers** that follow drainage, drawn as tapered curves with tributaries; river provinces get trade and housing bonuses.
- **Latitude climate**: cold north (tundra, taiga), hot south (desert); climate affects harvests, marching and battle weather.
- **Extreme world size**, twice Large, for up to 80 AI realms.
- **Seasons**: harvests by climate (food averages out over the year), slow winter marches, winter attrition in hostile land, winter storms at sea, rain and snow in battles, snow on the map.
- **Fog of war**: you see land within two provinces of your own, around your armies and fleets, your allies' and vassals' land, and realms your spies scouted in the last 90 days. Elsewhere the map shows terrain and the last owner you saw. Fog applies to the map, side panels, hover text, rankings, the diplomacy list and battle reports. It can be turned off in setup.

### Economy
- **Population strata**: nobles and peasants. Nobles pay twice the per-head tax, are few, breed slowly and are the only recruits for Swordsmen, Pikemen and Knights.
- **Growth rework**: logistic growth that slows near the housing cap, driven by food and happiness, with building bonuses on top; overcrowding hurts happiness and can start plague.
- **Workforce sliders**: 60% of peasants work. Each province has job slots per sector (farms, harbor, lumber, quarry, iron, market, construction). Workers shift gradually, and idle hands pay half tax and form the recruitment pool. An Auto button fills food first.
- **Monthly expenses**: troop, garrison and ship gold upkeep, and building maintenance (1% of the level's gold cost), are charged once a month. Food is still eaten daily.
- **Corruption**: 1% a month of any treasury above 12 months of income.
- **Food spoilage** of 2% a month, population-based market demand, and iron upkeep for armoured and gunpowder troops.
- **Hurry construction**: pay 1.5x the value of the remaining work to finish an order now.
- **Research rebalance**: diminishing returns per level, clear caps and real per-level tooltips.
- **Governments**: choose the starting government at setup. The new Commonwealth endgame government is added.
- **Building level cap**: every building stops at level 10; capital buildings can reach 11, and finishing a level 11 gives +2 prestige. Buildings that used to go to 15-25 levels now give more per level (Farms 800 jobs, Houses 3,750 housing, Warehouse 3,750 storage, Market 180 jobs, University +1.5 and War Academy +2.25 research, 300 free garrison per Barracks, Archery Range or Stables level), so a fully built province is about as strong as before. Costs grow at least x1.55 and build times x1.15 per level. Unit, building and research requirements were rescaled; Gunpowder needs War Academy 11. One extra field army per 2 War Academy levels. Old saves are converted on load, rounding levels up so no province loses output.
- **Century pacing**: gunpowder is meant to arrive around year 100 (800,000 research points; the AI starts it only when nothing else is left). Trade agreements give diminishing returns.

### Military
- **Real-time tactical battles and castle sieges**. When your army fights, the game asks "Auto-resolve or Manual". The battle map reflects the real terrain, rivers and weather; castles scale from level 1 to 10 (walls only).
- **Battle depth**: generals with a Bodyguard unit and a morale aura (an army routs if its general falls), surrounded penalties and surrender, camps where missile troops refill ammunition, and visible charges, volleys, smoke, routs and bodies.
- **Late gunpowder**: Handgunners, Pistoleers and Cannon from the new Arsenal building, behind very expensive research.
- **Prisoners of war**: release, recruit or execute; captured generals can be ransomed, held as hostages or executed.
- **Army caps**: 5,000 men plus 1,000 per Palace level; 2 field armies plus 1 per 2 War Academy levels.
- **Free garrisons**: 300 men per Barracks, Archery Range or Stables level (Siege Workshop and Arsenal: 225 and 150 men's worth), with no upkeep.
- **Illustrated unit cards** for every unit type, tinted in your colours.
- **Fleets**: Light, Medium and Heavy ships, shipyards, admirals and flagships, embark and land, rivers for Light ships only, and drowning when a laden ship sinks.
- **Naval battles** by hand or auto-resolve, with **wind**: direction and strength, tacking upwind, weather gauge, strong wind spoiling aim, and slow shifts.
- **AI navies**: the AI builds patrols and transports, hunts weaker fleets and launches sea invasions.
- The AI judges rivals from its own vision and spy reports, scouts before war, and buys iron and food before campaigns.

### Interface
- **Kingdom flags**: a designer at setup, and generated flags for AI realms and rebels.
- **Hub navigation**: Realm, Military, Diplomacy, Court and World hubs with tabs, plus labelled buttons.
- **Top bar**: labelled resources, monthly changes, trend colours, and itemised breakdown tooltips. Stability is shown too.
- **Map**: a right-click province menu, a minimap, a province and realm search box, and a season icon on the date.
- **Settlement scene**: double-click any province for an illustrated town view. Buildings are drawn by level, from timber through stone to bannered stone.

### Fixes
- Main-menu confirm dialog (1.0.1). A split army no longer loses men when the army limit refuses it.
- Building descriptions now match the rules.

### Under the hood
- Late game runs about 14 times faster, thanks to cached alliances and a single-source AI path search.
- Dense code was unfolded, and the economy's balance constants moved to `src/data/balance.js`.
- The test suite grew from 34 to 104 tests. The new determinism tool is `tools/dethash.mjs`.
- The simulation harness can now checkpoint and resume, so 50-year runs can be split into chunks.
