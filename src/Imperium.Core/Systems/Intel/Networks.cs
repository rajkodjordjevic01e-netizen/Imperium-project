namespace Imperium.Sim;

/// <summary>intel/networks.js: spy networks, spymaster, network missions, counter-espionage.</summary>
public static partial class Networks
{
    public static OMap<SPY_NET_missions_T> NET_MISSIONS => SPY_NET.missions;
    public static bool isNetMission(string type) => type != null && NET_MISSIONS[type] != null;

    public static Character spymasterOf(World state, Kingdom k)
    {
        var c = k.spymaster != null ? state.chars[k.spymaster.Value] : null;
        if (c != null && c.alive && c.kingdomId == k.id && c.id != k.rulerId) return c;
        var best = Chars.courtOf(state, k).Where(x => x.alive && x.id != k.rulerId && Chars.isAdult(state, x)).OrderByDescending(x => x.skills["intrigue"]).ThenBy(x => x.id).FirstOrDefault();
        k.spymaster = best?.id;
        return best;
    }
    public static Res setSpymaster(World state, Kingdom k, int cid)
    {
        var c = state.chars[cid];
        if (c == null || !c.alive || c.kingdomId != k.id || c.id == k.rulerId || !Chars.isAdult(state, c)) return Res.No("Choose an adult courtier.");
        k.spymaster = cid; return Res.Ok();
    }
    public static double spymasterSkill(World state, Kingdom k) => Or(spymasterOf(state, k)?.skills["intrigue"] ?? 0, 0);
    public static double spymasterBonus(World state, Kingdom k) => spymasterSkill(state, k) * SPY_NET.spymasterPerSkill;

    public static double netOf(Kingdom k, int t) => k.spyNet != null && k.spyNet.TryGetValue(t, out var v) ? Or(v, 0) : 0;
    public static double agentsOn(Kingdom k, int t) => k.spyAssign != null && k.spyAssign.TryGetValue(t, out var v) ? Or(v, 0) : 0;
    public static double agentsAssigned(Kingdom k) { double s = 0; if (k.spyAssign != null) foreach (var kv in k.spyAssign) s += kv.Value; return s; }
    public static Res assignAgents(World state, Kingdom k, int t, double n)
    {
        if (Spies.on(state)) return Spies.assign(state, k, t, n);
        if (t == k.id || state.K(t)?.alive != true) return Res.No("Invalid target.");
        n = Math.Max(0, ToInt32(n)); double cur = agentsOn(k, t);
        if (n - cur > k.spies) return Res.No($"Only {Str(k.spies)} free spies.");
        k.spies -= n - cur; k.spyAssign ??= new();
        if (n != 0) k.spyAssign[t] = n; else k.spyAssign.Remove(t);
        return Res.Ok();
    }
    public static void spendNet(Kingdom k, int t, double v) { if (v > 0 && netOf(k, t) > 0) loseNet(k, t, v); }
    static void loseNet(Kingdom k, int t, double v) { k.spyNet ??= new(); k.spyNet[t] = Math.Max(0, netOf(k, t) - v); }

    public static void networksMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("networksMonthly");
        foreach (var k in Live(state.kingdoms))
        {
            if (!k.alive || k.id < 0) continue;
            k.spyNet ??= new();
            if (Spies.on(state)) { bool ch = false; foreach (var x in Spies.roster(state, k)) if (x.on is int xt && state.K(xt)?.alive != true) { x.on = null; ch = true; } if (ch) Spies.sync(state, k); }
            else if (k.spyAssign != null) foreach (var t in k.spyAssign.Keys()) if (state.K(t)?.alive != true) { k.spies += k.spyAssign[t]; k.spyAssign.Remove(t); }
            double grow = SPY_NET.perSpyMonth * (1 + spymasterBonus(state, k) * 3);
            // JS: new Set([...Object.keys(spyNet), ...Object.keys(spyAssign)]): net keys ascending, then new assign keys ascending
            var keys = k.spyNet.Keys(); var seenK = new HashSet<int>(keys); if (k.spyAssign != null) foreach (var t in k.spyAssign.Keys()) if (seenK.Add(t)) keys.Add(t);
            foreach (var t in keys)
            {
                double n = agentsOn(k, t);
                k.spyNet[t] = Clamp(netOf(k, t) + (n != 0 ? grow * n : -SPY_NET.decayMonth), 0, SPY_NET.maxNet);
                if (k.spyNet[t] == 0 && n == 0) k.spyNet.Remove(t);
                if (n != 0) counterEspionage(state, k, state.kingdoms[t], rng);
            }
            var sm = spymasterOf(state, k);
            if (sm != null) foreach (var R in Live(state.kingdoms))
            {
                if (!R.alive || R.id == k.id || netOf(R, k.id) < 60 || spymasterSkill(state, R) <= sm.skills["intrigue"]) continue;
                if (rng.Chance(0.01))
                {
                    foreach (var t in k.spyNet.Keys()) k.spyNet[t] *= 0.7;
                    R.spyNet[k.id] = Math.Min(100, netOf(R, k.id) + 20);
                    k.spymaster = null;
                    if (k.isPlayer) History.notify(state, $"Your spymaster {sm.name} was turned by {R.name}. Your networks are compromised.", "warning", "spy");
                    break;
                }
            }
        }
    }
    static void counterEspionage(World state, Kingdom k, Kingdom T, Rng rng)
    {
        double def = 0.01 + 0.004 * (Or(T.mods?.Get("spyDef", 0) ?? 0, 0) + (T.personality == "defender" ? 3 : 0)) + 0.002 * spymasterSkill(state, T);
        double risk = Clamp(def * agentsOn(k, T.id) * (1 - spymasterBonus(state, k)), 0, 0.3);
        if (!rng.Chance(risk)) return;
        double lo = SPY_NET.caughtLoss[0], hi = SPY_NET.caughtLoss[1]; loseNet(k, T.id, lo + rng.Int(0, hi - lo));
        var fate = rng.Pick(new[] { "executed", "turned", "traded" });
        Spy who = null;
        if (Spies.on(state)) who = Spies.agentCaught(state, k, T, fate, rng);
        else if (fate != "traded") { k.spyAssign[T.id] = k.spyAssign[T.id] - 1; if (k.spyAssign[T.id] == 0) k.spyAssign.Remove(T.id); }
        if (fate == "turned") { T.spyNet ??= new(); T.spyNet[k.id] = Math.Min(100, netOf(T, k.id) + 15); }
        Relations.remember(state, T.id, k.id, "spy_caught", 0.5);
        if (k.isPlayer) History.notify(state, $"{(who != null ? "Your agent " + who.name : "One of your agents")} in {T.name} was caught and {(fate == "turned" ? "turned against you" : fate)}.", "warning", "spy");
        if (T.isPlayer) History.notify(state, $"Counter-espionage caught an agent of {k.name}; he was {fate}.", "info", "spy");
    }

    public static Res canNetMission(World state, Kingdom k, int t, string type)
    {
        var m = type != null ? NET_MISSIONS[type] : null; var T = state.K(t);
        if (m == null || T == null || !T.alive || t == k.id) return Res.No("Invalid mission.");
        if (netOf(k, t) < m.net) return Res.No($"Needs a network of {Str(m.net)} in {(!string.IsNullOrEmpty(T.@short) ? T.@short : T.name)} (you have {Str(Math.Floor(netOf(k, t)))}).");
        if (m.gold != null && m.gold != 0 && k.res["gold"] < m.gold) return Res.No($"Needs {Str(m.gold.Value)} gold.");
        if (type == "steal_vault" && !(Treaties.federationOf(state, t)?.vault?.gold > 0)) return Res.No("They have no federation vault to rob.");
        if (type == "bribe_baron" || type == "stir_feud") { var hs = Houses.housesOf(state, T); if (hs.Count < (type == "stir_feud" ? 2 : 1)) return Res.No("They have no noble houses to work on."); }
        if (type == "expose_fabrication" && !(state.claims ?? new()).Any(c => c.holder == t && c.target == k.id && c.fabricated && c.until > state.day)) return Res.No("They hold no forged claim against you that we know of.");
        if (type == "sabotage_roads" && !T.provinces.Any(pid => state.provinces[pid].buildings["roads"] > 0)) return Res.No("They have no roads.");
        return Res.Ok();
    }
    public static double missionDays(SPY_NET_missions_T m, double seed = 0)
    {
        if (m.days is List<double> d) return d[0] + (seed % (d[1] - d[0] + 1));
        return Convert.ToDouble(m.days);
    }
    public static void payNetMission(World state, Kingdom k, int t, string type) { var m = NET_MISSIONS[type]; loseNet(k, t, m.cost); if (m.gold != null && m.gold != 0) k.res["gold"] -= m.gold.Value; }
    public static double netChanceBonus(World state, Kingdom k, int t, string type) => spymasterBonus(state, k) + Math.Max(0, netOf(k, t) - NET_MISSIONS[type].net) / 200;

    public static string applyNetMission(World state, Kingdom k, Kingdom T, SpyMission m, Rng rng)
    {
        string none(string why) => $"Our agents in {T.name} found nothing to do: {why}.";
        var border = T.provinces.Where(pid => pid != T.capital && state.provinces[pid].neighbors.Any(n => state.provinces[n.id].owner == k.id)).ToList();
        switch (m.type)
        {
            case "fabricate_claim":
                {
                    var pool = border.Count > 0 ? border : T.provinces.Where(x => x != T.capital).ToList();
                    int pid = pool.Count > 0 ? pool[0] : T.provinces[0];
                    CasusBelli.addClaim(state, k.id, T.id, "claim", new List<int> { pid }, "forged documents", false, true);
                    return $"Our forgers produced a claim on {state.provinces[pid].name} ({T.name}).";
                }
            case "bribe_baron":
                {
                    if (Houses.housesOf(state, T).Count == 0) return none("no noble houses");
                    var h = rng.Pick(Houses.housesOf(state, T)); Houses.addGrievance(state, h, 15, "bribed by foreign agents");
                    return $"{h.name} of {T.name} took our gold and turns against its king.";
                }
            case "stir_feud":
                {
                    var hs = Houses.housesOf(state, T); if (hs.Count < 2) return none("too few noble houses"); var a = rng.Pick(hs); var b = rng.Pick(hs.Where(x => x != a).ToList());
                    PrivateWars.addGrudge(state, a, b, 20);
                    return $"Our agents turned {a.name} and {b.name} of {T.name} against each other.";
                }
            case "steal_vault":
                {
                    var f = Treaties.federationOf(state, T.id); if (f?.vault == null || f.vault.gold == 0) return none("no vault to rob");
                    double g = Round(f.vault.gold * 0.05 * (f.vault.level >= FED.at["theft"] ? FED.theftMult : 1));
                    f.vault.gold -= g; Coin.book(state, k, g);
                    return $"Our thieves took {Str(g)} gold from the vault of the {f.name}.";
                }
            case "sabotage_roads":
                {
                    if (!T.provinces.Any(pid => state.provinces[pid].buildings["roads"] > 0)) return none("no roads left");
                    var p = state.provinces[T.provinces.Where(pid => state.provinces[pid].buildings["roads"] > 0).OrderByDescending(pid => state.provinces[pid].buildings["roads"]).First()];
                    p.buildings["roads"] -= 1; T.modsDirty = true;
                    return $"Saboteurs wrecked the roads of {p.name} ({T.name}).";
                }
            case "expose_fabrication":
                {
                    var forged = (state.claims ?? new()).Where(c => c.holder == T.id && c.target == k.id && c.fabricated).ToList();
                    state.claims = state.claims.Where(c => !forged.Contains(c)).ToList();
                    Standing.addHonor(state, T, HONOR["breakSevere"], "caught forging claims");
                    CasusBelli.addClaim(state, k.id, T.id, "retribution", null, "forged a claim against us");
                    foreach (var o in state.kingdoms) if (o.alive && o.id != T.id) Relations.adjust(state, o.id, T.id, hostility: -CB_RULES.exposureRelations * 0.1);
                    History.chronicle(state, "intrigue", $"{k.name} exposed claims forged by {T.name}.", new[] { k.id, T.id }, 2);
                    return $"We exposed {forged.Count} forged claim(s) of {T.name}; they are void.";
                }
            case "separatism":
                return Spies.separatism(state, k, T, rng);
            case "false_intel":
                T.falseIntel = NumMap.Of(("about", (double)k.id), ("mult", m.dir == "weak" ? 0.7 : 1.3), ("until", state.day + DAYS_PER_YEAR));
                return $"{T.name} now believes our armies are {(m.dir == "weak" ? "weaker" : "stronger")} than they are.";
            case "poison_wells":
                {
                    var p = state.provinces[(border.Count > 0 ? border : T.provinces)[0]];
                    p.pop = Round(p.pop * 0.97); p.unrest = Math.Min(150, Or(p.unrest, 0) + 30); p.happiness = Math.Max(0, Or(p.happiness, 50) - 15);
                    T.res["food"] = Math.Max(0, Or(T.res["food"], 0) * 0.9);
                    return $"The wells of {p.name} ({T.name}) are fouled; sickness and hunger spread.";
                }
        }
        return "";
    }
    public static void exposeNetMission(World state, Kingdom k, Kingdom T, SpyMission m, Rng rng)
    {
        double lo = SPY_NET.caughtLoss[0], hi = SPY_NET.caughtLoss[1]; loseNet(k, T.id, lo + rng.Int(0, hi - lo));
        CasusBelli.addClaim(state, T.id, k.id, "retribution", null, $"caught plotting ({NET_MISSIONS[m.type].name.ToLowerInvariant()})");
        if (m.type == "poison_wells")
        {
            Standing.addHonor(state, k, HONOR["breakSevere"], "poisoned wells");
            foreach (var o in state.kingdoms) if (o.alive && o.id != k.id) Relations.adjust(state, o.id, k.id, hostility: 10);
            History.chronicle(state, "intrigue", $"Agents of {k.name} were caught poisoning wells in {T.name}.", new[] { k.id, T.id }, 3);
        }
        if (m.type == "fabricate_claim" && state.claims != null) state.claims = state.claims.Where(c => !(c.holder == k.id && c.target == T.id && c.fabricated && c.day >= state.day - 1)).ToList();
    }
    public static double falseIntelMult(World state, int obs, int target)
    {
        var f = state.K(obs)?.falseIntel;
        return f != null && f["about"] == target && f["until"] > state.day ? f["mult"] : 1;
    }
}
