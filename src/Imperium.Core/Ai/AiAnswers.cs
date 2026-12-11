// ai/answers.js: decisions an AI realm takes on the spot when another realm or the world asks something of it
// (calls to arms, proposals, peace terms, Great Power demands, prisoners, house demands, events, vassal types).
namespace Imperium.Sim;

public static partial class AiAnswers
{
    static Ledger L0(World state, Kingdom k) => Ai.ledger(state, k, k.mind, k.mind.knobs);
    static bool In(List<int> l, int? x) => x is int v && l.Contains(v);

    /// <summary>Call to arms. Obligated (ally, pact, overlord, guarantee): join unless the home front is breaking. Otherwise, worth.</summary>
    public static bool answerCall(World state, Kingdom K, int caller, int? enemyLeader, int wars)
    {
        if (K.mind == null) return Relations.opinion(state, K.id, caller) > 20;
        bool obligated = Treaties.alliesOf(state, K.id).Contains(caller) || Treaties.findTreaty(state, "defensive_pact", K.id, caller) != null
            || Treaties.overlordOf(state, K.id) == caller || Treaties.findTreaty(state, "guarantee", K.id, caller) != null;
        if (enemyLeader is int el && !Ai.mayTurnOn(state, K, el) && !obligated) return false;
        if (obligated) return !(K.mind.guardBreached && wars >= 1) && !(wars >= 2 && K.warExhaustion > 60);
        var L = L0(state, K);
        double p = Ai.odds(Actions.blocPower(state, caller) / Math.Max(1, enemyLeader is int e ? Actions.blocPower(state, e) : 0));
        double worth = p * L.inc * 3 + Math.Max(0, Relations.opinion(state, K.id, caller)) * L.inc * 0.05 - (1 - p) * L.inc * 4 - wars * L.inc * 3;
        return worth > 0;
    }

    /// <summary>Prisoners after a won battle: release, press them into our ranks, or put them to the sword.</summary>
    public static Prisoners.Choice prisonerChoice(World state, Kingdom k, ReportsPrisoners pr)
    {
        if (k.mind == null) return new Prisoners.Choice { soldiers = "release", general = "ransom" };
        var L = L0(state, k); var m = k.mind;
        double n = pr.total;
        bool stillFoe = false;
        foreach (var w in Wars.warsOf(state, k.id)) { var a = Wars.sideOf(w, k.id); var b = Wars.sideOf(w, pr.from); if (a != null && b != null && a != b) { stillFoe = true; break; } }
        double sw = Or(m.soldierWorth, 30);
        double release = HONOR["releasePrisoners"] * L.honour - (stillFoe ? n * sw * 0.4 : 0);
        double recruit = n * 0.3 * sw * (m.armyGap > 0 || m.atWar ? 1 : 0.3) - (stillFoe ? n * 0.7 * sw * 0.4 : 0);
        double execute = HONOR["executePrisoners"] * L.honour;
        // stable sort descending, first wins: the earliest of the maxima
        string best = "release"; double bv = release;
        if (recruit > bv) { best = "recruit"; bv = recruit; }
        double ex = execute + (stillFoe ? n * sw * 0.4 : 0);
        if (ex > bv) { best = "execute"; }
        string general = pr.general == null ? null : (stillFoe && (state.chars[pr.general.Value]?.skills?["martial"] ?? 0) >= 7 ? "hostage" : "ransom");
        return new Prisoners.Choice { soldiers = best, general = general };
    }

    /// <summary>The receiver's interest in a proposal, in acceptance points.</summary>
    public static double judgeProposal(World state, Kingdom T, Kingdom F, string type, ProposalData data)
    { using var __prof = Imperium.Core.Prof.S("judgeProposal");
        if (T.mind == null) return 0;
        data ??= new ProposalData();
        var L = L0(state, T);
        var D = Ai.dangerOf(state, T, L); double d0 = D.Eval(0);
        double fp = Actions.militaryPower(state, F.id);
        double w = 0;
        if (type == "alliance") w = d0 - D.Eval(fp * 0.6, F.id) - (Wars.warsOf(state, F.id).Count > 0 ? L.inc * 3 : 0) - Ai.conquestOption(state, T, F.id, L);
        else if (type == "defensive_pact") w = d0 - D.Eval(fp * 0.4, F.id) - Ai.conquestOption(state, T, F.id, L);
        else if (type == "nap") w = (d0 - D.Eval(0, F.id)) - Ai.conquestOption(state, T, F.id, L);
        else if (type == "trade") w = L.inc * 0.5;
        else if (type == "marriage") w = L.inc * 0.3 + (d0 - D.Eval(fp * 0.1, F.id)) - Ai.conquestOption(state, T, F.id, L);
        else if (type == "federation") w = d0 - D.Eval(fp * 0.3, F.id);
        else if (type == "coalition") { var X = data.target; w = X != null ? d0 - D.Eval(0, X) - L.inc : 0; }
        else if (type == "vassalize" || type == "tribute")
        {
            double p = Ai.odds(Actions.blocPower(state, F.id) / Math.Max(1, Actions.blocPower(state, T.id)));
            double ys = 0; foreach (var pid in T.provinces.Take(2)) { var pp = state.provinces[pid]; ys += pp.stats != null ? Ai.provinceYield(state, T, pp) : 0; }
            double war = p * (L.inc * 6 + ys * L.A * 0.6);
            double price = type == "vassalize" ? L.inc * VASSAL_TYPES["feudal"].rate * L.A + L.inc * 4 : Or(data.gold ?? 0, L.inc * 0.1) * 60;
            w = war * 0.5 - price;
        }
        return Clamp(w / Math.Max(1, L.inc) * 2, -30, 30);
    }

    /// <summary>Peace terms, as the AI judge sees them: accepting against fighting on (positive accepts).</summary>
    public static double? judgePeace(World state, War w, int judge, PeaceTerms terms)
    {
        var K = state.K(judge); if (K?.mind == null) return null;
        var L = L0(state, K);
        var side = Wars.sideOf(w, judge); if (side == null) return -999;
        var other = side == "att" ? "def" : "att";
        double myScore = side == "att" ? w.score : -w.score;
        double mine = 0, theirs = 0;
        foreach (var kid in w.Side(side)) mine += Actions.militaryPower(state, kid);
        foreach (var kid in w.Side(other)) theirs += Actions.militaryPower(state, kid);
        double p = Clamp(Ai.odds(mine / Math.Max(1, theirs)) * 0.6 + (0.5 + myScore / 200) * 0.4, 0.02, 0.98);
        double pv(IEnumerable<int> pids) => Ai.landWorth(state, K, L, pids);
        var enemyLeader = state.K(other == "att" ? w.attLeader : w.defLeader);
        var otherSide = w.Side(other); var mySide = w.Side(side);
        var mineHeld = K.provinces.Where(pid => In(otherSide, state.provinces[pid].controller)).ToList();
        var theirsHeld = (enemyLeader?.provinces ?? new List<int>()).Where(pid => In(mySide, state.provinces[pid].controller)).ToList();
        double month = (K.stats?.armyUpkeep?["gold"] ?? 0) * 30 * 0.5 + (K.mind.guardBreached ? L.inc * 2 : 0) + K.warExhaustion * L.inc * 0.01;
        var aim = w.aiAim?.Get(judge);
        var aimLeft = (aim?.provinces ?? new List<int>()).Where(pid => { var q = state.provinces[pid]; return q != null && q.owner != null && q.owner != judge && !theirsHeld.Contains(pid); }).ToList();
        double M = Or(aim?.months ?? 0, 14), gone = (state.day - w.start) / 30;
        double young = Clamp(1 - (gone - M) / (0.5 * M), 0, 1);
        double fightOn = p * (pv(theirsHeld.Take(2)) + pv(aimLeft.Take(2)) * young) - (1 - p) * pv(mineHeld.Take(2)) - month * 6;
        bool iWin = terms.winner == side;
        double accept = 0;
        foreach (var c in PeaceTable.clausesOf(terms)) accept += Ai.clauseWorth(state, K, L, w, c, iWin);
        double margin = (K.mind.knobs.Get("peaceMargin", 0.5)) * L.inc * 0.5;
        if (EventFix.promised(state, K)) margin += L.inc * 2; // 2.2: the crown promised its people peace
        return (accept - fightOn + margin) / Math.Max(1, L.inc) * 10;
    }

    /// <summary>A Great Power's demand (tribute or enforced peace).</summary>
    public static double? judgeDemand(World state, int kid, int target, string kind, ProposalData data)
    {
        var T = state.K(target); if (T?.mind == null) return null;
        var L = L0(state, T);
        double p = Ai.odds(Actions.blocPower(state, kid) / Math.Max(1, Actions.blocPower(state, target)));
        double warRisk = 0.35 * p * (L.inc * 6 + L.inc * 0.5 * L.A * 0.3);
        if (kind == "gp_tribute") return (warRisk - L.inc * Or(data?.rate ?? 0, 0.05) * 60) / Math.Max(1, L.inc) * 10;
        if (kind == "gp_enforce_peace")
        {
            var w = state.wars.FirstOrDefault(x => x.id == data?.war); if (w == null) return -999;
            var s = judgePeace(state, w, target, new PeaceTerms { type = "white" });
            return (s ?? 0) + warRisk / Math.Max(1, L.inc) * 5;
        }
        return 0;
    }

    /// <summary>House demands (houses.js).</summary>
    public static bool houseDemand(World state, Kingdom k, House h, HouseDemand d) => k.mind != null ? Ai.answerHouseDemand(state, k, h, d, L0(state, k)) : true;

    /// <summary>Events: each option is tagged with what it serves; the realm prices those needs from its own situation.</summary>
    public static int eventChoice(World state, Kingdom k, Events.EventDef ev, QueuedEvent data)
    {
        var m = k.mind;
        Ledger L = m != null ? L0(state, k) : null;
        var need = new Dictionary<string, double>
        {
            ["economy"] = L != null ? Math.Max(0.5, L.gp) : 1, ["trade"] = L != null ? Math.Max(0.5, L.gp) * 0.8 : 1,
            ["military"] = m != null && (m.atWar || m.plan?.type == "prepare") ? 1.6 : 0.6,
            ["defense"] = m != null && (m.guardBreached || m.danger > (L?.inc ?? 0) * 6) ? 1.6 : 0.8,
            ["aggression"] = m != null ? 0.5 + Ai.P(m.pers, "aggression") * 0.3 : 1, ["diplomacy"] = 0.9, ["research"] = 1, ["espionage"] = 0.6,
        };
        int best = 0; double bs = double.NegativeInfinity;
        for (int i = 0; i < ev.options.Count; i++)
        {
            var o = ev.options[i];
            var cost = o.cost?.Invoke(state, k, data);
            if (!Events.canAfford(k, cost)) continue;
            double s = 0; if (o.ai != null) foreach (var kv in o.ai) s += (need.TryGetValue(kv.Key, out var nv) ? nv : 1) * kv.Value;
            if (cost != null && Or(cost["gold"], 0) != 0 && L != null) s -= cost["gold"] / Math.Max(1, L.inc) * L.gp;
            if (s > bs) { bs = s; best = i; }
        }
        return best;
    }

    /// <summary>Vassal type an AI overlord sets: march on a hostile frontier, else the larger of tribute and levies.</summary>
    public static string vassalType(World state, Kingdom O, Kingdom V)
    {
        bool frontier = V.provinces.Any(pid => state.provinces[pid].neighbors.Any(n => { var q = state.provinces[n.id]; return q.owner != null && q.owner != O.id && q.owner != V.id && Relations.opinion(state, O.id, q.owner.Value) < -20; }));
        if (frontier && !(O.mind?.plan?.type == "prepare")) return "march";
        double vpow = Actions.militaryPower(state, V.id), vinc = (V.stats?.prod?["gold"] ?? 0) * 30;
        double perPower = Or(O.mind?.soldierWorth ?? 0, 30) / 12 / Math.Max(0.5, Actions.militaryPower(state, O.id) / Or(O.stats?.soldiers ?? 0, 1));
        double feudal = vinc * VASSAL_TYPES["feudal"].rate + vpow * VASSAL_TYPES["feudal"].levy * perPower * (O.mind != null && (O.mind.atWar || O.mind.plan?.type == "prepare") ? 1 : 0.3);
        double tributary = vinc * VASSAL_TYPES["tributary"].rate;
        return feudal >= tributary ? "feudal" : "tributary";
    }

    /// <summary>War ended (makePeace): record whether each AI war-maker met its aim, calibrate, watch the land taken.</summary>
    public static void warEnded(World state, War w, PeaceTerms terms, string winnerSide)
    {
        if (w.aiGoal == null) return;
        foreach (var kv in w.aiGoal)
        {
            int kid = kv.Key;
            var k = state.K(kid); if (k?.mind == null || (w._aimDone != null && w._aimDone.Get(kid))) continue;
            (w._aimDone ??= new IdMap<bool>())[kid] = true;
            var side = Wars.sideOf(w, kid);
            var A = w.aiAim?.Get(kid);
            var aim = A?.provinces ?? new List<int>();
            bool owns = aim.Any(pid => state.provinces[pid]?.owner == kid);
            var cl = PeaceTable.clausesOf(terms); var ceded = cl.Where(c => c.type == "cede").Select(c => c.province ?? -1).ToList();
            bool met = terms.type == "end"
                ? owns || !(state.K(side == "att" ? w.defLeader : w.attLeader)?.alive ?? false)
                : side == winnerSide && cl.Count > 0 && (ceded.Count == 0 || aim.Count == 0 || ceded.Any(pid => aim.Contains(pid)) || owns);
            var st = k.mind.stats; if (met) st.aimsMet++; else st.aimsFailed++;
            if (A != null && kv.Value == "conquest")
            {
                int b = (int)Math.Min(9, Math.Floor(A.odds * 10)); st.calib ??= new IdMap<List<double>>();
                var c = st.calib.Get(b); if (c == null) st.calib[b] = c = new List<double> { 0, 0 };
                c[0]++; if (met) c[1]++;
            }
            if (A != null)
            {
                double real = Math.Max(0, Math.Max(k.mind.exWar, k.warExhaustion) - A.ex0);
                st.exCal ??= new List<double> { 0, 0 }; st.exCal[0] += A.ex; st.exCal[1] += real;
            }
            if (side == winnerSide && ceded.Count > 0)
            {
                var LC = state.aiConquests ??= new AiConquests { open = new(), rose = 0, held = 0 };
                LC.open ??= new();
                foreach (var pid in ceded) if (pid >= 0 && state.provinces[pid]?.owner == kid) LC.open.Add(new AiConquest { pid = pid, kid = kid, day = state.day });
            }
            if (k.mind.plan?.type == "war" && k.mind.plan.war == w.id) k.mind.plan = new Plan { type = "develop", target = null, worth = 0, why = "Recover and grow.", since = state.day };
        }
    }
}
