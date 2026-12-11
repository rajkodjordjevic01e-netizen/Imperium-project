namespace Imperium.Sim;

/// <summary>economy/market.js: the world market (finite merchant stock per good, price curve, transport capacity).</summary>
public static class Market
{
    public static readonly NumMap basePrice = NumMap.Of(("food", 0.5), ("wood", 0.7), ("stone", 0.9), ("iron", 1.4));
    public const double elasticity = 0.8, regen = 0.01, baseFee = 0.08, minPrice = 0.1, maxPrice = 4.0, transportBase = 3000, transportPerMarket = 1200;

    public static MarketState initMarket(World state)
    {
        var goods = new OMap<MarketGood>();
        foreach (var g in TRADE_GOODS) goods[g] = new MarketGood { price = basePrice[g], stock = 0, eq = 0, hist = new List<double>() };
        var mk = new MarketState { goods = goods, volume = 0 };
        foreach (var g in TRADE_GOODS) { goods[g].eq = 60000; goods[g].stock = 60000; }
        return mk;
    }
    public static double priceFor(MarketState mk, string g, double? stockOpt = null)
    {
        var d = mk.goods[g]; double stock = stockOpt ?? d.stock;
        return Clamp(basePrice[g] * JsMath.pow(d.eq / Math.Max(1, stock), elasticity), basePrice[g] * minPrice, basePrice[g] * maxPrice);
    }
    public static double fee(World state, Kingdom k)
    {
        double best = 0; foreach (var pid in k.provinces) best = Math.Max(best, Economy.effLvl(state.provinces[pid], "market"));
        return Clamp(baseFee - best * 0.003 + Or(k.mods["marketFee"], 0), 0.02, 0.2);
    }
    public static double transportCap(World state, Kingdom k)
    {
        double m = 0, w = 0; foreach (var pid in k.provinces) { var p = state.provinces[pid]; m += Economy.effLvl(p, "market"); w += Or(p.workers?["market"] ?? 0, 0); }
        return Round((transportBase + m * transportPerMarket + w / 100 * 10) * (1 + Or(k.mods["transport"], 0)));
    }
    public readonly record struct Quote(double gold, double fee, double avg);
    public static Quote quote(World state, Kingdom k, string g, double qty)
    {
        var mk = state.market; double stock = mk.goods[g].stock; double total = 0;
        const int steps = 20; double chunk = qty / steps;
        for (int i = 0; i < steps; i++) { double p = priceFor(mk, g, stock - chunk / 2); total += p * chunk; stock -= chunk; }
        double f = fee(state, k);
        return qty > 0 ? new Quote(Math.Ceiling(total * (1 + f)), f, total / qty) : new Quote(Math.Floor(-total * (1 - f)), f, total / qty);
    }
    public sealed class TradeResult { public bool ok; public string msg; public double gold, qty, lost; }
    public const double EMERGENCY_PREMIUM = 1.25;
    public static TradeResult trade(World state, Kingdom k, string g, double qty, Rng rng)
    {
        if (!TRADE_GOODS.Contains(g) || qty == 0 || double.IsNaN(qty)) return new TradeResult { ok = false, msg = "Invalid trade." };
        qty = Round(qty);
        var mk = state.market; var d = mk.goods[g];
        bool v4 = state.genVersion >= 4; // 2.2 single market: manual trade is an emergency purchase at +25%, no transport cap, no manual selling
        if (v4 && qty < 0) return new TradeResult { ok = false, msg = "Goods are sold through your realm market: set a stock target instead." };
        double used = Or(k.marketTrades["buy"], 0) + Or(k.marketTrades["sell"], 0);
        double cap = transportCap(state, k);
        if (!v4 && used + Math.Abs(qty) > cap) return new TradeResult { ok = false, msg = $"Transport capacity exceeded ({Str(Round(cap - used))} of {Str(cap)} left this month). Build markets or research Transportation." };
        if (qty > 0)
        {
            if (qty > d.stock * 0.5) return new TradeResult { ok = false, msg = "The market does not have that much stock." };
            var q = quote(state, k, g, qty);
            if (v4) q = new Quote(Math.Ceiling(q.gold * EMERGENCY_PREMIUM), q.fee, q.avg * EMERGENCY_PREMIUM);
            if (k.res["gold"] < q.gold) return new TradeResult { ok = false, msg = $"Not enough gold (need {Str(q.gold)})." };
            if (k.res[g] + qty > k.storage) return new TradeResult { ok = false, msg = "Not enough storage space." };
            Coin.book(state, k, -q.gold); Coin.toPool(state, q.gold); d.stock -= qty;
            double got = qty, lost = 0;
            if (Wars.atWar(state, k.id) && rng != null && rng.Chance(0.15)) { lost = Round(qty * rng.Float(0.2, 0.5)); got -= lost; }
            k.res[g] += got; k.marketTrades["buy"] += qty; mk.volume += q.gold;
            if (v4) History.bump(state, "market.emergencyBuys", 1, k);
            d.price = priceFor(mk, g);
            return new TradeResult { ok = true, gold = q.gold, qty = got, lost = lost, msg = lost != 0 ? $"Bought {Str(qty)} {g} for {Str(q.gold)} gold, but raiders seized {Str(lost)} on the road." : $"Bought {Str(qty)} {g} for {Str(q.gold)} gold." };
        }
        else
        {
            double n = -qty;
            if (k.res[g] < n) return new TradeResult { ok = false, msg = $"Not enough {g}." };
            var q = quote(state, k, g, qty);
            k.res[g] -= n; d.stock += n; Coin.book(state, k, Coin.fromPool(state, q.gold, true)); d.stock -= n * Or(state.coin?.lastForeign ?? 0, 0); k.marketTrades["sell"] += n; mk.volume += q.gold;
            d.price = priceFor(mk, g);
            return new TradeResult { ok = true, gold = q.gold, qty = n, msg = $"Sold {Str(n)} {g} for {Str(q.gold)} gold." };
        }
    }

    public static void marketTick(World state)
    {
        var mk = state.market;
        bool ms = isMonthStart(state.day);
        if (ms)
        {
            var use = NumMap.Of(("food", 0), ("wood", 0), ("stone", 0), ("iron", 0));
            foreach (var k in state.kingdoms) if (k.alive && k.use != null) foreach (var g in TRADE_GOODS) use[g] += Or(k.use[g], 0);
            foreach (var g in TRADE_GOODS) { var d = mk.goods[g]; d.eq = Math.Max(2000, use[g] * ECO2.worldDays); if (!mk.eco2) d.stock = d.eq; }
            mk.eco2 = true;
            foreach (var k in state.kingdoms) k.marketTrades = NumMap.Of(("buy", 0), ("sell", 0));
            double wp = 0; foreach (var k in state.kingdoms) wp += k.alive ? Or(k.stats?.pop ?? 0, 0) : 0; mk.worldPop = wp;
            foreach (var g in TRADE_GOODS) { var d = mk.goods[g]; d.hist.Add(Round(d.price * 1000) / 1000); if (d.hist.Count > 60) d.hist.RemoveAt(0); }
            double mi = RealmMarket.materialIndex(state); foreach (var k in state.kingdoms) k.matIndex = mi;
        }
        double abroad = 0; foreach (var g in TRADE_GOODS) { var d = mk.goods[g]; abroad += d.stock * ECO2.worldDrain * d.price; }
        double paid = Coin.poolDaily(state, abroad, ms);
        foreach (var g in TRADE_GOODS)
        {
            var d = mk.goods[g];
            d.stock = Math.Max(1, d.stock * (1 - ECO2.worldDrain * Math.Max(paid, Clamp(d.stock / Math.Max(1, d.eq) - 1, 0, 1))));
            d.price += (priceFor(mk, g) - d.price) * ECO2.worldMove;
        }
    }
}
