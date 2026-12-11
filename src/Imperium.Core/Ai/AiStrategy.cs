// ai/strategy.js: yearly plans priced in crowns, the Home Front guard, and the monthly steps of a plan.
using static Imperium.Sim.Combat;
using static Imperium.Sim.Treaties;
namespace Imperium.Sim;

public static partial class Ai
{
    const int MAX_TARGETS = 6;
    static string planType(string t) => t == "conquest" ? "prepare" : t;
    public static double ratioFor(double p) => JsMath.pow(1 / Clamp(p, 0.05, 0.98) - 1, -1.0 / 3);

    static HomeFrontRes hf(World state, Kingdom k, Mind mind, double extra)
    {
        double key = Round(extra / 5) * 5;
        var c = mind._hfc ??= new();
        if (!c.TryGetValue(key, out var h)) c[key] = h = homeFront(state, k, exhaustion: key);
        return h;
    }

    public static WarVal warValue(World state, Kingdom k, Mind mind, Ledger L, int t, NumMap ad, double? power = null, Coalition coalition = null, bool? holy = null, bool noForge = false)
    { using var __prof = Imperium.Core.Prof.S("warValue");
        var T = state.K(t);
        if (T?.alive != true || t == k.id || t < 0) return null;
        if (coalition == null && !mayTurnOn(state, k, t)) return null;
        var c = Wars.canDeclareWar(state, k.id, t); if (!c.ok) return null;
        var breaks = c.breaks ?? new List<Treaty>();
        if (breaks.Any(b => b.type == "truce") && oldFriend(state, k, t)) return null;
        double err = ad["estErr"];
        var cb = coalition != null ? new WarsCb { type = "coalition", provinces = new() } : CasusBelli.bestCasusBelli(state, k.id, t);
        var cbd = CB.TryGetValue(cb.type ?? "", out var cbx) && cbx != null ? cbx : CB["none"];
        bool none = cb.type == "none";
        bool canHoly = holy != false && coalition == null && Faith.canHolyWar(state, k, t).ok && k.piety >= Faith.holyWarCost(state, k);
        double ownField = fieldPower(state, k.id);
        double mine = perceivedFieldBloc(state, k.id, k.id) - ownField + (power ?? ownField);
        if (coalition != null) foreach (var m in coalition.members) if (m != k.id) mine += perceivedField(state, k.id, m) * 0.8;
        var nearT = new HashSet<int>(); foreach (var pid in k.provinces) foreach (var nb in state.provinces[pid].neighbors) nearT.Add(nb.id);
        var tmods = T.mods ?? new NumMap();
        // 2.0.5 terrain: how much harder their ground makes each province for our army mix (defence, river-free approach, pass,
        // hill culture, our cavalry/archers on that ground); the same multipliers the battle resolver uses
        var myMix = realmMix(state, k); double myTot = Math.Max(1, myMix.total);
        var tfm = new Dictionary<int, double>();
        double tf(Province q) { if (!tfm.TryGetValue(q.id, out var v)) { v = Clamp(defenceMult(q, tmods, false) * myTot / Math.Max(1, groundValue(myMix, q, true)), 0.7, 2.5); tfm[q.id] = v; } return v; }
        bool takeable(Province q) => strength(q.garrison ?? new NumMap(), tmods) * tf(q) < mine * 0.5; // JS closure: sees the later "mine *= 0.6 / myWars" (cands use the reduced value)
        var wanted = T.provinces.Select(pid => state.provinces[pid]).Where(q => q.stats != null && (nearT.Contains(q.id) || q.coastal) && takeable(q))
            .OrderByDescending(q => provinceYield(state, k, q)).ThenBy(q => q.id).Take(4).ToList();
        double wallsAll = Math.Max(0, Actions.militaryPower(state, t) - fieldPower(state, t)) * 2;
        double wallsNear = 0; foreach (var q in wanted) wallsNear += strength(q.garrison ?? new NumMap(), tmods) * tf(q);
        double walls = wallsNear + Math.Max(0, wallsAll - wallsNear) / 3;
        double ground = wanted.Count > 0 ? wanted.Average(q => tf(q)) : 1; // their armies fight us on that ground
        double theirs = (perceivedFieldBloc(state, k.id, t, none ? 0.8 : 0.5) * ground + walls) * (1 + noise(state, "estb", k.id, t, 30) * err);
        var co = coalitionAgainst(state, k.id); if (co != null) foreach (var m in co.members) if (m != t) theirs += perceivedField(state, k.id, m) * 0.5;
        double busy = Wars.warsOf(state, t).Count(w => !(w.att.Contains(k.id) || w.def.Contains(k.id)));
        theirs /= 1 + L.knobs["opportunism"] * ad.Get("opportunism", 1) * busy;
        double myWars = Wars.warsOf(state, k.id).Count;
        if (myWars > 0) mine *= 0.6 / myWars;
        double R = mine / Math.Max(1, theirs);
        double p = odds(R) * Math.Sqrt(oddsCalibration(state));
        double n = Clamp(Round((R - 0.8) * 3), 1, 4);
        var lost = new HashSet<int>(lostLand(state, k).Select(q => q.id));
        var acc = k.acceptedCultures ?? new List<string>();
        var cands = T.provinces.Select(pid => state.provinces[pid]).Where(q => q.stats != null && (nearT.Contains(q.id) || q.coastal) && takeable(q))
            .Select(q =>
            {
                bool same = q.culture == k.culture || acc.Contains(q.culture);
                double f = lost.Contains(q.id) || (cb.provinces?.Contains(q.id) ?? false) ? 0.75 : same ? 0.6 : 0.45;
                return (pid: q.id, v: provinceYield(state, k, q) * f * (nearT.Contains(q.id) ? 1 : 0.6) / tf(q));
            }).OrderByDescending(x => x.v).ThenBy(x => x.pid).Take((int)Math.Min(n, Math.Max(1, T.provinces.Count - 1))).ToList();
        if (cands.Count == 0) return null;
        double glory = gloryOf(mind.pers, L.knobs);
        double termsMult = none ? 1 / CB_RULES.noneMult : 1;
        double sumV = 0; foreach (var x in cands) sumV += x.v;
        double gains = sumV * L.A * (1 + glory) * (none ? 0.6 + 0.4 * termsMult : 1);
        double rise = conquestRiseRate(state);
        double riseSum = 0; foreach (var x in cands) riseSum = riseSum + provinceYield(state, k, state.provinces[x.pid]) * L.A * 0.6 + L.inc * 2;
        gains -= rise * riseSum;
        if (Rivals.areRivals(state, k.id, t)) gains *= RIVAL["warScore"];
        if (wanted.Count > 0) gains *= 1 - wanted.Average(q => attritionShare(state, k, q, 60)); // 2.0.5: a winter (or desert summer) campaign there bleeds the army: wait it out
        if (coalition != null) { var Dg = dangerOf(state, k, L); gains = gains * 0.5 + (Dg.Eval(0) - Dg.Eval(0, t)) * 0.8; }
        double M = 10 + 8 / Math.Max(0.5, R);
        double armyUpM = (k.stats?.armyUpkeep?["gold"] ?? 0) * 30;
        double scale = power != null && ownField > 1 ? Math.Max(1, power.Value / ownField) : 1;
        double up = armyUpM * scale;
        bool overseas = !NewGame.neighborsOf(state, k).Contains(t);
        double campaignCost = up * (ECON.campaignUpkeepMult - 1 + 0.3) * M * (overseas ? 1.3 : 1);
        double soldiers = (k.stats?.soldiers ?? 0) * scale;
        double priceLvl = Or(k.priceLevel ?? 0, 1);
        double casualties = soldiers * (0.12 + 0.18 * (1 - p)) * Or(UNITS["spearman"]?.cost?["gold"] ?? 0, 9) * priceLvl * 1.5;
        double holyMult = canHoly ? 0.5 : 1;
        double lostMen = soldiers * (0.12 + 0.18 * (1 - p));
        double exPlan = (0.012 * 30 * M + (1 - p) * 0.06 * 0.3 * 30 * M + lostMen / Math.Max(1, Or(k.stats?.pop ?? 0, 1)) * 250) * holyMult + 3;
        double ex = Clamp(exPlan * exhaustionCalibration(state), 0, 80);
        var H = hf(state, k, mind, ex);
        double homeP = 0; foreach (var x in H.provinces) homeP += x.P * L.revoltLoss(state.provinces[x.pid]);
        double home = H.lostYield * M + homeP * 0.5;
        double standing = -Math.Min(0, cbd.honor) * L.honour + threatCost(k, cbd.threat, L, state) + (none ? Math.Abs(CB_RULES.noneLegitimacy) * L.legit : 0);
        foreach (var b in breaks) standing += Math.Abs(b.type == "truce" || b.type == "alliance" || b.type == "marriage" || b.type == "nap" ? HONOR["breakSevere"] : HONOR["breakTreaty"]) * L.honour + L.inc * 1.5;
        if (canHoly) standing = Math.Max(0, standing - L.inc) + Faith.holyWarCost(state, k) * L.piety;
        double lose = exposure(state, k, t, L) + L.inc * 2;
        double spend = campaignCost + casualties;
        double rhoEff = 1 + (Or(mind.rho, 1) - 1) * Math.Min(1, mind.rhoGold / Math.Max(1, spend));
        double rho = rhoEff * Math.Min(1, L.gp);
        double costs = spend * rho + home + standing;
        double value = p * gains - (1 - p) * lose - costs;
        bool forge = false;
        if (none && coalition == null && !canHoly && !noForge)
        {
            double gainsF = gains / (0.6 + 0.4 * termsMult);
            double standingF = standing - (-Math.Min(0, cbd.honor) * L.honour + threatCost(k, cbd.threat, L, state) + Math.Abs(CB_RULES.noneLegitimacy) * L.legit) + threatCost(k, CB["claim"].threat, L, state);
            double forgeCost = L.inc * 1.5 + CB_RULES.fabricateExposure * Math.Abs(HONOR["exposedFabrication"]) * L.honour;
            double vf = (p * gainsF - (1 - p) * lose - (costs - standing + standingF)) / JsMath.pow(1 + L.r, 9) - forgeCost;
            if (vf > value) { value = vf; forge = true; }
        }
        if (AiDbg.W != null && AiDbg.W == k.id + ":" + t) Console.Error.WriteLine($"WV {state.day} mine={Js.Str(mine)} theirs={Js.Str(theirs)} R={Js.Str(R)} p={Js.Str(p)} gains={Js.Str(gains)} M={Js.Str(M)} campaign={Js.Str(campaignCost)} rise={Js.Str(conquestRiseRate(state))} glory={Js.Str(gloryOf(mind.pers, L.knobs))} riv={Rivals.areRivals(state, k.id, t)} cands={string.Join("/", cands.Select(c => c.pid + "=" + Js.Str(c.v)))} casualties={Js.Str(casualties)} ex={Js.Str(ex)} home={Js.Str(home)} standing={Js.Str(standing)} lose={Js.Str(lose)} rho={Js.Str(rho)} value={Js.Str(value)} lost={Js.Str(H.lostYield)}");
        double limit = mind.revoltLimit;
        return new WarVal
        {
            t = t, value = value, forge = forge, p = p, R = R, gains = gains, costs = costs, lose = lose,
            campaign = Round(campaignCost), casualties = Round(casualties), home = Round(home), standing = Round(standing),
            months = M, cb = cb.type, holy = canHoly, provinces = cands.Select(x => x.pid).ToList(), guard = H.worst <= limit, worst = H.worst, ex = ex,
        };
    }

    public static List<int> reachable(World state, Kingdom k)
    {
        var o = NewGame.neighborsOf(state, k).Where(t => state.K(t)?.alive == true && t >= 0).ToList();
        var r = Rivals.rivalOf(state, k.id); if (r != null && !o.Contains(r.Value)) o.Add(r.Value);
        var c = k.capital >= 0 && k.capital < state.provinces.Count ? state.provinces[k.capital] : null;
        if (c != null && k.provinces.Any(pid => state.provinces[pid].coastal))
        {
            var far = state.kingdoms.Where(x => x.alive && x.id >= 0 && x.id != k.id && !o.Contains(x.id) && x.capital >= 0 && x.capital < state.provinces.Count && x.provinces.Any(pid => state.provinces[pid].coastal))
                .Select(x => (id: x.id, d: Hypot(state.provinces[x.capital].cx - c.cx, state.provinces[x.capital].cy - c.cy)))
                .OrderBy(x => x.d).ThenBy(x => x.id).Take(4).Select(x => x.id).ToList();
            o.AddRange(far);
        }
        return o.Take(12).ToList();
    }
    public static double fieldPerSoldier(World state, Kingdom k)
    {
        double n = 0; foreach (var a in Armies.byOwner(state, k.id)) foreach (var kv in a.units) n += kv.Value;
        return n > 200 ? fieldPower(state, k.id) / n : Math.Max(0.1, powerPerSoldier(state, k));
    }
    static readonly double[] ARMY_F = { 0.4, 0.6, 0.8, 1, 1.15, 1.3, 1.6, 2, 3, 4, 6 };
    static double armyTarget(World state, Kingdom k, Mind mind, Ledger L, Danger D, double warNeed = 0)
    {
        double pw = fieldPower(state, k.id), pps = Math.Max(0.1, fieldPerSoldier(state, k)), spm = perSoldierMonth(state, k);
        double unitGold = Or(UNITS["spearman"]?.cost?["gold"] ?? 0, 9) * Or(k.priceLevel ?? 0, 1);
        double hoard = Math.Max(0, k.res["gold"] - 6 * L.inc) / 24;
        double cap = Math.Min(affordableSoldiers(state, k, L) + hoard / Math.Max(0.001, spm), (k.stats?.soldiers ?? 0) + raisableMen(state, k, L, 12)) * pps;
        double best = pw, bc = double.PositiveInfinity;
        double @base = Math.Max(pw, pps * 1500);
        foreach (var f in ARMY_F)
        {
            double P0 = Math.Min(@base * f, cap);
            double c = D.Eval(P0 - pw) + (P0 / pps) * spm * L.A * L.gp * 0.5 + Math.Max(0, P0 - pw) / pps * unitGold * L.gp;
            if (c < bc) { bc = c; best = P0; }
        }
        mind.armyWorth = Math.Max(0, D.Eval(0) - D.Eval(best - pw));
        double surplus = Math.Max(0, k.res["gold"] - 12 * L.inc);
        double standing = pw + (surplus / (unitGold + spm * 24)) * pps;
        if (standing > best) { best = Math.Min(standing, cap); mind.armyWorth = Math.Max(mind.armyWorth, surplus * 0.6); }
        return Math.Max(best, Math.Min(warNeed, cap));
    }

    /// <summary>A candidate plan; `noTarget` marks the JS candidates whose target is undefined (not null).</summary>
    sealed class Cand { public Plan p; public bool noTarget; }
    public static Ledger strategy(World state, Kingdom k, Mind mind, NumMap knobs, NumMap ad, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("strategy");
        var L = ledger(state, k, mind, knobs);
        mind._hfc = null;
        mind.revoltLimit = revoltLimitOf(mind.pers, knobs);
        mind.minOdds = minOddsOf(mind.pers, knobs);
        var D = dangerOf(state, k, L);
        var vassalOf = overlordOf(state, k.id);
        var cands = new List<Cand> { new Cand { p = new Plan { type = "develop", worth = 0, why = "Grow the realm in peace." }, noTarget = true } };
        var prospects = new IdMap<double>();
        if (vassalOf == null)
        {
            double pw = fieldPower(state, k.id), pps = Math.Max(0.1, fieldPerSoldier(state, k));
            double spm = Math.Max(0.001, perSoldierMonth(state, k));
            double hoard = Math.Max(0, k.res["gold"] - 6 * L.inc) / 24;
            double affordable = (affordableSoldiers(state, k, L) + hoard / spm) * pps;
            double reach = pw + raisableMen(state, k, L, 12) * pps;
            var sizes = new[] { 0.35, 0.65, 1 }.Select(f => Math.Min(affordable, reach) * f).Where(P0 => P0 > pw * 1.1).ToList();
            double unitGold = Or(UNITS["spearman"]?.cost?["gold"] ?? 0, 9) * Or(k.priceLevel ?? 0, 1);
            var ids = reachable(state, k);
            var rows = new List<(WarVal v, double build)>();
            foreach (var t in ids)
            {
                var now = warValue(state, k, mind, L, t, ad);
                if (now == null) continue;
                var v = now; double build = 0;
                foreach (var P0 in sizes)
                {
                    var later = warValue(state, k, mind, L, t, ad, power: P0);
                    if (later == null) continue;
                    double extra = (P0 - pw) / pps;
                    double bsum = extra * (unitGold + spm * 6);
                    double buildCost = bsum * (1 + (Or(mind.rho, 1) - 1) * Math.Min(1, mind.rhoGold / Math.Max(1, bsum))) * Math.Min(1, L.gp);
                    double lv = later.value / JsMath.pow(1 + L.r, 6) - buildCost;
                    if (lv > v.value) { v = later.Copy(); v.value = lv; build = P0; }
                }
                prospects[t] = Round(v.value);
                rows.Add((v, build));
            }
            rows = rows.OrderByDescending(x => x.v.value).ThenBy(x => x.v.t).ToList();
            foreach (var (v, build) in rows.Take(MAX_TARGETS))
            {
                if (v.value <= 0 || v.p < mind.minOdds * 0.85) continue;
                cands.Add(new Cand { p = new Plan { type = "conquest", target = v.t, worth = v.value, why = $"{Str(Round(v.p * 100))}% odds; {v.provinces.Count} provinces worth {Str(Round(v.gains))} crowns.", power = build != 0 ? build : null, cb = v.cb, holy = v.holy, odds = v.p, ex = v.ex } });
            }
        }
        foreach (var r in D.rows)
        {
            var X = state.K(r.t);
            if (X?.alive != true || !Standing.coalitionWorthy(state, X) || alliesOf(state, k.id).Contains(r.t) || vassalOf == r.t) continue;
            double lift = D.Eval(0) - D.Eval(0, r.t);
            if (lift > L.inc) cands.Add(new Cand { p = new Plan { type = "coalition", target = r.t, worth = lift * 0.5, why = $"{(string.IsNullOrEmpty(X.@short) ? X.name : X.@short)} has grown too powerful." } });
        }
        if (vassalOf != null)
        {
            var O = state.kingdoms[vassalOf.Value]; var tr = Subjects.vassalTreaty(state, vassalOf.Value, k.id);
            double tribute = L.inc * (tr != null ? Subjects.tributeRate(tr) : 0.15);
            double mineB = perceivedBloc(state, k.id, k.id), theirs = estimateBloc(state, k, vassalOf.Value, ad["estErr"]);
            double p = odds(mineB / Math.Max(1, theirs));
            double w = p * (tribute * L.A + L.inc * 3) - (1 - p) * (L.inc * 6 + exposure(state, k, vassalOf.Value, L)) - upkeepMonth(k) * 0.5 * 14;
            if (w > 0 && k.liberty > 50) cands.Add(new Cand { p = new Plan { type = "freedom", target = vassalOf, worth = w, why = $"{Str(Round(p * 100))}% odds against {(string.IsNullOrEmpty(O.@short) ? O.name : O.@short)}.", odds = p } });
        }
        cands = cands.OrderByDescending(c => c.p.worth).ThenBy(c => c.p.target ?? -1).ToList();
        mind.candidates = cands.Take(5).Select(c => new KingdomsMindCandidates { label = planLabel(state, c.p), worth = Round(c.p.worth), why = c.p.why }).ToList();
        mind.prospects = prospects;
        var cur = mind.plan;
        var pick = cands[0];
        if (cur != null && cur.type != "develop" && !mind.atWar)
        {
            var same = cands.FirstOrDefault(c => planType(c.p.type) == cur.type && !c.noTarget && c.p.target == cur.target);
            if (same != null && same.p.worth >= pick.p.worth * 0.8) pick = same;
        }
        if (mind.atWar) pick = mind.plan?.type == "war" ? new Cand { p = mind.plan } : new Cand { p = new Plan { type = "defend", worth = 0, why = "We are at war." }, noTarget = true };
        var pp = pick.p;
        bool changed = cur == null || cur.type != planType(pp.type) || pick.noTarget || cur.target != pp.target;
        var np = new Plan { type = pp.type == "conquest" ? "prepare" : pp.type, target = pp.target, worth = Round(pp.worth), why = pp.why, since = changed ? state.day : (cur?.since ?? state.day), power = pp.power is double pw0 && pw0 != 0 ? pw0 : null, cb = string.IsNullOrEmpty(pp.cb) ? null : pp.cb, holy = pp.holy, odds = pp.odds, ex = pp.ex };
        if (!(changed || cur == null)) { np.ema = cur.ema; np.noClaim = cur.noClaim; np.forge = cur.forge; }
        mind.plan = np;
        if (changed) decide(state, k, mind, "strategy", $"New plan: {planLabel(state, mind.plan)}.", $"{pp.why} Worth {Str(Round(pp.worth))} crowns.", pp.worth, pp.type == "develop");
        double need = mind.plan.type == "prepare" && mind.plan.power is double pn && pn != 0 ? pn : 0;
        mind.armyTarget = Round(armyTarget(state, k, mind, L, D, need));
        if (mind.plan.type == "prepare") mind.armyWorth = Math.Max(mind.armyWorth, mind.plan.worth * 0.5);
        mind.warChest = mind.plan.type == "prepare" ? Round((k.stats?.armyUpkeep?["gold"] ?? 0) * 30 * (ECON.campaignUpkeepMult - 1 + 0.3) * 12) : 0;
        mind._hfc = null;
        return L;
    }

    public static HomeFrontRes guard(World state, Kingdom k, Mind mind)
    {
        var H = homeFront(state, k);
        mind.home = new KingdomsMindHome { worst = Round(H.worst * 1000) / 1000, pid = H.worstP?.id, stability = Round(k.stability) };
        double limit = mind.revoltLimit;
        mind.guardBreached = H.worst > limit || k.stability < 35 || k.res["gold"] < 0;
        mind.hot = H.provinces.Where(x => x.P > limit).OrderByDescending(x => x.P).Take(4).Select(x => x.pid).ToList();
        return H;
    }

    public static void strategyMonthly(World state, Kingdom k, Mind mind, NumMap knobs, NumMap ad, Rng rng)
    {
        var plan = mind.plan; if (plan == null) return;
        if (plan.type == "prepare") prepareStep(state, k, mind, knobs, ad, rng);
        else if (plan.type == "coalition") containStep(state, k, mind, knobs, ad, rng);
        else if (plan.type == "freedom") freedomStep(state, k, mind, knobs, ad);
    }
    static void prepareStep(World state, Kingdom k, Mind mind, NumMap knobs, NumMap ad, Rng rng)
    {
        var plan = mind.plan; var T = plan.target != null ? state.K(plan.target.Value) : null;
        void drop(string why)
        {
            mind.stats.plansDropped += 1; decide(state, k, mind, "strategy", $"Gave up the plan: {planLabel(state, plan)}.", why, quiet: true); Usage.aiUse(state, k, "war_plan_cancelled");
            mind.plan = new Plan { type = "develop", target = null, worth = 0, why = "Grow the realm in peace.", since = state.day }; mind.warChest = 0; mind.nextStrategy = state.day + 30;
        }
        if (T?.alive != true) { drop("The target is gone."); return; }
        int tid = T.id;
        if (!mayTurnOn(state, k, tid)) { drop("They are our friends now."); return; }
        if (mind.atWar) return;
        if (state.day - plan.since > 3 * DPY) { drop("Three years of preparation came to nothing."); return; }
        var L = ledger(state, k, mind, knobs);
        mind._hfc = null;
        double pw = fieldPower(state, k.id);
        double? premise = plan.power is double ppw && ppw != 0 && ppw > pw ? ppw : null;
        var v = warValue(state, k, mind, L, tid, ad, holy: plan.holy ? null : false, power: premise);
        mind._hfc = null;
        if (v == null) { drop("The war can no longer be declared."); return; }
        plan.odds = v.p; plan.worth = Round(v.value);
        plan.ema = plan.ema == null ? v.value : plan.ema.Value * 0.7 + v.value * 0.3;
        if (plan.ema <= 0) { plan.bad += 1; if (plan.bad >= 3) drop("The war is no longer worth it."); return; }
        plan.bad = 0;
        if (v.forge)
        {
            plan.cb = "none"; plan.forge = true;
            bool forging = k.spyMissions.Any(m => m.target == tid && m.type == "fabricate_claim");
            double since = state.day - plan.since;
            var fabN = Networks.NET_MISSIONS.TryGetValue("fabricate_claim", out var fb) ? Or(fb.net, 30) : 30;
            bool building = Networks.agentsOn(k, tid) > 0 && Networks.netOf(k, tid) < fabN && since < 540;
            if ((forging && since < 900) || building || (k.spies >= 1 && since < 150)) return;
            var bare = warValue(state, k, mind, L, tid, ad, holy: plan.holy ? null : false, noForge: true);
            mind._hfc = null;
            if (bare == null || bare.value <= 0)
            {
                if (!forging && !building) { plan.noClaim = (plan.noClaim ?? 0) + 1; if (plan.noClaim >= 6) drop("No claim could be forged, and the war is not worth it without one."); }
                return;
            }
            v = bare;
        }
        bool ready = pw >= mind.armyTarget * 0.9 || state.day - plan.since > 540;
        if (!ready) return;
        if (premise != null) { v = warValue(state, k, mind, L, tid, ad, holy: plan.holy ? null : false, noForge: !v.forge); mind._hfc = null; if (v == null || v.value <= 0) return; }
        if (v.p < mind.minOdds) return;
        double netWar = income(k) - upkeepMonth(k) - (k.stats?.armyUpkeep?["gold"] ?? 0) * 30 * (ECON.campaignUpkeepMult - 1);
        if (netWar < 0 && k.res["gold"] < -netWar * 6) return;
        if (!v.guard || mind.guardBreached) { decide(state, k, mind, "strategy", $"Held back the war on {T.name}.", $"The home front would not bear it (worst province {Str(Round(v.worst * 100))}% revolt risk).", quiet: true); mind.stats.guardHeld += 1; return; }
        declare(state, k, mind, T, v, "conquest");
    }
    public static War declare(World state, Kingdom k, Mind mind, Kingdom T, WarVal v, string aim, int? coalitionId = null, string goal = null, string name = null)
    {
        Wars.WarRes r = null;
        if (!v.holy && coalitionId == null && goal == null && federationOf(state, k.id) != null && FedRules.canFedWar(state, k, "realm", T.id).ok)
        { r = FedRules.proposeFedWar(state, k, "realm", T.id, new FedRules.FedWarOpts { name = name }); if (r?.ok == true) Usage.aiUse(state, k, "federation_war"); }
        if (r?.ok != true)
            r = v.holy && coalitionId == null ? Faith.declareHolyWar(state, k, T.id) as Wars.WarRes : Wars.declareWar(state, k.id, T.id, goal ?? "conquest", new Wars.DeclareOpts { name = name, coalition = coalitionId });
        if (r?.ok != true) return null;
        var w = r.war;
        w.aiGoal = new IdMap<string> { [k.id] = aim };
        // 2.2.4: an enemy federation's vault inside the target's land is a prize (half its gold to the captor)
        if (Vaults.on(state) && federationOf(state, T.id) is Federation tf && Vaults.site(state, tf) is Province vp && vp.owner == T.id && tf.vault.gold > 0 && v.provinces != null && !v.provinces.Contains(vp.id))
        { v.provinces = new List<int>(v.provinces) { vp.id }; Usage.aiUse(state, k, "vault_target"); }
        w.aiAim = new IdMap<WarsAiAim> { [k.id] = new WarsAiAim { provinces = v.provinces, value = Round(v.value), odds = Round(v.p * 100) / 100, months = Round(v.months), ex = Round(v.ex * 10) / 10, ex0 = Round(k.warExhaustion) } };
        mind.plan = new Plan { type = "war", target = T.id, worth = Round(v.value), why = $"{Str(Round(v.p * 100))}% odds; {v.provinces.Count} provinces in view.", since = state.day, war = w.id, aim = v.provinces, ex = v.ex };
        mind.stats.warsDeclared += 1;
        if (mind.guardBreached) mind.stats.guardBreachDeclared += 1;
        Usage.aiUse(state, k, "war_declared"); Usage.aiUse(state, k, v.cb == "none" ? "war_declared_no_cb" : "war_declared_with_cb");
        decide(state, k, mind, "strategy", $"Declared war on {T.name}{(v.holy ? " (a holy war)" : "")}.", $"{Str(Round(v.p * 100))}% odds; worth {Str(Round(v.value))} crowns after all costs.", v.value);
        mind.shock = "war declared";
        return w;
    }
    static void containStep(World state, Kingdom k, Mind mind, NumMap knobs, NumMap ad, Rng rng)
    {
        var X = mind.plan.target != null ? state.K(mind.plan.target.Value) : null;
        if (X?.alive != true || !Standing.coalitionWorthy(state, X)) { mind.plan = new Plan { type = "develop", target = null, worth = 0, why = "Grow the realm in peace.", since = state.day }; return; }
        var co = coalitionAgainst(state, X.id);
        if (co == null)
        {
            foreach (var t in Live(state.kingdoms))
            {
                if (!t.alive || t.id == k.id || t.id == X.id || t.id < 0 || alliesOf(state, t.id).Contains(X.id)) continue;
                if (!Actions.evaluateProposal(state, k.id, t.id, "coalition", new ProposalData { target = X.id }).accept) continue;
                var r = Actions.propose(state, k.id, t.id, "coalition", new ProposalData { target = X.id }, rng) as Actions.ProposeRes;
                if (r != null && r.ok && r.accepted == true) { Usage.aiUse(state, k, "coalition_join"); decide(state, k, mind, "diplomacy", $"Formed a coalition against {X.name}.", mind.plan.why); }
                break;
            }
            return;
        }
        if (!co.members.Contains(k.id) && coalitionsOf(state, k.id).Count >= LIMITS["coalitions"]) return;
        if (!co.members.Contains(k.id))
        {
            co.members.Add(k.id); Usage.aiUse(state, k, "coalition_join");
            History.chronicle(state, "coalition", $"{k.name} joined the coalition against {X.name}.", new[] { k.id, X.id }, 2);
            decide(state, k, mind, "diplomacy", $"Joined the coalition against {X.name}.", mind.plan.why);
            return;
        }
        if (!(co.leader == k.id || state.K(co.leader)?.alive != true) || mind.atWar) return;
        co.leader = k.id;
        if (co.members.Any(m => Wars.isAtWar(state, m, X.id))) return;
        var L = ledger(state, k, mind, knobs);
        var v = warValue(state, k, mind, L, X.id, ad, coalition: co);
        if (v == null || v.value <= 0 || v.p < mind.minOdds || !v.guard || mind.guardBreached) return;
        var w = declare(state, k, mind, X, v, "contain", coalitionId: co.id, goal: "coalition", name: $"Coalition War against {X.@short}");
        if (w != null) foreach (var m in co.members.ToList())
        {
            if (m == k.id || w.att.Contains(m) || w.def.Contains(m)) continue;
            if (!state.kingdoms[m].isPlayer) w.att.Add(m);
            else state.pending.Add(new PendingItem { id = state.nextId++, type = "call_to_arms", war = w.id, side = "att", from = k.id, day = state.day });
        }
    }
    static void freedomStep(World state, Kingdom k, Mind mind, NumMap knobs, NumMap ad)
    {
        var O = mind.plan.target != null ? state.K(mind.plan.target.Value) : null;
        if (O?.alive != true || overlordOf(state, k.id) != O.id || mind.atWar || mind.guardBreached) return;
        if (state.day - mind.plan.since < 180 || (mind.plan.odds ?? 0) < Or(mind.minOdds, 0.55)) return;
        var r = Wars.declareWar(state, k.id, O.id, "independence", new Wars.DeclareOpts { name = $"{k.@short} War of Independence" });
        if (r?.ok == true)
        {
            r.war.aiGoal = new IdMap<string> { [k.id] = "freedom" };
            mind.plan = new Plan { type = "war", target = O.id, worth = mind.plan.worth, why = "Freedom.", since = state.day, war = r.war.id, aim = new() }; Usage.aiUse(state, k, "independence_war");
            foreach (var g in state.kingdoms) if (g.alive && g.id != k.id && g.id != O.id && Standing.isGreatPower(state, g.id) && Relations.opinion(state, g.id, O.id) < -20 && !Wars.isAtWar(state, g.id, k.id)) { Wars.callToArms(state, r.war, g.id, "att", k.id); break; }
            decide(state, k, mind, "strategy", $"Rose against {O.name}.", "Freedom is worth the war.");
        }
    }
}
