# IMPERIUM 1.4.3 release report: structural economy rework

**Deliverable:** `imperium-1.4.3.zip` (git tag `v1.4.3`, branch `patch-1.4.3`).
- Saves from 1.0 to 1.4.2 load (save version 11).
- `imperium-1.4.2.zip` is unchanged.

**Design:** `docs/DESIGN_1_4_3_ECONOMY.md`, committed before any code. Decisions are D-095 to D-103.

## What changed
- **Land feeds people.** Each province has a land capacity set by terrain fertility, size, river, coast and capital.
  - Population stops near the lower of land and shelter.
  - Houses give 2,500 shelter per level, down from 3,750.
- **Land Works** is a new building with 5 levels. It is called Forest Clearing, Irrigation, Drainage or Terraces depending on terrain.
  - Each level adds +10% land. Agriculture adds +3% land per level.
- **Steady growth.** Growth slows smoothly as a province fills. The Farms/Houses growth bonus is 0.05% a month per level (was 0.3%), and settlers are halved.
- **Job tiers.** Each sector has a number of good jobs per province. The next as many give 60% output, and the rest 25%.
  - Auto and AI staffing put each worker where the next one is worth most.
- **Realm prices.** Full stores make goods cheap, from 1.6 when empty to 0.4 when full.
  - Merchant gold follows the realm's trade value.
  - This is shown in Realm > Economy, and the province panel shows the ceiling and good jobs.
- **AI:**
  - builds Land Works when the land is full;
  - stops overbuilding Houses and job slots that would yield little;
  - keeps building and troop upkeep within 70% of its income;
  - starts Gunpowder as soon as it qualifies.
- **Fixes:**
  - Unpaid or hungry paid garrisons now desert, as field armies do. Before, ruined one-province realms kept 20,000-man garrisons and sank to -2 million gold.
  - The building upkeep label said 1% and now says 2%.
- **Performance:** characters and noble houses are indexed once a day instead of being scanned on every call.

## 50-year run: 1.4.2 vs 1.4.3
- **Settings:** seed r12, Large, balanced, 40 AI, observer. Each figure is the median realm.
- **Data:** `docs/sim-results/1.4.3/`.

| | Year 10 | Year 30 | Year 50 |
|---|---|---|---|
| People per province (start 5,300) | 22,300 → **10,000** | 40,200 → **14,000** | 47,100 → **14,700** |
| Gold per day | 765 → **381** | 1,908 → **960** | 2,595 → **799** |
| University 5, days of income (start 122) | 12 → **24** | 4.8 → **9.4** | 3.4 → **11** |
| 1,000 Swordsmen, days of income (start 196) | 20 → **39** | 7.9 → **16** | 5.8 → **19** |
| Building levels per province | 49 → **48** | 100 → **61** | 129 → **74** |
| Wood stock / storage | 61% → **71%** | 83% → **67%** | 77% → **83%** |
| Treasury, months of income | 0.9 → **0.7** | 0.8 → **2.1** | 2.3 → **3.4** |
| Speed, ms per game day | 12 → **10** | 28 → **18** | 43 → **22** |

**Whole world at year 50 (1.4.2 → 1.4.3):**
- Health:
  - population 20.0M → 6.7M;
  - 0 invariant flags;
  - save/load identical;
  - no character created from nothing;
  - average 26 → **15 ms per day**, slowest day 331 → 65 ms.
- Wars and unrest:
  - wars 158 → 168;
  - rebellions 105 → 116;
  - realms alive 59 → 47.
- Happiness and stability:
  - median happiness 75 → 54;
  - stability 66 → 61;
  - 26 of 47 realms tax Very High (see below).
- Research:
  - tech-tree share for the leader 68% → 61%, median 55% → 53%;
  - nobody has started Gunpowder;
  - no realm meets its requirements at year 50 (1.4.2: five did).

## Verified
- **Population:** about 2.8x the start at year 50 and still rising slowly, against a target of 3-4x over 30-50 years.
  - Provinces are about 84% of their land at year 50. Before the rework they were 9x the start.
- **Gold:** gold per day is 3.2x lower at year 50. A purchase costs 3-3.5x more days of income than in 1.4.2.
- **Build-out:** the median province has 74 building levels at year 50 instead of 129.
- **Food:** no famine among living realms at year 50 (1.4.2: 7).
- **Debt and speed:**
  - Realms in debt: 7 of 47.
  - The late game is about twice as fast.
- **Tests:** 184 tests pass, 10 of them new.
  - They cover the land formula, Land Works, job tiers, prices and merchant gold, the people-above-land rule, the character index against a full scan, the Gunpowder AI, the v10 to v11 migration, garrison desertion and the upkeep budget.
- **Browser smoke test:** passes with 0 errors.
- **Old save:** a 1.4.2 year-34 save loads. Its provinces, which were far above their new land, shrink about 11% in the first year and keep easing down, with no collapse.

## Not solved, or new
- **Materials still pile up.** Wood, stone and food sit at about 83% of storage at year 50, so realm prices stay low.
  - Production still exceeds what buildings and armies use.
  - Fixing this needs more uses for materials (for example the planned supply wagons, fortification upkeep or wonders), or less production per worker. Your call.
- **Happiness 54.** With less gold, AI realms raise taxes and keep them at Very High while people stay content. That is the AI trading happiness for gold, not something forced, so I left it.
- **Gunpowder later.** Smaller economies reach the requirements later. Nobody qualifies by year 50, so the first Gunpowder will probably come after year 100, not around it.
  - A 100-year run would confirm this. I did not run one, per the one-run rule.
- **Upkeep is tight.** Median building plus troop upkeep is 80% of income at year 50. The 70% budget gates new buildings, but income falls in wars.
- **Fewer vassals and alliances:** 3 vassals instead of 19, and 58 alliances instead of 113, with fewer realms alive.

## How to run
Unzip, then run `node tools/serve.js 8080` and open http://localhost:8080. Tests: `npm test`. Economy audit: `node tools/econ-audit.mjs out.json 50`.
