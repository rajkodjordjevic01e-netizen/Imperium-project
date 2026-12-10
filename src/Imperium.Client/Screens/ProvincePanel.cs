using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;

namespace Imperium.Client.Screens;

/// <summary>Right-hand province panel (1.4.7 ui/side.js provincePanel, provinceOverview, queueCard, buildTab).
/// Built on the sim thread; buttons only call UiCtx.</summary>
public static class ProvincePanel
{
    public static UNode Build(World s, UiCtx c, int pid)
    {
        using var _ro = ReadScope.Enter();
        if (pid < 0 || pid >= s.provinces.Count) return T("Click a province or army on the map.", "muted");
        var p = s.provinces[pid];
        var me = c.Me is int m && m < s.kingdoms.Count ? s.kingdoms[m] : null;
        bool mine = me != null && p.owner == me.id;
        var root = Col();
        string geo = $"{Nice(p.terrain)}{(p.river ? " · river" : "")}{(p.coastal ? " · coast" : "")}";
        if (Fog.fogged(s, p.id))
        {
            root.Kids.Add(Title(p.name)); root.Kids.Add(T(geo, "muted"));
            root.Kids.Add(Card(T("Hidden by the fog of war.", "warn"),
                T("You see land within two provinces of your own, around your armies and fleets, the land of your allies and vassals, and realms your spies have scouted in the last three months.", "small muted")));
            return root;
        }
        var ownerK = p.owner != null ? s.kingdoms[p.owner.Value] : null;
        bool isCap = Economy.isCapital(s, p);
        string typeLabel = p.owner != null ? (isCap ? "Capital" : p.colony ? "Colony" : "Province")
            : p.type == "independent" ? $"Free city (level {Js.Str(p.city?.Get("level", 0) ?? 0)})" : p.type == "barbarian" ? "Barbarian camp" : "Unclaimed wilderness";
        root.Kids.Add(Title(p.name + (isCap ? " ♛" : "")));
        root.Kids.Add(T($"{typeLabel} · {geo}{(p.pass ? " · mountain pass" : "")}", "muted"));
        if (ownerK != null) root.Kids.Add(Row(KChip(s, p.owner), p.controller != p.owner && p.controller != null ? Row(T("occupied by", "bad small"), KChip(s, p.controller, true)) : null));
        if (p.siege != null)
        {
            var sg = p.siege;
            root.Kids.Add(Card(T("Under siege", "bad"), Row(T("by"), KChip(s, (int?)sg.by)),
                T($"Since {Util.fmtDate(sg.start)} · walls {Num(p.wallHp)} / {Num(sg.wallMax)} · supplies {Math.Round(sg.supplies)} days", "small"), BarV(p.wallHp, Math.Max(1, sg.wallMax), "red")));
        }
        if (ownerK != null)
        {
            double housing = Economy.housingOf(s, p, ownerK);
            var here0 = Armies.armiesAt(s, p.id).Where(a => a.owner == p.owner).ToList();
            root.Kids.Add(Row(
                T($"Pop {Num(p.pop)}" + (housing > 0 ? $" / {Num(housing)}" : ""), p.pop > housing && housing > 0 ? "warn" : null, "Population / shelter"),
                T($"☺ {Math.Round(p.happiness)}", p.happiness < 25 ? "bad" : p.happiness > 60 ? "good" : null, HappyTip(s, p, ownerK)),
                T($"⚑ unrest {Math.Round(p.unrest)}", p.unrest > 50 ? "bad" : null, "Unrest: above 50 risks riots and revolt."),
                T($"fort {Js.Str(Economy.lvl(p, "fortress"))} · {Num(Economy.garrisonSize(p))}", null, "Fortress level · garrison"),
                here0.Count > 0 ? T("⚔ " + (here0.Count > 1 ? here0.Count + " armies" : here0[0].name), null, string.Join(", ", here0.Select(a => a.name))) : null));
        }
        string tab = "overview";
        if (mine)
        {
            var list = new List<(string, string)> { ("overview", "Overview"), ("build", "Build" + (p.queue.Count > 0 ? $" ({p.queue.Count})" : "")),
                ("recruit", "Recruit" + (p.recruitQueue.Count > 0 ? $" ({p.recruitQueue.Count})" : "")), ("garrison", "Garrison") };
            if (p.coastal) list.Add(("ships", "Ships" + (p.shipQueue?.Count > 0 ? $" ({p.shipQueue.Count})" : "")));
            var t = Tabs(c, "prov", list.ToArray());
            root.Kids.Add(t); tab = t.Key;
            if (tab != "build" && p.queue.Count > 0) root.Kids.Add(QueueCard(s, c, me, p, true));
        }
        if (tab == "overview") root.Kids.Add(Overview(s, c, me, p));
        if (tab == "build") root.Kids.Add(BuildTab(s, c, me, p));
        if (tab == "recruit") root.Kids.Add(ProvinceMilitary.Recruit(s, c, me, p));
        if (tab == "garrison") root.Kids.Add(ProvinceMilitary.Garrison(s, c, me, p));
        if (tab == "ships") root.Kids.Add(FleetPanel.ShipsTab(s, c, me, p));
        var here = Armies.armiesAt(s, p.id).Where(a => MapMarks.VisibleArmy(s, a)).ToList();
        if (here.Count > 0) root.Kids.Add(Card(H4("Armies here"), here.Select(a => ProvinceMilitary.ArmyRow(s, c, a))));
        var fl = Fleets.fleetsAt(s, p.id).Where(f => MapMarks.VisibleFleet(s, f)).ToList();
        if (fl.Count > 0) root.Kids.Add(Card(H4("Fleets here"), fl.Select(f => { int fid = f.id; return Row(KChip(s, f.owner, true), Btn(f.name, () => c.SelectFleet(fid), "small grow"), T($"{Js.Str(Fleets.shipCount(f))} ships", "small")); })));
        if (ownerK != null && !mine) root.Kids.Add(ArmyPanel.KingdomCard(s, c, ownerK));
        return root;
    }

    static string HappyTip(World s, Province p, Kingdom k)
    {
        var rows = Economy.happinessBreakdown(s, p, k);
        return "Happiness target\n" + string.Join("\n", rows.Select(r => $"{r.label}: {Signed(r.v, 1)}"));
    }

    static UNode Overview(World s, UiCtx c, Kingdom me, Province p)
    {
        var el = Col();
        var k = p.owner != null ? s.kingdoms[p.owner.Value] : null;
        var t = C.TERRAIN[p.terrain];
        var st = p.stats;
        double housing = k != null ? Economy.housingOf(s, p, k) : 0;
        double court = Strata.courtLevels(p);
        el.Kids.Add(Kv(
            "Population", T(Num(p.pop) + (k != null ? $" / {Num(housing)} shelter" : ""), k != null && p.pop > housing ? "warn" : null,
                k != null ? $"No ceiling: food decides how many people the province can keep. Shelter (base + 2,500 per Houses level): {Num(housing)}; above it people are unhappier, have fewer children and catch disease more easily." : null),
            "Nobility · Peasants", T($"{Num(Strata.nobles(p))} · {Num(Strata.peasants(p))}" + (court > 0 ? $" (+{court * 0.2:0.0}%/month)" : ""), null,
                "Nobles pay twice the tax of a peasant but are few and have fewer children. Pikemen, Knights and Holy Order Knights can only be raised from the nobility."),
            "Happiness", k != null ? Col(T(Math.Round(p.happiness).ToString(), p.happiness < 25 ? "bad" : p.happiness > 60 ? "good" : null, HappyTip(s, p, k)), BarV(p.happiness, 100, p.happiness < 25 ? "red" : "green")) : T("—"),
            "Unrest", k != null ? Col(T(Math.Round(p.unrest).ToString(), p.unrest > 50 ? "bad" : null), BarV(p.unrest, 100, "red")) : T("—"),
            "Faith", T(p.religion != null ? Faith.faithName(s, p.religion) : "—"),
            "Culture", T(p.culture != null ? Culture.cultureName(p.culture) : "—"),
            "Terrain", T(Nice(p.terrain), null, $"Food ×{Js.Str(t.food ?? 1)}, wood ×{Js.Str(t.wood ?? 1)}, stone ×{Js.Str(t.stone ?? 1)}, iron ×{Js.Str(t.iron ?? 1)}, housing ×{Js.Str(t.housing ?? 1)}, defence ×{Js.Str(t.defense ?? 1)}, movement cost ×{Js.Str(t.move ?? 1)}"),
            "Special resource", p.special != null ? T(C.SPECIAL_RESOURCES[p.special].name) : T("none"),
            "Fortress", T($"level {Js.Str(Economy.lvl(p, "fortress"))}"),
            "Garrison", T(Num(Economy.garrisonSize(p))),
            p.devastation > 0.01 ? "Devastation" : null, T(Math.Round(p.devastation * 100) + "%", "bad")));
        if (st != null && k != null)
        {
            el.Kids.Add(Sep());
            el.Kids.Add(H4("Output per month"));
            var g = Row();
            foreach (var r in new[] { "food", "wood", "stone", "iron", "gold" })
                g.Kids.Add(T($"{Nice(r)} {Num(st.prod.Get(r, 0) * 30)}", null, r == "gold" ? $"Per month: tax {Num(st.tax * 30)} + markets {Num((st.prod.Get("gold", 0) - st.tax) * 30)}" : null));
            el.Kids.Add(g);
            el.Kids.Add(T($"Workers {Num(st.employed)} of {Num(st.labor)} able · idle {Num(st.unemployed)} · eats {Num(st.consumption.Get("food", 0) * 30)} food · output worth {Num(st.value * 30)} gold a month", "small muted"));
            if (st.riot) el.Kids.Add(T("Riots: no taxes are collected.", "bad small"));
        }
        if (me != null && p.owner == me.id)
        {
            var tl = C.TAX_LEVELS;
            el.Kids.Add(Sep());
            el.Kids.Add(Field("Local tax rate", Choice(new[] { ("", $"Realm default ({tl[(int)me.taxLevel].name})", (string)null) }.Concat(tl.Select((x, i) => (i.ToString(), x.name, $"{Signed(x.happy)} happiness"))),
                p.taxOverride is double to ? ((int)to).ToString() : "", v =>
                {
                    int pid = p.id;
                    c.Act("tax", w => { w.provinces[pid].taxOverride = v == "" ? null : double.Parse(v); return (true, null); }, null);
                })));
        }
        if (me != null && p.owner == null)
        {
            el.Kids.Add(Sep());
            int pid = p.id, kid = me.id;
            if (p.type == "independent")
            {
                el.Kids.Add(T($"Free city level {Js.Str(p.city?.Get("level", 0) ?? 0)}. Defended by {UnitsLine(p.garrison)} behind a level {Js.Str(Economy.lvl(p, "fortress"))} fortress.", "small"));
                var r = Expansion.canAnnex(s, me, p);
                el.Kids.Add(Row(Btn("Annex peacefully", () => c.Act("annex", w => { var x = Expansion.annex(w, w.kingdoms[kid], w.provinces[pid]); return (x.ok, x.reason); }, $"{p.name} joins your realm."), "primary", r.ok ? "Buy the loyalty of the city council." : r.reason, !r.ok),
                    CostList(r.cost, me.res)));
                if (!r.ok) el.Kids.Add(T(r.reason, "small bad"));
                el.Kids.Add(T("Or conquer it: select an army and right-click the city.", "small muted"));
            }
            else if (p.type == "wild")
            {
                var r = Expansion.canColonize(s, me, p);
                el.Kids.Add(Row(Btn("Found a colony", () => c.Act("colonize", w => { var x = Expansion.colonize(w, w.kingdoms[kid], w.provinces[pid]); return (x.ok, x.reason); }, $"Colonists set out for {p.name}."), "primary",
                    r.ok ? $"Colonists leave from {s.provinces[r.src].name} and arrive in about {Js.Str(r.days)} days." : r.reason, !r.ok), CostList(r.cost, me.res)));
                if (!r.ok) el.Kids.Add(T(r.reason, "small bad"));
            }
            else if (p.type == "barbarian" && p.camp != null)
            {
                el.Kids.Add(T($"{p.camp.name} · {Nice(p.camp.kind)} · level {Js.Str(p.camp.level)}"));
                el.Kids.Add(T("Warriors: " + UnitsLine(p.camp.units), "small"));
                el.Kids.Add(T("Threat", "small")); el.Kids.Add(BarV(p.camp.threat, 100, "red"));
                el.Kids.Add(T("Destroy the camp with an army for loot and prestige. Barbarians raid nearby realms when their threat is high.", "small muted"));
            }
        }
        return el;
    }

    static UNode QueueCard(World s, UiCtx c, Kingdom me, Province p, bool compact)
    {
        var el = compact ? Card() : Col();
        el.Kids.Add(compact ? T($"Construction queue ({p.queue.Count}/{Construction.MAX_QUEUE})", "small gold") : H4($"Construction queue ({p.queue.Count}/{Construction.MAX_QUEUE})"));
        if (p.queue.Count == 0) el.Kids.Add(T("Nothing under construction.", "muted small"));
        int pid = p.id, kid = me.id;
        bool managed = Autonomy.isAutonomous(me, p) && !me.autoManage;
        for (int i = 0; i < p.queue.Count; i++)
        {
            var q = p.queue[i]; int idx = i;
            el.Kids.Add(RowC("nowrap",
                Col(T($"{C.BUILDINGS[q.b].name} → {Js.Str(q.level)}"), i == 0 ? BarV(q.days - q.left, q.days, "green") : T("waiting", "small muted")).Cl("grow"),
                T($"{Math.Ceiling(q.left)}d", "small"),
                i == 0 && !managed ? Btn("⚡", () => c.Act("hurry", w => { var x = Construction.hurryConstruction(w, w.kingdoms[kid], w.provinces[pid]); return (x.ok, x.reason); }, "Construction hurried."), "small",
                    $"Hurry: pay {Num(Construction.hurryCost(s, me, p))} gold to finish now (1.5× the value of the remaining work).") : null,
                Btn("✕", () => c.Act("cancel build", w => { var x = Construction.cancelBuilding(w, w.kingdoms[kid], w.provinces[pid], idx); return (x.ok, x.reason); }, "Construction cancelled."), "small", i == 0 ? "Cancel (60% refund)" : "Cancel (full refund)")));
        }
        return el;
    }

    static string ShortEffect(BUILDINGS_T d)
    {
        string ds = d.desc ?? "";
        var m = System.Text.RegularExpressions.Regex.Match(ds, @":\s*(.+?)(?:\.\s|\.$|$)");
        string t = (m.Success && ds.IndexOf(':') < 40 ? m.Groups[1].Value : ds.Split(". ")[0]).Trim();
        return t.Length > 70 ? t[..68] + "…" : t;
    }

    static UNode BuildTab(World s, UiCtx c, Kingdom me, Province p)
    {
        var el = Col(QueueCard(s, c, me, p, false), Sep());
        if (!me.autoManage && Autonomy.isAutonomous(me, p)) { el.Kids.Add(T(Autonomy.managedReason(s, p), "small muted")); return el; }
        string flt = c.Tab("buildFilter", "now");
        el.Kids.Add(Choice(new[] { ("now", "Can build now", (string)null), ("all", "All", null), ("economy", "Economy", null), ("admin", "Admin", null), ("research", "Research", null), ("military", "Military", null), ("special", "Special", null) },
            flt, v => c.SetTab("buildFilter", v)));
        int shown = 0, pid = p.id, kid = me.id;
        foreach (var cat in new[] { "economy", "admin", "research", "military", "special" })
        {
            if (flt != "now" && flt != "all" && flt != cat) continue;
            var box = Card(H4(Nice(cat)));
            int n = 0;
            foreach (var b in C.BUILDING_IDS)
            {
                var d = C.BUILDINGS[b]; if (d.cat != cat) continue;
                double L = Economy.lvl(p, b), M = Construction.maxLevel(s, p, b);
                var r = Construction.canBuild(s, me, p, b);
                if (!r.ok && L == 0 && r.reason != null && System.Text.RegularExpressions.Regex.IsMatch(r.reason, "capital|coastal", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) continue;
                if (flt == "now" && !r.ok) continue;
                var other = r.cost?.Clone(); other?.Remove("gold");
                string pips = new string('●', (int)Math.Min(L, M)) + new string('○', (int)Math.Max(0, M - L));
                string bid = b, dname = d.name; double lv = r.level;
                box.Kids.Add(RowC("nowrap",
                    Col(Row(T(d.name), T(pips, "small gold", $"Level {Js.Str(L)} of {Js.Str(M)}")),
                        T(ShortEffect(d), "small muted"),
                        CostList(other != null && other.Count > 0 ? other : null, me.res),
                        !r.ok && r.reason != null ? T(r.reason, "small bad") : null).Cl("grow").Tip($"{d.name}\n{d.desc}\nHighest level {Js.Str(d.max)}; {Js.Str(d.max + 1)} in the capital."),
                    Btn($"{(L > 0 ? "▲" : "Build")} {Num(r.cost?.Get("gold", 0) ?? 0)}g · {Js.Str(r.days)}d",
                        () => c.Act("build " + bid, w => { var x = Construction.queueBuilding(w, w.kingdoms[kid], w.provinces[pid], bid); return (x.ok, x.reason); }, $"{dname} level {Js.Str(lv)} queued."),
                        "small" + (r.ok ? " primary" : ""), r.ok ? $"Build level {Js.Str(r.level)}" : r.reason, !r.ok)));
                n++;
            }
            if (n > 0) { el.Kids.Add(box); shown += n; }
        }
        if (shown == 0) el.Kids.Add(T(flt == "now" ? "Nothing can be built here right now (see All for the reasons)." : "Nothing here.", "small muted"));
        return el;
    }
}
