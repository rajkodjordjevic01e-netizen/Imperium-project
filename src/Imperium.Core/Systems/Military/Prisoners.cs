namespace Imperium.Sim;

/// <summary>military/prisoners.js: prisoners of war (release, recruit, execute; generals ransomed, held or executed).</summary>
public static partial class Prisoners
{
    public static class PRISONERS { public const double minShare = 0.1, maxShare = 0.25, pursuitBonus = 0.05, recruitShare = 0.2, returnDays = 90, executeMorale = 5, ransomBase = 400, ransomPerSkill = 120; }
    public sealed class Choice { public string soldiers, general; }

    public static ReportsPrisoners takePrisoners(World state, BattleReport res, List<Army> att, List<Army> def, int? aK, int? dK, Rng rng)
    {
        string lost = res.winner == "attacker" ? "defender" : "attacker";
        int? loserK = lost == "attacker" ? aK : dK, winnerK = lost == "attacker" ? dK : aK;
        if (loserK == null || winnerK == null || loserK < 0 || winnerK < 0) return null;
        var side = lost == "attacker" ? res.attacker : res.defender;
        var winSide = lost == "attacker" ? res.defender : res.attacker;
        double cav = 0; if (winSide.survivors != null) foreach (var kv in winSide.survivors) if (UNITS[kv.Key]?.cls == "cavalry") cav += kv.Value;
        double share = PRISONERS.minShare + rng.Next() * (PRISONERS.maxShare - PRISONERS.minShare) + (cav > 200 ? PRISONERS.pursuitBonus : 0);
        var units = new NumMap();
        if (side.losses != null)
            foreach (var kv in side.losses)
            {
                var U = UNITS[kv.Key];
                if (U?.noRecruit == true || U?.cls == "siege") continue;
                double n = Math.Min(kv.Value, Math.Floor(kv.Value * share));
                if (n > 0) units[kv.Key] = n;
            }
        double total = Combat.unitCount(units);
        int? general = null;
        var losers = lost == "attacker" ? att : def;
        if (res.generalSlain == null)
        {
            int? g = null; foreach (var a in losers) if (a.general != null && state.chars[a.general.Value]?.alive == true) { g = a.general; break; }
            if (g != null && rng.Chance(cav > 300 ? 0.3 : 0.15)) general = g;
        }
        if (total == 0 && general == null) return null;
        res.prisoners = new ReportsPrisoners { units = units, total = total, from = loserK.Value, by = winnerK.Value };
        if (general != null) res.generalCaptured = general;
        return res.prisoners;
    }

    public static void resolvePrisoners(World state, ReportsPrisoners pr, Choice choice, Rng rng)
    {
        var W = state.K(pr.by); var L = state.K(pr.from);
        if (W?.alive != true) return;
        var o = new List<string>();
        void send(NumMap units)
        {
            if (L?.alive != true || Combat.unitCount(units) == 0) return;
            (state.prisonerReturns ??= new List<PrisonerReturns>()).Add(new PrisonerReturns { k = L.id, units = units, day = state.day + PRISONERS.returnDays });
        }
        if (choice.soldiers == "release")
        {
            send(pr.units);
            if (state.genVersion < 4 || pr.total >= Standing.RELEASE_HONOR_MIN) Standing.addHonor(state, W, HONOR["releasePrisoners"]); // 2.2: honour only for releasing a large host if (L?.alive == true) Relations.adjust(state, L.id, W.id, trust: 5, hostility: -4);
            o.Add($"released {Str(pr.total)} prisoners");
        }
        else if (choice.soldiers == "recruit")
        {
            var join = new NumMap(); var back = new NumMap();
            foreach (var kv in pr.units)
            {
                string t = kv.Key;
                if (Strata.isNobleUnit(t) || UNITS[t].gunpowder) { back[t] = kv.Value; continue; }
                double n = Math.Floor(kv.Value * PRISONERS.recruitShare);
                if (n != 0) join[t] = n;
                if (kv.Value - n != 0) back[t] = kv.Value - n;
            }
            var a = pr.army != null ? state.armies[pr.army.Value] : null;
            double room = a != null && a.owner == W.id && a.fed == null && a.warband == null ? Math.Max(0, Armies.armyCaps(state, W).size - Combat.unitCount(a.units)) : 0; // 2.0.1: prisoners never join the Federation Army
            var capP = W.capital >= 0 && W.capital < state.provinces.Count ? state.provinces[W.capital] : null;
            foreach (var kv in join)
            {
                double n = Math.Min(room, kv.Value); room -= n;
                if (n > 0) a.units[kv.Key] = Or(a.units[kv.Key], 0) + n;
                if (kv.Value - n > 0 && capP != null) capP.garrison[kv.Key] = Or(capP.garrison[kv.Key], 0) + kv.Value - n;
            }
            if (a != null && a.owner == W.id && Combat.unitCount(join) > 0) { a.morale = Math.Max(10, a.morale - 10); a.turncoats = NumMap.Of(("until", state.day + 360)); }
            send(back);
            o.Add($"pressed {Str(Combat.unitCount(join))} prisoners into service and let {Str(Combat.unitCount(back))} go home");
        }
        else if (choice.soldiers == "execute")
        {
            Standing.addHonor(state, W, HONOR["executePrisoners"], "executed prisoners");
            foreach (var k in state.kingdoms) if (k.alive && k.id != W.id) Relations.adjust(state, k.id, W.id, trust: -3, fear: 4);
            if (L?.alive == true)
            {
                Relations.remember(state, L.id, W.id, "executed_prisoners");
                foreach (var k in state.kingdoms) if (k.alive && k.id != W.id && k.id != L.id && k.religion == L.religion) Relations.adjust(state, k.id, W.id, trust: -4, hostility: 6);
            }
            if (pr.army != null && state.armies[pr.army.Value] != null) state.armies[pr.army.Value].bloodied = true;
            o.Add($"put {Str(pr.total)} prisoners to the sword");
        }
        if (pr.general != null)
        {
            var c = state.chars[pr.general.Value];
            if (c?.alive == true)
            {
                if (choice.general == "ransom" && L?.alive == true)
                {
                    double gold = Round(PRISONERS.ransomBase + PRISONERS.ransomPerSkill * Or(c.skills["martial"], 0));
                    double paid = Math.Min(Math.Max(0, L.res["gold"]), gold); Coin.crownTransfer(state, L, W, paid);
                    o.Add($"ransomed {c.name} for {Str(paid)} gold");
                }
                else if (choice.general == "hostage" && L?.alive == true)
                {
                    c.captive = NumMap.Of(("by", W.id), ("day", state.day)); c.post = null;
                    foreach (var a in state.armies.Values()) if (a.general == c.id) a.general = null;
                    (state.hostages ??= new List<NumMap>()).Add(NumMap.Of(("char", c.id), ("by", W.id), ("from", L.id), ("day", state.day)));
                    foreach (var w in Wars.warsOf(state, W.id)) { var sw = Wars.sideOf(w, W.id); var sl = Wars.sideOf(w, L.id); if (sw != null && sl != null && sw != sl) w.points[sw] += 10; }
                    o.Add($"holds {c.name} hostage");
                }
                else if (choice.general == "execute")
                {
                    Kin.kinAvenge(state, c, state.chars[W.rulerId]);
                    c.alive = false; c.died = state.day; c.deathCause = "executed"; (state.deathQueue ??= new List<int>()).Add(c.id);
                    if (L?.alive == true) { L.legitimacy = Math.Max(0, L.legitimacy - 10); Relations.remember(state, L.id, W.id, "assassination"); }
                    Standing.addHonor(state, W, HONOR["executeGeneral"], "executed a captured general");
                    foreach (var k in state.kingdoms) if (k.alive && k.id != W.id) Relations.adjust(state, k.id, W.id, trust: -6);
                    o.Add($"executed the captured general {c.name}");
                }
            }
        }
        if (o.Count > 0)
        {
            string text = $"{W.name} {string.Join(" and ", o)} after the battle{(L != null ? " against " + L.name : "")}.";
            var ks = new List<int> { W.id }; if (L != null) ks.Add(L.id);
            History.chronicle(state, "prisoners", text, ks, choice.soldiers == "execute" || choice.general == "execute" ? 2 : 1);
            if (L?.isPlayer == true) History.notify(state, text, choice.soldiers == "execute" ? "bad" : "info", "military");
            if (!W.isPlayer) History.activity(state, W.id, text, "Prisoners of war.");
        }
    }

    public static void prisonersMonthly(World state)
    { using var __prof = Imperium.Core.Prof.S("prisonersMonthly");
        if (state.prisonerReturns != null && state.prisonerReturns.Count > 0)
        {
            var keep = new List<PrisonerReturns>();
            foreach (var r in state.prisonerReturns)
            {
                var K = state.K((int)r.k);
                if (K?.alive != true) continue;
                if (state.day < r.day) { keep.Add(r); continue; }
                var cap = K.capital >= 0 && K.capital < state.provinces.Count ? state.provinces[K.capital] : null;
                if (cap != null) foreach (var kv in r.units) cap.garrison[kv.Key] = Or(cap.garrison[kv.Key], 0) + kv.Value;
                if (K.isPlayer) History.notify(state, $"{Str(Combat.unitCount(r.units))} of our men, released by the enemy, have come home to {cap?.name}.", "info", "military");
            }
            state.prisonerReturns = keep;
        }
        if (state.hostages != null && state.hostages.Count > 0)
        {
            state.hostages = state.hostages.Where(h =>
            {
                var c = state.chars[(int)h["char"]];
                int by = (int)h["by"], from = (int)h["from"];
                if (c?.alive != true || state.K(from)?.alive != true) { if (c != null) c.captive = null; return false; }
                bool atWar = state.wars.Any(w => w.active && ((w.att.Contains(by) && w.def.Contains(from)) || (w.def.Contains(by) && w.att.Contains(from))));
                if (atWar) return true;
                c.captive = null; History.chronicle(state, "prisoners", $"{c.name} was released by {state.K(by)?.name} with the peace.", new[] { by, from }, 1);
                return false;
            }).ToList();
        }
    }
}
