using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;
using static Imperium.Data.C;

namespace Imperium.Client.Screens;

/// <summary>1.4.7 screens/federation.js: vault, cohesion and its drivers, council weights and how members would vote,
/// members, Federation Army, recent decisions. Shows the rules as they are; changes none of them.</summary>
public static class FederationScreen
{
    public static void Register(Dictionary<string, ScreenDef> d) =>
        d["federation"] = new ScreenDef { Title = "Federation", Render = Render, TitleFor = (s, id) => s.federations.FirstOrDefault(f => f.id == id)?.name ?? "Federation" };

    static UNode Section(string title, params object[] kids) => Card(H4(title), kids);
    static string Pct(double x) => Js.Str(Math.Round(x * 100)) + "%";
    static string Sgn(double v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.Abs(v).ToString("F1", System.Globalization.CultureInfo.InvariantCulture);
    static string ShortOf(Kingdom k) => !string.IsNullOrEmpty(k.@short) ? k.@short : k.name;
    static double Sum(IdMap<double> m) { double s = 0; if (m != null) foreach (var kv in m) s += kv.Value; return s; }
    /// <summary>A federation the monthly pass has not set up yet: the rule helpers would fill in its fields, which a screen must not do.</summary>
    static bool Ready(Federation f) => f.cohesion != null && f.vault?.deposits != null && f.contrib != null && f.arrears != null && f.withdrawn != null && f.lastAsk != null && f.loans != null && f.votes != null;

    static UNode Render(World s, UiCtx c, int arg)
    {
        var me = c.Me is int mi && mi >= 0 && mi < s.kingdoms.Count ? s.kingdoms[mi] : null;
        var f = (arg >= 0 ? s.federations.FirstOrDefault(x => x.id == arg) : null) ?? (me != null ? Treaties.federationOf(s, me.id) : null);
        var root = Col();
        if (f == null)
        {
            root.Kids.Add(Card(T("You are not in a federation."), T($"A federation is a permanent league of realms. Found one with an ally, or a realm that thinks +{Js.Str(FED.foundOpinion)} of you and you of them (right-click their land → Diplomacy). Each realm can belong to one; a federation has at most {Js.Str(FedRules.fedMaxMembers(s))} members in this world.", "small muted")));
            root.Kids.Add(Section("Federations of the world", s.federations.Count > 0 ? s.federations.Select(x => { int fid = x.id; return RowBtn(() => c.OpenScreen("federation", fid), T(x.name, "gold"), T($" · {x.members.Count} members · cohesion {Js.Str(Math.Round(x.cohesion ?? FEDERATION.cohesionStart))}", "small muted")); })
                : new[] { T("None yet.", "small muted") }));
            return root;
        }
        if (!Ready(f))
        {
            root.Kids.Add(Card(H3(f.name), Row(T("Members: ", "small"), Row(f.members.Select(m => KChip(s, m)).ToArray())), T("Newly founded: its council and vault meet at the start of next month.", "small muted")));
            return root;
        }
        var power = Standing.powerScores(s);
        double P(int k) => power[k];
        bool mine = me != null && f.members.Contains(me.id); var pres = s.kingdoms[f.leader];
        var v = f.vault; double cap = Subjects.vaultCap(f); int L = (int)v.level;
        // cohesion drivers, the same sums federationsMonthly makes
        var rows = new List<(string, double)> { ("Base", FEDERATION.baseGain), ($"Vault level {L}", FEDERATION.perVault * L / 5) };
        var rivals = new List<(int, int)>();
        for (int i = 0; i < f.members.Count; i++) for (int j = i + 1; j < f.members.Count; j++) if (Relations.opinion(s, f.members[i], f.members[j]) < -20) rivals.Add((f.members[i], f.members[j]));
        foreach (var (a, b) in rivals) rows.Add(($"Rivalry: {ShortOf(s.kingdoms[a])} vs {ShortOf(s.kingdoms[b])}", FEDERATION.rivalry));
        double tp = f.members.Sum(P); if (tp == 0) tp = 1;
        int? dom = f.members.Cast<int?>().FirstOrDefault(m => P(m!.Value) / tp > FEDERATION.dominantShare);
        if (dom is int dm) rows.Add(($"Dominant member: {ShortOf(s.kingdoms[dm])} ({Pct(P(dm) / tp)} of the power)", FEDERATION.dominant));
        double cohTotal = rows.Sum(r => r.Item2);
        // council weights: power plus a bonus for voluntary deposits
        double depTot = Sum(v.deposits); if (depTot == 0) depTot = 1;
        var wgt = new Dictionary<int, double>(); double wt = 0;
        foreach (var m in f.members) { wgt[m] = P(m) + 0.5 * ((v.voluntary?[m] ?? 0) / depTot) * f.members.Count; wt += wgt[m]; }
        foreach (var m in f.members) wgt[m] /= wt == 0 ? 1 : wt;

        root.Kids.Add(RowC("nowrap", H3(f.name), T("President "), KChip(s, f.leader),
            T(f.elected != null && f.elected.until > s.day ? $" (elected until {Util.fmtDate(f.elected.until)})" : " (the most powerful member)", "small muted"), mine ? T("you are a member", "small good") : null));
        var left = Col(); var right = Col();

        // ---- vault
        double totDep = Sum(v.deposits);
        var depTbl = Table(Th(new[] { "Member", "Paid in", "of which voluntary", "Share", "Dues / month", "Arrears" }.Select(t => T(t, "muted"))));
        foreach (var m in f.members)
        {
            var K = s.kingdoms[m]; double inc = FedRules.monthlyIncome(K); bool arr = FedRules.inArrears(f, m);
            depTbl.Kids.Add(Tr(null, KChip(s, m), T(Num(v.deposits[m]), "right"), T(Num(v.voluntary?[m] ?? 0), "right"), T(totDep > 0 ? Pct(v.deposits[m] / totDep) : "—", "right"), T(Num(inc * FED.dues), "right"),
                T(arr ? Num(f.arrears[m]) : "—", arr ? "bad" : "muted")).Cl(m == me?.id ? "me" : null));
        }
        double? next = L < FED.levels ? FED.cost[L] : null;
        var myBox = Col();
        if (mine)
        {
            double inc = FedRules.monthlyIncome(me), vol = f.contrib[me.id];
            var shares = new[] { 0, 0.05, 0.10, 0.15, 0.20, 0.25 };
            string cur = Js.Str(shares.OrderBy(x => Math.Abs(x - vol)).First());
            myBox.Kids.Add(Kv("Dues", $"{Pct(FED.dues)} of income = {Num(inc * FED.dues)} gold / month",
                "Voluntary", Select(shares.Select(x => (Js.Str(x), $"{Pct(x)} ({Num(inc * x)} / month)", (string)null)), cur,
                    sv => { double x = double.Parse(sv, System.Globalization.CultureInfo.InvariantCulture); c.Act("fedContrib", w => { var r = FedRules.setContribution(w, w.kingdoms[w.playerId!.Value], x); return (r.ok, r.reason); }, "Contribution set."); }),
                "Arrears", FedRules.inArrears(f, me.id) ? T($"{Num(f.arrears[me.id])} gold owed: no withdrawals or loans, cohesion -{Js.Str(FED.arrearsCohesion)} a month", "bad") : T("none", "good")));
            double ask = c.ValInt("fed.ask", 1000), loan = c.ValInt("fed.loan", 1000);
            var cw = FedRules.canWithdraw(s, me, ask);
            myBox.Kids.Add(RowC("nowrap", T("Withdraw ", "small"), Input(Js.Str(ask), t => { if (int.TryParse(t, out var x)) c.Vals["fed.ask"] = Js.Str(Math.Max(100, x)); }, "gold", () => c.Refresh()).W(90),
                T($" gold (your limit {Num(FedRules.withdrawLimit(s, f, me.id))})", "small"),
                Btn("Ask the council", () => c.ActMsg("fedWithdraw", w => { var r = FedRules.requestWithdrawal(w, w.kingdoms[w.playerId!.Value], ask); return (r.ok, r.ok ? r.msg ?? "The council agreed." : r.reason); }), "small",
                    cw.ok ? $"The council votes (power-weighted). Above {Pct(FED.bigShare)} of the vault it costs {Js.Str(-FED.bigCohesion)} cohesion; if refused you think less of those who voted no." : cw.reason, !cw.ok)));
            var cb = FedRules.canBorrow(s, me, loan);
            myBox.Kids.Add(RowC("nowrap", T("Loan ", "small"), Input(Js.Str(loan), t => { if (int.TryParse(t, out var x)) c.Vals["fed.loan"] = Js.Str(Math.Max(100, x)); }, "gold", () => c.Refresh()).W(90),
                T($" gold at {Pct(FED.loanRate)} a year, {Js.Str(FED.loanMonths)} months", "small"),
                Btn("Borrow", () => c.ActMsg("fedLoan", w => { var r = FedRules.takeLoan(w, w.kingdoms[w.playerId!.Value], loan); return (r.ok, r.ok ? r.msg ?? "Loan taken." : r.reason); }), "small", cb.ok ? "Repaid monthly; a missed instalment becomes arrears." : cb.reason, !cb.ok)));
            var myLoan = f.loans.FirstOrDefault(l => l.kid == me.id);
            if (myLoan != null) myBox.Kids.Add(T($"Your loan: {Num(myLoan.monthly)} gold a month, {Js.Str(myLoan.left)} months left.", "small"));
            var rv = FedRules.canRaiseVault(s, me);
            var btns = Row(Btn(next != null ? $"Propose vault level {L + 1} ({Num(next.Value)} gold)" : "Vault at its highest level",
                () => c.ActMsg("fedRaise", w => { var r = FedRules.proposeVaultLevel(w, w.kingdoms[w.playerId!.Value]); return (r.ok, r.ok ? r.msg : r.reason); }), "small",
                rv.ok ? "The council votes; members vote yes when the vault is 80% full or they like you." : rv.reason, !rv.ok));
            if (f.leader == me.id)
            {
                var ce = FedRules.canEmbezzle(s, me);
                btns.Kids.Add(Btn("Embezzle", () => c.Confirm("Embezzle from the vault?", $"You take 5-10% of the vault. If caught ({Pct(ce.caught)}): cohesion {Js.Str(FEDERATION.embezzleCohesion)}, honour {Js.Str(FED.embezzleHonour)}, and you lose the presidency.", "Take the gold", true,
                    () => c.ActMsg("fedEmbezzle", w => { var r = ContextMenu.WithRng(w, rng => FedRules.embezzle(w, w.kingdoms[w.playerId!.Value], rng)); return (r.ok, r.ok ? r.msg : r.reason); })), "small danger",
                    ce.ok ? $"Take 5-10% of the vault. Caught {Pct(ce.caught)} of the time." : ce.reason, !ce.ok));
            }
            myBox.Kids.Add(btns);
        }
        UNode depBtns = null;
        if (mine)
        {
            depBtns = RowC("nowrap", T("Deposit:", "small"));
            foreach (var g in new[] { 500.0, 1000, 5000 })
            {
                double room = cap - v.gold;
                depBtns.Kids.Add(Btn(Num(g), () => c.Act("fedDeposit", w => { var r = Subjects.deposit(w, w.kingdoms[w.playerId!.Value], g); return (r.ok, r.reason); }, $"Deposited {Num(g)} gold."), "small",
                    room <= 0 ? "The vault is full." : me.res.Get("gold", 0) < g ? $"You have {Num(me.res.Get("gold", 0))} gold." : "Voluntary deposits add to your weight in the council.", me.res.Get("gold", 0) < g || room <= 0));
            }
        }
        var ladder = Table(Th(new[] { "Level", "Cost", "Capacity", "Army", "Gives" }.Select(t => T(t, "muted"))));
        for (int i = 0; i < (int)FED.levels; i++)
            ladder.Kids.Add(Tr(null, T(i < L ? $"✓ {i + 1}" : Js.Str(i + 1), i < L ? "good" : "muted"), T(Num(FED.cost[i]), "right"), T(Num(FED.capacity[i]), "right"),
                T(Num(FEDERATION.armyBase + FEDERATION.armyPerVault * (i + 1)), "right"), T(FED.milestones[i], "small" + (i < L ? "" : " muted"))));
        left.Kids.Add(Section("Vault",
            Kv("Gold", Col(T($"{Num(v.gold)} / {Num(cap)}"), BarV(v.gold, cap)), "Level", $"{L} / {Js.Str(FED.levels)}",
                "Next level", next != null ? $"{Num(next.Value)} gold → capacity {Num(FED.capacity[L])}" : "highest level",
                "Kept at", $"{(pres.capital >= 0 ? s.provinces[pres.capital].name : "?")} (the president's capital)",
                v.looted != null ? "Last sacked" : null, v.looted is double lt ? Util.fmtDate(lt) : null),
            T($"Every member pays {Pct(FED.dues)} of its income each month, and may add up to {Pct(FED.voluntaryMax)} more (it adds council weight). Dues that cannot be paid are owed as arrears. Any member may propose the next level once the vault holds its cost; the council votes. Withdrawals: the strongest member may ask up to {Pct(FED.withdrawShare)} of the vault, others less in proportion to their power, once in {Js.Str(FED.withdrawCooldown)} days. If the president's capital falls, the conqueror loots {Pct(FEDERATION.sackShare)}. If the federation breaks up, the gold is shared out by what each paid in.", "small muted"),
            myBox, depTbl, depBtns, ladder));

        // ---- cohesion
        var cTbl = Table();
        foreach (var (n, x) in rows) cTbl.Kids.Add(Tr(null, T(n, "small"), T(Sgn(x), "right " + (x >= 0 ? "good" : "bad"))));
        cTbl.Kids.Add(Tr(null, T("Per month", "gold"), T(Sgn(cohTotal), "right " + (cohTotal >= 0 ? "good" : "bad"))));
        double coh = f.cohesion ?? 0;
        left.Kids.Add(Section("Cohesion", RowC("nowrap", T(Js.Str(Math.Round(coh)), "gold"), BarV(coh, 100, coh < 40 ? "red" : "green").Cl("grow")),
            T($"It breaks apart below {Js.Str(FEDERATION.splitBelow)} (never below {Js.Str(FED.cohesionFloor)} from vault level {Js.Str(FED.at.Get("cohesionFloor", 0))}). A caught embezzler costs {Js.Str(-FEDERATION.embezzleCohesion)}, a member leaving 10, each member in arrears {Js.Str(FED.arrearsCohesion)} a month.", "small muted"), cTbl));

        // ---- members
        var mTbl = Table(Th(new[] { "Member", "Power", "Council vote", "Opinion of president", "Rivals in the federation" }.Select(t => T(t, "muted"))));
        foreach (var m in f.members.OrderByDescending(m => wgt[m]))
        {
            var riv = rivals.Where(p => p.Item1 == m || p.Item2 == m).Select(p => ShortOf(s.kingdoms[p.Item1 == m ? p.Item2 : p.Item1])).ToList(); int mid = m;
            mTbl.Kids.Add(Tr(() => c.OpenScreen("kingdom", mid), RowC("nowrap", KChip(s, m), m == f.leader ? T("president", "small gold") : null), T(P(m).ToString("F2", System.Globalization.CultureInfo.InvariantCulture), "right"), T(Pct(wgt[m]), "right"),
                T(m == f.leader ? "—" : Js.Str(Math.Round(Relations.opinion(s, m, f.leader))), "right"), T(riv.Count > 0 ? string.Join(", ", riv) : "none", riv.Count > 0 ? "bad small" : "muted small")).Cl(m == me?.id ? "me" : null));
        }
        string fname = f.name;
        right.Kids.Add(Section($"Members ({f.members.Count} / {Js.Str(FedRules.fedMaxMembers(s))})", mTbl,
            mine ? Row(Btn("Leave the federation", () => c.Confirm($"Leave the {fname}?", "You give up your share of the vault and its protection.", "Leave", true, () => c.Act("leaveFed", w => { Treaties.leaveFederation(w, w.playerId!.Value); return (true, null); }, "You left the federation.")), "small danger")) : null));

        // ---- council
        var council = Col(T("The council votes when a question comes up. Weight = power, plus a bonus for voluntary contributions. A motion passes above 50%. Any member may propose a war, a new member, a vault level or a withdrawal.", "small muted"));
        var cands = s.kingdoms.Where(k => k.alive && k.id >= 0 && !f.members.Contains(k.id) && (me == null || Fog.knowsKingdom(s, k.id))).OrderByDescending(k => P(k.id)).Take(25).ToList();
        int? warTarget = c.ValInt("fed.target", -1) is int wv && cands.Any(k => k.id == wv) ? wv : cands.FirstOrDefault()?.id;
        if (warTarget is int wtg)
        {
            var T0 = s.kingdoms[wtg]; var tf = Treaties.federationOf(s, wtg);
            var kinds = new List<(string, string, string)> { ("realm", T0.name, null) };
            if (s.coalitions.Any(x => x.target == wtg)) kinds.Add(("coalition", $"the coalition against {T0.name}", null));
            if (tf != null && tf != f) kinds.Add(("federation", $"the {tf.name}", null));
            string warKind = c.Val("fed.kind", "realm"); if (!kinds.Any(k => k.Item1 == warKind)) warKind = "realm";
            bool Yes(int m) => (me != null && m == me.id) || Relations.opinion(s, m, wtg) < 0;
            double yes = 0; foreach (var m in f.members) if (Yes(m)) yes += wgt[m];
            var vt = Table(Th(new[] { "Member", "Weight", "Would vote" }.Select(t => T(t, "muted"))));
            foreach (var m in f.members) { bool y = Yes(m); vt.Kids.Add(Tr(null, KChip(s, m), T(Pct(wgt[m]), "right"), T(y ? "yes" : $"no (opinion of {ShortOf(T0)} {Js.Str(Math.Round(Relations.opinion(s, m, wtg)))})", y ? "good" : "bad"))); }
            var cf = mine ? FedRules.canFedWar(s, me, warKind, wtg) : new FedRules.FedWarCheck { reason = "Not a member." };
            var sel = RowC("nowrap", T("Federation war against", "small"), Select(cands.Select(k => (Js.Str(k.id), k.name, (string)null)), Js.Str(wtg), x => { c.Vals["fed.target"] = x; c.Refresh(); }));
            if (kinds.Count > 1) sel.Kids.Add(Select(kinds, warKind, x => { c.Vals["fed.kind"] = x; c.Refresh(); }));
            council.Kids.Add(sel);
            council.Kids.Add(T($"The council would say {Pct(yes)} yes{(yes > 0.5 ? " (passes)." : " (fails).")}", "small " + (yes > 0.5 ? "good" : "bad")));
            council.Kids.Add(vt);
            string wk = warKind;
            if (mine) council.Kids.Add(Row(Btn("Call a federation war", () => c.Confirm("Call a federation war?", "The council votes now. If it passes, every member marches with you and the Federation Army is raised from the vault.", "Put it to the council", true,
                () => c.ActMsg("fedWar", w => { var r = FedRules.proposeFedWar(w, w.kingdoms[w.playerId!.Value], wk, wtg); return (r.ok, r.ok ? r.msg ?? "The council voted for war." : r.reason); })), "small danger", cf.ok ? null : cf.reason, !cf.ok)));
        }
        if (f.votes.Count > 0)
        {
            var vtbl = Table(Th(new[] { "Date", "Motion", "Yes", "Result" }.Select(t => T(t, "muted"))));
            foreach (var x in Enumerable.Reverse(f.votes))
            {
                string tip = string.Join(", ", f.members.Where(m => x.by?.ContainsKey(m) == true).Select(m => $"{ShortOf(s.kingdoms[m])}: {(x.by[m] ? "yes" : "no")}"));
                vtbl.Kids.Add(Tr(null, T(Util.fmtDate(x.day), "small muted"), T(x.what, "small", tip), T($"{Js.Str(x.share)}%", "right"), T(x.passed ? "passed" : "failed", x.passed ? "good" : "bad")));
            }
            council.Kids.Add(T("Last votes (hover a motion for each member's vote)", "small gold"));
            council.Kids.Add(vtbl);
        }
        var rivalsF = s.federations.Where(x => x != f).ToList();
        if (rivalsF.Count > 0) council.Kids.Add(T($"Rival federations: {string.Join(", ", rivalsF.Select(x => x.name))}. Every federation is the rival of every other: members think {Js.Str(FED.rivalOpinion)} less of each other, and hold a Federation rivalry casus belli.", "small"));
        right.Kids.Add(Section("Council", council));

        // ---- army
        var army = Subjects.fedArmy(s, f); double men = army != null ? Combat.unitCount(army.units) : 0, up = men * FEDERATION.upkeepPerMan;
        var fedWar = Wars.warsOf(s, f.leader).FirstOrDefault(x => x.fed == f.id);
        int aloc = army?.loc ?? -1;
        right.Kids.Add(Section("Federation Army", Kv("Men", $"{Num(men)} / {Num(Subjects.fedArmyCap(f))}",
                "Where", army != null ? Btn(s.provinces[aloc].name, () => { c.CloseScreen(); c.CenterOn(aloc); }, "small") : T("not raised"),
                "Upkeep", $"{Num(up)} gold / month from the vault",
                "Desertion risk", army == null ? T("—") : v.gold >= up ? T("none (the vault pays)", "good") : T($"{Pct(FEDERATION.emptyDesertion)} a month (the vault cannot pay)", "bad"),
                "At war", fedWar?.name ?? "no"),
            T($"Raised only in a federation war, from members' people in proportion to what they paid in, at {Js.Str(FEDERATION.recruitCostPerMan)} gold a man from the vault; up to {Num(FEDERATION.armyBase)} men plus {Num(FEDERATION.armyPerVault)} per vault level. It goes home at peace.", "small muted")));

        // ---- decisions
        var log = s.history.Where(e => e.type == "federation" && e.text.Contains(f.name)).TakeLast(15).Reverse().ToList();
        right.Kids.Add(Section("Recent decisions", log.Count > 0 ? log.Select(e => T($"{Util.fmtDate(e.day)}  {e.text}", "small")) : new[] { T("Nothing recorded yet.", "small muted") }));
        root.Kids.Add(RowC("cols", left.W(520), right.W(460)));
        return root;
    }
}
