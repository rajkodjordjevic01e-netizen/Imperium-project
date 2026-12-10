namespace Imperium.Sim;

/// <summary>economy/monthly.js (1.1): Arsenal powder explosions, restless nobles in a long peace.</summary>
public static class Monthly
{
    static double lv(Province p, string b) => p.buildings?[b] ?? 0;
    public const double restlessAfterYears = 8, maxPenalty = 10;
    public static void economyMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("economyMonthly");
        foreach (var k in state.kingdoms)
        {
            if (!k.alive) continue;
            if (Wars.atWar(state, k.id)) k.lastWarDay = state.day;
            if (k.lastWarDay == null) k.lastWarDay = state.day;
            foreach (var pid in k.provinces)
            {
                var p = state.provinces[pid]; double L = lv(p, "arsenal"); if (L == 0 || double.IsNaN(L)) continue;
                double chance = ARSENAL["explodeChance"] * L * (lv(p, "fortress") != 0 ? 0.5 : 1);
                if (!rng.Chance(chance)) continue;
                p.buildings["arsenal"] = L - 1; if (p.buildings["arsenal"] == 0) p.buildings.Remove("arsenal");
                double dead = Round(Math.Min(p.pop * 0.02, 150 + 60 * L));
                p.pop = Math.Max(50, p.pop - dead);
                if (p.nobles > p.pop) p.nobles = p.pop;
                p.happiness = Math.Max(0, p.happiness - 5);
                string msg = $"The powder magazine of the Arsenal in {p.name} exploded: {Str(dead)} people died and the Arsenal fell to level {Str(L - 1)}.";
                if (k.isPlayer) History.notify(state, msg, "bad", "construction", NumMap.Of(("pid", p.id)));
                History.chronicle(state, "disaster", msg, new[] { k.id }, 1);
            }
        }
    }
    public static double restlessness(World state, Kingdom k)
    {
        double years = (state.day - (k.lastWarDay ?? state.day)) / DPY;
        return Math.Min(maxPenalty, Math.Max(0, years - restlessAfterYears) * 1.5);
    }
}
