using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;

namespace Imperium.Client;

/// <summary>
/// 1.4.7 ui/topbar.js + app.renderTop: realm badge with flag, then four groups (Treasury · Goods · People · Realm) of
/// labelled figures with their monthly change, trend colours and itemised monthly breakdowns in the tooltips.
/// Built on the sim thread with each frame; clicks open screens through UiCtx.
/// </summary>
public static class TopBarModel
{
    const double M = 30;   // days per month
    const double CRIT = 90; // a stock that runs out within 3 months turns red

    static string Sign(double v) => (v > 0.5 ? "+" : v < -0.5 ? "−" : "") + Num(Math.Abs(Math.Round(v)));

    /// <summary>topbar.js breakdown as tooltip text: one "label: ±value" line per row, then the net and a note.</summary>
    public static string Breakdown(string title, List<(string, double)> rows, bool total = true, bool perMonth = true, string note = "")
    {
        var sb = new System.Text.StringBuilder(title).Append('\n');
        foreach (var (n, v) in rows) if (Math.Abs(v) >= 0.5) sb.Append($"{n}: {Sign(v)}\n");
        if (total) sb.Append($"Net{(perMonth ? " per month" : "")}: {Sign(rows.Sum(r => r.Item2))}\n");
        if (!string.IsNullOrEmpty(note)) sb.Append(note);
        return sb.ToString().TrimEnd();
    }

    static string Trend(double stock, double perMonth, double critDays)
    {
        if (perMonth > 0.5) return "good";
        if (perMonth < -0.5) return stock + perMonth * (critDays / M) < 0 ? "bad" : "warn";
        return null;
    }

    static UNode Chip(string glyph, string label, string value, double? perMonth, string cls, string tip, Action click)
    {
        var body = RowC("nowrap", T(glyph, "gold"),
            Col(T(label, "small muted nw"), T(value, (cls ?? "") + " nw"), perMonth is double d ? T(Sign(d), "small nw " + (d >= 0 ? "good" : "bad")) : T(" ", "small nw")).Cl("tight"));
        var n = click != null ? RowBtn(click, body) : body;
        n.Tip = tip;
        return n;
    }

    public static List<(string, double)> GoldRows(Kingdom k)
    {
        var st = k.stats;
        return new()
        {
            ($"Taxes ({C.TAX_LEVELS[(int)k.taxLevel].name})", st.tax * M),
            ("Markets & harbours", (st.prod.Get("gold", 0) - st.tax) * M),
            ("Trade agreements (last month)", k.lastTradeIncome),
            ("Field armies", -st.fieldGold * M),
            ("Paid garrisons", -st.garrisonGold * M),
            ("Fleets", -st.fleetUpkeep * M),
            ("Building maintenance", -st.maintenance * M),
            ("Corruption (hoard)", -st.treasuryLoss * M),
        };
    }

    public static List<(string, double)> FoodRows(Kingdom k)
    {
        var st = k.stats;
        return new() { ("Farms & fishing", st.prod.Get("food", 0) * M), ("Eaten by people", -st.foodUse * M), ("Eaten by troops", -(st.armyUpkeep?.Get("food", 0) ?? 0) * M), ("Spoilage (last month)", -k.lastSpoiled) };
    }

    // 1.4.6.1: nobles / peasants trend against the figure about a month ago (UI side only, never saved)
    sealed class PopMark { public int day; public double nob, peas, pNob, pPeas; }
    static readonly Dictionary<int, PopMark> marks = new();

    public static UNode Build(World s, UiCtx c, int focus)
    {
        using var _ro = ReadScope.Enter();
        var bar = RowC("nowrap topbar");
        var k = s.playerId is int me ? s.kingdoms[me] : null;
        if (k == null)
        {
            var f = focus >= 0 && focus < s.kingdoms.Count ? s.kingdoms[focus] : null;
            bar.Kids.Add(Col(T("Observer mode", "b nw"), f != null ? T($"following {f.name}", "small muted nw") : null));
            return bar;
        }
        var ruler = s.chars[k.rulerId];
        string title = Culture.rulerTitle(s, k);
        var badge = RowBtn(() => c.OpenScreen("realm", -1), RowC("nowrap", k.flag != null ? FlagImg(k.flag, 27, 18) : Swatch(HexOf(k.color)),
            Col(T(k.name, "b gold nw"), T(title, "small muted nw"))));
        badge.Tip = $"{k.name}\nRuled by {title} {ruler?.name ?? "?"} of {k.dynasty}.\nStability {Js.Str(Math.Round(k.stability))} · Legitimacy {Js.Str(Math.Round(k.legitimacy))} · War exhaustion {Js.Str(Math.Round(k.warExhaustion))}";
        bar.Kids.Add(badge);
        var st = k.stats;
        if (st == null) return bar;
        var gRows = GoldRows(k); double gNet = gRows.Sum(r => r.Item2);
        var treasury = Chip("◉", "Gold", Num(k.res.Get("gold", 0)), gNet, Trend(k.res.Get("gold", 0), gNet, CRIT),
            Breakdown("Gold", gRows, note: $"Treasury {Num(k.res.Get("gold", 0))}. Upkeep is paid at the end of each month ({Num(k.upkeepDue)} owed so far)." + (k.res.Get("gold", 0) < 0 ? "\nIn debt: construction, research and recruitment are suspended; troops desert." : "")),
            () => c.OpenScreen("economy", -1));
        var goods = new List<UNode>();
        var fRows = FoodRows(k); double fNet = fRows.Sum(r => r.Item2), food = k.res.Get("food", 0);
        string daysLeft = fNet < 0 ? $" Runs out in ~{Js.Str(Math.Floor(food / (-fNet / M)))} days." : "";
        goods.Add(Chip("❦", "Food", Num(food), fNet, Trend(food, fNet, CRIT),
            Breakdown("Food", fRows, note: $"Stored {Num(food)} / {Num(k.storage)}. Food is eaten daily.{daysLeft}" + (k.foodShortageDays > 0 ? $"\nFamine for {Js.Str(k.foodShortageDays)} days!" : "")), null));
        foreach (var (r, name, glyph) in new[] { ("wood", "Wood", "♣"), ("stone", "Stone", "◆"), ("iron", "Iron", "⚒") })
        {
            var rows = new List<(string, double)> { (r == "wood" ? "Lumber mills" : r == "stone" ? "Quarries" : "Iron mines", st.prod.Get(r, 0) * M) };
            if (r == "iron") rows.Add(("Armour & shot upkeep", -(st.armyUpkeep?.Get("iron", 0) ?? 0) * M));
            double net = rows.Sum(x => x.Item2), have = k.res.Get(r, 0);
            goods.Add(Chip(glyph, name, Num(have), net, Trend(have, net, CRIT),
                Breakdown(name, rows, note: $"Stored {Num(have)} / {Num(k.storage)}. Build Warehouses to store more." + (r == "iron" ? " Any iron shortfall is bought by the smiths at 1.5× market price." : "")), null));
        }
        double nob = 0; foreach (var pid in k.provinces) nob += Strata.nobles(s.provinces[pid]);
        double peas = st.pop - nob;
        lock (marks)
        {
            if (!marks.TryGetValue(k.id, out var mk) || s.day < mk.day) marks[k.id] = mk = new PopMark { day = s.day, nob = nob, peas = peas, pNob = nob, pPeas = peas };
            if (s.day - mk.day >= M) { mk.pNob = mk.nob; mk.pPeas = mk.peas; mk.nob = nob; mk.peas = peas; mk.day = s.day; }
            double dN = nob - mk.pNob, dP = peas - mk.pPeas;
            string Tr(double d) => d > 0 ? "good" : d < 0 ? "warn" : null;
            var people = new List<UNode>
            {
                Chip("♛", "Nobles", Num(nob), mk.pNob != nob ? dN : null, Tr(dN),
                    $"Nobles\n{Num(nob)} nobles, {nob / Math.Max(1, st.pop) * 100:0.0}% of your {Num(st.pop)} people. Noble troops such as Pikemen and Knights are recruited from them. Change over the last month: {Sign(dN)}.", null),
                Chip("☺", "Peasants", Num(peas), mk.pPeas != peas ? dP : null, Tr(dP),
                    Breakdown("Peasants", new() { ("Working", st.employed), ("Idle", st.unemployed) }, total: false, note: $"{Num(peas)} peasants. Average happiness {Js.Str(Math.Round(st.happiness))}. Change over the last month: {Sign(dP)}."), null),
            };
            var cap = Armies.armyCaps(s, k);
            people.Add(Chip("⚔", "Troops", Num(st.soldiers + st.garrison), null, null,
                Breakdown("Military", new() { ("Field armies", st.soldiers), ("Garrisons", st.garrison) }, total: false,
                    note: $"Up to {Js.Str(cap.count)} field armies of {Num(cap.size)} men each. Gold upkeep {Num((st.armyUpkeep?.Get("gold", 0) ?? 0) * M)} per month including fleets; food {Num((st.armyUpkeep?.Get("food", 0) ?? 0) * M)} per month."),
                () => c.OpenScreen("military", -1)));
            var sb = Economy.stabilityBreakdown(s, k);
            double target = k.stabilityTarget != 0 ? k.stabilityTarget : sb.Sum(x => x.v);
            var realm = new List<UNode>
            {
                Chip("⚖", "Stability", Js.Str(Math.Round(k.stability)), null, target > k.stability + 1 ? "good" : target < k.stability - 1 ? (k.stability < 30 ? "bad" : "warn") : null,
                    Breakdown("Stability", sb.Select(x => (x.label, x.v)).ToList(), total: false, perMonth: false, note: $"Current {Js.Str(Math.Round(k.stability))}, drifting toward {Js.Str(Math.Round(Math.Clamp(target, 0, 100)))}."),
                    () => c.OpenScreen("realm", -1)),
            };
            var pb = Faith.pietyBreakdown(s, k); double pn = pb.Sum(x => x.Item2);
            realm.Add(Chip("✝", "Piety", Num(Math.Floor(k.piety)), pn, null, Breakdown("Piety per month", pb, perMonth: false), () => c.OpenScreen("government", -1)));
            var fed = Treaties.federationOf(s, k.id);
            if (fed?.vault != null)
            {
                double coh = fed.cohesion ?? 70;
                realm.Add(Chip("⛨", "Federation", Js.Str(Math.Round(coh)), null, coh < 40 ? "bad" : null,
                    $"{fed.name}\nCohesion {Js.Str(Math.Round(coh))} (breaks apart below 30).\nVault {Num(fed.vault.gold)} / {Num(Subjects.vaultCap(fed))}, level {Js.Str(fed.vault.level)}.\n{fed.members.Count} members; president {s.K(fed.leader)?.name}.\nClick for the Federation screen.",
                    () => c.OpenScreen("federation", fed.id)));
            }
            UNode Group(IEnumerable<UNode> xs) => RowC("nowrap resgrp", xs.ToArray());
            bar.Kids.Add(Group(new[] { treasury })); bar.Kids.Add(Group(goods)); bar.Kids.Add(Group(people)); bar.Kids.Add(Group(realm));
        }
        return bar;
    }
}
