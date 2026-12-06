# Original Game Research — Imperia Online

Research date: 2026-12-06. Version researched: **Imperia Online "game_v6"** (the current browser realm engine), using the
official in-game help at `www131.imperiaonline.org/imperia/game_v6/game/help/` (sections: Economy, Global Map, Great
People, Military, Diplomacy, Glossary), read at realm speed ×10 in English.

Conventions in this file:
- **[V6]** = stated in the v6 official help (verified from the source).
- **[UNVERIFIED]** = from general knowledge of the game or partial text; not confirmed in the official help pages read.
- Numbers are only quoted when the help page stated them. Nothing here is copied into the new game verbatim; Imperium
  uses its own formulas and values (see `GAME_DESIGN_DOCUMENT.md`).

Things that are explicitly multiplayer/monetisation-only (diamonds, Premium, babysitting, vacation/holiday protection,
alliance voting, alliance diamonds) are recorded briefly, with their strategic purpose, so the single-player adaptation
preserves that purpose without copying the monetisation.

---

## 1. Economy and resource production

**Original functionality [V6]**
- Four stockpiled resources: wood, iron, stone, and gold (currency). Population is a fifth "resource".
- Workers employed in lumber mills / iron mines / stone quarries produce resources. Base output stated as 50 of a resource
  per 100 civilians (per hour at ×1).
- Capital gets a flat +10% to all resources. Further bonuses: fortress level (capped at +60%), alliance research, Premium.
- Gold comes from taxes (only working population pays), trade routes, vassal tribute, loot from barbarian camps and
  independent cities, fortress sieges and pillage; bank deposits.
- Expenses: construction, research, recruitment, army upkeep, fortress repair, founding colonies, festivals, loans.
- **A negative treasury blocks construction, research and recruitment** until cleared. Marching armies continue.
- Food is **not** a stockpiled resource in v6: Farms instead define "farm capacity" that limits population and reduce
  losses from shortages [V6, partial]. Earlier versions had more explicit food/farm mechanics [UNVERIFIED].

**Interactions**: population → workforce → production; taxation → happiness; fortress → production bonus.

**Single-player adaptation**: Kept the four resources and added **Food** as a true stockpile (mandated by the spec);
farm "capacity" is generalised into food production + housing. Premium/diamond bonuses are removed entirely.

## 2. Population and employment

**[V6]**
- Growth: `1 × population / 1000 + 50` per hour, × realm speed. Medicine research +5%/level.
- Homeless population appears when housing (Houses) is insufficient; homeless can be recruited but not employed.
- Happiness below 100 causes population losses; above 100 stops immigration.
- Population is recruited into the army (units cost population).

**Adaptation**: daily births/deaths model with housing cap, employment by building job slots, migration driven by
happiness differences between provinces and kingdoms, starvation deaths. Preserved: homeless/unemployed distinction,
"recruits come from population".

## 3. Taxation and happiness

**[V6]**
- Six discrete tax rates. Lower → happiness gain, higher → loss; rate 6 is −75 happiness.
- Happiness starts at 100 per province; capital limit 120.
- <50: riots can occur (tax collection halts). <20: rebellions (production, recruitment, construction halt).
- Positive: low tax, governor talents/skills, fortresses, monuments, universities, army presence, festivals, dynastic
  marriage (+5). Negative: high tax, negative Honor, ruler/governor death, enemy influence.
- One-off: annexation +20, victories +, recruitment −, pillage −, lost battles −, lost colonies −.

**Adaptation (Preserved)**: six tax levels with the same "riot <50 / rebellion <20" bands, happiness per province.
Expanded with food, unemployment, war exhaustion, religion and occupation as factors.

## 4. Construction and buildings

**[V6] buildings found in the help**: Houses, Farms, Lumber Mill, Iron Mine, Stone Quarry, Fortress (walls; required for
stone-based buildings; production and happiness bonus), Town Hall, Town Square (festivals), University, Military
University, Academy of Sciences / Academy of Military Sciences (capital only; halve research time per level at higher
cost), Bank (loans/deposits, up to L30), Marketplace, Caravan Station (gold transfer), Transport Station, Trade Route,
Barracks, Archery Barracks (needs Military Doctrine 1 + Ranged Attack 1, max L20), Stables, Siege Workshop, Palace
(capital, L30; court slots; Headquarters wings), Temple, Colonial Office, Military Camp, Rampart, Wonders (18; unlocked
at Architecture 25).
- Architecture research reduces build time and price.
- Fortress classes: Light (L1–3), Heavy (L4–6), Elite (L7–10).

**[UNVERIFIED]**: exact costs/timers per level (help references separate tables not read).

**Adaptation**: An original catalogue of 20 buildings with level-based exponential costs. Wonders are **Deferred**.

## 5. Research and technology

**[V6] technologies mentioned**: Medicine, Military Medicine, Military Doctrine, Ranged Attack, Tactics (unlocks extra
formations), Cartography (army speed), Army Drills (+1 morale/level), Armor (+5% HP/level), Architecture, Centralization
(needed per annexed province; max 30 provinces), Colonialism, Colonial Logistics, Colonial Bureaucracy, Vassal
Logistics, Trade Administration, Trade Logistics, Military Administration, Military Logistics, Espionage,
Counter-Espionage, Loaning and Depositing, Military Discipline (flee threshold 50→40).

**Key rule**: Centralization limits how many provinces can be annexed — an administrative cap on expansion.

**Adaptation**: ~30 original technologies in 4 categories with levels. Centralization-style **administrative capacity**
is preserved: provinces beyond capacity cause overextension (unrest and production loss).

## 6. Military units, recruitment, training

**[V6]**
- Unit families: Spearmen, Swordsmen (only infantry that damages walls, with Spearmen), Archers (18 shots, ranged
  pre-melee volleys), Cavalry (no charge bonus; joins sieges only after wall falls, weakened), Siege (Battering Ram,
  Ballista 2000 attack, Catapult 2400, Trebuchet 4800; firing order Trebuchet → Catapult → Ballista).
- Tiers: Light, Heavy, Elite, Heroic. Light/Heavy upgradeable to Elite paying the price difference.
- Barracks have a capacity (initial 50 soldiers per group); queued groups train sequentially.
- New units are immobilised for 7 hours. Infirmary recovers 15% base of losses (+Military Medicine).
- Minimum 100 soldiers to attack a player.

**Adaptation**: 11 original units in 5 classes with tech-gated tiers, training queues per province, population cost,
upkeep in gold and food, Military Medicine casualty recovery.

## 7. Battle calculation and formations

**[V6]**
- Field battle lines: **Front** (Left flank, Center, Right flank — melee), **Reserve** (refills broken front zones),
  **Archer line** (3 zones, fire at the mirrored enemy zone), **Siege line** (fires at all enemy lines, damage split).
- **Flanking**: destroying an opposing zone grants +20% vs. the rest.
- Six formations; default Balanced = 15% per flank, 60% centre, 10% reserve. Tactics unlocks more.
- Morale: 100 base (110 capital). Per round fatigue −5±3, damage −1..3, loss-ratio correction. Army Drills +1/level,
  Honor up to +20. Below 50 morale, 2%/point chance to flee (Military Discipline: threshold 40, 2.5%).
- Fleeing from field costs 20% of remaining troops; from siege 10%.
- Terrain modifies combat (e.g. mountains +20% defence, −20% cavalry; forests −20% light archers).

**Adaptation (Preserved, with own numbers)**: zone-based battle engine with flanks, centre, reserve, archers and siege
line, formations, morale per round, flee threshold, flanking bonus, terrain modifiers.

## 8. Fortress defence and siege warfare

**[V6]**
- Fortress L1–10. Garrison 55 (L1) → 28,160 (L10). HP 34,320 → 52,715,520. Garrisons have no upkeep and no morale.
- Max artillery allowed in an assault: 4 (L1) doubling to 2,000 (L10). Infantry capped at 3× garrison.
- Moat (−2% attacker HP/level), Curtain Wall (+5% HP/level), Towers (3,000 attack, no HP).
- Garrison archers fire ×4. Capital defenders +20% HP.
- Destroyed walls must be repaired with stone.

**Adaptation**: siege as a multi-day process: blockade (supply/starvation), bombardment of walls by siege engines,
breach, then assault resolved by the battle engine with a wall/tower bonus. Fortress level gives garrison capacity,
wall HP, towers. Repair costs stone.

## 9. Pillaging

**[V6]**: requires defeating the field army first; pillage strength ≥10% of population (20% for max); kills up to 20% of
population; cooldown per province; attacker gains 50% of pillaged population; −4 Honor per pillage; fortress protects
part of the population.

**Adaptation (Preserved)**: raids that kill population, steal resources, reduce happiness, damage buildings, cost
reputation, increase war exhaustion, with a cooldown per province.

## 10. Military upkeep and movement

**[V6]**: armies move at the slowest unit's speed; Cartography speeds travel; armies on missions pay ×1.2 upkeep; armies
cannot start missions with negative gold.

**Adaptation**: province-graph pathfinding with terrain/river costs, slowest-unit speed, campaign upkeep multiplier,
food supply drawn from home stocks and foraging, attrition when out of supply.

## 11. Provinces, annexation, colonies, vassals, trading posts, military posts

**[V6]**
- Exclusive zone around capital with free terrains and hidden independent cities.
- Max 30 provinces; each annexation needs a free Centralization level; each extra province produces 10% less.
- Annex independent cities peacefully (pay 1.5× building value) or by siege. Free terrain annexed peacefully by
  settlers (up to 25,000 villagers).
- Colonies (Colonialism): cost 50,000 villagers + resources; distance-based happiness penalty; efficiency declines per
  colony (Colonial Bureaucracy offsets).
- Vassals: created only by fortress siege; fixed growth and army; pay tribute; can be annexed if bordering.
- Trading posts on special-resource tiles; military posts for forward deployment and retreat.
- Terrain types with modifiers: Fertile, Forests, Hills, Hills+Forests, Mountains, Mountains+Forests.

**Adaptation**: annexation (gold purchase or diplomatic integration), colonisation (settlers + resources into
unclaimed land), conquest, vassalisation (as a peace term or via diplomacy), dynastic inheritance; administrative
capacity and distance penalties preserved.

## 12. Special resources

**[V6]**: 1-tile special resources give empire-wide bonuses (e.g. Wine +5 happiness, Silk +10 happiness limit, Spices
lower market fee, Gold +5% tax, Horses/Yew/Coal military bonuses). Identical ones don't stack.

**Adaptation (Preserved)**: special resources on provinces with non-stacking empire-wide bonuses; tradable access via
trade agreements.

## 13. Markets and trade

**[V6]**: Marketplace with a 10% fee (Spices 9%); Imperial Merchant instant sale (diamond cost); Caravan Station gold
transfer limited to 10% of net worth; Trade Route buildings raise trade potential; trading posts yield trade gold.

**Adaptation**: an AI-populated global market with finite liquidity, supply-and-demand prices and fees; bilateral trade
agreements yielding gold based on economies and distance; disruption by war.

## 14. Espionage and counter-espionage

**[V6]**: success depends on Espionage vs Counter-Espionage levels and spy counts; failed infiltration loses 20% of
spies; failed counter-espionage loses 20% of defender spies; detection gives early warning of attacks; spies move fast.

**Adaptation (Expanded)**: spy pools, missions (scout economy/military/tech/court, sabotage, incite unrest, steal
technology, fabricate claims), counter-espionage, report reliability and staleness.

## 15. Alliances, federations, diplomacy, wars, honor

**[V6]**
- Alliances of up to 50 players with officers, taxes, alliance research, treasury, castles and influence.
- Standings: Neutral, Hostility, NAP, Peace Treaty (two alliances in peace = Federation), War.
- Wars are fixed-length (17 h) with war points (fortress destruction 1..128 by level, 1 pt per 5,000 gold of army
  killed, 1 per 1,000 villagers killed); declaration costs happiness and a gold tax.
- Honor −500..+500: affects morale and happiness; lost by pillaging, out-of-range attacks, breaking dynasty peace.

**Multiplayer dependency**: alliances are groups of humans. **Adaptation**: alliances/federations between AI
kingdoms and the player, with war score, war exhaustion, peace negotiation, honor → reputation/trust.

## 16. Great People, dynasties, marriage, succession

**[V6]**
- Imperial family generated per season: Emperor, Empress, heir, infant. Four-generation family tree.
- Court of up to 8 Nobles (Palace level).
- Attributes: age (adult at 16), separate governor and general experience, 1–4 inborn talents, skills chosen at
  level-ups (5 grades, cap 90%), marital status, honor.
- Roles: Emperor governs capital; Governor (one province each); Offensive General; Warden General (defends a holding).
  Generals that lose have 5% chance to die (1% emperor).
- Marriage from 16, up to 4 children, no remarriage, inter-empire marriage creates "dynasty peace"; breaking it gives
  the ruler the Disgraceful trait and −10 Honor.
- Succession: grandchild if no children; first-born; siblings; other relatives. Manual choice possible.
- Death risk from age 50, reduced by Medicine. Assassination possible against a Disgraceful emperor.

**Adaptation (Preserved/Expanded)**: full characters with traits, skills, roles, aging, death, marriage (including
cross-kingdom royal marriages that create pacts), succession laws, regency, disputed succession and civil war.

## 17. Barbarian camps and independent cities

**[V6]**: Barbarian camps (levels 1–15, types: local, raiders, slavers, conquerors) cannot be conquered, only defeated
for rewards; respawn elsewhere; attack nearby players based on a threat meter. Independent cities (levels 1–15) with
population, fortress, field army; can be looted, annexed or vassalised.

**Adaptation (Preserved)**: barbarian tribes with distinct types, a capped population on the map, raids driven by
threat/opportunity, respawn by rules; independent cities grow over time and are annexable.

## 18. World events, weather, rankings, victory

**[V6]**: daily weather with global bonuses/penalties; net-worth rankings; military points; realm ends with alliance
influence/net worth winner. **Adaptation**: event engine driven by simulation conditions; seasons; multi-category
rankings; five victory types; continue after victory.

## 19. Government types

The v6 help pages read contain **no government-type system**. Governments in Imperium are therefore classified **New**.
Religion beyond the Temple building is also not documented in v6 → classified **New** (light implementation).

## 20. Version notes

- v6 removed food as a stock resource in favour of farm capacity [V6 partial]; older versions (v4/v5) are believed to
  have had more direct food and building mechanics [UNVERIFIED].
- Great People, dungeon/captured generals and Alliance castles are v6-era features [V6].
