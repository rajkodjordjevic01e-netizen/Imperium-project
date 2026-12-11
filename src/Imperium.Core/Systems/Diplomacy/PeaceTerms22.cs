using System.Runtime.CompilerServices;
namespace Imperium.Sim;

/// <summary>
/// 2.2 peace-table terms that cut the loser's ties (Rajko 2026-12-11): stop protecting a city state (15; the scale there
/// resets and the loser may not protect it again for 10 years), stop trade with a realm (10; embargo for 10 years), end a
/// defensive pact or non-aggression pact (10), end a guarantee (10) and end military access (5), each with a 10-year ban
/// on signing it again. The existing terms stay (break alliance 15, leave federation/coalition 20, release vassal 25).
/// </summary>
public static class PeaceTies
{
    public const double BAN_YEARS = 10;
    public static readonly Dictionary<string, string[]> TREATY = new()
    {
        ["stop_trade"] = new[] { "trade" }, ["end_pact"] = new[] { "defensive_pact", "nap" }, ["end_guarantee"] = new[] { "guarantee" }, ["end_access"] = new[] { "military_access" },
    };
    public static readonly string[] ALL = { "stop_protection", "stop_trade", "end_pact", "end_guarantee", "end_access" };
    public static bool isTie(string t) => t == "stop_protection" || TREATY.ContainsKey(t);

    [ModuleInitializer]
    internal static void Register()
    {
        PEACE_CLAUSES["stop_protection"] = NumMap.Of(("base", 15.0));
        PEACE_CLAUSES["stop_trade"] = NumMap.Of(("base", 10.0));
        PEACE_CLAUSES["end_pact"] = NumMap.Of(("base", 10.0));
        PEACE_CLAUSES["end_guarantee"] = NumMap.Of(("base", 10.0));
        PEACE_CLAUSES["end_access"] = NumMap.Of(("base", 5.0));
    }
    static bool has(World s, string[] types, int a, int b) => s.treaties.Any(t => types.Contains(t.type) && ((t.a == a && t.b == b) || (t.a == b && t.b == a)));
    /// <summary>The realms (or, for stop_protection, the city provinces) a clause of this kind can name against the loser.</summary>
    public static List<int> options(World s, string type, int loser, ICollection<int> winners)
    {
        if (type == "stop_protection") return CityStates.all(s).Where(p => p.cityState.protectors.Contains(loser)).Select(p => p.id).ToList();
        if (!TREATY.TryGetValue(type, out var tt)) return new List<int>();
        var o = new List<int>();
        foreach (var t in s.treaties) if (tt.Contains(t.type) && (t.a == loser || t.b == loser)) { int x = t.a == loser ? t.b : t.a; if (!o.Contains(x) && !winners.Contains(x)) o.Add(x); }
        return o;
    }
    public static Res valid(World s, Clause c, int loser, ICollection<int> winners)
    {
        if (c.type == "stop_protection")
            return c.province is int pid && pid >= 0 && pid < s.provinces.Count && s.provinces[pid].cityState?.protectors.Contains(loser) == true ? Res.Ok() : Res.No("They do not protect that city state.");
        if (c.with is not int w) return Res.No("Name a realm.");
        if (winners.Contains(w)) return Res.No("That realm fights on your side.");
        return has(s, TREATY[c.type], loser, w) ? Res.Ok() : Res.No("They have no such treaty with that realm.");
    }
    public static void apply(World s, Clause c, Kingdom LL, int wl)
    {
        if (c.type == "stop_protection")
        {
            var p = c.province is int pid ? s.provinces[pid] : null; if (p?.cityState == null) return;
            p.cityState.protectors.Remove(LL.id); p.cityState.embassy.Remove(LL.id.ToString());
            p.cityState.protectBan[LL.id.ToString()] = s.day + BAN_YEARS * DAYS_PER_YEAR;
            History.chronicle(s, "peace", $"By the peace, {LL.name} gave up protecting {p.cityState.name} (not again for {Str(BAN_YEARS)} years).", new[] { LL.id, wl }, 2);
            return;
        }
        if (c.with is not int w) return;
        foreach (var t in s.treaties.Where(t => TREATY[c.type].Contains(t.type) && ((t.a == LL.id && t.b == w) || (t.a == w && t.b == LL.id))).ToList()) Treaties.removeTreaty(s, t);
        (s.peaceBans ??= new List<NumMap>()).Add(NumMap.Of(("a", LL.id), ("b", w), ("kind", Array.IndexOf(ALL, c.type)), ("until", s.day + BAN_YEARS * DAYS_PER_YEAR)));
        History.chronicle(s, "peace", $"By the peace, {LL.name} {describe(s, c)} ({Str(BAN_YEARS)}-year ban).", new[] { LL.id, w, wl }, 1);
    }
    /// <summary>A treaty of this type between a and b is forbidden by a peace.</summary>
    public static bool banned(World s, string treatyType, int a, int b)
    {
        if (s.peaceBans == null) return false;
        foreach (var x in s.peaceBans)
        {
            if (x["until"] <= s.day || !((x["a"] == a && x["b"] == b) || (x["a"] == b && x["b"] == a))) continue;
            int kind = (int)x["kind"]; if (kind < 0 || kind >= ALL.Length) continue;
            if (TREATY.TryGetValue(ALL[kind], out var tt) && tt.Contains(treatyType)) return true;
        }
        return false;
    }
    public static string describe(World s, Clause c)
    {
        string K(int? id) => s.K(id)?.name ?? "?";
        return c.type switch
        {
            "stop_protection" => $"stop protecting {(c.province is int p ? s.provinces[p].cityState?.name ?? s.provinces[p].name : "?")}",
            "stop_trade" => $"stop trading with {K(c.with)}",
            "end_pact" => $"end its pact with {K(c.with)}",
            "end_guarantee" => $"end its guarantee with {K(c.with)}",
            "end_access" => $"end military access with {K(c.with)}",
            _ => "",
        };
    }
    /// <summary>Reckoner price: what the tie is worth to the side that keeps or cuts it.</summary>
    public static double worth(World s, Kingdom k, double inc, Clause c, bool kWins, int loser)
    {
        double sign = kWins ? 1 : -1;
        if (c.type == "stop_protection")
        {
            var p = c.province is int pid ? s.provinces[pid] : null; if (p?.cityState == null) return 0;
            bool mineToo = p.cityState.protectors.Contains(k.id);
            return sign * inc * (mineToo && kWins ? 3 : 1) + (kWins ? 0 : -inc * 0.5);
        }
        double other = c.with is int w && s.K(w) is Kingdom W ? Math.Max(30, (W.stats?.prod?["gold"] ?? 0) * 30) : 0;
        return c.type switch
        {
            "stop_trade" => sign * Math.Max(inc * 0.5, other * 0.05 * 12) * (kWins ? 0.6 : 1),
            "end_pact" => sign * inc * 1.5,
            "end_guarantee" => sign * inc * 1.2,
            "end_access" => sign * inc * 0.6,
            _ => 0,
        };
    }
}
public sealed partial class World
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public List<NumMap> peaceBans;
}
