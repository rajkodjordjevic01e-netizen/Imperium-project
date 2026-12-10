namespace Imperium.Sim;

/// <summary>territory/autonomy.js (1.4.2): every province but the capital and crown lands is run by its manager by policy.</summary>
public static class Autonomy
{
    public const double INVEST_DEFAULT = 0.5, INVEST_MAX = 2;
    const double MANAGER_UPKEEP_SHARE = 0.7;
    static bool upkeepRoom(Kingdom k, double levelGold)
    {
        double gross = Or(k.stats?.prod?["gold"] ?? 0, 0) * 30 + Or(k.lastTradeIncome, 0);
        double upkeep = (Or(k.stats?.armyUpkeep?["gold"] ?? 0, 0) + Or(k.stats?.maintenance ?? 0, 0)) * 30;
        return upkeep + levelGold * 0.02 <= gross * MANAGER_UPKEEP_SHARE;
    }
    public static readonly NumMap VALUE = NumMap.Of(("gold", 1), ("wood", 0.7), ("stone", 0.9), ("iron", 1.4), ("food", 0.5));
    static readonly string[] GENERAL = { "houses", "farm", "market", "roads", "town_hall", "warehouse", "temple", "fortress" };
    const int MAX_QUEUE = 2;
    public static bool isAutonomous(Kingdom k, Province p) => k != null && p.owner == k.id && p.id != k.capital && !p.direct;
    public static double investOf(Province p) => p.invest ?? INVEST_DEFAULT;
    public static double provinceGoldMonth(Province p) => Math.Max(0, Or(p.stats?.prod?["gold"] ?? 0, 0) * 30);
    public static double investGold(Province p) => Round(provinceGoldMonth(p) * investOf(p));
    public static (bool ok, string reason) setInvest(World state, Kingdom k, Province p, double share)
    {
        if (!isAutonomous(k, p) || !(share >= 0 && share <= INVEST_MAX)) return (false, "Invalid investment.");
        p.invest = Round(share * 20) / 20; return (true, null);
    }
    public static string managedReason(World state, Province p) => (p.baron != null && state.houses?[p.baron] != null ? $"{state.houses[p.baron].name} runs this province" : "A crown governor runs this province") + "; set its policy (focus, investment, tax) instead.";
    static double goldValue(NumMap cost) { double v = 0; foreach (var kv in cost) v += Or(kv.Value, 0) * VALUE.Get(kv.Key, 1); return Round(v); }
    public static void managerBuild(World state, Kingdom k, Province p)
    {
        if (p.queue.Count >= MAX_QUEUE || p.controller != k.id) return;
        var focus = (FOCUS[p.focus] ?? FOCUS["economy"]).builds;
        var h = p.baron != null ? state.houses?[p.baron] : null;
        var list = new List<string>(focus); foreach (var b in GENERAL) if (!focus.Contains(b)) list.Add(b);
        if (h?.specialty == "mercantile" && !list.Contains("market")) list.Insert(0, "market");
        bool crowded = p.stats != null && p.stats.housing != 0 && p.pop > p.stats.housing * 0.9;
        string bestB = null; Construction.Check bestC = null; double bestV = 0, bestScore = 0;
        for (int i = 0; i < list.Count; i++)
        {
            var b = list[i];
            var c = Construction.canBuild(state, k, p, b);
            if (!c.ok) { var rs = c.reason ?? ""; if (!(rs.Contains("Not enough resources") || rs.Contains("debt"))) continue; }
            if (c.cost == null) continue;
            bool inFocus = focus.Contains(b);
            double qn = 0; foreach (var q in p.queue) if (q.b == b) qn++;
            double score = Or(p.buildings[b], 0) + qn * 2 + i * 0.4 - (inFocus ? 2 : 0) - (b == "houses" && crowded ? 6 : 0);
            if (bestB == null || score < bestScore) { bestB = b; bestC = c; bestV = goldValue(c.cost); bestScore = score; }
        }
        if (bestB == null || Or(p.purse, 0) < bestV) return;
        if (!upkeepRoom(k, Or(bestC.cost["gold"], 0))) return;
        p.purse -= bestV; Coin.toPeople(state, k, bestV);
        p.queue.Add(new ProvincesQueue { b = bestB, level = bestC.level, days = bestC.days, left = bestC.days, cost = new NumMap(), baron = bestV });
    }
    public static void autonomyMonthly(World state)
    { using var __prof = Imperium.Core.Prof.S("autonomyMonthly");
        foreach (var k in state.kingdoms)
        {
            if (!k.alive || k.tribal) continue;
            foreach (var pid in k.provinces)
            {
                var p = state.provinces[pid]; if (!isAutonomous(k, p) || p.controller != k.id) continue;
                double pay = Math.Min(investGold(p), Math.Max(0, Math.Floor(k.res["gold"])));
                if (pay > 0) { Coin.book(state, k, -pay); p.purse = Or(p.purse, 0) + pay; var led = k.ledger ??= NumMap.Of(("income", 0), ("troops", 0), ("buildings", 0), ("corruption", 0), ("ironBuy", 0)); led["invest"] = Or(led["invest"], 0) + pay; }
                for (int i = 0; i < MAX_QUEUE; i++) { int n = p.queue.Count; managerBuild(state, k, p); if (p.queue.Count == n) break; }
            }
        }
    }
}
