// ai/diplomacy.js: treaties, demands, Great Power actions, vassals and tribes, priced in crowns for the Exchequer.
using static Imperium.Sim.Treaties;
using static Imperium.Sim.Relations;
using static Imperium.Sim.Actions;
namespace Imperium.Sim;

public static partial class Ai
{
    static bool accepts(World state, Kingdom k, int t, string type, ProposalData data = null) => evaluateProposal(state, k.id, t, type, data ?? new ProposalData()).score > 0;
    static List<int> partners(World state, Kingdom k, Mind mind)
    { using var __prof = Imperium.Core.Prof.S("partners");
        var enemies = new HashSet<int>(); foreach (var w in Wars.warsOf(state, k.id)) foreach (var e in (w.att.Contains(k.id) ? w.def : w.att)) enemies.Add(e);
        var near = new HashSet<int>(NewGame.neighborsOf(state, k));
        double mk = Math.Max(1, militaryPower(state, k.id));
        var rows = state.kingdoms.Where(x => x.alive && x.id != k.id && x.id >= 0 && !enemies.Contains(x.id) && knows(state, k, x.id))
            .Select(x => (id: x.id, v: opinion(state, k.id, x.id) + (near.Contains(x.id) ? 30 : 0) + Math.Min(30, militaryPower(state, x.id) / mk * 10))).ToList();
        return rows.OrderByDescending(x => x.v).ThenBy(x => x.id).Take(10).Select(x => x.id).ToList();
    }
    static double drag(World state, Kingdom k, int t, Ledger L)
    {
        double wars = Wars.warsOf(state, t).Count;
        double yearly = Clamp(0.15 + wars * 0.3, 0, 0.9);
        return yearly * (L.H / 12) * L.inc * 1.2;
    }
    static double tradeGain(World state, Kingdom k, int t)
    {
        var A = k; var B = state.kingdoms[t];
        double ga = Or(A.stats?.prod?["gold"] ?? 0, 1), gb = Or(B.stats?.prod?["gold"] ?? 0, 1);
        double @base = Math.Sqrt(Math.Max(1, ga) * Math.Max(1, gb)) * TRADE["base"];
        var pa = state.provinces[A.capital]; var pb = state.provinces[B.capital]; if (pa == null || pb == null) return 0;
        double df = Math.Max(0.3, 1 - Hypot(pa.cx - pb.cx, pa.cy - pb.cy) / 300);
        double n = state.treaties.Count(x => x.type == "trade" && (x.a == k.id || x.b == k.id));
        double tot(double m) => m <= 0 ? 0 : m * JsMath.pow(m, -TRADE["diminish"]);
        double share = tot(n + 1) - tot(n);
        return @base * df * (1 + k.mods["trade"]) * share * 30;
    }

    static List<AiOption> diplomacyOptions(World state, Kingdom k, Mind mind, Ledger L, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("diplomacyOptions");
        var o = new List<AiOption>();
        if (k.isPlayer && !k.autoManage) return o;
        var D = dangerOf(state, k, L);
        double d0 = D.Eval(0);
        double glory = gloryOf(mind.pers, L.knobs);
        var forgoneMemo = new Dictionary<int, double>(); // conquestOption is pure here; JS asked up to four times per partner
        double forgone(int t) { if (!forgoneMemo.TryGetValue(t, out var v)) forgoneMemo[t] = v = conquestOption(state, k, t, L, glory); return v; }
        mind.danger = Round(d0);
        bool vassal = overlordOf(state, k.id) != null;
        var allies = alliesOf(state, k.id);
        void prop(string type, int t, double worth, string label, ProposalData data = null)
        {
            if (!(worth > 0)) return;
            var dd = data ?? new ProposalData();
            o.Add(new AiOption { id = "propose_" + type, label = label, worth = worth, cost = 0, gold = 0, area = "diplomacy", lever = true, quiet = false,
                act = _ =>
                {
                    if (!canPropose(state, k.id, t, type, dd).ok) return false;
                    if (state.kingdoms[t].isPlayer && state.pending.Any(p => p.from == k.id && p.kind == type)) return false;
                    if (!state.kingdoms[t].isPlayer && !accepts(state, k, t, type, dd)) return false;
                    var r = propose(state, k.id, t, type, dd, rng) as ProposeRes;
                    return r != null && r.ok && (r.accepted == true || r.pending);
                } });
        }
        foreach (var t in partners(state, k, mind))
        {
            var T = state.kingdoms[t];
            double pw = perceivedPower(state, k.id, t);
            if (Rivals.areRivals(state, k.id, t)) continue;
            if (!vassal && !allies.Contains(t) && allies.Count < LIMITS["allies"] && overlordOf(state, t) == null)
            {
                double w = d0 - D.Eval(pw * 0.6, t) - drag(state, k, t, L) - forgone(t) + (mind.plan?.target != null && hasCommonFoe(state, t, mind.plan.target.Value) ? L.inc * 2 : 0);
                prop("alliance", t, w, $"Alliance with {T.name}");
            }
            if (!vassal && !allies.Contains(t) && !hasTreaty(state, "defensive_pact", k.id, t))
            {
                double w = (d0 - D.Eval(pw * 0.4, t)) - drag(state, k, t, L) * 0.3 - forgone(t);
                prop("defensive_pact", t, w, $"Defensive pact with {T.name}");
            }
            if (!hasTreaty(state, "nap", k.id, t) && D.rows.Any(r => r.t == t))
            {
                double w = (d0 - D.Eval(0, t)) * 0.8 - forgone(t) * 1.5;
                prop("nap", t, w, $"Non-aggression pact with {T.name}");
            }
            if (k.techs["trade"] >= 2 && !hasTreaty(state, "trade", k.id, t)) prop("trade", t, tradeGain(state, k, t) * L.A * 0.8, $"Trade agreement with {T.name}");
            if (!hasTreaty(state, "marriage", k.id, t))
            {
                double w = L.inc * 0.3 + (opinion(state, k.id, t) > 0 ? L.inc * 0.2 : 0) + (d0 - D.Eval(pw * 0.1, t)) - forgone(t);
                prop("marriage", t, w, $"Royal marriage with {T.name}");
            }
            if ((allies.Contains(t) || (opinion(state, k.id, t) >= FED.foundOpinion && opinion(state, t, k.id) >= FED.foundOpinion)) && federationOf(state, t) == null && opinion(state, k.id, t) >= 40)
                prop("federation", t, (d0 - D.Eval(pw * 0.3, t)) + L.inc, $"Federation with {T.name}");
            if (!vassal && NewGame.bordering(state, k, T) && pw * 3 < militaryPower(state, k.id) && !T.isPlayer && mayTurnOn(state, k, t))
            {
                double tribute = (T.stats?.prod?["gold"] ?? 0) * 30 * VASSAL_TYPES["feudal"].rate;
                double w = tribute * L.A + (d0 - D.Eval(pw * 0.7)) - PRESTIGE["demandVassal"] * L.prestige;
                prop("vassalize", t, w, $"Demand that {T.name} submit");
            }
        }
        AiOption best = null; foreach (var x in o) if (x.id == "propose_alliance" && (best == null || x.worth > best.worth)) best = x;
        if (best != null)
        {
            int t = -1; for (int i = 0; i < state.kingdoms.Count; i++) if (best.label.EndsWith(state.kingdoms[i].name, StringComparison.Ordinal)) { t = i; break; }
            double ev = t >= 0 ? evaluateProposal(state, k.id, t, "alliance", new ProposalData()).score : 0;
            if (t >= 0 && ev < 0 && ev > -25)
            {
                double gold = Clamp(Round(L.inc * 0.25 / 100) * 100, 300, 3000);
                o.Add(new AiOption { id = "gift", label = $"Send gifts to {state.kingdoms[t].name}", worth = best.worth * Math.Min(1, (gold / 100) * 0.6 / -ev) * 0.5, cost = gold, gold = gold, area = "diplomacy",
                    act = _ => propose(state, k.id, t, "gift", new ProposalData { gold = gold }, rng) });
            }
        }
        foreach (var t in allies)
        {
            var ok = mayBreakAlliance(state, k, t); if (!ok.ok) continue;
            var tr = findTreaty(state, "alliance", k.id, t); if (tr == null) continue;
            bool broke = ok.why.StartsWith("They broke");
            double w = drag(state, k, t, L) - Math.Max(0, D.Eval(-perceivedPower(state, k.id, t) * 0.6) - d0) - Math.Abs(HONOR["breakSevere"]) * L.honour * (broke ? 0.3 : 1);
            if (w > 0) o.Add(new AiOption { id = "break_alliance", label = $"End the alliance with {state.kingdoms[t].name}", worth = w, cost = 0, gold = 0, lever = true, area = "diplomacy", quiet = false,
                act = _ => { breakTreaty(state, tr, k.id, broke ? "after they broke faith" : "after relations collapsed"); Usage.aiUse(state, k, "alliance_broken"); return true; } });
        }
        foreach (var co in coalitionsOf(state, k.id))
        {
            var T = state.K(co.target);
            if (T?.alive == true && !Standing.coalitionCanEnd(state, T)) continue;
            var cc = co;
            o.Add(new AiOption { id = "leave_coalition", label = $"Leave the coalition against {(T?.name ?? "a fallen realm")}", worth = 1, cost = 0, gold = 0, lever = true, area = "diplomacy",
                act = _ => { cc.members = cc.members.Where(m => m != k.id).ToList(); if (cc.members.Count < 2) state.coalitions = state.coalitions.Where(c => c != cc).ToList(); return true; } });
        }
        crowns(state, k, mind, L, o);
        greatPower(state, k, mind, L, o, rng);
        vassalOptions(state, k, mind, L, o);
        tribeOptions(state, k, mind, L, o);
        o.AddRange(intrigueOptions(state, k, mind, L)); o.AddRange(faithOptions(state, k, mind, L));
        return o;
    }
    static bool hasCommonFoe(World state, int t, int target) => opinion(state, t, target) < -20 || Wars.warsOf(state, t).Any(w => w.att.Contains(target) || w.def.Contains(target));

    static void crowns(World state, Kingdom k, Mind mind, Ledger L, List<AiOption> o)
    {
        var c = Ranks.canCrown(state, k);
        if (c.ok)
        {
            double w = L.inc * 6 + 10 * L.legit - c.prestige * L.prestige;
            o.Add(new AiOption { id = "rank_coronation", label = "Hold a coronation to a higher rank", worth = w, cost = c.gold, gold = c.gold, area = "diplomacy", quiet = false, act = _ => { var r = Ranks.crown(state, k); if (r.ok) Usage.aiUse(state, k, "rank_coronation"); return r; } });
        }
        else if (k.legitimacy < 70)
        {
            var g = GreatPowers.canCoronation(state, k);
            if (g.ok) o.Add(new AiOption { id = "coronation", label = "Hold a grand coronation", worth = PRESTIGE["coronationLegit"] * L.legit * (70 - k.legitimacy) / 20 - PRESTIGE["coronation"] * L.prestige, cost = 0, gold = 0, lever = true, area = "diplomacy",
                act = _ => { var r = GreatPowers.coronation(state, k); if (r.ok) Usage.aiUse(state, k, "coronation"); return r; } });
        }
    }
    static void greatPower(World state, Kingdom k, Mind mind, Ledger L, List<AiOption> o, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("greatPower");
        if (!Standing.isGreatPower(state, k.id)) return;
        var GA = GREAT_POWER.actions;
        void do1(string act, int t, double worth, string label)
        {
            double cost = GA[act].prestige * L.prestige + threatCost(k, GA[act].threat, L, state);
            if (worth - cost <= 0 || !GreatPowers.canGpAction(state, k.id, act, t, new GreatPowers.GpData()).ok) return;
            o.Add(new AiOption { id = "gp_" + act, label = label, worth = worth - cost, cost = 0, gold = 0, lever = true, area = "diplomacy", quiet = false,
                act = _ => { var r = GreatPowers.gpAction(state, k.id, act, t, new GreatPowers.GpData(), rng); if (r.ok) { Usage.aiUse(state, k, "gp_action"); Usage.aiUse(state, k, "gp_" + act); } return r; } });
        }
        foreach (var t in NewGame.neighborsOf(state, k))
        {
            var T = state.K(t); if (T?.alive != true || alliesOf(state, k.id).Contains(t)) continue;
            double ratio = Standing.powerScore(state, t) / Math.Max(1, Standing.powerScore(state, k.id));
            var dt = GA["demand_tribute"];
            if (ratio < (dt.maxRatio ?? 0) && mayTurnOn(state, k, t))
            {
                double rate = dt.rate[0] + (dt.rate[1] - dt.rate[0]) * Clamp(1 - ratio / dt.maxRatio.Value, 0, 1);
                do1("demand_tribute", t, (T.stats?.prod?["gold"] ?? 0) * 30 * rate * Math.Min(L.A, (dt.years ?? 0) * 12) * 0.6, $"Demand tribute from {T.name}");
            }
            do1("sphere", t, L.inc * 1.5, $"Draw {T.name} into our sphere");
        }
        foreach (var t in NewGame.neighborsOf(state, k))
        {
            if (!state.wars.Any(w => w.active && w.def.Contains(t))) continue;
            if (Standing.powerScore(state, t) > Standing.powerScore(state, k.id) * 0.5) continue;
            do1("guarantee", t, L.inc * 2, $"Guarantee {state.kingdoms[t].name}");
        }
    }
    static void vassalOptions(World state, Kingdom k, Mind mind, Ledger L, List<AiOption> o)
    {
        foreach (var v in vassalsOf(state, k.id))
        {
            var V = state.K(v); var t = Subjects.vassalTreaty(state, k.id, v); if (V?.alive != true || t == null) continue;
            double lib = V.liberty, inc = (V.stats?.prod?["gold"] ?? 0) * 30;
            double riseCost = inc * Subjects.tributeRate(t) * L.A + L.inc * 3;
            if (Subjects.vtypeOf(t) != "march" && (state.day - Or(t.data.tribSet, -1e9)) > DPY)
            {
                if (lib < 45 && Subjects.tributeRate(t) < VASSAL_TYPES[Subjects.vtypeOf(t)].rate + 0.15)
                {
                    double w = inc * 0.05 * L.A - riseCost * Clamp((lib + 10 - 50) / 30, 0, 1);
                    if (w > 0) o.Add(new AiOption { id = "vassal_tribute", label = $"Raise the tribute of {V.name}", worth = w, cost = 0, gold = 0, lever = true, area = "diplomacy", act = _ => { var r = Subjects.changeTribute(state, k, v, +1); if (r.ok) { t.data.tribSet = state.day; Usage.aiUse(state, k, "vassal_tribute_set"); } return r; } });
                }
                else if (lib > 65 && Subjects.tributeRate(t) > 0)
                {
                    double w = riseCost * Clamp((lib - 60) / 20, 0, 1) - inc * 0.05 * L.A;
                    if (w > 0) o.Add(new AiOption { id = "vassal_tribute", label = $"Ease the tribute of {V.name}", worth = w, cost = 0, gold = 0, lever = true, area = "diplomacy", act = _ => { var r = Subjects.changeTribute(state, k, v, -1); if (r.ok) { t.data.tribSet = state.day; Usage.aiUse(state, k, "vassal_tribute_set"); } return r; } });
                }
            }
            if (t.data.ward == null && lib < 50) o.Add(new AiOption { id = "vassal_ward", label = $"Take a ward from {V.name}", worth = L.inc * 0.3, cost = 0, gold = 0, lever = true, area = "diplomacy", act = _ => { var r = Subjects.demandWard(state, k, v); if (r.ok) Usage.aiUse(state, k, "vassal_ward"); return r; } });
            if (Subjects.canIntegrate(state, k, v).ok)
            {
                double y = 0; foreach (var pid in V.provinces) y += (state.provinces[pid].stats?.prod?["gold"] ?? 0) * 30;
                o.Add(new AiOption { id = "vassal_integrate", label = $"Integrate {V.name}", worth = y * L.A * 0.6 - inc * Subjects.tributeRate(t) * L.A, cost = 0, gold = 0, lever = true, area = "diplomacy", quiet = false, act = _ => { var r = Subjects.startIntegration(state, k, v); if (r.ok) Usage.aiUse(state, k, "vassal_annex_start"); return r; } });
            }
            if (lib > VASSALS["rebelAbove"] - 5 && Standing.powerScore(state, v) > Standing.powerScore(state, k.id) * 0.35)
                o.Add(new AiOption { id = "vassal_release", label = $"Release {V.name}", worth = L.inc * 3 - inc * Subjects.tributeRate(t) * 12, cost = 0, gold = 0, lever = true, area = "diplomacy", quiet = false, act = _ => { var r = Expansion.releaseVassal(state, k, v); if (r.ok) Usage.aiUse(state, k, "vassal_release"); return r; } });
        }
    }
    static void tribeOptions(World state, Kingdom k, Mind mind, Ledger L, List<AiOption> o)
    {
        if (state.tribes == null || state.tribes.Count == 0 || (state.day + k.id) % 60 >= 31) return;
        var TB = TRIBES;
        var mine = new HashSet<int>(k.provinces);
        foreach (var t in state.tribes)
        {
            if (t.settled != null || t.camp == null) continue;
            var camp = t.camp >= 0 && t.camp < state.provinces.Count ? state.provinces[t.camp.Value] : null; if (camp == null) continue;
            bool near = camp.neighbors.Any(n => mine.Contains(n.id)) || camp.neighbors.Any(n => state.provinces[n.id].neighbors.Any(m => mine.Contains(m.id)));
            if (!near) continue;
            double g = Tribes.goodwill(t, k.id);
            double raidLoss = L.inc * 0.5 * TB.raidChance * Math.Min(L.H, 24) * 1.5;
            var tt = t;
            if (g <= TB.noRaidAbove + 5) o.Add(new AiOption { id = "tribe_gift", label = $"Send gifts to the {t.name}", worth = raidLoss * Math.Min(1, TB.giftGoodwill / Math.Max(1, TB.noRaidAbove + 1 - g)), cost = TB.giftGold, gold = TB.giftGold, area = "diplomacy", act = _ => { var r = Tribes.giftTribe(state, k, tt); if (r.ok) Usage.aiUse(state, k, "tribe_gift"); return r; } });
            if (Tribes.canMarryTribe(state, k, t).ok) o.Add(new AiOption { id = "tribe_marry", label = $"Marry into the {t.name}", worth = raidLoss + L.inc, cost = 0, gold = 0, lever = true, area = "diplomacy", act = _ => { var r = Tribes.marryTribe(state, k, tt); if (r.ok) Usage.aiUse(state, k, "tribe_marry"); return r; } });
            if (Tribes.canAnnexTribe(state, k, t).ok) o.Add(new AiOption { id = "tribe_annex", label = $"Take the {t.name} into the realm", worth = L.inc * 2, cost = 0, gold = 0, lever = true, area = "diplomacy", quiet = false, act = _ => { var r = Tribes.annexTribe(state, k, tt); if (r.ok) Usage.aiUse(state, k, "tribe_annex"); return r; } });
            if (g >= 30 && !(k.horseTrade > state.day) && (mind.atWar || mind.plan?.type == "prepare")) o.Add(new AiOption { id = "tribe_horses", label = $"Trade for the {t.name}'s horses", worth = L.inc * 0.4 * 0.2 * 60 * 0.3, cost = TB.horseTradeCost, gold = TB.horseTradeCost, area = "diplomacy", act = _ => { var r = Tribes.horseTrade(state, k, tt); if (r.ok) Usage.aiUse(state, k, "tribe_horse"); return r; } });
            bool warNeed = mind.atWar || mind.plan?.type == "prepare";
            double raise = TB.hireMen * (Or(UNITS["spearman"]?.cost?["gold"] ?? 0, 9) * Or(k.priceLevel ?? 0, 1) + Or(mind.soldierMonth, 0.3) * 12);
            double gapShare = Math.Min(1, mind.armyGap / TB.hireMen);
            if (warNeed && gapShare > 0 && Tribes.canHireWarband(state, k, t).ok) o.Add(new AiOption { id = "tribe_hire", label = $"Hire a warband of the {t.name}", worth = raise * gapShare * (mind.atWar ? 1.3 : 1), cost = TB.hireCost, gold = TB.hireCost, priority = mind.atWar && gapShare >= 1, area = "war",
                act = _ => { var r = Tribes.hireWarband(state, k, tt, 1); if (r.ok) { Usage.aiUse(state, k, "tribe_hire"); mind.stats.warbandsHired += 1; mind.stats.warbandGold += TB.hireCost; } return r; } });
            if (warNeed && gapShare > 0 && g < 40 && g + TB.giftGoodwill * 3 >= 40) o.Add(new AiOption { id = "tribe_gift", label = $"Send gifts to the {t.name} (to hire them)", worth = Math.Max(0, raise * gapShare - TB.hireCost) * TB.giftGoodwill / Math.Max(1, 40 - g), cost = TB.giftGold, gold = TB.giftGold, area = "diplomacy", act = _ => { var r = Tribes.giftTribe(state, k, tt); if (r.ok) Usage.aiUse(state, k, "tribe_gift"); return r; } });
            int? tgt = mind.plan?.type == "prepare" ? mind.plan.target : null;
            if (tgt != null && state.K(tgt.Value)?.alive == true && g >= 20)
            {
                var T = state.kingdoms[tgt.Value]; int tg = tgt.Value;
                double w = (T.stats?.prod?["gold"] ?? 0) * 30 * 0.5 * 0.5 - 0.3 * L.inc * 2;
                o.Add(new AiOption { id = "tribe_raid", label = $"Pay the {t.name} to raid {T.name}", worth = w, cost = TB.raidCost, gold = TB.raidCost, area = "intrigue", act = _ => { var r = Tribes.payRaid(state, k, tt, tg); if (r.ok) Usage.aiUse(state, k, "tribe_raid"); return r; } });
            }
        }
    }
}
