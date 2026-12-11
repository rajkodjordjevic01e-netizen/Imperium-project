namespace Imperium.Sim;

/// <summary>economy/realmmarket.js (1.4.4): each realm measures use, sets its own prices, trades surplus/shortage monthly.</summary>
public static class RealmMarket
{
    public static readonly string[] GOODS = { "food", "wood", "stone", "iron" };
    static double lvlOf(Province p, string b) => p.buildings?[b] ?? 0;
    public static double realmPrice(Kingdom k, string g) => k.rp != null && k.rp.Has(g) ? k.rp[g] : BASE_PRICE[g];
    public static double baseUse(Kingdom k, string g) { double pop = Or(k.stats?.pop ?? 0, 0); return g == "food" ? pop * ECO2.food : pop * Or(ECO2.needs[g], 0); }

    public static void realmMarketDaily(World state, Kingdom k, KingdomStats s, NumMap start)
    { using var __prof = Imperium.Core.Prof.S("realmMarketDaily");
        var use = k.use ??= new NumMap(); var rp = k.rp ??= new NumMap(); var end = k.resEnd ?? new NumMap();
        foreach (var g in GOODS)
        {
            double spent = end.Has(g) ? Math.Max(0, end[g] - start[g]) : 0;
            double own = g == "food" ? s.foodUse + s.armyUpkeep["food"] : s.pop * Or(ECO2.needs[g], 0) + (g == "iron" ? Or(s.armyUpkeep["iron"], 0) : 0);
            double u = own + spent;
            use[g] = !use.Has(g) || !Finite(use[g]) ? u : use[g] + (u - use[g]) / 60;
            double w = state.market?.goods?[g] is MarketGood mg ? mg.price : BASE_PRICE[g];
            double local = Clamp(JsMath.pow(level(k, g, "localDays", "local") / Math.Max(1, k.res[g]), ECO2.localElastic), ECO2.localMin, ECO2.localMax);
            double cur = rp.Has(g) && Finite(rp[g]) ? rp[g] : w;
            rp[g] = cur + (w * local - cur) * ECO2.localMove;
        }
        double eat = Math.Max(1, s.foodUse + s.armyUpkeep["food"]);
        double days = k.res["food"] / eat;
        double ratio = (s.prod["food"] + Or(k.lastFoodBought, 0) / 30) / eat * (days > 120 ? 1.05 : days < 15 ? 0.9 : 1);
        k.foodRatio = k.foodRatio is double fr && Finite(fr) ? fr + (ratio - fr) / 30 : ratio;
        k.resEnd = NumMap.Of(("food", k.res["food"]), ("wood", k.res["wood"]), ("stone", k.res["stone"]), ("iron", k.res["iron"]));
    }
    static double eco(string key) => key switch
    {
        "localDays" => ECO2.localDays, "sellAbove" => ECO2.sellAbove, "sellTo" => ECO2.sellTo, "buyBelow" => ECO2.buyBelow, "buyTo" => ECO2.buyTo,
        _ => double.NaN,
    };
    public static double level(Kingdom k, string g, string daysKey, string shareKey)
    {
        double u = Math.Max(Math.Max(Or(k.use?[g] ?? 0, 0), baseUse(k, g)), 1);
        double days = eco(daysKey);
        // 2.2 single market: a stock target ("keep N days") replaces the default buy and sell thresholds for that good
        if (k.stockDays != null && k.stockDays.Has(g) && k.stockDays[g] > 0)
        {
            double t = k.stockDays[g];
            days = daysKey switch { "buyBelow" => t, "buyTo" => t * STOCK_BUY_TO, "sellAbove" => Math.Max(days, t * STOCK_SELL_ABOVE), "sellTo" => Math.Max(eco("sellTo"), t * STOCK_SELL_TO), _ => days };
            return Math.Min(u * days, Or(k.storage, 1e9) * Math.Max(ECO2.storeShare[shareKey], daysKey.StartsWith("buy") ? 0.9 : ECO2.storeShare[shareKey]));
        }
        return Math.Min(u * days, Or(k.storage, 1e9) * ECO2.storeShare[shareKey]);
    }
    public const double STOCK_BUY_TO = 1.2, STOCK_SELL_ABOVE = 1.6, STOCK_SELL_TO = 1.3;
    public static readonly double[] STOCK_CHOICES = { 0, 30, 60, 90, 120, 180 };
    public static Res setStockTarget(World state, Kingdom k, string g, double days)
    {
        if (!GOODS.Contains(g) || days < 0 || days > 365) return Res.No("Invalid target.");
        k.stockDays ??= new NumMap(); if (days == 0) k.stockDays.Remove(g); else k.stockDays[g] = days;
        if (k.stockDays.Count == 0) k.stockDays = null;
        return Res.Ok();
    }
    /// <summary>2.2.4 AI: a realm preparing for or fighting a war keeps deep stocks of food and iron (120 days); a realm
    /// at peace with a full treasury keeps 60 days of food against famine; otherwise the market's own judgement.</summary>
    public static void aiStockTargets(World state, Kingdom k)
    {
        if (state.genVersion < 4 || k.isPlayer || k.mind == null) return;
        string pt = k.mind.plan?.type;
        bool war = k.mind.atWar || pt is "prepare" or "war";
        bool rich = k.res["gold"] > Ai.income(k) * 6;
        double food = war ? 120 : rich ? 60 : 0, iron = war ? 120 : 0;
        if ((k.stockDays?.Get("food", 0) ?? 0) != food) { setStockTarget(state, k, "food", food); Usage.aiUse(state, k, "stock_target"); }
        if ((k.stockDays?.Get("iron", 0) ?? 0) != iron) setStockTarget(state, k, "iron", iron);
    }
    public const double TRANSPORT_FEE = 0.02;
    public static double tradeFee(World state, Kingdom k)
    {
        double hb = 0, rd = 0; foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (!(p.coastal && Blockade.isBlockaded(state, p))) hb = Math.Max(hb, lvlOf(p, "harbor")); rd = Math.Max(rd, lvlOf(p, "roads")); }
        double transport = state.genVersion >= 4 ? Or(k.mods?["transport"] ?? 0, 0) * TRANSPORT_FEE : 0; // 2.2: Transportation lowers trade fees (transport capacity is gone)
        return Math.Max(ECO2.feeMin, ECO2.fee - hb * ECO2.feeHarbor - rd * ECO2.feeRoads + Or(k.mods?["marketFee"] ?? 0, 0) - transport);
    }
    static double bestMarket(World state, Kingdom k) { double m = 0; foreach (var pid in k.provinces) m = Math.Max(m, lvlOf(state.provinces[pid], "market")); return m; }
    public static TAX_LEVELSItem_T taxLevelOf(double i) => i >= 0 && i < TAX_LEVELS.Count && i == Math.Floor(i) ? TAX_LEVELS[(int)i] : null;

    public static void realmTradeMonthly(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("realmTradeMonthly");
        var mk = state.market; if (mk == null || k.use == null) return;
        double fee = tradeFee(state, k), sale = 1 + bestMarket(state, k) * ECO2.marketSale;
        double share = taxLevelOf(k.taxLevel)?.share ?? 0.16;
        var sold = new NumMap(); var bought = new NumMap(); double duty = 0, paidT = 0;
        double foodBought = 0;
        foreach (var g in GOODS)
        {
            var d = mk.goods[g]; if (d == null) continue;
            double stock = k.res[g];
            double eager = g == "food" ? Math.Max(0.7, Coin.exportEagerness(k)) : Coin.exportEagerness(k);
            double unitSale = d.price * sale * (1 - fee), canPay = Coin.merchantsCanPay(state) / Math.Max(0.001, unitSale);
            if (stock > level(k, g, "sellAbove", "sellAbove") * eager && canPay >= 1)
            {
                double q = Math.Min(stock - level(k, g, "sellTo", "sellTo") * eager, canPay);
                double paid = Coin.fromPool(state, q * unitSale), gold = paid * share;
                k.res[g] -= q; d.stock += q * (1 - Or(Coin.coinWorld(state).lastForeign, 0)); Coin.book(state, k, gold); Coin.toPeople(state, k, paid - gold); sold[g] = Round(q); duty += gold;
                if (k.ledger != null) k.ledger["trade"] = Or(k.ledger["trade"], 0) + gold;
            }
            else if (stock < level(k, g, "buyBelow", "buyBelow"))
            {
                double q = Math.Min(level(k, g, "buyTo", "buyTo") - stock, d.stock * 0.1);
                double unit = d.price * (1 + fee);
                double budget = Math.Max(0, k.res["gold"]) * (g == "food" ? 0.6 : 0.25);
                q = Math.Min(Math.Min(q, budget / Math.Max(0.01, unit)), Math.Max(0, k.storage - stock));
                if (q >= 1)
                {
                    double cost = q * unit; Coin.book(state, k, -cost); Coin.toPool(state, cost); k.res[g] += q; d.stock -= q; bought[g] = Round(q); paidT += cost;
                    if (g == "food") foodBought = q;
                    if (k.ledger != null) k.ledger["imports"] = Or(k.ledger["imports"], 0) + cost;
                    if (k.resEnd != null) k.resEnd[g] = k.resEnd.Get(g, stock) + q;
                }
            }
            if (k.resEnd != null && sold[g] != 0) k.resEnd[g] = k.res[g];
        }
        Coin.importsMonthly(state, k);
        k.lastFoodBought = foodBought;
        k.lastTrade = new KingdomsLastTrade { sold = sold, bought = bought, duty = Round(duty), paid = Round(paidT), fee = Round(fee * 1000) / 1000 };
    }
    public static double materialIndex(World state)
    {
        var mk = state.market; if (mk == null) return 1;
        double v = 0; foreach (var g in new[] { "wood", "stone", "iron" }) v += (mk.goods[g]?.price ?? BASE_PRICE[g]) / BASE_PRICE[g];
        return Clamp(v / 3, ECO2.matIndexMin, ECO2.matIndexMax);
    }
}
public sealed partial class Kingdom
{
    /// <summary>2.2: the realm market's stock targets ("keep N days of this good"), set by the player.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public NumMap stockDays;
}
