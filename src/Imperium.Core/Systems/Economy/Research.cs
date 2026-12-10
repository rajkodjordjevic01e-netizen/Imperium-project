namespace Imperium.Sim;

/// <summary>economy/research.js: civil and military tracks, one technology each, shared queue.</summary>
public static class Research
{
    public static NumMap techCost(string t, double level) { var d = TECHS[t]; return scaleRes(d.cost, (d.gp ? 1 : TECH_SLOW.res) * JsMath.pow(TECH_RES_GROWTH, level - 1) * (d.gp && level > 1 ? GUNPOWDER_MULT : 1)); }
    public static double techPoints(string t, double level) { var d = TECHS[t]; return Round(d.pts * (d.gp ? 1 : TECH_SLOW.pts) * JsMath.pow(d.gp ? TECH_SLOW.gunpowderPtsGrowth : TECH_PTS_GROWTH, level - 1) * (d.gp && level > 1 ? GUNPOWDER_MULT : 1)); }
    public readonly record struct Gate(string b, double level);
    public static Gate? techGate(string t, double level) { var d = TECHS[t]; if (d == null || d.gp || level < TECH_SLOW.gateFrom) return null; return new Gate(TECH_SLOW.gate[d.track], level - TECH_SLOW.gateOffset); }
    public readonly record struct Rates(double civil, double military) { public double this[string tr] => tr == "civil" ? civil : military; }
    public static Rates researchRates(World state, Kingdom k)
    {
        double uni = 0, acad = 0, bar = 0;
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.controller != k.id) continue; double w = pid == k.capital ? 1 : TECH_SLOW.outerShare; uni += Economy.effLvl(p, "university") * w; acad += Economy.effLvl(p, "academy") * w; bar += Economy.effLvl(p, "barracks") * w; }
        return new Rates((2 + uni) * (1 + Or(k.mods["civilResearch"], 0)) * (k.stability < 30 ? 0.8 : 1), 1.5 + acad * 1.5 + bar * 0.1);
    }
    public static double nextLevel(Kingdom k, string t)
    {
        double L = Or(k.techs[t], 0) + 1;
        if (k.research.civil?.id == t) L++;
        if (k.research.military?.id == t) L++;
        return L;
    }
    public sealed class Check { public bool ok; public string reason; public NumMap cost; public double pts, level; }
    public static Check canResearch(World state, Kingdom k, string t)
    {
        var d = TECHS[t]; if (d == null) return new Check { ok = false, reason = "Unknown technology." };
        double level = nextLevel(k, t);
        var cost = techCost(t, level); double pts = techPoints(t, level);
        if (cost["gold"] != 0 && !double.IsNaN(cost["gold"])) cost["gold"] *= Coin.priceLevel(k);
        Check r(string reason) => new Check { ok = false, reason = reason, cost = cost, pts = pts, level = level };
        if (level > d.max) return r("Fully researched.");
        if (k.research[d.track] != null) return r($"Your {d.track} scholars are busy with {TECHS[k.research[d.track].id].name}.");
        if (d.req != null) foreach (var kv in d.req)
        {
            string q = kv.Key;
            if (TECHS[q] != null && Or(k.techs[q], 0) < kv.Value) return r($"Requires {TECHS[q].name} {Str(kv.Value)}.");
            if (BUILDINGS[q] != null)
            {
                double best = 0; foreach (var pid in k.provinces) best = Math.Max(best, Economy.lvl(state.provinces[pid], q));
                if (best < kv.Value) return r($"Requires {BUILDINGS[q].name} level {Str(kv.Value)}.");
            }
        }
        { var g = techGate(t, level); if (g is Gate gg) { double best = 0; foreach (var pid in k.provinces) best = Math.Max(best, Economy.lvl(state.provinces[pid], gg.b)); if (best < gg.level) return r($"Level {Str(level)} needs a {BUILDINGS[gg.b].name} of level {Str(gg.level)}."); } }
        if (k.res["gold"] < 0) return r("The treasury is in debt: research is suspended.");
        if (!hasRes(k.res, cost)) return r("Not enough resources.");
        return new Check { ok = true, cost = cost, pts = pts, level = level };
    }
    public static Check startResearch(World state, Kingdom k, string t)
    {
        var c = canResearch(state, k, t); if (!c.ok) return c;
        payRes(k.res, c.cost);
        k.research[TECHS[t].track] = new ResearchSlot { id = t, level = c.level, progress = 0, need = c.pts, cost = c.cost };
        return c;
    }
    public static bool cancelResearch(World state, Kingdom k, string track)
    {
        var r = k.research[track]; if (r == null) return false;
        addRes(k.res, r.cost, 0.5); k.research[track] = null; return true;
    }
    public readonly record struct Done(string id, double level);
    static readonly string[] TRACKS = { "civil", "military" };
    public static List<Done> researchTick(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("researchTick");
        var rates = researchRates(state, k); var done = new List<Done>();
        foreach (var tr in TRACKS)
        {
            var r = k.research[tr];
            if (r == null) continue;
            r.progress += rates[tr];
            if (r.progress >= r.need) { k.techs[r.id] = r.level; k.modsDirty = true; done.Add(new Done(r.id, r.level)); k.research[tr] = null; }
        }
        if (k.researchQueue.Count > 0)
        {
            for (int i = 0; i < k.researchQueue.Count; i++)
            {
                string t = k.researchQueue[i]; string tr = TECHS[t]?.track;
                if (tr == null || k.research[tr] != null) continue;
                var c = startResearch(state, k, t);
                if (c.ok || c.reason == "Fully researched.") { k.researchQueue.RemoveAt(i); i--; }
            }
        }
        return done;
    }
}
