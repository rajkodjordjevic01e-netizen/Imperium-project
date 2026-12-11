// ai/exchequer.js: every spend and lever priced in crowns; the realm takes options from the best worth per crown down.
using static Imperium.Sim.Combat;
using static Imperium.Sim.Armies;
namespace Imperium.Sim;

public static partial class Ai
{
    static readonly string[] GOODS_W = { "food", "wood", "stone", "iron" };
    public static double matWorth(Kingdom k, NumMap cost)
    {
        if (cost == null) return 0;
        double v = cost["gold"]; foreach (var r in GOODS_W) v += cost[r] * RealmMarket.realmPrice(k, r); return v;
    }
    public static Ledger ledger(World state, Kingdom k, Mind mind, NumMap knobs)
    {
        double H = horizonOf(mind.pers), r = knobs["discount"];
        var L = new Ledger { H = H, r = r, A = annuity(H, r), GA = growthAnnuity(H, r), inc = income(k), up = upkeepMonth(k), gp = goldPrice(k, mind, knobs), greed = greedOf(mind.pers), knobs = knobs };
        L.revoltLoss = p => provinceYield(state, k, p) * L.A * 0.6 + L.inc * 2;
        double scale = Math.Max(1, L.inc / 3000); var w = mind.pers;
        L.prestige = knobs["prestige"] * scale * tasteOf(P(w, "aggression"));
        L.honour = knobs["honour"] * scale * tasteOf(P(w, "honour"));
        L.piety = knobs["piety"] * scale * tasteOf(P(w, "piety")) / 10;
        L.legit = L.inc * 0.3;
        return L;
    }
    public static double stateWorth(World state, Kingdom k, Province p, WhatIfRes a, WhatIfRes b, Ledger L)
    {
        double dy = (b.yield - a.yield) * L.A * L.greed;
        double eps = elasticity(k, p);
        double dg = (b.growth - a.growth) * a.yield * eps * L.GA;
        double P0 = revoltChance(p, a.unrestRate), P1 = revoltChance(p, b.unrestRate);
        double dr = (P0 - P1) * L.revoltLoss(p);
        return dy + dg + dr;
    }

    // ---------------------------------------------------------------- taxes
    const double CONTENT = 30, STABLE = 35, MARGIN_H = 3, MARGIN_S = 2, EX_PRIOR = 25;
    public static double expectedExhaustion(World state, Kingdom k, Mind mind)
    {
        double cur = k.warExhaustion, peak = mind.exPeak ?? EX_PRIOR; var plan = mind.plan;
        if (mind.atWar) return Clamp(Math.Max(cur + 5, peak), 0, 100);
        if (plan != null && (plan.type == "prepare" || plan.type == "war")) return Clamp(Math.Max(cur + (plan.ex ?? 0), peak), 0, 100);
        return Clamp(Math.Max(cur, peak * Clamp(0, 0.25, 1)), 0, 100); // mind.threat is never set: 0 -> 0.25
    }
    static void learnExhaustion(Kingdom k, Mind mind)
    {
        double cur = k.warExhaustion;
        if (mind.atWar)
        {
            mind.exWar = Math.Max(mind.exWar, cur);
            if (mind.exLast != null) mind.exRate = (mind.exRate ?? 1) * 0.7 + Math.Max(0, cur - mind.exLast.Value) * 0.3;
            mind.exLast = cur; return;
        }
        mind.exLast = null;
        if (mind.exWar > 0) { mind.exPeak = mind.exPeak == null ? mind.exWar : mind.exPeak.Value * 0.6 + mind.exWar * 0.4; mind.exWar = 0; }
    }
    sealed class TaxRow { public Province p; public int cur, best; public WhatIfRes @base; public Dictionary<int, WhatIfRes> alt; }
    public static int setTaxes(World state, Kingdom k, Mind mind, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("setTaxes");
        learnExhaustion(k, mind);
        double limit = mind.revoltLimit;
        double E = expectedExhaustion(state, k, mind), free = HAPPY["warExhaustionFree"];
        double dE = Math.Max(0, Math.Max(0, E - free) - Math.Max(0, k.warExhaustion - free));
        double dHapE = dE * HAPPY["warExhaustion"];
        double stab0 = stabilityTarget(state, k, E) - dHapE * STAB["happiness"];
        double S = k.stability > stab0 ? stab0 : (k.stability + stab0) / 2;
        double GT = L.GA + (L.H / 12) * L.A / JsMath.pow(1 + L.r, L.H);
        var rows = new List<TaxRow>(); double popAll = 0;
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid]; if (p.controller != k.id || p.stats == null) continue;
            int cur = (int)(p.taxOverride ?? k.taxLevel);
            rows.Add(new TaxRow { p = p, cur = cur, best = cur }); popAll += p.pop;
        }
        if (rows.Count == 0) return 0;
        double hapOf(TaxRow r, int b) => (r.@base?.happy ?? r.p.happiness) + TAX_LEVELS[b].happy - TAX_LEVELS[r.cur].happy;
        double sShare(TaxRow r) => STAB["happiness"] * r.p.pop / Math.Max(1, popAll);
        double stressP(TaxRow r, int b, double Sx)
        {
            double h = hapOf(r, b) - dHapE;
            return revoltChance(r.p, Economy.unrestStep(state, r.p, k, r.p.unrest, h, Sx) - r.p.unrest);
        }
        var eps = new Dictionary<int, double>();
        double epsOf(Province p) { if (!eps.TryGetValue(p.id, out var v)) eps[p.id] = v = elasticity(k, p); return v; }
        double worthOf(TaxRow r, WhatIfRes alt) =>
            (alt.yield - r.@base.yield) * L.A * L.greed * Math.Min(1, L.gp) + (alt.growth - r.@base.growth) * r.@base.yield * epsOf(r.p) * GT
            + (stressP(r, r.cur, S) - stressP(r, alt.band, S)) * L.revoltLoss(r.p);
        WhatIfRes at(TaxRow r, int b)
        {
            if (r.alt.TryGetValue(b, out var v)) return v;
            v = whatIf(state, k, r.p, () => { var o = r.p.taxOverride; r.p.taxOverride = b; return () => { r.p.taxOverride = o; }; }).WithBand(b);
            r.alt[b] = v; return v;
        }
        foreach (var r in rows)
        {
            var p = r.p; int cur = r.cur;
            r.@base = whatIf(state, k, p).WithBand(cur); r.alt = new() { [cur] = r.@base };
            bool hot = revoltChance(p, r.@base.unrestRate) > limit || stressP(r, cur, S) > limit;
            var steps = new List<int>();
            if (hot) for (int b = cur - 1; b >= 0; b--) steps.Add(b); else { steps.Add(cur - 1); steps.Add(cur + 1); }
            double bw = 0;
            foreach (var b in steps)
            {
                if (b < 0 || b >= TAX_LEVELS.Count) continue;
                if (b > cur)
                {
                    if (hapOf(r, b) - dHapE < CONTENT + MARGIN_H) continue;
                    if (S - (TAX_LEVELS[cur].happy - TAX_LEVELS[b].happy) * sShare(r) < STABLE + MARGIN_S) continue;
                    if (revoltChance(p, at(r, b).unrestRate) > limit * 0.5) continue;
                }
                double w = worthOf(r, at(r, b));
                if (w > bw + L.inc * 0.02) { bw = w; r.best = b; }
            }
            S += (TAX_LEVELS[r.best].happy - TAX_LEVELS[cur].happy) * sShare(r);
        }
        double reach = S; foreach (var r in rows) reach += (TAX_LEVELS[0].happy - TAX_LEVELS[r.best].happy) * sShare(r);
        int guard = rows.Count * TAX_LEVELS.Count;
        while (S < STABLE + MARGIN_S && reach >= STABLE && guard-- > 0)
        {
            TaxRow pick = null; double pc = double.PositiveInfinity;
            foreach (var r in rows)
            {
                if (r.best <= 0) continue;
                double gain = (TAX_LEVELS[r.best - 1].happy - TAX_LEVELS[r.best].happy) * sShare(r); if (gain <= 0) continue;
                double cost = Math.Max(0, at(r, r.best).yield - at(r, r.best - 1).yield) / gain;
                if (cost < pc) { pc = cost; pick = r; }
            }
            if (pick == null) break;
            S += (TAX_LEVELS[pick.best - 1].happy - TAX_LEVELS[pick.best].happy) * sShare(pick); pick.best--;
        }
        if (AiDbg.K != null && AiDbg.K == k.id.ToString()) { Console.Error.WriteLine($"TAX {state.day} E={Str(E)} S={Str(S)} lim={Str(limit)} dHapE={Str(dHapE)}"); foreach (var r in rows) Console.Error.WriteLine($"  {r.p.id} cur={r.cur} best={r.best} y={Str(r.@base.yield)} g={Str(r.@base.growth)} u={Str(r.@base.unrestRate)} h={Str(r.@base.happy)} alts={string.Join(",", r.alt.Select(kv => kv.Key + ":" + Str(kv.Value.yield) + "/" + Str(kv.Value.unrestRate)))}"); }
        mind.taxStress = NumMap.Of(("E", Round(E)), ("S", Round(S)));
        var levels = new SortedDictionary<int, int>(); int changed = 0;
        foreach (var r in rows) { levels[r.p.id] = r.best; if (r.best != r.cur) changed++; }
        var count = new SortedDictionary<int, int>(); foreach (var kv in levels) count[kv.Value] = (count.TryGetValue(kv.Value, out var c) ? c : 0) + 1;
        int mode = count.OrderByDescending(kv => kv.Value).ThenBy(kv => kv.Key).First().Key;
        if (k.taxLevel != mode) decide(state, k, mind, "treasury", $"Set taxes to {TAX_LEVELS[mode].name}.", mode < k.taxLevel && dE > 0 ? $"Easing the burden: we must expect war weariness of {Str(Round(E))}." : "The best yield the people will bear.", quiet: true);
        k.taxLevel = mode;
        foreach (var kv in levels) { var p = state.provinces[kv.Key]; p.taxOverride = kv.Value == mode ? null : kv.Value; }
        return changed;
    }

    // ---------------------------------------------------------------- buildings
    static readonly OMap<double> CLASS_SHARE = new() { ["infantry"] = 0.5, ["ranged"] = 0.28, ["cavalry"] = 0.17 };
    static double unitPower(string u, Kingdom k) => strength(NumMap.Of((u, 1.0)), k.mods);
    static double perUpkeep(string u, Kingdom k) => unitPower(u, k) / Math.Max(0.001, Or(UNITS[u].upkeep?["gold"] ?? 0, 0.01));
    static double upgradeGain(Kingdom k, string u, string cur) => cur != null ? 0.5 * (perUpkeep(u, k) / perUpkeep(cur, k) - 1) + 0.5 * (unitPower(u, k) / unitPower(cur, k) - 1) : 1;
    static bool reqBuilt(World state, int pid, NumMap b) { var p = state.provinces[pid]; if (b != null) foreach (var kv in b) if (p.buildings[kv.Key] < kv.Value) return false; return true; }
    static double techUnlockWorth(World state, Kingdom k, Ledger L, string t)
    {
        double lv = k.techs[t] + 1, armyUp = Math.Max((k.stats?.armyUpkeep?["gold"] ?? 0) * 30, L.inc * 0.15);
        double w = 0;
        foreach (var (u, d) in UNITS)
        {
            if (d.req?.t == null || !d.req.t.Has(t) || d.req.t[t] != lv || !CLASS_SHARE.ContainsKey(d.cls ?? "")) continue;
            double gain = upgradeGain(k, u, bestTrained(state, k, d.cls)); if (gain <= 0) continue;
            bool built = k.provinces.Any(pid => reqBuilt(state, pid, d.req.b));
            w += armyUp * CLASS_SHARE[d.cls] * Math.Min(gain, 1) * L.A * 0.5 * (built ? 1 : 0.5);
        }
        return w;
    }
    static string bestTrained(World state, Kingdom k, string cls)
    {
        string best = null;
        foreach (var (u, d) in UNITS)
        {
            if (d.cls != cls || d.req?.b == null) continue;
            bool techOk = true; if (d.req.t != null) foreach (var kv in d.req.t) if (k.techs[kv.Key] < kv.Value) { techOk = false; break; }
            if (!techOk) continue;
            if (!k.provinces.Any(pid => reqBuilt(state, pid, d.req.b))) continue;
            if (best == null || perUpkeep(u, k) > perUpkeep(best, k)) best = u;
        }
        return best;
    }
    static double unlockWorth(World state, Kingdom k, Mind mind, Ledger L, Province p, string b)
    {
        double next = p.buildings[b] + 1;
        if (k.provinces.Any(pid => pid != p.id && state.provinces[pid].buildings[b] >= next)) return 0;
        double armyUp = Math.Max((k.stats?.armyUpkeep?["gold"] ?? 0) * 30, L.inc * 0.15);
        double w = 0;
        foreach (var (u, d) in UNITS)
        {
            if (d.req?.b == null || !d.req.b.Has(b) || d.req.b[b] != next || !CLASS_SHARE.ContainsKey(d.cls ?? "")) continue;
            var cur = bestTrained(state, k, d.cls);
            double gain = upgradeGain(k, u, cur);
            if (gain <= 0) continue;
            bool techOk = true; if (d.req.t != null) foreach (var kv in d.req.t) if (k.techs[kv.Key] < kv.Value) { techOk = false; break; }
            w += armyUp * CLASS_SHARE[d.cls] * Math.Min(gain, 1) * L.A * 0.5 * (techOk ? 1 : 0.5);
        }
        return w;
    }
    static readonly OMap<string> RESEARCH_B = new() { ["university"] = "civil", ["academy"] = "military" };
    const double FREE_GARRISON = 300;
    static double buildingWorth(World state, Kingdom k, Mind mind, Province p, string b, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("buildingWorth");
        mind._base ??= new();
        if (!mind._base.TryGetValue(p.id, out var @base)) mind._base[p.id] = @base = whatIf(state, k, p);
        var alt = whatIf(state, k, p, () => { double o = p.buildings[b]; p.buildings[b] = o + 1; return () => { if (o != 0) p.buildings[b] = o; else p.buildings.Remove(b); }; });
        double w = stateWorth(state, k, p, @base, alt, L);
        var d = BUILDINGS[b];
        if (RESEARCH_B.TryGetValue(b, out var tr)) { double per = (b == "academy" ? 2.25 : 1.5) * (p.id == k.capital ? 1 : 0.5); w += per * 30 * L.A * (mind.ptValue?[tr] ?? 0); }
        if (d.train || b == "fortress")
        {
            double solM = Or(UNITS["spearman"]?.upkeep?["gold"] ?? 0, 0.01) * 30 * ECON.garrisonUpkeepMult;
            if (d.train && p.buildings[b] < 10) w += FREE_GARRISON * solM * L.A * 0.4; // mind.threat is never set
            if (d.train && mind.armyGap > 0 && p.id == k.capital) w += Math.Min(mind.armyGap, 100) * 8 * 0.5;
            if (d.train) w += unlockWorth(state, k, mind, L, p, b);
        }
        if (b == "fortress") w += provinceYield(state, k, p) * L.A * 0.03 * 0 * (Economy.isCapital(state, p) ? 2 : 1);
        if (b == "warehouse")
            foreach (var g in GOODS_W) if (k.res[g] >= k.storage * 0.85) w += Math.Min(d.storage ?? 0, Math.Max(0, (k.stats?.prod?[g] ?? 0) * 30)) * RealmMarket.realmPrice(k, g) * 0.3 * 12;
        if (b == "palace") { double ox = Economy.overextension(state, k); w += (ox > 0 ? L.inc * 3 : L.inc * 0.3) + (mind.armyAtCap ? L.inc * 2 : 0); }
        if (b == "embassy") w += L.inc * 0.3;
        if (b == "harbor" && mind.overseas) w += L.inc * 2;
        if (b == "siege_workshop" && (mind.plan?.type == "prepare" || mind.plan?.type == "conquest")) w += L.inc * 1;
        return w;
    }
    static List<AiOption> buildingOptions(World state, Kingdom k, Mind mind, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("buildingOptions");
        var o = new List<AiOption>();
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid];
            if (Autonomy.isAutonomous(k, p) || p.controller != k.id || p.queue.Count >= 2) continue;
            foreach (var b in BUILDING_IDS)
            {
                var c = Construction.canBuild(state, k, p, b);
                if (!c.ok) continue;
                double cost = matWorth(k, c.cost) + (c.buy?.gold ?? 0);
                double upW = c.cost["gold"] * ECON.maintenance * L.A;
                double w = buildingWorth(state, k, mind, p, b, L) - upW;
                if (w <= 0) continue;
                string bb = b;
                o.Add(new AiOption { id = "build", label = $"Build {BUILDINGS[b].name} {Str(c.level)} in {p.name}", worth = w, cost = cost, gold = c.cost["gold"] + (c.buy?.gold ?? 0), quiet = w < cost * 2,
                    act = _ => Construction.queueBuilding(state, k, p, bb, steward: true).ok });
            }
        }
        return o;
    }

    // ---------------------------------------------------------------- research
    static (double y, double pw) realmTotals(World state, Kingdom k)
    {
        double y = 0; foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.stats != null) y += provinceYield(state, k, p); }
        double pw = 0; foreach (var a in Armies.byOwner(state, k.id)) pw += strength(a.units, k.mods);
        foreach (var pid in k.provinces) pw += strength(state.provinces[pid].garrison, k.mods) * 0.5;
        return (y, pw);
    }
    static double techWorth(World state, Kingdom k, Mind mind, string t, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("techWorth");
        var before = realmTotals(state, k); var hf0 = mind._hf ??= homeFront(state, k);
        var mods0 = k.mods; double lv = k.techs[t]; var stats = new Dictionary<int, ProvinceStats>();
        k.techs[t] = lv + 1; k.mods = Modifiers.computeMods(state, k);
        (double y, double pw) after; HomeFrontRes hf1;
        try
        {
            foreach (var pid in k.provinces) stats[pid] = state.provinces[pid].stats;
            foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.stats != null) p.stats = null; }
            foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (stats[pid] != null) p.stats = whatIf(state, k, p).e; }
            after = realmTotals(state, k); hf1 = homeFront(state, k);
        }
        finally
        {
            foreach (var pid in k.provinces) state.provinces[pid].stats = stats.TryGetValue(pid, out var s) ? s : null;
            k.techs[t] = lv; if (lv == 0) k.techs.Remove(t); k.mods = mods0;
        }
        double armyUp = (k.stats?.armyUpkeep?["gold"] ?? 0) * 30;
        double w = (after.y - before.y) * L.A * L.greed;
        if (before.pw > 1) w += (after.pw - before.pw) / before.pw * Math.Max(armyUp, L.inc * 0.15) * L.A;
        w += (hf0.lostYield - hf1.lostYield) * L.A;
        var T = TECHS[t];
        if (T.gp || t == "gunpowder") w += L.inc * 6;
        w += techUnlockWorth(state, k, L, t);
        if (T.per != null && T.per["storage"] != 0) foreach (var g in GOODS_W) if (k.res[g] >= k.storage * 0.85) w += L.inc * 0.5;
        if (T.per != null && (T.per["colonies"] != 0 || T.per["vassals"] != 0)) w += L.inc * (P(mind.pers, "aggression") > 1 ? 1 : 0.5);
        if (T.per != null && (T.per["tribute"] != 0 || T.per["peaceTerms"] != 0)) w += L.inc * 0.3;
        return w;
    }
    static List<AiOption> researchOptions(World state, Kingdom k, Mind mind, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("researchOptions");
        var o = new List<AiOption>(); var rates = Research.researchRates(state, k);
        mind.ptValue ??= NumMap.Of(("civil", 0.0), ("military", 0.0));
        foreach (var track in new[] { "civil", "military" })
        {
            var slot = track == "civil" ? k.research?.civil : k.research?.military;
            if (slot != null) continue;
            string bt = null; Research.Check bc = null; double bw = 0, bpm = 0; bool rule = false;
            foreach (var t in TECH_IDS)
            {
                var d = TECHS[t]; if (d.track != track) continue;
                var c = Research.canResearch(state, k, t); if (!c.ok) continue;
                double w = t == "gunpowder" ? L.inc * 50 : techWorth(state, k, mind, t, L);
                double months = c.pts / Math.Max(0.3, rates[track]) / 30;
                double perMonth = w / Math.Max(1, months);
                if (t == "gunpowder") { bt = t; bc = c; bw = w; bpm = double.PositiveInfinity; rule = true; break; }
                if (bt == null || perMonth > bpm) { bt = t; bc = c; bw = w; bpm = perMonth; }
            }
            if (bt == null || bw <= 0) continue;
            mind.ptValue[track] = bw / Math.Max(1, bc.pts);
            double cost = matWorth(k, bc.cost); string tt = bt;
            o.Add(new AiOption { id = "research", label = $"Research {TECHS[bt].name} {Str(bc.level)}", worth = bw, cost = cost, gold = bc.cost["gold"], quiet = true, priority = rule, act = _ => Research.startResearch(state, k, tt).ok });
        }
        return o;
    }

    // ---------------------------------------------------------------- army and fleet
    public static double perSoldierMonth(World state, Kingdom k) { double s = (k.stats?.soldiers ?? 0) + (k.stats?.garrison ?? 0) * 0.5; return s > 50 ? (k.stats?.armyUpkeep?["gold"] ?? 0) * 30 / s : Or(UNITS["spearman"]?.upkeep?["gold"] ?? 0, 0.01) * 30; }
    public static double powerPerSoldier(World state, Kingdom k) { double s = (k.stats?.soldiers ?? 0) + (k.stats?.garrison ?? 0) * 0.5; return s > 50 ? Actions.militaryPower(state, k.id) / s : 1; }
    static double recruiting(World state, Kingdom k) { double n = 0; foreach (var pid in k.provinces) foreach (var q in state.provinces[pid].recruitQueue) n += q.count; return n; }
    static readonly OMap<string[]> ORDER0 = new() { ["infantry"] = new[] { "man_at_arms", "swordsman", "pikeman", "spearman", "militia" }, ["ranged"] = new[] { "handgunner", "crossbowman", "archer" }, ["cavalry"] = new[] { "knight", "pistoleer", "light_cavalry" }, ["siege"] = new[] { "cannon", "trebuchet", "catapult", "ram" } };
    static string bestUnit(World state, Kingdom k, Province p, string cls)
    {
        var order0 = ORDER0[cls]; IEnumerable<string> order;
        if (cls == "siege") order = order0;
        else
        {
            string last = order0[^1];
            order = order0.Where(u => UNITS[u] != null).Select(u => (u, v: 0.5 * perUpkeep(u, k) / perUpkeep(last, k) + 0.5 * unitPower(u, k) / unitPower(last, k))).OrderByDescending(x => x.v).Select(x => x.u).ToList();
        }
        foreach (var u in order)
        {
            if (UNITS[u] == null) continue;
            if (Strata.isNobleUnit(u) && Strata.recruitPool(p, u) < 40) continue;
            var c = canRecruit(state, k, p, u, 1);
            if (c.ok || (c.reason != null && c.reason.StartsWith("Not enough resources"))) return u;
        }
        return null;
    }
    static readonly OMap<string> CLASS_OF = new() { ["man_at_arms"] = "infantry", ["swordsman"] = "infantry", ["pikeman"] = "infantry", ["spearman"] = "infantry", ["militia"] = "infantry", ["handgunner"] = "ranged", ["crossbowman"] = "ranged", ["archer"] = "ranged", ["knight"] = "cavalry", ["pistoleer"] = "cavalry", ["light_cavalry"] = "cavalry", ["cannon"] = "siege", ["trebuchet"] = "siege", ["catapult"] = "siege", ["ram"] = "siege" };
    static string unitClass(string t) => CLASS_OF.TryGetValue(t, out var c) ? c : "other";
    static readonly string[] MIX4 = { "infantry", "ranged", "cavalry", "siege" };
    static (double made, double gold) recruitToward(World state, Kingdom k, Mind mind, double men, double goldCap, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("recruitToward");
        var provs = k.provinces.Select(pid => state.provinces[pid]).Where(p => p.controller == k.id && Economy.lvl(p, "barracks") > 0).OrderByDescending(p => Economy.lvl(p, "barracks")).ThenBy(p => p.id).ToList();
        bool war = mind.plan?.type == "prepare" || mind.plan?.type == "conquest" || mind.atWar;
        var target = new Dictionary<string, double> { ["infantry"] = 0.5, ["ranged"] = 0.28, ["cavalry"] = 0.17, ["siege"] = war ? 0.05 : 0 };
        var have = new Dictionary<string, double> { ["infantry"] = 0, ["ranged"] = 0, ["cavalry"] = 0, ["siege"] = 0 }; double tot = 0;
        foreach (var a in armiesOf(state, k.id)) foreach (var kv in a.units) { var c = unitClass(kv.Key); if (have.ContainsKey(c)) { have[c] += kv.Value; tot += kv.Value; } }
        double after = tot + men, gapSum = 0; var mix = new Dictionary<string, double>();
        foreach (var c in MIX4) { mix[c] = Math.Max(0, target[c] * after - have[c]); gapSum += mix[c]; }
        foreach (var c in MIX4) mix[c] = gapSum > 0 ? mix[c] / gapSum : target[c];
        double made = 0, gold = 0;
        // 2.0.3: at war, the largest army campaigning outside the realm takes its recruits in the field (same rules as the player)
        Army front = null;
        if (mind.atWar) foreach (var a in fieldArmiesOf(state, k.id).OrderByDescending(x => Combat.unitCount(x.units)).ThenBy(x => x.id))
            if (a.embarked == null && state.provinces[a.loc].owner != k.id && armyCaps(state, k).size - Combat.unitCount(a.units) >= 300) { front = a; break; }
        foreach (var p in provs)
        {
            foreach (var cls in MIX4)
            {
                if (mix[cls] == 0 || double.IsNaN(mix[cls])) continue;
                var u = bestUnit(state, k, p, cls); if (u == null) continue;
                var U = UNITS[u];
                double cap = trainingCapacity(p, Imperium.Data.Units.trainBuildingOf(u));
                double inQ = 0; foreach (var q in p.recruitQueue) if (Imperium.Data.Units.trainBuildingOf(q.type) == Imperium.Data.Units.trainBuildingOf(u)) inQ += q.count;
                var from = new List<int> { p.id };
                from.AddRange(k.provinces.Where(id => id != p.id && state.provinces[id].controller == k.id).OrderByDescending(id => Strata.recruitPool(state.provinces[id], u)).ThenBy(id => id).Take(3));
                double unitGold = U.cost["gold"] * (1 + k.mods["recruitCost"]) * Or(k.priceLevel ?? 0, 1);
                double n = Math.Floor(Min(cap - inQ, men * mix[cls] / Math.Max(1, U.pop), drawPool(state, k, p, u, from) / Math.Max(1, U.pop), (goldCap - gold) / Math.Max(0.01, unitGold)));
                if (n > 5 && rng != null)
                {
                    var c = U.cost ?? new NumMap();
                    foreach (var g in new[] { "wood", "iron", "stone", "food" })
                    {
                        double miss = Math.Ceiling(c[g] * n - k.res[g]); if (miss <= 0) continue;
                        var q = Market.quote(state, k, g, miss);
                        if (q.gold <= goldCap - gold - n * unitGold) { var r = Market.trade(state, k, g, miss, rng); if (r.ok) { gold += r.gold; Usage.aiUse(state, k, "market_buy"); } }
                    }
                }
                while (n > 5 && !canRecruit(state, k, p, u, n, from).ok) n = Math.Floor(n / 2);
                if (n > 5 && front != null && Reinforce.plan(state, k, front, u, n) is { ok: true } rp && rp.mult <= 1.2 && Reinforce.recruit(state, k, front, u, n).ok) { made += n; gold += n * unitGold * rp.mult; Usage.aiUse(state, k, "recruit_into_army"); }
                else if (n > 5 && recruit(state, k, p, u, n, "army", from).ok) { made += n; gold += n * unitGold; Usage.aiUse(state, k, "recruit"); }
            }
            if (made >= men) break;
        }
        return (made, gold);
    }
    public static double raisableMen(World state, Kingdom k, Ledger L, double months = 12)
    {
        var caps = armyCaps(state, k);
        double capRoom = Math.Max(0, caps.size * caps.count - (k.stats?.soldiers ?? 0));
        double pool = 0; foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.controller == k.id) pool += Strata.recruitPool(p, "spearman"); }
        double spm = Math.Max(0.001, perSoldierMonth(state, k));
        double armyUpM = (k.stats?.armyUpkeep?["gold"] ?? 0) * 30;
        double left = Math.Max(0, L.inc * 0.95 - (k.stats?.maintenance ?? 0) * 30 - armyUpM);
        double unitGold = Or(UNITS["spearman"]?.cost?["gold"] ?? 0, 9) * Or(k.priceLevel ?? 0, 1);
        double goldMen = (Math.Max(0, k.res["gold"]) + left * months) / (unitGold + spm * months * 0.5);
        return Math.Max(0, Min(capRoom, pool * 0.8, goldMen));
    }
    public static double affordableSoldiers(World state, Kingdom k, Ledger L)
    {
        double free = L.inc * 0.95 - (k.stats?.maintenance ?? 0) * 30;
        return Math.Max(0, free / Math.Max(0.001, perSoldierMonth(state, k)));
    }
    static List<AiOption> armyOptions(World state, Kingdom k, Mind mind, Ledger L, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("armyOptions");
        var o = new List<AiOption>();
        double pw = fieldPower(state, k.id), pps = fieldPerSoldier(state, k);
        mind.soldierMonth = perSoldierMonth(state, k); mind.soldierWorth = mind.soldierMonth * 12 * 1.2;
        double queued = recruiting(state, k) * pps;
        double target = mind.armyTarget;
        double gap = target - pw - queued;
        mind.armyGap = Math.Max(0, gap / Math.Max(0.1, pps));
        var caps = armyCaps(state, k); mind.armyAtCap = (k.stats?.soldiers ?? 0) >= caps.size * caps.count * 0.9;
        double priceLvl = Or(k.priceLevel ?? 0, 1);
        if (gap > pw * 0.03 && k.res["gold"] > 0)
        {
            double men = Math.Ceiling(gap / Math.Max(0.1, pps));
            double gold = Math.Max(100, Math.Min(men * 9 * priceLvl, k.res["gold"] * 0.6));
            o.Add(new AiOption { id = "recruit", label = $"Raise {Str(men)} soldiers", worth = gold * Math.Max(1.2, mind.armyWorth / Math.Max(1, men * 9 * priceLvl)), cost = gold, gold = gold, quiet = true,
                act = cap => { var r = recruitToward(state, k, mind, men, Math.Max(200, cap), rng); return new ActR(r.made > 0, r.gold); } });
        }
        double armyUpM = (k.stats?.armyUpkeep?["gold"] ?? 0) * 30;
        if (k.res["gold"] < 0 && L.inc < L.up && armyUpM > 0)
        {
            o.Add(new AiOption { id = "cut_army", label = "Send soldiers home to pay the debts", worth = 1e9, cost = 0, gold = 0, quiet = false, lever = true, priority = true, act = _ =>
            {
                double share = Clamp(1 - Math.Max(0, L.inc * 0.8 - (L.up - armyUpM)) / armyUpM, 0, 1);
                if (share <= 0.05) return false;
                var hot = new HashSet<int>(mind.hot ?? new List<int>());
                foreach (var pid in Live(k.provinces))
                {
                    var p = state.provinces[pid]; if (p.siege != null || p.controller != k.id) continue;
                    double keep = hot.Contains(pid) ? p.pop * Rebellion.REVOLT.garrisonShare * 1.1 : 0;
                    double tot = unitCount(p.garrison); if (tot <= keep + 10) continue;
                    var take = new NumMap(); double left = Math.Min(tot - keep, tot * share);
                    foreach (var kv in p.garrison.ToList()) { double n = Math.Min(kv.Value, Math.Floor(left)); if (n > 0) { take[kv.Key] = n; left -= n; } }
                    if (take.Count == 0) continue;
                    var r = fromGarrison(state, k, p, take); if (r.ok) dismissUnits(state, r.army, take);
                }
                foreach (var a in armiesOf(state, k.id))
                {
                    if (a.path.Count > 0 || a.siegeOf != null || a.embarked != null || state.provinces[a.loc].owner != k.id) continue;
                    var cut = new NumMap(); foreach (var kv in a.units) if (kv.Key != "bodyguard" && kv.Value != 0) cut[kv.Key] = Math.Ceiling(kv.Value * share);
                    if (unitCount(cut) > 0) dismissUnits(state, a, cut);
                }
                Usage.aiUse(state, k, "army_disband");
                return true;
            } });
        }
        if (!mind.atWar && pw > target * 1.35 && L.gp > 1.15)
        {
            o.Add(new AiOption { id = "disband", label = "Send levies home", worth = 1e9, cost = 0, gold = 0, quiet = false, lever = true, act = _ =>
            {
                var idle = armiesOf(state, k.id).Where(a => a.path.Count == 0 && a.siegeOf == null && a.warband == null && a.embarked == null && state.provinces[a.loc].owner == k.id).OrderByDescending(a => unitCount(a.units)).ThenBy(a => a.id).ToList();
                foreach (var a in idle)
                {
                    var cut = new NumMap(); foreach (var t in new[] { "militia", "spearman", "archer" }) if (a.units[t] != 0) cut[t] = Math.Ceiling(a.units[t] / 2);
                    if (unitCount(cut) > 0 && dismissUnits(state, a, cut).ok) { Usage.aiUse(state, k, "army_disband"); return true; }
                }
                return false;
            } });
        }
        foreach (var t in new[] { "heavy", "medium", "light" })
        {
            var S = SHIPS[t];
            var yard = k.provinces.Select(pid => state.provinces[pid]).Where(p => p.coastal && p.controller == k.id && Economy.lvl(p, "harbor") >= S.harbor).OrderByDescending(p => Economy.lvl(p, "harbor")).ThenBy(p => p.id).FirstOrDefault();
            if (yard == null) continue;
            var fleets = Fleets.fleetsOf(state, k.id);
            double queuedCap = 0; foreach (var pid in k.provinces) if (state.provinces[pid].shipQueue != null) foreach (var q in state.provinces[pid].shipQueue) queuedCap += q.count * SHIPS[q.type].carry;
            double cap = fleets.Sum(f => Fleets.capacity(f)) + queuedCap, fp = 0; foreach (var f in fleets) fp += Fleets.fleetPower(state, f, null);
            double mainArmy = 0; foreach (var a in armiesOf(state, k.id)) mainArmy = Math.Max(mainArmy, unitCount(a.units));
            double wantCap = mind.overseas ? Math.Min(6000, Math.Max(1500, mainArmy)) : 0;
            double enemy = 0; if (state.fleets != null) foreach (var f in state.fleets.ValuesFast()) if (f.owner != k.id && Wars.isAtWar(state, k.id, f.owner)) enemy += Fleets.fleetPower(state, f, null);
            double n = Math.Max(0, Math.Min(4, Math.Ceiling(Math.Max((wantCap - cap) / S.carry, (enemy * 1.2 - fp) / Math.Max(1, S.att)))));
            while (n > 0 && !Fleets.canBuildShips(state, k, yard, t, n).ok) n--;
            if (n <= 0) continue;
            var c = Fleets.canBuildShips(state, k, yard, t, n) as Fleets.BuildRes;
            double cost = matWorth(k, c?.cost ?? S.cost);
            double w = (mind.overseas ? L.inc * 4 : 0) + (enemy > fp ? L.inc * 3 : 0) - S.upkeep * n * 30 * L.A * 0.5;
            string tt = t; var yd = yard; double nn = n;
            if (w > 0) o.Add(new AiOption { id = "ships", label = $"Lay down {Str(n)} {S.name}{(n > 1 ? "s" : "")} at {yard.name}", worth = w, cost = cost, gold = c?.cost?["gold"] ?? 0, act = _ => Fleets.buildShips(state, k, yd, tt, nn) });
            break;
        }
        return o;
    }

    // ---------------------------------------------------------------- the rest of the steward's levers
    static double typicalYield(World state, Kingdom k)
    {
        var ys = k.provinces.Where(pid => pid != k.capital).Select(pid => provinceYield(state, k, state.provinces[pid])).OrderBy(x => x).ToList();
        return ys.Count > 0 ? ys[ys.Count >> 1] : provinceYield(state, k, state.provinces[k.capital]) * 0.3;
    }
    static List<AiOption> landOptions(World state, Kingdom k, Mind mind, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("landOptions");
        var o = new List<AiOption>();
        if (mind.atWar) return o;
        double ox = Economy.overextension(state, k);
        foreach (var p in state.provinces)
        {
            if (p.owner != null || !p.neighbors.Any(n => state.provinces[n.id].owner == k.id)) continue;
            var pp = p;
            if (p.type == "independent")
            {
                var c = Expansion.canAnnex(state, k, p); if (!c.ok) continue;
                double w = (p.stats != null ? provinceYield(state, k, p) : Or(p.pop, 1000) * 0.02) * L.A * 0.7 * (1 + gloryOf(mind.pers, L.knobs)) - (ox > 0 ? L.inc * 2 : 0);
                o.Add(new AiOption { id = "annex", label = $"Annex the free city of {p.name}", worth = w, cost = matWorth(k, c.cost), gold = c.cost?["gold"] ?? 0, act = _ => Expansion.annex(state, k, pp) });
            }
            else if (p.type == "wild")
            {
                var c = Expansion.canColonize(state, k, p); if (!c.ok) continue;
                double w = typicalYield(state, k) * L.A * 0.5 * (1 + gloryOf(mind.pers, L.knobs)) - (ox > 0 ? L.inc * 2 : 0);
                o.Add(new AiOption { id = "colonize", label = $"Colonise {p.name}", worth = w, cost = matWorth(k, c.cost), gold = c.cost?["gold"] ?? 0, act = _ => Expansion.colonize(state, k, pp) });
            }
        }
        return o.OrderByDescending(x => x.worth).Take(2).ToList();
    }
    static readonly string[] FUND_B = { "market", "farm", "houses", "town_hall", "temple" };
    static List<AiOption> crownAndFundOptions(World state, Kingdom k, Mind mind, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("crownAndFundOptions");
        var o = new List<AiOption>();
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid]; if (!Crown.canTakeCrown(state, k, p).ok) continue;
            var @base = whatIf(state, k, p);
            var alt = whatIf(state, k, p, () => { bool d = p.direct; var b = p.baron; p.direct = true; p.baron = null; return () => { p.direct = d; p.baron = b; }; });
            var price = Crown.crownPrice(state, k, p);
            double w = stateWorth(state, k, p, @base, alt, L) - (!string.IsNullOrEmpty(p.baron) ? L.inc * 0.5 : 0);
            if (w > 0) o.Add(new AiOption { id = "crown", label = $"Take {p.name} under the crown", worth = w, cost = price.gold ?? 0, gold = price.gold ?? 0, act = _ => { var r = Crown.takeCrown(state, k, p); if (r.ok) Usage.aiUse(state, k, "crown_take"); return r; } });
        }
        if ((state.day + k.id) % 90 < 31) foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid]; if (!Autonomy.isAutonomous(k, p) || p.investSetByPlayer) continue;
            double inc = Autonomy.provinceGoldMonth(p); if (inc <= 0) continue;
            double best = 0;
            foreach (var b in FUND_B)
            {
                if (p.buildings[b] >= BUILDINGS[b].max) continue;
                var c = Construction.canBuild(state, k, p, b); double cost = c.cost != null ? matWorth(k, c.cost) : 0; if (cost == 0) continue;
                double w = buildingWorth(state, k, mind, p, b, L) - c.cost["gold"] * ECON.maintenance * L.A;
                best = Math.Max(best, w / cost);
            }
            double want = best >= L.gp * L.knobs["keepHurdle"] ? (p.purse > inc * 2 ? 0 : best > 2 * L.gp ? Autonomy.INVEST_MAX * 0.75 : 0.5) : 0.1;
            if (Math.Abs(Autonomy.investOf(p) - want) > 0.01) Autonomy.setInvest(state, k, p, want);
        }
        return o;
    }
    static List<AiOption> realmLevers(World state, Kingdom k, Mind mind, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("realmLevers");
        var o = new List<AiOption>();
        if (!Festival.festivalActive(state, k))
        {
            var c = Festival.canHoldFestival(state, k);
            if (c.ok)
            {
                double w = 0; var sample = k.provinces.Take(12).ToList();
                foreach (var pid in sample)
                {
                    var p = state.provinces[pid]; if (p.stats == null) continue;
                    var a = whatIf(state, k, p); var b = whatIf(state, k, p, () => { double o0 = k.mods["happiness"]; k.mods["happiness"] = o0 + 10; return () => { k.mods["happiness"] = o0; }; });
                    w += stateWorth(state, k, p, a, b, L);
                }
                w = w * (k.provinces.Count / (double)Math.Max(1, sample.Count)) * (12 / L.H) * 1.5;
                o.Add(new AiOption { id = "festival", label = "Proclaim a year of festivals", worth = w, cost = c.cost, gold = c.cost, act = _ => { var r = Festival.holdFestival(state, k); if (r.ok) Usage.aiUse(state, k, "festival"); return r.ok; } });
            }
        }
        {
            double need = (k.stats?.foodUse ?? 0) + (k.stats?.armyUpkeep?["food"] ?? 0), prod = k.stats?.prod?["food"] ?? 0;
            double deficit = need - prod, stock = k.res["food"];
            if (deficit > 0 && (k.foodShortageDays > 0 || stock < deficit * 45))
            {
                double mstock = state.market?.goods != null && state.market.goods.TryGetValue("food", out var mg) ? (mg?.stock ?? 0) : 0;
                double qty = Round(Min(deficit * 60 - stock, Math.Max(0, Market.transportCap(state, k) - (k.marketTrades?["buy"] ?? 0) - (k.marketTrades?["sell"] ?? 0)), k.storage - stock, mstock * 0.5));
                if (qty > 0)
                {
                    var q = Market.quote(state, k, "food", qty);
                    o.Add(new AiOption { id = "food", label = $"Buy {Str(qty)} food against famine", worth = L.inc * 6 + q.gold, cost = q.gold, gold = q.gold, priority = true, quiet = true,
                        act = _ => { var r = Market.trade(state, k, "food", qty, new Rng($"food:{state.seed}:{k.id}:{Str(state.day)}")); if (r.ok) Usage.aiUse(state, k, "market_buy"); return new ActR(r.ok, r.gold); } });
                }
            }
        }
        if (L.gp < 1) foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid]; if (Autonomy.isAutonomous(k, p) || p.queue.Count == 0 || p.queue[0].left <= 3) continue;
            double c = Construction.hurryCost(state, k, p); if (!(c > 0) || k.res["gold"] < c) continue;
            var q = p.queue[0]; double w = matWorth(k, q.cost) * (q.left / 30) * 0.05 * L.A / 12;
            o.Add(new AiOption { id = "hurry", label = $"Hurry the works in {p.name}", worth = w, cost = c, gold = c, quiet = true, act = _ => { var r = Construction.hurryConstruction(state, k, p); if (r.ok) Usage.aiUse(state, k, "hurry_build"); return r.ok; } });
        }
        if ((k.acceptedCultures?.Count ?? 0) < Culture.acceptedSlots(state, k))
        {
            var pop = new OMap<double>();
            foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (!string.IsNullOrEmpty(p.culture) && !Culture.isAccepted(k, p.culture)) pop[p.culture] = (pop.TryGetValue(p.culture, out var v) ? v : 0) + p.pop; }
            var top = pop.OrderByDescending(kv => kv.Value).ThenBy(kv => kv.Key, StringComparer.Ordinal).Select(kv => kv.Key).FirstOrDefault();
            if (top != null && Culture.canAcceptCulture(state, k, top).ok)
            {
                double w = 0;
                foreach (var pid in k.provinces)
                {
                    var p = state.provinces[pid]; if (p.culture != top || p.stats == null) continue;
                    var a = whatIf(state, k, p); var b = whatIf(state, k, p, () => { var l = k.acceptedCultures ??= new(); l.Add(top); return () => { l.RemoveAt(l.Count - 1); }; });
                    w += stateWorth(state, k, p, a, b, L);
                }
                w -= L.inc * 1;
                if (w > 0) o.Add(new AiOption { id = "culture", label = $"Accept the {(CULTURES[top]?.name ?? top)} culture", worth = w, cost = 0, gold = 0, lever = true, act = _ => { var r = Culture.acceptCulture(state, k, top); if (r.ok) Usage.aiUse(state, k, "culture_accepted"); return r.ok; } });
            }
        }
        if (k.stability > 55 && (state.day + k.id * 13) % 365 < 31)
        {
            foreach (var g in GOVERNMENTS.Keys())
            {
                if (g == k.government || GOVERNMENTS[g].tribesOnly || !Government.canChangeGovernment(state, k, g).ok) continue;
                var mods0 = k.mods; var g0 = k.government; double y0 = 0, y1 = 0;
                foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.stats != null) y0 += provinceYield(state, k, p); }
                k.government = g; k.mods = Modifiers.computeMods(state, k); var mods1 = k.mods;
                try { foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.stats != null) y1 += whatIf(state, k, p).yield; } }
                finally { k.government = g0; k.mods = mods0; }
                double w = (y1 - y0) * L.A - L.inc * 6;
                if (state.genVersion >= 4)
                {   // 2.2 interim (audit item 9): the AI also prices admin capacity, stability and research, not only province yield
                    double dAdmin = mods1.Get("adminCap", 0) - mods0.Get("adminCap", 0), dStab = mods1.Get("stability", 0) - mods0.Get("stability", 0), dRes = mods1.Get("civilResearch", 0) - mods0.Get("civilResearch", 0);
                    bool over = k.provinces.Count > Or(mods0.Get("adminCap", 0), 0);
                    w += L.A * L.inc * (dAdmin * (over ? 0.05 : 0.015) + dStab * 0.03 + dRes * 0.5);
                }
                string gg = g; double gold = GOV_CHANGE.cost["gold"];
                if (w > L.inc * 3) o.Add(new AiOption { id = "government", label = $"Reform into a {GOVERNMENTS[g].name}", worth = w, cost = gold, gold = gold, act = _ => { var r = Government.changeGovernment(state, k, gg); if (r.ok) Usage.aiUse(state, k, "government_change"); return r.ok; } });
            }
        }
        return o;
    }

    // ---------------------------------------------------------------- the month's spending
    public static double exchequer(World state, Kingdom k, Mind mind, NumMap knobs, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("exchequer");
        var L = ledger(state, k, mind, knobs);
        mind.goldPrice = Round(L.gp * 100) / 100; mind.horizon = L.H; mind._base = new(); mind._hf = null;
        setTaxes(state, k, mind, L);
        var opts = new List<AiOption>();
        opts.AddRange(armyOptions(state, k, mind, L, rng)); opts.AddRange(buildingOptions(state, k, mind, L)); opts.AddRange(researchOptions(state, k, mind, L));
        opts.AddRange(landOptions(state, k, mind, L)); opts.AddRange(crownAndFundOptions(state, k, mind, L)); opts.AddRange(realmLevers(state, k, mind, L));
        opts.AddRange(diplomacyOptions(state, k, mind, L, rng)); opts.AddRange(courtOptions(state, k, mind, L));
        foreach (var o in opts) o.ratio = o.cost > 0 ? o.worth / o.cost : (o.worth > 0 ? double.PositiveInfinity : double.NegativeInfinity);
        JsSort(opts, OptCmp);
        if (AiDbg.K != null && AiDbg.K == k.id.ToString()) { Console.Error.WriteLine($"DAY {state.day} gold {Js.Str(k.res["gold"])} H {Js.Str(L.H)} gp {Js.Str(L.gp)}"); foreach (var o in opts) Console.Error.WriteLine($"{o.id} | {o.label} | {Js.Str(o.worth)} | {Js.Str(o.cost)} | {Js.Str(o.gold)}"); }
        double floor = k.upkeepDue + L.up * 0.25;
        double hurdle = L.gp * knobs["keepHurdle"];
        double spent = 0; int taken = 0; AiOption blocked = null;
        var counts = new Dictionary<string, int>();
        foreach (var o in opts)
        {
            if (taken >= 12) break;
            if (!o.priority && o.ratio < hurdle) break;
            if ((counts.TryGetValue(o.id, out var cn) ? cn : 0) >= (o.id == "build" ? 3 : 2)) continue;
            double free = k.res["gold"] - floor;
            if (o.gold > 0 && o.gold > free) { if (blocked == null && Finite(o.ratio) && o.id != "recruit") blocked = o; continue; }
            var r = o.act(Math.Max(0, free));
            if (AiDbg.K != null && AiDbg.K == k.id.ToString()) Console.Error.WriteLine($"ACT {o.label} ok={r.ok} free={Str(free)}");
            if (!r.ok) continue;
            counts[o.id] = (counts.TryGetValue(o.id, out var c2) ? c2 : 0) + 1; taken++;
            spent += r.spent ?? o.gold;
            decide(state, k, mind, o.area ?? "steward", o.label + ".", $"Worth {Str(Round(o.worth))} crowns for {Str(Round(o.cost))}.", o.worth, o.quiet ?? true);
        }
        mind.rho = Round(Clamp(blocked != null ? blocked.ratio / Math.Max(0.5, L.gp) : 1, 1, 3) * 100) / 100;
        mind.rhoGold = blocked != null ? Round(blocked.gold) : 0;
        mind.lastSpend = Round(spent);
        mind._base = null; mind._hf = null;
        double use = (k.stats?.foodUse ?? 0) + (k.stats?.armyUpkeep?["food"] ?? 0);
        double days = use > 0 ? k.res["food"] / use : 90;
        mind.work = NumMap.Of(("idle", mind.armyGap > 200 ? 0.14 : mind.atWar ? 0.12 : 0.06));
        mind.foodTarget = days < 60 ? 1 + 0.05 * knobs["faminePremium"] + 0.05 : null;
        return spent;
    }
    /// <summary>The Exchequer's sort: priority first, then worth per crown, worth, label (JS comparator; never 0 on labels).</summary>
    static int OptCmp(AiOption a, AiOption b)
    {
        int c = (b.priority ? 1 : 0) - (a.priority ? 1 : 0); if (c != 0) return c;
        double d = b.ratio - a.ratio; if (d != 0 && !double.IsNaN(d)) return d > 0 ? 1 : -1;
        d = b.worth - a.worth; if (d != 0 && !double.IsNaN(d)) return d > 0 ? 1 : -1;
        return string.CompareOrdinal(a.label, b.label) < 0 ? -1 : 1;
    }
}
