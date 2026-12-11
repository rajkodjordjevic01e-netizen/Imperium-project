using System.Runtime.CompilerServices;
namespace Imperium.Sim;

/// <summary>
/// 2.2 Espionage rework (Rajko 2026-12-11). Every spy is a named commoner (first and last name, age, skill) on the realm's
/// roster. Spies are not court characters: they are hired from the common people and never marry, inherit or hold posts,
/// so the rule that characters exist only from world start or by birth is untouched. The old counters stay in step
/// (k.spies = free spies, k.spyAssign[t] = agents on t) so every screen and AI check keeps working.
/// Missions spend the network a realm has built in the target; tech, Spy Guild and the ruler's Intrigue raise both the
/// attack and the defence side; a capital has 20% extra defence; a caught spy gives the victim a punitive (retribution)
/// casus belli, costs the spying realm prestige and pays the victim prestige and gold. New mission "Support separatism".
/// Only for worlds made by map generator 2 (genVersion 4+); the 1.4.7 parity path is unchanged.
/// </summary>
public static class Spies
{
    public const double CAPITAL_DEF = 0.20, SKILL_PER = 0.02, MAX_SKILL = 10, RETIRE_AGE = 60, EXTRA_SPY = 0.05;
    public const double CAUGHT_PRESTIGE = 5, CAUGHT_PRESTIGE_GRAVE = 15, VICTIM_PRESTIGE = 3, FINE_PER_SKILL = 200, AUTO_EXPOSE_NET = 20;
    public const double ATT_DEF_STEP = 0.06;
    public static readonly HashSet<string> GRAVE = new() { "assassinate", "separatism", "poison_wells" };
    /// <summary>Missions that act at the court, so they face the capital's defence.</summary>
    public static readonly HashSet<string> AT_COURT = new() { "scout_court", "scout_tech", "steal_tech", "assassinate", "false_intel", "bribe_baron" };
    /// <summary>Network each non-network mission needs and spends in the target (scouting needs none but spends a little).</summary>
    public static readonly Dictionary<string, (double need, double cost)> NET_USE = new()
    {
        ["scout_military"] = (0, 3), ["scout_economy"] = (0, 3), ["scout_tech"] = (0, 3), ["scout_court"] = (0, 3),
        ["sabotage"] = (15, 8), ["incite"] = (15, 8), ["steal_tech"] = (35, 15), ["assassinate"] = (50, 30),
    };
    /// <summary>Folded into other missions (audit): sabotage can hit roads, incite can stir a feud.</summary>
    public static readonly HashSet<string> RETIRED = new() { "sabotage_roads", "stir_feud" };

    public static bool on(World s) => s != null && s.genVersion >= 4;

    [ModuleInitializer]
    internal static void Register()
    {
        if (!SPY_NET.missions.ContainsKey("separatism"))
            SPY_NET.missions["separatism"] = new SPY_NET_missions_T { name = "Support separatism", net = 60, days = 60.0, spies = 3, @base = 0.45, cost = 30, gold = 2000, desc = "Arm and pay the malcontents of their most restless region. If unrest there is high enough, it rises in a separatist revolt; otherwise unrest grows." };
    }

    // ---------------------------------------------------------------- roster
    public static List<Spy> roster(World s, Kingdom k)
    {
        if (k.spyRoster != null) return k.spyRoster;
        if (ReadScope.On) return new List<Spy>(); // screens never create the roster
        k.spyRoster = new List<Spy>();
        var rng = new Rng($"{s.seed}:spies:{k.id}");
        for (int i = 0; i < (int)k.spies; i++) k.spyRoster.Add(make(s, k, rng));
        if (k.spyAssign != null) foreach (var kv in k.spyAssign) for (int i = 0; i < (int)kv.Value; i++) { var x = make(s, k, rng); x.on = kv.Key; k.spyRoster.Add(x); }
        foreach (var m in k.spyMissions) { m.spyIds = new List<int>(); for (int i = 0; i < (int)m.spies; i++) { var x = make(s, k, rng); x.mission = m.id; k.spyRoster.Add(x); m.spyIds.Add(x.id); } }
        return k.spyRoster;
    }
    static Spy make(World s, Kingdom k, Rng rng)
    {
        bool f = rng.Chance(0.25);
        string first = Names.personName(rng, k.culture, f ? "f" : "m");
        string last = Names.dynastyName(rng, k.culture); if (last.StartsWith("House ")) last = last.Substring(6);
        return new Spy { id = s.nextId++, name = first + " " + last, female = f, born = s.day - rng.Int(20, 38) * DAYS_PER_YEAR, skill = rng.Int(1, 3) };
    }
    public static double age(World s, Spy x) => Math.Floor((s.day - x.born) / DAYS_PER_YEAR);
    public static IEnumerable<Spy> free(World s, Kingdom k) => roster(s, k).Where(x => x.on == null && x.mission == null);
    public static IEnumerable<Spy> agentsIn(World s, Kingdom k, int t) => roster(s, k).Where(x => x.on == t && x.mission == null);
    /// <summary>Keeps the old counters in step with the roster.</summary>
    public static void sync(World s, Kingdom k)
    {
        var r = roster(s, k);
        k.spies = r.Count(x => x.on == null && x.mission == null);
        var a = new IdMap<double>(); foreach (var x in r) if (x.on is int t && x.mission == null) a[t] = a[t] + 1;
        k.spyAssign = a.Count > 0 ? a : null;
    }
    public static Res recruit(World s, Kingdom k)
    {
        if (roster(s, k).Count >= Espionage.spyCapacity(s, k)) return Res.No($"Spy capacity reached ({Str(Espionage.spyCapacity(s, k))}). Build a Spy Guild.");
        if (k.res["gold"] < Espionage.SPY_COST_GOLD) return Res.No($"Requires {Str(Espionage.SPY_COST_GOLD)} gold.");
        k.res["gold"] -= Espionage.SPY_COST_GOLD;
        var rng = new Rng($"{s.seed}:spy:{s.nextId}:{k.id}");
        var x = make(s, k, rng); roster(s, k).Add(x); sync(s, k);
        return new SpyRes { ok = true, spy = x };
    }
    public sealed class SpyRes : Res { public Spy spy; }
    public static Res dismiss(World s, Kingdom k, int spyId)
    {
        var x = roster(s, k).FirstOrDefault(y => y.id == spyId); if (x == null) return Res.No("No such spy.");
        if (x.mission != null) return Res.No("This spy is on a mission.");
        k.spyRoster.Remove(x); sync(s, k); return Res.Ok();
    }
    /// <summary>Sets the number of agents working the network in t, moving the best free spies in and the weakest out.</summary>
    public static Res assign(World s, Kingdom k, int t, double n)
    {
        if (t == k.id || s.K(t)?.alive != true) return Res.No("Invalid target.");
        n = Math.Max(0, Math.Floor(n));
        var cur = agentsIn(s, k, t).OrderBy(x => x.skill).ThenBy(x => x.id).ToList();
        if (n > cur.Count)
        {
            var fr = free(s, k).OrderByDescending(x => x.skill).ThenBy(x => x.id).Take((int)n - cur.Count).ToList();
            if (fr.Count < n - cur.Count) return Res.No($"Only {Str(fr.Count)} free spies.");
            foreach (var x in fr) x.on = t;
        }
        else foreach (var x in cur.Take(cur.Count - (int)n)) x.on = null;
        sync(s, k); return Res.Ok();
    }
    public static Res assignSpy(World s, Kingdom k, int spyId, int? t)
    {
        var x = roster(s, k).FirstOrDefault(y => y.id == spyId); if (x == null) return Res.No("No such spy.");
        if (x.mission != null) return Res.No("This spy is on a mission.");
        if (t is int tt && (tt == k.id || s.K(tt)?.alive != true)) return Res.No("Invalid target.");
        x.on = t; sync(s, k); return Res.Ok();
    }

    // ---------------------------------------------------------------- odds
    public static double attack(World s, Kingdom k) => Or(k.mods.Get("spyAtt", 0), 0) + Economy.lvl(s.provinces[k.capital], "spy_guild");
    /// <summary>Counter-espionage tech, Spy Guild, the ruler's Intrigue (same scale as on attack) and a little for spies at home.</summary>
    public static double defence(World s, Kingdom T)
    {
        var r = s.chars[T.rulerId];
        return Or(T.mods.Get("spyDef", 0), 0) + Economy.lvl(s.provinces[T.capital], "spy_guild") + Math.Floor((r?.skills?["intrigue"] ?? 0) / 6) + Math.Min(3, T.spies * 0.25);
    }
    /// <summary>The province a mission acts in (for the capital's defence and the reports).</summary>
    public static int targetPid(World s, Kingdom T, string type)
    {
        if (AT_COURT.Contains(type)) return T.capital;
        if (type == "sabotage") { int f = T.provinces.FirstOrDefault(pid => s.provinces[pid].queue.Count > 0, -1); return f >= 0 ? f : T.capital; }
        if (type == "incite") return T.provinces.Select(pid => s.provinces[pid]).OrderBy(p => p.happiness).ThenBy(p => p.id).First().id;
        if (type == "separatism") return hotRegion(s, T)?.id ?? T.capital;
        return -1;
    }
    public static (double need, double cost) netUse(string type)
    {
        if (NET_USE.TryGetValue(type, out var u)) return u;
        var nm = Networks.NET_MISSIONS[type]; return nm != null ? (nm.net, nm.cost) : (0, 0);
    }
    public sealed class Odds { public double chance, @base, attDef, net, skill, extra, capital, spymaster; public double att, def; public int pid; }
    public static Odds odds(World s, Kingdom k, int target, string type, double nSpies)
    {
        var T = s.kingdoms[target]; var m = Espionage.MISSIONS[type];
        var o = new Odds { @base = m.@base, att = attack(s, k), def = defence(s, T) };
        o.attDef = o.@base * ATT_DEF_STEP * (o.att - o.def);
        var use = netUse(type); o.net = Math.Max(0, Networks.netOf(k, target) - use.need) / 200;
        o.spymaster = Networks.spymasterBonus(s, k);
        var best = free(s, k).OrderByDescending(x => x.skill).ThenBy(x => x.id).Take((int)Math.Max(m.spies, nSpies)).ToList();
        double avg = best.Count > 0 ? best.Average(x => x.skill) : 1;
        o.skill = SKILL_PER * (avg - 1);
        o.extra = EXTRA_SPY * Math.Max(0, nSpies - m.spies);
        o.pid = targetPid(s, T, type);
        o.capital = o.pid == T.capital && o.pid >= 0 ? -CAPITAL_DEF : 0;
        o.chance = Clamp(o.@base + o.attDef + o.net + o.spymaster + o.skill + o.extra + o.capital, 0.03, 0.95);
        return o;
    }
    public static string oddsWhy(Odds o)
    {
        string p(double v) => (v >= 0 ? "+" : "") + Str(Math.Round(v * 100)) + "%";
        var l = new List<string> { $"Base {Str(Math.Round(o.@base * 100))}%", $"Espionage {Str(o.att)} vs their defence {Str(o.def)}: {p(o.attDef)}" };
        if (o.net != 0) l.Add($"Network above need: {p(o.net)}");
        if (o.spymaster != 0) l.Add($"Spymaster: {p(o.spymaster)}");
        if (o.skill != 0) l.Add($"Spies' skill: {p(o.skill)}");
        if (o.extra != 0) l.Add($"Extra spies: {p(o.extra)}");
        if (o.capital != 0) l.Add($"Capital defence: {p(o.capital)}");
        l.Add($"Chance: {Str(Math.Round(o.chance * 100))}%");
        return string.Join("\n", l);
    }
    public static Res canMission(World s, Kingdom k, int t, string type)
    {
        if (RETIRED.Contains(type)) return Res.No("This mission is now part of another one.");
        var use = netUse(type);
        if (Networks.netOf(k, t) < use.need) { var T = s.kingdoms[t]; return Res.No($"Needs a network of {Str(use.need)} in {(!string.IsNullOrEmpty(T.@short) ? T.@short : T.name)} (you have {Str(Math.Floor(Networks.netOf(k, t)))})."); }
        if (type == "separatism" && hotRegion(s, s.kingdoms[t]) == null) return Res.No("They have no restless province outside their capital.");
        return Res.Ok();
    }
    /// <summary>Takes the best free spies for a mission; returns their ids.</summary>
    public static List<int> take(World s, Kingdom k, SpyMission m, double n)
    {
        var best = free(s, k).OrderByDescending(x => x.skill).ThenBy(x => x.id).Take((int)n).ToList();
        foreach (var x in best) x.mission = m.id;
        sync(s, k); return best.Select(x => x.id).ToList();
    }

    // ---------------------------------------------------------------- outcomes
    /// <summary>A mission ends: survivors come home (and learn on success); `lost` spies are caught or killed.</summary>
    public static List<Spy> finish(World s, Kingdom k, SpyMission m, bool success, double lost, Rng rng)
    {
        var team = roster(s, k).Where(x => x.mission == m.id).OrderBy(x => x.id).ToList();
        var gone = new List<Spy>();
        for (int i = 0; i < lost && team.Count > 0; i++) { var x = rng.Pick(team); team.Remove(x); gone.Add(x); k.spyRoster.Remove(x); }
        foreach (var x in team) { x.mission = null; x.missions++; if (success) x.skill = Math.Min(MAX_SKILL, x.skill + 1); }
        sync(s, k); return gone;
    }
    /// <summary>The victim caught spies of k: punitive casus belli, a border incident, prestige and a fine.</summary>
    public static string caught(World s, Kingdom k, Kingdom T, string what, double skill, bool grave)
    {
        if (!Networks.isNetMission(what) || what == "separatism")
            CasusBelli.addClaim(s, T.id, k.id, "retribution", null, $"caught spying ({(Espionage.MISSIONS[what]?.name ?? what).ToLowerInvariant()})");
        CasusBelli.addIncident(s, T.id, k.id);
        k.prestige = Or(k.prestige, 0) - (grave ? CAUGHT_PRESTIGE_GRAVE : CAUGHT_PRESTIGE);
        T.prestige = Or(T.prestige, 0) + VICTIM_PRESTIGE;
        double fine = Math.Min(Math.Max(0, k.res["gold"]), FINE_PER_SKILL * Math.Max(1, skill));
        if (fine > 0) { Coin.book(s, k, -fine); Coin.book(s, T, fine); }
        History.bump(s, "spy.caught", 1, k);
        return fine > 0 ? $" {T.name} demands {Str(Round(fine))} gold in reparation." : "";
    }
    /// <summary>Counter-espionage caught one agent of k working in T.</summary>
    public static Spy agentCaught(World s, Kingdom k, Kingdom T, string fate, Rng rng)
    {
        var ag = agentsIn(s, k, T.id).OrderBy(x => x.id).ToList(); if (ag.Count == 0) return null;
        var x = rng.Pick(ag);
        if (fate != "traded") k.spyRoster.Remove(x); else x.on = null;
        sync(s, k);
        caught(s, k, T, "agent", x.skill, false);
        return x;
    }

    // ---------------------------------------------------------------- separatism
    /// <summary>The restless region: the non-capital province with the most unrest, plus its restless neighbours.</summary>
    public static Province hotRegion(World s, Kingdom T)
    {
        Province best = null;
        foreach (var pid in T.provinces) { var p = s.provinces[pid]; if (pid == T.capital || p.controller != T.id) continue; if (best == null || p.unrest > best.unrest || (p.unrest == best.unrest && p.id < best.id)) best = p; }
        return best;
    }
    public const double SEPARATISM_UNREST = 50, SEPARATISM_PUSH = 40;
    public static string separatism(World s, Kingdom k, Kingdom T, Rng rng)
    {
        History.bump(s, "spy.separatismTried", 1, k); // 2.2.4 journal
        var p = hotRegion(s, T); if (p == null) return $"Our agents in {T.name} found no restless province.";
        if (p.unrest >= SEPARATISM_UNREST && T.provinces.Count >= 3)
        {
            var region = new List<int> { p.id };
            foreach (var n in p.neighbors) { var q = s.provinces[n.id]; if (region.Count < 3 && q.owner == T.id && q.controller == T.id && q.id != T.capital && q.unrest >= SEPARATISM_UNREST * 0.6) region.Add(q.id); }
            var reb = Rebellion.spawnRebellion(s, T, "separatist", rng, new Rebellion.SpawnOpts { provinces = region });
            if (reb != null)
            {
                History.bump(s, "spy.separatism", 1, k);
                foreach (var pid in region) s.provinces[pid].unrest = 40;
                return $"With our gold and arms, {region.Count} province{(region.Count > 1 ? "s" : "")} of {T.name} rose as {reb.name}.";
            }
        }
        p.unrest = Math.Min(150, p.unrest + SEPARATISM_PUSH); p.happiness = Math.Max(0, p.happiness - 10);
        return $"Our agents fanned the separatists of {p.name} ({T.name}); unrest is rising.";
    }

    // ---------------------------------------------------------------- monthly
    /// <summary>Spies age and retire at 60; a forged claim against us is exposed automatically when we have a network in the forger.</summary>
    public static void monthly(World s)
    {
        if (!on(s)) return;
        foreach (var k in s.kingdoms)
        {
            if (!k.alive || k.id < 0) continue;
            var r = roster(s, k);
            if (r.RemoveAll(x => x.mission == null && age(s, x) >= RETIRE_AGE) > 0) sync(s, k);
            if (s.claims == null) continue;
            foreach (var c in s.claims.Where(c => c.target == k.id && c.fabricated && c.until > s.day).ToList())
            {
                var F = s.K(c.holder); if (F?.alive != true || Networks.netOf(k, F.id) < AUTO_EXPOSE_NET) continue;
                s.claims.Remove(c);
                Standing.addHonor(s, F, HONOR["breakSevere"], "caught forging claims");
                CasusBelli.addClaim(s, k.id, F.id, "retribution", null, "forged a claim against us");
                History.chronicle(s, "intrigue", $"{k.name} exposed a claim forged by {F.name}.", new[] { k.id, F.id }, 2);
                History.bump(s, "spy.exposed", 1, k);
                if (k.isPlayer) History.notify(s, $"Our network in {F.name} exposed a claim they forged against us. It is void.", "info", "spy");
            }
        }
    }
}

public sealed partial class Spy
{
    public int id;
    public string name;
    public bool female;
    public double born;
    public double skill;
    public double missions;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public int? on;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public int? mission;
}
public sealed partial class Kingdom
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public List<Spy> spyRoster;
}
public sealed partial class SpyMission
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public List<int> spyIds;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public int? pid;
}
