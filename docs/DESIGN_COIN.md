# 1.4.5.3 "Money from silver": design note

Rajko, 2026-12-08: "implement third". Gold is no longer printed each day. Coin enters the world only from silver mines and
outside trade, and it circulates. Options 1 (tax volume at long-run prices) and 2 (merchants earn only from goods traded)
were not chosen and are not in this patch. Code: `src/economy/coin.js`, constants `COIN` in `src/data/balance.js`.
Decisions D-126 to D-141 in `DECISION_LOG.md`.

## Who holds coin

| Holder | Where | Notes |
|---|---|---|
| The crown | `k.res.gold` above zero | A treasury below zero is unpaid bills, not coin |
| Province funds | `p.purse` | Paid in by the crown, spent by managers on builders |
| The people | `k.coin` | Peasants, nobles, merchants, artisans of a realm |
| Federation vaults | `f.vault.gold` | |
| World market merchants | `state.coin.pool` | They buy realms' surplus and sell to realms in need |
| Distant lands | `state.coin.abroad` | Outside the world; not counted in world coin |

World coin = crowns + funds + people + vaults + merchants. The books (`expectedCoin`) must match it at all times:
start + minted + paid in from abroad − carried abroad − worn + created. The journal checks this every year.

## How coin moves

| Flow | Rule |
|---|---|
| Taxes | The 1.4.5.2 tax formula × the **coin factor** c = people's coin × velocity ÷ (30 × output value). Velocity 0.25: c = 1 when the people hold four months of output in coin. Taxes are taken out of the people's coin; they can never take more than the people hold. Because c divides by output value, a price rise no longer raises taxes: the crown gets a share of the coin in circulation, not of scarcity prices. |
| Spending at home | Everything the crown pays inside the realm (troop and building upkeep, construction, recruiting, research, festivals, court, gifts to houses, corruption) goes back to the people. Done by daily book-keeping: known flows are booked; any other change in the treasury is spending at home (to the people) or income raised from them. |
| Debt | Spending below zero pays nobody (unpaid bills). Taxes collected while in debt go back to the creditors until the debt is paid. A crown in debt can never create coin. A fallen realm's debts die with it. |
| Silver | Provinces with a silver deposit (fixed by the world seed): mountains 40%, hills 25%, tundra 6%, taiga 5%, desert 4%, forest and steppe 3%, plains and fertile 2%; richness 0.5-1.5. The province's miners dig 0.04 × richness × C × (1 − e^(−miners/C)) coin a day (same crowding C as the Iron Mine, +8% per Mine level, Mining tech and the province's production modifiers apply). The crown takes the royal fifth (20%); the rest is the miners' pay. |
| World market | Realms buying pay the merchants. Realms selling are paid by the merchants out of their coin, then out of the coin of distant buyers. Goods bought with foreign coin leave the world. Merchants carry 1% of their coin home each month. |
| Distant lands | They take goods from the world market (the old 1%-a-day drain) as far as their purse pays at the world price. Stock above the world market's norm is carried off or spoils without payment: the drain rises from the paid share to the full 1% a day as the stock goes from the norm to twice the norm. Without this the world stock grew without end and every price sat at its floor (try 12). Their purse starts at 10% of the world's coin, grows by 6% of the world's starting coin a year (their own silver), and receives every coin our realms spend abroad. |
| Wares from the merchants | Each month the people spend 3% of their coin (times c, at most 1) on everyday wares the world merchants bring (salt, cloth, spice). The coin goes to the merchants, who use it to buy the realms' surplus. Without this flow the merchants' purse ran dry within three years and the world market froze: no one could sell, the world stock shrank and every price sat at its cap (calibration tries 9-11). |
| Merchants' spending | Each month the merchants spend 2% of their purse among the realms (lodging, wages, tolls), shared by output value, so their purse cannot pile up. |
| Foreign wares | People holding more coin than usual (c > 1) spend 10% a month of the excess on foreign wares; the coin leaves the world. This is how silver spreads from the mines to every realm that sells goods. |
| Exports when coin is scarce | Goods are cheap where coin is scarce, so merchants buy them sooner: the realm's sell thresholds are multiplied by max(0.4, c) (food at least 0.7). |
| Wear | 0.5% a year of the people's coin is worn, lost or buried. |
| Conquest | A province takes its share (by population) of its old realm's coin and its fund to the new owner; conquest loot comes out of that coin. A fallen realm's coin passes to the realm that ended it. |

## Prices and wages

Each realm has a **price level** P: the realm's money (people's coin + half the crown's treasury + province funds) per
unit of real output (base prices), against the world's start. Half the treasury counts: coin in the crown's chest still
bids up wages when it is spent, but less than coin in the people's hands (with all of it counted, crowns ended up too
poor and realms splintered; with none, crowns hoarded 40 months of income). Wages and prices are sticky: P closes 1/90
of the gap a day (about a season). Building gold prices, building upkeep, the gold upkeep of
troops, garrisons and ships, recruiting gold and research gold are multiplied by P. So in a realm short of coin, soldiers and builders end
up cheaper; in a realm flooded with silver everything costs more (a price revolution). Event costs stay fixed. P has a numeric floor of 0.05 so a realm with no coin at all keeps finite prices.

## AI

- Treasurer: a treasury above 12 months of upkeep in peace lowers the tax ceiling one step (to Low) until it is spent
  down, because idle coin in the treasury is coin the people cannot be taxed on.
- Province funds: the AI pays nothing more into a fund that already holds two months of the province's income.
- Work plan and Steward: a silver vein makes mine work worth more (the coin per miner is added to the iron value; the
  Steward values it at 1 ÷ coin factor, so silver counts more where coin is scarce).

## Saves

Save version 14. On the first day after loading an older save the people get six months of output value in coin (coin
factor 1.5, so taxes start a little above their old level and settle as coin spreads); silver deposits are read from the world seed; the merchants get 5% of the people's
coin. Nothing else changes.

## Not changed

Goods production, food, population growth, building effects and the world price formula are as in 1.4.5.2. One
unrelated fix: the AI's developer-mode alternatives are no longer kept in the saved decision log (developer mode changed
the save; a test caught it).
