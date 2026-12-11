namespace Imperium.Sim;

/// <summary>territory/rebellion.js: rebels become real kingdoms; revolts, separatism, civil wars.</summary>
public static partial class Rebellion
{
    public const int MAX_KINGDOMS = 160; // 2.2: room for 75+ realms (Rajko)
    public sealed class NewKingdomOpts { public string culture, religion, name, personality; public List<int> provinces; public Character ruler; public int? parent; public int? leaderFrom; }
    public static Kingdom newKingdom(World state, Rng rng, NewKingdomOpts o)
    {
        int id = state.kingdoms.Count;
        var used = new HashSet<string>(state.kingdoms.Select(k => k.@short));
        var nm = o.name != null ? (o.name, System.Text.RegularExpressions.Regex.Replace(o.name, "^.* of ", "")) : Names.kingdomName(rng, o.culture, used);
        var P = o.parent != null ? state.K(o.parent.Value) : null;
        var k = new Kingdom
        {
            id = id, name = nm.Item1, @short = nm.Item2, nameFixed = o.name != null, isPlayer = false, alive = true, capital = o.provinces[0], culture = o.culture, religion = o.religion,
            government = P?.government == "merchant_republic" || P?.government == "theocracy" ? "feudal_monarchy" : (P?.government ?? "feudal_monarchy"), govChanged = state.day,
            personality = o.personality ?? rng.Pick(PERSONALITY_IDS), color = $"hsl({Str(Round((id * 137.508) % 360))}, 50%, {Str(38 + (id % 4) * 7)}%)",
            res = NumMap.Of(("food", 800.0), ("wood", 500.0), ("stone", 400.0), ("iron", 300.0), ("gold", 800.0)), techs = P?.techs?.Clone() ?? new NumMap(), research = new KingdomsResearch { civil = null, military = null }, researchQueue = new(),
            taxLevel = 2, provinces = new(), stability = 45, legitimacy = 40, warExhaustion = 0, prestige = 0, honor = 50, threat = 0, spies = 1, spyMissions = new(), overlord = null, liberty = 0,
            rulerId = 0, dynasty = null, regent = null, modifiers = new(), mods = new NumMap(), activity = new(), aiMemory = new KingdomsAiMemory { goals = new(), lastEval = -1 }, stats = new KingdomStats(), founded = state.day,
            knownKingdoms = new(), marketTrades = NumMap.Of(("buy", 0.0), ("sell", 0.0)), wars = 0, battlesWon = 0, battlesLost = 0, rebelOf = o.parent, autoManage = false, armyCounter = 1, foodShortageDays = 0,
        };
        k.flag = Flags.generateFlag(state.seed, id, new HashSet<string>(state.kingdoms.Where(x => x.flag != null).Select(x => Flags.flagKey(x.flag))));
        state.kingdoms.Add(k);
        Coin.openBooks(state, k);
        var src = state.K(o.parent ?? o.leaderFrom ?? -1);
        var local = new List<Character>();
        foreach (var pid in o.provinces)
        {
            var p = state.provinces[pid];
            local.Add(p.governor != null ? state.chars[p.governor.Value] : null);
            if (p.baron != null) foreach (var c in state.chars.Values()) if (c.alive && c.house == p.baron) local.Add(c);
        }
        var leader = o.ruler ?? Chars.findLeader(state, src, local, o.culture) ?? Chars.createNoble(state, rng, k);
        if (leader.post?.type == "governor") { var gp = leader.post.pid != null ? state.provinces[leader.post.pid.Value] : null; if (gp != null && gp.governor == leader.id) gp.governor = null; }
        if (leader.post?.type == "general") { var a = leader.post.army != null ? state.armies[leader.post.army.Value] : null; if (a != null && a.general == leader.id) a.general = null; }
        leader.kingdomId = id; leader.post = new Post { type = "ruler" };
        k.rulerId = leader.id; k.dynasty = leader.dynasty;
        if (leader.spouse != null && state.chars[leader.spouse.Value]?.alive == true) state.chars[leader.spouse.Value].kingdomId = id;
        foreach (var cid in leader.children) { var ch = state.chars[cid]; if (ch != null && ch.alive && ch.post == null) ch.kingdomId = id; }
        foreach (var pid in o.provinces) Wars.transferProvince(state, state.provinces[pid], id, "rebellion");
        k.capital = o.provinces[0];
        k.mods = Modifiers.computeMods(state, k);
        Ranks.initRank(state, k);
        if (o.parent != null) { Relations.rel(state, o.parent.Value, id).hostility = 60; Relations.rel(state, id, o.parent.Value).hostility = 60; }
        Economy.recomputeKingdom(state, k);
        return k;
    }
    static Army raiseLevies(World state, Kingdom k, Rng rng)
    {
        var total = new NumMap();
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid];
            double n = Round(Strata.peasants(p) * 0.05);
            p.pop -= n;
            var u = NumMap.Of(("militia", Round(n * 0.5)), ("spearman", Round(n * 0.35)), ("archer", Round(n * 0.15)));
            foreach (var t in p.garrison.Keys()) { double g = Round(p.garrison[t] * 0.5); u[t] = u[t] + g; p.garrison[t] -= g; }
            foreach (var t in u) total[t.Key] = total[t.Key] + t.Value;
        }
        var caps = Armies.armyCaps(state, k);
        double left = Combat.unitCount(total); Army made = null;
        var types = total.Keys().Where(t => total[t] > 0).ToList();
        for (int i = 0; i < caps.count && left > 0; i++)
        {
            double take = Math.Min(caps.size, left), share = take / left; var units = new NumMap();
            foreach (var t in types) { double n = Math.Min(total[t], Round(total[t] * share)); if (n > 0) { units[t] = n; total[t] -= n; } }
            left = Combat.unitCount(total);
            var a = new Army { id = state.nextId++, owner = k.id, name = i != 0 ? "Second Rebel Host" : "Rebel Host", units = units, loc = k.capital, path = new(), progress = 0, general = i != 0 ? null : k.rulerId, morale = 110, formation = "balanced", stance = "attack", task = null, supply = 1, home = k.capital, created = state.day };
            state.armies[a.id] = a; made ??= a;
        }
        var cap = state.provinces[k.capital];
        foreach (var t in types) if (total[t] > 0) cap.garrison[t] = cap.garrison[t] + total[t];
        return made;
    }
    public sealed class SpawnOpts { public List<int> provinces; public Character leader; }
    public static Kingdom spawnRebellion(World state, Kingdom parent, string kind, Rng rng, SpawnOpts opts = null)
    {
        opts ??= new SpawnOpts();
        if (state.kingdoms.Count(k => k.alive) >= MAX_KINGDOMS) return null;
        var P = parent;
        List<int> provs;
        if (opts.provinces != null) provs = opts.provinces;
        else
        {
            var cands = P.provinces.Where(pid => pid != P.capital && state.provinces[pid].controller == P.id).Select(pid => state.provinces[pid]).OrderBy(p => p.happiness).ThenBy(p => p.id).ToList();
            int n = kind == "succession" ? (int)Math.Max(1, Math.Floor(P.provinces.Count * rng.Float(0.25, 0.45))) : kind == "separatist" ? Math.Max(1, Math.Min(4, cands.Count(p => p.happiness < 30))) : 1;
            var pick = new List<int>();
            if (cands.Count > 0)
            {
                pick.Add(cands[0].id);
                while (pick.Count < n)
                {
                    var next = cands.FirstOrDefault(p => !pick.Contains(p.id) && p.neighbors.Any(x => pick.Contains(x.id)));
                    if (next == null) break; pick.Add(next.id);
                }
            }
            provs = pick;
        }
        if (provs.Count == 0 || provs.Count >= P.provinces.Count) return null;
        var leader = opts.leader;
        if (leader != null) leader.post = null;
        var p0 = state.provinces[provs[0]];
        var k = newKingdom(state, rng, new NewKingdomOpts { culture = p0.culture, religion = p0.religion, provinces = provs, ruler = leader, parent = P.id, personality = kind == "succession" ? "conqueror" : "defender", name = kind == "peasant" ? $"Free Commune of {p0.name}" : null });
        raiseLevies(state, k, rng);
        var w = Wars.declareWar(state, k.id, P.id, "civil_war", new Wars.DeclareOpts { name = kind == "succession" ? $"{P.@short} War of Succession" : kind == "separatist" ? $"{p0.name} Secession" : $"{p0.name} Uprising" });
        var txt = kind == "succession" ? $"{(leader != null ? leader.name : "A pretender")} claimed the throne of {P.name}; {provs.Count} provinces rose in civil war as {k.name}."
            : kind == "separatist" ? $"{provs.Count} provinces of {P.name} declared independence as {k.name}." : $"Peasants of {p0.name} rose against {P.name}.";
        History.chronicle(state, "rebellion", txt, new[] { P.id, k.id }, 3, w.war != null ? NumMap.Of(("war", (double)w.war.id)) : NumMap.Of());
        P.stability = Math.Max(0, P.stability - 10);
        foreach (var o in state.kingdoms.ToList())
        {
            if (!o.alive || o.id == P.id || o.id == k.id || o.isPlayer) continue;
            var r = Relations.rel(state, o.id, P.id);
            if (r.hostility > 45 && rng.Chance(0.4) && w.war != null && !Wars.isAtWar(state, o.id, P.id))
            {
                w.war.att.Add(o.id);
                History.chronicle(state, "intervention", $"{o.name} intervened in support of the rebels against {P.name}.", new[] { o.id, P.id }, 3);
                break;
            }
        }
        return k;
    }
    public static class REVOLT { public const double unrest = 100, monthly = 0.35, garrisonShare = 0.03, suppressed = 0.5; }
    public static double revoltOdds(Province p) => REVOLT.monthly * (Economy.garrisonSize(p) > p.pop * REVOLT.garrisonShare ? REVOLT.suppressed : 1);
    public static void rebellionMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("rebellionMonthly");
        foreach (var K in Live(state.kingdoms))
        {
            if (!K.alive) continue;
            foreach (var pid in K.provinces)
            {
                var q = state.provinces[pid];
                if (!q.coreOf.Contains(K.id) && q.controller == K.id && state.day - q.conqueredDay > (q.culture == K.culture ? 1800 : 3600)) q.coreOf.Add(K.id);
            }
            var hot = K.provinces.Select(pid => state.provinces[pid]).Where(p => p.unrest >= REVOLT.unrest && p.controller == K.id).ToList();
            if (hot.Count > 0)
            {
                var p = hot[0];
                double suppress = Economy.garrisonSize(p) > p.pop * 0.03 ? 0.5 : 1;
                if (rng.Chance(revoltOdds(p)))
                {
                    bool sep = hot.Count >= 2 && K.provinces.Count >= 5;
                    spawnRebellion(state, K, sep ? "separatist" : "peasant", rng);
                    foreach (var h in hot) h.unrest = 40;
                }
                else if (suppress < 1) { p.unrest = 70; p.happiness = Math.Max(0, p.happiness - 3); History.chronicle(state, "unrest", $"The garrison of {p.name} put down riots.", new[] { K.id }, 1); }
            }
        }
    }
    public static NumMap armyUnits(World state, int kid) { var u = new NumMap(); foreach (var a in state.armies.ValuesFast()) if (a.owner == kid) foreach (var t in a.units) u[t.Key] = u[t.Key] + t.Value; return u; }
}
