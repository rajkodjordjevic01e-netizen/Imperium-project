using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;
using static Imperium.Data.C;

namespace Imperium.Client.Screens;

/// <summary>Diplomacy hub (1.4.7 screens/diplomacy.js): realm list, one realm (relations, intelligence, proposals, war),
/// a war with the peace table, vassals &amp; leagues, espionage.</summary>
public static class DiplomacyScreens
{
    public static void Register(Dictionary<string, ScreenDef> d)
    {
        d["diplomacy"] = new ScreenDef { Title = "Diplomacy", Render = List, Header = ListHeader };
        d["kingdom"] = new ScreenDef { Title = "Realm", Render = Realm, TitleFor = (s, id) => s.K(id)?.name ?? "Realm" };
        d["war"] = new ScreenDef { Title = "War", Render = WarScreen, TitleFor = (s, id) => s.wars.FirstOrDefault(w => w.id == id)?.name ?? "War" };
        d["vassals"] = new ScreenDef { Title = "Vassals, Federations & Coalitions", Render = Vassals };
        d["espionage"] = new ScreenDef { Title = "Espionage", Render = Spies };
        FederationScreen.Register(d);
    }

    static UNode Section(string title, params object[] kids) => Card(H4(title), kids);
    static Kingdom MeK(World s, UiCtx c) => c.Me is int m && m >= 0 && m < s.kingdoms.Count ? s.kingdoms[m] : null;
    static string RelClass(double o) => o >= 30 ? "good" : o <= -30 ? "bad" : null;
    static string R(double x) => Js.Str(Math.Round(x));
    static string ShortOf(Kingdom k) => !string.IsNullOrEmpty(k.@short) ? k.@short : k.name;

    static List<UNode> StatusPills(World s, int? me, int kid)
    {
        var o = new List<UNode>(); if (me is not int m) return o;
        if (Wars.isAtWar(s, m, kid)) o.Add(T("war", "small bad"));
        if (Rivals.rivalOf(s, m) == kid) o.Add(T("our rival", "small bad", "Your rival: relations -30, no treaties, war score against them +20%."));
        if (Rivals.rivalOf(s, kid) == m) o.Add(T("their rival", "small bad", "They named you their rival."));
        foreach (var t in Treaties.treatiesOf(s, m))
            if (t.a == kid || t.b == kid)
                o.Add(T(t.type == "vassal" ? (t.a == m ? "our vassal" : "our overlord") : TREATY_TYPES[t.type].name,
                    "small " + (t.type is "alliance" or "defensive_pact" ? "good" : t.type == "vassal" ? "gold" : ""), TREATY_TYPES[t.type].desc));
        return o;
    }

    // ---------------------------------------------------------------- list
    static UNode ListHeader(World s, UiCtx c, int _) =>
        Choice(new[] { ("known", "Known realms", (string)null), ("neighbours", "Neighbours", null), ("all", "All realms", null), ("fallen", "Fallen", null) },
            c.Val("dipl.filter", "known"), v => { c.Vals["dipl.filter"] = v; c.Refresh(); });

    static UNode List(World s, UiCtx c, int _)
    {
        var me = MeK(s, c); string filter = c.Val("dipl.filter", "known");
        var root = Col();
        int pend = s.pending.Count(p => p.type is "proposal" or "call_to_arms" or "house_demand");
        int aside = s.pending.Count(p => Deferred.isDeferred(s, p));
        if (pend > 0) root.Kids.Add(Card(RowC("nowrap", T($"{pend} proposal(s) await your answer." + (aside > 0 ? $" {aside} set aside for later." : ""), "gold").Cl("grow"), Btn("Review", () => c.ReviewImpl?.Invoke(), "small primary"))));
        var list = s.kingdoms.Where(k => (filter == "fallen" ? !k.alive : k.alive) && k.id != s.playerId && k.id >= 0);
        if (filter == "known" && me != null) list = list.Where(k => me.knownKingdoms?[k.id] == true);
        if (filter != "fallen") list = list.Where(k => Fog.knowsKingdom(s, k.id));
        if (filter == "neighbours" && me != null)
        {
            var ns = new HashSet<int>();
            foreach (var pid in me.provinces) foreach (var n in s.provinces[pid].neighbors) { var ow = s.provinces[n.id].owner; if (ow is int o && o != me.id) ns.Add(o); }
            list = list.Where(k => ns.Contains(k.id));
        }
        var tbl = Table(Th(new[] { "Realm", "Ruler", "Provinces", "Est. army", me != null ? "Their opinion" : "Personality", me != null ? "Your opinion" : "Government", "Treaties" }.Select(t => T(t, "muted"))));
        int n2 = 0;
        foreach (var k in list)
        {
            n2++; int kid = k.id; var r = s.chars[k.rulerId];
            var pills = StatusPills(s, me?.id, k.id);
            tbl.Kids.Add(Tr(() => c.OpenScreen("kingdom", kid), KChip(s, k.id), T(r != null ? $"{Culture.rulerTitle(s, k)} {r.name}" : "—", "small"), T(Js.Str(k.provinces.Count), "right"),
                T(me != null ? (me.knownKingdoms?[k.id] == true ? "~" + Num(RoughArmy(s, k.id)) : "?") : Num(k.stats.soldiers + k.stats.garrison), "right"),
                me != null ? T(R(Relations.opinion(s, k.id, me.id)), "right " + RelClass(Relations.opinion(s, k.id, me.id))) : T(PERSONALITIES[k.personality]?.name ?? "—"),
                me != null ? T(R(Relations.opinion(s, me.id, k.id)), "right " + RelClass(Relations.opinion(s, me.id, k.id))) : T(GOVERNMENTS[k.government]?.name ?? "—"),
                pills.Count > 0 ? RowC("nowrap", pills.ToArray()) : T("none", "muted small")));
        }
        root.Kids.Add(n2 > 0 ? tbl : T("No realms in this list.", "muted"));
        root.Kids.Add(T("Army sizes of foreign realms are rough public estimates. Send spies for better intelligence. Opinion combines trust, hostility, fear, respect, shared culture and faith, and remembered deeds.", "small muted"));
        return root;
    }

    /// <summary>espionage.js publicInfo roughArmy: men in field armies, to the nearest 500.</summary>
    static double RoughArmy(World s, int kid) { double n = 0; foreach (var a in Armies.armiesOf(s, kid)) n += Combat.unitCount(a.units); return Math.Round(n / 500) * 500; }

    // ---------------------------------------------------------------- one realm
    static UNode Realm(World s, UiCtx c, int kid)
    {
        var K = s.K(kid); var me = MeK(s, c);
        if (K == null) return T("Unknown realm.", "muted");
        if (!Fog.knowsKingdom(s, kid)) return T("You have not met this realm yet. Explore, send spies, or wait for news to reach your court.", "muted");
        var left = Col(); var r = s.chars[K.rulerId]; bool observer = s.playerId == null;
        int cap = K.capital;
        left.Kids.Add(Card(H3(K.name + (K.alive ? "" : " (fallen)")),
            T(r != null ? $"{Culture.rulerTitle(s, K)} {r.name} of {K.dynasty}, age {Js.Str(Chars.age(s, r))}" : "—"),
            T($"{GOVERNMENTS[K.government]?.name} · {Faith.faithName(s, K.religion)} · {Culture.cultureName(K.culture)} culture ({CULTURE_GROUPS[Cultures.groupOf(K.culture)]?.name}) · {K.provinces.Count} provinces · capital {(cap >= 0 && cap < s.provinces.Count ? s.provinces[cap].name : "—")}", "small muted"),
            RowC("nowrap", StatusPills(s, me?.id, kid).ToArray()),
            Row(Btn("Show on map", () => { c.CloseScreen(); c.CenterOn(cap); c.SelectProvince(cap); }, "small"))));
        if (me != null && kid != me.id && K.alive)
        {
            var d = Relations.dims(s, kid, me.id);
            var g = Grid(2);
            foreach (var (x, v) in new[] { ("trust", d.trust), ("hostility", d.hostility), ("fear", d.fear), ("respect", d.respect), ("alignment", d.alignment) })
                g.Kids.Add(Col(RowC("nowrap", T(Nice(x), "small").Cl("grow"), T(R(v), "small")), BarV(v + 100, 200, x is "hostility" or "fear" ? "red" : "green")));
            var mem = Relations.memories(s, kid, me.id);
            left.Kids.Add(Section($"Their view of you: {R(Relations.opinion(s, kid, me.id))}", g,
                Row(T("They remember: ", "small gold"), mem.Count > 0 ? T(string.Join(" · ", mem.Select(m => m.name)), "small", string.Join("\n", mem.Select(m => $"{m.name}: strength {Js.Str(Math.Round(m.strength))}, {Util.fmtDate(m.day)}"))) : T("nothing notable", "small muted"))));
            left.Kids.Add(IntelBox(s, c, me, kid));
            if (!K.isPlayer) left.Kids.Add(Section("Intentions", Ai.describeGoals(s, me.id, K).Select(x => T(x, "small"))));
        }
        else if (observer || (me != null && kid == me.id))
            left.Kids.Add(Section("Realm statistics", Kv("Population", Num(K.stats.pop), "Gold", Num(K.res.Get("gold", 0)), "Income/month", Num(K.stats.prod.Get("gold", 0) * 30),
                "Soldiers", Num(K.stats.soldiers + K.stats.garrison), "Military power", Num(Actions.militaryPower(s, kid)), "Stability", R(K.stability), "Personality", PERSONALITIES[K.personality]?.name ?? "—")));
        var ts = Treaties.treatiesOf(s, kid);
        left.Kids.Add(Section("Treaties", ts.Count > 0 ? ts.Select(t =>
        {
            int other = t.a == kid ? t.b : t.a;
            return RowC("nowrap", T(TREATY_TYPES[t.type].name + (t.type == "vassal" ? (t.a == kid ? " (overlord of)" : " (vassal of)") : ""), "small"), KChip(s, other, true),
                t.until is double u ? T("until " + Util.fmtDate(u), "small muted") : null);
        }) : new[] { T("None.", "muted small") }));
        // AI transparency: observers, allies, or court intelligence
        IntelClass? court = me != null ? ClassifyIntel(s, me.id, kid, "scout_court") : null;
        if (K.activity?.Count > 0 && (observer || (me != null && Treaties.alliesOf(s, me.id).Contains(kid)) || (court != null && court.Value.status is "confirmed" or "estimated")))
            left.Kids.Add(Section(observer ? "AI decisions (observer)" : "Court rumours", Enumerable.Reverse(K.activity.TakeLast(12)).Select(a => T($"{Util.fmtDate(a.day)}  {a.text}{(a.reason != null ? " — " + a.reason : "")}", "small"))));
        if (!(me != null && kid != me.id && K.alive)) return left;
        return RowC("cols", left.W(520), Actions_(s, c, me, K).W(440));
    }

    static UNode Actions_(World s, UiCtx c, Kingdom me, Kingdom K)
    {
        int kid = K.id; var right = Col(H3("Diplomatic actions"));
        foreach (var w in Wars.warsOf(s, me.id).Where(w => Wars.sideOf(w, kid) != null && Wars.sideOf(w, kid) != Wars.sideOf(w, me.id)))
        {
            int wid = w.id;
            right.Kids.Add(Card(RowC("nowrap", T($"At war: {w.name}", "bad").Cl("grow"), Btn("War & peace terms", () => c.OpenScreen("war", wid), "small"))));
        }
        string fk = "dipl." + kid + ".";
        double gold = c.ValInt(fk + "gold", 300), tribute = c.ValInt(fk + "tribute", 50);
        foreach (var (type, a) in Actions.ACTIONS)
        {
            if (type == "peace") continue;
            var data = new ProposalData(); var extra = Row();
            if (type == "gift") { data.gold = gold; extra.Kids.Add(Input(Js.Str(gold), t => { if (int.TryParse(t, out var v) && v > 0) c.Vals[fk + "gold"] = Js.Str(v); }, "gold", () => c.Refresh()).W(70)); extra.Kids.Add(T(" gold", "small")); }
            if (type == "tribute") { data.gold = tribute; extra.Kids.Add(Input(Js.Str(tribute), t => { if (int.TryParse(t, out var v) && v > 0) c.Vals[fk + "tribute"] = Js.Str(v); }, "gold", () => c.Refresh()).W(70)); extra.Kids.Add(T(" gold/month", "small")); }
            if (type == "transfer")
            {
                var border = K.provinces.Where(pid => pid != K.capital && s.provinces[pid].neighbors.Any(n => s.provinces[n.id].owner == me.id)).ToList();
                if (border.Count == 0) continue;
                int pid = c.ValInt(fk + "pid", border[0]); if (!border.Contains(pid)) pid = border[0];
                data.pid = pid; data.gold = gold;
                extra.Kids.Add(Select(border.Select(p => (Js.Str(p), s.provinces[p].name, (string)null)), Js.Str(pid), v => { c.Vals[fk + "pid"] = v; c.Refresh(); }));
                extra.Kids.Add(T($" for {Num(gold)} gold (set the amount under Gift)", "small muted"));
            }
            if (type == "marriage")
            {
                var kin = Chars.livingOf(s, me.id).Where(x => x.dynasty == me.dynasty && x.spouse == null && Chars.isAdult(s, x) && Chars.age(s, x) < 40 && x.captive == null).ToList();
                if (kin.Count == 0) continue;
                int rel = c.ValInt(fk + "rel", kin[0].id); if (!kin.Any(x => x.id == rel)) rel = kin[0].id;
                data.rel = rel;
                var pair = Actions.marriageCandidates(s, me.id, kid, rel);
                extra.Kids.Add(Select(kin.Select(x => (Js.Str(x.id), ArmyPanel.CharLabel(s, me, x), (string)null)), Js.Str(rel), v => { c.Vals[fk + "rel"] = v; c.Refresh(); }));
                extra.Kids.Add(T(pair is { } p2 ? $" would wed {p2.Item2.name}" : " (no partner of the right age)", "small"));
            }
            if (type == "coalition")
            {
                var cands = s.kingdoms.Where(x => x.alive && x.id >= 0 && x.id != me.id && x.id != kid).OrderByDescending(x => Actions.militaryPower(s, x.id)).Take(8).ToList();
                if (cands.Count == 0) continue;
                int tg = c.ValInt(fk + "target", cands[0].id); if (!cands.Any(x => x.id == tg)) tg = cands[0].id;
                data.target = tg;
                extra.Kids.Add(T("against ", "small"));
                extra.Kids.Add(Select(cands.Select(x => (Js.Str(x.id), x.name, (string)null)), Js.Str(tg), v => { c.Vals[fk + "target"] = v; c.Refresh(); }));
            }
            var chk = Actions.canPropose(s, me.id, kid, type, data);
            Actions.Eval ev = null;
            if (chk.ok && type is not ("gift" or "guarantee")) { try { ev = Actions.evaluateProposal(s, me.id, kid, type, data); } catch { ev = null; } }
            var chance = ev == null ? default : ev.score > 15 ? ("likely", "good") : ev.score > 0 ? ("possible", "warn") : ("unlikely", "bad");
            string t2 = type; var d2 = data;
            var card = Card(RowC("nowrap", T(a.name, "gold", a.desc).Cl("grow"),
                ev != null ? T(chance.Item1 + " ⓘ", "small " + chance.Item2, string.Join("\n", ev.reasons.Select(x => $"{x.Item1}: {(x.Item2 > 0 ? "+" : "")}{Js.Str(x.Item2)}"))) : null,
                Btn("Send", () => Send(c, kid, t2, d2), "small primary", chk.ok ? a.desc : chk.reason, !chk.ok)));
            if (extra.Kids.Count > 0) card.Kids.Add(extra);
            if (!chk.ok) card.Kids.Add(T(chk.reason, "small muted"));
            right.Kids.Add(card);
        }
        if (GreatPowers.revealsCb(s, me))
        {
            var theirs = CasusBelli.casusBelli(s, kid, me.id).Where(x => x.type != "none").ToList();
            right.Kids.Add(Card(T("Their casus belli against you: " + (theirs.Count > 0 ? string.Join("; ", theirs.Select(x => $"{CB[x.type].name} ({x.why})")) : "none"), "small")));
        }
        if (!Wars.isAtWar(s, me.id, kid)) right.Kids.Add(DeclareWarCard(s, c, me, K));
        return right;
    }

    static void Send(UiCtx c, int kid, string type, ProposalData data, string okText = null) =>
        c.ActMsg("propose:" + type, w =>
        {
            var res = ContextMenu.WithRng(w, rng => Actions.propose(w, w.playerId!.Value, kid, type, data, rng));
            if (!res.ok) return (false, res.reason);
            var pr = res as Actions.ProposeRes;
            return (true, res.msg ?? okText ?? (pr?.accepted == true ? "Accepted." : "Rejected."));
        });

    static UNode DeclareWarCard(World s, UiCtx c, Kingdom me, Kingdom K)
    {
        int kid = K.id; var cw = Wars.canDeclareWar(s, me.id, kid);
        var goals = cw.independence ? new[] { "independence" } : new[] { "conquest", "subjugation", "humiliation" };
        string fk = "war." + kid + ".";
        string goal = c.Val(fk + "goal", goals[0]); if (!goals.Contains(goal)) goal = goals[0];
        var cbs = cw.independence ? new List<WarsCb>() : CasusBelli.casusBelli(s, me.id, kid);
        int cbi = Math.Clamp(c.ValInt(fk + "cb", 0), 0, Math.Max(0, cbs.Count - 1));
        var card = Card(H4("Declare war"),
            Select(goals.Select(g => (g, $"{C.WAR_GOALS[g].name} — {C.WAR_GOALS[g].desc}", (string)null)), goal, v => { c.Vals[fk + "goal"] = v; c.Refresh(); }));
        if (cbs.Count > 0)
            card.Kids.Add(Select(cbs.Select((x, i) =>
            {
                var d = CB[x.type];
                return (Js.Str(i), $"{d.name}: {x.why} (threat +{Js.Str(d.threat)}{(d.honor != 0 ? $", honour {(d.honor > 0 ? "+" : "")}{Js.Str(d.honor)}" : "")}{(x.type == "none" ? ", -10 legitimacy, terms cost double" : "")})", (string)null);
            }), Js.Str(cbi), v => { c.Vals[fk + "cb"] = v; c.Refresh(); }));
        if (cw.breaks?.Count > 0) card.Kids.Add(T("This breaks: " + string.Join(", ", cw.breaks.Select(t => TREATY_TYPES[t.type].name)) + ". Breaking treaties costs honour, trust and stability, and others will remember it.", "small bad"));
        if (!cw.ok && !cw.independence) card.Kids.Add(T(cw.reason, "small muted"));
        var al = Treaties.alliesOf(s, kid);
        card.Kids.Add(T($"Their allies who may join: {(al.Count > 0 ? string.Join(", ", al.Select(x => s.kingdoms[x].name)) : "none known")}.", "small muted"));
        string g2 = goal; WarsCb cb = cbs.Count > 0 ? cbs[cbi] : null; string kname = K.name;
        card.Kids.Add(Btn("Declare war", () => c.Confirm($"Declare war on {kname}?", "Your armies must march into their land to besiege and occupy it. Peace is negotiated from the war screen.", "Declare war", true, () =>
        {
            c.ActMsg("declareWar", w =>
            {
                var res = Wars.declareWar(w, w.playerId!.Value, kid, g2, cb != null ? new Wars.DeclareOpts { cb = cb } : new Wars.DeclareOpts());
                if (!res.ok && res.war == null) return (false, res.reason);
                if (res.war != null) { int wi = res.war.id; c.Later(() => c.OpenScreen("war", wi)); }
                return (true, $"War declared on {kname}!");
            });
        }), "danger", null, !cw.ok && !cw.independence));
        return card;
    }

    // ---------------------------------------------------------------- intelligence
    public readonly record struct IntelClass(string status, string label, IntelRec rec);
    /// <summary>espionage.js classifyIntel.</summary>
    public static IntelClass ClassifyIntel(World s, int obs, int target, string kind)
    {
        var rec = Espionage.intelOf(s, obs, target)?[kind];
        if (rec == null) return new("unknown", "No information", null);
        double ageDays = s.day - rec.day, decay = 180 * (1 - s.kingdoms[obs].mods.Get("intelDecay", 0));
        if (ageDays > decay) return new("outdated", $"Outdated ({R(ageDays / 30)} months old)", rec);
        if (rec.accuracy >= 0.85) return new("confirmed", "Confirmed", rec);
        if (rec.accuracy >= 0.5) return new("estimated", $"Estimated (±{R((1 - rec.accuracy) * 100)}%)", rec);
        return new("incomplete", "Unreliable / incomplete", rec);
    }
    static readonly Dictionary<string, string> INTEL_CLS = new() { ["confirmed"] = "good", ["estimated"] = "warn", ["outdated"] = "muted", ["incomplete"] = "bad", ["unknown"] = "muted" };
    static readonly (string kind, string label)[] KINDS = { ("scout_military", "Armies"), ("scout_economy", "Economy"), ("scout_tech", "Technology"), ("scout_court", "Court") };

    static UNode IntelBox(World s, UiCtx c, Kingdom me, int kid)
    {
        var box = Section("Intelligence");
        foreach (var (kind, label) in KINDS)
        {
            var ic = ClassifyIntel(s, me.id, kid, kind);
            box.Kids.Add(RowC("nowrap", T(label, "small gold").Cl("grow"), T(ic.label, "small " + INTEL_CLS[ic.status])));
            var d = ic.rec?.data; if (d == null) continue;
            string line = kind switch
            {
                "scout_military" => $"Field troops ~{Num(d.soldiers ?? 0)}, garrisons ~{Num(d.forts?.Sum(f => f.garrison) ?? 0)}, best fortress level {Js.Str(d.forts?.Count > 0 ? Math.Max(0, d.forts.Max(f => f.level)) : 0)}{(d.armies is double na && na != 0 ? $", {Js.Str(na)} armies" : "")}{(d.units != null ? " · " + UnitsLine(d.units) : "")}",
                "scout_economy" => $"Gold ~{Num(d.gold ?? 0)}, income ~{Num((d.income ?? 0) * 30)}/month, food ~{Num(d.food ?? 0)}, population ~{Num(d.pop ?? 0)}",
                "scout_tech" => d.techs == null ? "nothing learned" : string.Join(", ", d.techs.Where(kv => kv.Value > 0).Select(kv => $"{TECHS[kv.Key]?.name} {Js.Str(kv.Value)}")) is { Length: > 0 } tl ? tl : "nothing learned",
                _ => $"Ruler {d.ruler} ({string.Join(", ", d.traits ?? new())}), stability ~{R(d.stability ?? 0)}, legitimacy ~{R(d.legitimacy ?? 0)}, war exhaustion ~{R(d.warExhaustion ?? 0)}{(d.personality != null ? $", temperament: {PERSONALITIES[d.personality]?.name}" : "")}",
            };
            box.Kids.Add(T(line, "small"));
            box.Kids.Add(T("Report from " + Util.fmtDate(ic.rec.day), "small muted"));
        }
        box.Kids.Add(Row(Btn("Send spies", () => { c.Vals["spy.target"] = Js.Str(kid); c.OpenScreen("espionage", kid); }, "small")));
        return box;
    }

    // ---------------------------------------------------------------- war and the peace table
    static readonly OMap<string> CLAUSE_LABEL = new()
    {
        ["cede"] = "Cede province", ["gold"] = "Lump-sum gold", ["reparations"] = "Reparations", ["vassalize"] = "Vassalize", ["break_alliance"] = "Break alliance",
        ["leave_federation"] = "Leave federation", ["leave_coalition"] = "Leave coalition", ["release_vassal"] = "Release vassal", ["release_province"] = "Release province",
        ["humiliate"] = "Humiliate", ["prisoners"] = "Return prisoners", ["claims"] = "Renounce claims", ["independence"] = "Independence",
        ["stop_protection"] = "Stop protecting a city state", ["stop_trade"] = "Stop trade", ["end_pact"] = "End a pact", ["end_guarantee"] = "End a guarantee", ["end_access"] = "End military access",
    };
    sealed class PeaceForm { public string mode = "demand"; public List<Clause> clauses = new(); public string add = "cede"; public int? arg; public double gold = 1000, rep = 60, years = 5; }

    static UNode WarScreen(World s, UiCtx c, int wid)
    {
        var w = s.wars.FirstOrDefault(x => x.id == wid);
        if (w == null) return T("Unknown war.", "muted");
        var me = MeK(s, c);
        var root = Col(H3(w.name), T($"{C.WAR_GOALS[w.goal]?.name} · began {Util.fmtDate(w.start)}{(w.active ? "" : $" · ended: {w.result?.desc ?? "over"}")}", "muted"));
        string mySide = me != null ? Wars.sideOf(w, me.id) : null;
        double score = Math.Round(w.score);
        root.Kids.Add(Card(RowC("nowrap", T("Attackers").Cl("grow"), T($"War score {(score > 0 ? "+" : "")}{Js.Str(score)}", score >= 0 ? "good" : "bad"), T("Defenders", "right").Cl("grow")),
            BarV(score + 100, 200, score >= 0 ? "green" : "red"),
            T("War score comes from occupied provinces (weighted by value, capitals double) and battles won. +100 means total attacker victory.", "small muted")));
        UNode SideBox(string title, List<int> ids, string sk) => Section(title, ids.Select(x => RowC("nowrap", KChip(s, x), x == (sk == "att" ? w.attLeader : w.defLeader) ? T("leader", "small gold") : null,
            me != null && s.K(x) != null ? T($"exhaustion {R(s.kingdoms[x].warExhaustion)}", "small muted") : null)).Append(T($"Casualties: {Num(w.casualties.Get(sk, 0))} · battle points {R(w.points.Get(sk, 0))}", "small")));
        root.Kids.Add(RowC("cols", SideBox("Attackers", w.att, "att").W(470), SideBox("Defenders", w.def, "def").W(470)));
        if (w.active && mySide != null)
        {
            int enemyLeader = mySide == "att" ? w.defLeader : w.attLeader;
            bool iLead = (mySide == "att" ? w.attLeader : w.defLeader) == me.id;
            if (iLead) root.Kids.Add(PeaceTableBox(s, c, me, w, mySide, enemyLeader));
            else
            {
                int lead = mySide == "att" ? w.attLeader : w.defLeader;
                root.Kids.Add(Section("Your part in this war", T($"The war leader {s.kingdoms[lead].name} negotiates the peace.", "small"),
                    Row(Btn("Make a separate peace", () => c.Confirm("Make a separate peace?", "You make a white peace with the enemy (a 3-year truce) and leave the war. The allies still fighting will remember it: trust -30, hostility +10.", "Separate peace", true,
                        () => c.Act("separatePeace", x => { var ww = x.wars.FirstOrDefault(y => y.id == wid); if (ww == null) return (false, "The war is over."); var r = Wars.separatePeace(x, ww, x.playerId!.Value); return (r.ok, r.reason); }, "You made a separate peace.")), "danger"))));
            }
        }
        var reps = (w.battles ?? new()).Select(id => s.reports.FirstOrDefault(r => r.id == id)).Where(r => r != null).Reverse().ToList();
        root.Kids.Add(Section("Battles", reps.Count > 0 ? reps.Select(r =>
        {
            int rid = r.id;
            return RowBtn(() => c.OpenScreen("report", rid), T(Util.fmtDate(r.day), "small muted"), T($" {(r.kind == "assault" ? "Assault on" : "Battle of")} {r.place}", "small").Cl("grow"), T((r.winner == "attacker" ? r.attName : r.defName) + " won", "small"));
        }) : new[] { T("No battles yet.", "muted") }));
        return root;
    }

    static UNode PeaceTableBox(World s, UiCtx c, Kingdom me, War w, string mySide, int enemyLeader)
    {
        string enemySide = mySide == "att" ? "def" : "att";
        var pf = (PeaceForm)c.Objs.GetOrAdd("peace:" + w.id, _ => new PeaceForm());
        lock (pf)
        {
            string winner = pf.mode == "demand" ? mySide : enemySide;
            var losers = winner == "att" ? w.def : w.att; var winners = winner == "att" ? w.att : w.def;
            var LL = s.kingdoms[winner == "att" ? w.defLeader : w.attLeader];
            pf.clauses = pf.clauses.Where(cl => PeaceTable.clauseValid(s, w, cl, winner).ok).ToList();
            var terms = new PeaceTerms { winner = winner, clauses = pf.clauses.ToList() };
            var box = Section($"Peace table: {s.kingdoms[enemyLeader].name}");
            box.Kids.Add(Choice(new[] { ("demand", "We demand", (string)null), ("concede", "We concede", null) }, pf.mode, v => { lock (pf) { pf.mode = v; pf.clauses.Clear(); } c.Refresh(); }));
            List<(int id, string label)> Opts(string type) => type switch
            {
                "cede" or "release_province" => losers.SelectMany(k2 => s.kingdoms[k2].provinces).Select(pid => s.provinces[pid])
                    .OrderBy(p => p.controller is int ct && winners.Contains(ct) ? 0 : 1).ThenBy(p => p.id)
                    .Select(p => (p.id, $"{p.name} ({s.kingdoms[p.owner!.Value].@short}{(p.controller is int ct2 && winners.Contains(ct2) ? ", occupied" : "")})")).ToList(),
                "break_alliance" => Treaties.alliesOf(s, LL.id).Where(x => !winners.Contains(x)).Select(x => (x, s.kingdoms[x].name)).ToList(),
                "leave_coalition" => Treaties.coalitionsOf(s, LL.id).Select(x => (x.target, $"against {s.kingdoms[x.target].name}")).ToList(),
                "release_vassal" => Treaties.vassalsOf(s, LL.id).Select(x => (x, s.kingdoms[x].name)).ToList(),
                "stop_protection" => PeaceTies.options(s, type, LL.id, winners).Select(x => (x, s.provinces[x].cityState?.name ?? s.provinces[x].name)).ToList(),
                "stop_trade" or "end_pact" or "end_guarantee" or "end_access" => PeaceTies.options(s, type, LL.id, winners).Select(x => (x, s.kingdoms[x].name)).ToList(),
                _ => null,
            };
            Clause Mk()
            {
                string t = pf.add;
                if (t == "gold") return new Clause { type = "gold", gold = pf.gold };
                if (t == "reparations") return new Clause { type = "reparations", gold = pf.rep, years = pf.years };
                var o = Opts(t);
                if (o != null)
                {
                    if (o.Count == 0) return null;
                    int v = pf.arg is int a && o.Any(x => x.id == a) ? a : o[0].id;
                    return t is "cede" or "release_province" or "stop_protection" ? new Clause { type = t, province = v } : t is "break_alliance" or "stop_trade" or "end_pact" or "end_guarantee" or "end_access" ? new Clause { type = t, with = v } : t == "leave_coalition" ? new Clause { type = t, target = v } : new Clause { type = t, vassal = v };
                }
                return new Clause { type = t };
            }
            var types = CLAUSE_LABEL.Keys().Where(t => t != "independence" || w.goal == "independence").ToList();
            var addRow = Row(Select(types.Select(t => (t, CLAUSE_LABEL[t], (string)null)), pf.add, v => { lock (pf) { pf.add = v; pf.arg = null; } c.Refresh(); }));
            var opts = Opts(pf.add);
            if (opts != null)
                addRow.Kids.Add(opts.Count > 0 ? Select(opts.Select(o => (Js.Str(o.id), o.label, (string)null)), Js.Str(pf.arg is int a2 && opts.Any(o => o.id == a2) ? a2 : opts[0].id), v => { lock (pf) pf.arg = int.Parse(v); c.Refresh(); }) : T("nothing to choose", "small muted"));
            if (pf.add == "gold")
            {
                addRow.Kids.Add(Input(Js.Str(pf.gold), t => { if (int.TryParse(t, out var v)) lock (pf) pf.gold = Math.Max(100, v); }, "gold", () => c.Refresh()).W(90));
                addRow.Kids.Add(T($" (their treasury {Num(Math.Max(0, LL.res.Get("gold", 0)))})", "small muted"));
            }
            if (pf.add == "reparations")
            {
                addRow.Kids.Add(Input(Js.Str(pf.rep), t => { if (int.TryParse(t, out var v)) lock (pf) pf.rep = Math.Max(10, v); }, "gold", () => c.Refresh()).W(70));
                addRow.Kids.Add(T(" gold/month for ", "small"));
                addRow.Kids.Add(Select(new[] { ("5", "5 years", (string)null), ("10", "10 years", null) }, Js.Str(pf.years), v => { lock (pf) pf.years = int.Parse(v); c.Refresh(); }));
            }
            bool byLoser = pf.mode == "concede";
            var cand = Mk();
            var cv = cand != null ? PeaceTable.termsValid(s, w, new PeaceTerms { winner = winner, clauses = pf.clauses.Append(cand).ToList() }, byLoser) : Res.No("Nothing to add.");
            var cOne = cand != null && PeaceTable.clauseValid(s, w, cand, winner).ok ? PeaceTable.clauseCost(s, w, cand, winner) : null;
            addRow.Kids.Add(Btn($"Add{(cOne != null ? $" ({R(cOne.cost)})" : "")}", () => { lock (pf) if (cand != null) pf.clauses.Add(cand); c.Refresh(); }, "small",
                cv.ok ? (cOne != null ? $"Costs {R(cOne.cost)} war score{(cOne.why.Count > 0 ? " (" + string.Join(", ", cOne.why) + ")" : "")}." : null) : cv.reason, !cv.ok));
            if (!cv.ok && cand != null) addRow.Kids.Add(T(cv.reason, "small bad"));
            box.Kids.Add(addRow);
            if (pf.clauses.Count > 0)
            {
                var tbl = Table(Th(new[] { "Clause", "Cost", "Why", "" }.Select(t => T(t, "muted"))));
                for (int i = 0; i < pf.clauses.Count; i++)
                {
                    var cl = pf.clauses[i]; var cc = PeaceTable.clauseCost(s, w, cl, winner);
                    tbl.Kids.Add(Tr(null, T(PeaceTable.describeClauses(s, new PeaceTerms { clauses = new() { cl } })), T(R(cc.cost), "right"), T(string.Join(", ", cc.why), "small muted"),
                        Btn("✕", () => { lock (pf) pf.clauses.Remove(cl); c.Refresh(); }, "small")));
                }
                box.Kids.Add(tbl);
            }
            else box.Kids.Add(T("No clauses: a white peace (status quo).", "small muted"));
            double cost = PeaceTable.termsCost(s, w, terms), budget = PeaceTable.scoreFor(w, winner);
            if (pf.mode == "demand") { box.Kids.Add(T($"Cost {R(cost)} / war score {R(budget)}", "small")); box.Kids.Add(BarV(Math.Min(cost, 100), Math.Max(1, budget), cost > budget ? "red" : "green")); }
            var valid = PeaceTable.termsValid(s, w, terms, byLoser);
            Actions.Eval ev = null;
            if (valid.ok) { try { ev = Actions.evaluateProposal(s, me.id, enemyLeader, "peace", new ProposalData { war = w.id, terms = terms }); } catch { ev = null; } }
            var top = ev?.reasons?.OrderByDescending(x => Math.Abs(x.Item2)).FirstOrDefault();
            var sendTerms = new PeaceTerms { winner = winner, clauses = pf.clauses.ToList() }; int wid = w.id; string en = s.kingdoms[enemyLeader].name;
            box.Kids.Add(RowC("nowrap",
                Col(T(valid.ok ? "Terms: " + PeaceTable.describeClauses(s, terms) : valid.reason, "small"),
                    ev != null ? T((ev.score > 0 ? "They are inclined to accept" : "They will likely refuse") + (top is { } tp && tp.Item1 != null ? $" ({tp.Item1})" : ""), "small " + (ev.score > 0 ? "good" : "bad")) : null).Cl("grow"),
                Btn("Send offer", () => c.ActMsg("peace", x =>
                {
                    var res = ContextMenu.WithRng(x, rng => Actions.propose(x, x.playerId!.Value, enemyLeader, "peace", new ProposalData { war = wid, terms = sendTerms }, rng));
                    if (!res.ok) return (false, res.reason);
                    bool accepted = (res as Actions.ProposeRes)?.accepted == true;
                    if (accepted) c.Objs.TryRemove("peace:" + wid, out _);
                    return (true, accepted ? "Peace signed." : $"{en} refused your terms.");
                }), "primary", null, !valid.ok)));
            return box;
        }
    }

    // ---------------------------------------------------------------- vassals, treaties, leagues
    static UNode Vassals(World s, UiCtx c, int _)
    {
        var me = MeK(s, c); if (me == null) return T("No realm.", "muted");
        var left = Col();
        if (Treaties.overlordOf(s, me.id) is int ov)
            left.Kids.Add(Section("Your overlord", KChip(s, ov), T($"You pay tribute and follow them to war. Liberty desire: {R(me.liberty)}. Declare a war of independence from their realm page when you feel strong enough.", "small muted")));
        var vs = Treaties.vassalsOf(s, me.id);
        left.Kids.Add(Section($"Your vassals ({vs.Count} / {Js.Str(2 + me.mods.Get("vassals", 0))})", vs.Count > 0 ? vs.Select(v =>
        {
            var V = s.kingdoms[v]; var ca = Expansion.canAnnexVassal(s, me, v); string nm = V.name; int vid = v;
            return Card(RowC("nowrap", KChip(s, v), T($"opinion {R(Relations.opinion(s, v, me.id))} · liberty {R(V.liberty)}", "small").Cl("grow")),
                Row(Btn("Annex", () => c.Act("annexVassal", x => { var r = Expansion.annexVassal(x, x.kingdoms[x.playerId!.Value], vid); return (r.ok, r.reason); }, $"{nm}: integration begun."), "small", ca.ok ? "Integrate their lands into your realm." + (ca.msg != null ? " " + ca.msg : "") : ca.reason, !ca.ok),
                    Btn("Release", () => c.Confirm($"Release {nm}?", "They become fully independent.", "Release", true, () => c.Act("releaseVassal", x => { var r = Expansion.releaseVassal(x, x.kingdoms[x.playerId!.Value], vid); return (r.ok, r.reason); }, $"{nm} released.")), "small")));
        }) : new[] { T("You have no vassals. Demand vassalage from much weaker realms, or win a war of subjugation.", "muted small") }));
        var ts = Treaties.treatiesOf(s, me.id).Where(t => t.type != "vassal").ToList();
        left.Kids.Add(Section("Your treaties", ts.Count > 0 ? ts.Select(t =>
        {
            int o = t.a == me.id ? t.b : t.a; int tid = t.id; bool cheap = t.type is "trade" or "military_access"; string tn = TREATY_TYPES[t.type].name;
            return RowC("nowrap", T(tn + " with", "small"), KChip(s, o, true), T(t.until is double u ? Util.fmtDate(u) : "", "small muted").Cl("grow"),
                t.type == "truce" ? null : Btn("End", () => c.Confirm($"End {tn}?", cheap ? "The agreement will be cancelled." : "Renouncing it will cost honour and trust.", "End it", true,
                    () => c.Act("cancelTreaty", x => { var r = Actions.cancelTreaty(x, x.playerId!.Value, tid); return (r.ok, r.reason); }, $"{tn} ended.")), "small", cheap ? "Cancel" : "Breaking this treaty costs honour and trust."));
        }) : new[] { T("None.", "muted small") }));
        var right = Col();
        var f = Treaties.federationOf(s, me.id);
        right.Kids.Add(Section("Your federation", f != null
            ? Col(T(f.name, "gold"), Col(f.members.Select(m => RowC("nowrap", KChip(s, m), m == f.leader ? T("leader", "small gold") : null)).ToArray()),
                Row(Btn("Open federation", () => c.OpenScreen("federation", f.id), "small"),
                    Btn("Leave federation", () => c.Confirm($"Leave the {f.name}?", "You give up your share of the vault and its protection.", "Leave", true, () => c.Act("leaveFed", x => { Treaties.leaveFederation(x, x.playerId!.Value); return (true, null); }, "You left the federation.")), "small danger")))
            : T("Federations are permanent leagues of realms that fight together. Found one with an ally from their realm page.", "small muted")));
        right.Kids.Add(Section("Federations of the world", s.federations.Count > 0 ? s.federations.Select(x => { int fid = x.id; return RowBtn(() => c.OpenScreen("federation", fid), T(x.name, "small gold"), T(": " + string.Join(", ", x.members.Select(m => ShortOf(s.kingdoms[m]))), "small")); }) : new[] { T("None.", "muted small") }));
        right.Kids.Add(Section("Coalitions", s.coalitions.Count > 0 ? s.coalitions.Select(x => Card(RowC("nowrap", T("Against ", "small"), KChip(s, x.target)),
            T("Members: " + string.Join(", ", x.members.Select(m => s.K(m) is { } mk ? ShortOf(mk) : "?")), "small"),
            x.members.Contains(me.id) ? T("you are a member", "small good") : x.target == me.id ? T("aimed at you", "small bad") : null)) : new[] { T("No coalitions. When a realm grows dominant, others band together against it.", "muted small") }));
        return RowC("cols", left.W(480), right.W(460));
    }

    // ---------------------------------------------------------------- espionage
    static UNode Spies(World s, UiCtx c, int preset)
    {
        var me = MeK(s, c); if (me == null) return T("No realm.", "muted");
        double capN = Espionage.spyCapacity(s, me), busy = me.spyMissions.Sum(m => m.spies) + Networks.agentsAssigned(me);
        var sm = Networks.spymasterOf(s, me);
        var left = Col();
        left.Kids.Add(Section("Spy network", Kv("Available spies", Js.Str(me.spies), "On missions and networks", Js.Str(busy), "Capacity", Js.Str(capN),
                "Spymaster", sm != null ? $"{sm.name} (Intrigue {Js.Str(sm.skills.Get("intrigue", 0))}: +{Js.Str(sm.skills.Get("intrigue", 0) * 3)}% success)" : "none",
                "Espionage level", Js.Str(me.mods.Get("spyAtt", 0)), "Counter-espionage", Js.Str(me.mods.Get("spyDef", 0))),
            Row(Btn($"Recruit spy ({Js.Str(Espionage.SPY_COST_GOLD)} gold)", () => c.Act("recruitSpy", x => { var r = Espionage.recruitSpy(x, x.kingdoms[x.playerId!.Value]); return (r.ok, r.reason); }, "A new spy joins your network."),
                "primary", null, me.spies + busy >= capN || me.res.Get("gold", 0) < Espionage.SPY_COST_GOLD)),
            T("Build a Spy Guild in your capital for more capacity; research Espionage and Counter-Espionage. Caught spies are lost and anger the target. Reports can be inaccurate, and some may even be deliberately false.", "small muted")));
        if (Sim.Spies.on(s))
        {
            var ros = Sim.Spies.roster(s, me).OrderByDescending(x => x.skill).ThenBy(x => x.id).ToList();
            var rt = Table(Th(new[] { "Spy", "Age", "Skill", "Where", "" }.Select(t => T(t, "muted"))));
            foreach (var x in ros)
            {
                int xid = x.id;
                string where = x.mission != null ? "on a mission" : x.on is int on ? "agent in " + ShortOf(s.kingdoms[on]) : "at home";
                rt.Kids.Add(Tr(null, T(x.name, "small"), T(Js.Str(Sim.Spies.age(s, x)), "small"), T(Js.Str(x.skill), "small", $"{Js.Str(x.missions)} missions. Each success adds 1 skill (max 10); each point above 1 adds 2% success."), T(where, "small"),
                    x.mission == null ? Btn("Dismiss", () => c.Act("spyDismiss", w => { var r = Sim.Spies.dismiss(w, w.kingdoms[w.playerId!.Value], xid); return (r.ok, r.reason); }, "Spy dismissed."), "small") : null));
            }
            left.Kids.Add(Section("Your spies", ros.Count > 0 ? rt : T("No spies yet.", "muted small"),
                T("Spies are common people you hire: each has a name, an age and a skill. They retire at 60. Missions take your best free spies. A capital has 20% extra spy defence. A caught spy gives the victim a casus belli for punishment only; you lose prestige and pay a fine.", "small muted")));
        }
        var targets = s.kingdoms.Where(k => k.alive && k.id >= 0 && k.id != me.id && me.knownKingdoms?[k.id] == true).ToList();
        int? target = c.ValInt("spy.target", preset >= 0 ? preset : -1) is int tv && targets.Any(t => t.id == tv) ? tv : targets.FirstOrDefault()?.id;
        string type = c.Val("spy.type", "scout_military"); if (Espionage.MISSIONS[type] == null) type = "scout_military";
        var m = Espionage.MISSIONS[type];
        double spies = Math.Max(m.spies, c.ValInt("spy.n", 1));
        double chance = target is int t0 ? Espionage.successChance(s, me, t0, type, spies) : 0;
        var nm = Section("New mission");
        nm.Kids.Add(Field("Target", targets.Count > 0 ? Select(targets.Select(t => (Js.Str(t.id), t.name, (string)null)), Js.Str(target ?? -1), v => { c.Vals["spy.target"] = v; c.Refresh(); }) : T("You know no other realm yet.", "muted")));
        if (target is int tg)
        {
            double ag = Networks.agentsOn(me, tg);
            nm.Kids.Add(RowC("nowrap", T($"Network in {ShortOf(s.kingdoms[tg])}: {Js.Str(Math.Floor(Networks.netOf(me, tg)))} / 100 · agents {Js.Str(ag)}", "small",
                    "Each agent on a target builds the network by about 2 a month (more with a skilled spymaster); without agents it fades. Network missions need a minimum network and spend some of it. Agents risk capture every month.").Cl("grow"),
                Btn("+ agent", () => c.Act("agents", x => { var k = x.kingdoms[x.playerId!.Value]; var r = Networks.assignAgents(x, k, tg, Networks.agentsOn(k, tg) + 1); return (r.ok, r.reason); }, "Agent assigned."), "small", me.spies < 1 ? "No free spies." : "Assign an agent", me.spies < 1),
                Btn("- agent", () => c.Act("agents", x => { var k = x.kingdoms[x.playerId!.Value]; var r = Networks.assignAgents(x, k, tg, Networks.agentsOn(k, tg) - 1); return (r.ok, r.reason); }, "Agent recalled."), "small", null, ag <= 0)));
        }
        nm.Kids.Add(Field("Mission", Select(Espionage.MISSIONS.Where(kv => Sim.Spies.on(s) ? !Sim.Spies.RETIRED.Contains(kv.Key) : kv.Key != "separatism").Select(kv => (kv.Key, $"{kv.Value.name} (min {Js.Str(kv.Value.spies)} spies, {DaysText(kv.Value.days)} days{(Networks.NET_MISSIONS[kv.Key] is { } nmx ? $", network {Js.Str(nmx.net)}" : "")})", (string)null)),
            type, v => { c.Vals["spy.type"] = v; c.Refresh(); }), m.desc));
        nm.Kids.Add(Field("Spies to send", Input(Js.Str(spies), t => { if (int.TryParse(t, out var v) && v > 0) c.Vals["spy.n"] = Js.Str(v); }, "spies", () => c.Refresh()).W(70)));
        var netOk = target is int t1 ? (Sim.Spies.on(s) ? Sim.Spies.canMission(s, me, t1, type) : Res.Ok()) : Res.Ok();
        if (netOk.ok && target is int t1b && Networks.isNetMission(type)) netOk = Networks.canNetMission(s, me, t1b, type);
        string oddsTip = target is int t2 && Sim.Spies.on(s) ? Sim.Spies.oddsWhy(Sim.Spies.odds(s, me, t2, type, spies)) : null;
        string ttype = type; double tsp = spies;
        nm.Kids.Add(RowC("nowrap", T("Estimated success: ", "small"), T(R(chance * 100) + "%", chance > 0.6 ? "good" : chance < 0.35 ? "bad" : "warn", oddsTip).Cl("grow"),
            netOk.ok ? null : T(netOk.reason, "small bad"),
            Btn("Dispatch", () => c.Act("spy", x => { var r = Espionage.sendMission(x, x.kingdoms[x.playerId!.Value], target!.Value, ttype, tsp); return (r.ok, r.reason); }, "Spies dispatched."), "primary", null, target == null || me.spies < spies || !netOk.ok)));
        left.Kids.Add(nm);
        left.Kids.Add(Section("Missions under way", me.spyMissions.Count > 0 ? me.spyMissions.Select(x => RowC("nowrap", T($"{Espionage.MISSIONS[x.type]?.name} → {s.kingdoms[x.target].name}", "small").Cl("grow"),
            T($"{Js.Str(x.spies)} spies · {Js.Str(Math.Max(0, x.done - s.day))}d · {R(x.chance * 100)}%", "small"))) : new[] { T("None.", "muted small") }));
        var tbl = Table(Th(new[] { "Realm", "Network", "Armies", "Economy", "Tech", "Court" }.Select(t => T(t, "muted"))));
        foreach (var t in targets)
        {
            int tid = t.id; double net = Networks.netOf(me, t.id), ag = Networks.agentsOn(me, t.id);
            var cells = new List<object> { KChip(s, t.id, true), T(net > 0 ? Js.Str(Math.Floor(net)) + (ag > 0 ? $" ({Js.Str(ag)})" : "") : "—", "small") };
            foreach (var (kind, _) in KINDS) { var ic = ClassifyIntel(s, me.id, t.id, kind); cells.Add(T(ic.status == "unknown" ? "—" : ic.status, "small " + INTEL_CLS[ic.status])); }
            tbl.Kids.Add(Tr(() => c.OpenScreen("kingdom", tid), cells.ToArray()));
        }
        var right = Section("Intelligence files", tbl, T("Confirmed: accurate and recent. Estimated: approximate. Outdated: older than about six months. Unreliable: poor-quality report.", "small muted"));
        return RowC("cols", left.W(480), right.W(460));
    }

    static string DaysText(object days) => days is List<double> d ? string.Join("-", d.Select(Js.Str)) : Js.Str(Convert.ToDouble(days));
}
