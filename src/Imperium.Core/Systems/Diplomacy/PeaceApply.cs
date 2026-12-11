namespace Imperium.Sim;

/// <summary>diplomacy/peaceapply.js: what each clause does when the treaty is signed (makePeace in wars.js).</summary>
public static partial class PeaceApply
{
    public static bool allianceBanned(World state, int a, int b) =>
        state.allianceBans != null && state.allianceBans.Any(x => x["until"] > state.day && ((x["a"] == a && x["b"] == b) || (x["a"] == b && x["b"] == a)));

    public static void applyClauses(World state, War w, List<Clause> clauses, Wars.PeaceCtx ctx)
    {
        var winners = ctx.winners; var losers = ctx.losers; int wl = ctx.wl, ll = ctx.ll; var WL = ctx.WL; var LL = ctx.LL;
        Province P(int? id) => id is int i && i >= 0 && i < state.provinces.Count ? state.provinces[i] : null;
        bool lose(int? o) => o is int x && losers.Contains(x);
        foreach (var c in clauses)
        {
            switch (c.type)
            {
                case "cede":
                    {
                        var p = P(c.province); if (p == null || !lose(p.owner)) break;
                        int from = p.owner.Value;
                        Wars.transferProvince(state, p, p.controller is int ctl && winners.Contains(ctl) ? ctl : wl, "treaty");
                        Relations.remember(state, from, p.owner ?? -1, "took_land");
                        break;
                    }
                case "gold": { double g = Math.Max(0, Math.Min(LL.res["gold"], Or(c.gold ?? 0, 0))); if (g > 0) Coin.crownTransfer(state, LL, WL, g); break; }
                case "reparations": Treaties.addTreaty(state, "tribute", ll, wl, null, new TreatiesData { gold = c.gold is double g2 && g2 != 0 && !double.IsNaN(g2) ? g2 : 100, years = c.years == 10 ? 10 : 5 }); break;
                case "vassalize":
                    Treaties.addTreaty(state, "vassal", wl, ll, null, new TreatiesData { rate = 0.15, since = state.day });
                    foreach (var t in state.treaties.Where(x => x.type == "alliance" && (x.a == ll || x.b == ll)).ToList()) Treaties.removeTreaty(state, t);
                    LL.overlord = wl;
                    break;
                case "independence":
                    {
                        var t = state.treaties.FirstOrDefault(x => x.type == "vassal" && ((x.a == ll && x.b == wl) || (x.a == wl && x.b == ll)));
                        if (t != null) { Treaties.removeTreaty(state, t); state.kingdoms[t.b].overlord = null; Relations.remember(state, t.a, t.b, "independence"); }
                        break;
                    }
                case "break_alliance":
                    {
                        if (c.with is not int cw) break;
                        var t = Treaties.findTreaty(state, "alliance", ll, cw); if (t == null) break;
                        Treaties.removeTreaty(state, t);
                        double by = PEACE_CLAUSES["break_alliance"]["banYears"];
                        (state.allianceBans ??= new List<NumMap>()).Add(NumMap.Of(("a", ll), ("b", cw), ("until", state.day + by * DAYS_PER_YEAR)));
                        History.chronicle(state, "treaty", $"By the peace, {LL.name} broke its alliance with {state.K(cw)?.name} (no alliance for {Str(by)} years).", new[] { ll, cw, wl }, 2);
                        break;
                    }
                case "leave_federation": Treaties.leaveFederation(state, ll, "by the terms of a peace"); break;
                case "stop_protection": case "stop_trade": case "end_pact": case "end_guarantee": case "end_access": PeaceTies.apply(state, c, LL, wl); break;
                case "leave_coalition":
                    foreach (var co in state.coalitions) if (co.target == c.target) co.members = co.members.Where(m => m != ll).ToList();
                    History.chronicle(state, "coalition", $"By the peace, {LL.name} left the coalition against {state.K(c.target)?.name}.", new[] { ll, c.target ?? -1 }, 1);
                    break;
                case "release_vassal":
                    {
                        var t = state.treaties.FirstOrDefault(x => x.type == "vassal" && x.a == ll && x.b == c.vassal); if (t == null) break;
                        Treaties.removeTreaty(state, t); var V = state.K(c.vassal); if (V != null) V.overlord = null;
                        History.chronicle(state, "treaty", $"By the peace, {LL.name} freed its vassal {V?.name}.", new[] { ll, c.vassal.Value, wl }, 2);
                        break;
                    }
                case "release_province":
                    {
                        var p = P(c.province); if (p == null || !lose(p.owner) || state.K(p.owner)?.capital == p.id) break;
                        var ruler = PeaceTable.releaseRuler(state, p); if (ruler == null) break;
                        int from = p.owner.Value; var h = p.baron != null ? state.houses?[p.baron] : null;
                        var K = Rebellion.newKingdom(state, new Rng($"{state.seed}:release:{Str(state.day)}:{p.id}"), new Rebellion.NewKingdomOpts
                        {
                            culture = !string.IsNullOrEmpty(p.culture) ? p.culture : state.kingdoms[from].culture,
                            religion = !string.IsNullOrEmpty(p.religion) ? p.religion : state.kingdoms[from].religion,
                            provinces = new List<int> { p.id }, ruler = ruler, leaderFrom = from,
                        });
                        if (h != null) { h.gone = true; foreach (var q in state.provinces) if (q.baron == h.id) q.baron = null; }
                        var r = Relations.rel(state, K.id, wl); r.trust = Or(r.trust, 0) + 30;
                        History.chronicle(state, "peace", $"By the peace, {p.name} was released from {state.kingdoms[from].name} as {K.name}, under {ruler.name}.", new[] { K.id, from, wl }, 3);
                        break;
                    }
                case "humiliate":
                    {
                        var H = PEACE_CLAUSES["humiliate"];
                        WL.prestige = Or(WL.prestige, 0) + H["prestige"]; LL.prestige = Or(LL.prestige, 0) - H["prestige"];
                        Houses.legitimacyEvent(state, LL, H["legitimacy"], "humiliated in a peace treaty");
                        History.chronicle(state, "peace", $"{LL.name} was publicly humiliated by {WL.name}.", new[] { ll, wl }, 2);
                        break;
                    }
                case "prisoners":
                    {
                        if (state.hostages != null)
                        {
                            foreach (var h in state.hostages)
                                if (winners.Contains((int)h["from"]) && losers.Contains((int)h["by"])) { var ch = state.chars[(int)h["char"]]; if (ch != null) ch.captive = null; h["done"] = 1; }
                            state.hostages = state.hostages.Where(h => !(h.Has("done") && h["done"] != 0)).ToList();
                        }
                        foreach (var r in state.prisonerReturns ?? new List<PrisonerReturns>()) if (winners.Contains((int)r.k)) r.day = state.day;
                        break;
                    }
                case "claims":
                    if (state.claims != null) state.claims = state.claims.Where(x => !(losers.Contains(x.holder) && winners.Contains(x.target))).ToList();
                    break;
            }
        }
    }
}
