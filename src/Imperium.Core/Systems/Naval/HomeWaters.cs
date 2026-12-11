using System.Runtime.CompilerServices;
namespace Imperium.Sim;

/// <summary>
/// 2.0.5 home waters (Rajko). A realm's home waters are the sea tiles that touch land it owns (one tile from its territory);
/// everything beyond is neutral. A fleet fighting in its own home waters gets +10%, separate from (and on top of) the ship-type
/// x1.5 bonus for its kind of water. A tile touching the land of two realms is DISPUTED: -10 opinion each way while unresolved,
/// a "Border dispute" casus belli for either, and either may buy the tiles from the other for gold. The winner of the war or the
/// buyer holds the tile alone; the loser loses its home-waters bonus there.
/// A "tile" is a province's sea zone (the water nearest that province; fleets lie in them by province id).
/// </summary>
public static class HomeWaters
{
    public const double BONUS = 0.10, OPINION = -10, BASE_PRICE = 500;

    // ---------------------------------------------------------------- which land touches each sea zone (from the map, once)
    sealed class Touch { public List<int>[] by; }
    static readonly ConditionalWeakTable<World, Touch> touchCache = new();
    static readonly object gate = new();
    static List<int>[] touchTable(World s)
    {
        if (touchCache.TryGetValue(s, out var t)) return t.by;
        lock (gate)
        {
            if (touchCache.TryGetValue(s, out t)) return t.by;
            var by = new List<int>[s.provinces.Count];
            var m = s.map;
            if (m?.terr != null && m.owner != null)
            {
                int w = (int)m.w, h = (int)m.h, N = w * h; var terr = m.terr; var owner = m.owner;
                var label = new int[N]; Array.Fill(label, -1);
                var q = new int[N]; int qh = 0, qt = 0;
                void nb(int i, Action<int> f) { int x = i % w; if (x > 0) f(i - 1); if (x < w - 1) f(i + 1); if (i >= w) f(i - w); if (i < N - w) f(i + w); }
                // the same labelling as Fleets.buildSeaGraph: each water cell belongs to the zone of the nearest land
                for (int i = 0; i < N; i++)
                {
                    if (terr[i] > 1) continue;
                    int lab = -1; nb(i, j => { if (lab < 0 && terr[j] > 1 && owner[j] >= 0) lab = (int)owner[j]; });
                    if (lab >= 0) { label[i] = lab; q[qt++] = i; }
                }
                while (qh < qt) { int i = q[qh++]; nb(i, j => { if (terr[j] <= 1 && label[j] < 0) { label[j] = label[i]; q[qt++] = j; } }); }
                for (int i = 0; i < N; i++)
                {
                    int l = label[i]; if (l < 0 || l >= by.Length) continue;
                    nb(i, j =>
                    {
                        if (terr[j] <= 1 || owner[j] < 0) return; int pid = (int)owner[j];
                        var list = by[l] ??= new List<int>(); if (!list.Contains(pid)) list.Add(pid);
                    });
                }
            }
            for (int i = 0; i < by.Length; i++) { by[i] ??= new List<int>(); if (!by[i].Contains(i)) by[i].Add(i); by[i].Sort(); }
            touchCache.AddOrUpdate(s, new Touch { by = by });
            return by;
        }
    }
    /// <summary>Land provinces whose coast touches this sea zone (the zone's own province included).</summary>
    public static List<int> touching(World s, int zone) => zone >= 0 && zone < s.provinces.Count ? touchTable(s)[zone] : new List<int>();
    public static bool isSea(Province p) => p.seaWater == "coast" || p.seaWater == "ocean";

    /// <summary>Realms whose land touches the zone (before any settlement), in id order.</summary>
    public static List<int> claimants(World s, int zone)
    {
        var r = new List<int>(); var p = s.provinces[zone];
        if (!isSea(p)) { if (p.seaWater == "river" && p.owner is int o) r.Add(o); return r; }
        foreach (var pid in touching(s, zone)) if (s.provinces[pid].owner is int ow && ow >= 0 && s.K(ow)?.alive == true && !r.Contains(ow)) r.Add(ow);
        r.Sort(); return r;
    }
    /// <summary>The realm that holds a settled tile alone, while it still touches it.</summary>
    public static int? holder(World s, int zone, List<int> cl = null)
    {
        var e = s.waterRights?.FirstOrDefault(x => x.zone == zone); if (e == null) return null;
        cl ??= claimants(s, zone);
        return cl.Contains(e.owner) ? e.owner : null;
    }
    public static bool isHome(World s, int kid, int zone)
    {
        var cl = claimants(s, zone); if (!cl.Contains(kid)) return false;
        var h = holder(s, zone, cl); return h == null || h == kid;
    }
    public static bool disputed(World s, int zone) { var cl = claimants(s, zone); return cl.Count >= 2 && holder(s, zone, cl) == null; }
    /// <summary>The disputed tiles between two realms.</summary>
    public static List<int> disputedBetween(World s, int a, int b)
    {
        var o = new List<int>();
        foreach (var (zone, cl) in disputes(s).list) if (cl.Contains(a) && cl.Contains(b)) o.Add(zone);
        return o;
    }

    // ---------------------------------------------------------------- daily index of disputes
    public sealed class Index { public double day = double.NaN; public List<(int zone, List<int> cl)> list = new(); public HashSet<long> pairs = new(); }
    static long key(int a, int b) => a < b ? (long)a * 100000 + b : (long)b * 100000 + a;
    public static Index disputes(World s)
    {
        var c = s._waters; if (c != null && c.day == s.day) return c;
        lock (gate)
        {
            c = s._waters; if (c != null && c.day == s.day) return c;
            var ix = new Index { day = s.day };
            foreach (var p in s.provinces)
            {
                if (!isSea(p)) continue;
                var cl = claimants(s, p.id); if (cl.Count < 2 || holder(s, p.id, cl) != null) continue;
                ix.list.Add((p.id, cl));
                for (int i = 0; i < cl.Count; i++) for (int j = i + 1; j < cl.Count; j++) ix.pairs.Add(key(cl[i], cl[j]));
            }
            if (!ReadScope.On) s._waters = ix;
            return ix;
        }
    }
    public static void Invalidate(World s) => s._waters = null;
    /// <summary>-10 opinion each way while two realms share disputed waters.</summary>
    public static double opinion(World s, int a, int b) => a != b && disputes(s).pairs.Contains(key(a, b)) ? OPINION : 0;

    // ---------------------------------------------------------------- settlement
    public static void grant(World s, int zone, int kid)
    {
        s.waterRights ??= new();
        var e = s.waterRights.FirstOrDefault(x => x.zone == zone);
        if (e == null) s.waterRights.Add(new WaterRight { zone = zone, owner = kid, since = s.day }); else { e.owner = kid; e.since = s.day; }
        Invalidate(s);
    }
    /// <summary>The war is over: the side ahead on war score takes every tile disputed between the two leaders.</summary>
    public static void settleWar(World s, War w)
    {
        if (w.cb?.type != CB_TYPE) return;
        int win = w.score > 0 ? w.attLeader : w.score < 0 ? w.defLeader : -1; if (win < 0) return;
        int lose = win == w.attLeader ? w.defLeader : w.attLeader;
        var tiles = disputedBetween(s, win, lose);
        foreach (var z in tiles) grant(s, z, win);
        if (tiles.Count > 0) History.chronicle(s, "treaty", $"{s.kingdoms[win].name} won the disputed waters off {string.Join(", ", tiles.Take(3).Select(z => s.provinces[z].name))}{(tiles.Count > 3 ? " and more" : "")} from {s.kingdoms[lose].name}.", new[] { win, lose }, 2);
    }

    // ---------------------------------------------------------------- price and sale
    /// <summary>What the seller asks for one tile: 500 gold, more where it guards the seller's ports or capital coast, where the buyer
    /// is a rival or a threat, and where sea trade passes (the trade of the ports it touches).</summary>
    public static double price(World s, int seller, int buyer, int zone)
    {
        var S = s.K(seller); var B = s.K(buyer); if (S == null || B == null) return BASE_PRICE;
        double security = 1;
        foreach (var pid in touching(s, zone))
        {
            var q = s.provinces[pid]; if (q.owner != seller) continue;
            if (pid == S.capital) security += 1.0;
            if (Economy.lvl(q, "harbor") > 0) security += 0.15 * Economy.lvl(q, "harbor");
        }
        if (Rivals.areRivals(s, seller, buyer)) security += 1.0;
        double ratio = Actions.militaryPower(s, buyer) / Math.Max(1, Actions.militaryPower(s, seller));
        if (ratio > 1) security += Math.Min(1.5, (ratio - 1) * 0.5);
        double trade = 0;
        foreach (var pid in touching(s, zone)) { var q = s.provinces[pid]; if (q.owner == seller && q.stats != null) trade += Or(q.stats.prod?["gold"] ?? 0, 0); }
        return Math.Round(BASE_PRICE * security + trade * 6);
    }
    public static double priceOf(World s, int seller, int buyer, List<int> zones) => zones.Sum(z => price(s, seller, buyer, z));
    public static Res canSell(World s, int seller, int buyer)
    {
        var S = s.K(seller); var B = s.K(buyer);
        if (S == null || B == null || seller == buyer) return Res.No("No such realm.");
        if (Wars.isAtWar(s, seller, buyer)) return Res.No("Not while at war.");
        var z = disputedBetween(s, seller, buyer); if (z.Count == 0) return Res.No("No disputed waters between you.");
        if (B.res["gold"] < priceOf(s, seller, buyer, z)) return Res.No($"Needs {Str(priceOf(s, seller, buyer, z))} gold.");
        return Res.Ok();
    }
    /// <summary>Seller gives up every disputed tile with the buyer for the price; the opinion penalty ends.</summary>
    public static Res sell(World s, int seller, int buyer)
    {
        var c = canSell(s, seller, buyer); if (!c.ok) return c;
        var z = disputedBetween(s, seller, buyer); double g = priceOf(s, seller, buyer, z);
        s.kingdoms[buyer].res["gold"] -= g; s.kingdoms[seller].res["gold"] += g;
        foreach (var t in z) grant(s, t, buyer);
        Relations.adjust(s, seller, buyer, trust: 5); Relations.adjust(s, buyer, seller, trust: 5);
        History.bump(s, "waters.sales"); History.bump(s, "waters.tilesSold", z.Count);
        History.chronicle(s, "treaty", $"{s.kingdoms[seller].name} sold its claim to {z.Count} disputed sea tile{(z.Count > 1 ? "s" : "")} to {s.kingdoms[buyer].name} for {Str(g)} gold.", new[] { seller, buyer }, 2);
        return Res.Ok($"{z.Count} tiles for {Str(g)} gold.");
    }
    /// <summary>Would the seller (AI) take this deal: the gold beats its own valuation of the tiles (price) and it is not a rival at war footing.</summary>
    public static bool aiAcceptsSale(World s, int seller, int buyer, double offered) => !Rivals.areRivals(s, seller, buyer) && offered >= priceOf(s, seller, buyer, disputedBetween(s, seller, buyer));

    public const string CB_TYPE = "border_dispute";
    [ModuleInitializer]
    internal static void RegisterCb()
    {
        if (!CB.ContainsKey(CB_TYPE)) CB[CB_TYPE] = new CB_T { name = "Border dispute", threat = 1.0, honor = 0, rel = 0, terms = new() { "tribute", "humiliate" }, desc = "Disputed home waters: the winner holds them alone." };
    }
}

public sealed class WaterRight { public int zone; public int owner; public double since; }
public sealed partial class World
{
    /// <summary>2.0.5: settled sea tiles (holder alone has home waters there).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public List<WaterRight> waterRights;
    [System.Text.Json.Serialization.JsonIgnore] public HomeWaters.Index _waters;
}
