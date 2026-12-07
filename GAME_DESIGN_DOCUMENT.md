# IMPERIUM — Game Design Document

All numbers live in data tables (`src/data/*.js`) and a few constant blocks (`ECON`, `COMBAT`, `MARKET`); this document
describes the rules. Tags: **[Adapted]** follows a researched mechanic of the inspiration game, **[New]** is original to IMPERIUM.

## 1. Vision

A single-player grand strategy game that plays in an evening or over many weeks. You govern one realm among 30–50
independent AI kingdoms. The economy is the engine, armies are expensive and slow, fortresses matter, and diplomacy
has memory. Every number the player sees can be explained by a tooltip or report.

## 2. Time

- One simulation step is one day. Real month lengths (28-31 days), 365-day years without leap years, starting in year 879 (1.3; was 30-day months and year 1000). **[New]**
- Real time with pause and speeds of 1, 3, 8 and 20 days per second. The game pauses for decisions and when war is declared on you (configurable).
- Daily: economy, population, construction, research, recruitment, armies, battles, sieges, wars, treaties, espionage, colonies, market, AI.
- Monthly: births, deaths and marriages of characters, rebellions, events, barbarians, free cities, relation drift, visibility, victory checks, tribute.
- Yearly: world statistics.

## 3. World

- Procedural continent from seeded fractal value noise. Sizes: small 180×120, medium 240×160, large 300×200 map cells,
  carved into about 240, 385 or 495 provinces. Presets: Balanced, Resource-Rich, Militarized, Fragmented (several
  landmasses), Random. **[New]**
- Terrain: plains, fertile lowland, forest, hills, mountains, steppe (plus lakes and ocean). Each terrain multiplies food,
  wood, stone, iron, housing, defence, cavalry and archer effectiveness, movement cost and fortress strength.
  Rivers add food, trade and a defensive bonus at crossings; coasts add trade and harbours. Mountain passes are choke points. Sea lanes join landmasses.
- Province types: realm provinces, free cities (levels 1–5, with garrisons and walls), barbarian camps and unclaimed wilderness.
- Special resources (12, such as Vineyards, Horse Breeders, Marble): realm-wide bonuses; identical ones do not stack. **[Adapted]**
- Three original faiths and five original cultures.

## 4. Economy  **[Adapted]**

- **Labour:** 60% of a province's people can work. Workers fill jobs in Farms (400 jobs per level), Lumber Mills,
  Quarries (250), Iron Mines (200), Markets (120) and Harbours (150). Output per worker per day: food 0.042, wood 0.025,
  stone 0.02, iron 0.015, gold 0.035 (markets), times terrain, technology, special resources, governor, guildhall and
  fortress bonuses, happiness efficiency, devastation and overextension. When food is short, farms are staffed first.
- **Taxes:** employed workers × tax rate (6 levels, 0.2‰ to 1.3‰ per day) × modifiers. Higher rates lower happiness
  (+12 to −32). Rioting or occupied provinces pay nothing.
- **Food:** each person eats 0.01 per day; soldiers eat by unit type. Shortage causes starvation, unhappiness and an event.
- **Storage:** 3,500 plus 2,500 per Warehouse level, raised by Storage research. Overflow is lost. Gold is not capped.
- **Treasury upkeep [New]:** gold above 90 days of gross income (minimum 6,000) loses 1% of the excess per day to court
  spending and embezzlement. Shown in the gold tooltip and the Economy screen.
- **Debt:** with negative gold, construction, research and recruitment stop and soldiers desert.

## 5. Population and happiness  **[Adapted]**

- Births 3.6% and deaths 2.6% a year, modified by happiness, food, overcrowding, medicine and plague. Overcrowding
  (people above housing) cuts births and drives emigration. Houses add 1,500 housing per level.
- **Happiness target** (shown as a breakdown): base 47, tax level, temples, universities, fortress, town hall, capital,
  governor, realm stability, state or foreign faith, foreign culture, unemployment, famine, overcrowding, war exhaustion,
  overextension, occupation, recent conquest, colony distance, devastation. Happiness drifts toward the target.
- Below 25: riots (no taxes). Below 30: unrest grows. Unrest also grows when realm stability is below 35. Unrest ≥ 100
  can start a rebellion that creates a new realm. Garrisons can put riots down.

## 6. Stability, legitimacy, administration  **[New]**

- **Stability** target: base 50 plus government and laws, legitimacy, average happiness, minus war exhaustion,
  overextension, realm size above 6 provinces, foreign subjects, debt, famine, regency and recent reform.
- **Administrative capacity** = 4 + Centralization + government + palace + ½ per town hall level. Each province beyond
  it is overextension: −5% production and −3 happiness per province, reduced by Bureaucracy.
- **Legitimacy** comes from the ruler's claim and falls after lost wars.
- Conquered provinces become core land after 20 years.

## 7. Construction and research  **[Adapted]**

- 23 buildings in economy, administration, research, military and special categories. Level L costs base × growth^(L−1)
  (growth 1.32–1.57) and takes days × time-growth^(L−1). One project at a time per province, queue of 4. Resources are
  paid when queued; cancelling refunds 100% of waiting orders and 60% of the active one. Some are capital-only or coastal.
- 34 technologies in Economy, Military, Administration and Diplomacy & Intelligence, on a **civil** track (2 +
  Universities points/day) and a **military** track (1.5 + 1.5 × War Academy + 0.1 × Barracks). One technology per track
  at a time, with a queue. Each level gives concrete modifiers (for example Agriculture +6% food).

## 8. Military  **[Adapted]**

- 12 unit types: Militia, Spearmen, Swordsmen, Pikemen, Men-at-Arms, Archers, Crossbowmen, Light Cavalry, Knights,
  Battering Ram, Catapult, Trebuchet. Each has attack, defence, hit points, speed, carry, cost, population cost, daily
  upkeep, training days, class bonuses and building/technology requirements.
- Recruitment uses training capacity per building (100 × L × (1 + 0.1L) at once) and the province's population.
- Armies move along shortest paths (Dijkstra over terrain, river and sea costs, roads), only through own, allied,
  enemy, neutral-unowned or military-access land. Speed = slowest unit × technology × general.
- Supply: armies in hostile or barren land run out of supply and lose men; friendly land resupplies. Campaign upkeep is 1.2×; garrisons cost 0.5×.
- **Battles:** each side deploys into left, centre, right, reserve, ranged and siege zones by formation (5 formations
  unlocked by Tactics). Two ranged rounds, then up to 9 melee rounds. Damage = attack × count × class bonus × technology
  × general ÷ (1 + defence/22), split across the target zone by hit points. Broken flanks hit the centre for +20%.
  Reserves refill broken lines. Morale falls with fatigue and losses; below 45 a side may flee. Terrain, rivers and
  passes multiply the defender's strength; cavalry and archers are modified by terrain. The loser suffers pursuit
  losses (more if the winner has cavalry). Military Medicine returns some of the winner's losses. Every battle writes a report.
- **Fortresses and sieges:** fortress level L has wall integrity 400 × 1.75^(L−1), 4L² towers and a garrison cap.
  Besiegers damage walls with siege engines and infantry; the garrison eats its supplies. Assault happens when walls are
  breached and the attacker has more than 1.2× strength, or at 6× strength, or after 30 days at 3×, or when the garrison
  is gone. Starving garrisons surrender. Capture occupies the province; peace treaties transfer it.
- **Pillage:** an army can plunder an enemy province for resources, causing devastation and anger.
- **War exhaustion** rises with casualties and time and lowers stability.

## 9. Diplomacy  **[Adapted + New]**

- **Relations** are directional, with five dimensions (trust, hostility, fear, respect, alignment) and memories of
  deeds that fade over time (broken treaties, gifts, help in war, betrayal, …). Opinion combines them with faith and honour.
- **Treaties:** alliance, defensive pact, non-aggression pact (10 years), trade agreement (needs Trade 2; both earn gold),
  truce (after wars), royal marriage, vassalage, military access, tribute, guarantee of independence.
  Breaking a treaty costs honour, trust and stability, and everyone remembers.
- **Proposals:** the AI scores each proposal and shows the reasons (opinion, power, threats, personality, base reluctance…).
- **Wars:** goals are conquest, subjugation, humiliation, independence, coalition and civil war. Declaring calls allies
  and pact partners; coalitions and overlords join automatically. War score (−100 to +100) comes from occupied land
  (weighted by value, capitals double) and battles won. The leaders negotiate: white peace, ceding provinces,
  vassalage, tribute or independence. The AI accepts based on war score, exhaustion and duration.
- **Vassals** pay 15% tribute monthly, follow their overlord to war and build liberty desire. Vassals can be annexed
  after 10 years with good opinion, or released.
- **Federations:** permanent leagues of allies. **Coalitions** form against a dominant realm.

## 10. Characters and dynasty  **[Adapted + New]**

- Every realm has a ruler, family and nobles with age, health, traits (18), four skills, loyalty and experience.
- Marriages, births and deaths happen monthly (age and health-based mortality, reduced by medicine).
- Succession by government law (primogeniture, election, seniority), then children, grandchildren, siblings, consort,
  distant family, or a noble usurper. Child heirs rule under a regent. Marriage can make a foreign dynasty inherit;
  disputed successions can start a civil war.
- Governors (administration skill) improve provinces; generals (martial skill and traits) improve armies.

## 11. Government and religion  **[New]**

Six governments: Feudal Monarchy, Absolute Monarchy, Imperial Administration, Merchant Republic, Theocracy and Tribal
Confederation. Each has modifiers, a succession law and requirements. A reform costs 1,500 gold and 25 stability, with
a 10-year cooldown. Three faiths: foreign-faith provinces are less happy, temples convert them, and realms of the same
faith like each other more.

## 12. Espionage  **[Adapted]**

Spies are recruited (120 gold) up to a capacity set by the Spy Guild and technology. Missions: scout armies, economy,
technology or court; sabotage; incite unrest; steal technology; assassinate an heir. Success depends on espionage
against counter-espionage and the number of spies. Reports carry an accuracy and an age, and are labelled
**confirmed**, **estimated**, **outdated** or **unreliable**. Some reports are deliberately false. Caught spies anger the target.

## 13. Expansion

Free cities can be annexed for gold within two provinces of your border, if administration allows. Wilderness can be
colonised (needs Colonization technology, settlers from a province with at least 3,000 people, range limits).
Conquest happens through war. Barbarian camps grow, raid and respawn; destroying one gives loot and prestige.

## 14. Events  **[New]**

Fourteen condition-driven events (famine, plague, bountiful harvest, gold vein, conspiracy, merchant guild, heresy,
debt crisis, great fire, scholar, bandits, war weariness, comet, migration), each with two or three options that have
real costs and effects. The player chooses in a dialog; AI realms choose by personality.

## 15. AI  **[New]**

Layered: **strategic** (develop, militarize, war, recover, expand), **economic** (taxes, market trading, buildings,
research, government reform, expansion), **military** (army size from an upkeep budget, recruitment mix, organising
armies and garrisons, home defence, campaigns, peace), **diplomatic** (proposals, coalitions, espionage) and
**internal** (governors). Six personalities weight every choice. Difficulty sets how often the AI re-plans, how much
noise is in its decisions, how accurately it judges threats and how well it coordinates, never its resources. Each AI
records its decisions and reasons in an activity feed (visible in observer mode, to allies, or through court intelligence).

## 16. Victory  **[New]**

Military Supremacy (30% of world military power and the strongest), Economic Dominance (22% of world income and
20,000 gold), Diplomatic Hegemony (bloc of 8 realms), Territorial Empire (33% of owned provinces) and Enduring Dynasty
(60 years on the throne and 3 other thrones). Each can be switched off. Victories are announced and recorded, and the
campaign continues. Losing all provinces ends your realm, and you may keep observing.

## 17. Interface

Main menu, campaign setup (live world preview, difficulty inspector), the map with nine modes (political, terrain,
economy, resources, military, diplomacy, religion, population, unrest), a top bar (resources with breakdown tooltips,
date and speed) and a side panel (province with build, recruit and garrison tabs; army orders). There are 21
full-screen panels: Kingdom, Economy, Construction, Research, Military, Battle Reports, Battle Report, Diplomacy,
Realm, War, Vassals & Federations, Trade Market, Espionage, Dynasty, Government & Religion, Rankings, World Chronicle,
Event Log, Save/Load, Settings and How to Play. Decision dialogs cover events, proposals, calls to arms and victory.
