namespace Imperium.Sim;

/// <summary>diplomacy/rivals.js (1.4.6/1.4.7): every realm chooses one rival.</summary>
public static class Rivals
{
    public static int? rivalOf(World state, int kid) { var k = state.K(kid); var r = k?.rival; return r != null && state.K(r)?.alive == true ? r : null; }
    public static bool areRivals(World state, int a, int b) => rivalOf(state, a) == b || rivalOf(state, b) == a;
    public static double rivalOpinion(World state, int a, int b) => areRivals(state, a, b) ? RIVAL["opinion"] : 0;
    public static bool tiedTo(World state, int a, int b)
    {
        if (Treaties.alliesOf(state, a).Contains(b) || Treaties.hasTreaty(state, "defensive_pact", a, b) || Treaties.hasTreaty(state, "nap", a, b) || Treaties.hasTreaty(state, "marriage", a, b)) return true;
        var fa = Treaties.federationOf(state, a); if (fa != null && fa == Treaties.federationOf(state, b)) return true;
        return Treaties.overlordOf(state, a) == b || Treaties.overlordOf(state, b) == a;
    }
    public static Res canChooseRival(World state, Kingdom k, int t)
    {
        var T = state.K(t);
        if (T == null || !T.alive || t == k.id || t < 0) return Res.No("Invalid realm.");
        if (tiedTo(state, k.id, t)) return Res.No("You cannot name an ally, pact partner, spouse's house, federation fellow or vassal your rival.");
        if (k.rival == t && rivalOf(state, k.id) == t) return Res.No("Already your rival.");
        if (rivalOf(state, k.id) != null && state.day - (k.rivalSince ?? -1e9) < RIVAL["changeYears"] * DPY) return Res.No($"A rival can be changed once in {Str(RIVAL["changeYears"])} years.");
        return Res.Ok();
    }
    public static void setRival(World state, Kingdom k, int t, string why = "")
    {
        k.rival = t; k.rivalSince = state.day; k.rivalWarned = false; k.rivalPenaltyWarned = false;
        History.chronicle(state, "rivalry", $"{k.name} named {state.kingdoms[t].name} its rival{(string.IsNullOrEmpty(why) ? "" : " " + why)}.", new[] { k.id, t }, 2);
    }
    public static int? pickRival(World state, Kingdom k, Func<int, double> score = null)
    {
        var pool = NewGame.neighborsOf(state, k).Where(t => state.K(t)?.alive == true && t >= 0 && !tiedTo(state, k.id, t)).ToList();
        if (pool.Count == 0)
        {
            var c = state.provinces[k.capital];
            pool = state.kingdoms.Where(x => x.alive && x.id >= 0 && x.id != k.id && !tiedTo(state, k.id, x.id) && x.capital >= 0 && x.capital < state.provinces.Count)
                .Select(x => (id: x.id, d: Hypot(state.provinces[x.capital].cx - c.cx, state.provinces[x.capital].cy - c.cy)))
                .OrderBy(x => x.d).ThenBy(x => x.id).Take(4).Select(x => x.id).ToList();
        }
        if (pool.Count == 0) return null;
        double mine = Math.Max(1, Actions.militaryPower(state, k.id));
        var f = score ?? ((Func<int, double>)(t => -Math.Abs(JsMath.log(Math.Max(1, Actions.militaryPower(state, t)) / mine))));
        return pool.Select(t => (t, s: f(t))).OrderByDescending(x => x.s).ThenBy(x => x.t).First().t;
    }
    public static double rivalGraceLeft(World state, Kingdom k) => Math.Max(0, (k.rivalGraceUntil ?? 0) - state.day);
    public static void rivalsMonthly(World state)
    { using var __prof = Imperium.Core.Prof.S("rivalsMonthly");
        foreach (var k in state.kingdoms)
        {
            if (!k.alive || k.id < 0) continue;
            if (k.rivalGraceUntil == null) k.rivalGraceUntil = state.day + RIVAL["graceStartDays"];
            var r = rivalOf(state, k.id);
            if (k.rival != null && (r == null || tiedTo(state, k.id, r.Value)))
            {
                var was = state.K(k.rival);
                k.rival = null; r = null; k.rivalGraceUntil = Math.Max(k.rivalGraceUntil.Value, state.day + RIVAL["graceLostDays"]);
                if (k.isPlayer) History.notify(state, $"Our rivalry with {was?.name ?? "a fallen realm"} has ended. Name a new rival within {Str(RIVAL["graceLostDays"])} days, or lose legitimacy and prestige every month.", "diplomacy", "realm");
            }
            if (aiControlled(k)) AiRival.aiRivalMonthly(state, k);
            if (rivalOf(state, k.id) != null) continue;
            double left = rivalGraceLeft(state, k);
            if (left > 0)
            {
                if (k.isPlayer && !k.autoManage && left <= 31 && left > 0 && !k.rivalWarned) { k.rivalWarned = true; History.notify(state, $"Name a rival within {Str(left)} days (right-click a realm), or the crown loses {Str(RIVAL["noRivalLegit"])} legitimacy and {Str(RIVAL["noRivalPrestige"])} prestige every month.", "bad", "realm"); }
                continue;
            }
            k.rivalLessMonths = Or(k.rivalLessMonths, 0) + 1;
            if (k.isPlayer && !k.autoManage && !k.rivalPenaltyWarned) { k.rivalPenaltyWarned = true; History.notify(state, $"We have named no rival: the crown loses {Str(RIVAL["noRivalLegit"])} legitimacy and {Str(RIVAL["noRivalPrestige"])} prestige every month until we do (right-click a realm).", "bad", "realm"); }
            Houses.legitimacyEvent(state, k, -RIVAL["noRivalLegit"], "no rival named");
            k.prestige = Or(k.prestige, 0) - RIVAL["noRivalPrestige"];
        }
    }
}
