# Development Roadmap

## Done (2026-12-06)

1. Research of the inspiration game's mechanics (`ORIGINAL_GAME_RESEARCH.md`).
2. Simulation core: world generation, economy, population, market, construction, research.
3. Military: units, recruitment, movement, supply, battles, sieges, pillage.
4. Diplomacy, wars, vassals, federations, coalitions; layered AI with personalities and difficulty.
5. Dynasty and characters, government, religion, stability, rebellions, espionage, barbarians, free cities, events, history, victory.
6. Save/load with versioning, checksums, migrations, autosave and export.
7. Browser interface: menu, setup, map, side panels, 21 screens, decision dialogs.
8. Automated tests (34), headless browser test, simulation harness; balance passes 1 and 2.
9. Documentation set.

## Next, in priority order

1. **Human play-testing** of the first two hours: early priorities, clarity of tooltips, how fast neighbours become dangerous.
2. **Late-game economy:** slow population and income growth after year 10 (housing cost growth, market diminishing returns).
3. **Personality balance:** check why Merchants dominate and Conquerors die out; tune war targeting and coalition triggers.
4. **AI uses intelligence:** let AI threat estimates come from its own spy reports instead of blurred true values.
5. **Espionage unit tests** and a test that reaches each victory type in a scripted world.
6. **Fleets:** transport and naval battles over sea lanes.
7. **Seasons:** winter attrition and harvest cycles.
8. **Minimap** and a province search box.
9. **Cross-browser check** in Firefox and Safari.
10. **Performance:** incremental overlay redraws for very large maps; profile sieges in late-game large worlds.

## Release plan (approved by Rajko 2026-12-07; supersedes the version numbers in the sections below)

One theme per release, built one step at a time: ship 1.1, then build only 1.2 on its own branch, ship it with a report, and stop until Rajko says go. No sims until Rajko lifts the halt. The detailed specs below keep their original headings; this table says which release each one now belongs to. `docs/FEATURES_PLANNED.md` has the same grouping in short form.

| Release | Contents (spec sections below) |
|---|---|
| **1.2 Faith & Culture** | Developer mode first (tooling); then Religion expansion, piety, holy sites; player-founded faith; Holy Order Knights; culture groups (5 groups by geography, assimilation, relations); culture map mode; holy-site markers |
| **1.3 Nobles & Realm** | Noble houses; barons rule the provinces; active legitimacy; building identity reworks (Town Hall unrest, Training Grounds, Warehouse, Guildhall); start fairness at map generation (spec to be recorded) |
| **1.4 Diplomacy & Intrigue** | Diplomacy depth (vassals, federations, coalitions); Federation Vault and Army; casus belli, threat and honour; espionage networks and spymaster; diplomatic map mode |
| **1.5 Warfare** | Veterancy; equipment tiers (Smithy decision first); chance-based melee and bonus cap; scaled battlefields; fatigue and reinforcements; mercenaries; battle AI difficulty; supply wagons, size-scaled supply, withdraw, ambush, supply raids, partisans (spec in docs/FEATURES_PLANNED.md) |
| **1.6 Seas & Trade** | Pirate Haven; Galleon; real boarding; trade roads; resource deposits (spec to be recorded) |
| **1.7 World & Endgame** | Plague and Infirmary; events overhaul; 7 wonders; the 3 crises with Crises Off/Normal/Brutal; world-map markers; distinct map modes with relief shading; victory screen and campaign history |
| **2.0 3D** | The former "1.4 visual update": settlement, sieges, naval, field battles, then the optional 3D world map; plus the Codex |

Standing rule for every release: new actions go in the right-click context menu.

## Patch 1.2: politics and faith (now split: faith -> 1.2, nobles/legitimacy/barons -> 1.3, Pirate Haven/Galleon/boarding -> 1.6) (approved, not built in 1.1)

Rajko split the scope on 2026-12-06: 1.1 is frozen, and the following systems are designed together as one politics-and-faith system with a single path into stability and rebellion. Build on a new branch after 1.1 ships.

1. **Religion expansion.** Faith identities (Radiant: +10% tax, +2 stability, holy wars cost more piety; Old Covenant: +10% research, +3 acceptance, -5% morale; Way of the Ancestors: +10% morale, +10% noble growth, -5% trade). Piety resource (temples, theocracy, pious rulers). Clergy stratum about 1% of population capped by Temple level, pays no tax, gives happiness, conversion and piety. Three holy sites per faith (piety and prestige; losing one costs stability; AI retakes). Monthly faith spread. Piety actions: missionaries, holy war (no reputation loss, same-faith allies may join), excommunicate, tolerance toggle. Religious leagues. AI zeal by personality.
2. **Holy Order Knights** for every faith: Knight stats, recruited from nobles, 80-man blocks. Recruit 10 wood, 35 iron, 30 food, 30 piety per knight. Upkeep 2.2 piety + 0.9 food per month, times (1 + faith bonus). Faith bonus (monthly): +2% att/def per follower kingdom (cap 20%), +1% per 2% world-power share (cap 15%), +5 morale per held holy site (cap 15). Needs Temple 5; 80 knights per Temple level. No piety: 10% desert per month.
3. **Player-founded faith** at Temple 10 with a large piety cost: name, colour, 2 of 7 tenets (Warrior Creed, Prosperity, Scholarly, Fertile, Iron Discipline, Zealous, Monastic). Piety income +60/month per Temple level, +1 per 100 clergy, +20% Theocracy. The strongest kingdom of each faith declares holy war. Holy war: +10% morale, +5% attack vs those faiths, faster piety, -50% war exhaustion. Win: 5 years +10 happiness, +15% spread, +20 legitimacy. Lose: provinces back, half piety. AI founds only when sensible.
4. **Noble houses:** 4-8 per kingdom owning noble shares; heads are court characters with power, attitude and goals; demands, refused levies, conspiracies that take nobles and provinces; council of 3-8 seats by Palace level; titles, marriages, imprison, exile. AI uses the same rules.
5. **Active legitimacy:** monthly +0.1 per Palace level, +0.3 per loyal house, +0.2 faith above 80%, +0.2 ruler 40+ with adult heir; -0.4 per disloyal house, -0.3 no heir, -0.2 regency. One-off: war win +5, holy war +10, piety coronation +10 (once per 10 years), defeat or capital lost -5 to -15, treaty break -2 to -8, excommunication -10. Effects: 80+ gives +2 stability, +5% tax, houses demand less; 30-49 gives -2 stability and doubled conspiracies; below 30 spawns pretenders and civil war backed by disloyal houses or foreigners.
6. **Pirate Haven** (Rajko, 2026-12-06): small chance at world generation that a pirate republic spawns on one small island, at most one per game. One unique ship type, the **Pirate Ship**: attack 45 / hull 280, faster than any regular ship, carries 250 pirate raiders, sails coasts and open sea, may enter river mouths but never sails upriver; x1.5 against Light ships and harbors; boards beaten ships to capture them; +20% when outnumbering the enemy; flees below 40% morale. The pirate fleet grows only from loot and captured ships and shrinks when raids fail (no free spawning). Raids harbors and attacks small fleets. Diplomacy: any kingdom (player or AI) can pay or negotiate for the pirates to leave it alone and/or to attack another kingdom's fleets and raid its coasts.
7. **Barons rule the provinces** (approved 2026-12-07, part of noble houses).
   - The capital is ruled directly. Every other province is run by a baron (a house head or vassal of one) using the AI's build and workforce logic, yielding 90% of its resources and tax to the crown.
   - The ruler sets a focus per province (Economy, Military, Growth, Faith) and the baron follows it.
   - Direct rule: a province can be taken under direct rule for full yield; it uses 1 administrative capacity and lowers that house's attitude. Palace and Town Hall add direct-rule slots.
   - Loyalty: loyal barons build well; disloyal ones skim more (up to 25%), refuse levies and can join conspiracies.
   - The AI plays by the same rules.
   - Integration notes: (1) workforce sliders only in the capital and direct-rule provinces, barons set the rest from the focus; (2) direct-rule provinces count double in the administrative-capacity unrest calculation; (3) a conquered province goes to a house (which pleases it) or into direct rule, AI likewise; (4) nobles in a baron's province come as house levies, so a disloyal house means fewer noble troops; (5) capital-only buildings unchanged; (6) the settlement scene shows the baron's banner; (7) 1.2 sims check that baron yield stays within about 10% of player-optimal.

After 1.2 is built: 10 simulations of 50 years, a findings report, and a separate `imperium-1.2.zip`.

### Galleon (approved 2026-12-06)

Late-game gunpowder warship, a fourth ship type.

| Stat | Value |
|---|---|
| Attack / hull | 110 / 800 (Heavy is 70 / 600) |
| Speed | as Medium (better sails than Heavy) |
| Carries | 800 troops |
| Combat | long-range broadsides before ships close, with smoke and muzzle flashes like cannon |
| Bonus | x1.5 on open ocean; x1.3 against harbours and coastal walls |
| Requires | Bombards tech, Harbor 9, and an Arsenal in the kingdom |
| Cost | 1,500 wood, 500 iron, 1,800 gold |
| Upkeep | 500 gold per month |
| Weakness | slow to turn, most wind-dependent ship; can be boarded and captured by several smaller ships |

Also needs: a ship card, auto-resolve values, AI build rules (only rich kingdoms, a few at most), and a sprite in the naval view.

### Real boarding and ship capture (approved 2026-12-06)

- Embarked troops add to a ship's boarding strength, scaled by their melee stats.
- A ship beaten by boarding is captured into the winner's fleet instead of sunk, with a damaged hull and low morale. Applies to all ship types, matching the Pirate Ship rule.
- Naval auto-resolve mirrors this as a capture chance for ships lost while boarded.

## Former 1.3 plan (now spread over 1.3-1.7, see Release plan) (approved by Rajko 2026-12-06; build after 1.2 ships)

1. **Trade routes.** Each trade agreement creates a visible road on the map from one capital to the other (merchant sea lanes where the path crosses water), following the shortest safe path. Each route earns gold for both sides monthly, based on distance, both markets' size, and Roads or Harbors along the way. Armies moving along a trade road move 10% faster (stacking with the Roads building up to a cap; invaders benefit too). Enemies, barbarians and pirates can raid a route for loot; protect it with an escort army or fleet or forts along the path. War closes routes through enemy land, so blockades matter.
2. **Disease and plague.** Outbreaks start in crowded, poor or besieged provinces and spread along trade routes, armies and fleets. Infected provinces lose population monthly and production falls; armies passing through can catch it. Counters: Medicine tech, quarantine (closes a province's trade and movement), Temples for morale. Rare great plagues sweep a whole continent.
   - **Infirmary** (approved 2026-12-07): levels 1-10, any province; per level -8% plague death rate and -5% infection chance (caps -60% / -40%); +1% peasant growth per level while there is no plague. Mostly gold and stone, requires Houses 5, no jobs, monthly upkeep.
   - **Plague actions:** quarantine a province (halves spread to neighbours; -50% production and -5 happiness there); close trade roads (stops spread along them and their income); pray (1.2: costs piety, small death-rate cut and +happiness; clergy help).
   - **Outbreak risk** rises with overcrowding above 95% (already in 1.1), armies, sieges and trade roads. AI builds Infirmaries in big provinces, more after an outbreak.

**World-map markers and effects** (approved 2026-12-07; 1.3 items built in 1.3, markers of 1.2 systems built with 1.2). Same 2D parchment style.
- Permanent markers: Federation Vault chest on the host capital (glows by vault level, "looted" mark after a sack); trade roads drawn capital to capital, thicker with more trade, dashed when war closes them, red where raided; holy sites as faith symbols in the holder's faith colour (1.2); Pirate Haven skull flag once not fogged (1.2); castle wall icon sized by Fortress level; capital crown and small baron banners on other provinces (1.2).
- Dynamic effects: plague tint spreading between provinces with a quarantine hatch; crossed swords on active battles, smoke over besieged provinces, scorched tint on raided land for a few months; seasonal snow (exists) and spring mud on roads; small fires on provinces near rebellion; diplomatic map mode with federations as shared borders, coalitions as a red outline around the target, vassals striped in the overlord's colour.
- Rules: everything respects fog of war; layers toggle in a map-layer menu; icons and tints only, nothing heavier than smoke.

**Espionage depth** (approved 2026-12-07, 1.3). Today: Spy Guild in the capital (+4 spies, +1 counter-espionage per level), spies reveal fog, 8 one-shot missions.
- Spy networks per target kingdom (0-100), built over months; missions need network strength; getting caught damages the network.
- A named spymaster court character whose skill and traits affect success; can be bribed or turned.
- New missions: fabricate a claim (casus belli), bribe a baron or noble house (1.2), steal from a Federation Vault, poison water to start a plague (high risk, huge honour loss if exposed), sabotage trade roads, expose a fabricated claim, plant false intel so the AI misjudges your army.
- Counter-espionage: caught spies executed, turned into double agents, or traded; an exposed mission gives the victim a free Retribution casus belli.
- Map: your networks show as an eye icon, discovered enemy networks in red; fog rules apply.
- AI: schemers use it heavily, honourable rulers only scout.

## Standing UX rule (approved 2026-12-07, all future versions)

The map's right-click context menu is the main way to act.
- Actions depend on what is clicked: own province (build/upgrade with top 3 suggestions plus "more", recruit, garrison, baron focus or direct rule, quarantine, settlement); foreign province or kingdom (declare war with available casus belli, propose treaty, gift, spy missions, fabricate claim); own army or fleet (move, attack, siege, embark, merge/split, stance, return to camp); enemy army (attack, intercept, scout); map markers (vault deposit/view, trade road close/protect, holy site holy war).
- Only actions possible now are shown; unavailable ones are greyed with a short reason ("needs Barracks 3"). Costs show inline; hotkeys next to actions.
- Shift-right-click queues army orders; Ctrl-click selects several provinces to apply one action to all ("build Farms in all").
- Every new 1.2 and 1.3 system adds its actions to this menu instead of a new menu.

**Distinct map modes** (approved 2026-12-07, 1.3). Each mode gets its own visual language, not just a recolour.
- Political: flat bold realm colours, thick borders, realm names written large across their land; terrain hidden except coasts and rivers.
- Terrain: no realm colours; natural tones with relief shading from a height map (hills and mountains cast shadows), forest and mountain symbols, thin dotted borders.
- Diplomatic: greyed world with only your relations in colour (green allies, red enemies, stripes for vassals).
- Economic, Faith and other data modes: heatmap on a pale parchment base with a legend.
- Short cross-fade when switching. Hotkeys: the approved "1-6" clashes with the game-speed keys 1-4, so use Shift+1-6 (or F1-F6) unless Rajko prefers to move the speed keys.

**Wonders** (approved 2026-12-07, 1.3). Exactly 7 per game, no more.

| Wonder | Needs | Effect |
|---|---|---|
| Great Cathedral | Temple 10 | +piety, +faith spread, +2 stability |
| Grand Library | University 11 | +15% research |
| Colossus Harbor | Harbor 10 | +20% trade, +1 fleet cap |
| Imperial Road | Roads 10 | +10% army speed everywhere, +admin |
| Great Wall | Fortress 11 | +50% defence in border provinces |
| Royal Mint | Market 11 | +10% tax, -corruption |
| Hanging Gardens | Houses 11 | +5 happiness, +10% growth |

- Each exists once per world; the first realm to finish it gets it, the others lose 50% of what they invested.
- 5 stages over 5-10 years, about 30-60x the cost of a level-10 building in total; each stage paid when it starts.
- Each needs a capital building level (or a tech). Visible on the map from stage 1; rivals can sabotage (1.3 espionage).
- A conqueror takes the wonder; a siege or plague pauses construction.
- AI: builder and merchant personalities pursue wonders; rivals sabotage or attack wonder provinces.
- Open point: Fortress max level is 10 today, so "Fortress 11" needs either the pending building-level-cap decision or the requirement set to Fortress 10.

**3D world map** (approved 2026-12-07, after 1.4): optional tilted 3D world map reusing the 1.4 three.js engine, behind a settings toggle; 2D stays the default.
3. **Mercenary companies** (detailed design approved 2026-12-06).
   - Companies: 6-10 named companies per world (e.g. "The Grey Lances"), each with a captain with traits, a home region and a fixed troop mix; 1,000-4,000 men in normal 150/80 blocks. Types: infantry, crossbow or handgun, cavalry, and a rare siege company.
   - Hiring: any company whose camp is within reach of your territory. Up-front cost 3 months of pay. Pay 2x normal gold upkeep, monthly. No population and no food (they forage). Outside the army cap, but at most 2 companies plus 1 per 5 Palace levels.
   - Loyalty 0-100: rises with on-time pay, battle wins and loot; falls with late pay, heavy losses and long idleness. Under 30 they demand a bonus; under 15 they desert, or switch sides if an enemy offers more. Unpaid for 2 months, they raid your own provinces on the way out.
   - Contracts: fixed 1, 2 or 5 years, longer terms cheaper per month; early termination costs a penalty. When a contract ends they seek the next employer, possibly your enemy.
   - Between contracts: idle companies wander, may pillage weak or unclaimed land, or take AI service. Losses refill slowly in the home region, so destroyed companies can return years later.
   - AI: rich kingdoms (especially Merchants and Commonwealths) hire in wartime; Conquerors use them as shock troops.
4. **Victory and campaign summary.** Victory screen with the option to keep playing; end-of-game charts (territory, population, wealth, army vs rivals) plus key chronicle moments; a printable "history of your realm" page.
5. **Battle difficulty.** Separate tactical-battle AI setting (Easy, Normal, Hard) that changes how well the AI uses flanking, reserves, camps and its general; never extra troops or stats.
6. **Events overhaul** (approved 2026-12-06).
   - Triggered by real conditions (famine when food runs out, mutiny when troops go unpaid, guild revolt at high taxes); randomness only decides timing.
   - Multi-step event chains over months or years (e.g. plague rumour -> quarantine or ignore -> outbreak or false alarm -> recovery; bastard claimant -> gathers nobles -> demands land or rebels).
   - About 80 events in 8 families: Economy (silver vein, guild strike, market crash, bumper harvest), Military (mutiny, veteran hero, desertion wave, weapon innovation), Court (heir's education, scandal, assassination plot, royal illness), Peasants (bread riots, folk hero, mass migration, festival), Nobles (feuds, land grabs, loyalty oaths; ties into 1.2 houses), Faith (miracle, heresy, pilgrimage, saint; ties into 1.2 religion), Nature (flood, drought, harsh winter, earthquake; ties into seasons and climate), Foreign (embassy, refugee wave, trade offer, border incident).
   - 2-3 choices with real trade-offs (gold vs stability vs relations); options can require traits, tech or buildings.
   - Character-driven: events star the actual ruler, heir, generals or governors and use their traits.
   - No spam: cooldowns per event and per family, about one event per kingdom per few months, rarity tiers.
   - AI chooses by personality; major outcomes go to the chronicle.
   - Data-driven: event definitions live in data files, separate from game logic.
7. **Battle fatigue and reinforcements** (approved 2026-12-06).
   - Fatigue states Fresh, Winded, Tired, Exhausted. Running, charging and melee tire blocks; standing and walking recover slowly. Heavy armour, hot climate, summer, uphill movement, snow and mud speed it up. Winded -5% attack; Tired -15% attack and speed, cavalry cannot charge; Exhausted -30% and faster morale loss.
   - Reinforcements: friendly armies in neighbouring provinces join after a delay from distance and speed, entering from their side's map edge. Each side may hold up to 20 of its 70 blocks in reserve at deployment and bring them in from the edge.
   - Auto-resolve mirrors both: fatigue as a late-round penalty, neighbours joining in later rounds.
   - **Battlefield size scales with battle size** (approved 2026-12-07): 1200x800 for small battles up to 2400x1600 for the largest; open ocean always large. Smooth camera pan and zoom. Reinforcements enter from the real map edge.
   - **Chance-based melee** (approved 2026-12-07, Rajko: keep battles a bit longer): melee hit chance = clamp(0.40 + 0.30 x (att - def) / (att + def), 0.15, 0.75) from the seeded RNG (sims stay deterministic). Flank, rear, surround, fatigue, veterancy and equipment shift the hit chance, not the damage. Target: melee kills about 40% slower; tune with test battles so the average land battle lasts about 1.4x longer. Exceptions stay deterministic stat checks: arrows and other missile volleys, and knight / heavy-cavalry charge impacts. Auto-resolve mirrors it with expected values plus small variance. Purpose (Rajko): stop high-tier units steamrolling. Refinements: hit-chance floor 20% (ceiling 75%), i.e. clamp(..., 0.20, 0.75); combined percentage attack/defence bonuses from equipment tier, veterancy and techs capped at +35% before the formula; knight charges deterministic only on the first impact of each charge, melee afterwards uses chance. Tuning test: a Tier III, 3-star block against an equal-size basic block should win but lose about 25% or more of its men.
8. **Unit veterancy** (approved 2026-12-07).
   - Each army tracks experience per unit type (e.g. "Spearmen of the First Army: 2 stars"), ranks 0-3 stars.
   - Gains: fighting battles, more for victories and hard fights, a little from long sieges.
   - Each star: +5% attack, +5% defence, +5 morale (tactical and auto-resolve).
   - New recruits merged in dilute the average; heavy casualties lower it; disbanding loses it.
   - Stars shown on unit cards and battle blocks. The AI protects veteran armies and avoids mixing in recruits.
9. **Unit equipment tiers** (approved 2026-12-07). On top of global research; weapons and armour upgraded separately per unit type per kingdom.

   | Tier | Weapons | Armour | Needs | Refit cost per 100 men |
   |---|---|---|---|---|
   | I (standard) | base | base | none | none |
   | II (improved) | +8% attack | +8% HP | Smithy 4, Smithing/Armour 3 | 60 iron, 150 gold |
   | III (master) | +15% attack | +15% HP, -5% cavalry speed | Smithy 8, Smithing/Armour 6 | 150 iron, 400 gold |

   - New recruits arrive at the kingdom's current tier; existing men refit in garrison over about a month.
   - Iron upkeep +25% per tier. Gunpowder units get armour tiers only.
   - AI picks tiers by personality (militarists heavy, merchants cheap). Tiers stack with veterancy.
   - Visuals: card art variant per tier (I leather and plain spears; II mail and painted shield; III plate, crested helm, banner); battle-block figures get a brighter metal tint, Tier III blocks carry a standard; per-tier armour/helmet meshes in 1.4.
   - Open point for build time: there is no Smithy building yet. Either add one (fits iron economy) or map the requirement to Barracks/Arsenal levels; decide when 1.3 starts.
10. **Building identity reworks** (approved 2026-12-07; Embassy excluded while diplomacy is on hold).
   - Guildhall: a specialised guild per province (e.g. Smiths, Masons, Weavers), each a stronger boost to one resource instead of a flat +4% to all.
   - Warehouse: also reduces food spoilage and raid losses, and supplies nearby armies.
   - Training Grounds: raises the starting veterancy of new recruits (ties into veterancy).
   - Town Hall: becomes the local counter to unrest and rebellion (ties into 1.2 politics); stops overlapping with the Palace on administration.
11. **Diplomacy depth: vassals, federations, coalitions** (approved 2026-12-07, with the math-check fixes).
   - Vassals: liberty desire 0-100. Power part = 60 x (vassal power / overlord power); plus tribute rate, different faith (+15) and the overlord's wars; reduced by overlord power, shared faith, marriages and gifts. Above 50 no troops sent; above 80 may declare independence, rivals may back it.
   - Vassal types: Tributary (20% tribute, no troops); Feudal (15% tribute plus a levy of 20% of its army; existing vassals migrate to Feudal so old saves load); March (no tribute, guards a border, +20% defence).
   - Integration: after 10 years at liberty under 30, peaceful annexation over 5 years, costing administrative capacity.
   - Overlord actions: raise or lower tribute, call to war, demand the heir as a ward.
   - Federations: council with power-weighted votes on joint wars, admissions and expulsions; largest member presides. Common market (-50% trade fees between members, capped at each member's own trade capacity), joint war chest of 2% of income (a gold sink), passage rights. Cohesion falls with internal rivalries and dominant members; below 30 the federation splits.
   - Coalitions: threat from conquests, broken treaties and power share; forms at 12% of world power, or 8% with a recent conquest streak. War goals: return conquered provinces, cap the target's army, reparations. Members leave one by one as the threat falls.
   - Links: barons (1.2) use the same loyalty math as vassals; holy wars (1.2) can grow into faith coalitions.
   - **Federation Vault** (approved 2026-12-07; replaces the plain 2% war chest): a building in the president's capital, levels 1-5, each adding capacity and +1 cohesion. Members deposit 2% of income (mandatory) and may deposit more; voluntary deposits add council vote weight. Council votes on spending: fund a joint war, bail out a besieged or starving member, hire mercenaries for the alliance, pay a coalition or the Pirate Haven to leave the federation alone. Taking the host capital loots 30% of the vault. The president can embezzle 5-10%, costing cohesion if spies uncover it. If the federation splits, the vault is divided by deposits. AI: merchants deposit more, militarists push for war spending.
   - **Federation Army** (approved 2026-12-07): commanded by the president with a federation general. Members send men from their own populations in proportion to their deposits; the vault pays recruitment and monthly upkeep. Cap 5,000 + 1,000 per vault level, separate from members' own army caps. Empty vault: 10% desertion per month. Fights only declared federation wars, never against members (doing so dissolves the federation); the council can recall the general or the president. Passes to each new president with its veterancy. AI: militarist presidents use it aggressively, merchants defensively.
   - **Casus belli** (approved 2026-12-07). Today anyone may declare on anyone (only vassals cannot); this adds reasons for war with costs and benefits.

     | Casus belli | How you get it | Cheap peace terms | Threat | Honour | Others' relations |
     |---|---|---|---|---|---|
     | Claim | former core, dynastic marriage, or fabricated by a spy | the claimed provinces | +3 | 0 | 0 |
     | Reconquest | lost a province in the last 25 years | that province | +1 | 0 | +5 sympathy |
     | Holy war (1.2) | a different faith holds your holy site, or piety | holy site, conversion, tribute | +4 | 0 | same faith +10, target's faith -15 |
     | Border friction | 3+ raids or incidents in 2 years | 1 border province, gold | +2 | 0 | 0 |
     | Retribution | they broke a treaty with you or insulted you | gold, prestige, humiliation | +1 | +5 | +5 |
     | Liberation | your faith or culture is ruled by them | release as vassal or independent | +1 | +5 | +10 |
     | Coalition | you are a member against them | coalition war goals | 0 | 0 | 0 |
     | Subjugation | they are under 30% of your power | vassalize | +5 | -5 | -5 |
     | None | always available | everything costs 2x | +10 | -15 | -20 |

     - Declaring without a casus belli also costs -10 legitimacy; nobles and barons may refuse levies; the target's allies always join.
     - Taking more than the casus belli covers: +50% war score cost and +2 threat per extra province.
     - Claim fabrication: a spy takes 6-12 months, 20% exposure chance; exposure costs -10 honour and -30 relations with the target.
     - Casus belli expire after 5 years, except holy war and coalition.
     - Threat decays 1 per year; at 15+ nearby kingdoms start forming coalitions. Honour below 30 makes alliances and federations refuse you.
     - AI fabricates claims and builds a casus belli before attacking; honourable personalities never declare without one.

After 1.3 is built: 10 simulations of 50 years, a findings report, and a separate `imperium-1.3.zip`.

## 2.0 3D (formerly Patch 1.4 plan: visual update) (approved 2026-12-06, build after 1.3)

Low-poly 3D rendering. Drawing only; the simulation, saves and balance do not change.

- Engine: three.js bundled in the repository so the game stays fully offline. No other dependencies.
- Order of work: settlement scene, then castle sieges, then naval battles, then field battles. The world map stays 2D.
- The existing 2D renderers stay as a low-quality fallback, selectable in a Quality setting (2D / 3D low / 3D high).
- Performance: instanced meshes, level of detail, about 20-30 figures per block representing its men, quality setting.
- Every block carries a standard with its kingdom's flag above it.
- Unit silhouettes, built from a few simple shapes and tinted in flag colours:
  - Militia: no armour, tunic, pitchforks/clubs, loose ragged formation.
  - Spearmen: round shield, upright long spear, cap helmet, tidy ranks.
  - Swordsmen: kite shield, short sword, mail and nasal helmet, stockier look.
  - Pikemen: very long pikes angled forward, deep tight block.
  - Men-at-Arms: grey-silver plate, great helms, halberds or two-handers; bulkiest infantry.
  - Archers: tall bow, quiver, hood, loose spacing. Crossbowmen: level crossbow, pavise planted in front.
  - Handgunners: long barrel, brimmed hat, smoke puffs on firing.
  - Light Cavalry: small horse, spear, small shield, no barding. Knights: big horse, caparison in realm colours, plate, lance, plumed helm.
  - Pistoleers: medium horse, half armour, wide hat, pistols, smoke. General's Bodyguard: like knights with a large banner and a gold-trimmed general.
  - Holy Order Knights (1.2 unit): white caparison with the faith's symbol and colour, closed helm with holy emblem, lance, tall religious banner; banner trim/glow brightens with the faith bonus.
  - Siege: roofed ram shed with log; catapult frame and arm; trebuchet (tallest object) with counterweight; cannon on a two-wheeled carriage with crew.
  - Ships: Light single mast with oars; Medium two masts, raised stern; Heavy three masts, fore/aft castles, gun ports; Pirate Ship sleek dark hull, black sails.

## 1.2 Culture groups (APPROVED by Rajko 2026-12-07)
Light culture layer built alongside faith in 1.2. Five groups, each split into 2-3 named cultures for flavour:

| Group | Where | Strengths | Weaknesses |
|---|---|---|---|
| Imperial | fertile plains, old cities | +10% tax, +1 admin capacity, Palace and Roads 15% cheaper | -10% cavalry, slower recruiting |
| Highland | hills, mountains | +15% defence in hills/mountains, cheaper Fortress, +10% iron | -10% trade, slow growth |
| Maritime | coasts, islands | +20% trade, cheaper fleets, +1 fleet cap | weaker heavy infantry |
| Northern | cold north (climate) | +10% morale, no winter attrition, +10% wood | low food, -5% research |
| Southern | deserts, hot south | +15% trade (caravans), no heat/summer attrition, desert farms x0.75 (not x0.5) | -10% heavy infantry, armoured units tire faster |

Rules:
- Every province has a culture. Ruler culture differs from province culture: -5 happiness and -10% tax there until it assimilates.
- Assimilation ~1%/year, faster with Temple, Town Hall and the noble class; 2x within the same group.
- Accepted cultures: 1 + 1 per 3 Palace levels (removes the penalty).
- Hooks: liberation casus belli (1.3), vassal liberty +10 for a different group (1.3), barons may or may not share the ruler's culture, events.
- Culture map mode (joins the 1.3 map modes; build the layer in 1.2).
- Setup: player picks a group with the kingdom; AI groups come from capital terrain/climate.
- Nomadic group REJECTED by Rajko: nomads will be a separate crisis system (spec to follow). Tribal government stays as is.

## 1.7 Endgame crisis: Nomad Horde (APPROVED by Rajko 2026-12-07)
- Trigger: possible after year 40; more likely when the world is rich and peaceful and the steppe/map edge has no strong kingdom. At most one horde at a time.
- Force: 15-40k horse archers and cavalry led by a named Khan. ORIGIN CHANGED: the horde forms when a Legendary Warlord unites the steppe tribes (see below), not by entering from the map edge. Grows by absorbing beaten armies and looted gold.
- Behaviour: raids and razes rather than holding land (scorched provinces lose population); may demand tribute instead of attacking; payers are spared for a while.
- End: killing the Khan in battle breaks it into small bands; otherwise after 5-10 years it settles in conquered land as a new kingdom.
- Diplomacy: free casus belli and an automatic coalition against the horde; the horde can join federations.
- Map: dust-cloud marker; the horde's path stays visible (fog-aware).
- Note: with century pacing (gunpowder ~y100) year 40 is mid-game; revisit the trigger year when 1.3 starts if it feels early.

## 1.7 Endgame crisis: Great Famine and Peasant Uprising (APPROVED by Rajko 2026-12-07, with his changes)
- Trigger: after year 50, when world population > ~80% of total housing, or after 2 bad harvest years in a row.
- Famine: 2-4 years of crop failure; Farms -40%, food prices x3, plague more likely.
- Uprising: spawns in the 3 most powerful realms overall (Rajko). A named peasant leader ("Bread and land"); revolts spread to low-happiness neighbouring provinces, across borders too; can found a peasant republic.
- All other realms: +20% unrest and -20% happiness while the crisis lasts. INTERPRETATION of Rajko's "20% unrest and happiness"; confirm at 1.3 start.
- Responses: open granaries (Warehouse/food reserves), cut taxes, crush (-legitimacy, nobles approve), grant reforms (+peasant happiness, -noble loyalty; ties to 1.2 houses).
- Counters: food reserves, high happiness. Gives the Warehouse rework teeth.

## 1.7 Endgame crisis: Usurper Empire (APPROVED by Rajko 2026-12-07, with his changes)
- Trigger: one realm owns 50% of the world's land (Rajko; replaces the 25%-of-power proposal).
- A charismatic pretender with a claim to the old empire appears inside that realm, backed by disloyal houses, rival kingdoms and the faith head (if excommunicated).
- Civil war: pretender takes 30-50% of the realm's provinces and armies.
- Outcomes: win (+legitimacy, purge disloyal houses), negotiate a split (new rival), lose (pretender takes the throne).
- Counters: high legitimacy, loyal houses, secure heir.

## 1.7 Crises setup option
- "Crises: Off / Normal / Brutal" covers all three crises (Nomad Horde, Famine/Uprising, Usurper). Brutal = higher odds and bigger magnitudes; exact numbers at 1.3 start.

### 1.2 Culture groups: additions (Rajko 2026-12-07)
- Relations: same culture group +5, opposite groups -5; flavour only, not decisive. Opposite pairs are an INTERPRETATION open to change: Northern vs Southern, Imperial vs Highland; Maritime has none; all other pairs 0.
- Geography: starting cultures follow location at world generation (Northern = cold north, Southern = hot/desert south, Highland = hills/mountains, Maritime = coasts/islands, Imperial = central fertile plains). Realms take the group of their capital's location; the setup pick is limited to groups fitting the player's start (or the start is placed to fit). Cultures spread outside their region only through conquest/settlement, then assimilate. INTERPRETATION: Rajko wrote "you can have southerner in the north", read as "can't" (at start).

## Map-generation follow-ups (from the 2026-12-07 map review; intents only, spec before building)
- 1.2: map the name generator's existing cultures onto the new culture groups by region.
- 1.3 Start fairness: score each kingdom's starting land quality (terrain, food, resources); reroll or adjust placement so nobody starts in pure desert or tundra.
- 1.6 Resource deposits: special local deposits (rich iron, gold, salt, horses) that make specific provinces worth fighting over.
- 1.7: guarantee a steppe region or map edge for the Nomad Horde to spawn from.

## 2.0 The Codex (APPROVED by Rajko 2026-12-07: "we will do it in 2.0")
- In-game encyclopedia generated from the data files (no separate text to keep in sync); updates itself each version.
- Sections: Units (card art, stats, morale, costs, where recruited, counters); Buildings (per-level effects, cost tables up to 10/11); Research (per-level values, prerequisite chains); Governments, terrain and climate, ships; later faiths, cultures, casus belli, wonders, crises; "How it works" pages (growth, morale, siege, wind, fog).
- Access: F1, top-bar book icon, "Open in Codex" in the right-click menu and in every tooltip (jumps to the entry).
- Search and cross-links (e.g. Knights -> Stables, Horsemanship, Nobles).
- Fog-aware: rules only, never foreign kingdoms' data. Parchment style like the unit cards.
- Not a tutorial or advisor (Rajko rejected those); a reference opened on demand.

## 1.2 Developer mode (APPROVED by Rajko 2026-12-07; first part of 1.2, after 1.1 ships)
- Tooling only, never changes the game for players. Behind a hidden key or a launch flag.
- In-game: inspector (click province/army/kingdom: raw state + full breakdown of every number, e.g. tax = base, buildings, government, happiness, corruption); AI "why" log (every AI decision with reasons); live per-kingdom graphs (treasury, population, prices, armies, happiness); god tools (add gold/troops, reveal map, set relations, spawn event/crisis, jump ahead N months).
- Headless: compact JSON state snapshots (economy flows, who is winning and why, outlier detection such as "treasury grew 40x in 5 years"); automated interaction asserts (negative population, army over cap, faith without holy sites, ...).
- NO short targeted runs: Rajko prefers long games so every system has time to mature. Simulations stay halted until he says otherwise.

### 1.2 Developer mode: refinements (Rajko 2026-12-07)
- Long sims (e.g. 50 years) RESUME once developer mode exists (start of 1.2, after 1.1 ships), so systems mature; analyse them with dev-mode snapshots. Still no short runs. 1.1 ships without new sims.
- Rajko: dev mode is "specifically molded for you by you" -> priority is headless, machine-readable insight for Claude; the in-game inspector/god tools are a thin secondary view on the same data.
- Planned pieces: query CLI (`node tools/dev.js --save X --query "kingdom 14 economy"` -> JSON with full causal breakdowns); causal trace (each tracked value records contributing modifiers and sources); AI decision log with scored alternatives and reasons; periodic compact per-kingdom time series + world aggregates during long sims; invariant/interaction asserts reported with context, never silent; diff of two snapshots or seeds; system interaction map (which systems read/write which state fields, from code annotations); outlier detector + markdown digest generator.

### Simulation rule (Rajko 2026-12-07 00:50, replaces the 10x50-year plan)
- ONE 50-year sim per update, starting with 1.2 once developer mode exists. Representative setup (e.g. Large map, balanced preset); dev-mode snapshots extract the most from it. Every report states it is a single seed. No short runs.

## 1.2 Seasonal visuals (APPROVED by Rajko 2026-12-07; small, tints and overlays only)
- Today only winter snow exists (map, settlement). Add: map spring green, summer gold with the hot south drought-brown, autumn colours; mud tint on roads/rivers in spring and autumn; frozen rivers in cold/arctic winters.
- Settlement scene ground and trees follow the season. Battle ground follows season + climate (autumn leaves, mud, dry summer grass, winter snow in cold climates).

## Coherence fixes (APPROVED by Rajko 2026-12-07 01:04, "put them in respective planned updates")
**1.3 Nobles & Realm**
- Commonwealth requirement: Civil Law 8, University 11 in the capital, >= 3 noble houses loyal for 10 years. Gunpowder 1 dropped (until 1.3 the 1.1 requirement stays in code).
- Commonwealth elections: every 10 years each house votes by attitude; winner's vote share = legitimacy (70% -> 70). Heir/regency penalties do not apply. Pre-election bribes use the 1.4 espionage bribe action.
- One loyalty formula (attitude, power ratio, culture and faith match, gifts, grievances) shared by barons, vassals and federation members (shown under different names).
- Realm Ledger panel: internal (stability, legitimacy, unrest), nobles (house loyalty), external (honor, threat, prestige). Happiness stays per province; stability = realm average of happiness plus legitimacy (merges two meters).
- Admin budget bar (e.g. 12.5/15): province 1, direct rule 2, annexing 3, accepted culture 1; Palace and Town Hall raise it; over budget -> unrest (one source, one consequence).
**1.4 Diplomacy & Intrigue**
- Prestige is spendable: vassal demand 20; coronation 30 -> +10 legitimacy (replaces piety coronation, max once per 10 years); royal-marriage claim 15; hosting a federation election 10. Earned from wars, wonders, level-11 buildings, holy sites.
- Embassy rework: +1 envoy per level, an envoy per active diplomatic action (treaty proposal, improving relations, federation vote); +5% treaty acceptance per level; level 5 reveals rivals' casus belli against you.
**1.5 Warfare**
- Single Retinue cap: 40% of the main army cap, +5% per Palace level; covers Holy Order Knights (1.2 cap of 80 per Temple level applies until then), mercenaries and the federation army contribution; free garrisons excluded; one combined bar in the armies tab.
**1.7 World & Endgame**
- A settled Nomad Horde becomes a Tribal kingdom (strong cavalry, weak buildings, fast raids), may reform to Feudal Monarchy after 20 years; barbarian tribes stay Tribal.
**2.0**
- Settlement scene becomes the building screen: click a building to open its upgrade.
- Scrapped by Rajko: the "Federation Exchange" idea (not to be built).

## 1.4 Great Powers (APPROVED by Rajko 2026-12-07 01:05)
**Power Score** (each marker relative to the world average, so it scales with map size): Military 30% (existing militaryPower: field armies, fleets, retinue, plus 70% of vassals' strength); Economy 25% (monthly income: tax, trade, production at market value); Population 15% (nobles x3); Land 10% (cores full, non-cores half); Technology 10% (total research levels); Prestige 10%.
**Gates:** not a vassal; not in civil war or regency; >= 8 provinces; stability > 30.
**Status:** top 5 (top 8 on Large/Extreme), rechecked yearly; a newcomer must be in the top group 2 checks in a row; a falling power keeps status 1 year of grace. +1 prestige per month. Great Powers panel, crown icon on capitals, fog-aware score shown as a range (e.g. 820-1,100) without spies or nearby land. Dropping out cancels active demands.
**Actions** (prestige, plus threat where coercive):
| Action | Effect | Cost |
|---|---|---|
| Enforce Peace | two warring realms must white-peace; refusal = free CB on the refuser | 25 prestige, +2 threat |
| Demand Tribute | realm under 50% of your power pays 5-10% of income for 5 years, or you get a CB | 15 prestige, +3 threat |
| Sphere of Influence | up to 3 small neighbours; others need a CB and +50% war score cost to attack them; they lean toward you | 10 prestige each |
| Guarantee Independence | upgrade: you join automatically if they are attacked | 5 prestige |
| Call a Congress | after a big war, Great Powers vote on peace terms (weighted by power); can block land grabs | 20 prestige |
| Arbitrate | settle a border-friction CB between two realms; both gain relations with you | 5 prestige, -1 threat |
**Checks:** rival Great Powers can contest an action by paying the same prestige; the stronger one wins. Threat from actions feeds coalitions; the Usurper crisis still triggers at 50% of the land. AI: dominant personalities enforce and demand; honourable ones arbitrate and guarantee.

## Frontier diplomacy (APPROVED by Rajko 2026-12-07 01:07): tribes in 1.4, horde in 1.7
Tribes and hordes do not use normal treaties.
**Barbarian tribes (1.4):** Goodwill 0-100 (> 50 stops raids on you). Gifts (gold/iron -> goodwill). Hire warband: tribal cavalry/infantry for 1-2 years, in the Retinue cap, cheap, low loyalty. Horse trade: gold for a -20% Light Cavalry recruit discount (ties to 1.6 deposits). Turn them on a rival: pay them to raid a neighbour; exposed by spies -> that neighbour gets a Retribution CB. Marry the chieftain's kin: +goodwill, peaceful-annexation claim after 10 years. Settle them: grant a frontier province; they become a March vassal, your culture spreads slowly (costs a province, gains a buffer).
**Nomad Horde (1.7):** Pay tribute (spared 2-5 years; horde grows richer/stronger). Give hostages (court member; no attack while they live; breaking the deal kills them and costs legitimacy). Point them elsewhere (pay to aim at a rival; huge honour loss if discovered). Offer land (crisis ends; horde settles as a Tribal vassal on land you give up). Kill the Khan (only military victory; horde splinters into tribes; goodwill with remnants if spared).
**AI:** greedy realms buy off and redirect; honourable realms fight or settle; Great Powers can Enforce Peace on a horde only if they are the strongest militarily.

## 1.7 Horde-exclusive units (APPROVED by Rajko 2026-12-07 01:08)
| Unit | Att | Def | HP | Morale | Range | Battle speed | Map speed | Block |
|---|---|---|---|---|---|---|---|---|
| Archer (ref) | 8 | 2 | 35 | 55 | 1 | 1.05 | 3.2 | 150 |
| Nomad Foot Archer | 9 | 3 | 40 | 58 | 2 | 1.15 | 3.4 | 150 |
| Light Cavalry (ref) | 11 | 4 | 75 | 65 | - | 2.6 | 6 | 80 |
| Nomad Horse Archer | 10 | 4 | 70 | 66 | 2 | 2.8 | 6.5 | 80 |
| Knight (ref) | 22 | 14 | 130 | 90 | - | 2.0 | 4.5 | 80 |
| Nomad Warlord | 20 | 12 | 120 | 92 | 1 | 2.3 | 5.5 | 80 |
- Foot Archer: composite bow outranges normal archers, +25% ammo; weak in melee; morale breaks fast on cavalry contact.
- Horse Archer: shoots while moving (-25% accuracy on the move); skirmish/feigned retreat; ammo refills only at the horde camp; weak vs crossbows, handgunners and pikes in melee; its charge is half a normal cavalry charge.
- Warlord: elite heavy horse with lance and bow, lamellar; full charge counts as heavy cavalry (first impact is a deterministic stat check); +5 morale aura to nearby horde units; max 1 Warlord block per 10 horde blocks.
- Horde only, no building; paid from loot, not upkeep: no raids for 6 months -> -5% men per month. The Khan is the general with the normal bodyguard rule (Khan dies -> horde splinters).
- Settled horde (Tribal kingdom) keeps recruiting them for 20 years at normal upkeep from Stables; after reforming to Feudal it loses access (existing units stay).
- 1.5 mercenaries: "Steppe riders" companies offer Horse Archers to anyone.
- Unit cards: new parchment art (recurve bow, fur hat, Warlord's horsetail standard).

## 1.4 Landless tribes with camps (Rajko 2026-12-07 01:08: "tribes should not own provinces, they should be an army/faction with an option to create camp")
- World generation: provinces barbarian-owned today start as unclaimed wilderness or independents. Tribes spawn as warbands with a camp in wild or unclaimed provinces.
- Camp: map marker in a province (wild, or someone's = incursion against the owner); recruit, store loot, refill ammo; grows the warband slowly from loot; can be attacked and destroyed (tribe scatters, attacker gets loot); tribe can pack up and migrate; max 1 camp per tribe.
- Frontier diplomacy: "Settle them" = grant a province -> Tribal March vassal (the only way a tribe gains land). Goodwill, gifts, hiring, horse trade, turning on rivals, marriage unchanged.
- Tribal government: only settled tribes and settled hordes.
- Save migration: barbarian-owned provinces -> independents; their armies -> camped tribes.
- Tribe AI (Rajko 01:09): stay in the steppe homeland (guaranteed at world gen), war each other, form/break alliances among themselves, raid each other's camps; rarely cross into kingdoms (occasional border raids when goodwill is low).

## 1.7 Legendary Warlord: origin of the Nomad Horde (Rajko 2026-12-07 01:09; replaces map-edge spawning)
- After year 40 a Legendary Warlord can appear in a tribe; chance rises over time, faster when one tribe has beaten its rivals.
- He absorbs other tribes by conquest or alliance over 1-3 years. Kingdoms can try to stop him early: fund rival tribes, assassinate him with spies, hit his camp.
- At >= 60% of the steppe tribes united, they become the Nomad Horde with him as Khan; the horde turns bold and raids nearby kingdoms and provinces (horde units and horde diplomacy as recorded).
- Khan dies -> horde splinters back into steppe tribes with camps; the cycle can repeat later.

## Persistent tribes (Rajko 2026-12-07 01:10: "we need persistency, so no random spawning tribes"), 1.4 and 1.7
- A fixed set of named tribes is created at world generation in the steppe homeland (about 4-8 by map size): own name, chieftain line, banner, chronicle history. No new tribes ever spawn.
- Destroying a camp scatters the tribe; it survives and rebuilds elsewhere. Gone for good only when its last warband is destroyed or it is absorbed by another tribe or the Horde.
- Unification absorbs existing tribes; when the Khan dies the horde splinters back into the original tribes that joined it, names restored, never new ones.
- A tribe settled as a vassal keeps its name and becomes a Tribal kingdom.
- Tribe identity and state are saved (persist across sessions). Note: today's barbarian camps respawn (territory/barbarians.js); 1.4 replaces that.

## 1.3 Family system (APPROVED by Rajko 2026-12-07 01:12)
One model for the royal dynasty, noble houses and tribal clans (today only court characters, a dynasty name and heirs exist).
- Every family: head and members (real characters; traits, ages, skills; children inherit some traits); Renown 0-100 (victories, high offices, wonders, good marriages); Specialty Martial/Mercantile/Pious/Scholarly/Intrigue (small bonus where members serve, e.g. Martial general +5% attack); holdings (house -> baron provinces, tribe -> warband and camp, dynasty -> crown); relations: marriages (alliances, claims), feuds (killings, broken betrothals, stolen titles), cadet branches split from large families.
- Succession laws per realm: Primogeniture (eldest child; stable, weak-heir risk), Seniority (eldest member; experienced, often old), Elective (houses vote, Commonwealth; best candidate, contested -> legitimacy cost), Tanistry (tribal; clan picks the strongest; strife and splits on every death).
- Tribal clans: each persistent tribe is a clan with Tanistry; rival claimants can split the warband (pre-Warlord infighting). The Legendary Warlord founds his own legendary family; his heirs' disputes can break the horde.
- UI: family tree view for any family; family panel (renown, specialty, members, feuds); chronicle records births, marriages, deaths, feuds.
- Performance: only characters who matter are fully simulated; minor members summarised; dead archived.
- Integration: barons are house members (specialty shapes the province, e.g. Mercantile builds Markets; loyalty = shared formula + feuds/marriages); legitimacy (succession law, heir quality, contested successions -> pretenders/Usurper); Commonwealth vote weight = renown; families have culture and faith (cross marriages speed assimilation/conversion, upset purists); 1.4 royal marriages -> alliances and claims (CBs), prestige coronations, spies bribe/assassinate specific members; 1.5 generals and admirals from families with specialty bonuses, captured generals ransomed by family, execution starts a feud; tribes/horde Tanistry splits; 1.7 events star real family members.
- Risks handled: families act on their own (AI), player steps in when wanted; renown is the only new meter; performance as above.

### Gold sinks (approved 2026-12-07)
1.2.1 (shipped): +10% building gold cost, maintenance 2%/month, festivals. 1.3: Royal Court slider (3-10% of income), dowries and gifts to houses (500-5,000). 1.5: training drills (20% of unit cost, small veterancy), fortification upkeep by castle level (neglect decays a level), mercenary contracts. 1.7: wonders (50k-200k).
