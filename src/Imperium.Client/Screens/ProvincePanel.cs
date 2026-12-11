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
            : p.cityState != null ? $"City state of {p.cityState.name} (level {Js.Str(p.city?.Get("level", 0) ?? 0)})" : p.type == "independent" ? $"Free city (level {Js.Str(p.city?.Get("level", 0) ?? 0)})" : p.type == "barbarian" ? "Barbarian camp" : "Unclaimed wilderness";
        root.Kids.Add(Title(p.name + (isCap ? " ♛" : "")));
        root.Kids.Add(T($"{typeLabel} · {geo}{(p.pass ? " · mountain pass" : "")}", "muted"));
        if (ownerK != null) root.Kids.Add(Row(KChip(s, p.owner), p.controller != p.owner && p.controller != null ? Row(T("occupied by", "bad small"), KChip(s, p.controller, true)) : null));
        if (Blockade.blockader(s, p) is int bk) root.Kids.Add(Row(T("port blockaded by", "bad small"), bk >= 0 ? KChip(s, bk, true) : T("pirates", "bad small"), T("sea trade and shipyard stopped", "muted small")));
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
            var list = new List<(string, string)> { ("overview", "Overview"), ("build", "Build" + (p.queue.Count > 0 ? $" ({p.queue.Count})" : "")), ("work", "Work"),
                ("recruit", "Recruit" + (p.recruitQueue.Count > 0 ? $" ({p.recruitQueue.Count})" : "")), ("garrison", "Garrison") };
            if (p.coastal) list.Add(("ships", "Ships" + (p.shipQueue?.Count > 0 ? $" ({p.shipQueue.Count})" : "")));
            var t = Tabs(c, "prov", list.ToArray());
            root.Kids.Add(t); tab = t.Key;
            if (tab != "build" && p.queue.Count > 0) root.Kids.Add(QueueCard(s, c, me, p, true));
        }
        if (tab == "overview") root.Kids.Add(Overview(s, c, me, p));
        if (tab == "build") root.Kids.Add(BuildTab(s, c, me, p));
        if (tab == "work") root.Kids.Add(WorkTab(s, c, me, p));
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
        if (me != null && k?.id == me.id) el.Kids.Add(OwnActions(s, c, me, p));
        if (Vaults.fedAt(s, p.id) is Federation vf && !Fog.fogged(s, p.id))
        {
            var v = vf.vault;
            el.Kids.Add(Card(T($"Vault of the {vf.name}", "b"),
                T($"Level {Js.Str(v.level)} · {Num(v.gold)} gold · walls {Num(v.wallHp ?? 0)} / {Num(Vaults.wallMax(s, p))} · guard {UnitsLine(v.guard ?? new NumMap())}" + (v.siegeBy is int sb ? $" · besieged by {s.kingdoms[sb].name}, {Js.Str(v.supplies ?? 0)} days of supplies" : ""), "small",
                    "The vault is a building: it stays here even when the presidency passes on. Once enemies hold this province, it holds out behind its own walls (three times a fortress of this level, at least level 4; siege damage counts half) with a small guard, the province's fortress defence and 120 days of supplies. If it falls, the captor takes half the gold, the rest is lost, and the federation rebuilds it at level 1 in another province of its president (never a capital).")));
        }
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
            "Faith", p.religion != null ? FaithCell(s, p, k) : T("—"),
            "Culture", p.culture != null ? CultureCell(s, p, k) : T("—"),
            "Terrain", T(Nice(p.terrain), null, $"Food ×{Js.Str(t.food ?? 1)}, wood ×{Js.Str(t.wood ?? 1)}, stone ×{Js.Str(t.stone ?? 1)}, iron ×{Js.Str(t.iron ?? 1)}, housing ×{Js.Str(t.housing ?? 1)}, defence ×{Js.Str(t.defense ?? 1)}, movement cost ×{Js.Str(t.move ?? 1)}"),
            "Special resource", p.special != null ? T(C.SPECIAL_RESOURCES[p.special].name) : T("none"),
            Vaults.trait(s, p) != null && !Fog.fogged(s, p.id) ? "Trait" : null, T(Vaults.TRAIT, "good", "This province holds a federation's vault: a fortified treasury with its own walls and guard."),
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
            // governor (1.4.2: the manager appoints the governor of a managed province)
            var gov = p.governor != null ? s.chars[p.governor.Value] : null;
            int gpid = p.id, gkid = me.id;
            el.Kids.Add(Sep());
            if (Autonomy.isAutonomous(me, p) && !me.autoManage)
                el.Kids.Add(Field("Governor", T(gov != null ? ArmyPanel.CharLabel(s, me, gov, "admin") : "none yet (the manager will appoint one)", "small")));
            else
            {
                var opts = new List<(string, string, string)> { ("", "— no governor —", null) };
                if (gov != null) opts.Add((Js.Str(gov.id), ArmyPanel.CharLabel(s, me, gov, "admin"), null));
                foreach (var ch in Chars.availableForPost(s, me, "governor")) opts.Add((Js.Str(ch.id), ArmyPanel.CharLabel(s, me, ch, "admin"), null));
                el.Kids.Add(Field("Governor", Select(opts, gov != null ? Js.Str(gov.id) : "", v =>
                {
                    if (v == "") c.Act("dismissGovernor", w => { var q = w.provinces[gpid]; if (q.governor is int gid && w.chars[gid] is Character g0) g0.post = null; q.governor = null; return (true, null); }, null);
                    else { int cid = int.Parse(v); c.Act("appointGovernor", w => { var x = Governors.appointGovernor(w, w.kingdoms[gkid], w.provinces[gpid], w.chars[cid]); return (x.ok, x.reason); }, "Governor appointed."); }
                })));
            }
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
            if (p.cityState != null)
            {
                var cs = p.cityState;
                el.Kids.Add(T($"City state of {cs.name}, level {Js.Str(p.city?.Get("level", 0) ?? 0)}. City Watch: {UnitsLine(p.garrison)} behind a level {Js.Str(Economy.lvl(p, "fortress"))} fortress.", "small"));
                el.Kids.Add(T($"Opinion of you {Js.Str(Math.Round(CityStates.opinion(s, p, me.id)))} · fear of you {Js.Str(CityStates.fear(s, p, me.id))}", "small"));
                if (cs.protectors.Count > 0) el.Kids.Add(T("Protectors: " + string.Join(", ", cs.protectors.Select(x => s.kingdoms[x].name)), "small"));
                if (cs.overlord is int ov) el.Kids.Add(T("Overlord: " + s.kingdoms[ov].name, "small"));
                if (cs.trade.Count > 0) el.Kids.Add(T("Trade partners: " + string.Join(", ", cs.trade.Select(x => s.kingdoms[x].name)), "small"));
                if (Influence.contested(cs))
                {
                    double l = Influence.lead(cs);
                    el.Kids.Add(T(Influence.leader(cs) is int ld ? $"Influence: {Js.Str(Math.Round(l))} toward {s.kingdoms[ld].name}, {Influence.tierName(l)}." : "Influence: neutral.", "small",
                        "Each protector pushes the scale every month: envoy +2, gifts up to +5, trade +1, shared faith or culture group +0.5. With nobody pushing it drifts back to 0. At 25 the leader trades +10%, at 50 +20% and the loser is liked less, at 75 +30%, the loser's armies may not pass and it may declare war to remove foreign influence, at 100 the loser loses trade, passage and envoy."));
                }
                el.Kids.Add(T("Right-click the city for gifts, trade, protection, vassalage and annexation. Attacking it means war with its protectors.", "small muted"));
            }
            else if (p.type == "independent")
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

    /// <summary>2.0.2: rename and crown land, at the top of your own province's overview.</summary>
    static UNode OwnActions(World s, UiCtx c, Kingdom me, Province p)
    {
        int pid = p.id, kid = me.id;
        var row = Row(Btn("Rename", () => RenameUi.Province(c, p), "small", "Give this province a new name."));
        if (p.id != me.capital && !me.tribal)
        {
            string slots = $"Crown lands: {Crown.crownLands(s, me).Count} of {Js.Str(Crown.crownSlots(s, me))} used";
            if (Crown.isCrownLand(me, p))
                row.Kids.Add(Btn("Remove from crown land", () => c.Act("releaseCrown", w => { var r = Crown.releaseCrown(w, w.kingdoms[kid], w.provinces[pid], null); return (r.ok, r.reason ?? r.msg); }, null), "small", "Grant it to the least loyal house: +15 loyalty for that house."));
            else
            {
                var ct = Crown.canTakeCrown(s, me, p); var price = Crown.crownPrice(s, me, p);
                string tip = price.gold != null ? $"Rule it yourself like the capital: you build, staff and tax it, full yield. Costs {Js.Str(price.gold.Value)} gold; the house that held it resents it."
                    : $"Rule it yourself like the capital: you build, staff and tax it, full yield. Costs {Js.Str(price.piety ?? 0)} piety; the house that held it resents it.";
                row.Kids.Add(Btn("Add to crown land", () => c.Act("takeCrown", w => { var r = Crown.takeCrown(w, w.kingdoms[kid], w.provinces[pid]); return (r.ok, r.reason ?? r.msg); }, null), "small", ct.ok ? tip : ct.reason, !ct.ok));
            }
            row.Kids.Add(T(slots, "small muted"));
        }
        return row;
    }

    /// <summary>side.js workTab: who runs the province (baronCard), its guild, and for the capital the work sliders.</summary>
    static UNode WorkTab(World s, UiCtx c, Kingdom k, Province p)
    {
        var el = Col();
        el.Kids.Add(BaronCard(s, c, p));
        int pid = p.id, kid = k.id;
        if (Economy.lvl(p, "guildhall") > 0)
        {
            var g = Economy.guildOf(p);
            var row = Row(T("Guild:", "small", "A Guildhall houses one guild that boosts one product per Guildhall level."),
                Btn("Auto", () => c.Act("guild", w => { w.provinces[pid].guild = null; return (true, null); }, null), "small" + (p.guild == null ? " active" : ""), $"Follow what the province makes most (now {C.ROLES.guilds[g].name})."));
            foreach (var id in C.ROLES.guilds.Keys())
            {
                var d = C.ROLES.guilds[id]; string gid = id;
                row.Kids.Add(Btn(d.name, () => c.Act("guild", w => { w.provinces[pid].guild = gid; return (true, null); }, null), "small" + (p.guild == id ? " active" : ""),
                    $"+{Js.Str(Math.Round(d.per * 100))}% {d.res} per Guildhall level (now +{Js.Str(Math.Round(d.per * Economy.lvl(p, "guildhall") * 100))}%)."));
            }
            el.Kids.Add(Card(row));
        }
        if (p.id != k.capital) { el.Kids.Add(T("Its manager staffs the jobs by the province focus. Only the capital's work sliders are set by hand.", "small muted")); return el; }
        // screens never change the game: show the plan the sim would make (ensureWork) without storing it
        var work = p.work == null || p.work.Has("harbor") || p.work.Has("construction") ? Workforce.autoShares(p, k) : p.work;
        var workers = p.workers ?? new NumMap();
        double W = Workforce.workforceOf(p), used = 0, now = 0;
        foreach (var x in C.SECTORS) { used += work.Get(x, 0); now += workers.Get(x, 0); }
        el.Kids.Add(T($"Workforce: {Num(W)} (60% of {Num(Strata.peasants(p))} peasants; nobles never work). Idle: {Js.Str(Math.Round(Math.Max(0, 1 - used) * 100))}% planned, {Num(Math.Max(0, W - now))} now. Idle hands are the pool for recruits. Workers move 15% of the way to new targets each day.", "small"));
        el.Kids.Add(Row(Btn(p.workAuto ? "Auto (on)" : "Auto", () => c.Act("workAuto", w => { var q = w.provinces[pid]; q.work = Workforce.autoShares(q, w.kingdoms[kid]); q.workAuto = true; Workforce.ensureWork(q, w.kingdoms[kid]); return (true, null); }, null),
                "small" + (p.workAuto ? " active" : ""), "Enough food for the realm first, then each worker where the next one is worth most at realm prices. Re-planned every month.")));
        el.Kids.Add(T(p.workAuto ? "Sliders are planned automatically each month. Moving one switches this province to manual." : "Manual plan.", "small muted"));
        var tbl = Col();
        foreach (var x in C.SECTORS)
        {
            string g = C.SECTOR_GOOD[x], sx = x; double n = workers.Get(x, 0);
            string tip = $"{C.SECTOR_NAME[x]}: the first worker makes {Workforce.marginalOf(p, x, 0, k):0.000} {g} a day; the next one now adds {Workforce.marginalOf(p, x, n, k):0.000}. The land here takes about {Num(Math.Round(Workforce.crowdOf(p, x, k)))} workers before each new one adds less than 40%."
                + (x == "quarry" ? " −1 happiness per 1,000 workers." : x == "iron_mine" ? " −2 happiness per 1,000 workers." : "");
            tbl.Kids.Add(RowC("nowrap", T(C.SECTOR_NAME[x], null, tip).W(52),
                Range(0, 100, 1, Math.Round(work.Get(x, 0) * 100), v => c.Act("workShare", w => { var r = Workforce.setShare(w.provinces[pid], sx, v / 100); return (r.ok, r.reason); }, null), v => $"{Js.Str(v)}%").W(130),
                T($"{Num(n)} · {Num(p.stats?.@out?.Get(x, 0) ?? 0)} {g}", "small")).Tip(tip));
        }
        el.Kids.Add(tbl);
        return el;
    }

    /// <summary>side.js baronCard (1.3 barons, 1.4.2 autonomy and crown lands): who runs the province, its focus and investment.</summary>
    /// <summary>1.4.7 side.js faithCell: faith (with its colour), holy site, clergy, conversion progress and yearly rate.</summary>
    static UNode FaithCell(World s, Province p, Kingdom k)
    {
        double rate = k != null ? Faith.conversionRate(s, p, k) : 0;
        string fn = Faith.faithName(s, p.religion);
        string tip = fn + "\n" + (p.holySite != null ? $"Holy site of the {Faith.faithName(s, p.holySite)}.\n" : "") + $"Clergy: {Js.Str(Math.Round(p.clergy))} (no tax, a little happiness)."
            + (p.convTo != null && p.conv > 0 ? $"\nTurning toward the {Faith.faithName(s, p.convTo)}: {Js.Str(Math.Round(p.conv * 100))}%" : "")
            + (rate > 0 ? $"\nConversion to the state faith: about {(rate * 100).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture)}% a year (temples and clergy; missionaries add 25%)."
                : k != null && p.religion != k.religion && k.tolerant ? "\nTolerated: no conversion." : "");
        return RowC("nowrap", new UNode { Kind = "swatch", Color = Faith.faithColor(s, p.religion) },
            T(fn + (p.holySite != null ? " ✦" : "") + (p.convTo != null && p.conv > 0 ? $" ({Js.Str(Math.Round(p.conv * 100))}%)" : ""), null, tip));
    }

    /// <summary>1.4.7 side.js cultureCell: culture and group, whether the owner accepts it, assimilation progress and yearly rate.</summary>
    static UNode CultureCell(World s, Province p, Kingdom k)
    {
        var g = C.CULTURE_GROUPS[Cultures.groupOf(p.culture)];
        bool foreign = k != null && !Culture.isAccepted(k, p.culture);
        double rate = k != null ? Culture.assimilationRate(s, p, k, p.culture) : 0;
        string tip = $"{Culture.cultureName(p.culture)} ({g?.name ?? "?"} group)\n{g?.desc ?? ""}" + (k != null ? (p.culture == k.culture ? "\nThe ruler's own culture."
            : (foreign ? "\nForeign culture: -5 happiness and -10% tax here until it assimilates or you accept it." : "\nAccepted culture: no penalty.")
              + $"\nAssimilation toward {Culture.cultureName(k.culture)}: {Js.Str(Math.Round(p.assim * 100))}% (about {(rate * 100).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture)}% a year; twice as fast within a group, faster with Temple, Town Hall and nobles).") : "");
        return RowC("nowrap", T(Culture.cultureName(p.culture), foreign ? "bad" : null, tip), T("· " + (g?.name ?? ""), "muted"));
    }

    public static UNode BaronCard(World s, UiCtx c, Province p)
    {
        var k = p.owner != null ? s.kingdoms[p.owner.Value] : null;
        if (k == null) return null;
        if (p.id == k.capital) return Card(T("Crown land — the capital is the only province you manage directly.", "small"));
        var me = c.Me is int m && m < s.kingdoms.Count ? s.kingdoms[m] : null;
        bool mine = me != null && me.id == k.id;
        int pid = p.id, kid = k.id;
        var hs = Houses.housesOf(s, k); var hh = Houses.houseOf(s, p.baron);
        var el = Card();
        string slotTip = $"{Crown.crownName(k)}: {Crown.crownLands(s, k).Count} of {Js.Str(Crown.crownSlots(s, k))}. " + string.Join(", ", Crown.crownSlotRows(s, k).Where(r => r.Item2 != 0).Select(r => $"{r.Item1}: {Signed(r.Item2)}"));
        if (Crown.isCrownLand(k, p))
        {
            el.Kids.Add(T($"{Crown.crownName(k)} — ruled by the crown like the capital: you build, staff and tax it yourself. Full yield.", "small", slotTip));
            if (mine) el.Kids.Add(Btn("Grant to a house", () => c.Act("releaseCrown", w => { var r = Crown.releaseCrown(w, w.kingdoms[kid], w.provinces[pid], null); return (r.ok, r.reason ?? r.msg); }, null), "small", "Grant it to the least loyal house: +15 loyalty for that house."));
            return el;
        }
        if (mine)
        {
            var ct = Crown.canTakeCrown(s, k, p); var price = Crown.crownPrice(s, k, p);
            string cost = price.gold != null ? $"{Js.Str(price.gold.Value)} gold" : $"{Js.Str(price.piety ?? 0)} piety";
            el.Kids.Add(Row(Btn($"Make {Crown.crownName(k)}", () => c.Act("takeCrown", w => { var r = Crown.takeCrown(w, w.kingdoms[kid], w.provinces[pid]); return (r.ok, r.reason ?? r.msg); }, null), "small",
                ct.ok ? $"Rule {p.name} yourself. Costs {cost}{(hh != null ? $"; {hh.name} takes a grievance and the other houses resent it" : "")}. {slotTip}" : ct.reason, !ct.ok)));
        }
        if (hh == null)
        {
            el.Kids.Add(T("Crown governor — no house holds this land; a crown official runs it by its policy. Full yield to the crown.", "small"));
            if (mine && hs.Count > 0)
            {
                var row = Row(T("Grant to:", "small muted"));
                foreach (var x in hs.Where(x => !x.gone)) { string hid = x.id; row.Kids.Add(Btn(x.name, () => c.Act("grant", w => { var r = Houses.grantProvince(w, w.kingdoms[kid], w.provinces[pid], hid); return (r.ok, r.reason); }, null), "small", $"{x.name}: loyalty {Js.Str(Math.Round(x.loyalty))}. The house is grateful.")); }
                el.Kids.Add(row);
            }
        }
        else
        {
            var head = Houses.headOf(s, hh); double share = Houses.crownShare(s, p);
            string btip = $"The baron keeps 10% to build with (purse {Num(p.purse)} gold) and skims more when disloyal. Noble levies: {Js.Str(Math.Round(Houses.levyFactor(s, p) * 100))}%.";
            el.Kids.Add(RowC("nowrap", Swatch(Houses.houseColor(hh)), T($"Baron: {(head != null ? head.name + " of " : "")}{hh.name}", "small b", btip)));
            el.Kids.Add(T($"House loyalty {Js.Str(Math.Round(hh.loyalty))}, the crown receives {Js.Str(Math.Round(share * 100))}%.", "small", btip));
        }
        if (mine)
        {
            var row = Row(T("Focus:", "small muted"));
            foreach (var f in C.FOCUS.Keys())
            {
                var d = C.FOCUS[f]; string ff = f;
                row.Kids.Add(Btn(d.name, () => c.Act("focus", w => { var q = w.provinces[pid]; var r = Houses.setFocus(w, w.kingdoms[kid], q, ff); q.focusSetByAi = false; return (r.ok, r.reason); }, null), "small" + (p.focus == f ? " active" : ""),
                    "Builds first: " + string.Join(", ", d.builds.Select(b => C.BUILDINGS[b]?.name ?? b)) + "."));
            }
            el.Kids.Add(row);
            el.Kids.Add(Col(T("Investment (share of its gold income paid into its building fund):", "small muted"),
                Range(0, Autonomy.INVEST_MAX * 100, 5, Math.Round(Autonomy.investOf(p) * 100), v => c.Act("invest", w => { var q = w.provinces[pid]; var r = Autonomy.setInvest(w, w.kingdoms[kid], q, v / 100); if (r.ok) q.investSetByPlayer = true; return (r.ok, r.reason); }, null),
                    v => $"{Js.Str(v)}% = {Num(Math.Round(Autonomy.provinceGoldMonth(p) * v / 100))} gold/month")).Tip(
                $"Each month the crown pays this share of the province's gold income ({Num(Autonomy.provinceGoldMonth(p))} gold/month) into its building fund. The manager buys materials with it: your wood, stone and iron are never used. Fund now: {Num(p.purse)} gold."));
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
        if (I18n.Lang != "en")
        {   // translate before cutting (a cut-off English line cannot be looked up); the fragment, else the whole first sentence
            var tt = I18n.T(t);
            if (tt == t || System.Text.RegularExpressions.Regex.IsMatch(tt, "[A-Za-z]{3}")) { var full = I18n.T(ds); if (full != ds) { var mm = System.Text.RegularExpressions.Regex.Match(full, @":\s*(.+?)(?:\.\s|\.$|$)"); tt = (mm.Success && full.IndexOf(':') < 40 ? mm.Groups[1].Value : full.Split(". ")[0]).Trim(); } }
            t = tt;
        }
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
