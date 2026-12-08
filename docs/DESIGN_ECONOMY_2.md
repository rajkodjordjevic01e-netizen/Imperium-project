# IMPERIUM 1.4.4: Land, Labour, Market (economy 2)

**Status:** Rajko said "Nuke old one, make new one and test against 1 100 year save. Go." on 2026-12-08. This doc is committed before the code.
**Branch:** `patch-1.4.4` from `v1.4.3`. `imperium-1.4.3.zip` is the fallback and is not touched.
**Replaces:** job slots, the 1.4.3 land ceiling, job tiers and realm prices, the housing cap, and per-head tax.
**Keeps:** armies, research, buildings outside the economy, 2% monthly gold upkeep, the character index and the Gunpowder AI rule (1.4.3).

## What the player does
- Builds, sets per-province worker sliders (Food, Wood, Stone, Iron, Trade, and the rest idle) and sets the tax rate.
- There is no trading screen and no needs management. The market and people's needs run by themselves.

## 1. Land and labour
- **Workforce:** 60% of the peasants work; nobles never do. Sliders split the workforce, and there are no job slots.
- **Output of a sector in a province:**
  `out = rate × terrain yield × C × (1 − e^(−workers / C)) × (1 + 0.08 × building level) × tech and other modifiers`
  - The first workers on a piece of land produce `rate × yield` each. Every further worker adds a little less, and output approaches `rate × yield × C`.
  - This is a smooth curve with no hard cap.

| Sector | Rate per worker per day | Terrain yield | Crowding scale C (workers) |
|---|---|---|---|
| Food (Farms) | 0.07 food | farm yield (plains 1.5, fertile 1.6, forest 0.8, desert 0.5; river ×1.5) | 2,500 × √(cells/44) × (1 + 0.10 × Farms + 0.10 × Harbor) |
| Wood (Lumber) | 0.035 wood | forest 1.75 … desert 0.25 | 1,200 × √(cells/44) |
| Stone (Quarry) | 0.028 stone | hills/mountains 1.75 | 900 × √(cells/44) |
| Iron (Mine) | 0.02 iron | mountains 1.75 | 600 × √(cells/44) |
| Trade (Market) | 0.05 gold of trade | roads or river ×1.25 | 5% of the province's people × (1 + 0.05 × Roads) |

- Each Farms, Lumber, Quarry, Mine and Market level adds +8% output.
- Farms and Harbor levels also push crowding back by 10% each.
- Harbor also cuts sea-trade fees, and Roads cut transport fees (see 3).

## 2. Food sets the size of the realm
- **Food:** everyone eats 0.02 food a day. Soldiers' food upkeep is doubled to match.
- **Starting point:** about half the workforce is needed on the land.
  - A median plains province of 5,300 people needs about 1,500 farmers for its 106 food.
  - With Farms 2, its land feeds at most about 7,300 people if half the workers farm, or 12,000 if 70% farm.
- **Growth per year:**
  `1% (births − deaths) × contentment + 3% × (food ratio − 1)` (food ratio clamped −0.5…+0.25) `+ 0.08% per Houses level`
  - The food ratio is food produced plus food bought, divided by food eaten, averaged monthly over the realm and the province.
  - Population settles where the land and the workers you send to it just feed everyone. Improving the land (Farms, Harbor, Agriculture) moves that point.
- **No ceilings:** the land ceiling, housing cap and job tiers are removed.
- **Houses** give growth speed, +0.5 happiness per level, and shelter for crowding: base shelter plus 2,500 per level.
  - Above shelter, people get unhappy (−6 at the limit, up to −20 at 150%), have fewer children (×0.7), and disease becomes more likely. This is a cost, not a cap.
- **Everyday needs are automatic:** firewood 0.002 wood, repairs 0.0005 stone and tools 0.0003 iron per person a day.
  - A realm out of firewood loses 5 happiness.
- Famine and starvation work as before.

## 3. The market runs itself
- **World price** per good: `base × (world stock target / world stock)^0.8`, between 0.1× and 4× base.
  - The target is 10 days of the whole world's use.
  - World stocks drain by 1% a day as goods are used up abroad.
  - Many sellers mean low prices; little supply means high prices.
- **Realm price:** world price × local scarcity, `(90 days of use / stock)^0.4`, between 0.6 and 1.8. It moves 10% a day toward its target, so it doesn't swing.
- **Automatic monthly trade** for each good:
  - The realm sells what is above 150 days of use, down to 120 days.
  - When stock falls below 30 days of use, it buys up to 60 days if it has the gold.
  - Use is the realm's measured consumption (people, armies, construction, recruiting), averaged over months.
  - **Fees:** 8%, minus 0.5% per level of the best Harbor and 0.3% per level of the best Roads, at least 2%.
  - **Market sale bonus:** +2% sale price per level of the best Market.
  - **Proceeds:** a sale pays the crown its tax share as export duty, and the rest goes to the merchants. A purchase is paid in full by the crown.
- **Result:** gluts are almost worthless, shortages are expensive, and goods do not pile up in storage.

## 4. Gold
- **Tax:**
  `share × value of everything the province produces at realm prices (goods + trade) × (1 + 3% per Town Hall level + tax techs) × happiness, devastation, overextension, noble share (nobles pay 2x), clergy (no tax)`
- **Shares by tax level:** Very Low 8%, Low 12%, Moderate 16%, High 20%, Very High 25%, Extortionate 32%. The happiness effects are unchanged.
- **Why income limits itself:** producing more than people use pushes world prices down, so the same goods are worth less. More people eat more, so the surplus per person falls as the land fills.
- **Building gold costs follow materials:** the base gold price is multiplied by the world material price index (wood, stone, iron against base, between 0.5 and 2). Missing materials are bought automatically at the realm price.
- **Upkeep:** buildings still cost 2% of their gold price a month, and the AI's 70% upkeep budget stays.

## 5. AI and autonomous provinces
- **Sliders:** food first, aiming for a food ratio of 1.1 across the realm (more when stores are low, at most 75%). The rest goes in 2.5% steps to the sector whose next worker is worth most at realm prices, with personality weights. 8-18% stay idle for recruits, by personality.
- **The player's Auto button** uses the same rule.
- **Buildings:** Farms when food is short, Houses when crowded, and the rest by the existing scoring with the new value of output.

## 6. Saves
- **Save version 12.** 1.x saves migrate:
  - people, buildings and stocks are kept;
  - workers are recomputed from the sliders;
  - Land Works levels are removed and refunded as wood and stone;
  - realm price and use estimates start neutral.
- A save that fails the checks after migration is refused with a clear message.

## 7. Validation
- **One 100-year run:** seed r12, Large, balanced, 40 AI.
- **Report table** at years 5, 25, 50, 75 and 100:
  - people per province;
  - gold per day;
  - University 5 in days of income;
  - stockpiles as % of storage;
  - prices;
  - ms per day;
  - realms in debt;
  - wars and rebellions;
  - Gunpowder timing.
- **Success means:**
  - purchase costs in days of income roughly flat from year 5 on;
  - no good parked above 70% of storage;
  - the AI solvent (under 15% of realms in debt).
- If it fails, I report and 1.4.3 stays the version to play.
