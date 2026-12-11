namespace Imperium.Sim;

/// <summary>
/// 2.2.5 (Rajko): fleets get a hard cap like armies. A realm may keep 1 fleet plus 1 per 3 levels of its best harbour
/// (max 4), each of at most 10 ships plus 2 per level of its best harbour (max 30). The newest fleets beyond the count
/// cap, and the ships beyond the size cap, break up while at sea: all of them are gone after 30 days at sea. A fleet in
/// one of its own harbours loses nothing. Troops on board drown when the ships left cannot carry them.
/// The realm cannot order more ships than its fleets may hold. New games only (genVersion 4+).
/// </summary>
public static partial class Fleets
{
    public const double FLEET_BASE_COUNT = 1, FLEET_HARBOUR_PER = 3, FLEET_BASE_SIZE = 10, FLEET_SIZE_PER = 2, FLEET_MELT_DAYS = 30;
    public static bool capsOn(World s) => s.genVersion >= 4;
    public static double bestHarbour(World s, Kingdom k) { double b = 0; foreach (var pid in k.provinces) b = Math.Max(b, Economy.lvl(s.provinces[pid], "harbor")); return b; }
    public static (double count, double size) fleetCaps(World s, Kingdom k)
    {
        double h = bestHarbour(s, k);
        return (FLEET_BASE_COUNT + Math.Floor(h / FLEET_HARBOUR_PER), FLEET_BASE_SIZE + FLEET_SIZE_PER * h);
    }
    /// <summary>Ships the realm has afloat plus in its shipyards.</summary>
    public static double shipsOwned(World s, Kingdom k)
    {
        double n = 0; foreach (var f in fleetsOf(s, k.id)) n += shipCount(f);
        foreach (var pid in k.provinces) { var q = s.provinces[pid].shipQueue; if (q != null) foreach (var e in q) n += e.count; }
        return n;
    }
    public static double shipRoom(World s, Kingdom k) { var c = fleetCaps(s, k); return Math.Max(0, c.count * c.size - shipsOwned(s, k)); }
    public static bool inOwnPort(World s, Fleet f) { var p = s.provinces[f.loc]; return f.path.Count == 0 && p.owner == f.owner && p.controller == f.owner && Economy.lvl(p, "harbor") > 0; }

    /// <summary>Daily: ships over a cap break up at sea, all within 30 days at sea.</summary>
    public static void overCapTick(World s)
    {
        if (!capsOn(s) || s.fleets == null) return;
        foreach (var k in s.kingdoms)
        {
            if (k == null || !k.alive || k.id < 0) continue;
            var fl = fleetsOf(s, k.id); if (fl.Count == 0) continue;
            var caps = fleetCaps(s, k);
            fl.Sort((a, b) => a.id.CompareTo(b.id));
            for (int i = 0; i < fl.Count; i++)
            {
                var f = fl[i];
                double n = shipCount(f), excess = i >= caps.count ? n : Math.Max(0, n - caps.size);
                if (excess <= 0) { f.overCapSeaDays = null; continue; }
                if (inOwnPort(s, f)) continue;
                int d = (f.overCapSeaDays ?? 0) + 1; f.overCapSeaDays = d;
                double take = d >= FLEET_MELT_DAYS ? excess : Math.Min(excess, Math.Ceiling(excess / (FLEET_MELT_DAYS - d + 1)));
                for (double t = take; t > 0;)
                {   // the most numerous type goes first (heavy before lighter on a tie)
                    string pick = null; double most = 0;
                    foreach (var ty in new[] { "heavy", "medium", "light" }) if (Or(f.ships[ty], 0) > most) { most = f.ships[ty]; pick = ty; }
                    if (pick == null) break;
                    double x = Math.Min(t, most); f.ships[pick] = most - x; t -= x;
                }
                History.bump(s, "naval.overCapLost", take, k);
                double dr = drown(s, f); if (dr > 0) History.bump(s, "naval.drowned", dr, k);
                if (shipCount(f) <= 0) { sinkFleet(s, f); History.bump(s, "naval.overCapSunk", 1, k); }
                else if (k.isPlayer && s.day % 30 == 0) History.notify(s, $"{f.name} is breaking up at sea: your realm may keep {Str(caps.count)} fleets of up to {Str(caps.size)} ships. Return to port, merge or disband.", "bad", "military");
            }
        }
    }
}
public sealed partial class Fleet
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public int? overCapSeaDays;
}
