using System.Reflection;
using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;

namespace Imperium.Client.Screens;

/// <summary>Realm hub (1.4.7 screens/realm.js and build.js): overview, economy, government &amp; faith, construction,
/// research. Built on the sim thread; changes go through UiCtx.Act.</summary>
public static class RealmScreens
{
    public static void Register(Dictionary<string, ScreenDef> d)
    {
        d["realm"] = new ScreenDef { Title = "Kingdom Overview", Render = Realm };
        d["economy"] = new ScreenDef { Title = "Economy & Population", Render = Economy_ };
        d["government"] = new ScreenDef { Title = "Government & Religion", Render = Government };
        d["build"] = new ScreenDef { Title = "Construction", Render = Build };
        d["research"] = new ScreenDef { Title = "Research", Render = Research_ };
    }

    static Kingdom Me(World w) => w.K(w.playerId);
    static string Pct(double x) => Js.Str(Math.Round(x * 100)) + "%";
    static UNode Section(string title, params object[] kids) => Card(H4(title), kids);
    static UNode Cols(params object[] kids) => RowC("cols", kids);
    static string BreakdownTip(string title, IEnumerable<(string label, double v)> rows) => title + "\n" + string.Join("\n", rows.Select(r => $"{r.label}: {(r.v > 0 ? "+" : "")}{Js.Str(r.v)}"));

    // ---------------------------------------------------------------- overview
    static UNode Realm(World s, UiCtx c, int _)
    {
        var k = Me(s); if (k == null) return T("No realm.", "muted");
        var ruler = s.chars[k.rulerId];
        var heir = Chars.findHeir(s, k);
        var left = Col();
        var head = RowC("nowrap", k.flag != null ? FlagImg(k.flag, 36, 24) : null, H3(k.name),
            Btn("Change flag", () => { c.Objs["flagDraft"] = FlagArt.Sanitize(k.flag) ?? new Flag { colors = new() { "blue", "gold" }, div = "plain", sym = "crown", symColor = "gold" }; c.Refresh(); }, "small", "Redesign your flag (purely cosmetic)."),
            Btn("Rename realm", () => RenameUi.Realm(c, k), "small", "Give your realm a new name; the rank title in front of it stays."),
            !string.IsNullOrEmpty(k.dynasty) ? Btn("Rename family", () => RenameUi.Family(c, k), "small", $"Rename the {k.dynasty} family; every member takes the new name.") : null);
        if (c.Objs.TryGetValue("flagDraft", out var fdo) && fdo is Flag draft)
        {
            int kid = k.id;
            left.Kids.Add(Card(H3("Your flag"), FlagEditor(draft, c.Refresh), Row(Btn("Cancel", () => { c.Objs.TryRemove("flagDraft", out object _fd); c.Refresh(); }),
                Btn("Raise this flag", () =>
                {
                    c.Objs.TryRemove("flagDraft", out object _fd);
                    var nf = FlagArt.Sanitize(draft);
                    c.Act("flag", w => { if (nf != null) w.kingdoms[kid].flag = nf; return (true, null); }, "A new banner is raised.");
                }, "primary"))));
        }
        left.Kids.Add(Card(head, T(ruler != null ? $"{ruler.name} of {k.dynasty}, age {Js.Str(Chars.age(s, ruler))}" + (k.regent != null ? " (regency)" : "") : "Interregnum"),
            T($"{C.GOVERNMENTS[k.government]?.name} · {Faith.faithName(s, k.religion)} · capital {s.provinces[k.capital].name}", "small muted"),
            RowC("nowrap", T($"Heir: {(heir?.heir != null ? $"{heir.heir.name} (age {Js.Str(Chars.age(s, heir.heir))}, {heir.claim})" : "none — a succession crisis looms!")}", "small muted"), heir?.heir != null && heir.heir.dynasty == k.dynasty ? Btn("Rename heir", () => RenameUi.Person(c, heir.heir), "small") : null)));
        var sb = Economy.stabilityBreakdown(s, k);
        double ox = Economy.overextension(s, k);
        var wars = Wars.warsOf(s, k.id);
        left.Kids.Add(Section("State of the realm", Kv(
            "Stability", RowC("nowrap", T(Js.Str(Math.Round(k.stability))).W(34), BarV(k.stability, 100, k.stability < 30 ? "red" : "green")).Tip(BreakdownTip("Stability target", sb)),
            "Legitimacy", RowC("nowrap", T(Js.Str(Math.Round(k.legitimacy))).W(34), BarV(k.legitimacy, 100)),
            "War exhaustion", RowC("nowrap", T(Js.Str(Math.Round(k.warExhaustion))).W(34), BarV(k.warExhaustion, 100, "red")),
            "Prestige", Js.Str(Math.Round(k.prestige)), "Honour", T(Js.Str(Math.Round(k.honor ?? 50)), (k.honor ?? 50) < 30 ? "bad" : null), "Threat", T(Js.Str(Math.Round(k.threat)), k.threat >= 15 ? "bad" : null),
            "Administration", T($"{k.provinces.Count} provinces / capacity {Js.Str(Math.Round(k.mods["adminCapTotal"]))}" + (ox > 0 ? $" (overextended {Pct(ox)})" : ""), ox > 0 ? "bad" : null,
                "Provinces beyond your administrative capacity reduce production and stability (overextension). Raise it with Centralization, Palace and Town Halls."),
            "Wars", wars.Count > 0 ? Row(wars.Select(w => { int wid = w.id; return Btn(w.name, () => c.OpenScreen("war", wid), "small danger"); })) : T("at peace"))));
        // taxation
        var taxes = C.TAX_LEVELS.Select((t, i) => (Js.Str(i), t.name, $"Tax rate {(t.rate * 1000):F0}‰ of workers' output per day · happiness {(t.happy >= 0 ? "+" : "")}{Js.Str(t.happy)}"));
        var fc = Festival.canHoldFestival(s, k);
        left.Kids.Add(Section("Taxation",
            Choice(taxes, Js.Str(k.taxLevel), v => { int lv = int.Parse(v); c.Act("tax", w => { Me(w).taxLevel = lv; return (true, null); }, null); }),
            T($"Tax income: {Num(k.stats.tax * 30)} gold per month. Higher taxes lower happiness; unhappy provinces riot and stop paying.", "small muted"),
            Row(Btn(Festival.festivalActive(s, k) ? "Festival under way" : $"Hold a festival ({Num(Festival.festivalCost(k))} gold)",
                () => c.Act("festival", w => { var r = Festival.holdFestival(w, Me(w)); return (r.ok, r.reason); }, "A year of festivals begins."), "small",
                fc.ok ? $"+{Js.Str(Festival.happiness)} happiness in every province for a year." : fc.reason, !fc.ok))));
        // special resources
        var specials = k.provinces.Select(pid => s.provinces[pid].special).Where(x => x != null).Distinct().ToList();
        left.Kids.Add(Section("Special resources", specials.Count > 0
            ? specials.Select(id => T($"{C.SPECIAL_RESOURCES[id].icon} {C.SPECIAL_RESOURCES[id].name}", null, string.Join(", ", C.SPECIAL_RESOURCES[id].mods.Select(kv => ModText(kv.Key, kv.Value)))))
            : new[] { T("None. Conquer or colonise provinces with special resources for realm-wide bonuses (identical ones do not stack).", "muted small") }));
        if (k.modifiers?.Count > 0)
            left.Kids.Add(Section("Active effects", k.modifiers.Select(m => T($"{m.name} — {string.Join(", ", (m.mods ?? new NumMap()).Select(kv => ModText(kv.Key, kv.Value)))}{(m.until is double u && u > 0 ? $" until {Util.fmtDate(u)}" : "")}", "small"))));
        // victory
        var vp = VictoryRules.victoryProgress(s, k.id);
        var vbox = Col();
        foreach (var (id, def) in C.VICTORIES)
        {
            var vs = s.settings?.victory;
            bool on = vs != null && id switch { "military" => vs.military, "economic" => vs.economic, "diplomatic" => vs.diplomatic, "territorial" => vs.territorial, "dynastic" => vs.dynastic, _ => false };
            if (!on) continue;
            if (!vp.TryGetValue(id, out var v)) continue;
            bool done = s.victory.achieved.Any(a => a.type == id);
            string val = id == "diplomatic" ? $"{Js.Str(v.value)} / {Js.Str(v.target)} realms" : id == "dynastic" ? $"{Js.Str(Math.Floor(v.years))} / 60 years, {Js.Str(v.thrones)} / 3 thrones" : $"{Pct(v.value)} / {Pct(v.target)}";
            vbox.Kids.Add(Col(RowC("nowrap", T(def.name + (done ? " (achieved)" : ""), done ? "good" : null).Cl("grow"), T(val, "small muted")), BarV(Math.Min(1, v.value / Math.Max(1e-9, v.target)), 1, done ? "green" : "")).Tip(def.desc));
        }
        left.Kids.Add(Section("Path to victory", vbox));
        // provinces
        var tbl = Table(Th(new[] { "Province", "Pop", "Happy", "Unrest", "Food/mo", "Gold/mo", "Fort", "Building" }.Select(t => T(t, "muted"))));
        foreach (var pid in k.provinces)
        {
            var p = s.provinces[pid]; var prod = p.stats?.prod; int id = pid;
            tbl.Kids.Add(Tr(() => { c.CloseScreen(); c.SelectProvince(id); },
                T(p.name + (Economy.isCapital(s, p) ? " ♛" : "") + (p.controller != k.id ? " (occupied)" : "") + (p.siege != null ? " (siege)" : "")),
                T(Num(p.pop), "right"), T(Js.Str(Math.Round(p.happiness)), "right" + (p.happiness < 25 ? " bad" : "")), T(Js.Str(Math.Round(p.unrest)), "right" + (p.unrest > 50 ? " bad" : "")),
                T(Num(prod.Get("food", 0) * 30), "right"), T(Num(prod.Get("gold", 0) * 30), "right"), T(Js.Str(Economy.lvl(p, "fortress")), "right"),
                p.queue.Count > 0 ? T($"{C.BUILDINGS[p.queue[0].b].name} {Js.Str(p.queue[0].level)} ({Js.Str(Math.Ceiling(p.queue[0].left))}d)", "small") : T("idle", "small muted")));
        }
        return Cols(left.W(460), Col(H3($"Provinces ({k.provinces.Count})"), tbl));
    }

    // ---------------------------------------------------------------- economy
    static readonly string[] RES = { "food", "wood", "stone", "iron", "gold" };
    static UNode Economy_(World s, UiCtx c, int _)
    {
        var k = Me(s); if (k == null) return T("No realm.", "muted");
        var st = k.stats; var net = k.lastNet ?? new NumMap(); var au = st.armyUpkeep ?? new NumMap(); var prod = st.prod ?? new NumMap();
        double spoil = Economy.spoilRate(s, k);
        var rows = new List<(string, double[])>
        {
            ("Production", new[] { prod.Get("food", 0), prod.Get("wood", 0), prod.Get("stone", 0), prod.Get("iron", 0), 0 }),
            ("Taxes", new[] { 0, 0, 0, 0, prod.Get("gold", 0) }),
            ("Trade agreements", new[] { 0, 0, 0, 0, k.tradeIncome / 30 }),
            ("Population eats", new[] { -st.foodUse, 0, 0, 0, 0 }),
            ("Army & garrison upkeep", new[] { -au.Get("food", 0), 0, 0, -au.Get("iron", 0), -au.Get("gold", 0) }),
            ("Building maintenance (2% of build price a month)", new[] { 0, 0, 0, 0, -st.maintenance }),
            ($"Corruption (1%/month above {Num(st.treasuryCap)})", new[] { 0, 0, 0, 0, -st.treasuryLoss }),
            ($"Food spoilage ({(spoil * 100):F1}% of stores a month)".Replace(',', '.'), new[] { -(k.res["food"] * spoil) / 30, 0, 0, 0, 0 }),
        };
        var tbl = Table(Th(T("Per month", "muted"), RES.Select(r => T(Nice(r), "muted right"))));
        foreach (var (label, v) in rows)
            tbl.Kids.Add(Tr(null, T(label), v.Select(x => T(x != 0 ? Num(x * 30) : "—", "right " + (x < 0 ? "bad" : x > 0 ? "good" : "muted")))));
        tbl.Kids.Add(Tr(null, T("Net", "gold"), RES.Select(r => { double x = net.Get(r, 0) * 30 - (r == "food" ? k.res["food"] * 0.02 : 0); return T(Num(x), "right " + (net.Get(r, 0) < 0 ? "bad" : "good")); })));
        tbl.Kids.Add(Tr(null, T("Realm price", null, "Realm price of each good: the world price times local scarcity (dearer when stores are under 90 days of use, cheaper above). Production is taxed at these prices. Each month the realm sells what is above 150 days of use and buys what falls under 30 days, automatically."),
            RES.Take(4).Select(r => T(RealmMarket.realmPrice(k, r).ToString("F2", System.Globalization.CultureInfo.InvariantCulture), "right")), T("—", "right muted")));
        tbl.Kids.Add(Tr(null, T("Days of use in store", null, "Days of use the stores hold (use = people, armies, construction and recruiting, averaged)."),
            RES.Take(4).Select(r => T(Num(Math.Round(k.res[r] / Math.Max(1, Math.Max(k.use?.Get(r, 0) ?? 0, RealmMarket.baseUse(k, r))))), "right")), T("—", "right muted")));
        if (k.lastTrade != null)
            tbl.Kids.Add(Tr(null, T("Last month abroad"), RES.Take(4).Select(r =>
            {
                double sold = k.lastTrade.sold?.Get(r, 0) ?? 0, bought = k.lastTrade.bought?.Get(r, 0) ?? 0;
                return T(sold != 0 ? "−" + Num(sold) : bought != 0 ? "+" + Num(bought) : "—", "right " + (sold != 0 ? "good" : bought != 0 ? "bad" : "muted"));
            }), T(Num(k.lastTrade.duty - k.lastTrade.paid), "right")));
        tbl.Kids.Add(Tr(null, T("Stored"), RES.Select(r => T(Num(k.res[r]) + (r != "gold" ? " / " + Num(k.storage) : ""), "right"))));
        var pop = Section("Population", Kv("People", Num(st.pop), "Able to work", Num(st.labor), "Employed", Num(st.employed),
                "Unemployed", T(Num(st.unemployed), st.unemployed > st.labor * 0.2 ? "warn" : null), "Average happiness", Js.Str(Math.Round(st.happiness)), "Soldiers", Num(st.soldiers + st.garrison)),
            T("Workers go where the sliders send them; the first hands on a piece of land produce most and each further one a little less. Food decides how many people a province can keep: a surplus lets it grow, a deficit makes it shrink. Crowding above shelter costs happiness and births.", "small muted"));
        var root = Col(Cols(Section("Monthly balance", tbl,
                T($"Gold upkeep and corruption are paid on the 30th of each month (due so far: {Num(k.upkeepDue)}). Food is eaten daily.", "small muted"),
                T("Resources above storage capacity are lost. Build Warehouses and research Storage. Sell surpluses on the market.", "small muted")), pop.W(380)));
        var pt = Table(Th(new[] { "Province", "Pop", "Shelter", "Workers", "Unemployed", "Food", "Wood", "Stone", "Iron", "Gold", "Tax" }.Select(t => T(t, "muted"))));
        foreach (var pid in k.provinces)
        {
            var p = s.provinces[pid]; var e = p.stats; if (e == null) continue; int id = pid;
            pt.Kids.Add(Tr(() => { c.CloseScreen(); c.SelectProvince(id); }, T(p.name), T(Num(p.pop), "right"), T(Num(e.housing), "right" + (p.pop > e.housing ? " bad" : "")),
                T(Num(e.employed), "right"), T(Num(e.unemployed), "right"), RES.Select(r => T(Num(e.prod.Get(r, 0)), "right")), T(Num(e.tax), "right")));
        }
        root.Kids.Add(Section("Provinces", pt));
        var ys = s.stats?.yearly;
        if (ys != null && ys.Count >= 2)
            root.Kids.Add(Cols(Section("World population by year", Chart(ys.Select(y => (y.year, y.pop)))).W(440), Section("World soldiers by year", Chart(ys.Select(y => (y.year, y.soldiers)))).W(440)));
        return root;
    }

    // ---------------------------------------------------------------- government & faith
    static UNode Government(World s, UiCtx c, int _)
    {
        var k = Me(s); if (k == null) return T("No realm.", "muted");
        var cur = C.GOVERNMENTS[k.government];
        var left = Col(Section("Current government", H3(cur.name), T(cur.desc), Row(T("Effects:", "small"), cur.mods.Select(kv => T(ModText(kv.Key, kv.Value), "small gold"))), T($"Succession: {cur.succession}", "small muted")));
        var GC = C.GOV_CHANGE;
        double cool = GC.cooldownDays - (s.day - (k.govChanged ?? double.NaN));
        bool cooling = cool > 0;   // NaN (never reformed) compares false, as in 1.4.7
        left.Kids.Add(H3("Reforms"));
        left.Kids.Add(T($"Changing government costs {Js.Str(GC.cost["gold"])} gold and {Js.Str(GC.stabilityHit)} stability, and is possible once every {Js.Str(Math.Round(GC.cooldownDays / Util.DPY))} years." +
            (cooling ? $" Next reform possible in {Js.Str(Math.Ceiling(cool / Util.DPY * 10) / 10)} years." : ""), "small muted"));
        foreach (var (id, g) in C.GOVERNMENTS)
        {
            if (id == k.government) continue;
            bool met = Imperium.Sim.Government.govRequirementsMet(s, k, id);
            var reqParts = new List<string>();
            if (g.req != null)
            {
                if (g.req.techs != null) reqParts.AddRange(g.req.techs.Select(kv => $"{C.TECHS[kv.Key].name} {Js.Str(kv.Value)}"));
                if (g.req.buildings != null) reqParts.AddRange(g.req.buildings.Select(kv => $"{C.BUILDINGS[kv.Key].name} {Js.Str(kv.Value)} in capital"));
                if ((g.req.loyalHouses ?? 0) > 0) reqParts.Add($"at least {Js.Str(g.req.loyalHouses ?? 0)} noble houses loyal for 10 years");
            }
            string gid = id, gname = g.name;
            left.Kids.Add(Card(RowC("nowrap", T(g.name, "gold").Cl("grow"),
                    Btn("Reform", () => c.Act("government", w => Imperium.Sim.Government.changeGovernment(w, Me(w), gid), $"Your realm is now a {gname}."), "small" + (met ? " primary" : ""), null, !met || cooling)),
                T(g.desc, "small"), Row(g.mods.Select(kv => T(ModText(kv.Key, kv.Value), "small gold"))), T("Requires: " + (reqParts.Count > 0 ? string.Join(", ", reqParts) : "none"), "small " + (met ? "good" : "bad"))));
        }
        // faith
        var counts = new Dictionary<string, double>(); double total = 0;
        foreach (var pid in k.provinces) { var p = s.provinces[pid]; if (p.religion == null) continue; counts[p.religion] = counts.GetValueOrDefault(p.religion) + p.pop; total += p.pop; }
        var pb = Faith.pietyBreakdown(s, k); double net = pb.Sum(x => x.Item2);
        var head = Faith.headOfFaith(s, k.religion); var L = s.leagues?[k.religion];
        var sites = (s.holySites ?? new()).Where(x => x.faith == k.religion).ToList();
        var right = Col();
        var faith = Section("State faith: " + Faith.faithName(s, k.religion),
            T(C.FAITH_IDENTITY[k.religion ?? ""]?.desc ?? s.customFaiths?[k.religion ?? ""]?.identity?.desc ?? "", "small muted"),
            Kv("Piety", T($"{Num(Math.Floor(k.piety))} ({(net >= 0 ? "+" : "")}{Js.Str(Math.Round(net))}/month)", null, string.Join("\n", pb.Select(x => $"{x.Item1}: {(x.Item2 > 0 ? "+" : "")}{Js.Str(x.Item2)}"))),
               "Holy sites", sites.Count > 0 ? string.Join(", ", sites.Select(x => s.provinces[x.pid].name + (x.holder == k.id ? " ✓" : x.holder != null ? $" ({s.kingdoms[x.holder.Value].@short})" : ""))) : "none",
               "Head of the faith", head != null ? head.name : "none (no realm holds a holy site)"),
            Faith.isExcommunicated(s, k) ? T($"Excommunicated until {Util.fmtDate(k.excommunicated)}.", "small bad") : null,
            counts.Select(kv => Col(RowC("nowrap", T(Faith.faithName(s, kv.Key)).Cl("grow"), T(Pct(kv.Value / Math.Max(1, total)))), Bar(kv.Value / Math.Max(1, total), null, HexOf(Faith.faithColor(s, kv.Key))))));
        bool tol = k.tolerant;
        var fbtns = Row(Btn(tol ? "Revoke tolerance" : "Proclaim tolerance", () => c.Act("tolerance", w => { var r = Faith.setTolerance(w, Me(w), !tol); return (r.ok, r.reason); }, tol ? "Tolerance revoked." : "Other faiths are now tolerated."), "small", tol
            ? "End tolerance: temples convert again; foreign-faith unhappiness back to full." : "Tolerance: no conversion at home, foreign-faith unhappiness halved, -25% piety."));
        if (L != null)
        {
            if (Faith.inLeague(s, k.id, k.religion)) fbtns.Kids.Add(Btn("Leave league", () => c.Act("leaveLeague", w => { var r = Faith.leaveLeague(w, Me(w)); return (r.ok, r.reason); }, "You left the league."), "small"));
            else { var cj = Faith.canJoinLeague(s, k); fbtns.Kids.Add(Btn("Join the league", () => c.Act("joinLeague", w => { var r = Faith.joinLeague(w, Me(w)); return (r.ok, r.reason); }, "You joined the league."), "small", cj.ok ? "Members defend each other in holy wars and like each other more." : cj.reason, !cj.ok)); }
        }
        else { var cf = Faith.canFoundLeague(s, k); fbtns.Kids.Add(Btn($"Found a league ({Js.Str(C.FAITH.cost["league"])} piety)", () => c.Act("foundLeague", w => { var r = Faith.foundLeague(w, Me(w)); return (r.ok, r.reason); }, "League founded."), "small", cf.ok ? "Members defend each other in holy wars and like each other more." : cf.reason, !cf.ok)); }
        faith.Kids.Add(fbtns);
        if (k.founding != null && !k.founding.done) faith.Kids.Add(T("Founding wars in progress: lose one and your realm returns to its old faith with half its piety.", "small bad"));
        if (L != null) faith.Kids.Add(T($"League of the {Faith.faithName(s, k.religion)}: {string.Join(", ", L.members.Select(id => s.kingdoms[id].@short))}", "small"));
        faith.Kids.Add(T("Temples give 60 piety a month per level and keep clergy (about 1% of the people, no tax, a little happiness) who convert foreign believers. Right-click a province or realm for missionaries, holy war and excommunication. Founding a new faith comes in a later 2.0 preview.", "small muted"));
        right.Kids.Add(faith);
        var cpop = Culture.realmCultures(s, k); double ctot = Math.Max(1, cpop.Sum(x => x.Value));
        right.Kids.Add(Section($"Culture: {Culture.cultureName(k.culture)} ({C.CULTURE_GROUPS[Cultures.groupOf(k.culture)]?.name})",
            T($"{Js.Str(Math.Round(cpop.Get(k.culture, 0) / ctot * 100))}% of your people share your culture; {cpop.Count} cultures in the realm.", "small"),
            Row(Btn("Open Cultures", () => c.OpenScreen("cultures"), "small"))));
        var world = new Dictionary<string, int>(); foreach (var kk in s.kingdoms) if (kk.alive && kk.religion != null) world[kk.religion] = world.GetValueOrDefault(kk.religion) + 1;
        right.Kids.Add(Section("Faiths of the world", world.Select(kv => T($"{Faith.faithName(s, kv.Key)}: {kv.Value} realms"))));
        right.Kids.Add(Section("Stability factors", Table(Economy.stabilityBreakdown(s, k).Select(x => Tr(null, T(x.label), T((x.v > 0 ? "+" : "") + Js.Str(x.v), "right " + (x.v < 0 ? "bad" : "good")))))));
        return Cols(left.W(460), right.W(460));
    }

    // ---------------------------------------------------------------- construction
    static UNode Build(World s, UiCtx c, int _)
    {
        var k = Me(s); if (k == null) return T("No realm.", "muted");
        string chosen = c.Val("build.chosen", "farm");
        var left = Col(T($"Each province builds one project at a time (queue of up to {Js.Str(Construction.MAX_QUEUE)}). Resources are paid when you queue an order. Cancelling refunds 100% of waiting orders and 60% of the one under way.", "small muted"));
        foreach (var cat in new[] { "economy", "admin", "research", "military", "special" })
        {
            left.Kids.Add(H4(Nice(cat)));
            left.Kids.Add(Choice(C.BUILDING_IDS.Where(b => C.BUILDINGS[b].cat == cat).Select(b => (b, C.BUILDINGS[b].name, C.BUILDINGS[b].desc)), chosen, v => { c.Vals["build.chosen"] = v; c.Refresh(); }));
        }
        var d = C.BUILDINGS[chosen];
        var tbl = Table(Th(new[] { "Province", "Level", "Next level cost", "Days", "" }.Select(t => T(t, "muted"))));
        foreach (var pid in k.provinces)
        {
            var p = s.provinces[pid];
            if (k.isPlayer && !k.autoManage && pid != k.capital) continue; // 1.4.2: only the capital is built by hand
            var ch = Construction.canBuild(s, k, p, chosen);
            if (!ch.ok && ch.reason != null && System.Text.RegularExpressions.Regex.IsMatch(ch.reason, "capital|coastal", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) continue;
            int id = pid; string b = chosen; double lv = ch.level;
            tbl.Kids.Add(Tr(null, T(p.name), T(Js.Str(Economy.lvl(p, chosen)) + (p.queue.Any(q => q.b == chosen) ? " (+queued)" : "")), CostList(ch.cost, k.res), T(Js.Str(ch.days)),
                Btn("Build", () => c.Act("build", w => { var r = Construction.queueBuilding(w, Me(w), w.provinces[id], b); return (r.ok, r.reason); }, $"{d.name} {Js.Str(lv)} queued in {p.name}."), "small" + (ch.ok ? " primary" : ""), ch.ok ? null : ch.reason, !ch.ok)));
        }
        left.Kids.Add(Section(d.name, T(d.desc, "small"), tbl));
        var right = Col(H3("Under construction"));
        bool any = false;
        foreach (var pid in k.provinces)
        {
            var p = s.provinces[pid]; if (p.queue.Count == 0) continue; any = true; int id = pid;
            right.Kids.Add(Card(T(p.name, "gold"), p.queue.Select((q, i) => RowC("nowrap",
                Col(T($"{C.BUILDINGS[q.b].name} → {Js.Str(q.level)}", "small"), i == 0 ? BarV(q.days - q.left, q.days, "green") : null).Cl("grow"),
                T($"{Js.Str(Math.Ceiling(q.left))}d", "small"),
                Btn("✕", () => c.Act("cancelBuild", w => { var r = Construction.cancelBuilding(w, Me(w), w.provinces[id], i); return (r.ok, r.reason); }, null), "small", "Cancel")))));
        }
        if (!any) right.Kids.Add(T("Nothing is being built.", "muted"));
        var idle = k.provinces.Where(pid => s.provinces[pid].queue.Count == 0).Select(pid => s.provinces[pid].name).ToList();
        if (idle.Count > 0) right.Kids.Add(T("Idle provinces: " + string.Join(", ", idle), "small muted"));
        return Cols(left.W(620), right.W(380));
    }

    // ---------------------------------------------------------------- research
    static readonly Dictionary<string, string> CAT_NAME = new() { ["economy"] = "Economy", ["military"] = "Military", ["admin"] = "Administration", ["intel"] = "Diplomacy & Intelligence" };
    static UNode Research_(World s, UiCtx c, int _)
    {
        var k = Me(s); if (k == null) return T("No realm.", "muted");
        var rates = Imperium.Sim.Research.researchRates(s, k);
        var root = Col(T("Civil points come from Universities, military points from the War Academy and Barracks (the capital counts fully, other provinces at half). Each track studies one technology at a time; queued ones start by themselves. From level 4 a technology needs a University or War Academy one level below it.", "small muted"));
        var cols = Cols();
        foreach (var (track, label) in new[] { ("civil", "Civil"), ("military", "Military") })
        {
            double rate = rates[track]; var r = track == "civil" ? k.research?.civil : k.research?.military;
            double Eta(double need) => Math.Ceiling(need / Math.Max(0.01, rate));
            var col = Col();
            string tr = track;
            col.Kids.Add(Section($"{label} research · {rate.ToString("F1", System.Globalization.CultureInfo.InvariantCulture)} points a day", r != null
                ? Col(RowC("nowrap", T($"{C.TECHS[r.id].name} {Js.Str(r.level)}", "gold").Cl("grow"), T($"{Num(Math.Floor(r.progress))} / {Num(r.need)} · {Js.Str(Eta(r.need - r.progress))} days ({Util.fmtDate(s.day + Eta(r.need - r.progress))})", "small")),
                    BarV(r.progress, r.need, "green"), T(TechEffectLine(k, r.id, r.level - 1), "small muted"),
                    Row(Btn("Cancel", () => c.Act("cancelResearch", w => { Imperium.Sim.Research.cancelResearch(w, Me(w), tr); return (true, null); }, null), "small", "Half of the resources are refunded.")))
                : T("Idle: choose a technology below.", "warn")));
            var q = (k.researchQueue ?? new()).Where(t => C.TECHS[t]?.track == track).ToList();
            if (q.Count > 0) col.Kids.Add(Card(Row(T("Queue:", "gold"), q.Select(t => Btn($"{C.TECHS[t].name} ✕", () => c.Act("unqueue", w => { Me(w).researchQueue.Remove(t); return (true, null); }, null), "small", "Click to remove")))));
            var avail = new List<(string t, TECHS_T d, double L, Imperium.Sim.Research.Check ch, bool busy)>(); var locked = new List<(string t, TECHS_T d, double L, Imperium.Sim.Research.Check ch)>(); var done = new List<string>();
            foreach (var t in C.TECH_IDS)
            {
                var d = C.TECHS[t]; if (d.track != track) continue;
                double L = k.techs.Get(t, 0); var ch = Imperium.Sim.Research.canResearch(s, k, t);
                if (L >= d.max) { done.Add(t); continue; }
                bool busy = !ch.ok && (ch.reason ?? "").Contains("busy");
                if (ch.ok || busy || System.Text.RegularExpressions.Regex.IsMatch(ch.reason ?? "", "Not enough resources|debt")) avail.Add((t, d, L, ch, busy)); else locked.Add((t, d, L, ch));
            }
            avail = avail.OrderBy(a => a.ch.pts).ThenBy(a => a.t, StringComparer.Ordinal).ToList();
            var av = Section($"Available ({avail.Count})");
            foreach (var (t, d, L, ch, busy) in avail)
            {
                string tt = t; bool queued = k.researchQueue?.Contains(t) ?? false;
                av.Kids.Add(Card(RowC("nowrap", T(d.name, "gold", d.desc).Cl("grow"), T($"{CAT_NAME.GetValueOrDefault(d.cat, d.cat)} · level {Js.Str(L)} / {Js.Str(d.max)}", "small muted")),
                    T(TechEffectLine(k, t, L), "small muted"),
                    MilestoneRows(k, t),
                    Row(CostList(ch.cost, k.res), T($"{Num(ch.pts)} points · about {Js.Str(Eta(ch.pts))} days", "small muted"),
                        busy ? Btn(queued ? "Queued" : "Queue", () => c.Act("queueResearch", w => { var K = Me(w); K.researchQueue ??= new(); if (!K.researchQueue.Contains(tt)) K.researchQueue.Add(tt); return (true, null); }, null), "small", null, queued)
                             : Btn($"Research {Js.Str(Imperium.Sim.Research.nextLevel(k, t))}", () => c.Act("research", w => { var x = Imperium.Sim.Research.startResearch(w, Me(w), tt); return (x.ok, x.reason); }, $"Research started: {d.name} {Js.Str(ch.level)}."), "small" + (ch.ok ? " primary" : ""), ch.ok ? null : ch.reason, !ch.ok)),
                    !ch.ok && !busy ? T(ch.reason, "small bad") : null));
            }
            col.Kids.Add(av);
            if (locked.Count > 0) col.Kids.Add(Section($"Locked ({locked.Count})", locked.Select(x => RowC("nowrap", T($"{x.d.name} {Js.Str(x.L + 1)}", "small").Cl("grow"), T(x.ch.reason, "small bad")).Tip(x.d.desc).Cl("dim"))));
            if (done.Count > 0) col.Kids.Add(Section($"Complete ({done.Count})", Row(done.Select(t => T($"{C.TECHS[t].name} {Js.Str(C.TECHS[t].max)}", "small gold", C.TECHS[t].desc)))));
            cols.Kids.Add(col.W(520));
        }
        root.Kids.Add(cols);
        return root;
    }

    // ---------------------------------------------------------------- effect text (build.js)
    static readonly Dictionary<string, string> MOD_LABEL = new()
    {
        ["recruitCost"] = "recruiting cost", ["templePower"] = "temple power", ["civilResearch"] = "civil research", ["milResearch"] = "military research", ["relationsSameFaith"] = "relations with the same faith",
        ["happiness"] = "happiness", ["infAtt"] = "infantry attack", ["rangedAtt"] = "ranged attack", ["cavAtt"] = "cavalry attack", ["unitHp"] = "troop hit points", ["morale"] = "morale", ["trainTime"] = "training time",
        ["food"] = "food", ["wood"] = "wood", ["stone"] = "stone", ["iron"] = "iron", ["storage"] = "storage", ["trade"] = "trade", ["marketFee"] = "market fee", ["speed"] = "army speed", ["transport"] = "transport",
        ["buildTime"] = "build time", ["buildCost"] = "build cost", ["popGrowth"] = "births", ["mortality"] = "mortality", ["antiCav"] = "damage vs cavalry", ["siegeDmg"] = "wall damage", ["fortHp"] = "wall strength",
        ["upkeep"] = "upkeep", ["supply"] = "supply range", ["recover"] = "casualty recovery", ["flank"] = "flanking", ["tax"] = "tax", ["overextension"] = "overextension penalty", ["colonyEff"] = "colony efficiency",
        ["stability"] = "stability", ["rebellion"] = "rebellion risk", ["housing"] = "housing", ["tribute"] = "tribute", ["relations"] = "relation growth", ["acceptance"] = "acceptance", ["peaceTerms"] = "peace terms",
        ["intelDecay"] = "intel decay", ["intelAccuracy"] = "intel accuracy", ["colonyRange"] = "colony range", ["adminCap"] = "administrative capacity", ["colonies"] = "colonies", ["vassals"] = "vassal capacity",
        ["spyAtt"] = "espionage level", ["spyDef"] = "counter-espionage level", ["fleeThreshold"] = "morale points of staying power",
    };
    static readonly HashSet<string> FLAT = new() { "morale", "stability", "acceptance", "adminCap", "colonies", "vassals", "spyAtt", "spyDef", "fleeThreshold" };
    static readonly HashSet<string> LINEAR = new() { "adminCap", "colonies", "vassals", "spyAtt", "spyDef", "fleeThreshold" };
    static string Lab(string k) => MOD_LABEL.GetValueOrDefault(k, k);
    static string R1(double x) => Js.Str(Math.Round(x * 10) / 10);
    /// <summary>One modifier as words, e.g. tax 0.1 -> "+10% tax", stability 3 -> "+3 stability".</summary>
    public static string ModText(string k, double v) { bool flat = FLAT.Contains(k) || v == Math.Floor(v); return $"{(v > 0 ? "+" : "")}{(flat ? R1(v) : Js.Str(Math.Round(v * 1000) / 10) + "%")} {Lab(k)}"; }
    static string Per(string k, double x) => $"{(x > 0 ? "+" : "")}{(FLAT.Contains(k) ? R1(x) : Js.Str(Math.Round(x * 1000) / 10) + "%")} {Lab(k)}";
    static string FmtPer(TECHS_T d, double L) => string.Join(", ", d.per.Select(kv => Per(kv.Key, kv.Value * (LINEAR.Contains(kv.Key) ? L : Techs.techTotal(L)))));
    static List<double> Cap(string k) => typeof(MOD_CAPS_T).GetField(k)?.GetValue(C.MOD_CAPS) as List<double>;
    /// <summary>2.0.1 wood/iron milestones of this technology (gold once reached).</summary>
    public static UNode MilestoneRows(Kingdom k, string t)
    {
        var ms = Milestones.of(t).ToList(); if (ms.Count == 0) return null;
        return Col(ms.Select(m => RowC("nowrap", T($"Level {Js.Str(m.level)}", "small " + (k.techs.Get(t, 0) >= m.level ? "gold" : "muted")), T(m.name, "small " + (k.techs.Get(t, 0) >= m.level ? "gold" : "muted"), m.desc), T(m.desc, "small muted").Cl("grow"))).ToArray<object>());
    }
    public static string TechEffectLine(Kingdom k, string t, double L)
    {
        var d = C.TECHS[t]; if (L >= d.max) return $"Total now: {FmtPer(d, L)}.";
        double f = Techs.techLevelFactor(L + 1);
        string next = string.Join(", ", d.per.Select(kv => Per(kv.Key, kv.Value * (LINEAR.Contains(kv.Key) ? 1 : f))));
        var caps = d.per.Where(kv => Cap(kv.Key) != null).Select(kv => { var cp = Cap(kv.Key); return $"{Lab(kv.Key)} capped at {Js.Str(Math.Round((cp[0] < 0 && kv.Value < 0 ? cp[0] : cp[1]) * 100))}% overall"; }).ToList();
        return $"Next level: {next}.{(L > 0 ? " Total now: " + FmtPer(d, L) + "." : "")}{(caps.Count > 0 ? " " + string.Join("; ", caps) + "." : "")}";
    }
}
