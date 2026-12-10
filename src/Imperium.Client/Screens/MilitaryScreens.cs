using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;

namespace Imperium.Client.Screens;

/// <summary>Military hub (1.4.7 screens/military.js): armies &amp; garrisons overview, battle reports, one report.</summary>
public static class MilitaryScreens
{
    public static void Register(Dictionary<string, ScreenDef> d)
    {
        d["military"] = new ScreenDef { Title = "Military", Render = Military };
        d["battles"] = new ScreenDef { Title = "Battle Reports", Render = Battles, Header = BattlesHeader };
        d["report"] = new ScreenDef { Title = "Battle Report", Render = Report };
    }

    static UNode Section(string title, params object[] kids) => Card(H4(title), kids);

    static UNode Military(World s, UiCtx c, int _)
    {
        var k = s.K(s.playerId); if (k == null) return T("No realm.", "muted");
        var root = Col();
        var armies = Armies.armiesOf(s, k.id);
        var tbl = Table(Th(new[] { "Army", "Location", "Men", "Strength", "Morale", "Supply", "General", "Status" }.Select(t => T(t, "muted"))));
        foreach (var a in armies)
        {
            var g = a.general != null ? s.chars[a.general.Value] : null; int aid = a.id;
            string status = a.path.Count > 0 ? $"→ {s.provinces[a.path[^1]].name} ({Js.Str(Armies.estimateDays(s, a))}d)" : a.siegeOf != null ? $"besieging {s.provinces[a.siegeOf.Value].name}"
                : a.task?.type == "pillage" ? "pillaging" : a.stance == "attack" ? "aggressive" : "holding";
            int loc = a.loc;
            tbl.Kids.Add(Tr(() => { c.CloseScreen(); c.SelectArmy(aid); c.CenterOn(loc); }, T(a.name), T(s.provinces[a.loc].name), T(Num(Combat.unitCount(a.units)), "right"),
                T(Num(Combat.strength(a.units, k.mods)), "right"), T(Js.Str(Math.Round(a.morale)), "right" + (a.morale < 40 ? " bad" : "")), T(Js.Str(Math.Round(a.supply * 100)) + "%", "right" + (a.supply < 0.4 ? " bad" : "")),
                g != null ? T(g.name) : T("—", "muted"), T(status, "small")));
        }
        var cap = Armies.armyCaps(s, k);
        root.Kids.Add(Section($"Field armies ({armies.Count} of {Js.Str(cap.count)}, up to {Num(cap.size)} men each)",
            armies.Count > 0 ? tbl : T("You have no field armies. Recruit troops in a province (Recruit tab) or form an army from a garrison.", "muted"),
            T("Each Palace level adds 1,000 men per army; every 3 War Academy levels add one more army. Recruits with no room in an army join the garrison.", "small muted"),
            T("Select an army on the map, then right-click a province to march. Marching into enemy land with an aggressive stance besieges fortresses and occupies provinces. Armies outside friendly land pay 50% more upkeep and need supply.", "small muted")));
        // 2.0: fleets alongside the armies (1.4.7 had them only on the map and in the fleet panel)
        var fleets = s.fleets.Values().Where(f => f.owner == k.id).ToList();
        if (fleets.Count > 0)
        {
            var ft = Table(Th(new[] { "Fleet", "Location", "Ships", "Troops aboard", "Morale", "Admiral", "Status" }.Select(t => T(t, "muted"))));
            foreach (var f in fleets)
            {
                int fid = f.id, floc = f.loc; var ad = f.admiral != null ? s.chars[f.admiral.Value] : null;
                double aboard = (f.cargo ?? new()).Sum(x => s.armies[x] is Army ca ? Combat.unitCount(ca.units) : 0);
                string fst = f.path.Count > 0 ? $"→ {s.provinces[f.path[^1]].name}" : f.task?.type ?? "at anchor";
                ft.Kids.Add(Tr(() => { c.CloseScreen(); c.SelectFleet(fid); c.CenterOn(floc); }, T(f.name ?? "Fleet"), T(s.provinces[f.loc].name), T($"{Js.Str(f.ships.Get("light", 0))} / {Js.Str(f.ships.Get("medium", 0))} / {Js.Str(f.ships.Get("heavy", 0))}", "right", "Light / Medium / Heavy"),
                    T(aboard > 0 ? Num(aboard) : "—", "right"), T(Js.Str(Math.Round(f.morale)), "right" + (f.morale < 40 ? " bad" : "")), ad != null ? T(ad.name) : T("—", "muted"), T(fst, "small")));
            }
            root.Kids.Add(Section($"Fleets ({fleets.Count})", ft, T("Click a fleet to select it; right-click a sea or coast to sail. Ships are built in the Ships tab of a coastal province with a Harbor.", "small muted")));
        }
        var gt = Table(Th(new[] { "Province", "Fortress", "Garrison", "Troops", "Training" }.Select(t => T(t, "muted"))));
        foreach (var pid in k.provinces)
        {
            var p = s.provinces[pid]; int id = pid;
            gt.Kids.Add(Tr(() => { c.CloseScreen(); c.Tabs["prov"] = "garrison"; c.SelectProvince(id); }, T(p.name), T(Js.Str(Economy.lvl(p, "fortress")), "right"), T(Num(Economy.garrisonSize(p)), "right"),
                T(UnitsLine(p.garrison), "small"), p.recruitQueue.Count > 0 ? T(string.Join(", ", p.recruitQueue.Select(q => $"{Js.Str(q.count)} {C.UNITS[q.type].name} ({Js.Str(Math.Ceiling(q.left))}d)")), "small") : T("—", "muted")));
        }
        var ups = k.stats.armyUpkeep ?? new NumMap();
        var wars = Wars.warsOf(s, k.id);
        var right = Col(
            Section("Upkeep", Kv("Gold per month", Num(ups.Get("gold", 0) * 30), "Food per month", Num(ups.Get("food", 0) * 30),
                "Share of income", Js.Str(Math.Round(ups.Get("gold", 0) / Math.Max(1, k.stats.prod.Get("gold", 0)) * 100)) + "%"), T("If the treasury runs dry, troops desert.", "small muted")),
            Section("Wars", wars.Count > 0 ? wars.Select(w =>
            {
                int wid = w.id; double sc = w.att.Contains(k.id) ? w.score : -w.score;
                return RowBtn(() => c.OpenScreen("war", wid), T(w.name).Cl("grow"), T($"score {Js.Str(Math.Round(sc))}", sc >= 0 ? "good" : "bad"));
            }) : new[] { T("At peace.", "muted") }),
            Section("Formations", C.FORMATIONS.Select(kv => T($"{kv.Value.name} — {kv.Value.desc}{(kv.Value.tactics > 0 ? $" (Tactics {Js.Str(kv.Value.tactics)})" : "")}", "small" + (k.techs.Get("tactics", 0) < kv.Value.tactics ? " muted" : "")))));
        root.Kids.Add(RowC("cols", Section("Garrisons & training", gt).W(620), right.W(380)));
        root.Kids.Add(Section("Units", T("Unit cards with art come with the battle update (2.0 P7). Stats per man:", "small muted"),
            Table(Th(new[] { "Unit", "Attack", "Defence", "HP", "Morale", "Speed", "Cost" }.Select(t => T(t, "muted"))),
                C.UNIT_IDS.Where(u => !C.UNITS[u].noRecruit).Select(u => { var d = C.UNITS[u]; return Tr(null, T(((ArmyPanel.GLYPH.GetValueOrDefault(u, "") + " ") + d.name).Trim()), T(Js.Str(d.att), "right"), T(Js.Str(d.def), "right"), T(Js.Str(d.hp), "right"), T(Js.Str(d.morale), "right"), T(Js.Str(d.speed), "right"), CostList(d.cost, k.res)); })),
            T("Battles are fought in zones: ranged volleys first, then the centre and flanks clash while reserves refill broken lines. Cavalry flanks, spears and pikes counter cavalry, siege engines break walls. Morale breaks armies before they are destroyed.", "small muted")));
        return root;
    }

    static UNode BattlesHeader(World s, UiCtx c, int _) =>
        c.Me != null ? Check(c.Val("battles.mine", "1") == "1", v => { c.Vals["battles.mine"] = v ? "1" : "0"; c.Refresh(); }, "Only my battles") : null;

    static double ShipsN(NumMap o) => o == null ? 0 : o.Get("light", 0) + o.Get("medium", 0) + o.Get("heavy", 0);

    static UNode Battles(World s, UiCtx c, int _)
    {
        int? me = s.playerId; bool onlyMine = c.Val("battles.mine", "1") == "1";
        var list = Enumerable.Reverse(s.reports).Where(r => (!onlyMine || me == null || r.attK == me || r.defK == me)
            && (!Fog.fogOn(s) || r.attK == me || r.defK == me || Fog.isVisible(s, me, r.pid) || (Fog.knowsKingdom(s, r.attK) && r.defK is int dk && Fog.knowsKingdom(s, dk)))).Take(300).ToList();
        if (list.Count == 0) return T("No battles recorded yet.", "muted");
        var tbl = Table(Th(new[] { "Date", "Battle", "Attacker", "Defender", "Losses", "Victor" }.Select(t => T(t, "muted"))));
        foreach (var r in list)
        {
            int? won = r.winner == "attacker" ? r.attK : r.defK; int id = r.id;
            tbl.Kids.Add(Tr(() => c.OpenScreen("report", id), T(Util.fmtDate(r.day), "small"),
                T(r.kind == "naval" ? $"⛵ Sea battle off {r.place}" : $"{(r.kind == "assault" ? "Assault on" : "Battle of")} {r.place}"), T(r.attName), T(r.defName),
                T(r.kind == "naval" ? $"{Js.Str(ShipsN(r.attacker?.lost))} / {Js.Str(ShipsN(r.defender?.lost))} ships" : $"{Num(Combat.unitCount(r.attacker?.losses))} / {Num(Combat.unitCount(r.defender?.losses))}", "right"),
                T(r.winner == "attacker" ? r.attName : r.defName)).Cl(me != null && won == me ? "me" : null));
        }
        return tbl;
    }

    static UNode Report(World s, UiCtx c, int id)
    {
        var r = s.reports.FirstOrDefault(x => x.id == id);
        if (r == null) return T("This report has been archived.", "muted");
        var root = Col();
        bool naval = r.kind == "naval";
        root.Kids.Add(H3(naval ? $"Sea battle off {r.place}" : $"{(r.kind == "assault" ? "Assault on" : "Battle of")} {r.place}"));
        if (naval) root.Kids.Add(T($"{Util.fmtDate(r.day)} · {C.WATER_NAMES[r.water ?? ""] ?? r.water}{(r.manual ? " · fought by hand" : " · auto-resolved")}{(r.gauge != null ? $" · weather gauge: {(r.gauge == "attacker" ? r.attName : r.defName)}" : "")}", "muted"));
        else root.Kids.Add(T($"{Util.fmtDate(r.day)} · {Nice(r.terrain ?? "")} · {Js.Str(r.rounds)} rounds{(r.fort != null ? $" · fortress level {Js.Str(r.fort.Get("level", 0))}, walls at {Js.Str(Math.Round(r.fort.Get("wallRatio", 0) * 100))}%" : "")}", "muted"));
        root.Kids.Add(T((r.winner == "attacker" ? r.attName : r.defName) + " won" + (r.reason != null ? " — " + r.reason : ""), "gold"));
        UNode Who(int? kid, string name) => kid is int x && x >= 0 ? KChip(s, x) : T(name);
        UNode Side(string title, SideReport x, UNode who)
        {
            if (x == null) return Section(title, who);
            if (naval)
            {
                var nt = Table(Th(new[] { "Ship", "Before", "Sunk", "After" }.Select(t => T(t, "muted"))));
                foreach (var t in new[] { "heavy", "medium", "light" }) { double before = x.start.Get(t, 0), lost = x.lost.Get(t, 0); if (before == 0) continue; nt.Kids.Add(Tr(null, T(C.SHIPS[t].name), T(Js.Str(before), "right"), T(Js.Str(lost), "right bad"), T(Js.Str(before - lost), "right"))); }
                return Section(title, who, Kv("Flagship", x.flagshipSunk ? "sunk" : "afloat", "Soldiers drowned", Num(x.drowned)), nt);
            }
            var tbl = Table(Th(new[] { "Unit", "Before", "Lost", "After" }.Select(t => T(t, "muted"))));
            var types = (x.start?.Keys() ?? new()).Concat(x.losses?.Keys() ?? new()).Distinct();
            foreach (var t in types)
            {
                double before = x.start.Get(t, 0), lost = x.losses.Get(t, 0); if (before == 0 && lost == 0) continue;
                tbl.Kids.Add(Tr(null, T((ArmyPanel.GLYPH.GetValueOrDefault(t, "") + " " + (C.UNITS[t]?.name ?? t)).Trim()), T(Num(before), "right"), T(Num(lost), "right bad"), T(Num(x.survivors != null && x.survivors.Has(t) ? x.survivors[t] : before - lost), "right")));
            }
            return Section(title, who, Kv("Strength", Num(x.strength), "Final morale", Js.Str(x.morale)), tbl);
        }
        root.Kids.Add(RowC("cols", Side("Attacker", r.attacker, Who(r.attK, r.attName)).W(440), Side("Defender", r.defender, Who(r.defK, r.defName)).W(440)));
        if (!naval && r.roundLog?.Count > 1)
            root.Kids.Add(Section(r.manual ? "Average morale every 15 seconds (orange: attacker, blue: defender)" : "Morale by round (orange: attacker, blue: defender)",
                Row(Chart(r.roundLog.Select((l, i) => ((double)i + 1, l.Get("a", 0))), "#e2a35a").W(440), Chart(r.roundLog.Select((l, i) => ((double)i + 1, l.Get("d", 0))), "#6aa0d8").W(440))));
        if (r.recovered != null && r.recovered.Count > 0) root.Kids.Add(T("Field surgeons saved: " + UnitsLine(r.recovered), "small good"));
        int pid = r.pid;
        root.Kids.Add(Row(Btn("← All reports", () => c.OpenScreen("battles")), Btn("Show on map", () => { c.CloseScreen(); c.SelectProvince(pid); c.CenterOn(pid); })));
        return root;
    }
}
