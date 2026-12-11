using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;
using static Imperium.Data.C;

namespace Imperium.Client.Screens;

/// <summary>Right-hand army panel (1.4.7 ui/side.js armyPanel): status, strength, units, general, formation, stance and
/// orders. Built on the sim thread; every change goes through UiCtx so it runs on the sim thread between days.</summary>
public static class ArmyPanel
{
    public static readonly Dictionary<string, string> GLYPH = new()
    {
        ["militia"] = "⚒", ["spearman"] = "↑", ["swordsman"] = "⚔", ["pikeman"] = "⇈", ["man_at_arms"] = "⛨", ["archer"] = "➶", ["crossbowman"] = "⤞",
        ["light_cavalry"] = "♘", ["knight"] = "♞", ["ram"] = "⊓", ["catapult"] = "☄", ["trebuchet"] = "⛬", ["handgunner"] = "⌐", ["pistoleer"] = "♘", ["cannon"] = "◉",
    };

    /// <summary>2.0.3 recruit into this army: raised at the quickest province to reach it, they march out as a column.</summary>
    static UNode RecruitInto(World s, UiCtx c, Kingdom me, Army a)
    {
        int aid = a.id; string key = "rint:" + aid;
        if (Reinforce.isColumn(a)) { var t = s.armies[a.task.target]; return T($"Marching to join {t?.name ?? "its army"}.", "small muted"); }
        if (c.Val(key) == null) return Btn("Recruit into this army", () => { c.Vals[key] = "spearman"; c.Vals[key + ":n"] = "200"; c.Refresh(); }, "small",
            "Raise troops at the nearest province that can train them; they march to the army as a column the enemy can intercept. Cost +3% per day of march (up to +30%); they arrive at 80% morale.");
        string type = c.Val(key); double.TryParse(c.Val(key + ":n") ?? "0", System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var n);
        var types = UNITS.Keys().Where(u => !UNITS[u].noRecruit && (UNITS[u].req?.t == null || UNITS[u].req.t.All(kv => me.techs.Get(kv.Key, 0) >= kv.Value))).ToList();
        var pl = Reinforce.plan(s, me, a, type, n);
        var box = Card(H4("Recruit into this army"),
            Field("Unit", Select(types.Select(u => (u, UNITS[u].name, (string)null)), type, v => { c.Vals[key] = v; c.Refresh(); })),
            Field("Men", Input(n.ToString(System.Globalization.CultureInfo.InvariantCulture), t => c.Vals[key + ":n"] = t, "200", () => c.Refresh())));
        if (pl.from != null)
            box.Kids.Add(T($"Raised in {pl.from.name}: {Js.Str(pl.trainDays)} days of training, then about {Js.Str(pl.travelDays)} days of march. Price +{Js.Str(Math.Round((pl.mult - 1) * 100))}% for the march.", "small"));
        if (pl.cost != null) box.Kids.Add(CostList(pl.cost, me.res));
        if (!pl.ok) box.Kids.Add(T(pl.reason, "small bad"));
        string tp = type; double nn = n;
        box.Kids.Add(Row(Btn("Recruit", () => { c.Vals.TryRemove(key, out _); c.Act("recruitInto", w => { var r = Reinforce.recruit(w, w.K(w.playerId)!, w.armies[aid], tp, nn); return (r.ok, r.ok ? null : r.reason); }, "Recruits are training; they will march to the army."); }, "small primary", pl.ok ? null : pl.reason, !pl.ok),
            Btn("Cancel", () => { c.Vals.TryRemove(key, out _); c.Refresh(); }, "small")));
        return box;
    }

    /// <summary>The panel, or null when the army no longer exists (or is hidden): the caller falls back to the province.</summary>
    public static UNode Build(World s, UiCtx c, int id)
    {
        using var _ro = ReadScope.Enter();
        var a = s.armies[id];
        if (a == null || !MapMarks.VisibleArmy(s, a)) return null;
        var me = c.Me is int m && m < s.kingdoms.Count ? s.kingdoms[m] : null;
        bool mine = me != null && a.owner == me.id;
        var loc = s.provinces[a.loc];
        var el = Col();
        el.Kids.Add(Title(a.name ?? "Army"));
        el.Kids.Add(Row(a.owner == Armies.BARBARIAN ? T("Barbarian warband", "muted") : KChip(s, a.owner), T("· at", "muted"),
            Btn(loc.name, () => { c.SelectArmy(-1); c.SelectProvince(a.loc); }, "small", "Show the province")));
        var k = a.owner >= 0 ? s.K(a.owner) : null;
        double n = Combat.unitCount(a.units);
        string status = "Holding position";
        if (a.path.Count > 0) status = $"Marching to {s.provinces[a.path[^1]].name} · {Js.Str(Armies.estimateDays(s, a))} days";
        else if (a.siegeOf != null) status = $"Besieging {s.provinces[a.siegeOf.Value].name}";
        else if (a.task?.type == "pillage") status = "Pillaging";
        if (a.camp != null)
        {
            // 2.0.4 camps (a march order given while camped waits for the camp to be struck)
            if (a.camp.stage == "setup") status = Camps.fresh(s, a) ? "Pitching camp (exposed: -10% if attacked)" : "Pitching camp";
            else if (a.camp.stage == "break") status = "Striking camp";
            else
            {
                double full = Math.Min(Camps.original(a), k != null ? Armies.armyCaps(s, k).size : 1e9);
                status = n < full - 0.5 ? $"In camp · refilling toward {Num(full)}" + (Camps.rate(s, a) < 1 ? " (half rate: no supply path)" : "") : "In camp · at full strength";
            }
        }
        el.Kids.Add(Card(Row(T(status), a.task != null ? T($"[{a.task.type}]", "small muted") : null)));
        el.Kids.Add(Kv("Soldiers", Num(n), "Strength", Num(Combat.strength(a.units, k?.mods ?? new NumMap())),
            "Speed", $"{Armies.armySpeed(s, a):F1} leagues/day".Replace(',', '.'),
            "Morale", RowC("nowrap", T(Js.Str(Math.Round(Math.Min(100, a.morale)))), BarV(a.morale, 100, a.morale < 40 ? "red" : "green")),
            "Supply", RowC("nowrap", T(Math.Round(a.supply * 100) + "%"), BarV(a.supply, 1, a.supply < 0.4 ? "red" : "")).Tip("Armies in hostile or barren land run out of supply and lose men to attrition.")));
        el.Kids.Add(Composition(s, a, k, mine));
        if (!mine) { if (k != null) el.Kids.Add(KingdomCard(s, c, k)); return el; }
        el.Kids.Add(RecruitInto(s, c, me, a));
        el.Kids.Add(GeneralCard(s, me, a));

        // general
        var g = a.general != null ? s.chars[a.general.Value] : null;
        var opts = new List<(string, string, string)> { ("", "— no general —", null) };
        if (g != null) opts.Add((Js.Str(g.id), CharLabel(s, me, g, "martial"), null));
        var cands = Chars.availableForPost(s, me, "command").ToList();
        var ruler = s.chars[me.rulerId];
        if (ruler != null && ruler.alive && !s.armies.Values().Any(x => x.general == me.rulerId)) cands.Add(ruler);
        foreach (var ch in cands) if (ch.id != a.general && Chars.mayCommand(s, ch, me)) opts.Add((Js.Str(ch.id), CharLabel(s, me, ch, "martial"), null));
        int aid = a.id;
        el.Kids.Add(Field("Change general", Select(opts, g != null ? Js.Str(g.id) : "", v =>
        {
            if (v == "") c.Act("releaseGeneral", w => { var x = w.armies[aid]; if (x != null) Armies.releaseGeneral(w, x); return (true, null); }, null);
            else { int cid = int.Parse(v); c.Act("assignGeneral", w => { var x = w.armies[aid]; if (x == null) return (false, "The army is gone."); var r = Armies.assignGeneral(w, x, cid); return (r.ok, r.reason); }, "General assigned."); }
        })));
        // formation & stance
        double tactics = me.techs.Get("tactics", 0);
        var fopts = FORMATIONS.Select(kv => (kv.Key, kv.Value.name + (tactics < kv.Value.tactics ? $" (Tactics {Js.Str(kv.Value.tactics)})" : ""), tactics < kv.Value.tactics ? "disabled" : null));
        el.Kids.Add(Field("Formation", Select(fopts, a.formation, v => c.Act("formation", w => { var x = w.armies[aid]; if (x != null) x.formation = v; return (true, null); }, null)),
            FORMATIONS[a.formation]?.desc));
        el.Kids.Add(Field("Stance", Select(new[] { ("defend", "Defensive: only fight when attacked", (string)null), ("attack", "Aggressive: besiege & occupy hostile land", null) },
            a.stance == "attack" ? "attack" : "defend", v => c.Act("stance", w => { var x = w.armies[aid]; if (x != null) x.stance = v; return (true, null); }, null))));

        // orders
        var others = Armies.armiesAt(s, a.loc).Where(b => b != a && b.owner == a.owner && b.path.Count == 0).Select(b => b.id).ToList();
        var orders = Row(
            Btn(c.MoveMode ? "Pick destination… (Esc)" : "Move", () => c.SetMoveMode(!c.MoveMode), "primary" + (c.MoveMode ? " active" : ""),
                "Click a destination on the map (or right-click any province while the army is selected)."),
            a.path.Count > 0 ? Btn("Halt", () => c.Act("halt", w => { var x = w.armies[aid]; if (x != null) { x.path.Clear(); x.progress = 0; x.task = null; } return (true, null); }, null)) : null,
            loc.owner != null && loc.owner != a.owner && Armies.hostile(s, a.owner, loc.owner)
                ? Btn("Pillage", () => c.Act("pillage", w => { var x = w.armies[aid]; if (x != null) x.task = new ArmiesTask { type = "pillage", target = x.loc }; return (true, null); }, null), null,
                    "Plunder the province for resources. Angers its people and devastates it.") : null,
            Armies.canAttackProvince(s, a.owner, loc) && a.siegeOf == null && a.path.Count == 0
                ? Btn("Besiege / occupy", () => c.Act("besiege", w => { var x = w.armies[aid]; if (x != null) { x.stance = "attack"; x.task = new ArmiesTask { type = "attack", target = x.loc }; } return (true, null); }, null), null,
                    "Besiege the fortress or occupy the province.") : null,
            others.Count > 0 ? Btn("Merge all here", () => c.Act("merge", w =>
            {
                var x = w.armies[aid]; if (x == null) return (false, "The army is gone.");
                foreach (var bid in others) { var b = w.armies[bid]; if (b != null) Armies.mergeArmies(w, x, b); }
                return (true, null);
            }, null), null, $"Merge {others.Count} other army(ies) here into this one.") : null,
            n > 1 ? Btn("Split in half", () => c.Act("split", w =>
            {
                var x = w.armies[aid]; if (x == null) return (false, "The army is gone.");
                var half = new NumMap(); foreach (var (t, v) in x.units) half[t] = Math.Floor(v / 2);
                var r = Armies.splitArmy(w, x, half);
                if (r.ok) c.SelectArmy(r.army.id);
                return (r.ok, r.reason);
            }, null), null, "Split half of every unit type into a new army.") : null,
            loc.owner == a.owner ? Btn("To garrison", () => c.Act("toGarrison", w =>
            {
                var x = w.armies[aid]; if (x == null) return (false, "The army is gone.");
                var all = new NumMap(); foreach (var (t, v) in x.units) all[t] = v;
                var r = Armies.toGarrison(w, x, all);
                if (w.armies[aid] == null) c.SelectArmy(-1);
                return (r.ok, r.reason);
            }, null), null, "Station these troops in the province garrison (up to fortress capacity).") : null,
            Btn("Rename", () => { c.Vals["rename:" + aid] = a.name ?? ""; c.Refresh(); }),
            Btn("Disband", () => { c.Vals["disband:" + aid] = "1"; c.Refresh(); }, "danger"));
        el.Kids.Add(H4("Orders")); el.Kids.Add(orders);
        foreach (var nr in FleetPanel.ArmyRows(s, c, a)) el.Kids.Add(nr);
        if (c.Val("rename:" + aid) is string nm)
            el.Kids.Add(Card(Field("Rename army", Input(nm, t => c.Vals["rename:" + aid] = t, "Name", () => { })),
                Row(Btn("Save", () =>
                {
                    var t = (c.Val("rename:" + aid) ?? "").Trim(); c.Vals.TryRemove("rename:" + aid, out _);
                    if (t.Length > 0) c.Act("rename", w => { var x = w.armies[aid]; if (x != null) x.name = t.Length > 40 ? t[..40] : t; return (true, null); }, null); else c.Refresh();
                }, "primary small"), Btn("Cancel", () => { c.Vals.TryRemove("rename:" + aid, out _); c.Refresh(); }, "small"))));
        if (c.Val("disband:" + aid) != null)
        {
            bool home = loc.owner == a.owner;
            el.Kids.Add(Card(T("Disband army?", "warn"), T($"{Num(n)} soldiers will go home{(home ? " and rejoin the population" : "")}.", "small"),
                Row(Btn("Disband", () =>
                {
                    c.Vals.TryRemove("disband:" + aid, out _);
                    c.Act("disband", w => { var x = w.armies[aid]; if (x == null) return (false, "The army is gone."); Armies.disband(w, x, w.provinces[x.loc].owner == x.owner); c.SelectArmy(-1); return (true, null); }, "Army disbanded.");
                }, "danger small"), Btn("Keep", () => { c.Vals.TryRemove("disband:" + aid, out _); c.Refresh(); }, "small"))));
        }
        if (a.path.Count > 0) el.Kids.Add(T("Route: " + string.Join(" → ", a.path.Select(pid => s.provinces[pid].name)), "small muted"));
        return el;
    }

    /// <summary>common.js charLabel: name — line and loyalty · kinship · skill · traits · rival.</summary>
    static readonly Dictionary<string, string> CLS_NAME = new() { ["infantry"] = "Infantry", ["ranged"] = "Ranged", ["cavalry"] = "Cavalry", ["siege"] = "Siege" };

    /// <summary>Clean overview of the army (Rajko 2026-12-10): every unit type with men and share, totals by arm, and for your own
    /// armies the monthly upkeep per type and in total (campaign surcharge abroad included, exactly as the treasury charges it).</summary>
    static UNode Composition(World s, Army a, Kingdom k, bool mine)
    {
        double total = Combat.unitCount(a.units);
        bool fedA = a.fed != null; if (fedA) mine = false; // 2.0.1: the Federation Army is the federation's, paid by its vault
        bool away = k != null && s.provinces[a.loc].owner != k.id;
        double mult = away ? ECON.campaignUpkeepMult : 1;
        var rows = a.units.Where(kv => kv.Value > 0 && UNITS.ContainsKey(kv.Key)).OrderByDescending(kv => kv.Value).ToList();
        var head = new List<object> { T("Unit", "muted"), T("Men", "muted right"), T("Share", "muted right") };
        if (mine) head.Add(T("Gold / month", "muted right"));
        var tbl = Grid(mine ? 4 : 3, head.ToArray());
        foreach (var (u, v) in rows)
        {
            var d = UNITS[u];
            tbl.Kids.Add(T((GLYPH.GetValueOrDefault(u, "") + " " + d.name).Trim(), null,
                $"{d.name}\nAttack {Js.Str(d.att)} · defence {Js.Str(d.def)} · hit points {Js.Str(d.hp)} · morale {Js.Str(d.morale)}"));
            tbl.Kids.Add(T(Num(v), "right"));
            tbl.Kids.Add(T(total > 0 ? Math.Round(100 * v / total) + "%" : "-", "right muted"));
            if (mine) { var up = Economy.unitUpkeep(s, k, NumMap.Of((u, v)), mult); tbl.Kids.Add(T(Num(Math.Round(up["gold"] * 30)), "right")); }
        }
        var card = Card(H4("Composition"), tbl);
        var byCls = rows.GroupBy(kv => UNITS[kv.Key].cls ?? "infantry").Select(gp => $"{CLS_NAME.GetValueOrDefault(gp.Key, gp.Key)} {Num(gp.Sum(x => x.Value))}");
        card.Kids.Add(T($"{Num(total)} men · " + string.Join(" · ", byCls), "small muted"));
        if (fedA)
        {
            var f = Armies.fedOfArmy(s, a);
            card.Kids.Add(Kv("Federation Army", f != null ? $"{Num(total)} / {Num(Subjects.fedArmyCap(f))}" : Num(total)));
            card.Kids.Add(T($"Paid from the federation vault ({Num(Math.Round(total * FEDERATION.upkeepPerMan))} gold per month). Its cap rises with the vault level. It never merges with, recruits into or garrisons the leader's own armies.", "small muted"));
        }
        if (mine && k != null)
        {
            var up = Economy.unitUpkeep(s, k, a.units, mult);
            card.Kids.Add(Kv("Upkeep per month", $"{Num(Math.Round(up["gold"] * 30))} gold · {Num(Math.Round(up["food"] * 30))} food" + (up["iron"] > 0 ? $" · {Num(Math.Round(up["iron"] * 30))} iron" : "")));
            card.Kids.Add(T(away ? $"Campaigning abroad: upkeep ×{Js.Str(ECON.campaignUpkeepMult)}. Gold and iron are charged at the start of each month, food daily."
                : "At home. Gold and iron are charged at the start of each month, food daily.", "small muted"));
        }
        return card;
    }

    /// <summary>The general leading the army: who they are, their command skill, experience and what their traits do in battle.</summary>
    static UNode GeneralCard(World s, Kingdom me, Army a)
    {
        var g = a.general != null ? s.chars[a.general.Value] : null;
        if (g == null) return Card(H4("General"), T("No general leads this army: it fights without a commander's morale aura, and a loss is harder to rally.", "small muted"));
        var line = Kin.lineOf(s, me, g);
        string house = line.kind == "house" ? $"House {line.name} · house loyalty {Js.Str(Math.Round(line.house.loyalty))}" : $"{line.name} · loyalty {Js.Str(Math.Round(g.loyalty))}";
        var card = Card(H4("General"), T(g.name + (g.id == me.rulerId ? " (the ruler)" : ""), "gold"), T($"Age {Js.Str(Chars.age(s, g))} · {house}", "small muted"));
        var kin = Kin.kinLabel(s, me, g); if (!string.IsNullOrEmpty(kin)) card.Kids.Add(T(kin, "small muted"));
        card.Kids.Add(Kv("Martial", Js.Str(g.skills.Get("martial", 0)), "Command level", $"{Js.Str(Chars.charLevel(g.xp?.Get("gen", 0) ?? 0))} ({Js.Str(Math.Round(g.xp?.Get("gen", 0) ?? 0))} xp from battles)"));
        foreach (var t in g.traits ?? new())
        {
            var td = TRAITS[t]; if (td == null) continue;
            card.Kids.Add(T($"{td.name}: {td.desc}", td.general != null ? "small" : "small muted"));
        }
        if (Kin.isRivalOf(s, g, s.chars[me.rulerId])) card.Kids.Add(T("A rival of the ruler: watch this general's loyalty.", "small bad"));
        return card;
    }

    public static string CharLabel(World s, Kingdom k, Character c, string skill = null)
    {
        var line = Kin.lineOf(s, k, c);
        string loyal = line.kind == "house" ? $"{line.name}, house loyalty {Js.Str(Math.Round(line.house.loyalty))}" : $"{line.name}, loyalty {Js.Str(Math.Round(c.loyalty))}";
        string kin = Kin.kinLabel(s, k, c);
        bool rival = k != null && Kin.isRivalOf(s, c, s.chars[k.rulerId]);
        var parts = new List<string> { c.name, "— " + loyal };
        if (!string.IsNullOrEmpty(kin)) parts.Add("· " + kin);
        if (skill != null) parts.Add($"· {skill} {Js.Str(c.skills.Get(skill, 0))}");
        if (c.traits?.Count > 0) parts.Add("· " + string.Join(", ", c.traits.Select(t => TRAITS[t]?.name.ToLowerInvariant() ?? t)));
        if (rival) parts.Add("· RIVAL of the ruler");
        return string.Join(" ", parts);
    }

    /// <summary>side.js kingdomCard (without the portrait for now).</summary>
    public static UNode KingdomCard(World s, UiCtx c, Kingdom k)
    {
        var me = c.Me is int m && m < s.kingdoms.Count ? s.kingdoms[m] : null;
        var r = s.chars[k.rulerId];
        var card = Card(KChip(s, k.id), T($"{(r != null ? r.name + ", age " + Js.Str(Chars.age(s, r)) : "no ruler")} · {GOVERNMENTS[k.government]?.name}", "small muted"));
        bool other = me != null && me.id != k.id;
        card.Kids.Add(Kv("Provinces", k.provinces.Count, "Faith", Faith.faithName(s, k.religion) + ((k.excommunicated) > s.day ? " (excommunicated)" : ""),
            other ? "Opinion of you" : null, other ? Js.Str(Relations.opinion(s, k.id, me.id)) : "",
            other ? "Status" : null, other && Wars.isAtWar(s, me.id, k.id) ? T("AT WAR", "bad") : T("peace")));
        return card;
    }
}
