// 1.4.6 AI 3 "The Reckoner": personality, explain, memory, perception, model (the Rule Model), security, peace prices
// and the chosen rival. Ports of ai/personality.js, explain.js, memory.js, perception.js, model.js, security.js,
// peaceprice.js and rival.js; function names kept.
using static Imperium.Sim.Treaties;
using static Imperium.Sim.Relations;
using static Imperium.Sim.Actions;
using static Imperium.Sim.Combat;
namespace Imperium.Sim;

public static partial class Ai
{
    // ================================================================ personality.js
    static readonly Dictionary<string, Func<TRAIT_WEIGHTS_T, double?>> TW = new()
    {
        ["aggression"] = t => t.aggression, ["greed"] = t => t.greed, ["piety"] = t => t.piety,
        ["honour"] = t => t.honour, ["patience"] = t => t.patience, ["risk"] = t => t.risk,
    };
    static double WR0 => WEIGHT_RANGE[0];
    static double WR1 => WEIGHT_RANGE[1];
    public static NumMap weightsFor(World state, Kingdom k)
    {
        var w = new NumMap(); foreach (var key in PERSONALITY_KEYS) w[key] = 1;
        var ruler = state.chars.Get(k.rulerId);
        if (ruler?.traits != null)
            foreach (var t in ruler.traits)
                if (TRAIT_WEIGHTS.TryGetValue(t, out var tw)) foreach (var key in PERSONALITY_KEYS) { var v = TW[key](tw); if (v != null) w[key] = w[key] + v.Value; }
        var tradKey = !string.IsNullOrEmpty(k.tradition) ? k.tradition : k.personality;
        if (tradKey != null && TRADITION.TryGetValue(tradKey, out var trad)) foreach (var kv in trad) w[kv.Key] = w[kv.Key] + kv.Value;
        foreach (var key in PERSONALITY_KEYS) w[key] = Round(Clamp(w[key], WR0, WR1) * 100) / 100;
        return w;
    }
    public static string labelFor(NumMap w, string tradition)
    {
        string best = !string.IsNullOrEmpty(tradition) ? tradition : "diplomat"; double bv = double.NegativeInfinity;
        foreach (var (a, sig) in ARCHETYPE_SIGNATURE)
        {
            double v = 0; foreach (var kv in sig) v += kv.Value * (w[kv.Key] - 1);
            if (a == tradition) v += 0.05;
            if (v > bv + 1e-9) { bv = v; best = a; }
        }
        return best;
    }
    public static bool refreshPersonality(World state, Kingdom k, Mind mind)
    {
        if (mind.rulerId == k.rulerId && mind.pers != null) return false;
        if (string.IsNullOrEmpty(k.tradition)) k.tradition = !string.IsNullOrEmpty(k.personality) ? k.personality : "diplomat";
        mind.pers = weightsFor(state, k);
        mind.rulerId = k.rulerId;
        var label = labelFor(mind.pers, k.tradition);
        if (label != k.personality) k.personality = label;
        return true;
    }
    static double lerp(double a, double b, double t) => a + (b - a) * t;
    internal static double P(NumMap pers, string key) => pers != null && pers.Has(key) ? pers[key] : 1;
    public static double horizonOf(NumMap pers)
    {
        double p = P(pers, "patience");
        return Round(p <= 1 ? lerp(HORIZON["min"], HORIZON["base"], (p - WR0) / (1 - WR0)) : lerp(HORIZON["base"], HORIZON["max"], (p - 1) / (WR1 - 1)));
    }
    public static double gloryOf(NumMap pers, NumMap knobs) => Math.Max(0, knobs["glory"] + PERSONALITY_EFFECT.glory["aggression"] * (P(pers, "aggression") - 1));
    public static double greedOf(NumMap pers) => 1 + PERSONALITY_EFFECT.wealth["greed"] * Clamp(P(pers, "greed") - 1, -1, 1);
    public static double revoltLimitOf(NumMap pers, NumMap knobs)
    {
        double lo = PERSONALITY_EFFECT.revolt[0], hi = PERSONALITY_EFFECT.revolt[1], r = P(pers, "risk");
        return r <= 1 ? lerp(lo, knobs["revoltLimit"], (r - WR0) / (1 - WR0)) : lerp(knobs["revoltLimit"], hi, (r - 1) / (WR1 - 1));
    }
    public static double minOddsOf(NumMap pers, NumMap knobs)
    {
        double hi = PERSONALITY_EFFECT.odds[0], lo = PERSONALITY_EFFECT.odds[1], r = P(pers, "risk");
        return r <= 1 ? lerp(hi, knobs["minOdds"], (r - WR0) / (1 - WR0)) : lerp(knobs["minOdds"], lo, (r - 1) / (WR1 - 1));
    }
    public static double tasteOf(double w) => Clamp(0.5 + 0.75 * (w - 0.4), 0.5, 2);

    // ================================================================ explain.js
    public static readonly OMap<string> PLAN_NAMES = new() { ["develop"] = "Develop the realm", ["conquest"] = "Conquer", ["prepare"] = "Prepare a war on", ["war"] = "Win the war", ["coalition"] = "Contain", ["freedom"] = "Break free from", ["defend"] = "Defend the realm" };
    public static string planLabel(World state, string type, int? target)
    {
        if (type == null) return PLAN_NAMES["develop"];
        var T = target != null ? state.K(target.Value) : null;
        var n = PLAN_NAMES.TryGetValue(type, out var nm) ? nm : type;
        return T != null ? $"{n} {(string.IsNullOrEmpty(T.@short) ? T.name : T.@short)}" : n;
    }
    public static string planLabel(World state, Plan plan) => plan == null ? PLAN_NAMES["develop"] : planLabel(state, plan.type, plan.target);
    public static void decide(World state, Kingdom k, Mind mind, string area, string text, string why = "", double? worth = null, bool quiet = false)
    {
        var entry = new KingdomsMindLog { d = state.day, m = area, t = text, w = why, g = planLabel(state, mind.plan) };
        if (worth != null) entry.s = Round(worth.Value);
        (mind.log ??= new()).Add(entry);
        int max = (int)MIND["logSize"];
        if (mind.log.Count > max) mind.log.RemoveRange(0, mind.log.Count - max);
        if (!quiet) History.activity(state, k.id, text, why);
        else state._dev?.Add(new DevLogEntry(state.day, k.id, area, text, why));
    }
    public static List<string> describeGoals(World state, int? viewer, Kingdom k)
    {
        if (k?.mind == null) return k?.isPlayer == true ? new List<string>() : new List<string> { "Unknown intentions" };
        if (!knowsGoals(state, viewer, k.id)) return new List<string> { "Unknown intentions" };
        var p = k.mind.plan;
        return new List<string> { $"{planLabel(state, p)}{(!string.IsNullOrEmpty(p?.why) ? ": " + p.why : "")}" };
    }

    // ================================================================ memory.js
    public static MindMemory emptyMemory() => new() { lost = new(), bonds = new() };
    public static void rememberLoss(World state, int kid, int pid)
    {
        var mem = state.K(kid)?.mind?.memory; if (mem == null) return;
        mem.lost[pid] = state.day;
    }
    public static List<Province> lostLand(World state, Kingdom k)
    {
        var mem = k.mind?.memory; var o = new List<Province>(); if (mem == null) return o;
        foreach (var pid in mem.lost.Keys())
        {
            var p = pid >= 0 && pid < state.provinces.Count ? state.provinces[pid] : null;
            if (p == null || state.day - mem.lost[pid] > MIND["lostLandYears"] * DPY || p.owner == k.id) { mem.lost.Remove(pid); continue; }
            if (p.owner != null) o.Add(p);
        }
        return o;
    }
    static bool sameFed(World state, int a, int b) { var fa = federationOf(state, a); return fa != null && fa == federationOf(state, b); }
    static bool sworn(World state, int a, int b) => alliesOf(state, a).Contains(b) || hasTreaty(state, "defensive_pact", a, b) || hasTreaty(state, "nap", a, b) || sameFed(state, a, b);
    static bool allied(World state, int a, int b) => alliesOf(state, a).Contains(b) || sameFed(state, a, b);
    public static void bondsMonthly(World state, Kingdom k)
    {
        var mem = k.mind?.memory; if (mem == null) return;
        var B = mem.bonds ??= new();
        foreach (var t in state.kingdoms)
        {
            if (!t.alive || t.id == k.id || t.id < 0) continue;
            double o = opinion(state, k.id, t.id);
            var b = B.Get(t.id); if (b == null) { b = new KingdomsMindMemoryBonds(); B[t.id] = b; }
            b.good = o >= FRIENDS.goodOpinion ? (b.good ?? state.day) : null;
            b.bad = o <= FRIENDS.collapseOpinion ? (b.bad ?? state.day) : null;
            if (sworn(state, k.id, t.id)) b.swornSince ??= state.day; else b.swornSince = null;
            if (allied(state, k.id, t.id)) b.sworn = state.day;
            if (b.good == null && b.bad == null && b.sworn == null) B.Remove(t.id);
        }
        foreach (var id in B.Keys()) if (state.K(id)?.alive != true) B.Remove(id);
    }
    public static Memory? grievance(World state, Kingdom k, int t, double years = double.NaN)
    {
        if (double.IsNaN(years)) years = FRIENDS.grievanceYears;
        foreach (var m in memories(state, k.id, t)) if (FRIENDS.grievances.Contains(m.type) && state.day - m.day <= years * DPY) return m;
        return null;
    }
    public static bool oldFriend(World state, Kingdom k, int t)
    {
        var b = k.mind?.memory?.bonds?.Get(t); double Y = FRIENDS.oldFriendYears * DPY;
        if (sworn(state, k.id, t)) return true;
        if (Rivals.areRivals(state, k.id, t)) return false;
        if (b == null) return false;
        return (b.good != null && state.day - b.good.Value >= Y) || (b.sworn != null && state.day - b.sworn.Value <= Y);
    }
    public static bool mayTurnOn(World state, Kingdom k, int t)
    {
        if (sworn(state, k.id, t)) return false;
        if (oldFriend(state, k, t) && grievance(state, k, t) == null) return false;
        return true;
    }
    static readonly string[] BREAK_FAITH = { "refused_call", "broke_treaty", "betrayed_ally", "attacked_friend", "declared_war" };
    public static (bool ok, string why) mayBreakAlliance(World state, Kingdom k, int t)
    {
        var b = k.mind?.memory?.bonds?.Get(t);
        if (b?.bad != null && state.day - b.bad.Value >= FRIENDS.collapseMonths * 30) return (true, "Relations have been broken for a year.");
        foreach (var m in memories(state, k.id, t))
            if (BREAK_FAITH.Contains(m.type) && state.day - m.day <= 2 * DPY) return (true, $"They broke faith first ({m.name.ToLowerInvariant()}).");
        return (false, null);
    }

    // ================================================================ perception.js
    static double INTEL_fresh => PERCEPTION.freshDays;
    static double INTEL_stale => PERCEPTION.staleDays;
    static double INTEL_rumour => PERCEPTION.sourceErr["rumour"];
    public static (double age, double accuracy, IntelData data)? militaryIntel(World state, int obs, int target)
    {
        var r = state.intel?.Get(obs)?.Get(target); if (r == null || !r.TryGetValue("scout_military", out var rec) || rec == null) return null;
        double age = state.day - rec.day; if (age > INTEL_stale) return null;
        return (age, rec.accuracy, rec.data);
    }
    public static bool hasFreshIntel(World state, int obs, int target) { var i = militaryIntel(state, obs, target); return i != null && i.Value.age <= INTEL_fresh; }
    // A pure function of (seed, salt, obs, target, day bucket): memoised per world (the string hash is the slow part).
    sealed class NoiseMemo { public string seed; public Dictionary<(string, int, int, double), double> m = new(); }
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<World, NoiseMemo> noiseMemo = new();
    public static double noise(World state, string salt, int obs, int target, double period = 90)
    {
        double bucket = Math.Floor(state.day / period);
        var nm = noiseMemo.GetOrCreateValue(state);
        if (!ReferenceEquals(nm.seed, state.seed) || nm.m.Count > 200000) { nm.seed = state.seed; nm.m.Clear(); }
        if (nm.m.TryGetValue((salt, obs, target, bucket), out var v)) return v;
        uint h = Rng.HashString($"{state.seed ?? "undefined"}:{salt}:{obs}:{target}:{Str(bucket)}");
        v = ((h % 2001) / 1000.0) - 1;
        nm.m[(salt, obs, target, bucket)] = v;
        return v;
    }
    public static double fieldPower(World state, int kid)
    {
        bool ro = ReadScope.On;   // screens read through the cache but never add to it (it is part of the save)
        var c = state._fcache != null && state._fcache.day == state.day ? state._fcache : ro ? null : (state._fcache = new Fcache { day = state.day, f = new() });
        if (c != null && !ro) c.f ??= new();
        if (c?.f != null && c.f.TryGetValue(kid, out var v)) return v;
        var K = state.K(kid); double s = 0;
        foreach (var a in Armies.byOwner(state, kid)) s += strength(a.units, K?.mods ?? new NumMap());
        if (!ro) c.f[kid] = s;
        return s;
    }
    public static double perceivedPower(World state, int? obsN, int target)
    {
        if (obsN == null || obsN == target) return militaryPower(state, target);
        int obs = obsN.Value;
        if (alliesOf(state, obs).Contains(target) || overlordOf(state, target) == obs || overlordOf(state, obs) == target) return militaryPower(state, target);
        var T = state.K(target); if (T?.alive != true) return 0;
        double field = fieldPower(state, target);
        double garrisonPart = Math.Max(0, militaryPower(state, target) - field);
        double rumour = 1 + noise(state, "rumour", obs, target) * INTEL_rumour;
        var intel = militaryIntel(state, obs, target);
        double seen;
        var mods = T.mods ?? new NumMap();
        if (intel?.data?.units != null)
        {
            var it = intel.Value;
            double w = it.age <= INTEL_fresh ? 1 : 1 - (it.age - INTEL_fresh) / (INTEL_stale - INTEL_fresh);
            seen = strength(it.data.units, mods) * w + field * rumour * (1 - w);
        }
        else
        {
            var vis = Fog.visionOf(state, obs); double a1 = 0, a2 = 0;
            foreach (var a in Armies.byOwner(state, target)) { double s = strength(a.units, mods); if (a.embarked == null && vis[a.loc] != 0) a1 += s; else a2 += s; }
            seen = a1 + a2 * rumour;
        }
        return (seen + garrisonPart) * Networks.falseIntelMult(state, obs, target);
    }
    public static double perceivedBloc(World state, int obs, int kid, double factor = 0.6)
    { using var __prof = Imperium.Core.Prof.S("perceivedBloc");
        double s = perceivedPower(state, obs, kid);
        foreach (var a in alliesOf(state, kid)) if (a != obs) s += perceivedPower(state, obs, a) * factor;
        foreach (var v in vassalsOf(state, kid)) if (v != obs) s += perceivedPower(state, obs, v) * 0.7;
        return s;
    }
    public static double estimatePower(World state, Kingdom k, int target, double err = 0) => perceivedPower(state, k.id, target) * (1 + noise(state, "est", k.id, target, 30) * err);
    public static double estimateBloc(World state, Kingdom k, int target, double err = 0, double factor = 0.6) => perceivedBloc(state, k.id, target, factor) * (1 + noise(state, "estb", k.id, target, 30) * err);
    public static string sourceOf(World state, int obs, int target)
    {
        if (obs == target || alliesOf(state, obs).Contains(target) || overlordOf(state, target) == obs || overlordOf(state, obs) == target) return "own";
        if (hasFreshIntel(state, obs, target)) return "spy";
        var vis = Fog.visionOf(state, obs); var T = state.K(target);
        if (T != null && T.provinces.Any(pid => vis[pid] != 0)) return "border";
        if (hasTreaty(state, "trade", obs, target) || hasTreaty(state, "marriage", obs, target)) return "envoy";
        return "rumour";
    }
    public static double netLevel(Kingdom k, int t) => Math.Floor(Networks.netOf(k, t) / 20);
    public static bool knowsGoals(World state, int? obsN, int target)
    {
        if (obsN == null || obsN == target) return true;
        int obs = obsN.Value; var O = state.K(obs); if (O == null) return false;
        return alliesOf(state, obs).Contains(target) || overlordOf(state, target) == obs || netLevel(O, target) >= PERCEPTION.goalsNetLevel || hasTreaty(state, "marriage", obs, target);
    }
    public static bool knows(World state, Kingdom k, int t)
    {
        if (t == k.id) return true;
        if (k.knownKingdoms != null && k.knownKingdoms.Get(t)) return true;
        var T = state.K(t); if (T?.alive != true) return false;
        var vis = Fog.visionOf(state, k.id);
        return T.provinces.Any(pid => vis[pid] != 0);
    }
    public static double perceivedField(World state, int obs, int kid)
    {
        double garrison = Math.Max(0, militaryPower(state, kid) - fieldPower(state, kid));
        return Math.Max(0, perceivedPower(state, obs, kid) - garrison * Networks.falseIntelMult(state, obs, kid));
    }
    public static double perceivedFieldBloc(World state, int obs, int kid, double factor = 0.6)
    {
        double s = perceivedField(state, obs, kid);
        foreach (var a in alliesOf(state, kid)) if (a != obs) s += perceivedField(state, obs, a) * factor;
        foreach (var v in vassalsOf(state, kid)) if (v != obs) s += perceivedField(state, obs, v) * 0.7;
        return s;
    }

    // ================================================================ model.js
    public static double income(Kingdom k) => Math.Max(30, (k.stats?.prod?[ "gold"] ?? 0) * 30 + k.lastTradeIncome);
    public static double upkeepMonth(Kingdom k) => ((k.stats?.armyUpkeep?["gold"] ?? 0) + (k.stats?.maintenance ?? 0)) * 30;
    public static double annuity(double H, double r) => (1 - JsMath.pow(1 + r, -H)) / r;
    public static double growthAnnuity(double H, double r) { double s = 0; for (int t = 1; t <= H; t++) s += (t / 12.0) / JsMath.pow(1 + r, t); return s; }
    public static double provinceYield(World state, Kingdom k, Province p, ProvinceStats e = null)
    {
        e ??= p.stats; if (e == null) return 0;
        double v = e.prod?["gold"] ?? 0;
        foreach (var g in GOODS4)
        {
            bool full = k.storage > 0 && k.res[g] >= k.storage * 0.9;
            v += (e.prod?[g] ?? 0) * RealmMarket.realmPrice(k, g) * (full ? 0.5 : 1);
        }
        v += e.silver * COIN.royalty * e.crownShare;
        return v * 30;
    }
    public static double elasticity(Kingdom k, Province p)
    {
        var e = p.stats; if (e?.@out == null) return 0.5;
        double tot = 0, marg = 0;
        foreach (var s in SECTORS)
        {
            double n = p.workers?[s] ?? 0, price = SECTOR_GOOD[s] == "gold" ? 1 : RealmMarket.realmPrice(k, SECTOR_GOOD[s]);
            tot += e.@out[s] * price; marg += (s == "market" ? e.@out[s] : Workforce.marginalOf(p, s, n, k) * n) * price;
        }
        return tot > 0 ? Clamp(marg / tot, 0.1, 1) : 0.5;
    }
    public static WhatIfRes whatIf(World state, Kingdom k, Province p, Func<Action> mutate = null)
    { using var __prof = Imperium.Core.Prof.S("whatIf");
        var savedStats = p.stats; double savedHappy = p.happiness;
        var undo = mutate?.Invoke();
        try
        {
            var e = Economy.provinceEconomy(state, p, k); p.stats = e;
            double h = Economy.happinessTarget(state, p, k);
            p.happiness = h; e = Economy.provinceEconomy(state, p, k); p.stats = e;
            h = Economy.happinessTarget(state, p, k);
            var g = Economy.growthOf(p, k, h);
            double ur = Economy.unrestStep(state, p, k, p.unrest, h, k.stability) - p.unrest;
            return new WhatIfRes { e = e, happy = h, yield = provinceYield(state, k, p, e), growth = p.pop > 0 ? g.delta * DPY / p.pop : 0, unrestRate = ur };
        }
        finally { p.stats = savedStats; p.happiness = savedHappy; undo?.Invoke(); }
    }
    public static double revoltChance(Province p, double rate, double months = 24, double? unrestN = null)
    {
        double unrest = unrestN ?? p.unrest;
        double days, m = months;
        if (unrest < Rebellion.REVOLT.unrest) { if (rate <= 0) return 0; days = (Rebellion.REVOLT.unrest - unrest) / rate; m = months - days / 30; }
        else if (rate < 0) m = Math.Min(months, (unrest - Rebellion.REVOLT.unrest) / -rate / 30 + 0.5);
        if (m <= 0) return 0;
        return 1 - JsMath.pow(1 - Rebellion.revoltOdds(p), m);
    }
    public static double stabilityTarget(World state, Kingdom k, double? warExhaustion = null)
    {
        double saved = k.warExhaustion; if (warExhaustion != null) k.warExhaustion = warExhaustion.Value;
        try { double s = 0; foreach (var (_, v) in Economy.stabilityBreakdown(state, k)) s += v; return Clamp(s, 0, 100); }
        finally { if (warExhaustion != null) k.warExhaustion = saved; }
    }
    public static HomeFrontRes homeFront(World state, Kingdom k, double exhaustion = 0, double months = 24, List<int> provinces = null)
    { using var __prof = Imperium.Core.Prof.S("homeFront");
        double we = Clamp(k.warExhaustion + exhaustion, 0, 100);
        double st0 = k.stability, ex0 = k.warExhaustion;
        double stab = exhaustion != 0 ? stabilityTarget(state, k, we) : k.stability;
        var o = new List<HomeFrontRow>(); double worst = 0, lostYield = 0; Province worstP = null;
        k.warExhaustion = we; k.stability = Math.Min(st0, stab);
        try
        {
            foreach (var pid in provinces ?? k.provinces)
            {
                var p = state.provinces[pid]; if (p?.stats == null) continue;
                if (p.controller != k.id)
                {
                    if (p.unrest < Rebellion.REVOLT.unrest) continue;
                    double P0 = revoltChance(p, -0.4, months);
                    o.Add(new HomeFrontRow { pid = pid, happy = 0, P = P0, occupied = true });
                    if (P0 > worst) { worst = P0; worstP = p; }
                    continue;
                }
                double h = Economy.happinessTarget(state, p, k);
                double rate = Economy.unrestStep(state, p, k, p.unrest, h, k.stability) - p.unrest;
                double P = revoltChance(p, rate, months);
                o.Add(new HomeFrontRow { pid = pid, happy = h, P = P });
                if (P > worst) { worst = P; worstP = p; }
                lostYield += P * provinceYield(state, k, p);
            }
        }
        finally { k.warExhaustion = ex0; k.stability = st0; }
        return new HomeFrontRes { provinces = o, worst = worst, worstP = worstP, stability = stab, lostYield = lostYield };
    }
    public static double corruptionLine(Kingdom k) => Math.Max(ECON.treasuryMin, k.stats?.treasuryCap ?? 0);
    public static double goldPrice(Kingdom k, Mind mind, NumMap knobs)
    {
        double inc = income(k), net = inc - upkeepMonth(k);
        double six = k.res["gold"] + 6 * net;
        double price = 1;
        if (k.res["gold"] < 0) price = 1 + knobs["debtFear"];
        else if (six < 0) price = 1 + knobs["debtFear"] * Clamp(-six / Math.Max(1, inc * 6), 0, 1);
        double chest = mind?.warChest ?? 0;
        if (chest > 0 && k.res["gold"] < chest) price += 0.5 * (chest - Math.Max(0, k.res["gold"])) / chest;
        double line = corruptionLine(k);
        if (k.res["gold"] > line && price <= 1) price = Math.Max(0.55, 1 - (1 - JsMath.pow(1 - ECON.corruption, 60)) * Math.Min(1, (k.res["gold"] - line) / Math.Max(1, line)));
        return price;
    }
    public static double landWorth(World state, Kingdom k, Ledger L, IEnumerable<int> pids, double extraUnrest = 0)
    {
        double s = 0;
        foreach (var pid in pids)
        {
            var p = state.provinces[pid];
            var e = p != null && p.controller != p.owner ? (p.peaceStats ?? p.stats) : p?.stats;
            double v = (e != null ? provinceYield(state, k, p, e) : 30) * L.A * 0.6;
            if (p == null || (p.owner == k.id && p.controller == k.id)) { s += v; continue; }
            double P = revoltChance(p, -0.4, 24, Math.Min(150, p.unrest + extraUnrest));
            s = s + v * (1 - P) - P * L.inc * 2; // JS reduce order
        }
        return s;
    }

    // ================================================================ security.js
    public static double odds(double R) => 1 / (1 + JsMath.pow(Math.Max(1e-3, R), -3));
    static double monthDay(World state) => Math.Floor(state.day / 30.0) * 30;
    static bool cached(NumMap c, double day, out double v) { if (c != null && c.Has("day") && c["day"] == day) { v = c["v"]; return true; } v = 0; return false; }
    public static double worldHazard(World state)
    {
        double day = monthDay(state);
        if (cached(state._aiHz, day, out var cv)) return cv;
        double Y = 5, since = day - Y * DPY; double wars = 0;
        foreach (var w in state.wars) if (w.start >= since && w.start < day && w.goal != "civil_war" && w.goal != "rebellion" && state.K(w.attLeader) != null && w.attLeader >= 0) wars++;
        double pairs = 0;
        foreach (var k in state.kingdoms) if (k.alive && k.id >= 0) pairs += NewGame.neighborsOf(state, k).Count;
        pairs = Math.Max(1, pairs / 2);
        double yrs = Math.Min(Y, day / DPY);
        double v = Clamp((wars + 0.04 * pairs) / (pairs * (yrs + 1)), 0.01, 0.12);
        state._aiHz = NumMap.Of(("day", day), ("v", v));
        return v;
    }
    public static double oddsCalibration(World state)
    {
        double day = monthDay(state);
        if (cached(state._aiCal, day, out var cv)) return cv;
        double met = 0, expected = 0;
        foreach (var k in state.kingdoms)
        {
            var cal = k.mind?.stats?.calib; if (cal == null) continue;
            foreach (var (b, ny) in cal) { met += ny[1]; expected += ny[0] * (b + 0.5) / 10; }
        }
        double v = Clamp((met + 4) / (expected + 4), 0.4, 1.1);
        state._aiCal = NumMap.Of(("day", day), ("v", v));
        return v;
    }
    public static double exhaustionCalibration(World state)
    {
        double day = monthDay(state);
        if (cached(state._aiExCal, day, out var cv)) return cv;
        double plan = 0, real = 0;
        foreach (var k in state.kingdoms) { var e = k.mind?.stats?.exCal; if (e != null) { plan += e[0]; real += e[1]; } }
        double v = Clamp((real + 40) / (plan + 40), 1, 8);
        state._aiExCal = NumMap.Of(("day", day), ("v", v));
        return v;
    }
    public static double conquestRiseRate(World state)
    {
        double day = monthDay(state);
        if (cached(state._aiConqRate, day, out var cv)) return cv;
        var L = state.aiConquests ??= new AiConquests { open = new(), rose = 0, held = 0 };
        L.open ??= new();
        var still = new List<AiConquest>();
        foreach (var e in L.open)
        {
            var p = e.pid >= 0 && e.pid < state.provinces.Count ? state.provinces[e.pid] : null;
            var O = p?.owner != null ? state.K(p.owner.Value) : null;
            if (O != null && O.rebelOf == e.kid) L.rose++;
            else if (state.day - e.day > 5 * DPY || p?.owner != e.kid) { if (p?.owner == e.kid) L.held++; }
            else still.Add(e);
        }
        L.open = still;
        double v = Clamp((L.rose + 1) / (L.rose + L.held + 4), 0.02, 0.9);
        state._aiConqRate = NumMap.Of(("day", day), ("v", v));
        return v;
    }
    public static double hazardOf(World state, Kingdom k, int t)
    { using var __prof = Imperium.Core.Prof.S("hazardOf");
        var T = state.K(t); if (T?.alive != true) return 0;
        if (T.mind != null && !mayTurnOn(state, T, k.id)) return 0.005;
        double op = opinion(state, t, k.id);
        bool cb = CasusBelli.casusBelli(state, t, k.id).Any(c => c.type != "none" && c.type != "subjugation");
        double @base = worldHazard(state);
        if (state.gpSuspect != null && state.gpSuspect.TryGetValue($"{k.id}:{t}", out var gs) && gs != 0) @base *= GREAT_POWER.suspicion["hazardMult"];
        return Clamp(@base * (1 + 0.075 * Math.Max(0, -op)) + (cb ? @base * 2 : 0), 0, 0.5);
    }
    public static double exposure(World state, Kingdom k, int t, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("exposure");
        double tf = perceivedFieldBloc(state, k.id, t, 0.6);
        var mods = k.mods ?? new NumMap();
        bool open(Province p) => p.stats != null && strength(p.garrison ?? new NumMap(), mods) < tf * 0.5;
        var border = k.provinces.Select(pid => state.provinces[pid]).Where(p => open(p) && p.neighbors.Any(n => state.provinces[n.id].owner == t)).ToList();
        var list = (border.Count > 0 ? border : k.provinces.Select(pid => state.provinces[pid]).Where(p => open(p) && p.coastal).ToList())
            .Select(p => provinceYield(state, k, p)).OrderByDescending(x => x).ToList();
        double l0 = list.Count > 0 ? list[0] : 0, l1 = list.Count > 1 ? list[1] : 0;
        return l0 * L.A * 0.6 + l1 * L.A * 0.6 + L.inc * 2;
    }
    public static Danger dangerOf(World state, Kingdom k, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("dangerOf");
        var ids = new List<int>(); var seen = new HashSet<int>();
        foreach (var t in NewGame.neighborsOf(state, k)) if (seen.Add(t)) ids.Add(t);
        foreach (var t in threatsOf(state, k.id)) if (seen.Add(t)) ids.Add(t);
        var D = new Danger { mine = perceivedBloc(state, k.id, k.id) };
        double years = L.H / 12;
        foreach (var t in ids)
        {
            var T = state.K(t); if (T?.alive != true || t < 0) continue;
            double h = hazardOf(state, k, t); if (h <= 0.006) continue;
            D.rows.Add(new Danger.Row { t = t, bloc = perceivedBloc(state, k.id, t), hz = 1 - JsMath.pow(1 - h, years), loss = exposure(state, k, t, L) });
        }
        if (AiDbg.D != null && AiDbg.D == k.id.ToString()) Console.Error.WriteLine($"DG {state.day} {Str(D.mine)} allies {string.Join(",", Treaties.alliesOf(state, k.id))} vass {string.Join(",", Treaties.vassalsOf(state, k.id))} [{string.Join(",", D.rows.Select(r => $"{{\"t\":{r.t},\"bloc\":{Str(r.bloc)},\"hz\":{Str(r.hz)},\"loss\":{Str(r.loss)}}}"))}] {string.Join(",", ids)}");
        return D;
    }
    public static double dangerAtPower(World state, Kingdom k, Ledger L, Danger D, double power) => D.Eval(power - perceivedPower(state, k.id, k.id));
    public static double threatCost(Kingdom k, double add, Ledger L, World state = null)
    {
        if (add <= 0) return 0;
        double t0 = k.threat, t1 = t0 + add;
        double near = Math.Max(0, t1 - (COALITION.threat - 3)) - Math.Max(0, t0 - (COALITION.threat - 3));
        double share = state != null ? Clamp(Standing.powerShare(state, k.id) / Math.Max(0.01, Standing.coalitionThresholds(state).withThreat), 0, 1) : 1;
        return near * L.inc * 0.6 * share * share + add * L.inc * 0.1;
    }
    public static double yearsSince(World state, double day) => (state.day - day) / DPY;
    public static double conquestOption(World state, Kingdom k, int t, Ledger L, double glory = 0.15)
    { using var __prof = Imperium.Core.Prof.S("conquestOption");
        double seen = k.mind?.prospects != null && k.mind.prospects.TryGetValue(t, out var sv) ? sv : 0;
        var T = state.K(t); if (T?.alive != true) return 0;
        var near = new HashSet<int>(); foreach (var pid in k.provinces) foreach (var n in state.provinces[pid].neighbors) near.Add(n.id);
        var ys = T.provinces.Where(pid => near.Contains(pid) && pid != T.capital).Select(pid => state.provinces[pid]).Where(p => p.stats != null).Select(p => provinceYield(state, k, p)).OrderByDescending(x => x).ToList();
        int open = ys.Count > 0 ? NewGame.neighborsOf(state, k).Count(x => x != t && state.K(x)?.alive == true && mayTurnOn(state, k, x)) : 0;
        double scarcity = 2 / (1 + Math.Min(open, 3) * 0.5);
        double option = ((ys.Count > 0 ? ys[0] : 0) + (ys.Count > 1 ? ys[1] : 0)) * L.A * 0.6 * (0.25 + glory) * scarcity;
        return Math.Max(0, seen) * 0.5 + option;
    }

    // ================================================================ peaceprice.js
    static double powerRatio(World state, int a, int b) => Math.Min(3, Math.Max(1, militaryPower(state, a)) / Math.Max(1, militaryPower(state, b)));
    public static double clauseWorth(World state, Kingdom k, Ledger L, War w, Clause clause, bool kWins)
    {
        double sign = kWins ? 1 : -1;
        switch (clause.type)
        {
            case "cede": return sign * landWorth(state, k, L, new[] { clause.province.Value });
            case "gold": return sign * (clause.gold ?? 0);
            case "reparations":
            {
                double n = clause.years == 10 ? 120 : 60, r = Math.Max(0.001, Or(L.r, 0.015));
                return sign * (clause.gold ?? 0) * (1 - JsMath.pow(1 + r, -n)) / r * (kWins ? 0.7 : 1);
            }
            case "vassalize": return kWins ? L.inc * 6 : -(L.inc * VASSAL_TYPES["feudal"].rate * L.A + L.inc * 6);
            case "independence": return sign * L.inc * 8;
            case "break_alliance":
            {
                int loser = kWins ? (w.att.Contains(k.id) ? w.defLeader : w.attLeader) : k.id;
                return sign * L.inc * 2 * powerRatio(state, clause.with.Value, loser);
            }
            case "leave_federation":
            {
                int loser = kWins ? (w.att.Contains(k.id) ? w.defLeader : w.attLeader) : k.id;
                var f = federationOf(state, loser); if (f == null) return 0;
                var dep = f.vault?.deposits; double tot = 0; if (dep != null) foreach (var kv in dep) tot += kv.Value; tot = Or(tot, 1);
                double share = (f.vault?.gold ?? 0) * (dep != null && dep.TryGetValue(loser, out var dv) ? dv : 0) / tot;
                return sign * (L.inc * 3 + (kWins ? 0 : share * 0.5));
            }
            case "leave_coalition": return sign * L.inc * (kWins && clause.target == k.id ? 4 : 1.5);
            case "stop_protection": case "stop_trade": case "end_pact": case "end_guarantee": case "end_access":
                return PeaceTies.worth(state, k, L.inc, clause, kWins, kWins ? (w.att.Contains(k.id) ? w.defLeader : w.attLeader) : k.id);
            case "release_vassal":
            {
                var V = clause.vassal != null ? state.K(clause.vassal.Value) : null; double vinc = V != null ? income(V) : 0;
                return sign * vinc * VASSAL_TYPES["feudal"].rate * L.A * 0.5 + (kWins ? L.inc : 0);
            }
            case "release_province": return kWins ? landWorth(state, k, L, new[] { clause.province.Value }) * 0.3 : -landWorth(state, k, L, new[] { clause.province.Value });
            case "humiliate": return sign * (PEACE_CLAUSES["humiliate"]["prestige"] * L.prestige + (kWins ? 0 : Math.Abs(PEACE_CLAUSES["humiliate"]["legitimacy"]) * L.legit));
            case "prisoners":
            {
                var hs = state.hostages ?? new List<NumMap>();
                double mine = kWins ? hs.Count(h => h.Has("from") && h["from"] == k.id) : hs.Count(h => h.Has("by") && h["by"] == k.id);
                return sign * mine * L.inc * 0.5;
            }
            case "claims":
            {
                var cl = state.claims ?? new List<Claim>();
                double n = kWins ? cl.Count(c => c.target == k.id) : cl.Count(c => c.holder == k.id);
                return sign * n * L.inc;
            }
            default: return 0;
        }
    }

    // ================================================================ rival.js
    public static double rivalWorth(World state, Kingdom k, int t, Ledger L, Plan plan)
    {
        var T = state.K(t); if (T?.alive != true) return double.NegativeInfinity;
        double inc = Math.Max(1, L.inc);
        bool neighbour = NewGame.neighborsOf(state, k).Contains(t);
        double ratio = Math.Max(1, militaryPower(state, t)) / Math.Max(1, militaryPower(state, k.id));
        double likeness = JsMath.exp(-Math.Abs(JsMath.log(ratio)));
        double planned = plan != null && plan.target == t && (plan.type == "prepare" || plan.type == "war") ? Math.Max(0, plan.worth) * (RIVAL["warScore"] - 1) : 0;
        double expected = inc * 3 * likeness * (neighbour ? 1 : 0.35);
        double o = opinion(state, k.id, t);
        double cost = inc * Math.Max(0, o + 10) / 10;
        return planned + expected - cost;
    }
    public static void aiRivalMonthly(World state, Kingdom k)
    {
        var mind = k.mind;
        if (mind?.knobs == null)
        {
            if (Rivals.rivalOf(state, k.id) == null && Rivals.rivalGraceLeft(state, k) <= 0) { var t0 = Rivals.pickRival(state, k); if (t0 != null) Rivals.setRival(state, k, t0.Value); }
            return;
        }
        var cur = Rivals.rivalOf(state, k.id);
        var plan = mind.plan;
        if (cur != null)
        {
            if (!(plan != null && (plan.type == "prepare" || plan.type == "war") && plan.target != null && plan.target != cur)) return;
            if (state.day - (k.rivalSince ?? -1e9) < RIVAL["changeYears"] * DPY) return;
            if (!Rivals.canChooseRival(state, k, plan.target.Value).ok) return;
            var L0 = ledger(state, k, mind, mind.knobs);
            if (rivalWorth(state, k, plan.target.Value, L0, plan) <= rivalWorth(state, k, cur.Value, L0, plan) + L0.inc) return;
            Rivals.setRival(state, k, plan.target.Value, "(a new main enemy)"); Usage.aiUse(state, k, "rival_changed");
            decide(state, k, mind, "strategy", $"Named {state.kingdoms[plan.target.Value].name} our rival.", "Our war plans turn on them now.", quiet: true);
            return;
        }
        var L = ledger(state, k, mind, mind.knobs);
        var pool = new List<int>(); var ps = new HashSet<int>();
        foreach (var t in NewGame.neighborsOf(state, k)) if (t >= 0 && ps.Add(t)) pool.Add(t);
        if (plan?.target != null && plan.target >= 0 && ps.Add(plan.target.Value)) pool.Add(plan.target.Value);
        if (pool.Count == 0) { var t1 = Rivals.pickRival(state, k); if (t1 != null && ps.Add(t1.Value)) pool.Add(t1.Value); }
        int? best = null; double bw = double.NegativeInfinity;
        foreach (var t in pool)
        {
            if (!Rivals.canChooseRival(state, k, t).ok) continue;
            double w = rivalWorth(state, k, t, L, plan);
            if (w > bw || (w == bw && best != null && t < best)) { bw = w; best = t; }
        }
        if (best == null) return;
        if (bw <= 0 && Rivals.rivalGraceLeft(state, k) > 31) return;
        Rivals.setRival(state, k, best.Value); Usage.aiUse(state, k, "rival_named");
        decide(state, k, mind, "strategy", $"Named {state.kingdoms[best.Value].name} our rival.", bw > 0 ? "The war most likely to come is with them." : "A crown without a rival loses standing.", quiet: true);
    }
}
