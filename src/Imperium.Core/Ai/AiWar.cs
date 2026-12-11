// ai/war.js: daily execution (armies, garrisons, peace talks every 15 days, sea transport, fleets).
using static Imperium.Sim.Armies;
using static Imperium.Sim.Combat;
namespace Imperium.Sim;

public static partial class Ai
{
    static List<Army> landArmies(World state, int kid) => armiesOf(state, kid).Where(a => a.embarked == null && a.transport == null && !Reinforce.isColumn(a)).ToList();
    static double enemyStr(World state, Army e) => strength(e.units, state.K(e.owner)?.mods ?? new NumMap());
    static List<int> enemiesOfK(World state, Kingdom k)
    {
        var s = new List<int>(); var seen = new HashSet<int>();
        foreach (var w in Wars.warsOf(state, k.id)) foreach (var e in (w.att.Contains(k.id) ? w.def : w.att)) if (seen.Add(e)) s.Add(e);
        return s;
    }

    public static void appointCommanders(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("appointCommanders");
        var free = Chars.availableForPost(state, k, "command").Where(c => c.id != k.rulerId).OrderByDescending(c => c.skills["martial"]).ThenBy(c => c.id).ToList();
        foreach (var a in armiesOf(state, k.id).Where(x => !Reinforce.isColumn(x)).OrderByDescending(x => unitCount(x.units)).ThenBy(x => x.id).ToList())
        {
            if (a.general != null && state.chars.Get(a.general.Value)?.alive == true) continue;
            var c = free.Count > 0 ? free[0] : null; if (c == null || unitCount(a.units) < 300) break;
            free.RemoveAt(0); assignGeneral(state, a, c.id);
        }
        foreach (var f in Fleets.fleetsOf(state, k.id).Where(x => Fleets.shipCount(x) >= 3 && !(x.admiral != null && state.chars.Get(x.admiral.Value)?.alive == true)).OrderByDescending(x => Fleets.shipCount(x)).ThenBy(x => x.id).ToList())
        {
            if (free.Count == 0) break; var c = free[0]; free.RemoveAt(0); Fleets.assignAdmiral(state, f, c.id);
        }
    }

    public static void organiseArmies(World state, Kingdom k, Mind mind, NumMap ad, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("organiseArmies");
        var byLoc = new Dictionary<int, List<Army>>(); var order = new List<int>();
        foreach (var a in landArmies(state, k.id)) if (a.path.Count == 0 && a.siegeOf == null && a.fed == null) { if (!byLoc.TryGetValue(a.loc, out var l)) { byLoc[a.loc] = l = new(); order.Add(a.loc); } l.Add(a); }
        foreach (var loc in order)
        {
            var list = byLoc[loc];
            if (list.Count > 1 && rng.Chance(Math.Max(0.2, ad["coordination"])))
            {
                list = list.OrderByDescending(a => unitCount(a.units)).ThenBy(a => a.id).ToList();
                foreach (var o in list.Skip(1)) if (!(o.warband is int wb0 && wb0 != 0)) { mergeArmies(state, list[0], o); Usage.aiUse(state, k, "army_merge"); }
            }
        }
        var caps = armyCaps(state, k); var field = fieldArmiesOf(state, k.id).Where(a => a.embarked == null && a.transport == null).ToList();
        if (field.Count > caps.count)
        {
            var idle = field.Where(a => a.path.Count == 0 && a.siegeOf == null && a.task == null).OrderBy(a => unitCount(a.units)).ThenBy(a => a.id).ToList();
            var big = field.OrderByDescending(a => unitCount(a.units)).ThenBy(a => a.id).First();
            var small = idle.FirstOrDefault(a => a != big);
            if (small != null)
            {
                var u = new NumMap(); foreach (var kv in small.units) if (kv.Key != "bodyguard" && kv.Value > 0) u[kv.Key] = kv.Value;
                if (small.loc == big.loc && big.path.Count == 0 && big.siegeOf == null) mergeArmies(state, big, small);
                else if (!(small.loc == k.capital && toGarrison(state, small, u).ok)) orderMove(state, small, big.path.Count > 0 || big.siegeOf != null ? k.capital : big.loc);
            }
        }
        if (mind.atWar && ad["coordination"] > 0)
        {
            var big = landArmies(state, k.id).Where(a => a.path.Count == 0 && a.siegeOf == null && !(a.warband is int wb1 && wb1 != 0) && unitCount(a.units) > 8000).OrderByDescending(a => unitCount(a.units)).ThenBy(a => a.id).FirstOrDefault();
            if (big != null && rng.Chance(ad["coordination"])) { var part = new NumMap(); foreach (var kv in big.units) if (kv.Key != "bodyguard") part[kv.Key] = Math.Floor(kv.Value / 3); if (splitArmy(state, big, part).ok) Usage.aiUse(state, k, "army_split"); }
        }
        if (!mind.atWar) foreach (var a in landArmies(state, k.id)) if (a.task != null && (a.task.type == "attack" || a.task.type == "siege" || a.task.type == "raid" || a.task.type == "intercept") && a.path.Count == 0) a.task = null;
        garrisons(state, k, mind);
        appointCommanders(state, k);
    }
    static readonly string[] GARRISON_UNITS = { "militia", "spearman", "archer", "crossbowman", "pikeman", "swordsman", "light_cavalry", "man_at_arms" };
    static void garrisons(World state, Kingdom k, Mind mind)
    {
        var hotList = mind.hot ?? new List<int>(); var hot = new HashSet<int>(hotList);
        foreach (var a in landArmies(state, k.id))
        {
            if (a.path.Count > 0 || (a.task != null && a.task.type != "garrison") || (a.warband is int wb2 && wb2 != 0)) continue;
            var p = state.provinces[a.loc]; if (p.owner != k.id || p.controller != k.id) { if (a.task?.type == "garrison") a.task = null; continue; }
            if (a.task?.type == "garrison") a.task = null;
            double cap = Imperium.Data.Units.fortressStats(Economy.lvl(p, "fortress")).garrisonCap;
            double want = hot.Contains(p.id) ? Math.Min(cap, p.pop * Rebellion.REVOLT.garrisonShare * 1.1) : Economy.lvl(p, "fortress") != 0 ? Math.Min(cap * (Economy.isCapital(state, p) ? 0.6 : 0.35), cap) : 0;
            double need = want - Economy.garrisonSize(p);
            if (need > 50 && unitCount(a.units) > need * (hot.Contains(p.id) ? 1.5 : 3))
            {
                var units = new NumMap(); double left = need;
                foreach (var t in GARRISON_UNITS) { double n = Math.Min(a.units[t], Math.Floor(left)); if (n > 0) { units[t] = n; left -= n; } if (left <= 0) break; }
                if (units.Count > 0 && toGarrison(state, a, units).ok && hot.Contains(p.id)) Usage.aiUse(state, k, "garrison_hot");
            }
        }
        if (hot.Count == 0) return;
        int sent = 0;
        foreach (var pid in hotList.Distinct())
        {
            if (sent >= 2) break;
            var p = state.provinces[pid]; if (Economy.garrisonSize(p) > p.pop * Rebellion.REVOLT.garrisonShare) continue;
            if (armiesAt(state, pid).Any(a => a.owner == k.id)) continue;
            double need = p.pop * Rebellion.REVOLT.garrisonShare * 1.1 - Economy.garrisonSize(p);
            var hops = pathHops(state, k.id, pid);
            var a = landArmies(state, k.id).Where(x => x.path.Count == 0 && x.task == null && !(x.warband is int wb3 && wb3 != 0) && x.siegeOf == null && unitCount(x.units) > need * 1.5).OrderBy(x => hops[x.loc]).ThenBy(x => x.id).FirstOrDefault();
            if (a != null) { var r = orderMove(state, a, pid, new ArmiesTask { type = "garrison", target = pid }); if (r == null || r.ok) sent++; }
        }
    }
    public static void defendHome(World state, Kingdom k)
    {
        foreach (var e in state.armies.Values())
        {
            if (e.owner == k.id) continue;
            var p = state.provinces[e.loc]; if (p.owner != k.id || !hostile(state, k.id, e.owner)) continue;
            double es = strength(e.units, new NumMap());
            var mine = landArmies(state, k.id).Where(a => a.path.Count == 0 || a.task?.type == "defend" || a.task?.type == "garrison").OrderByDescending(a => strength(a.units, k.mods)).ThenBy(a => a.id).FirstOrDefault();
            if (mine != null && battleOdds(state, k, mine, e.units, e.owner, e.loc) > 0.7 && mine.task?.type != "defend") orderMove(state, mine, e.loc, new ArmiesTask { type = "defend", target = e.loc });
        }
    }
    static bool retreatIfOutmatched(World state, Kingdom k, Mind mind, Army a)
    {
        if (a.path.Count == 0 || a.task == null) return false;
        int dest = a.task.target;
        var foeU = new NumMap(); int foeOwner = -1;
        foreach (var e in armiesAt(state, dest)) if (hostile(state, k.id, e.owner)) { foeOwner = e.owner; foreach (var kv in e.units) foeU[kv.Key] = Or(foeU[kv.Key], 0) + kv.Value; }
        if (unitCount(foeU) == 0) return false;
        double p = battleOdds(state, k, a, foeU, foeOwner, dest); // 2.0.5: on that ground
        double need = 0.5 - 0.15 * (P(mind.pers, "risk") - 1);
        if (p >= need) return false;
        var hops = pathHops(state, k.id, a.loc);
        var cand = k.provinces.Where(pid => state.provinces[pid].controller == k.id && hops[pid] >= 0).OrderByDescending(pid => Economy.lvl(state.provinces[pid], "fortress")).ThenBy(pid => hops[pid]).ThenBy(pid => pid).ToList();
        int safe = cand.Count > 0 ? cand[0] : k.capital;
        if (safe == a.loc) { a.path = new(); a.task = null; return true; }
        orderMove(state, a, safe, new ArmiesTask { type = "retreat", target = safe });
        return true;
    }
    public static void campaign(World state, Kingdom k, Mind mind, NumMap ad, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("campaign");
        var enemies = enemiesOfK(state, k); if (enemies.Count == 0) return;
        var arms = landArmies(state, k.id).Where(a => unitCount(a.units) > 0).ToList();
        foreach (var a in arms) { if (a.task?.type == "retreat" && a.path.Count == 0) a.task = null; retreatIfOutmatched(state, k, mind, a); }
        var threats = state.armies.Values().Where(e => enemies.Contains(e.owner) && state.provinces[e.loc].owner == k.id).ToList();
        var assigned = new HashSet<int>();
        foreach (var e in threats)
        {
            double es = enemyStr(state, e);
            var hops0 = new Dictionary<int, int>();
            int hl(Army a) { if (!hops0.TryGetValue(a.id, out var h)) { h = pathHops(state, k.id, a.loc)[e.loc]; h = h < 0 ? 99 : h; hops0[a.id] = h; } return h; }
            var a = arms.Where(x => !assigned.Contains(x.id) && x.task?.type != "retreat" && battleOdds(state, k, x, e.units, e.owner, e.loc) > 0.6 && unitCount(x.units) > 200).OrderBy(x => hl(x)).ThenBy(x => x.id).FirstOrDefault();
            if (a == null)
            {
                // 2.0.5 positioning: too weak to strike it where it stands, so wait for it on better ground next door
                var hold = holdGround(state, k, arms.Where(x => !assigned.Contains(x.id) && x.task?.type != "retreat" && unitCount(x.units) > 200).ToList(), e);
                if (hold.army != null) { assigned.Add(hold.army.id); if (hold.army.loc != hold.pid && (hold.army.task == null || hold.army.task.target != hold.pid)) orderMove(state, hold.army, hold.pid, new ArmiesTask { type = "defend", target = hold.pid }); History.bump(state, "ai.terrain.hold"); }
                continue;
            }
            assigned.Add(a.id);
            if (a.task == null || a.task.target != e.loc) orderMove(state, a, e.loc, new ArmiesTask { type = "defend", target = e.loc });
        }
        var aims = new HashSet<int>(); foreach (var w in Wars.warsOf(state, k.id)) { var pr = w.aiAim?.Get(k.id)?.provinces; if (pr != null) foreach (var pid in pr) aims.Add(pid); }
        var lost = new HashSet<int>(lostLand(state, k).Select(p => p.id));
        var free = arms.Where(a => !assigned.Contains(a.id) && a.task?.type != "retreat" && !(a.task?.type?.StartsWith("garrison") ?? false) && unitCount(a.units) >= 300).OrderByDescending(a => strength(a.units, k.mods)).ThenBy(a => a.id).ToList();
        foreach (var a in free.Take(1 + (int)Round(ad["coordination"] * 2)))
        {
            if (a.siegeOf != null) continue;
            if (a.task?.type == "attack" && a.path.Count > 0) continue;
            double myStr = strength(a.units, k.mods, siege: true);
            var hops = pathHops(state, k.id, a.loc);
            int? bestPid = null; double bestScore = 0;
            foreach (var eid in enemies)
            {
                var E = state.K(eid); if (E?.alive != true) continue;
                foreach (var pid in E.provinces)
                {
                    var p = state.provinces[pid]; if (p.controller == k.id) continue;
                    int plen = hops[pid]; if (plen < 0) continue;
                    // 2.0.5 terrain: the field battle on this ground (terrain, river, pass, hill culture, cavalry/archer factors),
                    // then the walls (siege rule) or starving them out, the march over this ground and seasonal attrition
                    var field = new NumMap(); foreach (var x in armiesAt(state, pid)) if (x.owner == eid) foreach (var kv in x.units) field[kv.Key] = Or(field[kv.Key], 0) + kv.Value;
                    bool river = plen == 1 && crossesRiver(state, a.loc, pid);
                    double pF = unitCount(field) > 0 ? odds(fieldRatio(a.units, k.mods, field, E.mods, p, river)) : 1;
                    double rW = Economy.garrisonSize(p) > 0 ? myStr / Math.Max(1, wallStrength(p, E.mods)) : 99;
                    double siegeDays = rW >= 99 ? 3 : odds(rW) > 0.7 ? 12 : starveDays(state, p);
                    double march = marchFactor(p, plen);
                    double attr = attritionShare(state, k, p, march * 4 + siegeDays);
                    double pS = rW >= 99 ? 1 : Math.Max(odds(rW), 0.6 * (1 - attr));
                    double p0 = pF * pS; if (p0 < 0.55) continue;
                    double worth = (p.stats != null ? provinceYield(state, k, p) : 50) * (E.capital == pid ? 2 : 1) * (aims.Contains(pid) ? 2 : 1) * (lost.Contains(pid) ? 1.6 : 1);
                    double score = worth * p0 * (1 - attr) / (1 + march * 0.5 + siegeDays / 60) * (1 + (rng.Next() - 0.5) * ad["estErr"] * 2);
                    if (bestPid == null || score > bestScore) { bestPid = pid; bestScore = score; }
                }
            }
            if (bestPid != null) { orderMove(state, a, bestPid.Value, new ArmiesTask { type = "attack", target = bestPid.Value }); a.stance = "attack"; }
            else planSeaInvasion(state, k, a, enemies, rng);
        }
    }

    // ---------------------------------------------------------------- peace
    static double oddsNow(World state, War w, Kingdom k, string side)
    {
        double mine = 0, theirs = 0;
        foreach (var kid in w.Side(side)) { var K = state.K(kid); if (K?.alive == true) foreach (var a in armiesOf(state, kid)) mine += strength(a.units, K.mods); }
        foreach (var kid in w.Side(side == "att" ? "def" : "att")) { var K = state.K(kid); if (K?.alive == true) foreach (var a in armiesOf(state, kid)) theirs += strength(a.units, K.mods); }
        double myScore = side == "att" ? w.score : -w.score;
        return Clamp(odds(Math.Max(1, mine) / Math.Max(1, theirs)) * 0.6 + (0.5 + myScore / 200) * 0.4, 0.02, 0.98);
    }
    static double monthCost(World state, Kingdom k, Mind mind)
    {
        var H = homeFront(state, k, exhaustion: 1);
        var L = ledger(state, k, mind, mind.knobs);
        double occ = 0;
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid]; if (p.controller == k.id || p.stats == null) continue;
            double u = p.unrest;
            occ += (revoltChance(p, -0.4, 24, Math.Min(150, u + 36)) - revoltChance(p, -0.4, 24, u)) * L.revoltLoss(p);
        }
        double rate = Math.Max(1, Or(mind.exRate ?? 0, 1));
        var H0 = homeFront(state, k); var H3 = homeFront(state, k, exhaustion: rate * 3);
        double rise = 0;
        for (int i = 0; i < H3.provinces.Count; i++)
        {
            var a = i < H0.provinces.Count ? H0.provinces[i] : null; var b = H3.provinces[i];
            if (a != null && b != null && a.pid == b.pid && b.P > a.P) rise += (b.P - a.P) * L.revoltLoss(state.provinces[b.pid]);
        }
        return (k.stats?.armyUpkeep?["gold"] ?? 0) * 30 * 0.5 + H.lostYield + occ + rise / 3 + (mind.guardBreached ? L.inc * 2 : 0);
    }
    sealed class BasketCand { public Clause c; public double worth, cost, raw; }
    static readonly HashSet<string> SINGLE_KEY = new() { "gold", "reparations", "vassalize", "humiliate", "prisoners", "claims", "leave_federation", "independence" };
    public static (List<Clause> clauses, double worth, double cost) basket(World state, War w, Kingdom k, Ledger L, string side, double budget, HashSet<int> aim = null, HashSet<int> lostIds = null)
    {
        aim ??= new(); lostIds ??= new();
        string other = side == "att" ? "def" : "att";
        var losers = w.Side(other); var E = state.kingdoms[side == "att" ? w.defLeader : w.attLeader];
        var cands = new List<BasketCand>();
        void add(Clause c, double bonus = 1)
        {
            if (!PeaceTable.clauseValid(state, w, c, side).ok) return;
            double worth = clauseWorth(state, k, L, w, c, true) * bonus; if (!(worth > 0)) return;
            double cost = Math.Max(0.5, PeaceTable.clauseCost(state, w, c, side).cost);
            cands.Add(new BasketCand { c = c, worth = worth, cost = cost, raw = worth / bonus });
        }
        foreach (var kid in losers) foreach (var pid in state.K(kid)?.provinces ?? new List<int>())
        {
            var ctl = state.provinces[pid].controller; if (ctl == null || !w.Side(side).Contains(ctl.Value)) continue;
            add(new Clause { type = "cede", province = pid }, (aim.Contains(pid) ? 1.5 : 1) * (lostIds.Contains(pid) ? 2 : 1));
            add(new Clause { type = "release_province", province = pid });
        }
        double g = Math.Floor(Math.Min(Math.Max(0, E.res["gold"]), budget * PEACE_CLAUSES["gold"]["goldPerPoint"]) / 100) * 100;
        if (g >= 500) add(new Clause { type = "gold", gold = g });
        if (budget >= 25) { double rg = Round(Math.Max(30, Or(E.stats?.prod?["gold"] ?? 0, 50) * 5)); add(new Clause { type = "reparations", gold = rg, years = 5 }); add(new Clause { type = "reparations", gold = rg, years = 10 }); }
        if (w.goal == "independence" && side == "att" && budget >= 30) cands.Add(new BasketCand { c = new Clause { type = "independence" }, worth = L.inc * 12, cost = PeaceTable.clauseCost(state, w, new Clause { type = "independence" }, side).cost, raw = L.inc * 12 });
        if (budget >= 60 && E.provinces.Count <= 4 && Treaties.vassalsOf(state, k.id).Count < 2 + k.mods["vassals"]) add(new Clause { type = "vassalize" });
        add(new Clause { type = "humiliate" }); add(new Clause { type = "prisoners" }); add(new Clause { type = "claims" });
        foreach (var x in Treaties.alliesOf(state, E.id)) if (!w.Side(side).Contains(x)) add(new Clause { type = "break_alliance", with = x });
        add(new Clause { type = "leave_federation" });
        foreach (var co in state.coalitions) if (co.members.Contains(E.id)) add(new Clause { type = "leave_coalition", target = co.target });
        foreach (var v in Treaties.vassalsOf(state, E.id)) add(new Clause { type = "release_vassal", vassal = v });
        foreach (var tt in PeaceTies.ALL) foreach (var x in PeaceTies.options(state, tt, E.id, w.Side(side))) add(tt == "stop_protection" ? new Clause { type = tt, province = x } : new Clause { type = tt, with = x });
        JsSort(cands, (a, b) => { double d = b.worth / b.cost - a.worth / a.cost; if (d != 0 && !double.IsNaN(d)) return d > 0 ? 1 : -1; d = b.worth - a.worth; return d > 0 ? 1 : d < 0 ? -1 : 0; });
        var o = new List<Clause>(); double spent = 0, worthSum = 0; var used = new HashSet<string>(); var kept = new Dictionary<int, double>();
        foreach (var x in cands)
        {
            var c = x.c;
            string key = SINGLE_KEY.Contains(c.type) ? c.type : c.province != null ? "p" + c.province : c.type + ":" + (c.with ?? c.target ?? c.vassal)?.ToString();
            if (used.Contains(key) || spent + x.cost > budget) continue;
            if (c.province != null && c.type != "stop_protection")
            {
                int ow = state.provinces[c.province.Value].owner.Value; double n = state.kingdoms[ow].provinces.Count;
                double kk = kept.TryGetValue(ow, out var kv) ? kv : 0; if (kk + 1 >= n) continue; kept[ow] = kk + 1;
            }
            if (c.type == "vassalize" && o.Any(y => y.type == "cede" || y.type == "release_province")) continue;
            used.Add(key); o.Add(c); spent += x.cost; worthSum += x.raw;
        }
        double left = budget - spent;
        if (!used.Contains("gold") && left >= 2)
        {
            double gpp = PEACE_CLAUSES["gold"]["goldPerPoint"];
            double gm = PeaceTable.clauseCost(state, w, new Clause { type = "gold", gold = gpp }, side).cost;
            double gg = Math.Floor(Math.Min(Math.Max(0, E.res["gold"]), gpp * left / Math.Max(0.01, gm)) / 50) * 50;
            if (gg >= 200) { var c = new Clause { type = "gold", gold = gg }; double cc = PeaceTable.clauseCost(state, w, c, side).cost; if (spent + cc <= budget) { o.Add(c); spent += cc; worthSum += gg; } }
        }
        return (o, worthSum, spent);
    }
    static int? pendingWar(PendingItem p)
    {
        if (p.data is ProposalData pd) return pd.war;
        if (p.data is System.Text.Json.JsonElement je && je.ValueKind == System.Text.Json.JsonValueKind.Object && je.TryGetProperty("war", out var wv) && wv.ValueKind == System.Text.Json.JsonValueKind.Number) return wv.GetInt32();
        return null;
    }
    public static void peace(World state, Kingdom k, Mind mind, NumMap ad, Rng rng)
    {
        var L = ledger(state, k, mind, mind.knobs);
        double margin = 1 + mind.knobs.Get("peaceMargin", 0.5);
        foreach (var w in Wars.warsOf(state, k.id))
        {
            Wars.computeWarScore(state, w);
            var side = Wars.sideOf(w, k.id); int leader = side == "att" ? w.attLeader : w.defLeader;
            string other = side == "att" ? "def" : "att";
            int enemyLeader = side == "att" ? w.defLeader : w.attLeader;
            double myScore = side == "att" ? w.score : -w.score;
            double years = (state.day - w.start) / DPY;
            if (k.id != leader)
            {
                if (mind.guardBreached && myScore < -20 && years > 1)
                {
                    var L2 = ledger(state, k, mind, mind.knobs);
                    double allies = w.Side(side).Count(x => x != k.id);
                    if (monthCost(state, k, mind) * 6 > allies * L2.inc * 1.5) { Wars.separatePeace(state, w, k.id); Usage.aiUse(state, k, "separate_peace"); decide(state, k, mind, "strategy", $"Made a separate peace and left the {w.name}.", "The home front cannot bear more; our allies will remember it."); }
                }
                continue;
            }
            if (years < 0.25) continue;
            var E = state.K(enemyLeader); if (E?.alive != true) continue;
            double pNow = oddsNow(state, w, k, side);
            double cost = monthCost(state, k, mind);
            var aimList = w.aiAim?.Get(k.id)?.provinces ?? new List<int>();
            var aim = new HashSet<int>(aimList);
            var lostIds = new HashSet<int>(lostLand(state, k).Select(p => p.id));
            PeaceTerms terms = null; double termsWorth = 0;
            if (myScore >= 10)
            {
                var pk = basket(state, w, k, L, side, myScore, aim, lostIds);
                if (pk.clauses.Count > 0 && pk.worth > 0) { terms = new PeaceTerms { winner = side, clauses = pk.clauses }; termsWorth = pk.worth; }
                var ceded = (terms?.clauses ?? new List<Clause>()).Where(c => c.type == "cede").Select(c => c.province.Value).ToList();
                var leftA = aimList.Distinct().Where(pid => state.provinces[pid].owner == E.id && !ceded.Contains(pid)).ToList();
                double M = Or(w.aiAim?.Get(k.id)?.months ?? 0, 14), gone = years * 12;
                double reach = Clamp(1 - (gone - M) / (0.5 * M), 0, 1);
                double more = Math.Max(0, landWorth(state, k, L, leftA.Take(2))) * pNow * reach;
                bool covered = leftA.Count == 0;
                double rot = ceded.Count > 0 ? Math.Max(0, landWorth(state, k, L, ceded) - landWorth(state, k, L, ceded, 36 * 6)) : 0;
                if (terms != null && !covered && more > cost * 6 * margin + rot && !mind.guardBreached) terms = null;
                if (terms == null && more <= cost * 6 * margin && years * 12 >= M) { terms = new PeaceTerms { clauses = new() }; termsWorth = 0; }
            }
            else
            {
                var heldOther = k.provinces.Where(pid => { var c = state.provinces[pid].controller; return c != null && w.Side(other).Contains(c.Value); }).ToList();
                double contValue = pNow * landWorth(state, k, L, aimList.Distinct().Take(2)) * 0.5 - (1 - pNow) * landWorth(state, k, L, heldOther.Take(2)) - cost * 6;
                if (contValue < 0 || mind.guardBreached || years > 3)
                {
                    var held = heldOther;
                    if (w.goal == "independence" && side == "def" && myScore <= -40) terms = new PeaceTerms { winner = other, clauses = new() { new Clause { type = "independence" } } };
                    else if (myScore <= -30 && held.Count > 0 && held.Count < k.provinces.Count)
                    {
                        var WL = state.K(enemyLeader);
                        (List<Clause> clauses, double worth, double cost)? pk = WL?.mind?.knobs != null ? basket(state, w, WL, ledger(state, WL, WL.mind, WL.mind.knobs), other, -myScore * 0.8, new HashSet<int>(w.aiAim?.Get(WL.id)?.provinces ?? new List<int>())) : null;
                        terms = pk != null && pk.Value.clauses.Count > 0 ? new PeaceTerms { winner = other, clauses = pk.Value.clauses }
                            : new PeaceTerms { winner = other, clauses = held.Take((int)Math.Max(1, Math.Floor(-myScore / 25))).Select(pid => new Clause { type = "cede", province = pid }).ToList() };
                    }
                    else terms = new PeaceTerms { clauses = new() };
                }
            }
            if (terms == null) continue;
            if (E.isPlayer && !E.autoManage)
            {
                if (!state.pending.Any(p => p.type == "proposal" && p.kind == "peace" && pendingWar(p) == w.id))
                {
                    state.pending.Add(new PendingItem { id = state.nextId++, type = "proposal", kind = "peace", from = k.id, data = new ProposalData { war = w.id, terms = terms }, day = state.day });
                    History.notify(state, $"{k.name} offers peace: {PeaceTable.describeClauses(state, terms)}.", "diplomacy", "proposal");
                }
                continue;
            }
            if (Wars.evaluatePeace(state, w, enemyLeader, terms) > 0)
            {
                Wars.makePeace(state, w, terms); Usage.aiUse(state, k, "peace_made");
                decide(state, k, mind, "strategy", $"Made peace: {PeaceTable.describeClauses(state, terms)}.", $"War score {Str(Round(w.score))}; worth {Str(Round(termsWorth))} crowns against {Str(Round(cost))} a month to fight on.", termsWorth);
            }
        }
    }

    // ---------------------------------------------------------------- navy
    public static bool planSeaInvasion(World state, Kingdom k, Army a, List<int> enemies, Rng rng)
    {
        if (a.transport != null || a.embarked != null) return true;
        var Pv = state.provinces; double n = unitCount(a.units);
        var fleet = Fleets.fleetsOf(state, k.id).Where(f => f.task == null && (f.path == null || f.path.Count == 0) && Fleets.capacity(f) - Fleets.carried(state, f) >= n).OrderBy(f => Fleets.capacity(f)).ThenBy(f => f.id).FirstOrDefault();
        if (fleet == null) { if (k.mind != null) k.mind.overseas = true; return false; }
        var hops = pathHops(state, k.id, a.loc);
        int? port = null; double bh = double.PositiveInfinity;
        foreach (var pid in k.provinces) { var p = Pv[pid]; if (!p.coastal || p.controller != k.id) continue; int h = pid == a.loc ? 0 : hops[pid]; if (h >= 0 && h < bh) { bh = h; port = pid; } }
        if (port == null || Fleets.seaPath(state, fleet, port.Value) == null) return false;
        int? target = null; double bs = double.NegativeInfinity;
        foreach (var e in enemies) foreach (var pid in state.K(e)?.provinces ?? new List<int>())
        {
            var p = Pv[pid]; if (!p.coastal || p.controller == k.id) continue;
            double d = Hypot(p.cx - Pv[port.Value].cx, p.cy - Pv[port.Value].cy);
            double s = (p.stats != null ? provinceYield(state, k, p) / 100 : p.pop / 1000) + (state.kingdoms[e].capital == pid ? 5 : 0) - d * 0.05 - p.buildings["fortress"] * 0.8 + rng.Next();
            if (s > bs) { bs = s; target = pid; }
        }
        if (target == null) return false;
        a.transport = new ArmyTransport { fleet = fleet.id, port = port.Value, target = target.Value, stage = "gather", since = state.day };
        fleet.task = new FleetTask { type = "transport", army = a.id };
        if (a.loc != port) orderMove(state, a, port.Value, new ArmiesTask { type = "embark", target = port.Value });
        if (fleet.loc != port) Fleets.orderSail(state, fleet, port.Value, fleet.task);
        decide(state, k, k.mind, "war", $"{a.name} prepares to cross the sea to {Pv[target.Value].name} with the {fleet.name}.", "No land route to the enemy.", quiet: true);
        return true;
    }
    static void endTransport(Army a, Fleet f) { if (a != null) a.transport = null; if (f != null && f.task?.type == "transport") f.task = null; }
    public static void transportTick(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("transportTick");
        foreach (var a in armiesOf(state, k.id))
        {
            var T = a.transport; if (T == null) continue;
            var f = state.fleets?.Get(T.fleet);
            if (f == null) { endTransport(a, null); if (a.embarked != null) a.embarked = null; continue; }
            var tgt = state.provinces[T.target];
            bool stillEnemy = tgt.owner != null && tgt.owner != k.id && Wars.isAtWar(state, k.id, tgt.owner.Value);
            if (state.day - T.since > 240) { if (a.embarked != null) { Fleets.orderSail(state, f, T.port); T.stage = "return"; } else endTransport(a, f); continue; }
            if (T.stage == "gather")
            {
                if (!stillEnemy) { endTransport(a, f); continue; }
                if (a.loc == T.port && f.loc == T.port && a.path.Count == 0 && f.path.Count == 0)
                {
                    if (Fleets.embark(state, a, f).ok) { T.stage = "sail"; var r = Fleets.orderSail(state, f, T.target, f.task); if (!r.ok) { Fleets.land(state, f, a.id); endTransport(a, f); } }
                    else endTransport(a, f);
                }
                else
                {
                    if (a.loc != T.port && a.path.Count == 0) { var mr = orderMove(state, a, T.port, new ArmiesTask { type = "embark", target = T.port }); if (mr != null && !mr.ok) endTransport(a, f); }
                    if (f.loc != T.port && f.path.Count == 0) Fleets.orderSail(state, f, T.port, f.task);
                }
            }
            else if (T.stage == "sail")
            {
                if (f.path.Count > 0) continue;
                if (f.loc != T.target && f.task?.type != "transport") { Fleets.orderSail(state, f, T.port); T.stage = "return"; continue; }
                if (!stillEnemy) { Fleets.orderSail(state, f, T.port); T.stage = "return"; continue; }
                if (f.loc != T.target) { Fleets.orderSail(state, f, T.target, f.task); continue; }
                if (Fleets.canLand(state, f, a).ok)
                {
                    Fleets.land(state, f, a.id); state.stats.seaInvasions += 1;
                    a.stance = "attack"; a.task = new ArmiesTask { type = "attack", target = T.target };
                    endTransport(a, f);
                }
                else { Fleets.orderSail(state, f, T.port); T.stage = "return"; }
            }
            else if (T.stage == "return")
            {
                if (f.path.Count > 0) continue;
                Fleets.land(state, f, a.id); endTransport(a, f);
            }
        }
        if ((state.day + k.id) % 5 != 0) return;
        blockadeSieges(state, k);
        campArmies(state, k);
        if ((state.day / 5 + k.id) % 18 == 0) buyDisputedWaters(state, k);
        foreach (var f in Fleets.fleetsOf(state, k.id))
        {
            if (f.task != null || f.path.Count > 0 || f.cargo.Count > 0) continue;
            if (f.morale < 50) { Fleets.retreatFleet(state, f); continue; }
            double mine = Fleets.fleetPower(state, f, null); if (mine <= 0) continue;
            Fleet best = null; double bd = double.PositiveInfinity;
            foreach (var g in state.fleets.Values())
            {
                if (!Fleets.navalHostile(state, k.id, g.owner) || g.owner < 0) continue;
                // 2.0.5: judge the fight where it would happen: its kind of water and whose home waters they are
                var gp = state.provinces[g.loc]; string gw = Fleets.waterAt(gp);
                double mineThere = Fleets.fleetPower(state, f, gw) * (HomeWaters.isHome(state, k.id, g.loc) ? 1 + HomeWaters.BONUS : 1);
                double theirsThere = Fleets.fleetPower(state, g, gw) * (g.owner >= 0 && HomeWaters.isHome(state, g.owner, g.loc) ? 1 + HomeWaters.BONUS : 1);
                if (odds(mineThere / Math.Max(1, theirsThere)) < 0.65) continue;
                var Pv = state.provinces; double d = Hypot(Pv[g.loc].cx - Pv[f.loc].cx, Pv[g.loc].cy - Pv[f.loc].cy);
                if (d < bd && d < 80) { bd = d; best = g; }
            }
            if (best != null && Fleets.shipCount(best) > 0 && Fleets.orderSail(state, f, best.loc, new FleetTask { type = "hunt", target = best.id }).ok) History.bump(state, "naval.hunts");
        }
        foreach (var f in Fleets.fleetsOf(state, k.id)) if (f.task?.type == "hunt" && f.path.Count == 0) f.task = null;
    }

    /// <summary>2.0.5 disputed waters: about every 90 days the AI offers to buy the tiles it shares with another AI realm when the
    /// asking price is no more than what the tiles are worth to itself (its own security and trade valuation, x1.2) and it can
    /// pay it three times over. The seller takes the deal at its own price. Rivals don't trade waters; they fight for them.</summary>
    static void buyDisputedWaters(World state, Kingdom k)
    {
        foreach (var b in state.kingdoms)
        {
            if (b == null || !b.alive || b.id == k.id || b.isPlayer || b.mind == null) continue;
            var z = HomeWaters.disputedBetween(state, k.id, b.id); if (z.Count == 0) continue;
            double ask = HomeWaters.priceOf(state, b.id, k.id, z), mine = HomeWaters.priceOf(state, k.id, b.id, z);
            if (ask > mine * 1.2 || k.res["gold"] < ask * 3) continue;
            if (HomeWaters.aiAcceptsSale(state, b.id, k.id, ask) && HomeWaters.sell(state, b.id, k.id).ok) History.bump(state, "waters.aiBuys");
        }
    }

    /// <summary>2.0.4 camps: a field army bled below 75% of its strength (a costly battle, a long siege) makes camp where it stands
    /// if the realm can pay twice the price (or a camp of its own is still standing there), and strikes camp once it is whole again.
    /// Any march order strikes the camp too.</summary>
    static void campArmies(World state, Kingdom k)
    {
        foreach (var a in Armies.fieldArmiesOf(state, k.id))
        {
            if (a.embarked != null || a.transport != null || Armies.isFedArmy(a)) continue;
            var p = state.provinces[a.loc];
            double now = Combat.unitCount(a.units), full = Math.Min(Camps.original(a), Armies.armyCaps(state, k).size);
            if (a.camp != null)
            {
                if (Camps.up(a) && a.siegeOf == null && now >= full * 0.98) Camps.breakCamp(state, a);
                continue;
            }
            if (a.path.Count > 0 || (a.task != null && a.siegeOf == null) || now >= full * 0.75) continue;
            if (Armies.armiesAt(state, p.id).Any(b => Armies.hostile(state, k.id, b.owner))) continue;
            if (!Camps.freeCampAt(state, k, p) && !hasRes(k.res, Camps.COST, 2)) continue;
            if (Camps.makeCamp(state, a).ok) History.bump(state, "camps.ai");
        }
    }

    /// <summary>2.0.4: while it besieges a coastal city, the AI sends an idle fleet to blockade its port (the garrison then starves twice as fast).
    /// The fleet stays until the siege ends; a stronger enemy fleet is left to the hunting logic.</summary>
    static void blockadeSieges(World state, Kingdom k)
    {
        var Pv = state.provinces;
        foreach (var f in Fleets.fleetsOf(state, k.id))
            if (f.task?.type == "blockade" && f.task.target is int t && (Pv[t].siege == null || Pv[t].siege.by != k.id || !Fleets.navalHostile(state, k.id, Pv[t].controller ?? k.id))) f.task = null;
        foreach (var p in Pv)
        {
            if (p.siege == null || p.siege.by != k.id || !p.coastal || p.controller is not int ctl || !Fleets.navalHostile(state, k.id, ctl)) continue;
            if (Blockade.isBlockaded(state, p) || Fleets.fleetsOf(state, k.id).Any(f => f.task?.type == "blockade" && f.task.target == p.id)) continue;
            var Pp = p; Fleet best = null; double bd = double.PositiveInfinity;
            foreach (var f in Fleets.fleetsOf(state, k.id))
            {
                if (f.task != null || f.path.Count > 0 || f.cargo.Count > 0 || f.morale < 50 || Fleets.shipCount(f) < 1) continue;
                double d = Hypot(Pv[f.loc].cx - Pp.cx, Pv[f.loc].cy - Pp.cy);
                if (d < bd && (f.loc == p.id || Fleets.seaPath(state, f, p.id) != null)) { bd = d; best = f; }
            }
            if (best == null) continue;
            var task = new FleetTask { type = "blockade", target = p.id };
            if (best.loc == p.id) { best.task = task; History.bump(state, "naval.blockadeOrders"); }
            else if (Fleets.orderSail(state, best, p.id, task).ok) History.bump(state, "naval.blockadeOrders");
        }
    }
}
