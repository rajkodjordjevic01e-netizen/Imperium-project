namespace Imperium.Sim;

/// <summary>
/// 2.2 event reconnects (mechanics audit, item 8), for worlds from map generator 2: events act on today's systems.
/// Famine grain comes from the world market at a 25% premium; Gold Discovered enriches a silver deposit (the only source
/// of new coin); selling crown lands hands a real crown land to the nobles; hunting bandits clears devastation and
/// unrest; promising peace makes the AI readier to accept peace for a year.
/// </summary>
public static class EventFix
{
    public const double GRAIN_PREMIUM = 1.25, PEACE_PROMISE_DAYS = 365;
    public static void buyGrain(World s, Kingdom k)
    {
        History.bump(s, "event.fix.buyGrain", 1, k); // journal only
        double want = Round(k.stats.foodUse * 20);
        var d = s.market?.goods?["food"]; if (d == null) return;
        double qty = Math.Min(want, Math.Max(0, d.stock * 0.5)); if (qty <= 0) return;
        double gold = Math.Ceiling(Market.priceFor(s.market, "food") * qty * GRAIN_PREMIUM);
        Coin.book(s, k, -gold); Coin.toPool(s, gold); d.stock -= qty; k.res["food"] += qty; d.price = Market.priceFor(s.market, "food");
    }
    public static void silverVein(World s, Kingdom k, double share, Rng r)
    {
        History.bump(s, "event.fix.silverVein", 1, k); // journal only
        var hills = k.provinces.Select(pid => s.provinces[pid]).Where(p => p.terrain == "mountains" || p.terrain == "hills").OrderBy(p => Coin.silverOf(s, p)).ThenBy(p => p.id).ToList();
        if (hills.Count == 0) return;
        var p = hills[0];
        p.silver = Math.Min(2.5, Coin.silverOf(s, p) + COIN.richness[1] * share);
        History.chronicle(s, "economy", $"Silver was struck in {p.name} ({k.name}).", new[] { k.id }, 1);
    }
    public static bool sellCrownLand(World s, Kingdom k)
    {
        History.bump(s, "event.fix.sellCrownLand", 1, k); // journal only
        var lands = Crown.crownLands(s, k); if (lands.Count == 0) return false;
        var p = lands.OrderBy(x => x.pop).ThenBy(x => x.id).First();
        p.direct = false; k.modsDirty = true; k.res["gold"] += 1000;
        History.activity(s, k.id, $"Sold the crown land of {p.name} to the nobles.", "Debt crisis");
        return true;
    }
    public static void huntBandits(World s, Kingdom k)
    {
        History.bump(s, "event.fix.huntBandits", 1, k); // journal only
        var p = k.provinces.Select(pid => s.provinces[pid]).Where(x => x.garrison.Sum() < 50 && x.happiness < 50).OrderBy(x => x.happiness).ThenBy(x => x.id).FirstOrDefault();
        if (p == null) return;
        p.devastation = Math.Max(0, p.devastation - 0.2); p.unrest = Math.Max(0, p.unrest - 20);
    }
    public static bool promised(World s, Kingdom k) => k.promisedPeace is double d && s.day - d < PEACE_PROMISE_DAYS;
}
public sealed partial class Kingdom
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public double? promisedPeace;
}
