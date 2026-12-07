# IMPERIUM 1.4 "Diplomacy & Intrigue": Design

Status: **draft for Rajko's approval**. Nothing here is built yet. Sources: `docs/FEATURES_PLANNED.md` (1.4 section), `DEVELOPMENT_ROADMAP.md` items 11 and Great Powers / frontier diplomacy, plus the private-wars approval of 2026-12-07. Where this doc changes or simplifies an approved spec, it says so under **Changes to approve**.

## 1. The idea in one line

No new resources. 1.4 gives four numbers that already exist (**prestige, threat, honour, loyalty**) real jobs, and connects them through one loop:

**power → actions → threat / honour → coalitions and allies → power**

## 2. System map

```
                 Great Power score (yearly)
                        │ top 5 (8 on Large/Extreme)
                        ▼
  wins, wonders,   ┌─────────┐  spend: coronation, demands,
  holy sites  ───► │PRESTIGE │ ───────► GP actions, royal claims
                   └─────────┘
  CB declared, GP demands,     ┌───────┐  ≥15 and ≥8% power, or ≥12% power
  conquests beyond the CB ───► │THREAT │ ─────────────► COALITION forms
                               └───────┘  decays 1/year
  keep treaties, Retribution/  ┌───────┐  <30: allies and federations refuse,
  Liberation wars         ───► │HONOUR │ ──► CB costs, acceptance in every proposal
  break treaties, no-CB war,   └───────┘
  exposed plots           ───►
                       ┌──────────────────────┐
  one LOYALTY formula  │ houses, barons (1.3) │ → disloyal = refuse levies, plot, rebel,
  (1.3, shared) ─────► │ vassals, fed members │   be bribed by enemy spies
                       └──────────────────────┘
  CASUS BELLI ◄── spies fabricate, marriages/Family claims, lost provinces,
  (the hinge)     refused GP demands, exposed enemy plots, faith/culture
       │
       └─► war cost, peace terms allowed, threat, honour, others' opinion
  ENVOYS (Embassy) cap how many diplomatic actions run at once
  SPY NETWORKS reach inside rivals: bribe barons, stir house feuds, rob vaults, fabricate claims
  TRIBES sit at the edge: hired warbands (Retinue cap), raids, settled as March vassals
```

## 3. Core numbers

### Honour (0-100, start 50)
- Today honour is an open number around 0 (breaking a treaty -20 or -60, floor -500). **Change:** rescale to 0-100, start 50. Old saves: `50 + old/5`, clamped.
- +1 per 2 years with no broken treaty; +5 for a Retribution or Liberation war won; -15 for a war with no casus belli; -10 for an exposed fabrication; -5 to -15 for broken treaties (by type); -20 for an exposed well-poisoning.
- Effects: each point above 50 gives +0.3 acceptance in every proposal, each point below gives -0.5. **Under 30:** alliances and federations refuse you.

### Threat (0-100 per realm, start 0)
- From the casus belli table (+0 to +10 per war), +2 per province taken beyond what the CB covers, Great Power demands (+2 / +3).
- Decays 1 a year (spec), plus 1 more a year at peace. *Change: the extra peace decay keeps a reformed conqueror from staying hated forever.*
- **Coalition trigger (unifies two spec lines):** neighbours start a coalition when the target has threat ≥ 15 and at least 8% of world power, or at least 12% of world power whatever its threat. This replaces today's AI rule (2.5x average military, or 10% of provinces).
- Coalition war goals: return conquered provinces, cap the target's army, reparations. Members leave one by one as threat falls under 10.

### Prestige (0+, today only earned)
- Earned: war win +5 (exists), +1 a month as a Great Power, level-11 buildings +2 (exists), holy sites (exists), wonders (1.7).
- Spent: demand vassalage 20; coronation 30 for +10 legitimacy (once per 10 years); a claim through royal marriage 15; host a federation election 10; Great Power actions (below).

### Loyalty (the 1.3 formula, shared)
- Vassals and federation members use `loyaltyFormula` like houses do. Liberty desire = 100 - loyalty.
- The approved power term "60 × power ratio" goes in as an extra: `-min(40, 60 × vassal power / overlord power)`. *Change: capped at 40 so a vassal at equal strength is not instantly at 100% liberty.*
- Above 50 liberty: no troops sent. Above 80: may declare independence; rivals may back it.

## 4. Casus belli (the hinge)

| Casus belli | How you get it | Cheap peace terms | Threat | Honour | Others' relations |
|---|---|---|---|---|---|
| Claim | former core, dynastic marriage, or fabricated by a spy | the claimed provinces | +3 | 0 | 0 |
| Reconquest | lost a province in the last 25 years | that province | +1 | 0 | +5 sympathy |
| Holy war (1.2) | a different faith holds your holy site, or piety | holy site, conversion, tribute | +4 | 0 | same faith +10, target's faith -15 |
| Border friction | 3+ raids or incidents in 2 years | 1 border province, gold | +2 | 0 | 0 |
| Retribution | they broke a treaty with you, insulted you, or a plot of theirs was exposed | gold, prestige, humiliation | +1 | +5 | +5 |
| Liberation | your faith or culture is ruled by them | release as vassal or independent | +1 | +5 | +10 |
| Coalition | you are a member against them | coalition war goals | 0 | 0 | 0 |
| Subjugation | they are under 30% of your power | vassalize | +5 | -5 | -5 |
| None | always | everything costs 2x | +10 | -15 | -20 |

- No casus belli also costs -10 legitimacy; disloyal houses refuse levies; the target's allies always join.
- Taking more than the casus belli covers: +50% war-score cost, +2 threat per extra province.
- Fabrication: 6-12 months of a spy network, 20% exposure (honour -10, relations -30 with the target, who gains Retribution).
- Casus belli expire after 5 years (holy war and coalition excepted).
- Refusing a Great Power's Enforce Peace or Demand Tribute hands that power a free casus belli.

## 5. Subjects and blocs

**Vassal types** (existing vassals become Feudal on load):

| Type | Tribute | Troops | Other |
|---|---|---|---|
| Tributary | 20% of income | none | |
| Feudal | 15% of income | levy of 20% of its army | |
| March | none | none | guards a border, +20% defence |

- **Overlord actions:** raise or lower tribute, call to war, demand the heir as a ward.
- **Peaceful annexation:** after 10 years at liberty under 30, it runs over 5 years and costs admin (annexed provinces count 3 for 5 years, already in 1.3).

**Federations:**
- **Council:** power-weighted votes on joint wars, admissions and expulsions. The largest member presides.
- **Common market:** -50% trade fees between members, capped at each member's own trade capacity.
- **Passage rights** between members.
- **Cohesion (0-100):** -1 a month per rivalry between members, -1 a month while one member holds over 50% of the federation's power, +1 per vault level. Below 30 the federation splits.

**Federation Vault (levels 1-5):**
- Mandatory deposit of 2% of income; members may deposit more, and voluntary deposits add council vote weight.
- The council spends it on: a joint war, bailing out a member, hiring mercenaries (1.5), or paying off a coalition or the pirates (1.6).
- Taking the host capital loots 30% of the vault.
- The president can embezzle 5-10%; if spies find out, cohesion falls.
- If the federation splits, the vault is divided by deposits.
- *Change:* the vault is a federation object with a level, drawn as a chest on the president's capital, not a building in a province. A building would be lost or duplicated whenever the presidency moves.

**Federation Army:**
- Cap 5,000 + 1,000 per vault level, separate from the members' own caps.
- Members send men in proportion to their deposits; the vault pays recruitment and upkeep. An empty vault means 10% desertion a month.
- It fights only federation wars. Turning it on a member dissolves the federation.

## 6. Great Powers

**Power score** (yearly), each marker relative to the world average:

| Marker | Weight | Notes |
|---|---|---|
| Military | 30% | includes 70% of vassals |
| Income | 25% | |
| Population | 15% | nobles count ×3 |
| Land | 10% | non-cores count half |
| Technology | 10% | |
| Prestige | 10% | |

**Who qualifies:**
- Gates: not a vassal, no civil war or regency, at least 8 provinces, stability over 30.
- The top 5 are Great Powers (top 8 on Large and Extreme). A newcomer needs 2 checks in a row; a power that drops out gets 1 year of grace.
- Being a Great Power gives +1 prestige a month.

**Actions:**

| Action | Effect | Cost |
|---|---|---|
| Enforce Peace | two warring realms must make white peace; a refusal gives a free CB on the refuser | 25 prestige, +2 threat |
| Demand Tribute | a realm under 50% of your power pays 5-10% of its income for 5 years | 15 prestige, +3 threat |
| Sphere of Influence | up to 3 small neighbours; anyone else needs a CB and pays +50% war score to attack them | 10 prestige each |
| Guarantee | you join automatically if they are attacked | 5 prestige |
| Congress | after a big war, the Great Powers vote on the peace terms, weighted by power | 20 prestige |
| Arbitrate | settles a border-friction CB | 5 prestige, -1 threat |

- **Contest:** a rival Great Power can pay the same prestige to contest an action; the stronger power wins.
- **Leaving the top group** cancels your active demands.

## 7. Envoys (the diplomacy cap)
- Envoys = 2 + Embassy level. Every running diplomatic action ties up one envoy until it ends: a treaty proposal (30 days), improving relations (while active), a federation vote, a Great Power action (30 days).
- Each Embassy level also gives +5% treaty acceptance (on top of today's +2 relations per level). Level 5 reveals rivals' casus belli against you.
- The AI obeys the same cap. That also curbs today's AI proposal spam.

## 8. Espionage depth
- **Spy networks (0-100) per target:** an assigned spy adds +2 a month, more with a skilled spymaster. Each mission needs a minimum network and lowers it; getting caught costs 20-40.
- **Agents:** today's spy count (3 + 4 per Spy Guild level) becomes the number of agents you can assign.
- **Spymaster:** a court character; Intrigue skill gives +3% success per point. Rival spies can bribe or turn him.

**New missions:**

| Mission | Min network | Effect |
|---|---|---|
| Fabricate claim | 30 | gives a casus belli |
| Bribe baron | 40 | -15 loyalty for one of the target's houses |
| Stir feud | 40 | a grudge between two of the target's houses (feeds private wars) |
| Steal from vault | 60 | 5% of a federation vault |
| Sabotage roads | 30 | |
| Expose fabrication | 20 | |
| Plant false intel | 50 | the AI misjudges your army by ±30% |
| Poison wells | 70 | starts a plague (needs the 1.7 plague system; until then it raises famine and unrest) |

- **Counter-espionage:** caught spies are executed, turned into double agents or traded. An exposed mission gives the victim a Retribution casus belli.

## 9. Private wars between houses (approved)

**Grudges (0-100):**
- +1 a month between houses with neighbouring baronies.
- +10 when they compete for the same council seat or title.
- +30 for a killed or jilted member; +20 for a feud stirred by enemy spies.
- Fades 1 a month. A marriage between the two houses ends it.

**War:** at 70 a private war starts. Each house raises levies of 2.5% of its baronies' people plus 25% of their garrisons, within the army cap. They fight like rebels but cannot take your provinces. The battles devastate the land, and the winner takes one barony.

**Crown choices:**

| Choice | Effect |
|---|---|
| Allow | free, but the land burns |
| Arbitrate | prestige decides it; the loser takes a grievance |
| Forbid | needs legitimacy ≥ 60; otherwise they ignore you and you lose 5 legitimacy |
| Back a side | the winner becomes loyal; the loser feuds with you |

**King's Peace law:** bans private wars at -5 loyalty for every house. It can't be enforced under 50 legitimacy.

**Usurper risk:** a house holding over 40% of the realm's nobles gets plot speed ×1.5.

## 10. Frontier: tribes
- **Landless tribes:** a fixed set of 4-8 named tribes in the steppe, created at world generation. Each is a warband army with at most one camp, and no tribe ever spawns at random.
  - Today's barbarian provinces become wilderness or free cities. A save migration turns their armies into camped tribes.
  - Destroying a camp scatters the tribe, and it rebuilds elsewhere.
- **Goodwill (0-100)** with each realm. Above 50, a tribe stops raiding that realm.
- **Your actions toward a tribe:**
  - Gifts of gold or iron raise goodwill.
  - Hire a warband for 1-2 years. *Change: this needs the single Retinue cap pulled forward from 1.5 to 1.4: 40% of the army cap, +5% per Palace level, shared by Holy Order Knights and warbands.*
  - Horse trade: -20% on Light Cavalry.
  - Pay them to raid a rival. If spies expose it, the rival gets Retribution.
  - Marry into the chieftain's kin: goodwill, plus an annexation claim after 10 years.
  - Settle them on a frontier province: they become a Tribal March vassal, and the only way a tribe ever gains land.
- **Tribe AI:** tribes stay in the steppe, fight and ally with each other, and raid kingdoms only when goodwill is low.

## 11. Diplomatic map mode
- Shows relations colour-coded from you, alliances, federations (outline), coalitions (hatched), spheres of influence and Great Power crowns.
- Fog-aware. Hotkey Shift+5 (map modes use Shift+1-6).

## 12. AI behaviour (same rules as the player)

| Personality | Casus belli | Prestige use | Envoys | Spies | Houses / tribes |
|---|---|---|---|---|---|
| Conqueror | fabricates, Subjugation, accepts no-CB when strong | Demand Tribute, Spheres | alliances for war | fabricate, plant false intel | backs a side in private wars; hires warbands |
| Expansionist | Claim/Reconquest first | Spheres | NAPs with the strong | fabricate | arbitrates |
| Defender | only Reconquest/Retribution | Guarantees | defensive pacts | counter-espionage | forbids private wars; gifts tribes |
| Merchant | rarely; Border friction | Arbitrate, Congress | trade, federation | steal from vaults | arbitrates; horse trade |
| Diplomat | never without a CB | Congress, Guarantee, coronation | federations, councils | expose fabrications | marriages end feuds; settles tribes |
| Manipulator | fabricates often | Enforce Peace on rivals | many proposals | bribe barons, stir feuds | pays tribes to raid rivals |

Honourable personalities (Diplomat, Defender) never declare without a casus belli. All AI obeys envoys, the Retinue cap and the coalition rules.

## 13. Changes to approve (vs the approved specs)
1. **Honour** rescaled to 0-100 (start 50) so "under 30" has meaning; old saves convert.
2. **Threat** decays 1/year plus 1/year more at peace.
3. **One coalition trigger:** threat ≥ 15 and ≥ 8% of world power, or ≥ 12% of world power. It replaces today's rule.
4. The **vassal power term** is capped at 40, inside the shared loyalty formula.
5. The **Federation Vault** is a federation object, not a province building.
6. The **Retinue cap** moves from 1.5 to 1.4, because hired warbands need it.
7. **Poison wells** gives famine and unrest until plague exists (1.7).
8. The **1.5 "orderly withdraw"** entry becomes an upgrade of the existing Withdraw button rather than a new one: the rearguard (fewer pursuit losses), -10 morale and wagons left behind are lost. A pre-battle "avoid battle" order is added.

## 14. Build order and checks
1. Honour, threat, casus belli, coalition trigger (the core loop).
2. Vassal types, liberty, peaceful annexation; federation council, cohesion, vault, army.
3. Great Power score and actions, prestige spending, envoys/Embassy.
4. Espionage networks, spymaster, new missions, counter-espionage.
5. Private wars between houses.
6. Tribes (landless, persistent, frontier diplomacy), Retinue cap, save migration.
7. Diplomatic map mode, right-click actions (greyed with reasons, costs inline), Realm Ledger "External" section.

Then tests, browser test, one 50-year run (single seed), report, zip, stop.

**What the 50-year run must show:**
- Coalitions form against real runaways and dissolve afterwards.
- Most wars have a casus belli.
- Great Powers change over time.
- Spy networks are used.
- Private wars happen but stay rare.
- Tribes survive and stay in the steppe.
