namespace Imperium.Sim;

/// <summary>nobles/privatewars.js: grudges and private wars between noble houses; King's Peace.</summary>
public static partial class PrivateWars
{
    static NumMap PW => PRIVATE_WAR;
    static string pairKey(string a, string b) => string.CompareOrdinal(a, b) < 0 ? a + "|" + b : b + "|" + a;
    public static double grudge(House a, House b) => a?.grudges != null && a.grudges.TryGetValue(b.id, out var v) ? Or(v, 0) : 0;
    public static void addGrudge(World state, House a, House b, double v)
    {
        if (a == null || b == null || a == b) return;
        foreach (var (x, y) in new[] { (a, b), (b, a) })
        {
            x.grudges ??= new OMap<double>();
            double g = Clamp((x.grudges.TryGetValue(y.id, out var cur) ? cur : 0) + v, 0, 100);
            x.grudges[y.id] = g; if (g == 0 || double.IsNaN(g)) x.grudges.Remove(y.id);
        }
    }
    public static List<PrivateWar> privateWarsOf(World state, Kingdom k) => (state.privateWars ?? new()).Where(w => w.kid == k.id).ToList();
    static bool inWar(World state, House h) => (state.privateWars ?? new()).Any(w => w.a == h.id || w.b == h.id);
    public static bool kingsPeaceEnforced(Kingdom k) => k.kingsPeace && k.legitimacy >= PW["kingsPeaceLegit"];
    public static Res setKingsPeace(World state, Kingdom k, bool on) { k.kingsPeace = on; k.modsDirty = true; return Res.Ok(); }
    public static double kingsPeaceLoyalty(Kingdom k) => k.kingsPeace ? PW["kingsPeaceLoyalty"] : 0;
    public static double usurperPlotMult(World state, House h, Kingdom k) => Houses.housePower(state, h, k) > PW["usurperShare"] ? PW["usurperPlot"] : 1;
    public static (double men, double power) houseLevy(World state, House h, Kingdom k)
    {
        double men = 0;
        foreach (var p in Houses.baronies(state, h)) { double g = 0; if (p.garrison != null) foreach (var kv in p.garrison) g += kv.Value; men += Or(p.pop, 0) * PW["levyPop"] + g * PW["levyGarrison"]; }
        double spec = h.specialty == "martial" ? 1.25 : 1; double cap = Armies.armyCaps(state, k).size;
        return (Round(Math.Min(men, cap)), Math.Min(men, cap) * spec);
    }
    public static void privateWarsMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("privateWarsMonthly");
        state.privateWars ??= new List<PrivateWar>();
        foreach (var k in Live(state.kingdoms))
        {
            if (!k.alive || k.tribal || k.id < 0) continue;
            var hs = Houses.housesOf(state, k); if (hs.Count < 2) continue;
            var owner = new Dictionary<int, House>(); foreach (var h in hs) foreach (var p in Houses.baronies(state, h)) owner[p.id] = h;
            var near = new HashSet<string>();
            foreach (var h in hs) foreach (var p in Houses.baronies(state, h)) foreach (var n in p.neighbors) { if (owner.TryGetValue(n.id, out var o) && o != h) near.Add(pairKey(h.id, o.id)); }
            foreach (var h in hs) if (h.grudges != null) foreach (var oid in h.grudges.Keys()) { var o = state.houses[oid]; if (o == null || o.gone) h.grudges.Remove(oid); }
            for (int i = 0; i < hs.Count; i++) for (int j = i + 1; j < hs.Count; j++)
            {
                var a = hs[i]; var b = hs[j];
                double d = near.Contains(pairKey(a.id, b.id)) ? PW["neighbourMonth"] * (1 + Or(k.mods?.Get("grudgeGrowth", 0) ?? 0, 0)) : -PW["fadeMonth"];
                if (d > 0 || grudge(a, b) > 0) addGrudge(state, a, b, d);
            }
            if (state.day % 365 == 0) { var r = hs.Where(h => !h.seat && !h.imprisoned).OrderByDescending(h => h.renown).ToList(); if (r.Count >= 2) addGrudge(state, r[0], r[1], PW["rivalOffice"]); }
            for (int i = 0; i < hs.Count; i++) for (int j = i + 1; j < hs.Count; j++)
            {
                var a = hs[i]; var b = hs[j];
                if (grudge(a, b) < PW["threshold"] || inWar(state, a) || inWar(state, b) || a.imprisoned || b.imprisoned) continue;
                if (kingsPeaceEnforced(k)) { addGrudge(state, a, b, -(grudge(a, b) - PW["threshold"] + 1)); continue; }
                startPrivateWar(state, k, a, b);
            }
        }
        foreach (var w in state.privateWars.ToList()) fightMonth(state, w, rng);
    }
    public static PrivateWar startPrivateWar(World state, Kingdom k, House a, House b)
    {
        var w = new PrivateWar { id = state.nextId++, kid = k.id, a = a.id, b = b.id, start = state.day, score = 0, crown = "allow", backed = null, menA = houseLevy(state, a, k).men, menB = houseLevy(state, b, k).men };
        state.privateWars.Add(w);
        History.chronicle(state, "private_war", $"{a.name} and {b.name} took up arms against each other in {k.name}.", new[] { k.id }, 2);
        if (k.isPlayer) History.notify(state, $"{a.name} and {b.name} are at war. Allow it, arbitrate, forbid it or back a side (Court).", "warning", "nobles");
        return w;
    }
    static void fightMonth(World state, PrivateWar w, Rng rng)
    {
        var k = state.K(w.kid); var A = state.houses[w.a]; var B = state.houses[w.b];
        if (k == null || !k.alive || A == null || B == null || A.gone || B.gone || A.kingdomId != k.id || B.kingdomId != k.id) { endWar(state, w, null, "ended"); return; }
        var la = houseLevy(state, A, k); var lb = houseLevy(state, B, k);
        double pa = la.power * (w.backed == A.id ? 1.5 : 1) * Math.Min(1, w.menA / Math.Max(1, la.men)), pb = lb.power * (w.backed == B.id ? 1.5 : 1) * Math.Min(1, w.menB / Math.Max(1, lb.men));
        double pA = pa / Math.Max(1, pa + pb);
        bool winA = rng.Chance(pA);
        w.score = Clamp(w.score + (winA ? 1 : -1) * (15 + rng.Int(0, 15)), -100, 100);
        w.menA = Math.Max(0, Round(w.menA * (winA ? 0.95 : 0.85))); w.menB = Math.Max(0, Round(w.menB * (winA ? 0.85 : 0.95)));
        double burn = PW["devastation"] / 12;
        foreach (var h in new[] { A, B }) foreach (var p in Houses.baronies(state, h)) { p.pop = Round(p.pop * (1 - burn * 0.3)); p.happiness = Math.Max(0, Or(p.happiness, 50) - burn * 20); }
        double days = state.day - w.start;
        if (Math.Abs(w.score) >= 100 || w.menA == 0 || w.menB == 0 || days >= PW["maxDays"]) endWar(state, w, w.score >= 0 ? A : B, "won");
    }
    static void endWar(World state, PrivateWar w, House winner, string how)
    {
        state.privateWars = state.privateWars.Where(x => x != w).ToList();
        var k = state.K(w.kid); if (winner == null || k == null) return;
        var loser = state.houses[winner.id == w.a ? w.b : w.a];
        var lands = Houses.baronies(state, loser);
        if (lands.Count > 1) { var p = lands.OrderBy(x => Or(x.pop, 0)).First(); p.baron = winner.id; }
        addGrudge(state, winner, loser, -grudge(winner, loser) + 20);
        if (w.backed != null) { if (w.backed == winner.id) Houses.addGift(state, winner, 15, "the crown backed us"); state.houses[w.backed == w.a ? w.b : w.a].feud = true; }
        History.chronicle(state, "private_war", $"{winner.name} won its private war against {loser.name}{(lands.Count > 1 ? " and took a barony" : "")}.", new[] { k.id }, 2);
    }
    public static Res arbitratePrivateWar(World state, Kingdom k, int wid)
    {
        var w = (state.privateWars ?? new()).FirstOrDefault(x => x.id == wid && x.kid == k.id); if (w == null) return Res.No("No such war.");
        if (k.prestige < PW["arbitratePrestige"]) return Res.No($"Needs {Str(PW["arbitratePrestige"])} prestige.");
        k.prestige -= PW["arbitratePrestige"];
        var A = state.houses[w.a]; var B = state.houses[w.b];
        var win = A.renown >= B.renown ? A : B; var lose = win == A ? B : A;
        Houses.addGrievance(state, lose, 10, "lost the crown's arbitration");
        addGrudge(state, A, B, -grudge(A, B) + 30);
        state.privateWars = state.privateWars.Where(x => x != w).ToList();
        History.chronicle(state, "private_war", $"The crown of {k.name} arbitrated between {A.name} and {B.name} in favour of {win.name}.", new[] { k.id }, 1);
        return Res.Ok($"Settled in favour of {win.name}.");
    }
    public sealed class ForbidRes : Res { public bool ignored; }
    public static Res forbidPrivateWar(World state, Kingdom k, int wid)
    {
        var w = (state.privateWars ?? new()).FirstOrDefault(x => x.id == wid && x.kid == k.id); if (w == null) return Res.No("No such war.");
        if (k.legitimacy < PW["forbidLegit"])
        {
            k.legitimacy = Math.Max(0, k.legitimacy + PW["forbidFail"]); w.crown = "ignored";
            return new ForbidRes { ok = true, ignored = true, msg = $"They ignore you (legitimacy under {Str(PW["forbidLegit"])}): {Str(PW["forbidFail"])} legitimacy." };
        }
        var A = state.houses[w.a]; var B = state.houses[w.b];
        addGrudge(state, A, B, -grudge(A, B) + 40);
        state.privateWars = state.privateWars.Where(x => x != w).ToList();
        return Res.Ok("The houses lay down their arms.");
    }
    public static Res backSide(World state, Kingdom k, int wid, string hid)
    {
        var w = (state.privateWars ?? new()).FirstOrDefault(x => x.id == wid && x.kid == k.id); if (w == null) return Res.No("No such war.");
        if (hid != w.a && hid != w.b) return Res.No("Not a side in this war.");
        w.backed = hid; w.crown = "backed"; return Res.Ok();
    }
    public static Res brokerMarriage(World state, Kingdom k, House a, House b)
    {
        double gold = 1000; if (k.res["gold"] < gold) return Res.No($"Needs {Str(gold)} gold.");
        if (inWar(state, a) && (state.privateWars ?? new()).Any(w => (w.a == a.id && w.b == b.id) || (w.a == b.id && w.b == a.id))) return Res.No("They are already at war.");
        k.res["gold"] -= gold; addGrudge(state, a, b, -100);
        History.chronicle(state, "private_war", $"A marriage between {a.name} and {b.name} ended their feud.", new[] { k.id }, 1);
        return Res.Ok();
    }
}
