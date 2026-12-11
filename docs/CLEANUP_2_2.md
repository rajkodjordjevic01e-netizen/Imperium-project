# 2.2 Cleanup: rules and numbers

Approved by Rajko on 2026-12-11. Every new rule is gated on `genVersion >= 4`. Older saves and parity mode keep the 1.4.7 behaviour.

## Espionage (Systems/Intel/Spies.cs)

**Spies**
- Spies are named commoners with a first and last name, an age and a skill from 1 to 10. They are kept in `Kingdom.spyRoster`.
- They are not court Characters, so the character persistence rule still holds.
- They retire at 60.
- Each success adds 1 skill. Each skill point above 1 adds 2% success.

**Odds, shown on every action**
- The chance starts from the mission's base.
- Attack minus defence: base × 6% × (attack − defence).
  - Attack = spy tech + Spy Guild level.
  - Defence = counter-espionage tech + Spy Guild level + ruler Intrigue/6 + spies at home (up to 3).
- Network above the mission's need: up to +1 per 200.
- Spymaster bonus.
- Spies' skill.
- +5% for each spy beyond the minimum.
- −20% when the mission acts in the target's capital.

**Network use (need / cost)**

| Mission | Need | Cost |
|---|---|---|
| Scouting | 0 | 3 |
| Sabotage, incite | 15 | 8 |
| Steal tech | 35 | 15 |
| Assassinate | 50 | 30 |

**When a spy is caught**
- The victim gets a punitive-only casus belli ("retribution").
- The spier loses 5 prestige (15 for grave missions: assassinate, separatism, poison wells).
- The victim gains 3 prestige and a fine of 200 gold × the spy's skill.

**Support separatism** (new mission)
- Requires a network of 60. Takes 60 days and 3 spies. Base chance 45%. Costs 2000 gold.
- If unrest in the target's most restless region is 50 or more, the region rises as a separatist rebellion. Otherwise its unrest rises by 40.

**Merges**
- Stir feud is now part of incite: 50% of successes also stir a feud.
- Sabotage roads is now part of sabotage: 30% of successes hit roads.

**Other rules**
- A network of 20 or more automatically exposes claims forged against its owner.
- The AI assassinates only if its honour is below 40 and it plans war on the target.

## City-state influence scale (Systems/Territory/Influence.cs)

The scale runs from −100 (seat A, the first protector) through 0 to +100 (seat B). It resets when a seat changes hands.

**Monthly pushes**
- Envoy: +2.
- Gold gifts: +1 per 1% of the city's yearly income, capped at 5 a month.
- Trade link: +1.
- Same faith or culture group: +0.5.
- If nobody pushes, the scale drifts 1 toward 0.

**One-off pushes**
- Defending the city: +15.
- Refusing its call: −20.

**Tiers for the leader**
- 25: +10% trade.
- 50: +20% trade, and the loser gets −10 opinion.
- 75: +30% trade. The loser's armies may not enter, and it may declare "Remove foreign influence".
- 100: the loser loses trade, passage and its envoy.

**Remove foreign influence (war)**
- The loser fights the other protector and the city. No land changes hands.
- Win: the scale goes to 25 in the attacker's favour, and the attacker takes 15% of the city treasury.
- Loss: the attacker pays 25% of a year's income to each of the other two, over 5 years. The scale is locked for 5 years.
- 10-year cooldown per city.

**Exclusive spy actions** (6-month cooldown per city per action)

| Action | Cost (% of city yearly income) | Chance | On success | If caught |
|---|---|---|---|---|
| Bribe nobility | 3% | 70% | +8, then +1 a month for 6 months | −5, and −20 city opinion |
| Slander opposition | 1% | 60% | Rival −6; its envoy and gifts work at half strength for 6 months | −8, and −30 opinion from the rival |
| Assassinate envoys | 5% | 40% | No envoy for 12 months; influence frozen | −15, −50 opinion from the rival and the city, and the rival gets a casus belli |

- Spymaster plus network add up to +20%. The rival's spy defence subtracts.
- A caught spy is lost.
- A third party may only assassinate envoys. Protection ends only if it kills BOTH protectors' envoys within a year; then it may take a seat (claimant for a year, opinion requirement waived).

**Embassy**
- Has 5 tiers. Each tier costs 1500 gold × the tier and 10 gold a month in upkeep.
- Any tier gives vision over the city.
- Each tier lowers assassination success by 6%.
- Tiers 4 and 5 need the city leaning 50+ toward the builder.

## Peace table (Systems/Diplomacy/PeaceTerms22.cs)

| Term | Cost | Effect |
|---|---|---|
| Stop protection over city X | 15 | The scale resets, and the loser may not protect X for 10 years |
| Stop trade with X | 10 | Embargo for 10 years |
| End pact with X | 10 | Defensive pact or non-aggression pact, banned for 10 years |
| End guarantee with X | 10 | Banned for 10 years |
| End military access with X | 5 | Banned for 10 years |

The Reckoner prices these terms for the AI.

## Federation vault (Systems/Diplomacy/Vaults.cs)

**The building**
- 2.2.1 hotfix: the vault stands in any province of the president EXCEPT a capital; that province shows the trait "Federation Vault". The AI (and the first placement) picks the highest fortress, then an inland province, then the most people. A vault found in a capital (2.2 saves, or a capital moved onto it) moves out on the next monthly check.
- 2.2.2: the vault cannot be moved; it stays put, also when the presidency passes on.
- Its walls are 3 times those of a fortress of the province's level, at least level 4. Siege damage counts half.
- Guard: 150 + 30 per vault level (2/3 spearmen, 1/3 archers). It keeps the province's fortress defence.
- It holds 120 days of supplies. Its walls repair 2% a day.
- An assault needs 1.2 times the guard.

**When it falls**
- The captor takes 50% of the gold; the rest is lost.
- The federation rebuilds the vault at level 1 in the president's best non-capital province.

**Other rules**
- If a member that hosts the vault leaves in peace, the vault moves to the president's best non-capital province.
- If a peace hands the vault's province outside the federation, the vault is lost the same way as a capture.

**Disband**
- The gold and the army are split equally among the members.
- The soldiers go back to the population, spread over all of each member's provinces. Noble unit types go back to the nobles.

## Audit tier-2 fixes
- **Single market**: there is no manual selling and no transport cap. Each realm can set a stock target per good (0/30/60/90/120/180 days): below 1.2× the target it buys, above 1.6× it sells down to 1.3×. Emergency buys cost a 25% premium. Transportation lowers the trade fee.
- **Events**: reconnected to the 2.x economy (EventFix.cs).
  - Famine: buy grain abroad at +25%.
  - Gold vein: enriches the silver deposit.
  - Debt crisis: sell crown lands.
  - Bandits: −20 unrest.
  - War weariness: promise peace, which makes the AI more willing to accept peace for 1 year.
- **Honour** drifts 0.02 a month toward 50. Releasing prisoners raises honour only for 1000 or more prisoners.
- **Border Friction** gets new sources: battles fought on a neutral third realm's land, and exposed paid tribe raids.
- **Government AI (interim)**: the government choice also weighs admin capacity, stability and civil research.
- **Barons and governors merged**: in a house-ruled province the governor is a member of the baron house. The crown appoints governors only in the capital and crown lands.

## Limits known at release
- The AI does not plan sieges against vaults on purpose. Vaults fall when armies happen to sit in the province.
- 2.2.3 (Rajko): "the city sells to the leader first" is removed from the tier-50 effects for good.
- The numAI cap is raised to 100 (the spec target is 30-50).

## 2.2.4 AI awareness pass

All rules below apply to new games only (genVersion 4+); the 1.4.7 parity path is unchanged.

- City states (CityStates.aiMonthly): a realm that borders a free city, outmatches every protector, is not allied to one and holds 6 months of income buys the city's opinion with gifts toward 60 (vassal), then 80 once it is its vassal (annex). Vassalizing now also happens on opinion, not only fear. Annexing needs 1.2x the cost in hand (was 2x).
- Remove foreign influence (Influence.declareRfi): an AI attacker gets a war goal, war aims (the rival protector's 3 provinces nearest the city) and a war plan, so the war is fought instead of drifting to a score peace.
- Federation vault (AiStrategy.declare): an enemy federation's vault province, held by the target, is added to the war aims.
- Espionage (AiCourt): missions under 35% success (25% at war) are skipped; the expected cost of a caught spy counts the prestige loss, the fine and lost income; agents are recalled from a realm whose defence beats our attack by 3+. Support separatism: the AI builds a network of 64+ in a rival or war target with a restless region (unrest 20+), recruits spies or pulls agents back until 3 are free, then sends the mission. Only the most honourable rulers (honour weight 1.5+) refuse it outright; the rest weigh the honour cost.
- Stocks (RealmMarket.aiStockTargets): food 120 at war or preparing one (60 when rich), iron 120 at war.
- Confederation (Confederation.court): a realm courts the weaker kin realm (same culture, at most 60% of its power, opinion of us 30+, not a Great Power, conqueror or ambitious ruler, no bankrupt union) with a monthly gift of one month's income (500 to 3,000 gold) and warms to it itself (+8 trust), until both sides reach the 75 a union needs.
