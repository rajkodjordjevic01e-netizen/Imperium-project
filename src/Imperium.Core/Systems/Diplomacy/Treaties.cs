namespace Imperium.Sim;

/// <summary>diplomacy/treaties.js: treaties, federations, coalitions; expiry, tribute and trade income.</summary>
public static partial class Treaties
{
    static bool directional(string type) => type == "vassal" || type == "tribute" || type == "guarantee" || type == "gp_tribute" || type == "sphere";
    // Index over state.treaties (2.0 speed; same answers as the scans). Treaties never change type/a/b in place and the list
    // only grows by Add or is replaced wholesale, so (list identity, count) says when to rebuild.
    sealed class TreatyIndex
    {
        public List<Treaty> list; public int count;
        public Dictionary<(string, int, int), int> first = new();         // (type, a, b) -> position of the first such treaty
        public Dictionary<int, List<Treaty>> byKid = new();                // treaties naming kid (a or b), in list order
        public Dictionary<int, List<int>> vassals = new();                 // overlord -> vassal ids, in list order
        public Dictionary<int, int> overlord = new();                      // vassal -> overlord of its first vassal treaty
    }
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<World, TreatyIndex> tIndex = new();
    static readonly List<Treaty> NoTreaties = new();
    static TreatyIndex idx(World state)
    {
        var L = state.treaties;
        if (tIndex.TryGetValue(state, out var x) && ReferenceEquals(x.list, L) && x.count == L.Count) return x;
        if (x != null && ReferenceEquals(x.list, L) && x.count < L.Count) { for (int i = x.count; i < L.Count; i++) addTo(x, L[i], i); x.count = L.Count; return x; }
        x = new TreatyIndex { list = L, count = L.Count };
        for (int i = 0; i < L.Count; i++) addTo(x, L[i], i);
        tIndex.AddOrUpdate(state, x);
        return x;
    }
    static void addTo(TreatyIndex x, Treaty t, int i)
    {
        x.first.TryAdd((t.type, t.a, t.b), i);
        if (!x.byKid.TryGetValue(t.a, out var la)) x.byKid[t.a] = la = new List<Treaty>(); la.Add(t);
        if (t.b != t.a) { if (!x.byKid.TryGetValue(t.b, out var lb)) x.byKid[t.b] = lb = new List<Treaty>(); lb.Add(t); }
        if (t.type == "vassal")
        {
            if (!x.vassals.TryGetValue(t.a, out var v)) x.vassals[t.a] = v = new List<int>(); v.Add(t.b);
            x.overlord.TryAdd(t.b, t.a);
        }
    }
    /// <summary>The treaties naming kid, in list order (shared list: do not modify).</summary>
    public static List<Treaty> treatiesOfLive(World state, int kid) => idx(state).byKid.TryGetValue(kid, out var l) ? l : NoTreaties;
    public static Treaty findTreaty(World state, string type, int a, int b)
    {
        var x = idx(state);
        int i = x.first.TryGetValue((type, a, b), out var p) ? p : int.MaxValue;
        if (!directional(type) && x.first.TryGetValue((type, b, a), out var q) && q < i) i = q;
        return i == int.MaxValue ? null : x.list[i];
    }
    public static bool hasTreaty(World state, string type, int a, int b) => findTreaty(state, type, a, b) != null;
    public static List<Treaty> treatiesOf(World state, int kid) => new List<Treaty>(treatiesOfLive(state, kid));
    public static Treaty addTreaty(World state, string type, int a, int b, double? years = null, TreatiesData data = null)
    {
        var ex = findTreaty(state, type, a, b); if (ex != null) return ex;
        data ??= new TreatiesData();
        if (years != null) data.years = years.Value;
        double? yrs = years ?? TREATY_TYPES[type].years;
        var t = new Treaty { id = state.nextId++, type = type, a = a, b = b, start = state.day, until = yrs is double y && y != 0 ? state.day + y * DPY : null, data = data };
        state.treaties.Add(t);
        return t;
    }
    public static void removeTreaty(World state, Treaty t) => state.treaties = state.treaties.Where(x => x != t).ToList();
    public static void removeAllBetween(World state, int a, int b, string[] types)
        => state.treaties = state.treaties.Where(t => !((t.a == a && t.b == b) || (t.a == b && t.b == a)) || (types != null && !types.Contains(t.type))).ToList();
    static readonly string[] DOUBLE_LEGIT = { "alliance", "marriage", "truce" };
    public static void breakTreaty(World state, Treaty t, int breaker, string reason = "")
    {
        int victim = t.a == breaker ? t.b : t.a;
        removeTreaty(state, t);
        Relations.remember(state, victim, breaker, "broke_treaty");
        { var K = state.K(breaker); if (K != null) Houses.legitimacyEvent(state, K, LEGIT["treatyBreak"] * (DOUBLE_LEGIT.Contains(t.type) ? 2 : 0.5), "broke a treaty"); }
        bool severe = t.type == "truce" || t.type == "alliance" || t.type == "marriage" || t.type == "nap";
        foreach (var k in state.kingdoms) if (k.alive && k.id != breaker && k.id != victim) Relations.adjust(state, k.id, breaker, trust: severe ? -8 : -3);
        var bk = state.kingdoms[breaker]; Standing.addHonor(state, bk, severe ? HONOR["breakSevere"] : HONOR["breakTreaty"], $"broke a {TREATY_TYPES[t.type].name.ToLowerInvariant()}"); bk.lastTreatyBreak = state.day;
        if (t.type != "trade" && t.type != "military_access") CasusBelli.addClaim(state, victim, breaker, "retribution", why: $"They broke our {TREATY_TYPES[t.type].name.ToLowerInvariant()}");
        History.chronicle(state, "treaty_broken", $"{bk.name} broke its {TREATY_TYPES[t.type].name.ToLowerInvariant()} with {state.kingdoms[victim].name}{(string.IsNullOrEmpty(reason) ? "" : " " + reason)}.", new[] { breaker, victim }, severe ? 3 : 2);
    }
    // ally cache, same invalidation as 1.4.7 (day, treaty count, federation shape, treaty array identity)
    public sealed class AllyCache { public (int, int, double) sig; public List<Treaty> treaties; public Dictionary<int, List<int>> map = new(); }
    // JS signature `${day}|${treaties.length}|${f}`: compared as numbers (same equality, no string building).
    static (int, int, double) allySig(World state)
    {
        double f = state.federations.Count; foreach (var x in state.federations) f = f * 31 + x.members.Count;
        return (state.day, state.treaties.Count, f);
    }
    public static List<int> alliesOf(World state, int kid)
    {
        var c = state._allyCache;
        var sig = allySig(state); if (AiDbg.A != null && AiDbg.A == kid.ToString()) Console.Error.WriteLine($"AS {sig.Item1}|{sig.Item2}|{Str(sig.Item3)} {(c != null && ReferenceEquals(c.treaties, state.treaties) ? "true" : "false")}");
        if (c == null || c.sig != sig || !ReferenceEquals(c.treaties, state.treaties)) { c = state._allyCache = new AllyCache { sig = sig, treaties = state.treaties }; }
        if (c.map.TryGetValue(kid, out var r)) return r;
        var s = new List<int>();
        foreach (var t in treatiesOfLive(state, kid)) if (t.type == "alliance") { int o = t.a == kid ? t.b : t.a; if (!s.Contains(o)) s.Add(o); }
        foreach (var f in state.federations) if (f.members.Contains(kid)) foreach (var m in f.members) if (m != kid && !s.Contains(m)) s.Add(m);
        r = s.Where(x => state.K(x)?.alive == true).ToList();
        c.map[kid] = r;
        if (AiDbg.A != null && AiDbg.A == kid.ToString()) { var st = new System.Diagnostics.StackTrace(); Console.Error.WriteLine($"AO {state.day} {kid} {string.Join(",", r)} " + string.Join(" < ", Enumerable.Range(1, 4).Select(i => st.GetFrame(i)?.GetMethod()?.Name))); }
        return r;
    }
    public static List<int> defendersOf(World state, int kid)
    {
        var s = new List<int>(alliesOf(state, kid));
        void add(int x) { if (!s.Contains(x)) s.Add(x); }
        foreach (var t in treatiesOfLive(state, kid))
        {
            if (t.type == "defensive_pact" && (t.a == kid || t.b == kid)) add(t.a == kid ? t.b : t.a);
            if (t.type == "guarantee" && t.b == kid) add(t.a);
            if (t.type == "vassal" && t.b == kid) add(t.a);
        }
        return s.Where(x => state.K(x)?.alive == true).ToList();
    }
    public static List<int> vassalsOf(World state, int kid) => idx(state).vassals.TryGetValue(kid, out var v) ? new List<int>(v) : new List<int>();
    public static int? overlordOf(World state, int kid) => idx(state).overlord.TryGetValue(kid, out var o) ? o : null;
    public static Federation federationOf(World state, int kid) { foreach (var f in state.federations) if (f.members.Contains(kid)) return f; return null; }

    public static Federation createFederation(World state, int founder, int partner, string name = null)
    {
        var f = new Federation { id = state.nextId++, name = name ?? $"League of {state.kingdoms[founder].@short}", leader = founder, members = new List<int> { founder, partner }, founded = state.day };
        state.federations.Add(f);
        History.chronicle(state, "federation", $"{state.kingdoms[founder].name} and {state.kingdoms[partner].name} founded the {f.name}.", new[] { founder, partner }, 3);
        return f;
    }
    public static void leaveFederation(World state, int kid, string why = "")
    {
        var f = federationOf(state, kid); if (f == null) return;
        f.members = f.members.Where(m => m != kid).ToList();
        f.cohesion = Math.Max(0, (f.cohesion ?? 70) - 10); f.contrib?.Remove(kid);
        if (f.members.Count >= 2) { var ks = new List<int> { kid }; ks.AddRange(f.members.Take(2)); History.chronicle(state, "federation", $"{state.kingdoms[kid].name} left the {f.name}{(string.IsNullOrEmpty(why) ? "" : " " + why)}.", ks, 2); }
        if (f.members.Count < 2 && Vaults.on(state)) { var all = new List<int>(f.members) { kid }; var keep = f.members; f.members = all; Vaults.split(state, f); f.members = keep; state.federations = state.federations.Where(x => x != f).ToList(); History.chronicle(state, "federation", $"The {f.name} dissolved; its vault and army were shared out equally.", new[] { kid }, 2); return; }
        if (Vaults.on(state) && Vaults.site(state, f)?.owner == kid) { if (f.leader == kid) f.leader = f.members.FirstOrDefault(m => m != kid, f.members[0]); Vaults.relocate(state, f, kid); }
        if (f.members.Count < 2) { Coin.vaultDissolved(state, f); Subjects.disbandFedArmy(state, f); state.federations = state.federations.Where(x => x != f).ToList(); History.chronicle(state, "federation", $"The {f.name} dissolved.", new[] { kid }, 2); }
        else if (f.leader == kid) f.leader = f.members[0];
    }
    public static Coalition coalitionAgainst(World state, int target) { foreach (var c in state.coalitions) if (c.target == target) return c; return null; }
    public static List<Coalition> coalitionsOf(World state, int kid) { var r = new List<Coalition>(); foreach (var c in state.coalitions) if (c.members.Contains(kid)) r.Add(c); return r; }

    public static void treatyTick(World state, bool monthly)
    { using var __prof = Imperium.Core.Prof.S("treatyTick");
        var nTrade = new Dictionary<int, double>();
        foreach (var t in state.treaties) if (t.type == "trade") { nTrade[t.a] = nTrade.GetValueOrDefault(t.a) + 1; nTrade[t.b] = nTrade.GetValueOrDefault(t.b) + 1; }
        foreach (var t in state.treaties.ToList())
        {
            var A = state.K(t.a); var B = state.K(t.b);
            if (A == null || !A.alive || B == null || !B.alive) { removeTreaty(state, t); continue; }
            if (t.type == "defensive_pact" && t.until == null) t.until = Math.Max(state.day + 365, t.start + 10 * DPY);
            if (t.until != null && state.day >= t.until) { removeTreaty(state, t); continue; }
            if (t.type == "trade")
            {
                bool war = atWarAny(state, t.a) || atWarAny(state, t.b);
                double bse = Math.Sqrt(Math.Max(1, Or(A.stats.prod?["gold"] ?? 0, 1)) * Math.Max(1, Or(B.stats.prod?["gold"] ?? 0, 1))) * TRADE["base"];
                double dist = Hypot(state.provinces[A.capital].cx - state.provinces[B.capital].cx, state.provinces[A.capital].cy - state.provinces[B.capital].cy);
                double df = Math.Max(0.3, 1 - dist / 300);
                foreach (var K in new[] { A, B })
                {
                    double g = bse * df * (1 + Or(K.mods["trade"], 0)) * (war ? 0.5 : 1) * JsMath.pow(Or(nTrade.GetValueOrDefault(K.id), 1), -TRADE["diminish"]);
                    K.res["gold"] += g; K.tradeIncome = Or(K.tradeIncome, 0) + g;
                }
                if (monthly && state.day % DPY == 0) { Relations.remember(state, t.a, t.b, "trade_partner", 0.5); Relations.remember(state, t.b, t.a, "trade_partner", 0.5); }
            }
            if (monthly)
            {
                if (t.type == "vassal")
                {
                    double rate = Subjects.tributeRate(t) * (1 + Or(A.mods["tribute"], 0));
                    double g = Math.Max(0, Or(B.stats.prod?["gold"] ?? 0, 0) * 30 * rate);
                    if (B.res["gold"] >= g) { Coin.crownTransfer(state, B, A, g); t.data.paid = Or(t.data.paid, 0) + g; }
                    else t.data.missed = Or(t.data.missed, 0) + 1;
                }
                if (t.type == "tribute")
                {
                    double g = Or(t.data.gold ?? 0, 0);
                    if (A.res["gold"] >= g) { Coin.crownTransfer(state, A, B, g); Relations.remember(state, t.b, t.a, "tribute_paid", 0.3); }
                }
            }
        }
    }
    public static bool atWarAny(World state, int kid) => Wars.atWar(state, kid);
}
