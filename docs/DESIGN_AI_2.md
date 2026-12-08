# IMPERIUM 1.4.5: AI 2 "Ruler and Council" (design)

Status: DESIGN ONLY, awaiting Rajko's approval. Branch `patch-1.4.5` from tag `v1.4.4`. Nothing is built yet.
Governments rework moves to 1.4.6.

## 1. Why replace the AI

What 1.4.4 has:

- `src/ai/` (1,145 lines) picks one of five "modes" (develop / militarise / war / recover / expand) every 5-20 days, then runs fixed layers with hand-tuned weights.
- About 20 more AI functions are scattered over 15 files (faith, festivals, coronation, cultures, prisoners, vassals, great powers, spy networks, private wars, workforce...). Each new system added its own small AI.
- Realm personality is one of six archetypes rolled at random at world start and never changes, even when the ruler dies.
- Relations already store memories (betrayals, wars, gifts), but the AI only reads them for single yes/no answers. Nothing is remembered as a reason to act years later.
- Difficulty still has `aggressionMult` (a behaviour bias, not thinking quality).
- Taxes drift to Very High by year 20; the food plan aims at 1.35x need (late glut).

Every new system (governments, fleets, trade, plague, wonders) would need more hand-written AI in more places. AI 2 replaces all of it with one brain that new systems plug into.

## 2. Principles

1. **Same rules as the player.** The AI calls the same `canX()/doX()` functions. No bonuses, no hidden resources, at every difficulty.
2. **No cheating on information.** Each realm decides from its own picture of the world (fog, borders, spies, diplomats, rumour). The picture can be wrong.
3. **Every action has a reason.** Each decision is tied to a goal and logged with its score.
4. **No forced drama.** There is no war quota. A safe, rich, content realm with peaceful goals stays peaceful.
5. **Plug-in systems.** A system registers its actions once. The brain never needs a rewrite for a new system.
6. **Persistence rule.** Ministers are existing court characters. Empty seats are filled by an unnamed official, never a new named character.
7. **Fixed time budget.** AI time per game day is capped; the game never slows down because realms think.

## 3. Shape of the brain

```
 Perception ---> Memory ---> Goals (ruler) ---> Plans (council) ---> Execution (daily)
 what I think     what I      2-3 aims, every     6 ministers draft     cheap orders:
 the world is     remember    1-2 years           and cost plans        moves, queues
                                   ^                     |
                                   +-- feedback: plan failed / goal met / shock
                          Action Registry (every system's actions, one format)
```

| Part | Runs | Cost per realm |
|---|---|---|
| Perception update | monthly, staggered by realm id | low |
| Memory decay and lessons | monthly | very low |
| Goal choice | every 12-24 months, or at once on a shock | medium |
| Plan review and budget | monthly, staggered | medium |
| Execution | daily (armies at war every 1-3 days) | very low |

Shocks that force a goal review: war declared on us, ruler dies, treasury in debt, capital lost, rebellion, alliance broken, famine.

## 4. Action Registry

Every system exports a list of actions in one format, mirroring the standing UX rule that every system adds its actions to the right-click menu. In 1.4.5 the registry feeds the AI; it is built so the right-click menu can read the same list later.

| Field | Meaning |
|---|---|
| `id` | e.g. `build`, `recruit`, `propose_alliance`, `send_missionaries` |
| `system` | economy, military, diplomacy, faith, intel, nobles, naval, territory, culture... |
| `minister` | which minister owns it (Treasurer, Steward, Marshal, Chancellor, Spymaster, Priest) |
| `targets(state, k)` | the candidate targets (provinces, realms, armies, characters) |
| `can(state, k, t)` | the existing rule check, unchanged |
| `cost(state, k, t)` | gold, materials, manpower, stability, honour, piety, days |
| `effect(state, k, t, view)` | expected change in the value vector (section 5), judged from the realm's own view |
| `risk(state, k, t, view)` | chance of failure or backlash, 0..1, and what is lost then |
| `do(state, k, t)` | the existing action function, unchanged |
| `explain` | short reason template for logs and the diplomacy screen |

Launch size: about 120 actions in 14 systems (1.4.4 AI uses 122 distinct action types today). A new system in 1.4.6+ adds a file `src/<system>/ai-actions.js` and is used by the AI at once.

## 5. What the AI values (value vector)

Every action effect and every goal is expressed in the same 10 currencies:

| Value | Measured as |
|---|---|
| Wealth | gold income per month, treasury in months of upkeep |
| Food security | days of food in store, food ratio |
| Strength | own army power vs perceived threats |
| Safety | perceived threat, forts, allies' power |
| Land | provinces, pop, province value |
| Stability | stability, unrest, legitimacy, house loyalty |
| Standing | prestige, rank, Great Power score, honour |
| Faith | piety, share of own faith |
| Knowledge | research speed, tech level |
| Bonds | trust and opinion of the realms we care about |

**Action score** (checked monthly for each candidate action):

```
score = sum over values ( goal weight x personality weight x expected gain )
        - cost x (scarcity price of what is spent)
        - risk x (expected loss) x (2 - risk appetite)
        then divided by gold cost to rank inside the budget
```

Scarcity price: gold is cheap when the treasury holds 12+ months of upkeep and expensive under 3 months. Same for food, iron, manpower.

## 6. Perception (what a realm believes)

One belief record per known realm, updated monthly:

| Belief | Source | Error |
|---|---|---|
| Army power | own vision > border > spy network > envoy > rumour | +-5% / 15% / 10% / 25% / 45% |
| Treasury band (poor / fair / rich) | spy, envoy, trade partner | wrong band 10-35% |
| Allies, wars, treaties | public | none |
| Ruler's goals | spy network level 2+, ally, embassy | shown as "unknown" otherwise |
| Age of information | days since last update | info older than 360 days counts as rumour |

- Unknown realms (fog) cannot be targets at all.
- Builds on today's `src/ai/intel.js` (fresh 120 days, stale 360, rumour 45%).
- Being wrong has effects: a realm that attacks expecting 1.4x strength and meets 0.8x loses, and remembers.

## 7. Memory (what a realm remembers)

Uses today's relation memories (`broke_treaty`, `took_land`, `helped_in_war`, `assassination`... 26 types, each with decay) and adds:

| New memory | Effect |
|---|---|
| Debt of honour | They helped us: we owe one call to arms or one favour; refusing is a betrayal |
| Promise | We promised help (alliance, guarantee); breaking it costs honour and their trust |
| Lesson | A plan against X failed: fear of X +20, the same plan against X is avoided for 10 years |
| Lost land | Our former provinces stay remembered until retaken or 50 years pass |
| Grudge | Built from strong negatives (land taken, kin murdered, holy war): feeds the Avenge goal |

Trust per realm (-100..100) = sum of trust memories and kept or broken promises. Alliances, peace offers and coalition choices read trust directly.

## 8. Goals (the ruler)

Every 12-24 months (or at a shock) the ruler picks **2-3 goals** from this list. Each goal has a reason line the player can read.

| Goal | Typical trigger | Main values | Done when / dropped when |
|---|---|---|---|
| Prosper | at peace, no big threat | Wealth, Food, Knowledge | 2 years of growth / a threat appears |
| Secure the realm | threat > own strength | Safety, Strength | threat < 0.8 for a year |
| Restore order | stability < 35 or unrest | Stability | stability > 55 |
| Recover finances | debt or < 2 months upkeep | Wealth | 6 months of upkeep saved |
| Conquer (named target) | strength > 1.3x target, claim or ambition | Land | provinces taken / 3 failed attempts |
| Avenge (named realm) | grudge > 60 | Land, Standing | war won or grudge faded |
| Reclaim lost land | lost provinces remembered | Land | retaken / 50 years |
| Expand peacefully | free land, colonise or annex | Land | no targets left |
| Rise in rank | close to next rank or Great Power | Standing | rank gained |
| Spread the faith | pious ruler, faith neighbours | Faith | faith share target met |
| Build alliances | weak, threatened or diplomatic ruler | Bonds, Safety | 2 strong allies |
| Contain a rival | a realm grows too fast | Safety, Bonds | coalition formed or rival weakens |
| Break free | we are a vassal and stronger than allowed | Land, Standing | independent |
| Rule the sea | overseas provinces or naval threat | Strength, Land | fleet goal met |
| Advance learning | behind neighbours in tech, or scholar ruler | Knowledge | tech gap closed |

Goal score = personality fit x how urgent the situation is x memory push (grudge, lost land) x small randomness (by difficulty). "Prosper" and "Restore order" are always available, so a calm realm has calm goals.

## 9. Personality (from the ruler)

The six random archetypes are replaced by **six weights** from the ruler's traits (plus a small realm tradition so realms do not flip completely at each succession).

| Weight | Base | Raised by | Lowered by |
|---|---|---|---|
| Aggression | 1.0 | ambitious +0.3, cruel +0.2, brave +0.2, strategist +0.2 | craven -0.3, just -0.1, pious -0.1 |
| Greed | 1.0 | greedy +0.4, builder +0.2, administrator +0.2 | frugal -0.1 (saves instead), charismatic -0.1 |
| Piety | 1.0 | pious +0.5 | schemer -0.2, scholar -0.1 |
| Honour | 1.0 | just +0.4, loyal +0.3 | schemer -0.4, cruel -0.2 |
| Patience | 1.0 | strategist +0.3, scholar +0.2, frugal +0.2 | ambitious -0.2, brave -0.1 |
| Risk appetite | 1.0 | brave +0.3, ambitious +0.2 | craven -0.4, sickly -0.1 |

- Weights are clamped to 0.4..2.0. Realm tradition (today's archetype, kept for old saves) adds +-0.2.
- The old archetype names stay as labels: the strongest weight shows as "The Conqueror", "The Merchant" and so on.
- A new ruler means new weights, and goals are reviewed at once. Realms change character with their rulers.

## 10. Council (who plans)

Six ministers draft plans for the active goals, each from the actions it owns in the registry.

| Minister | Skill used | Owns |
|---|---|---|
| Treasurer | admin | taxes, budget, debt, market war chest, festivals |
| Steward | admin | buildings, worker plan and food target, research, colonising, culture acceptance |
| Marshal | martial | recruiting, armies, campaigns, forts, garrisons, fleets (with the admiral), prisoners |
| Chancellor | diplomacy | treaties, marriages, claims, coalitions, federations, vassals, peace terms, rank and Great Power actions |
| Spymaster | intrigue | spy networks, missions, counter-espionage, intel requests for Perception |
| Priest | diplomacy | faith actions, missionaries, Holy Order, holy war proposals |

- Seats go to existing adult court characters (best skill, loyalty > 30, law on gender respected). An empty seat gets an unnamed official with skill 4.
- **Skill changes judgment, not results:** estimate error = (20 - skill) x 1.5% (skill 4: +-24%, skill 15: +-7.5%). A skilled Marshal sizes armies right; a poor one over- or under-builds.
- In 1.4.5 the council is the AI's way of thinking, shown in dev mode and on the diplomacy screen. It does not add a council mechanic for the player; that fits better with the governments rework in 1.4.6 (Republic's Council).

## 11. Budget and plans

**Monthly budget (Treasurer):**

1. Keep a reserve: 3 months of upkeep (6 at war).
2. Split the rest between ministers by the weights of the active goals.

| Goals | Steward | Marshal | Chancellor | Spymaster | Priest | Treasurer (savings) |
|---|---|---|---|---|---|---|
| Prosper + Advance learning | 65% | 10% | 10% | 5% | 5% | 5% |
| Secure the realm + Build alliances | 30% | 45% | 15% | 5% | 0% | 5% |
| Conquer + Prosper | 35% | 50% | 5% | 10% | 0% | 0% |
| Recover finances + Restore order | 20% | 10% | 5% | 0% | 5% | 60% |

Unused money rolls over to the next month. Inside each share, actions are taken in order of score per gold.

**Plans:** a goal becomes a plan of steps with a deadline and a success check. Example, Conquer Varna:

| Step | Check | Deadline |
|---|---|---|
| 1. Get fresh intel on Varna | spy report or border vision < 120 days old | 6 months |
| 2. Get a casus belli | claim forged or existing CB | 12 months |
| 3. Build army to 1.3x their perceived bloc | Marshal estimate | 24 months |
| 4. Secure allies or check theirs | no strong defender joins | 6 months |
| 5. Declare and campaign | sieges progress | war |
| 6. Make peace | goal met, or war exhaustion > 40, or odds turned | war |

Review every month: drop a plan if it costs 1.5x its estimate, if success odds fall under 30%, or if a step misses its deadline twice. A dropped plan leaves a Lesson in memory.

## 12. Execution (daily, cheap)

Armies follow plan orders: move, siege, defend, retreat when odds fall under 0.6, merge, garrison, embark. Queues are refilled from the plan. No scoring happens here.

**Time budget:** all AI together gets at most **6 ms per game day on average** (1.4.4 game total is 21.7 ms/day at year 100) and **12 ms as a hard cap** on any day. Thinking is spread over days by realm id; if the cap is hit, the remaining realms think the next day, in a fixed order, so runs stay deterministic.

## 13. Difficulty (thinking quality only)

| | Easy | Normal | Hard | Very Hard |
|---|---|---|---|---|
| Plan horizon | 1 step ahead | 3 steps | 5 steps | full plan |
| Plan review | every 3 months | monthly | monthly | every 2 weeks |
| Extra error on own estimates | +20% | +10% | +4% | 0 |
| Goal choice randomness | high | medium | low | very low |
| Army coordination (attack together) | no | pairs | yes | yes, with allies |
| Resource bonus | 0 | 0 | 0 | 0 |

`aggressionMult` is removed: aggression comes only from the ruler.

## 14. Fixes absorbed into 1.4.5

| Item | 1.4.4 | 1.4.5 |
|---|---|---|
| AI food target | 1.35x need (food priority), 1.08-1.25 otherwise | 1.10x normally, 1.20 at war or under 60 days of stock, 1.00 above 200 days of stock |
| Materials scarce late, iron at price cap | crowding fixed per land | Lumber Mill, Quarry, Mine: each level lets the land take 10% more workers before crowding (as Farms already do) |
| AI taxes | drift to Very High by year 20 | default Moderate; one step up for war, debt or a goal that needs gold; back down when happiness < 55 |

## 15. What moves into the new brain

| Moves in (realm decisions) | Stays separate (different level) |
|---|---|
| `src/ai/*` (all of it, deleted at the end) | battle AI on the field and at sea (`battle/tactical.js`, `battle/naval.js`) |
| faith AI, holy wars, festivals, coronation | noble houses and private wars (houses are not realms; own small AI, revisited later) |
| culture acceptance, prisoners, vassal AI | tribes and barbarians (simple own rules) |
| Great Power actions, spy networks | autonomous provinces' managers |
| workforce plan and food target | |

## 16. Saves

Save version 13. Old AI state (`k.ai`, `k.aiStrategy`, war plans) is dropped. On load each realm builds a fresh mind: perception from its current fog, memory from existing relations, goals chosen on the first day. A war in progress becomes a "Win this war" plan. Old saves keep loading; nothing in the world changes.

## 17. Explainability

- **Dev mode:** per realm: goals with reasons, active plans and steps, budget split, last 30 decisions with score and top 3 rejected alternatives, time used.
- **Diplomacy screen:** a realm's goals in one line each ("Seeks to retake Varna, lost in 912"), only if you have a spy network level 2+, an alliance or an embassy there; otherwise "Unknown intentions".
- **Activity log:** every war, treaty or big build names its goal.

## 18. Testing

Headless scenarios (new, each a small fixed map), all must pass:

| Scenario | Pass |
|---|---|
| Realm in debt | solvent within 3 years, without selling the army off below safety |
| Small realm next to a big hostile one | Secure + Build alliances; at least one alliance or fort plan |
| Strong realm with a grudge and a claim | Avenge or Conquer, war declared with a CB |
| Rich, safe, isolated realm | no war in 20 years |
| Target hidden by fog | never targeted |
| Ruler dies, heir has opposite traits | goals reviewed within a month and change |
| Famine | food target raised, no starvation spiral |
| Failed conquest | Lesson stored, same plan not retried within 10 years |
| Time budget | AI average <= 6 ms/day, no day over 12 ms |
| Determinism | same seed, same result after save and load |

Existing 187 tests stay; tests that check old AI behaviour are rewritten to check the same outcome through the new AI.

## 19. Validation: one 100-year run

Seed r12, Large, 40 AI, observer (same as 1.4.4, for a direct comparison):

| Check | Target |
|---|---|
| Wars with a named goal and CB | 100% |
| Goals completed | 30-70% (not all, not none) |
| Realms in debt at any time | <= 10% |
| Speed | <= 1.4.4 +10% (about 24 ms/day at year 100) |
| World food price after year 70 | >= 60% of base (no glut) |
| Iron price | below the cap after year 50 |
| AI tax level | mostly Moderate or High, Very High only in war or debt |
| Calm realms | some realms with no war for 30+ years is fine; no minimum war count |
| Invariant violations, army-cap breaches | 0 |

## 20. Build order and size

| Step | Content |
|---|---|
| 1 | Registry and action specs for all systems (about 120 actions) |
| 2 | Perception and memory |
| 3 | Personality, goals, council, budget, plans |
| 4 | Execution layer and time budget |
| 5 | Switch over, delete old `src/ai`, move scattered AI functions in |
| 6 | Economy fixes (section 14), save v13 |
| 7 | Scenarios and tests, dev mode and diplomacy screen views, Serbian strings |
| 8 | One 100-year run, release report, `imperium-1.4.5.zip` (1.4.4 zip untouched as fallback) |

Estimated new code: about 3,000 lines in `src/ai/` (registry, perception, memory, goals, council, plans, execution, explain) plus about 120 short action specs in the system folders.

## 21. Risks

| Risk | Handling |
|---|---|
| New AI plays worse than the old one at first | scenarios above, plus the 100-year comparison table against 1.4.4 |
| Slower game | hard time cap, staggered thinking |
| Too passive (everyone picks Prosper) | goals compete on urgency; grudges, claims and ambition push; checked in the run, not forced |
| Too aggressive | war needs a goal, a plan and good odds; honour and trust weigh against it |
