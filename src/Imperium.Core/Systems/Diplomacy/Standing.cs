namespace Imperium.Sim;

/// <summary>diplomacy/standing.js (1.4): honour, threat, Great Power score and status.</summary>
public static class Standing
{
    public static void addHonor(World state, Kingdom k, double delta, string why = null)
    {
        if (k == null || k.id < 0) return;
        k.honor = Clamp((k.honor ?? HONOR["start"]) + delta, HONOR["min"], HONOR["max"]);
        if (state.stats != null) { var t = state.stats.honorWhy ??= new NumMap(); var w = why ?? (delta > 0 ? "regain/other gain" : "pillage/other"); t[w] = Round((Or(t[w], 0) + delta) * 10) / 10; }
        if (delta <= -5 && why != null) (k.honorLog ??= new List<KingdomsHonorLog>()).Add(new KingdomsHonorLog { day = state.day, v = delta, why = why });
        if (k.honorLog?.Count > 12) k.honorLog.RemoveAt(0);
    }
    public static void addThreat(World state, Kingdom k, double delta, string why = null)
    {
        if (k == null || k.id < 0) return;
        k.threat = Clamp(Or(k.threat, 0) + delta, 0, THREAT["max"]);
        if (delta >= 2 && why != null) (k.threatLog ??= new List<KingdomsThreatLog>()).Add(new KingdomsThreatLog { day = state.day, v = delta, why = why });
        if (k.threatLog?.Count > 12) k.threatLog.RemoveAt(0);
    }
    public static double honorAcceptance(Kingdom k) { double h = k.honor ?? HONOR["start"]; return h >= 50 ? (h - 50) * HONOR["accUp"] : (h - 50) * HONOR["accDown"]; }
    public static bool honorRefuses(Kingdom k) => (k.honor ?? HONOR["start"]) < HONOR["refuseBelow"];

    static NumMap markers(World state, Kingdom k)
    {
        double mil = Actions.militaryPower(state, k.id); foreach (var v in Treaties.vassalsOf(state, k.id)) mil += Actions.militaryPower(state, v) * GREAT_POWER.vassalMilitary;
        double pop = 0, land = 0;
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; pop += Or(p.pop, 0) + Or(p.nobles, 0) * (GREAT_POWER.nobleWeight - 1); land += p.coreOf?.Contains(k.id) == true ? 1 : GREAT_POWER.nonCoreLand; }
        double tech = 0; if (k.techs != null) foreach (var kv in k.techs) tech += kv.Value;
        return NumMap.Of(("military", mil), ("economy", Math.Max(0, Or(k.stats?.prod?["gold"] ?? 0, 0) * 30)), ("population", pop), ("land", land), ("tech", tech), ("prestige", Math.Max(0, Or(k.prestige, 0))));
    }
    public static IdMap<double> powerScores(World state)
    {
        double key = Math.Floor(state.day / 30.0);
        if (state._power != null && state._power.key == key) return state._power.scores;
        var alive = state.kingdoms.Where(k => k.alive && k.id >= 0).ToList();
        var M = new List<(int id, NumMap x)>(); foreach (var k in alive) M.Add((k.id, markers(state, k)));
        var avg = new NumMap();
        foreach (var kv in GREAT_POWER.weights) { double s = 0; foreach (var (_, x) in M) s += x[kv.Key]; avg[kv.Key] = Math.Max(1e-6, s / Math.Max(1, alive.Count)); }
        var scores = new IdMap<double>();
        foreach (var (id, x) in M) { double s = 0; foreach (var kv in GREAT_POWER.weights) s += kv.Value * x[kv.Key] / avg[kv.Key]; scores[id] = Round(s * 100) / 100; }
        if (!ReadScope.On) state._power = new Power { key = key, scores = scores }; // month-keyed: a screen must not fix this month's value early
        return scores;
    }
    public static double powerScore(World state, int kid) => Or(powerScores(state)[kid], 0);
    public static double powerShare(World state, int kid) { var s = powerScores(state); double tot = 0; foreach (var kv in s) tot += kv.Value; tot = Or(tot, 1); return Or(s[kid], 0) / tot; }
    public static NumMap markersOf(World state, Kingdom k) => markers(state, k);
    public readonly record struct Thresholds(double n, double withThreat, double alone);
    public static Thresholds coalitionThresholds(World state)
    {
        var s = powerScores(state); double tot = 0; foreach (var kv in s) tot += kv.Value; tot = Or(tot, 1);
        double n = 0; foreach (var kv in s) if (kv.Value / tot >= COALITION.realPowerMin) n++; n = Math.Max(1, n);
        double at(NumMap r) => Clamp(r["mult"] / n, r["min"], r["max"]);
        return new Thresholds(n, at(COALITION.withThreat), at(COALITION.alone));
    }
    public static Federation grandFederationOf(World state, int kid) { if (state.federations != null) foreach (var f in state.federations) if (f.leader == kid && Or(f.vault?.level ?? 0, 0) >= FED.at["grand"]) return f; return null; }
    public static bool coalitionWorthy(World state, Kingdom D)
    {
        var G = grandFederationOf(state, D.id);
        double sh; if (G != null) { sh = 0; foreach (var m in G.members) sh += powerShare(state, m); } else sh = powerShare(state, D.id);
        var T = coalitionThresholds(state);
        bool gp = isGreatPower(state, D.id) || G != null; var S = GREAT_POWER.suspicion;
        double th = COALITION.threat - (gp ? S["threatEase"] : 0), m2 = gp ? S["shareMult"] : 1;
        return (Or(D.threat, 0) >= th && sh >= T.withThreat * m2) || sh >= T.alone * m2;
    }
    public static bool coalitionCanEnd(World state, Kingdom D) => Or(D.threat, 0) < COALITION.leaveBelow && powerShare(state, D.id) < coalitionThresholds(state).alone;
    public static bool gpEligible(World state, Kingdom k)
    {
        if (!k.alive || Treaties.overlordOf(state, k.id) != null) return false;
        if (k.regent != null || Wars.warsOf(state, k.id).Any(w => w.goal == "civil_war")) return false;
        return k.provinces.Count >= GREAT_POWER.minProvinces && k.stability > GREAT_POWER.minStability;
    }
    public static double gpCount(World state) => state.settings?.size == "large" || state.settings?.size == "extreme" ? GREAT_POWER.countLarge : GREAT_POWER.count;
    public static bool isGreatPower(World state, int kid) => state.greatPowers?.Contains(kid) ?? false;
    public static void greatPowersYearly(World state)
    { using var __prof = Imperium.Core.Prof.S("greatPowersYearly");
        var sc = powerScores(state);
        var ranked = state.kingdoms.Where(k => gpEligible(state, k)).OrderByDescending(k => Or(sc[k.id], 0)).ThenBy(k => k.id).Take((int)gpCount(state)).Select(k => k.id).ToList();
        var old = state.greatPowers ?? new List<int>();
        var next = new List<int>();
        foreach (var k in state.kingdoms)
        {
            if (!k.alive) { k.gpChecks = 0; continue; }
            bool inTop = ranked.Contains(k.id);
            k.gpChecks = inTop ? Or(k.gpChecks, 0) + 1 : 0;
            if (old.Contains(k.id))
            {
                if (inTop) { next.Add(k.id); k.gpGrace = 0; }
                else if (k.alive && Or(k.gpGrace, 0) < GREAT_POWER.graceYears && gpEligible(state, k)) { k.gpGrace = Or(k.gpGrace, 0) + 1; next.Add(k.id); }
                else { k.gpGrace = 0; dropGreatPower(state, k); }
            }
            else if (inTop && k.gpChecks >= GREAT_POWER.needChecks) { next.Add(k.id); History.chronicle(state, "great_power", $"{k.name} is now counted among the Great Powers.", new[] { k.id }, 3); }
        }
        state.greatPowers = next;
    }
    static void dropGreatPower(World state, Kingdom k)
    {
        History.chronicle(state, "great_power", $"{k.name} is no longer a Great Power.", new[] { k.id }, 2);
        state.treaties = state.treaties.Where(t => !(t.a == k.id && (t.type == "gp_tribute" || t.type == "sphere"))).ToList();
    }
    public const double HONOR_DRIFT = 0.02, RELEASE_HONOR_MIN = 1000;
    public static void standingMonthly(World state)
    { using var __prof = Imperium.Core.Prof.S("standingMonthly");
        foreach (var k in state.kingdoms)
        {
            if (!k.alive || k.id < 0) continue;
            if (k.honor == null) k.honor = HONOR["start"];
            if (state.day - (k.lastTreatyBreak ?? -1e9) > HONOR["goodYears"] * DPY) addHonor(state, k, 1 / (HONOR["goodYears"] * 12));
            if (state.genVersion >= 4) { double h = k.honor ?? HONOR["start"]; k.honor = h + (HONOR["start"] - h) * HONOR_DRIFT; } // 2.2: honour drifts back toward 50 (2% of the gap a month)
            bool peace = Wars.warsOf(state, k.id).Count == 0;
            addThreat(state, k, -(THREAT["decayYear"] + (peace ? THREAT["peaceDecayYear"] : 0)) / 12);
            if (isGreatPower(state, k.id)) k.prestige = Or(k.prestige, 0) + GREAT_POWER.prestigePerMonth;
        }
    }
    public static void gpSuspectMonthly(World state)
    { using var __prof = Imperium.Core.Prof.S("gpSuspectMonthly");
        var o = new OMap<double>();
        foreach (var g in state.greatPowers ?? new List<int>())
        {
            var G = state.K(g); if (G == null || !G.alive) continue;
            foreach (var n in NewGame.neighborsOf(state, G)) if (state.K(n)?.alive == true && n != g) o[n + ":" + g] = 1;
        }
        state.gpSuspect = o;
    }
}
