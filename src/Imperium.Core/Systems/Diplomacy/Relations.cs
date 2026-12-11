namespace Imperium.Sim;

/// <summary>diplomacy/relations.js: directional multi-dimensional relations with decaying memories.</summary>
public static class Relations
{
    public sealed record MemType(string name, double trust = 0, double hostility = 0, double fear = 0, double respect = 0, double alignment = 0, double decay = 1);
    public static readonly OMap<MemType> MEMORY_TYPES = new()
    {
        ["broke_treaty"] = new("Broke a treaty with us", trust: -45, hostility: 25, decay: 6),
        ["betrayed_ally"] = new("Betrayed an ally", trust: -30, decay: 6),
        ["declared_war"] = new("Declared war on us", hostility: 40, trust: -20, decay: 8),
        ["missionaries"] = new("Sent missionaries into our land", hostility: 8, trust: -4, decay: 10),
        ["excommunicated"] = new("Excommunicated us", hostility: 35, trust: -25, respect: -5, decay: 6),
        ["attacked_friend"] = new("Attacked our friend", hostility: 15, trust: -8, decay: 10),
        ["helped_in_war"] = new("Fought by our side", trust: 30, alignment: 10, decay: 6),
        ["refused_call"] = new("Ignored our call to arms", trust: -25, decay: 8),
        ["vault_refused"] = new("Voted against our withdrawal from the vault", trust: -15, decay: 8),
        ["separate_peace"] = new("Made a separate peace and left us at war", trust: -30, hostility: 10, decay: 8),
        ["took_land"] = new("Took our land", hostility: 45, decay: 4),
        ["lost_land_to"] = new("We seized their land", fear: 10, decay: 6),
        ["peace_made"] = new("Made peace", hostility: -10, decay: 12),
        ["gift"] = new("Sent us gifts", trust: 8, alignment: 6, decay: 15),
        ["insult"] = new("Insulted us", hostility: 20, decay: 12),
        ["royal_marriage"] = new("Royal marriage", trust: 20, alignment: 15, decay: 3),
        ["spy_caught"] = new("Caught spying on us", trust: -20, hostility: 10, decay: 10),
        ["assassination"] = new("Murdered our kin", hostility: 60, trust: -50, decay: 3),
        ["trade_partner"] = new("Profitable trade", trust: 6, alignment: 5, decay: 15),
        ["supported_succession"] = new("Supported our succession", trust: 25, decay: 6),
        ["pillaged"] = new("Pillaged our lands", hostility: 25, decay: 8),
        ["defended_us"] = new("Defended us", trust: 25, respect: 10, decay: 6),
        ["tribute_paid"] = new("Paid us tribute", respect: 5, decay: 20),
        ["rejected_proposal"] = new("Rejected our proposal", trust: -3, decay: 30),
        ["independence"] = new("Broke free from us", hostility: 30, decay: 6),
        ["executed_prisoners"] = new("Executed our captured soldiers", hostility: 35, trust: -25, decay: 10),
    };
    static string key(int a, int b) => a + ">" + b;
    public sealed class RelIdx { public OMap<Relation> src; public Dictionary<long, Relation> d = new(); }
    static readonly Relation Blank = new() { trust = 0, hostility = 0, fear = 0, respect = 0, alignment = 0, mem = new List<RelationsMem>() };
    public static Relation rel(World state, int a, int b)
    {
        // Integer-keyed side index over state.relations (only this function adds to it), so lookups build no strings.
        var ix = state._relIdx; if (ix == null || !ReferenceEquals(ix.src, state.relations)) state._relIdx = ix = new RelIdx { src = state.relations };
        long ik = ((long)a << 32) | (uint)b;
        if (ix.d.TryGetValue(ik, out var r)) return r;
        var k = key(a, b);
        r = state.relations[k];
        if (r == null && Imperium.Core.ReadScope.On) return Blank;   // screens never add relation records
        if (r == null) state.relations[k] = r = new Relation { trust = 0, hostility = 0, fear = 0, respect = 0, alignment = 0, mem = new List<RelationsMem>() };
        ix.d[ik] = r;
        return r;
    }
    public static void remember(World state, int a, int b, string type, double mult = 1)
    {
        if (!MEMORY_TYPES.ContainsKey(type)) return;
        var r = rel(state, a, b);
        RelationsMem ex = null; foreach (var m in r.mem) if (m.t == type) { ex = m; break; }
        if (ex != null) { ex.v = Math.Min(3, ex.v + mult); ex.d = state.day; } else r.mem.Add(new RelationsMem { t = type, v = mult, d = state.day });
        if (r.mem.Count > 12) { r.mem = r.mem.OrderByDescending(x => x.d).Take(12).ToList(); }
    }
    static double memStrength(World state, RelationsMem m)
    {
        var t = MEMORY_TYPES[m.t]; double years = (state.day - m.d) / DPY;
        return m.v * Math.Max(0, 1 - years / t.decay);
    }
    public readonly record struct Dims(double trust, double hostility, double fear, double respect, double alignment);
    public static Dims dims(World state, int a, int b)
    {
        var r = rel(state, a, b);
        double tr = r.trust, ho = r.hostility, fe = r.fear, re = r.respect, al = r.alignment;
        foreach (var m in r.mem)
        {
            var t = MEMORY_TYPES[m.t]; double s = memStrength(state, m);
            if (t.trust != 0) tr += t.trust * s; if (t.hostility != 0) ho += t.hostility * s; if (t.fear != 0) fe += t.fear * s;
            if (t.respect != 0) re += t.respect * s; if (t.alignment != 0) al += t.alignment * s;
        }
        return new Dims(Clamp(tr, -100, 100), Clamp(ho, -100, 100), Clamp(fe, -100, 100), Clamp(re, -100, 100), Clamp(al, -100, 100));
    }
    static bool exc(World state, Kingdom k) => Or(k.excommunicated, 0) > state.day;
    public static double opinion(World state, int a, int b)
    {
        var d = dims(state, a, b);
        var ka = state.K(a);
        double o = d.trust * 0.6 + d.respect * 0.25 + d.alignment * 0.5 - d.hostility * 0.8 + Or(ka?.mods?["relations"] ?? 0, 0) * 0;
        var kb = state.K(b);
        if (kb != null && kb.mods != null) o += Or(kb.mods["relations"], 0) * 0.5;
        if (ka != null && kb != null && ka.religion == kb.religion && !exc(state, ka) && !exc(state, kb))
        {
            o += 10 + Or(ka.mods?["relationsSameFaith"] ?? 0, 0);
            var L = state.leagues?[ka.religion]; if (L != null && L.members.Contains(a) && L.members.Contains(b)) o += FAITH.leagueOpinion;
        }
        else o -= 8;
        o += Culture.cultureOpinion(ka, kb);
        if (kb != null && (kb.honor ?? 50) < 25) o -= 10;
        o += Rivals.rivalOpinion(state, a, b);
        o += HomeWaters.opinion(state, a, b); // 2.0.5 disputed waters
        if (state.federations?.Count > 1 && FedRules.inRivalFeds(state, a, b)) o += FED.rivalOpinion;
        if (state.gpSuspect != null && state.gpSuspect.Count > 0 && state.gpSuspect[a + ":" + b] != 0) o += GREAT_POWER.suspicion["opinion"];
        return Round(Clamp(o, -100, 100));
    }
    public readonly record struct Memory(string type, string name, double strength, double day);
    public static List<Memory> memories(World state, int a, int b)
        => rel(state, a, b).mem.Select(m => new Memory(m.t, MEMORY_TYPES[m.t].name, Round(memStrength(state, m) * 100) / 100, m.d)).Where(m => m.strength > 0.01).ToList();
    public static void driftRelations(World state)
    { using var __prof = Imperium.Core.Prof.S("driftRelations");
        foreach (var kv in state.relations)
        {
            var r = kv.Value;
            r.hostility *= 0.97; r.trust *= 0.985; r.fear *= 0.95; r.respect *= 0.98; r.alignment *= 0.99;
            if (r.mem.Count > 0) r.mem.RemoveAll(m => !(memStrength(state, m) > 0.02)); // in place (JS filter made a copy; nothing else holds it)
        }
    }
    public static void adjust(World state, int a, int b, double trust = 0, double hostility = 0, double fear = 0, double respect = 0, double alignment = 0)
    {
        var r = rel(state, a, b);
        if (trust != 0) r.trust = Clamp(r.trust + trust, -100, 100);
        if (hostility != 0) r.hostility = Clamp(r.hostility + hostility, -100, 100);
        if (fear != 0) r.fear = Clamp(r.fear + fear, -100, 100);
        if (respect != 0) r.respect = Clamp(r.respect + respect, -100, 100);
        if (alignment != 0) r.alignment = Clamp(r.alignment + alignment, -100, 100);
    }
}
