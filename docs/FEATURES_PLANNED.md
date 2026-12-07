# IMPERIUM: Planned Features

Status 2026-12-07. Release plan approved by Rajko 2026-12-07: one theme per release, built one step at a time. Every feature here is **approved by Rajko and not built yet**. Each line is a short spec; the full numbers are in `DEVELOPMENT_ROADMAP.md`.

Open points are marked ⚠.

## Finishing now, in 1.1

| Feature | Short spec |
|---|---|
| Building level cap | Buildings max out at level 10; capital buildings can reach 11. Effect per level is doubled, so end-game totals stay about the same. Cost growth is ×1.55 per level and build time ×1.15 per level. Level 11 gives one more level of effect plus +2 prestige. Old saves are clamped, with effects recalculated so no output is lost. Gunpowder's War Academy requirement becomes 11. The AI turns to other spending once it reaches the cap. |
| Century pacing | Gunpowder arrives around year 100 or later (800,000 research points; the AI starts it last). Trade agreements give diminishing returns. |

## 1.2 Faith & Culture

Build next, on its own branch, after 1.1 ships. Ship as imperium-1.2.zip with a report, then stop until Rajko says go.

| Feature | Short spec |
|---|---|
| Developer mode (built first) | Tooling, not gameplay; hidden key or launch flag. In-game: inspector with raw state and full number breakdowns, an AI "why" decision log, live per-kingdom graphs, god tools (gold/troops, reveal map, set relations, spawn events/crises, jump ahead). Headless: compact JSON state snapshots with outlier reports, and automated interaction asserts (negative population, army over cap, faith without holy sites). Built mainly for Claude's own analysis (Rajko: "molded for you by you"): query CLI with causal breakdowns, causal trace, AI decision log with scored alternatives, snapshot time series, diffs between snapshots/seeds, a system interaction map, outlier detector and markdown digest. No short runs; one 50-year sim per update resumes once this exists. |
| Religion expansion | Three faiths, each with its own identity and bonuses (Radiant, Old Covenant, Way of the Ancestors). Adds a piety resource; a clergy stratum (about 1% of people, capped by Temple level); 3 holy sites per faith; monthly faith spread. Piety actions: missionaries, holy war, excommunication, tolerance, religious leagues. AI zeal depends on personality. |
| Player-founded faith | Needs Temple 10 and a large piety cost. Pick a name, a colour and 2 of 7 tenets. Your own provinces convert, and the strongest realm of each other faith declares a holy war on you. Holy-war win and loss effects are as specced in the roadmap. |
| Holy Order Knights | Every faith can raise them. Knight stats, recruited from nobles, 80-man blocks. Each knight costs 10 wood, 35 iron, 30 food and 30 piety, plus monthly piety and food upkeep scaled by a faith bonus. Requires Temple 5, with 80 per Temple level. They desert if piety runs out. |
| Culture groups | Five groups, each with 2 to 3 named cultures for flavour. **Imperial** (fertile plains): +10% tax, +1 admin capacity, Palace and Roads 15% cheaper; −10% cavalry, slower recruiting. **Highland** (hills, mountains): +15% defence in hills and mountains, cheaper Fortress, +10% iron; −10% trade, slow growth. **Maritime** (coasts, islands): +20% trade, cheaper fleets, +1 fleet cap; weaker heavy infantry. **Northern** (cold north): +10% morale, no winter attrition, +10% wood; low food, −5% research. **Southern** (deserts, hot south): +15% trade (caravans), no heat or summer attrition, desert farms ×0.75 instead of ×0.5; −10% heavy infantry, armoured units tire faster. Every province has a culture; a ruler of a different culture takes −5 happiness and −10% tax there. Assimilation about 1% a year, faster with Temple, Town Hall and nobles, 2× within the same group. Accepted cultures: 1 + 1 per 3 Palace levels. Feeds the liberation casus belli, vassal liberty (+10 for a different group), barons and events. Culture map mode. Relations: realms of the same group +5, "opposite" groups −5 (flavour, not decisive; ⚠ pairing is our reading: Northern vs Southern, Imperial vs Highland, Maritime has none). Starting cultures follow geography: Northern in the cold north, Southern in the hot/desert south, Highland in hills and mountains, Maritime on coasts and islands, Imperial on central fertile plains; every realm takes its group from its capital's location, and the player's setup pick is limited to groups that fit the start location (or the start is placed to fit). A culture appears outside its region only through conquest and settlement, then slowly assimilates (⚠ we read Rajko's "you can have southerner in the north" as "can't" at start). No Nomadic group: nomads come later as a separate crisis system (spec to follow). |
| Name cultures mapped to groups | The name generator's existing cultures are mapped onto the new culture groups by region, so names match the culture. |
| Seasonal visuals | Tints and overlays only. Map: green spring, golden summer with the hot south drought-brown, autumn colours, mud tint on roads and rivers in spring and autumn, frozen rivers in cold and arctic winters. Settlement scene ground and trees follow the season. Battle ground follows season as well as climate (autumn leaves, mud, dry summer grass, winter snow in cold climates). |
| Culture map mode | Province culture shown as its own map mode (built here, joins the 1.7 map modes later). |

## 1.3 Nobles & Realm

| Feature | Short spec |
|---|---|
| Noble houses | 4 to 8 houses per realm hold the noble shares. Each house head has power, attitude and goals. Houses make demands, can refuse levies and can conspire. A council of 3 to 8 seats, sized by Palace level. Titles, marriages, imprisonment and exile. The AI uses the same rules. |
| Barons rule the provinces | You rule only the capital directly. A baron runs every other province with the AI's logic and passes on 90% of its yield. You set each province's focus (Economy, Military, Growth or Faith). Direct rule costs 1 administrative capacity and counts double toward unrest; Palace and Town Hall add slots. Disloyal barons skim up to 25%. Workforce sliders apply only to the capital and directly ruled provinces. Barons should yield within about 10% of what a player would get. |
| Active legitimacy | Changes monthly and on events (Palace, loyal houses, faith, heir; wars, treaties, excommunication). Above 80 gives bonuses. Below 50 weakens stability. Below 30 brings pretenders and civil war. |
| Building identity reworks | Guildhall becomes a specialised guild. Warehouse also cuts spoilage and raid losses and supplies armies. Training Grounds adds starting veterancy. Town Hall counters unrest. |
| Start fairness at map generation | ⚠ Intent only, spec before building: score each realm's starting land quality (terrain, food, resources) and reroll or adjust placement so nobody starts in pure desert or tundra. |
| Commonwealth rework | Requirement becomes Civil Law 8, University 11 in the capital and at least 3 noble houses loyal for 10 years (no Gunpowder). Every 10 years the houses vote by attitude; the winner's vote share becomes legitimacy (70% of the vote = legitimacy 70). No heir or regency penalties. Bribes before an election use the 1.4 espionage bribe. |
| One loyalty formula | Attitude, power ratio, culture and faith match, gifts and grievances. Barons, vassals and federation members all use it, under different names. |
| Realm Ledger | One panel: internal (stability, legitimacy, unrest), nobles (house loyalty), external (honor, threat, prestige). Happiness stays per province; stability becomes the realm-wide average of happiness plus legitimacy. |
| Admin budget | One visible bar (e.g. 12.5 used of 15): each province 1, direct rule 2, annexing 3, each accepted culture 1. Palace and Town Hall raise it. Going over causes unrest, as now. |

## 1.4 Diplomacy & Intrigue

| Feature | Short spec |
|---|---|
| Diplomacy depth | Vassals gain liberty desire (60 × power ratio) and come in three types (Tributary 20%, Feudal 15% plus levy, March). They can be annexed peacefully. Federations get a council, a common market, cohesion, a Federation Vault (levels 1-5) and a Federation Army. Coalitions form at 12% of world power. |
| Casus belli | 9 casus belli, each with its own cheap peace terms, threat, honour and relation effects. Declaring war without one costs 2× everything, +10 threat and −15 honour. Claims can be fabricated. |
| Espionage depth | Spy networks (0-100) per target realm, a spymaster, and new missions (fabricate claims, bribe barons, steal from vaults, poison wells, sabotage roads, plant false intel). Includes counter-espionage. |
| Diplomatic map mode | Relations, alliances, federations and coalitions as a map mode (from the map-modes spec). |
| Prestige as currency | Spend it: demand vassalage 20, coronation 30 for +10 legitimacy (replaces the piety coronation; once per 10 years), claim through royal marriage 15, host a federation election 10. Earned from wars, wonders, level-11 buildings and holy sites. |
| Embassy rework | +1 envoy per level; every active diplomatic action (treaty proposal, improving relations, federation vote) needs an envoy. +5% treaty acceptance per level; level 5 reveals rivals' casus belli against you. |
| Great Power status | Power Score from six markers, each relative to the world average: military 30% (existing military power plus 70% of vassals), economy 25% (monthly income), population 15% (nobles ×3), land 10% (non-cores at half), technology 10%, prestige 10%. Gates: not a vassal, not in civil war or regency, at least 8 provinces, stability above 30. Top 5 (top 8 on Large and Extreme) are Great Powers, checked yearly; newcomers need 2 checks in a row, falling powers get 1 year of grace. +1 prestige a month. Great Powers panel, crown marker on capitals, fog-aware score ranges. |
| Great Power actions | Enforce Peace (25 prestige, +2 threat; refusal gives a free casus belli). Demand Tribute from a realm under 50% of your power: 5-10% of its income for 5 years (15 prestige, +3 threat). Sphere of Influence on up to 3 small neighbours (10 prestige each; others need a casus belli and +50% war score cost). Guarantee upgrade with automatic joining (5). Call a Congress to vote on big-war peace terms, weighted by power (20). Arbitrate a border casus belli (5 prestige, −1 threat). Rivals can contest by paying the same prestige; the stronger wins. Leaving the top group cancels active demands. AI by personality. |
| Frontier diplomacy with tribes | Tribes use their own short action list instead of treaties. Goodwill 0-100; above 50 their raids on you stop. Gifts (gold or iron raise goodwill); hire a warband for 1-2 years (counts toward the Retinue cap, cheap, low loyalty); horse trade (−20% Light Cavalry cost); pay them to raid a rival (spies exposing it give the rival a Retribution casus belli); marry the chieftain's kin (+goodwill, peaceful-annexation claim after 10 years); settle them on a frontier province as a March vassal, where your culture spreads slowly. AI: greedy realms buy off and redirect, honourable ones fight or settle. |
| Landless tribes with camps | Tribes own no provinces: they are army factions with at most one camp. Today's barbarian provinces start as wilderness or independents; tribes spawn as warbands with a camp in wild or unclaimed provinces. A camp is a map marker (in someone's province it counts as an incursion), where the tribe recruits, stores loot and refills ammo; it grows the warband slowly from loot; attacking and destroying it scatters the tribe and gives loot; a tribe can pack up and migrate. "Settle them" (granting a province, making a Tribal March vassal) is the only way a tribe gains land. Tribal government is used only by settled tribes and settled hordes. Save migration: barbarian provinces become independents and their armies become camped tribes. |
| Tribe AI | Tribes stay in the steppe homeland (guaranteed at world generation), fight each other, form and break alliances among themselves and raid each other's camps. They rarely cross into kingdoms; at most occasional border raids when goodwill is low. |

## 1.5 Warfare

| Feature | Short spec |
|---|---|
| Unit veterancy | 0 to 3 stars per unit type per army. Each star gives +5% attack, +5% defence and +5 morale. Stars are diluted by recruits and lost to casualties. |
| Equipment tiers | Weapons and armour upgrade separately through Tiers I-III (+8% and +15%). Refitting takes a month in garrison and raises iron upkeep 25% per tier. ⚠ The spec needs "Smithy 4/8", but there is no Smithy building: add one, or tie the requirement to Barracks levels. |
| Chance-based melee | Melee hit chance is clamp(0.40 + 0.30 × (att − def)/(att + def), 0.20, 0.75). Percentage bonuses are capped at +35%. Missile volleys and the first impact of a knight charge stay deterministic. The aim is to stop high-tier units steamrolling: a Tier III veteran should still lose 25% or more against an equal basic block. |
| Scaled battlefields | The field grows from 1200×800 to 2400×1600 with battle size, with smooth pan and zoom. |
| Battle fatigue and reinforcements | Four fatigue states, from Fresh to Exhausted. Armies in neighbouring provinces arrive from the map edge, and up to 20 of 70 blocks can be held in reserve. |
| Mercenary companies | 6 to 10 named companies per world, each 1,000 to 4,000 men. Hiring costs 3 months' pay up front and 2× normal upkeep after that; they need no population and no food. They don't count toward the army cap, but you can hold at most 2 companies (+1 per 5 Palace levels). Loyalty runs 0-100. Contracts last 1, 2 or 5 years. |
| Battle AI difficulty | Easy, Normal or Hard tactical AI. Higher difficulty plays better, but never gets extra stats. |
| Retinue cap | One auxiliary cap of 40% of the main army cap, +5% per Palace level, covering Holy Order Knights, mercenaries and the federation army contribution. Free building garrisons stay outside it. The armies tab shows one combined bar (Field army 4,200/7,000, Retinue 1,600/2,800). |

## 1.6 Seas & Trade

| Feature | Short spec |
|---|---|
| Pirate Haven | Small chance per game, at most one, on a small island. One Pirate Ship type: attack 45, hull 280, the fastest ship, 250 raiders, ×1.5 against Light ships and harbours. It boards and captures ships. Its fleet grows only from loot. Any realm can pay it off, or pay it to raid others. |
| Galleon | Late gunpowder warship. Attack 110, hull 800, Medium speed, carries 800 troops, fires long-range broadsides. ×1.5 on open ocean and ×1.3 against harbours and coastal walls. Needs Bombards, Harbor 9 and an Arsenal. Costs 1,500 wood, 500 iron and 1,800 gold, with 500 gold a month upkeep. It turns slowly and depends on wind. |
| Real boarding | Embarked troops add to boarding strength. A ship beaten by boarding is captured instead of sunk. Auto-resolve gets a capture chance. |
| Trade roads | Each trade agreement draws a road between the two capitals. Armies move 10% faster on it. Roads can be raided, and war closes them. |
| Resource deposits | ⚠ Intent only, spec before building: special local deposits (rich iron, gold, salt, horses) that make specific provinces worth fighting over. |

## 1.7 World & Endgame

| Feature | Short spec |
|---|---|
| Disease and plague | Outbreaks start in crowded, besieged or poor provinces and spread along roads, armies and fleets. New Infirmary building (levels 1-10): −8% plague deaths and −5% infection per level. Actions: quarantine, closing roads, prayer. |
| Events overhaul | About 80 events in 8 families, triggered by real conditions. Includes event chains, real trade-offs and events built around characters. Cooldowns prevent spam, and event definitions are data-driven. |
| Wonders | Exactly 7 per game: Great Cathedral, Grand Library, Colossus Harbor, Imperial Road, Great Wall, Royal Mint, Hanging Gardens. Built in 5 stages; the first to finish wins, and the losers get back half of what they spent. ⚠ "Fortress 11" and "University/Market/Houses 11" should be read as capital level 11 under the new cap. |
| Nomad Horde crisis | Endgame crisis. Can trigger after year 40, more likely in a rich, peaceful world and where the steppe or map edge has no strong realm; at most one horde at a time. 15,000 to 40,000 horse archers and cavalry under a named Khan, formed when a Legendary Warlord unites the steppe tribes (see below). The horde grows by absorbing beaten armies and looted gold, raids and razes instead of holding land (scorched provinces lose people), and may demand tribute; payers are spared for a while. Killing the Khan in battle splinters it into small bands; otherwise it settles in conquered land as a new kingdom after 5 to 10 years. Free casus belli and an automatic coalition against it; the horde can join federations. Dust-cloud map marker, with its path left visible. |
| Great Famine and Peasant Uprising | Endgame crisis. Can trigger after year 50, when world population passes about 80% of total housing or after 2 bad harvest years in a row. 2 to 4 years of famine: Farms −40%, food prices ×3, plague more likely. Uprisings, each led by a named peasant leader ("Bread and land"), spawn in the 3 most powerful realms overall and spread to low-happiness neighbours, across borders too; they can found a peasant republic. Every other realm takes +20% unrest and −20% happiness while the crisis lasts (⚠ our reading of Rajko's "20% unrest and happiness"; confirm). Responses: open granaries (Warehouse, food reserves), cut taxes, crush the revolt (−legitimacy, nobles approve) or grant reforms (+peasant happiness, −noble loyalty). Food reserves and high happiness are the counters. |
| Usurper Empire | Endgame crisis. Triggers when one realm owns 50% of the world's land. A charismatic pretender with a claim to the old empire rises inside it, backed by disloyal noble houses, rival realms and the faith's head (if excommunicated). Civil war splits off 30 to 50% of the realm's provinces and armies. Outcomes: win (+legitimacy, disloyal houses purged), negotiate a split (a new rival realm), or lose the throne to the pretender. High legitimacy, loyal houses and a secure heir help. |
| Steppe homeland | Map generation guarantees a steppe region or map edge for the Nomad Horde to spawn from. |
| Crises setup option | "Crises: Off / Normal / Brutal" at game setup, covering all three crises (Nomad Horde, Great Famine and Peasant Uprising, Usurper Empire). |
| World-map markers and effects | Markers for the Vault, trade roads, castles and capitals; effects for plague, sieges, battles, unrest and seasonal mud. Layers can be toggled and respect fog of war. |
| Distinct map modes | Political, terrain (with relief shading), diplomatic and heatmap modes, each with its own look and a cross-fade. ⚠ Hotkeys 1-6 clash with the speed keys 1-4; Shift+1-6 is proposed. |
| Victory and campaign summary | A victory screen with an option to keep playing, end-of-game charts, and a printable history. |
| Tribal government for settled hordes | A Nomad Horde that settles becomes a Tribal kingdom (strong cavalry, weak buildings, fast raids) and can reform to Feudal Monarchy after 20 years. Barbarian tribes stay Tribal. |
| Frontier diplomacy with the Horde | Pay tribute (spared 2-5 years, the horde grows stronger); give hostages (a court member; no attack while they live; breaking the deal kills them and costs legitimacy); point them at a rival (huge honour loss if discovered); offer land (the crisis ends: the horde settles as a Tribal vassal); kill the Khan (the only military victory; sparing the splintered tribes gains goodwill). Great Powers can Enforce Peace on a horde only if they are the strongest militarily. |
| Horde units | Horde only, no building needed, paid from loot (no raids for 6 months: −5% men a month). Nomad Foot Archer: att 9, def 3, HP 40, morale 58, range 2, battle speed 1.15, map speed 3.4, 150-man blocks, +25% ammo, weak in melee, breaks fast on cavalry contact. Nomad Horse Archer: 10/4/70, morale 66, range 2, 2.8/6.5, 80-man blocks, shoots on the move at −25% accuracy, refills ammo only at the horde camp, half-strength charge, weak to crossbows, handgunners and pikes. Nomad Warlord: 20/12/120, morale 92, range 1, 2.3/5.5, 80-man blocks, heavy-cavalry charge, +5 morale aura, at most 1 block per 10 horde blocks. The Khan's bodyguard rule applies. A settled Tribal kingdom recruits them for 20 years (normal upkeep, from Stables); reforming to Feudal ends recruiting. 1.5 mercenaries get a "Steppe riders" Horse Archer company. New parchment cards (recurve bow, fur hat, horsetail standard). |
| Legendary Warlord and horde origin | Replaces the horde spawning at the map edge. After year 40 a Legendary Warlord can appear in a tribe (chance rises over time, faster when one tribe has beaten its rivals). Over 1-3 years he absorbs other tribes by conquest or alliance; kingdoms can try to stop him (fund rival tribes, assassinate him with spies, hit his camp). Once he unites at least 60% of the steppe tribes, they become the Nomad Horde with him as Khan, and the horde turns bold, raiding nearby kingdoms. When the Khan dies the horde splinters back into steppe tribes with camps, and the cycle can repeat. |

## 2.0 3D (was "1.4 visual update")

| Feature | Short spec |
|---|---|
| Low-poly 3D | Uses three.js, bundled so it works offline. Built in this order: settlement scene, sieges, naval battles, field battles. Instancing and LOD, with 20-30 figures per block, flag standards, and the agreed unit silhouettes. The 2D views remain as a fallback. |
| Optional 3D world map | After the 3D battles: a tilted 3D map behind a settings toggle. 2D stays the default. |
| The Codex | In-game encyclopedia, generated from the data files so every number stays correct. Units (card art, stats, morale, costs, where recruited, counters), buildings (per-level effects, cost tables to level 10/11), research (per-level values, prerequisite chains), governments, terrain and climate, ships, plus each later system (faiths, cultures, casus belli, wonders, crises) and "How it works" pages (growth, morale, siege, wind, fog). Opens with F1, a top-bar book icon, or "Open in Codex" from the right-click menu and tooltips. Search and cross-links; fog-aware (rules only, no foreign realm data); parchment style. A reference, not a tutorial or advisor. |
| Settlement scene as building screen | Clicking a building in the scene opens its upgrade, so the scene becomes the province's building screen. |

Map markers are built with the release that adds their system: holy sites in 1.2, baron banners in 1.3, the Vault in 1.4, the pirate skull and trade roads in 1.6, the rest in 1.7.

## Standing rules

- The right-click context menu is the main way to act. Every new system adds its actions there. Actions you can't take are greyed with the reason, costs show inline, Shift queues orders, and Ctrl selects several provinces.
- No advisor alerts, and no tutorial.
- Simulations: one 50-year sim per update, starting with 1.2 once developer mode exists (single seed, representative setup). No short runs.
