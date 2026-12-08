# IMPERIUM 1.4.3: structural economy rework (design)

**Status:** approved by Rajko on 2026-12-08 ("Okay, go"). This doc is committed before any code changes.
**Branch:** `patch-1.4.3`, cut from `patch-1.4.2` (tag v1.4.2 plus the review docs). `imperium-1.4.2.zip` is not touched.
**Why:** the 1.4.2 economy review found that income follows population, and population grows 9x in 50 years. Rajko rejected upkeep and sinks as the main fix. This release changes what limits growth instead.

## The loop in one paragraph
- The land a province holds can feed only so many people, so population stops near that ceiling instead of following Houses.
- Each sector has a limited number of good jobs. Workers beyond them produce less.
- When a realm's stores are full, its goods are cheap, so merchants earn less from them.
- A realm grows richer by improving land, conquering more of it, and researching agriculture, not just by stacking buildings.
- Gold building upkeep stays at 2% a month. Nothing is added in materials.

## 1. Land carrying capacity
- **Ceiling:** a province's ceiling is the lower of shelter (today's housing) and land capacity.
- **Land capacity formula:**
  `land = 9,500 × fertility × √(cells/44) × river 1.25 × coast 1.1 × capital 1.5 × (1 + 0.10 × Land Works level) × (1 + 0.03 × Agriculture level)`
- **Fertility by terrain:**

| Terrain | Fertile | Plains | Steppe | Forest | Hills | Taiga | Mountains | Tundra | Desert |
|---|---|---|---|---|---|---|---|---|---|
| Fertility | 1.30 | 1.00 | 0.75 | 0.70 | 0.70 | 0.50 | 0.45 | 0.45 | 0.40 |

- **Typical capacity:** a median plains province (67 cells) holds about 11,700 people at the start. With Land Works 5 and Agriculture 10 that rises to about 22,800.
  - Today's median province reaches 47,000 by year 50.
  - The target is 3-4x the starting population, filled over 30-50 years.
- **Land Works** is a new building (max level 5). Its name follows the terrain: *Forest Clearing* (forest, taiga), *Irrigation* (desert, steppe), *Drainage* (plains, fertile, tundra), *Terraces* (hills, mountains).
  - Each level adds +10% land.
  - Level 1 costs 300 wood, 150 stone and about 690 gold, and takes 40 days.
  - Cost grows ×1.6 per level, so level 5 costs about 6.5x level 1.
- **Houses** now add 2,500 shelter per level, down from 3,750. Shelter above the land ceiling is wasted, and the build screen says so.
- **Growth is a smooth logistic curve.** Growth slows in proportion to the room left: 70% full means 30% speed.
  - The Farms/Houses growth bonus drops from 0.3% to 0.05% a month per level. At 0.3% it alone produced about 36% a year at 10 levels, which is the main cause of the year-5 tripling.
  - Settlers drawn by prosperity are halved, and they also slow with room.
- **Above the ceiling:**
  - People beyond the land ceiling drift away at 0.07% of the excess a day (about a quarter of the excess a year).
  - The homeless (beyond shelter) still leave at 1% a day, as today.
  - The extra farmers fall into the weak job tiers below, so a province above its land feeds itself worse.

## 2. Diminishing returns per job slot
Each sector in each province has a number of **good jobs**. Building levels still open slots, but good jobs depend on the land:

| Sector | Good jobs (full output) | Next equal block | Beyond |
|---|---|---|---|
| Farms | 25% of land capacity | 60% | 25% |
| Lumber Mill | 1,500 × √(cells/44) | 60% | 25% |
| Quarry | 1,200 × √(cells/44) | 60% | 25% |
| Iron Mine | 900 × √(cells/44) | 60% | 25% |
| Harbor | 600 × √(cells/44) | 60% | 25% |
| Market | 6% of the province's people | 60% | 25% |

- Terrain multipliers are unchanged (for example, forest wood ×1.75 per worker).
- 25% of land capacity in farmers feeds 1.5x the land's people on plains. That leaves food for armies, but farming beyond the land gives little.
- **AI and Auto staffing:** food first, as now. The remaining workers then go in 5% chunks to whichever sector gives the most value for the next worker, counting its tier. Personality weights still apply.

## 3. Supply-driven realm prices
- **Monthly realm price index** for food, wood, stone and iron:
  `index = clamp(1.6 − 1.4 × stock / storage, 0.4, 1.6)`
  - Empty stores give 1.6, half full gives 0.9, and full gives 0.4.
  - The index moves 25% of the way to its target each month.
- **Merchant gold** (Market workers and Harbor gold) is multiplied by the realm's trade value.
  - Trade value is the production-weighted average of the four indexes, between 0.4 and 1.5.
  - A realm sitting on full warehouses earns about 40-50% of today's merchant gold. A realm that uses or sells its goods keeps full income.
- **Tax is unchanged:** it still follows the people who work, and is now limited by land.
- **The world market stays as it is.** Selling a glut there lowers it and restores merchant income, which gives the market AI a real reason to sell.
- **UI:** the realm prices and trade value appear in the economy screen, and as a tooltip on the gold figure.

## 4. Character scan fix (performance)
- **What the profile showed:** at year 34 a game day takes about 37 ms. The largest single costs are scans over every character:
  - `courtOf`, the marriage candidate search, `housesOf` and `membersOf`, about 25% of the day together.
- **No daily per-character thinking exists.** Character life (aging, marriage, death) is already monthly, so the cost is the repeated full scans.
- **Fix:** a per-day index of living characters by realm and by house.
  - Nothing about who exists, is born or dies changes, so persistence is untouched.
  - Results are re-checked against the live character, so a death on the same day is respected.
  - Target: at least 25% faster late game.

## 5. AI starts Gunpowder when qualified
- The military research slot picks Gunpowder (and later gunpowder techs) as soon as the realm meets the requirements and can pay while keeping its reserve.
  - Before, the AI waited until no other military technology was left, which never happened.
- Expected first Gunpowder around year 90-110 (800,000 points at 47-57 points a day). This is reported, not forced.

## 5b. Added after the first 50-year run
- **Upkeep budget for the AI:** a building is started only if building and troop upkeep stay within 70% of gold income. The 2% rate is unchanged.
- **Garrison fix:** paid garrison troops desert in debt and in famine, like field armies. Free building garrisons stay.

## 6. Saves
- Save version 10 becomes 11. The migration adds neutral realm prices and Land Works level 0.
- Houses levels in old saves are raised ×1.5 (max 10, capital 11). Shelter the level cap cannot hold is kept as extra shelter, so nobody becomes homeless on load.
- Old provinces above the new ceiling drift down slowly (0.07% of the excess a day, about a quarter a year), and old Houses levels are raised x1.5 so their shelter is kept, with no sudden collapse.
- The v1.0.1 fixture and all existing tests must keep passing.

## 7. Verification
- New tests:
  - land ceiling formula and Land Works;
  - job tiers;
  - price index and merchant gold;
  - character index equal to a full scan;
  - AI picks Gunpowder when qualified;
  - v10 save migration.
- One 50-year run (seed r12, Large, 40 AI) through `tools/econ-audit.mjs`. Table before and after:
  - people per province;
  - gold per day;
  - University 5 and 1,000 Swordsmen in days of income;
  - stockpiles against storage;
  - building levels;
  - ms per day.
- **Success looks like:**
  - people per province 3-4x the start at year 50;
  - gold per day at year 50 about 3x lower than 1.4.2;
  - stocks not parked at the storage cap;
  - no famine spiral;
  - wars and rebellions in the same range as 1.4.2.
- If the run looks bad, I report it rather than tune it until it passes.
