namespace Imperium.Sim;

/// <summary>diplomacy/peacetable.js: 1.4.7 "The Peace Table". A peace is a list of clauses whose total war-score
/// cost may not exceed the winner's war score.</summary>
public static partial class PeaceTable
{
    public static List<Clause> clausesOf(PeaceTerms terms)
    {
        if (terms == null) return new List<Clause>();
        if (terms.clauses != null) return terms.clauses;
        var o = new List<Clause>();
        switch (terms.type)
        {
            case "cede": foreach (var pid in terms.provinces ?? new List<int>()) o.Add(new Clause { type = "cede", province = pid }); break;
            case "tribute": o.Add(new Clause { type = "reparations", gold = terms.gold is double g && g != 0 && !double.IsNaN(g) ? g : 100, years = 5 }); break;
            case "vassalize": o.Add(new Clause { type = "vassalize" }); break;
            case "independence": o.Add(new Clause { type = "independence" }); break;
        }
        if (terms.gold is double gg && gg != 0 && !double.IsNaN(gg) && terms.type != "tribute") o.Add(new Clause { type = "gold", gold = gg });
        return o;
    }
    public static PeaceTerms makeTerms(string winner, List<Clause> clauses = null) => new() { winner = winner, clauses = clauses ?? new List<Clause>() };
    public static bool isWhite(PeaceTerms terms) => clausesOf(terms).Count == 0;
    static int loserLeader(War w, string winner) => winner == "att" ? w.defLeader : w.attLeader;
    static int winnerLeader(War w, string winner) => winner == "att" ? w.attLeader : w.defLeader;

    public static double baseCost(World state, Clause clause)
    {
        var C = clause.type != null ? PEACE_CLAUSES[clause.type] : null; if (C == null) return 0;
        switch (clause.type)
        {
            case "cede":
                {
                    if (clause.province is not int pid || pid < 0 || pid >= state.provinces.Count) return 0;
                    var p = state.provinces[pid];
                    return C["base"] + C["perValue"] * NewGame.provinceValue(p) + (state.K(p.owner)?.capital == p.id ? C["capital"] : 0);
                }
            case "gold": return Or(clause.gold ?? 0, 0) / C["goldPerPoint"];
            case "reparations": return (C["base"] + Or(clause.gold ?? 0, 0) / C["goldPerPoint"]) * (clause.years == 10 ? C["tenYears"] : 1);
            default: return C["base"];
        }
    }
    /// <summary>CB_TERM: which casus-belli term a clause falls under. Key present with null = never modified; missing key = undefined.</summary>
    static readonly Dictionary<string, string> CB_TERM = new()
    {
        ["cede"] = "cede", ["gold"] = "tribute", ["reparations"] = "tribute", ["vassalize"] = "vassalize", ["humiliate"] = "humiliate", ["release_vassal"] = "release", ["release_province"] = "release",
        ["independence"] = "independence", ["stop_protection"] = "leave", ["stop_trade"] = "leave", ["end_pact"] = "leave", ["end_guarantee"] = "leave", ["end_access"] = "leave", ["break_alliance"] = "leave", ["leave_federation"] = "leave", ["leave_coalition"] = "leave", ["prisoners"] = null, ["claims"] = null,
    };
    public static double clauseCbMult(World state, War w, Clause clause)
    {
        var cb = w.cb; CB_TERM.TryGetValue(clause.type ?? "", out var term);
        if (cb == null || term == null) return 1;
        if (cb.type == "none") return CB_RULES.noneMult;
        var d = (cb.type != null ? CB[cb.type] : null) ?? CB["none"];
        bool covered = d.terms.Contains(term) || (cb.type == "coalition" && (term == "cede" || term == "leave"));
        if (!covered) return CB_RULES.extraMult;
        if (term == "cede" && cb.provinces != null && cb.provinces.Count > 0 && cb.type != "coalition") return clause.province is int pp && cb.provinces.Contains(pp) ? CB_RULES.cheapMult : CB_RULES.extraMult;
        return CB_RULES.cheapMult;
    }
    public sealed class Cost { public double cost; public List<string> why; }
    public static Cost clauseCost(World state, War w, Clause clause, string winner)
    {
        double @base = baseCost(state, clause);
        if (CB_TERM.TryGetValue(clause.type ?? "", out var t) && t == null) return new Cost { cost = @base, why = new() };
        var why = new List<string>();
        double cbm = clauseCbMult(state, w, clause);
        if (cbm < 1) why.Add("casus belli: half"); else if (w.cb?.type == "none" && cbm > 1) why.Add("no casus belli: double"); else if (cbm > 1) why.Add("not covered by the casus belli: +50%");
        double sphere = w.sphere != null ? PEACE["sphereMult"] : 1; if (sphere > 1) why.Add("sphere of influence: +50%");
        var wl = state.K(winnerLeader(w, winner));
        double neg = Math.Max(PEACE["negotiationFloor"], 1 - Or(wl?.mods?.Get("peaceTerms", 0) ?? 0, 0)); if (neg < 1) why.Add($"Negotiation: -{Str(Round((1 - neg) * 100))}%");
        return new Cost { cost = @base * cbm * sphere * neg, why = why };
    }
    public static double termsCost(World state, War w, PeaceTerms terms)
    {
        string winner = !string.IsNullOrEmpty(terms.winner) ? terms.winner : (w.score >= 0 ? "att" : "def");
        double s = 0; foreach (var c in clausesOf(terms)) s += clauseCost(state, w, c, winner).cost; return s;
    }
    public static double scoreFor(War w, string side) => Math.Max(0, side == "att" ? w.score : -w.score);

    public static Res clauseValid(World state, War w, Clause clause, string winner)
    {
        var losers = winner == "att" ? w.def : w.att; var mine = winner == "att" ? w.att : w.def;
        var LL = state.kingdoms[loserLeader(w, winner)];
        Province P(int? id) => id is int i && i >= 0 && i < state.provinces.Count ? state.provinces[i] : null;
        switch (clause.type)
        {
            case "cede": { var p = P(clause.province); if (p == null || !(p.owner is int o && losers.Contains(o))) return Res.No("Not a province of the losing side."); return Res.Ok(); }
            case "gold": if (!(clause.gold > 0)) return Res.No("No gold asked."); if (clause.gold > Math.Max(0, LL.res["gold"])) return Res.No($"Their treasury holds only {Str(Round(Math.Max(0, LL.res["gold"])))} gold."); return Res.Ok();
            case "reparations": if (!(clause.gold > 0)) return Res.No("No gold asked."); if (clause.years != 5 && clause.years != 10) return Res.No("Reparations run 5 or 10 years."); return Res.Ok();
            case "vassalize": if (Treaties.overlordOf(state, LL.id) != null) return Res.No("They are already a vassal."); if (w.goal == "civil_war") return Res.No("Not in a civil war."); return Res.Ok();
            case "break_alliance": if (!(clause.with is int cw && Treaties.alliesOf(state, LL.id).Contains(cw))) return Res.No("They are not allied with that realm."); if (mine.Contains(clause.with.Value)) return Res.No("That realm fights on your side."); return Res.Ok();
            case "leave_federation": return Treaties.federationOf(state, LL.id) != null ? Res.Ok() : Res.No("They are in no federation.");
            case "leave_coalition": return Treaties.coalitionsOf(state, LL.id).Any(c => c.target == clause.target) ? Res.Ok() : Res.No("They are not in that coalition.");
            case "release_vassal": return clause.vassal is int vv && Treaties.vassalsOf(state, LL.id).Contains(vv) ? Res.Ok() : Res.No("Not their vassal.");
            case "release_province":
                {
                    var p = P(clause.province); if (p == null || !(p.owner is int o && losers.Contains(o))) return Res.No("Not a province of the losing side.");
                    if (state.K(p.owner)?.capital == p.id) return Res.No("A capital cannot be released.");
                    return releaseRuler(state, p) != null ? Res.Ok() : Res.No("No noble house holds it: there is nobody to rule it.");
                }
            case "stop_protection": case "stop_trade": case "end_pact": case "end_guarantee": case "end_access": return PeaceTies.valid(state, clause, LL.id, mine);
            case "humiliate": case "prisoners": case "claims": return Res.Ok();
            case "independence": return w.goal == "independence" ? Res.Ok() : Res.No("Only in a war of independence.");
            default: return Res.No("Unknown clause.");
        }
    }
    static readonly HashSet<string> ONCE = new() { "gold", "reparations", "vassalize", "humiliate", "prisoners", "claims", "leave_federation", "independence" };
    static string keyPart(Clause c) { int? v = c.province ?? c.with ?? c.target ?? c.vassal; return v?.ToString() ?? ""; }
    public static Res termsValid(World state, War w, PeaceTerms terms, bool offeredByLoser = false)
    {
        string winner = terms.winner; var cl = clausesOf(terms);
        var seen = new HashSet<string>();
        foreach (var c in cl)
        {
            var v = clauseValid(state, w, c, winner); if (!v.ok) return v;
            string key = c.type + ":" + keyPart(c);
            string k2 = ONCE.Contains(c.type) ? c.type : key;
            if (seen.Contains(k2) || (c.type == "release_province" && seen.Contains("cede:" + c.province)) || (c.type == "cede" && seen.Contains("release_province:" + c.province))) return Res.No("A clause appears twice.");
            seen.Add(k2);
        }
        if (!offeredByLoser && cl.Count > 0)
        {
            double cost = termsCost(state, w, terms), budget = scoreFor(w, winner);
            if (cost > budget + 1e-6) return Res.No($"The terms cost {Str(Round(cost))} war score; you have {Str(Round(budget))}.");
        }
        return Res.Ok();
    }

    /// <summary>The noble who would rule a released province: the house head, else another adult of that house.</summary>
    public static Character releaseRuler(World state, Province p)
    {
        var h = p.baron != null ? state.houses?[p.baron] : null; if (h == null || h.gone) return null;
        bool ok(Character c) => c != null && c.alive && c.captive == null && c.post?.type != "ruler" && Chars.isAdult(state, c) && Chars.canHold(state, c, "ruler", c.culture, false);
        var head = state.chars[h.headId]; if (ok(head)) return head;
        foreach (var c in state.chars.ValuesFast()) if (c.house == h.id && ok(c)) return c;
        return null;
    }

    public static string describeClauses(World state, PeaceTerms terms)
    {
        var cl = clausesOf(terms); if (cl.Count == 0) return "white peace (status quo)";
        string K(int? id) => state.K(id)?.name is string n && n != "" ? n : "?";
        string PN(int? id) => id is int i && i >= 0 && i < state.provinces.Count ? state.provinces[i].name : "undefined";
        var parts = new List<string>();
        var ceded = cl.Where(c => c.type == "cede").Select(c => PN(c.province)).ToList();
        if (ceded.Count > 0) parts.Add("cede " + string.Join(", ", ceded));
        foreach (var c in cl)
        {
            switch (c.type)
            {
                case "gold": parts.Add($"{Str(Round(c.gold ?? double.NaN))} gold"); break;
                case "reparations": parts.Add($"reparations of {Str(Round(c.gold ?? double.NaN))} gold a month for {(c.years is double y ? Str(y) : "undefined")} years"); break;
                case "vassalize": parts.Add("the loser becomes a vassal"); break;
                case "break_alliance": parts.Add($"break the alliance with {K(c.with)}"); break;
                case "leave_federation": parts.Add("leave the federation"); break;
                case "leave_coalition": parts.Add($"leave the coalition against {K(c.target)}"); break;
                case "release_vassal": parts.Add($"free {K(c.vassal)}"); break;
                case "release_province": parts.Add($"release {PN(c.province)} as a realm"); break;
                case "humiliate": parts.Add("public humiliation"); break;
                case "prisoners": parts.Add("return prisoners"); break;
                case "claims": parts.Add("renounce claims"); break;
                case "independence": parts.Add("independence"); break;
                case "stop_protection": case "stop_trade": case "end_pact": case "end_guarantee": case "end_access": parts.Add(PeaceTies.describe(state, c)); break;
            }
        }
        return string.Join("; ", parts);
    }
}
