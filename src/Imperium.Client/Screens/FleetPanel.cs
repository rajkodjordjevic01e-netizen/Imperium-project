using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;
using static Imperium.Data.C;

namespace Imperium.Client.Screens;

/// <summary>1.4.7 ui/fleetui.js: the fleet side panel, the harbor's Ships tab and the embark / land rows of the army
/// panel. Built on the sim thread inside ReadScope; every order goes through UiCtx.</summary>
public static class FleetPanel
{
    public static string ShipGlyph(string t) => t == "heavy" ? "⛵⛵" : t == "medium" ? "⛵" : "⛴";

    /// <summary>The panel, or null when the fleet is gone or hidden (the caller falls back to the province).</summary>
    public static UNode Build(World s, UiCtx c, int id)
    {
        using var _ro = ReadScope.Enter();
        var f = s.fleets?[id];
        if (f == null || !MapMarks.VisibleFleet(s, f)) return null;
        var me = c.Me is int m && m < s.kingdoms.Count ? s.kingdoms[m] : null;
        bool mine = me != null && f.owner == me.id;
        var loc = s.provinces[f.loc];
        var el = Col();
        el.Kids.Add(Title(f.name ?? "Fleet"));
        el.Kids.Add(Row(f.owner < 0 ? T("Pirates", "muted") : KChip(s, f.owner), T("· off", "muted"),
            Btn(loc.name, () => { c.SelectFleet(-1); c.SelectProvince(f.loc); }, "small", "Show the province"), T($"({WATER_NAMES[Fleets.waterAt(loc)]})", "muted")));
        string status = "At anchor";
        if (f.path.Count > 0) status = $"Sailing to {s.provinces[f.path[^1]].name} · {Js.Str(Fleets.sailDays(s, f))} days";
        else if (loc.controller == f.owner && Economy.lvl(loc, "harbor") > 0) status = "In harbor (repairing)";
        el.Kids.Add(Card(Row(T(status), f.task != null ? T($"[{f.task.type}]", "small muted") : null)));
        var fl = Fleets.flagshipType(f);
        el.Kids.Add(Kv("Ships", Num(Fleets.shipCount(f)), "Fighting power", Num(Math.Round(Fleets.fleetPower(s, f, null))),
            "Speed", $"{Fleets.fleetSpeed(s, f):F1} leagues/day".Replace(',', '.'),
            "Morale", RowC("nowrap", T(Js.Str(Math.Round(f.morale))), BarV(f.morale, 100, f.morale < 40 ? "red" : "green")),
            "Troops aboard", $"{Num(Fleets.carried(s, f))} / {Num(Fleets.capacity(f))}",
            "Flagship", fl != null ? T(SHIPS[fl].name + (f.flagshipAfloat ? "" : " (lost, a new one is named)"), null,
                $"The flagship has +{Js.Str(NAVAL["flagshipHull"] * 100)}% hull and steadies the crews (+{Js.Str(NAVAL["flagshipMorale"])} morale). If it sinks, the fleet breaks off the battle.") : T("—")));
        var tbl = Grid(4, T("Ship", "muted"), T("Count", "muted"), T("Hull", "muted"), T("Best in", "muted"));
        foreach (var t in SHIP_TYPES)
        {
            double n = f.ships.Get(t, 0); if (n <= 0) continue;
            double max = n * SHIPS[t].hull, hp = max - (f.dmg?.Get(t, 0) ?? 0);
            tbl.Kids.Add(T(ShipGlyph(t) + " " + SHIPS[t].name, null, SHIPS[t].desc)); tbl.Kids.Add(T(Js.Str(n)));
            tbl.Kids.Add(T(Js.Str(Math.Round(100 * hp / max)) + "%")); tbl.Kids.Add(T(WATER_NAMES[SHIPS[t].home]));
        }
        el.Kids.Add(tbl);
        if (f.cargo.Count > 0)
        {
            var row = Row(T("Aboard:", "small"));
            foreach (var aid in f.cargo) { var a = s.armies[aid]; if (a == null) continue; int x = a.id; row.Kids.Add(Btn($"{a.name} ({Num(Combat.unitCount(a.units))})", () => { c.SelectFleet(-1); c.SelectArmy(x); c.Refresh(); }, "small")); }
            el.Kids.Add(row);
        }
        if (!mine) { var k = s.K(f.owner); if (k != null) el.Kids.Add(ArmyPanel.KingdomCard(s, c, k)); return el; }
        int fid = f.id;
        // admiral
        var adm = f.admiral != null ? s.chars[f.admiral.Value] : null;
        var opts = new List<(string, string, string)> { ("", "— no admiral —", null) };
        if (adm != null) opts.Add((Js.Str(adm.id), ArmyPanel.CharLabel(s, me, adm, "martial"), null));
        foreach (var ch in Chars.availableForPost(s, me, "command")) if (ch.id != f.admiral) opts.Add((Js.Str(ch.id), ArmyPanel.CharLabel(s, me, ch, "martial"), null));
        el.Kids.Add(Field("Admiral", Select(opts, adm != null ? Js.Str(adm.id) : "", v =>
        {
            if (v == "") c.Act("releaseAdmiral", w => { var x = w.fleets?[fid]; if (x != null) Fleets.releaseAdmiral(w, x); return (true, null); }, null);
            else { int cid = int.Parse(v); c.Act("assignAdmiral", w => { var x = w.fleets?[fid]; if (x == null) return (false, "The fleet is gone."); var r = Fleets.assignAdmiral(w, x, cid); return (r.ok, r.reason); }, "Admiral appointed."); }
        }), $"Each point of martial skill adds {Js.Str(NAVAL["admiralPerMartial"] * 100)}% fighting power."));
        // orders
        var armiesHere = s.armies.Values().Where(a => a.owner == f.owner && a.loc == f.loc && a.embarked == null).ToList();
        var box = Row(
            Btn(c.MoveMode ? "Pick destination… (Esc)" : "Sail", () => c.SetMoveMode(!c.MoveMode), "primary" + (c.MoveMode ? " active" : ""),
                "Click a coastal or river province on the map (or right-click it while the fleet is selected)."),
            f.path.Count > 0 ? Btn("Drop anchor", () => c.Act("anchor", w => { var x = w.fleets?[fid]; if (x != null) { x.path = new(); x.progress = 0; x.task = null; } return (true, null); }, null)) : null,
            f.cargo.Count > 0 && f.path.Count == 0 ? LandBtn(s, c, f, null, "Land troops", "Put the troops ashore here.", "Troops landed.") : null);
        foreach (var a in armiesHere)
        {
            var ce = Fleets.canEmbark(s, a, f); int aid = a.id; string an = a.name;
            box.Kids.Add(Btn($"Embark {a.name}", () => c.Act("embark", w => { var x = w.fleets?[fid]; var y = w.armies[aid]; if (x == null || y == null) return (false, "Gone."); var r = Fleets.embark(w, y, x); return (r.ok, r.reason); }, $"{an} embarked."),
                null, ce.ok ? $"Take {Num(Combat.unitCount(a.units))} soldiers aboard." : ce.reason, !ce.ok));
        }
        box.Kids.Add(Btn("Return to port", () => c.Act("retreatFleet", w => { var x = w.fleets?[fid]; if (x != null) Fleets.retreatFleet(w, x); return (true, null); }, null), null, "Sail to the nearest own harbor."));
        box.Kids.Add(Btn("Rename", () => { c.Vals["frename:" + fid] = f.name ?? ""; c.Refresh(); }));
        box.Kids.Add(Btn("Scuttle", () => { c.Vals["scuttle:" + fid] = "1"; c.Refresh(); }, "danger"));
        el.Kids.Add(H4("Orders")); el.Kids.Add(box);
        if (c.Val("frename:" + fid) is string nm)
            el.Kids.Add(Card(Field("Rename fleet", Input(nm, t => c.Vals["frename:" + fid] = t, "Name", () => { })),
                Row(Btn("Save", () =>
                {
                    var t = (c.Val("frename:" + fid) ?? "").Trim(); c.Vals.TryRemove("frename:" + fid, out _);
                    if (t.Length > 0) c.Act("renameFleet", w => { var x = w.fleets?[fid]; if (x != null) x.name = t.Length > 40 ? t[..40] : t; return (true, null); }, null); else c.Refresh();
                }, "primary small"), Btn("Cancel", () => { c.Vals.TryRemove("frename:" + fid, out _); c.Refresh(); }, "small"))));
        if (c.Val("scuttle:" + fid) != null)
            el.Kids.Add(Card(T("Scuttle fleet?", "warn"), T($"{Js.Str(Fleets.shipCount(f))} ships will be broken up.{(f.cargo.Count > 0 ? " Troops aboard are put ashore first." : "")}", "small"),
                Row(Btn("Scuttle", () =>
                {
                    c.Vals.TryRemove("scuttle:" + fid, out _);
                    c.Act("scuttle", w =>
                    {   // fleetui.js: land the troops, free the rest, release the admiral, remove the fleet
                        var x = w.fleets?[fid]; if (x == null) return (false, "The fleet is gone.");
                        if (x.cargo.Count > 0) Fleets.land(w, x);
                        foreach (var aid in x.cargo) { var a = w.armies[aid]; if (a != null) a.embarked = null; }
                        Fleets.releaseAdmiral(w, x); w.fleets.Remove(fid);
                        c.SelectFleet(-1);
                        return (true, null);
                    }, "Fleet scuttled.");
                }, "danger small"), Btn("Keep", () => { c.Vals.TryRemove("scuttle:" + fid, out _); c.Refresh(); }, "small"))));
        if (f.path.Count > 0) el.Kids.Add(T("Route: " + string.Join(" → ", f.path.Select(pid => s.provinces[pid].name)), "small muted"));
        return el;
    }

    static UNode LandBtn(World s, UiCtx c, Fleet f, int? armyId, string label, string tip, string done)
    {
        var cl = Fleets.canLand(s, f, armyId != null ? s.armies[armyId.Value] : null); int fid = f.id;
        return Btn(label, () => c.Act("land", w => { var x = w.fleets?[fid]; if (x == null) return (false, "The fleet is gone."); var r = Fleets.land(w, x, armyId); return (r.ok, r.reason); }, done),
            "small", cl.reason ?? tip, !cl.ok);
    }

    /// <summary>fleetui.js shipyardTab: slipways, one card per ship type with an amount, fleets in port.</summary>
    public static UNode ShipsTab(World s, UiCtx c, Kingdom me, Province p)
    {
        var el = Col();
        double H = Economy.lvl(p, "harbor");
        el.Kids.Add(T($"Harbor level {Js.Str(H)}. Light ships need Harbor 1, Medium 4, Heavy 7. Ship upkeep is paid monthly in gold. A hostile fleet in port blockades the yard.", "small muted"));
        int pid = p.id;
        if (p.shipQueue?.Count > 0)
        {
            el.Kids.Add(H4("On the slipways"));
            for (int i = 0; i < p.shipQueue.Count; i++)
            {
                var q = p.shipQueue[i]; int qi = i; var S = SHIPS[q.type];
                el.Kids.Add(Card(Row(Col(T($"{Js.Str(q.count)} × {S.name}"), BarV(S.days - q.left, S.days, "green")).Cl("grow"), T($"{Js.Str(Math.Ceiling(q.left))}d", "small"),
                    Btn("✕", () => c.Act("cancelShips", w => { Fleets.cancelShips(w, w.kingdoms[me.id], w.provinces[pid], qi); return (true, null); }, null), "small", "Cancel (75% refund)"))));
            }
        }
        foreach (var t in SHIP_TYPES)
        {
            var S = SHIPS[t]; string key = "ships:" + t;
            int n = int.TryParse(c.Val(key, "1"), out var v) ? Math.Clamp(v, 1, 20) : 1;
            var cb = Fleets.canBuildShips(s, me, p, t, n);
            var cost = (cb as Fleets.BuildRes)?.cost ?? Fleets.shipCost(t, n, me);
            string tt = t; int nn = n;
            el.Kids.Add(Card(Row(T(ShipGlyph(t) + " " + S.name, "b grow", S.desc), T($"Harbor {Js.Str(S.harbor)}", "small muted")),
                T($"Attack {Js.Str(S.att)} · Hull {Js.Str(S.hull)} · Carries {Js.Str(S.carry)} · {Js.Str(S.speed)} leagues/day · {Js.Str(S.days)} days · upkeep {Js.Str(S.upkeep)} gold/month · best on {WATER_NAMES[S.home].ToLowerInvariant()} (×{Js.Str(NAVAL["homeWaterMult"])})", "small"),
                Row(Input(Js.Str(n), x => { if (int.TryParse(x, out var y) && y > 0) c.Vals[key] = Js.Str(Math.Min(20, y)); }, "1-20", () => c.Refresh()).W(56), CostList(cost, me.res),
                    Btn("Build", () => c.Act("buildShips", w => { var r = Fleets.buildShips(w, w.kingdoms[me.id], w.provinces[pid], tt, nn); return (r.ok, r.reason); }, $"{nn} {S.name}{(nn > 1 ? "s" : "")} ordered at {p.name}."),
                        "small primary", cb.ok ? "Lay down the keels." : cb.reason, !cb.ok))));
        }
        var docked = Fleets.fleetsAt(s, p.id).Where(f => f.owner == me.id).ToList();
        if (docked.Count > 0)
        {
            el.Kids.Add(H4("Fleets here"));
            foreach (var f in docked) { int fid = f.id; el.Kids.Add(Card(Row(Btn(f.name, () => c.SelectFleet(fid), "small"), T($"{Js.Str(Fleets.shipCount(f))} ships", "small")))); }
        }
        return el;
    }

    /// <summary>fleetui.js armyNavalRows: aboard status with Land here, or Embark buttons for own fleets in port.</summary>
    public static List<UNode> ArmyRows(World s, UiCtx c, Army a)
    {
        var o = new List<UNode>();
        if (a.embarked != null)
        {
            var f = s.fleets?[a.embarked.Value];
            int fid = f?.id ?? -1;
            o.Add(Card(Row(T("Aboard"), f != null ? Btn(f.name, () => { c.SelectArmy(-1); c.SelectFleet(fid); }, "small") : T("a fleet"),
                f != null && f.path.Count == 0 ? LandBtn(s, c, f, a.id, "Land here", "Put this army ashore here.", $"{a.name} landed.") : null)));
            return o;
        }
        foreach (var f in Fleets.fleetsAt(s, a.loc).Where(x => x.owner == a.owner))
        {
            var ce = Fleets.canEmbark(s, a, f); int fid = f.id, aid = a.id; string an = a.name, fn = f.name;
            o.Add(Btn($"Embark on {f.name}", () => c.Act("embark", w => { var x = w.fleets?[fid]; var y = w.armies[aid]; if (x == null || y == null) return (false, "Gone."); var r = Fleets.embark(w, y, x); return (r.ok, r.reason); }, $"{an} embarked on {fn}."),
                null, ce.ok ? $"Board {f.name} ({Js.Str(Fleets.capacity(f) - Fleets.carried(s, f))} berths free)." : ce.reason, !ce.ok));
        }
        return o;
    }
}
