namespace Imperium.Sim;

/// <summary>diplomacy/wars.js: declaration, calls to arms, war score, exhaustion, peace, province transfer, elimination.</summary>
public static partial class Wars
{
    public static readonly OMap<(string name, string desc)> WAR_GOALS = new()
    {
        ["conquest"] = ("Conquest", "Seize the target's provinces."), ["subjugation"] = ("Subjugation", "Force the target to become a vassal."),
        ["independence"] = ("Independence", "Throw off an overlord's rule."), ["coalition"] = ("Coalition War", "Cut a dominant power down to size."),
        ["civil_war"] = ("Civil War", "Rebels fight for the throne or secession."), ["humiliation"] = ("Humiliation", "Extract tribute and prestige."),
    };
    public static bool inWar(War w, int kid) => w.att.Contains(kid) || w.def.Contains(kid);
    /// <summary>Is the realm in any active war (the many inline `state.wars.some(...)` checks).</summary>
    public static bool atWar(World state, int kid) { foreach (var w in activeWars(state)) if (inWar(w, kid)) return true; return false; }
    public static bool isAtWar(World state, int a, int b)
    {
        foreach (var w in activeWars(state)) if ((w.att.Contains(a) && w.def.Contains(b)) || (w.def.Contains(a) && w.att.Contains(b))) return true;
        return false;
    }
    // 2.0 speed: the active wars in list order. state.wars only grows (Add) and a war only stops being active in endWar,
    // so (list identity, count, ended) says when to rebuild. Callers must not modify the returned list.
    sealed class ActiveWars { public List<War> list; public int count, ended; public List<War> active = new(); }
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<World, ActiveWars> activeCache = new();
    static int warsEnded;
    public static List<War> activeWars(World state)
    {
        if (activeCache.TryGetValue(state, out var c) && ReferenceEquals(c.list, state.wars) && c.ended == warsEnded)
        {
            if (c.count == state.wars.Count) return c.active;
            if (c.count < state.wars.Count) { for (int i = c.count; i < state.wars.Count; i++) if (state.wars[i].active) c.active.Add(state.wars[i]); c.count = state.wars.Count; return c.active; }
        }
        c = new ActiveWars { list = state.wars, count = state.wars.Count, ended = warsEnded };
        foreach (var w in state.wars) if (w.active) c.active.Add(w);
        activeCache.AddOrUpdate(state, c);
        return c.active;
    }
    public static List<War> warsOf(World state, int kid) { var r = new List<War>(); foreach (var w in activeWars(state)) if (inWar(w, kid)) r.Add(w); return r; }
    public static List<int> enemiesOf(World state, int kid)
    {
        var s = new List<int>(); foreach (var w in warsOf(state, kid)) foreach (var e in (w.att.Contains(kid) ? w.def : w.att)) if (!s.Contains(e)) s.Add(e);
        return s;
    }
    public static string sideOf(War w, int? kid) => kid is int k ? (w.att.Contains(k) ? "att" : w.def.Contains(k) ? "def" : null) : null;
    public static List<int> sideList(War w, string side) => side == "att" ? w.att : w.def;
    public static int leaderOf(War w, string side) => side == "att" ? w.attLeader : w.defLeader;

    public sealed class WarRes : Res { public War war; public bool independence; public List<Treaty> breaks; public string desc; }
    static readonly string[] BREAK_TYPES = { "alliance", "nap", "truce", "marriage", "defensive_pact", "military_access", "guarantee" };
    public static WarRes canDeclareWar(World state, int a, int b)
    {
        var A = state.K(a); var B = state.K(b);
        if (A == null || !A.alive || B == null || !B.alive || a == b) return new WarRes { ok = false, reason = "Invalid target." };
        if (isAtWar(state, a, b)) return new WarRes { ok = false, reason = "Already at war." };
        if (Treaties.overlordOf(state, a) == b) return new WarRes { ok = false, reason = "Use a war of independence against your overlord.", independence = true };
        if (Treaties.overlordOf(state, a) != null) return new WarRes { ok = false, reason = "Vassals cannot declare their own wars." };
        if (Treaties.overlordOf(state, b) == a) return new WarRes { ok = false, reason = "They are your vassal." };
        var holder = GreatPowers.sphereHolder(state, b);
        if (holder != null && holder != a && CasusBelli.bestCasusBelli(state, a, b).type == "none") return new WarRes { ok = false, reason = $"In {state.kingdoms[holder.Value].name}'s sphere of influence: needs a casus belli." };
        var breaks = Treaties.treatiesOf(state, a).Where(t => (t.a == b || t.b == b) && BREAK_TYPES.Contains(t.type)).ToList();
        return new WarRes { ok = true, breaks = breaks };
    }
    public sealed class DeclareOpts { public string name; public int? coalition; public List<int> targetProvinces; public WarsCb cb; }
    public static WarRes declareWar(World state, int a, int b, string goal = "conquest", DeclareOpts opts = null)
    {
        opts ??= new DeclareOpts();
        var c = canDeclareWar(state, a, b);
        if (!c.ok && !(goal == "independence" && c.independence)) return c;
        var A = state.kingdoms[a]; var B = state.kingdoms[b];
        foreach (var t in c.breaks ?? new List<Treaty>()) Treaties.breakTreaty(state, t, a, "by declaring war");
        Treaties.removeAllBetween(state, a, b, new[] { "trade", "military_access" });
        var w = new War { id = state.nextId++, name = opts.name ?? $"{A.@short}–{B.@short} War", att = new List<int> { a }, def = new List<int> { b }, attLeader = a, defLeader = b, goal = goal, start = state.day, active = true, score = 0, battles = new List<int>(), points = NumMap.Of(("att", 0), ("def", 0)), casualties = NumMap.Of(("att", 0), ("def", 0)), coalition = opts.coalition, targetProvinces = opts.targetProvinces ?? new List<int>() };
        state.wars.Add(w);
        Relations.remember(state, b, a, "declared_war");
        foreach (var k in state.kingdoms) if (k.alive && k.id != a && k.id != b && Relations.opinion(state, k.id, b) > 30) Relations.remember(state, k.id, a, "attacked_friend", 0.5);
        A.wars++; B.wars++;
        A.prestige -= goal == "conquest" ? 2 : 0;
        if (goal != "civil_war" && goal != "independence")
        {
            var cb = opts.cb ?? (goal == "coalition" ? new WarsCb { type = "coalition", provinces = new List<int>() } : CasusBelli.bestCasusBelli(state, a, b, goal));
            CasusBelli.applyDeclarationCosts(state, w, a, b, cb);
            var sh = GreatPowers.sphereHolder(state, b); if (sh != null && sh != a) { w.sphere = sh; Standing.addThreat(state, A, GREAT_POWER.actions["sphere"].attackThreat ?? 0, "attacked a Great Power's sphere"); }
        }
        History.chronicle(state, "war", $"{A.name} declared war on {B.name} ({(WAR_GOALS.ContainsKey(goal) ? WAR_GOALS[goal].name : goal)}).", new[] { a, b }, 3, NumMap.Of(("war", w.id)));
        if (goal != "civil_war" && goal != "independence")
        {
            FedRules.commonDefence(state, w, b);
            foreach (var d in Treaties.defendersOf(state, b)) if (d != a) callToArms(state, w, d, "def", b);
            foreach (var co in Live(state.coalitions)) if (co.target == a && co.members.Contains(b)) foreach (var m in Live(co.members)) if (m != b) callToArms(state, w, m, "def", b);
            foreach (var t in Live(state.treaties)) if (t.type == "vassal") { if (t.a == a && Subjects.vassalJoins(state, t, true)) joinWar(state, w, t.b, "att"); else if (t.a == b && Subjects.vassalJoins(state, t, false)) joinWar(state, w, t.b, "def"); }
            foreach (var al in Treaties.alliesOf(state, a)) if (al != b) callToArms(state, w, al, "att", a);
            if (w.cb?.type == "none") foreach (var d in Treaties.defendersOf(state, b)) if (d != a && !w.def.Contains(d) && !w.att.Contains(d) && !state.kingdoms[d].isPlayer) joinWar(state, w, d, "def");
        }
        else if (goal == "independence")
        {
            foreach (var g in state.treaties.Where(t => t.type == "guarantee" && t.b == a).ToList()) callToArms(state, w, g.a, "att", a);
        }
        return new WarRes { ok = true, war = w };
    }
    public static void callToArms(World state, War w, int kid, string side, int caller)
    {
        var K = state.K(kid); if (K == null || !K.alive || w.att.Contains(kid) || w.def.Contains(kid)) return;
        var enemies = side == "att" ? w.def : w.att;
        if (enemies.Contains(kid)) return;
        if (K.isPlayer) { state.pending.Add(new PendingItem { id = state.nextId++, type = "call_to_arms", war = w.id, side = side, from = caller, day = state.day }); return; }
        int enemyLeader = side == "att" ? w.defLeader : w.attLeader;
        bool join = AiAnswers.answerCall(state, K, caller, enemyLeader, warsOf(state, kid).Count);
        bool obligated = Treaties.findTreaty(state, "alliance", kid, caller) != null || Treaties.findTreaty(state, "defensive_pact", kid, caller) != null || Treaties.overlordOf(state, kid) == caller || Treaties.findTreaty(state, "guarantee", kid, caller) != null;
        if (join || Treaties.overlordOf(state, kid) == caller) { joinWar(state, w, kid, side); Relations.remember(state, caller, kid, "helped_in_war", 0.5); }
        else if (obligated)
        {
            Relations.remember(state, caller, kid, "refused_call");
            var t = Treaties.findTreaty(state, "alliance", kid, caller) ?? Treaties.findTreaty(state, "defensive_pact", kid, caller);
            if (t != null) { Treaties.removeTreaty(state, t); History.chronicle(state, "treaty", $"{K.name} refused the call to arms of {state.kingdoms[caller].name}; their pact is void.", new[] { kid, caller }, 2); }
            Standing.addHonor(state, K, HONOR["refuseCall"], "refused a call to arms");
        }
    }
    public static void joinWar(World state, War w, int kid, string side, bool obligated = true)
    {
        if (w.att.Contains(kid) || w.def.Contains(kid)) return;
        var other = side == "att" ? w.def : w.att;
        foreach (var o in Live(other))
        {
            var t = Treaties.findTreaty(state, "alliance", kid, o) ?? Treaties.findTreaty(state, "nap", kid, o) ?? Treaties.findTreaty(state, "truce", kid, o);
            if (t == null) continue;
            if (obligated) { Treaties.removeTreaty(state, t); Relations.remember(state, o, kid, "broke_treaty", 0.3); History.chronicle(state, "treaty", $"{state.kingdoms[kid].name} let its {TREATY_TYPES[t.type].name.ToLowerInvariant()} with {state.kingdoms[o].name} lapse to honour an obligation.", new[] { kid, o }, 1); }
            else Treaties.breakTreaty(state, t, kid, "by joining a war against them");
        }
        sideList(w, side).Add(kid);
        state.kingdoms[kid].wars++;
        History.chronicle(state, "war_join", $"{state.kingdoms[kid].name} joined the {w.name} on the {(side == "att" ? "attacking" : "defending")} side.", new[] { kid }, 2);
    }
    public static void leaveWar(World state, War w, int kid)
    {
        w.att = w.att.Where(x => x != kid).ToList(); w.def = w.def.Where(x => x != kid).ToList();
        foreach (var p in state.provinces)
        {
            if (p.owner == kid && p.controller != kid && p.controller is int c1 && (w.att.Contains(c1) || w.def.Contains(c1))) p.controller = kid;
            if (p.controller == kid && p.owner != kid && p.owner is int o1 && (w.att.Contains(o1) || w.def.Contains(o1))) p.controller = p.owner;
        }
        if (w.att.Count == 0 || w.def.Count == 0) endWar(state, w);
    }
    public static WarRes canSeparatePeace(World state, War w, int kid)
    {
        if (!w.active) return new WarRes { ok = false, reason = "The war is over." };
        string side = w.att.Contains(kid) ? "att" : w.def.Contains(kid) ? "def" : null;
        if (side == null) return new WarRes { ok = false, reason = "Not in this war." };
        if (leaderOf(w, side) == kid) return new WarRes { ok = false, reason = "The war leader makes peace for the whole side." };
        return new WarRes { ok = true, desc = side };
    }
    public static WarRes separatePeace(World state, War w, int kid)
    {
        var c = canSeparatePeace(state, w, kid); if (!c.ok) return c;
        string side = c.desc;
        var allies = sideList(w, side).Where(x => x != kid).ToList(); var enemies = sideList(w, side == "att" ? "def" : "att").ToList();
        leaveWar(state, w, kid);
        foreach (var a in allies) if (state.K(a)?.alive == true) Relations.remember(state, a, kid, "separate_peace");
        foreach (var e in enemies) if (state.K(e)?.alive == true) Treaties.addTreaty(state, "truce", kid, e, years: 3);
        var ks = new List<int> { kid }; ks.AddRange(allies.Take(2));
        History.chronicle(state, "peace", $"{state.kingdoms[kid].name} made a separate peace and left the {w.name}.", ks, 2);
        return new WarRes { ok = true };
    }
    public static double computeWarScore(World state, War w)
    {
        (double tot, double occ) val(List<int> side)
        {
            double tot = 0, occ = 0;
            foreach (var k in side) foreach (var pid in state.kingdoms[k].provinces)
            {
                var p = state.provinces[pid];
                double v = NewGame.provinceValue(p) * (state.kingdoms[k].capital == pid ? 2 : 1);
                tot += v;
                if (p.controller != p.owner) occ += v;
            }
            return (tot, occ);
        }
        var A = val(w.att); var D = val(w.def);
        double occScore = (D.occ / Math.Max(1, D.tot)) * 80 - (A.occ / Math.Max(1, A.tot)) * 80;
        double pts = w.points["att"] - w.points["def"]; double totalPts = w.points["att"] + w.points["def"];
        double battleScore = totalPts > 0 ? (pts / totalPts) * 30 * Math.Min(1, totalPts / 20) : 0;
        // 2.0.4 (Rajko): blockades are worth a token amount, the share of the enemy side's ports blockaded x 5 (at most 5 each way)
        double blk(List<int> side, List<int> enemy)
        {
            var bl = Blockade.map(state); double n = 0, b = 0;
            foreach (var k in side) foreach (var pid in state.kingdoms[k].provinces)
            {
                var p = state.provinces[pid]; if (!p.coastal) continue;
                n++; if (bl.TryGetValue(pid, out var by) && enemy.Contains(by)) b++;
            }
            return n > 0 ? b / n : 0;
        }
        double blockScore = (blk(w.def, w.att) - blk(w.att, w.def)) * Blockade.WAR_SCORE;
        double years = (state.day - w.start) / DPY;
        double tick = occScore + battleScore + blockScore < 10 ? -Math.Min(20, years * 6) : 0;
        double sc = occScore + battleScore + blockScore + tick;
        if (sc > 0 && Rivals.rivalOf(state, w.attLeader) == w.defLeader) sc *= RIVAL["warScore"];
        else if (sc < 0 && Rivals.rivalOf(state, w.defLeader) == w.attLeader) sc *= RIVAL["warScore"];
        w.score = Round(Clamp(sc, -100, 100));
        return w.score;
    }
    public static void warTick(World state)
    {
        foreach (var w in Live(state.wars))
        {
            if (!w.active) continue;
            w.att = w.att.Where(k => state.kingdoms[k].alive).ToList(); w.def = w.def.Where(k => state.kingdoms[k].alive).ToList();
            if (w.att.Count == 0 || w.def.Count == 0) { endWar(state, w); continue; }
            if (state.day % 10 == 0) computeWarScore(state, w);
            var all = new List<int>(w.att); all.AddRange(w.def);
            foreach (var kid in all)
            {
                var K = state.kingdoms[kid];
                double hw = holyMult(state, kid);
                double occ = 0; foreach (var pid in K.provinces) if (state.provinces[pid].controller != kid) occ++;
                K.warExhaustion = Clamp(K.warExhaustion + (0.012 + occ / Math.Max(1, K.provinces.Count) * 0.06 + (K.foodShortageDays > 0 ? 0.02 : 0)) * hw, 0, 100);
            }
        }
    }
    public static void addCasualtyExhaustion(World state, int? kid, double lost)
    {
        var K = state.K(kid); if (K == null || kid < 0) return;
        double pop = Math.Max(1, Or(K.stats?.pop ?? 0, 1));
        K.warExhaustion = Clamp(K.warExhaustion + (lost / pop) * 250 * holyMult(state, kid.Value), 0, 100);
    }
    static double holyMult(World state, int kid) { foreach (var w in state.wars) if (w.active && w.holy && inWar(w, kid)) return FAITH.holyWarExhaustion; return 1; }

    public static double peaceCost(World state, War w, PeaceTerms terms) => PeaceTable.termsCost(state, w, terms);
    public static double evaluatePeace(World state, War w, int judge, PeaceTerms terms)
    {
        var side = sideOf(w, judge); if (side == null) return -999;
        var K = state.kingdoms[judge];
        if (K?.mind != null && (!K.isPlayer || K.autoManage)) { var j = AiAnswers.judgePeace(state, w, judge, terms); if (j != null) return j.Value; }
        double myScore = side == "att" ? w.score : -w.score;
        bool loserIsMe = terms.winner != null && terms.winner != side;
        double cost = peaceCost(state, w, terms);
        double ex = K.warExhaustion;
        double years = (state.day - w.start) / DPY;
        if (PeaceTable.isWhite(terms)) return -myScore * 1.2 + ex * 0.8 + years * 4 - 10 + (K.stability < 30 ? 15 : 0);
        if (loserIsMe) return -myScore - cost + ex * 0.9 + years * 3 + (K.stability < 30 ? 15 : 0) + 5;
        return myScore + cost * 0.5 - 10 + ex * 0.3;
    }
    public sealed class PeaceCtx { public string winnerSide; public List<int> winners, losers; public int wl, ll; public Kingdom WL, LL; }
    public static WarRes makePeace(World state, War w, PeaceTerms terms)
    {
        string winnerSide = terms.winner ?? (w.score >= 0 ? "att" : "def");
        var winners = sideList(w, winnerSide); var losers = sideList(w, winnerSide == "att" ? "def" : "att");
        int wl = winnerSide == "att" ? w.attLeader : w.defLeader, ll = winnerSide == "att" ? w.defLeader : w.attLeader;
        var WL = state.kingdoms[wl]; var LL = state.kingdoms[ll];
        var clauses = PeaceTable.clausesOf(terms);
        terms = terms.Copy(); terms.winner = winnerSide; terms.clauses = clauses;
        string desc = clauses.Count > 0 ? PeaceTable.describeClauses(state, terms) : "white peace";
        PeaceApply.applyClauses(state, w, clauses, new PeaceCtx { winnerSide = winnerSide, winners = winners, losers = losers, wl = wl, ll = ll, WL = WL, LL = LL });
        if (w.goal == "civil_war" && winnerSide == "def" && clauses.All(c => c.type == "cede"))
        {
            var rebel = state.K(w.attLeader);
            if (rebel != null && rebel.rebelOf == w.defLeader && state.K(w.defLeader)?.alive == true) foreach (var pid in rebel.provinces.ToList()) transferProvince(state, state.provinces[pid], w.defLeader, "reconquest");
        }
        if (w.holy) foreach (var a in winners) { var K = state.kingdoms[a]; K.piety = Or(K.piety, 0) + FAITH.holyWarWinPiety; K.modsDirty = true; }
        foreach (var a in winners) Houses.legitimacyEvent(state, state.kingdoms[a], w.holy ? LEGIT["holyWarWin"] : LEGIT["warWin"], "victory in war");
        foreach (var a in winners) { state.kingdoms[a].prestige += 5; foreach (var b in losers) Relations.remember(state, b, a, "peace_made"); }
        foreach (var b in losers) { state.kingdoms[b].prestige -= 5; Houses.legitimacyEvent(state, state.kingdoms[b], LEGIT["warLoss"], "defeat in war"); }
        Treaties.addTreaty(state, "truce", wl, ll, years: 5);
        foreach (var a in winners) foreach (var b in losers) if (!(a == wl && b == ll)) Treaties.addTreaty(state, "truce", a, b, years: 3);
        CasusBelli.applyPeaceStanding(state, w, terms, winnerSide);
        var rt = terms.Copy(); rt.clauses = clauses.Select(c => c.Copy()).ToList();
        w.result = new WarsResult { winner = winnerSide, terms = rt, desc = desc };
        if (state.stats != null)
        {
            var st = state.stats.peace ??= new StatsPeace { n = 0, multi = 0, clauses = new NumMap() };
            st.n++; if (clauses.Count >= 2) st.multi++; foreach (var c in clauses) st.clauses[c.type] = Or(st.clauses[c.type], 0) + 1;
        }
        var ks = new List<int>(winners); ks.AddRange(losers);
        History.chronicle(state, "peace", $"The {w.name} ended: {desc}.", ks, 3, NumMap.Of(("war", w.id)));
        endWar(state, w);
        return new WarRes { ok = true, desc = desc };
    }
    public static void endWar(World state, War w)
    {
        HomeWaters.settleWar(state, w); // 2.0.5: a border-dispute war settles the disputed waters
        CityStates.onWarEnded(state, w); // 2.1: a city state that still stands gets a 10-year truce with its attacker
        if (!w.active) return;
        w.active = false; w.end = state.day; warsEnded++;
        AiAnswers.warEnded(state, w, w.result?.terms ?? new PeaceTerms { type = "end" }, w.result?.winner);
        var all = new List<int>(w.att); all.AddRange(w.def);
        foreach (var kid in all) { var k = state.K(kid); if (k != null) k.lastPeace = state.day; }
        foreach (var p in state.provinces)
            if (p.owner is int o && p.controller != p.owner && all.Contains(o) && p.controller is int c && all.Contains(c))
                if (!isAtWar(state, o, c)) { p.controller = p.owner; p.occupiedSince = null; }
        foreach (var a in state.armies.ValuesFast()) if (a.task != null && a.task.war == w.id) a.task = null;
        foreach (var p in state.provinces) if (p.siege != null && !isAtWar(state, p.siege.by, p.owner ?? -2) && p.owner != null) p.siege = null;
    }
    static readonly string[] LOSS_HOW = { "conquest", "treaty", "rebellion" };
    public static void transferProvince(World state, Province p, int? newOwner, string how = "conquest")
    {
        int? old = p.owner;
        if (old == newOwner) { p.controller = newOwner; return; }
        if (newOwner != null && state.K(newOwner)?.alive != true) return;
        if (old != null)
        {
            var O = state.kingdoms[old.Value];
            O.provinces = O.provinces.Where(x => x != p.id).ToList();
            if (p.governor != null && state.chars[p.governor.Value] != null) state.chars[p.governor.Value].post = null;
            p.governor = null;
            if (O.capital == p.id) relocateCapital(state, O);
        }
        if (old != null) state.kingdoms[old.Value].modsDirty = true;
        if (newOwner != null) state.kingdoms[newOwner.Value].modsDirty = true;
        if (old != null && (how == "conquest" || how == "treaty")) Subjects.sackVault(state, p, newOwner);
        if (old != null && newOwner != null && LOSS_HOW.Contains(how)) { p.lostBy = NumMap.Of(("kid", old.Value), ("day", state.day)); AiMemory.rememberLoss(state, old.Value, p.id); }
        p.owner = newOwner; p.controller = newOwner; p.occupiedSince = null; p.siege = null; p.queue = new List<ProvincesQueue>(); p.recruitQueue = new List<ProvincesRecruitQueue>();
        double movedCoin = Coin.moveProvinceCoin(state, p, state.K(old), state.K(newOwner));
        p.baron = null; p.direct = false; p.purse = 0; p.focusSetByAi = false; p.annexedDay = how == "annexation" ? state.day : null;
        if (newOwner != null)
        {
            var N = state.kingdoms[newOwner.Value];
            if (!N.provinces.Contains(p.id)) N.provinces.Add(p.id);
            bool back = old != null && p.rebelHeld != null && p.rebelHeld.Has("kid") && p.rebelHeld["kid"] == newOwner && state.K(old)?.rebelOf == newOwner;
            double? prevConq = back ? p.rebelHeld["conq"] : null;
            if (how == "rebellion" && old != null) p.rebelHeld = NumMap.Of(("kid", old.Value), ("conq", p.conqueredDayOr(-9999)));
            else if (!back) p.rebelHeld = null;
            p.type = "core"; p.conqueredDay = back ? prevConq.Value : p.coreOf.Contains(newOwner.Value) ? -9999 : state.day;
            if (back) { p.unrest = Math.Min(Or(p.unrest, 0), 40); p.rebelHeld = null; }
            if ((how == "conquest" || how == "treaty" || how == "reconquest") && !back) p.happiness = Math.Min(p.happiness, 45);
            N.knownKingdoms ??= new IdMap<bool>();
        }
        if (how == "conquest" && old != null && newOwner != null)
        {
            var O = state.kingdoms[old.Value]; var N = state.kingdoms[newOwner.Value];
            double mult = N.personality == "conqueror" && !N.isPlayer ? 1.5 : 1;
            double share = O.res["gold"] > 0 ? O.res["gold"] * 0.1 / Math.Max(1, O.provinces.Count + 1) : 0;
            double gold = Round((p.pop * 0.25 + share) * mult);
            if (gold > 0)
            {
                Coin.book(state, N, gold); if (share > 0) Coin.book(state, O, -share); Coin.toPeople(state, N, -Math.Min(gold - share, movedCoin));
                if (gold - share > movedCoin) Coin.coinWorld(state).created += gold - share - movedCoin;
                N.lastLoot = NumMap.Of(("pid", p.id), ("gold", gold), ("day", state.day));
            }
        }
        if (old != null && state.kingdoms[old.Value].provinces.Count == 0) eliminate(state, state.kingdoms[old.Value], newOwner);
    }
    public static void relocateCapital(World state, Kingdom K)
    {
        var cands = K.provinces.Select(id => state.provinces[id]).Where(p => p.controller == K.id).ToList();
        var pool = cands.Count > 0 ? cands : K.provinces.Select(id => state.provinces[id]).ToList();
        if (pool.Count == 0) return;
        pool = pool.OrderByDescending(p => p.pop).ToList(); // stable, as Array.prototype.sort
        K.capital = pool[0].id; K.capitalLost = true;
        Houses.legitimacyEvent(state, K, LEGIT["capitalLost"], "the capital was lost"); K.stability = Math.Max(0, K.stability - 10);
        History.chronicle(state, "capital", $"{K.name} moved its capital to {pool[0].name}.", new[] { K.id }, 2);
    }
    public static void eliminate(World state, Kingdom K, int? by)
    {
        if (!K.alive) return;
        Coin.dissolveCoin(state, K, by);
        K.alive = false; K.fallen = state.day;
        foreach (var w in Live(state.wars)) if (w.active && inWar(w, K.id)) leaveWar(state, w, K.id);
        state.treaties = state.treaties.Where(t => t.a != K.id && t.b != K.id).ToList();
        foreach (var f in state.federations) f.members = f.members.Where(m => m != K.id).ToList();
        foreach (var f in state.federations) if (f.members.Count < 2) Coin.vaultDissolved(state, f);
        foreach (var f in state.federations) if (f.members.Count < 2) Subjects.disbandFedArmy(state, f);
        state.federations = state.federations.Where(f => f.members.Count >= 2).ToList();
        foreach (var c in state.coalitions) c.members = c.members.Where(m => m != K.id).ToList();
        state.coalitions = state.coalitions.Where(c => c.target != K.id && c.members.Count >= 2).ToList();
        foreach (var id in state.armies.Keys()) if (state.armies[id].owner == K.id) state.armies.Remove(id);
        foreach (var c in state.chars.ValuesFast()) if (c.alive && c.kingdomId == K.id) { c.kingdomId = by; c.post = null; c.exiled = K.id; }
        var ks = new List<int> { K.id }; if (by != null) ks.Add(by.Value);
        History.chronicle(state, "fall", $"{K.name} has fallen{(by != null && state.K(by) != null ? " to " + state.kingdoms[by.Value].name : "")}.", ks, 3);
    }
}
