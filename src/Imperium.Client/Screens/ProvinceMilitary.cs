using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;

namespace Imperium.Client.Screens;

/// <summary>Province Recruit and Garrison tabs (1.4.7 ui/side.js recruitTab, garrisonTab) and the clickable army rows.</summary>
public static class ProvinceMilitary
{
    static readonly string[] TRAINERS = { "barracks", "archery_range", "stables", "siege_workshop", "arsenal" };

    /// <summary>Provinces that give manpower for recruiting here (1.4.2: the player ticks them; default this one).</summary>
    static List<int> From(World s, UiCtx c, Kingdom me, Province p)
    {
        var raw = c.Val("recruitFrom:" + p.id);
        var from = (raw ?? Js.Str(p.id)).Split(',', StringSplitOptions.RemoveEmptyEntries).Select(int.Parse)
            .Where(id => id < s.provinces.Count && s.provinces[id].owner == me.id).Distinct().ToList();
        if (from.Count == 0) from.Add(p.id);
        return from;
    }

    public static UNode Recruit(World s, UiCtx c, Kingdom me, Province p)
    {
        var el = Col();
        var caps = TRAINERS.Where(b => b != "arsenal" || Economy.lvl(p, b) > 0).Select(b => $"{C.BUILDINGS[b].name}: {Num(Armies.trainingCapacity(p, b))}");
        el.Kids.Add(T("Training capacity at once — " + string.Join(" · ", caps), "small muted"));
        int pid = p.id;
        if (p.recruitQueue.Count > 0)
        {
            el.Kids.Add(H4("In training"));
            for (int i = 0; i < p.recruitQueue.Count; i++)
            {
                var q = p.recruitQueue[i]; int qi = i;
                el.Kids.Add(Card(RowC("nowrap",
                    Col(T($"{Num(q.count)} {C.UNITS[q.type].name} → {(Reinforce.targetOfDest(q.dest) is int ta ? s.armies[ta]?.name ?? "army" : q.dest)}"), BarV(q.days - q.left, q.days, "green")).Cl("grow"),
                    T($"{Js.Str(Math.Ceiling(q.left))}d", "small"),
                    Btn("✕", () => c.Act("cancelRecruit", w => { var r = Armies.cancelRecruit(w, w.kingdoms[me.id], w.provinces[pid], qi); return (r.ok, r.reason); }, "Training cancelled (75% refunded)."), "small", "Cancel (75% refund)"))));
            }
        }
        el.Kids.Add(Sep());
        // 1.4.2 (Rajko): choose which provinces give the manpower; the troops train and muster here
        var from = From(s, c, me, p);
        var box = Card(H4("Draw manpower from"), T($"Troops train and gather in {p.name}. Men are taken from the ticked provinces in proportion to what each can spare.", "small muted"));
        var rows = me.provinces.Select(id => s.provinces[id]).Where(q => q.controller == me.id)
            .OrderByDescending(q => q.id == p.id).ThenByDescending(q => Strata.recruitPool(q, "spearman")).ToList();
        foreach (var q in rows)
        {
            bool on = from.Contains(q.id); int qid = q.id;
            var hh = q.baron != null ? Houses.houseOf(s, q.baron) : null;
            string tip = $"Drafting 100 men here costs about {(100 / Math.Max(1, q.pop) * 100 * 0.3):F1} happiness (now {Js.Str(Math.Round(q.happiness))}, unrest {Js.Str(Math.Round(q.unrest))})."
                + (hh != null ? $" {hh.name} gives {Js.Str(Math.Round(Houses.levyFactor(s, q) * 100))}% of its nobles as levies." : "");
            box.Kids.Add(RowC("nowrap",
                Check(on, v =>
                {
                    var cur = new List<int>(from);
                    if (v) { if (!cur.Contains(qid)) cur.Add(qid); } else if (cur.Count > 1) cur.Remove(qid);
                    c.Vals["recruitFrom:" + pid] = string.Join(",", cur); c.Refresh();
                }, q.name + (q.id == p.id ? " (muster)" : "")).Cl("grow"),
                T($"peasants {Num(Strata.recruitPool(q, "spearman"))} · nobles {Num(Strata.recruitPool(q, "knight"))}", "small"),
                T($"happy {Js.Str(Math.Round(q.happiness))}", "small " + (q.happiness < 40 ? "bad" : "muted"))).Tip(tip));
        }
        el.Kids.Add(box);
        foreach (var u in C.UNIT_IDS)
        {
            var d = C.UNITS[u]; if (d.noRecruit) continue;
            int n = c.ValInt("recruitAmount:" + u, 100);
            var chk = Armies.canRecruit(s, me, p, u, n, from);
            bool locked = !chk.ok && chk.reason != null && chk.reason.Contains("Requires");
            string unit = u;
            void Go(string dest)
            {
                int amt = Math.Max(1, c.ValInt("recruitAmount:" + unit, 100));
                var fl = new List<int>(from);
                c.Act("recruit", w => { var r = Armies.recruit(w, w.kingdoms[me.id], w.provinces[pid], unit, amt, dest, fl); return (r.ok, r.reason); }, $"{amt} {d.name} in training.");
            }
            string total = chk.ok && chk.cost != null ? "Total: " + string.Join(", ", chk.cost.Where(kv => kv.Value > 0).Select(kv => $"{Num(kv.Value)} {kv.Key}")) : chk.reason;
            var card = Card(
                RowC("nowrap", UnitCards.Thumb(u, me.flag), ColC(null,
                RowC("nowrap", T(d.name, "gold").Cl("grow"), T($"Atk {Js.Str(d.att)} · Def {Js.Str(d.def)} · HP {Js.Str(d.hp)} · {(chk.days > 0 ? Js.Str(chk.days) : "?")} days", "small muted", "Attack · defence · hit points per man · training time")),
                Row(T("per unit:", "small"), CostList(d.cost, null), (d.pietyCost ?? 0) > 0 ? T($"+ {Js.Str(d.pietyCost ?? 0)} piety", "small") : null),
                T((Strata.isNobleUnit(u) ? "From the nobility: " : "From the peasantry: ") + Num(Armies.drawPool(s, me, p, u, from)) + " available", "small muted")).Cl("grow")),
                locked ? T(chk.reason, "small bad") : RowC("nowrap",
                    Input(Js.Str(n), t => { if (int.TryParse(t, out var v) && v > 0) c.Vals["recruitAmount:" + unit] = Js.Str(v); }, "Men", () => c.Refresh()).W(70),
                    Btn("To army", () => Go("army"), "primary small", total, !chk.ok),
                    Btn("To garrison", () => Go("garrison"), "small", chk.ok ? "Troops join the province garrison." : chk.reason, !chk.ok)),
                !locked && !chk.ok ? T(chk.reason, "small bad") : null);
            if (locked) card.Cl("dim");
            el.Kids.Add(card);
        }
        return el;
    }

    public static UNode Garrison(World s, UiCtx c, Kingdom me, Province p)
    {
        var el = Col();
        var fs = Units.fortressStats(Economy.lvl(p, "fortress"), me.techs.Get("fortification", 0));
        var free = FreeGarrison.freeGarrisonOf(me, p);
        if (free.Count > 0) el.Kids.Add(T("Free from buildings: " + UnitsLine(free), "small good",
            "Each level of Barracks, Archery Range, Stables and Siege Workshop keeps 150 men of its best unit here for free. Lost free troops refill by 10% a month. Other garrison troops cost upkeep."));
        el.Kids.Add(Kv("Fortress level", Js.Str(Economy.lvl(p, "fortress")), "Wall integrity", $"{Num(p.wallHp)} / {Num(fs.wallHp)}", "Fire from the walls", Js.Str(fs.towers),
            "Defence bonus", "×" + fs.defBonus.ToString("F2", System.Globalization.CultureInfo.InvariantCulture), "Garrison", $"{Num(Economy.garrisonSize(p))} / {Num(fs.garrisonCap)}"));
        el.Kids.Add(Sep());
        int pid = p.id;
        var g = Grid(3, T("Unit", "muted"), T("Count", "muted"), T("Move to army", "muted"));
        foreach (var (u, v) in p.garrison)
        {
            if (v <= 0) continue;
            string unit = u, key = $"garr:{pid}:{u}";
            g.Kids.Add(T(C.UNITS[u].name)); g.Kids.Add(T(Num(v)));
            g.Kids.Add(RowC("nowrap", Input(c.Val(key, "0"), t => c.Vals[key] = t, "0", () => c.Refresh()).W(70),
                Btn("all", () => { c.Vals[key] = Js.Str(v); c.Refresh(); }, "small")));
        }
        el.Kids.Add(g);
        el.Kids.Add(Row(Btn("Form field army", () =>
        {
            var want = new Dictionary<string, int>();
            foreach (var kv in c.Vals) if (kv.Key.StartsWith($"garr:{pid}:") && int.TryParse(kv.Value, out var x) && x > 0) want[kv.Key[$"garr:{pid}:".Length..]] = x;
            if (want.Count == 0) return;
            foreach (var k in want.Keys) c.Vals.TryRemove($"garr:{pid}:{k}", out _);
            c.Act("fromGarrison", w =>
            {
                var q = w.provinces[pid]; var units = new NumMap();
                foreach (var (t, x) in want) { double m = Math.Min(q.garrison.Get(t, 0), x); if (m > 0) units[t] = m; }
                if (Combat.unitCount(units) <= 0) return (false, null);
                var r = Armies.fromGarrison(w, w.kingdoms[me.id], q, units);
                if (r.ok) c.SelectArmy(r.army.id);
                return (r.ok, r.reason);
            }, "Troops formed into a field army.");
        }, "primary")));
        el.Kids.Add(T("Garrison troops cost half upkeep and defend the walls during sieges. Field armies can march and fight.", "small muted"));
        return el;
    }

    /// <summary>side.js armyRow: owner dot, name, men, moving/siege; click selects the army.</summary>
    public static UNode ArmyRow(World s, UiCtx c, Army a)
    {
        int id = a.id;
        return RowBtn(() => c.SelectArmy(id),
            a.owner == Armies.BARBARIAN ? Swatch("#5a1a14") : Swatch(HexOf(s.kingdoms[a.owner].color)),
            T(a.name ?? "Army").Cl("grow"), T(Num(Combat.unitCount(a.units)), "muted"),
            a.path.Count > 0 ? T("moving", "small") : a.siegeOf != null ? T("siege", "small bad") : null);
    }
}
