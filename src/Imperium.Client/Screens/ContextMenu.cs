using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.Ui2;

namespace Imperium.Client.Screens;

/// <summary>One line of the map context menu: an action (greyed with its reason when not possible), a note, a
/// separator, a side menu, or an embedded control (Node).</summary>
public sealed class MenuItem
{
    public string Kind = "item";        // item, note, sep, sub, node
    public string Label, Right, RightCls, Why, Tip, Cls;
    public bool Enabled = true;
    public Action Run;                   // UI thread: may only call UiCtx
    public List<MenuItem> Sub;
    public UNode Node;
}

public sealed class MenuModel { public string Title, Sub; public List<MenuItem> Items = new(); }

/// <summary>
/// Map right-click menu (1.4.7 ui/contextmenu.js + ctx14.js, menu v2 of 1.4.6.1): the most likely action first, long
/// groups folded into side menus, every greyed item says why, every diplomatic action reachable (standing UX rule:
/// right-click is the main way to act). Built on the sim thread; items only call UiCtx, and every change runs on the
/// sim thread through Act.
/// </summary>
public static class ContextMenu
{
    static readonly Res OK = Res.Ok();
    static Res No(string why) => Res.No(why);
    static Res Need(bool ok, string why) => ok ? OK : Res.No(why);

    /// <summary>Item builders writing into the current list; Submenu collects its items into a side menu.</summary>
    sealed class Kit
    {
        List<MenuItem> cur = new();
        public List<MenuItem> Items => cur;
        public void Add(string label, Action fn, string cls = null, string right = null) => cur.Add(new MenuItem { Label = label, Run = fn, Cls = cls, Right = right });
        public void Btn(string label, Res c, string tip, Action fn, string right = null, string rightCls = null) =>
            cur.Add(new MenuItem { Label = label, Enabled = c.ok, Tip = c.ok ? tip : null, Why = !c.ok ? c.reason : null, Run = fn, Right = right, RightCls = rightCls });
        public void Note(string t) => cur.Add(new MenuItem { Kind = "note", Label = t });
        public void Node(UNode n) => cur.Add(new MenuItem { Kind = "node", Node = n });
        public void Sep() { if (cur.Count > 0 && cur[^1].Kind != "sep") cur.Add(new MenuItem { Kind = "sep" }); }
        public void Submenu(string label, Action fill, string right = null)
        {
            var saved = cur; var mine = new List<MenuItem>(); cur = mine; fill(); cur = saved;
            while (mine.Count > 0 && mine[^1].Kind == "sep") mine.RemoveAt(mine.Count - 1);
            if (mine.Count == 0) return;
            cur.Add(new MenuItem { Kind = "sub", Label = label, Right = right, Sub = mine });
        }
    }

    /// <summary>Queue an action; the toast says okMsg (else the action's own message) or the reason it failed.</summary>
    static void Do(UiCtx c, string name, Func<World, Res> act, string okMsg = null) =>
        c.ActMsg(name, w => { var r = act(w); return (r.ok, r.ok ? okMsg ?? r.msg : r.reason ?? r.msg ?? "Not possible."); });
    /// <summary>1.4.7 withRng: player actions that roll dice draw from the world's stream (logged commands replay it).</summary>
    public static T WithRng<T>(World w, Func<Rng, T> f) { var rng = Rng.FromState(w.rngState); var r = f(rng); w.rngState = rng.s; return r; }
    static double Men(Army a) => Combat.unitCount(a.units);
    static Kingdom Me(World w) => w.K(w.playerId);

    public static MenuModel Build(World s, UiCtx c, int pid)
    {
        using var _ro = ReadScope.Enter();
        if (pid < 0 || pid >= s.provinces.Count) return null;
        var p = s.provinces[pid];
        var me = c.Me is int m ? s.K(m) : null;
        bool hidden = Fog.fogged(s, p.id);
        bool mine = me != null && p.owner == me.id;
        var ownerK = p.owner != null ? s.kingdoms[p.owner.Value] : null;
        bool foreign = me != null && ownerK != null && ownerK.id != me.id;
        bool known = foreign && Fog.knowsKingdom(s, ownerK.id);
        var kit = new Kit();
        bool atWar = foreign && Wars.isAtWar(s, me.id, ownerK.id);
        string sub = hidden ? "Hidden by the fog of war" : ownerK != null ? ownerK.name + (foreign && known ? (atWar ? " · at war with you" : $" · opinion of you {Js.Str(Math.Round(Relations.opinion(s, ownerK.id, me.id)))}") : "")
            : p.cityState != null ? $"City state of {p.cityState.name}" : p.type == "independent" ? "Free city" : p.type == "barbarian" ? "Barbarians" : "Unclaimed";
        var armies = me != null ? s.armies.Values().Where(a => a.owner == me.id && a.embarked == null && a.loc != p.id).ToList() : new List<Army>();
        // the most likely action first
        bool primary = me != null && armies.Count > 0 && p.owner != me.id && (atWar || p.type == "barbarian");
        if (primary) { var a = armies[0]; int aid = a.id; kit.Add($"Attack with {a.name} ({Num(Men(a))})", () => { c.SelectArmy(aid); c.OrderArmy(aid, pid); }, "primary"); }
        kit.Add("Province details", () => c.SelectProvince(pid));
        kit.Add("View settlement", () => c.OpenSettlementImpl?.Invoke(pid));
        if (mine)
        {
            kit.Sep();
            foreach (var (tab, label) in new[] { ("build", "Build here…"), ("recruit", "Recruit here…"), ("garrison", "Garrison…") })
                kit.Add(label, () => { c.Tabs["prov"] = tab; c.SelectProvince(pid); });
            if (p.culture != null && !Culture.isAccepted(me, p.culture))
            {   // 1.2 culture
                var ac = Culture.canAcceptCulture(s, me, p.culture); string cul = p.culture, cn = Culture.cultureName(p.culture);
                kit.Btn($"Accept {cn} culture", ac.ok ? OK : No(ac.reason), "Removes the foreign-culture penalty (-5 happiness, -10% tax) in every province of this culture.",
                    () => c.Act("acceptCulture", w => Culture.acceptCulture(w, Me(w), cul), $"The {cn} culture is now accepted."));
            }
            kit.Sep();
            // 2.0.2: crown land at the top level, and renaming
            if (p.id != me.capital && !me.tribal)
            {
                if (Crown.isCrownLand(me, p)) kit.Btn("Remove from crown land (grant to a house)", OK, "+15 loyalty for the least loyal house.", () => Do(c, "releaseCrown", w => Crown.releaseCrown(w, Me(w), w.provinces[pid], null)));
                else
                {
                    var tc2 = Crown.canTakeCrown(s, me, p); var pr2 = Crown.crownPrice(s, me, p);
                    kit.Btn("Add to crown land", tc2, "Rule it yourself like the capital; the house that held it resents it.",
                        () => Do(c, "takeCrown", w => Crown.takeCrown(w, Me(w), w.provinces[pid])), pr2.gold is double g2 && g2 > 0 ? Js.Str(g2) + " gold" : Js.Str(pr2.piety ?? 0) + " piety");
                }
            }
            if (Vaults.on(s) && Treaties.federationOf(s, me.id) is Federation vf2 && vf2.leader == me.id && vf2.vault != null && vf2.vault.pid != p.id)
            {   // 2.2.1: the president places the vault in any non-capital province
                var mv = Vaults.canMove(s, me, p);
                kit.Btn("Build the federation vault here", mv, "The vault may stand in any of your provinces except a capital; the province gets the trait Federation Vault. Gold and level move with it; once a year.",
                    () => Do(c, "moveVault", w => Vaults.move(w, Me(w), w.provinces[pid])), Js.Str(Vaults.moveCost) + " gold");
            }
            kit.Submenu("Rename", () =>
            {
                kit.Add($"Province ({p.name})…", () => RenameUi.Province(c, p));
                kit.Add("Realm…", () => RenameUi.Realm(c, me));
                if (!string.IsNullOrEmpty(me.dynasty)) kit.Add($"Family ({me.dynasty})…", () => RenameUi.Family(c, me));
                var heir = Chars.findHeir(s, me).heir;
                if (heir != null && heir.dynasty == me.dynasty) kit.Add($"Heir ({heir.name})…", () => RenameUi.Person(c, heir));
                foreach (var a in s.armies.Values().Where(a => a.owner == me.id && a.fed == null && a.warband == null && a.loc == p.id)) { var aa = a; kit.Add($"Army ({a.name})…", () => RenameUi.Army(c, aa)); }
            });
            kit.Sep();
            // 1.3 barons / 1.4.2 autonomy: the province's policy (focus, investment); grant crown land to a house
            if (Crown.isCrownLand(me, p)) kit.Submenu("Province policy", () => kit.Btn($"Grant to a house (leave the {Crown.crownName(me)})", OK, "+15 loyalty for the least loyal house.",
                () => Do(c, "releaseCrown", w => Crown.releaseCrown(w, Me(w), w.provinces[pid], null))));
            else if (p.id != me.capital && !me.tribal)
            {
                var hh = Houses.houseOf(s, p.baron);
                kit.Submenu("Province policy", () =>
                {
                    var tc = Crown.canTakeCrown(s, me, p); var price = Crown.crownPrice(s, me, p);
                    kit.Btn($"Make {Crown.crownName(me)} ({(price.gold is double g && g > 0 ? Js.Str(g) + " gold" : Js.Str(price.piety ?? 0) + " piety")})", tc,
                        "Rule it yourself like the capital; the house that held it resents it.", () => Do(c, "takeCrown", w => Crown.takeCrown(w, Me(w), w.provinces[pid])));
                    kit.Note($"{(hh != null ? $"Baron: {hh.name} (loyalty {Js.Str(Math.Round(hh.loyalty))})" : "Crown governor")} · {C.FOCUS[p.focus ?? ""]?.name ?? "Economy"} focus");
                    foreach (var (f, d) in C.FOCUS) if (f != p.focus) { string ff = f; kit.Add($"Focus: {d.name}", () => c.Act("focus", w => { var q = w.provinces[pid]; var r = Houses.setFocus(w, Me(w), q, ff); q.focusSetByAi = false; return (r.ok, r.reason); }, null)); }
                    kit.Node(InvestSlider(s, c, me, p));
                    if (hh == null)
                    {
                        bool any = Houses.housesOf(s, me).Any(x => !x.imprisoned);
                        kit.Btn("Grant to the least loyal house", Need(any, "No house can take it."), "Goodwill for the house; it keeps 10% of the yield.", () => Do(c, "grant", w =>
                        {
                            var K = Me(w); var x = Houses.housesOf(w, K).Where(h => !h.imprisoned).OrderBy(h => h.loyalty).FirstOrDefault();
                            return x == null ? No("No house can take it.") : Houses.grantProvince(w, K, w.provinces[pid], x.id);
                        }));
                    }
                }, C.FOCUS[p.focus ?? ""]?.name);
            }
            if (p.id == me.capital) kit.Submenu("Crown & court", () =>
            {
                var fc = Festival.canHoldFestival(s, me);
                kit.Btn($"Hold a festival ({Num(Festival.festivalCost(me))} gold)", fc.ok ? OK : No(fc.reason), $"+{Js.Str(Festival.happiness)} happiness in every province for a year.",
                    () => c.Act("festival", w => { var r = Festival.holdFestival(w, Me(w)); return (r.ok, r.reason); }, "A year of festivals begins."));
                Crown14(s, c, me, p, kit);
            });
            var here = s.armies.Values().Where(a => a.owner == me.id && a.embarked == null && a.loc == p.id).Take(4).ToList();
            foreach (var a in here) kit.Submenu(a.name, () => ArmyItems(s, c, a, kit), Num(Men(a)));
        }
        // diplomacy, war, prestige, spies, faith, vassal, federation, tribe
        if (foreign && !hidden && known && ownerK.alive)
        {
            kit.Sep();
            kit.Submenu("Diplomacy", () => DiplomacyItems(s, c, me, ownerK, kit));
            if (!atWar) kit.Submenu("Declare war", () => WarItems(s, c, me, ownerK, kit));
        }
        if (me != null) Foreign14(s, c, me, p, ownerK, hidden, kit);
        if (me != null && !hidden && p.religion != null && (p.religion != me.religion || foreign)) kit.Submenu("Faith", () =>
        {
            if (p.religion != me.religion && (mine || p.neighbors.Any(n => s.provinces[n.id].owner == me.id)))
                kit.Btn($"Send missionaries ({Js.Str(C.FAITH.cost["missionary"])} piety)", Faith.canSendMissionaries(s, me, p), $"+25% conversion of {p.name} toward the {Faith.faithName(s, me.religion)}.",
                    () => Do(c, "missionaries", w => Faith.sendMissionaries(w, Me(w), w.provinces[pid]), "Missionaries set out."));
            if (foreign)
            {
                int kid = ownerK.id;
                if (ownerK.religion != me.religion || ownerK.excommunicated > s.day)
                    kit.Btn($"Declare holy war on {ownerK.@short} ({Js.Str(Faith.holyWarCost(s, me))} piety)", Faith.canHolyWar(s, me, kid), "No prestige loss; co-religionists and your league may join; +10 morale, +5% attack, half war exhaustion.",
                        () => Do(c, "holyWar", w => Faith.declareHolyWar(w, Me(w), kid), "Holy war declared!"));
                else
                    kit.Btn($"Excommunicate {ownerK.@short} ({Js.Str(C.FAITH.cost["excommunicate"])} piety)", Faith.canExcommunicate(s, me, kid), "For five years they count as a foreign faith: -10 stability, open to holy war by co-religionists.",
                        () => Do(c, "excommunicate", w => Faith.excommunicate(w, Me(w), kid), $"{ownerK.name} has been excommunicated."));
            }
        });
        if (me != null && !hidden && p.cityState != null) kit.Submenu("City state", () => CityItems(s, c, me, p, kit), p.cityState.name);
        if (me != null && !hidden && p.owner == null && p.type == "wild")
        {
            var cc = Expansion.canColonize(s, me, p);
            if (cc.ok) { kit.Sep(); kit.Add($"Found a colony ({Js.Str(cc.days)} days)", () => Do(c, "colonize", w => Expansion.colonize(w, Me(w), w.provinces[pid]), $"Colonists set out for {p.name}.")); }
        }
        var rest = primary ? armies.Skip(1).ToList() : armies;
        if (me != null && rest.Count > 0)
        {
            kit.Sep();
            kit.Submenu(p.owner != null && p.owner != me.id ? (primary ? "Attack with another army" : "Attack with") : "Move here", () =>
            {
                foreach (var a in rest.Take(8)) { int aid = a.id; kit.Add(a.name, () => { c.SelectArmy(aid); c.OrderArmy(aid, pid); }, null, $"{Num(Men(a))} men"); }
            }, Js.Str(rest.Count));
        }
        kit.Sep();
        if (known) { int okid = ownerK.id; kit.Add($"Realm screen: {ownerK.name}", () => c.OpenScreen("kingdom", okid)); }
        kit.Add("Centre map here", () => c.CenterOn(pid));
        var items = kit.Items; while (items.Count > 0 && items[^1].Kind == "sep") items.RemoveAt(items.Count - 1);
        return new MenuModel { Title = p.name, Sub = sub, Items = items };
    }

    /// <summary>side.js investSlider: share of the province's gold income paid into its building fund.</summary>
    public static UNode InvestSlider(World s, UiCtx c, Kingdom k, Province p)
    {
        int pid = p.id; double month = Autonomy.provinceGoldMonth(p);
        return U.Row(U.T("Investment:", "small muted"),
            U.Range(0, 200, 5, Math.Round(Autonomy.investOf(p) * 100), v => c.Act("invest", w => { var q = w.provinces[pid]; var r = Autonomy.setInvest(w, Me(w), q, v / 100); q.investSetByPlayer = true; return (r.ok, r.reason); }, null),
                v => $"{Js.Str(v)}% = {Num(Math.Round(month * v / 100))} gold/month"))
            .Tip($"Investment\nEach month the crown pays this share of the province's gold income ({Num(month)} gold/month) into its building fund. The manager buys materials with it: your wood, stone and iron are never used. Fund now: {Num(p.purse)} gold.");
    }

    /// <summary>2.1 city state actions (greyed with the reason when not possible).</summary>
    static void CityItems(World s, UiCtx c, Kingdom me, Province p, Kit kit)
    {
        int pid = p.id; var cs = p.cityState; string nm = cs.name;
        kit.Note($"Opinion of you {Js.Str(Math.Round(CityStates.opinion(s, p, me.id)))} · fear of you {Js.Str(CityStates.fear(s, p, me.id))} · level {Js.Str(p.city?.Get("level", 0) ?? 0)}");
        foreach (var g in new[] { 500.0, 1000.0, 2000.0 })
        {
            double gg = g;
            kit.Btn($"Send a gift ({Num(g)} gold)", CityStates.canGift(s, me, p, g), "+1 opinion per 100 gold, at most +20 a year.", () => Do(c, "cityGift", w => CityStates.gift(w, Me(w), w.provinces[pid], gg)));
        }
        if (cs.trade.Contains(me.id)) kit.Note($"You trade with {nm}: +{Num(CityStates.REALM_TRADE_GOLD * (p.city?.Get("level", 0) ?? 0))} gold a month.");
        else kit.Btn("Trade agreement", CityStates.canTrade(s, me, p), $"+{Num(CityStates.REALM_TRADE_GOLD)} gold a month per city level; +1 opinion a month (up to +30).", () => Do(c, "cityTrade", w => CityStates.trade(w, Me(w), w.provinces[pid]), $"You now trade with {nm}."));
        if (cs.protectors.Contains(me.id)) kit.Btn("Stop protecting it", OK, "Its opinion bonus from you ends.", () => Do(c, "cityUnguard", w => CityStates.endGuarantee(w, Me(w), w.provinces[pid])));
        else kit.Btn("Guarantee its freedom", CityStates.canGuarantee(s, me, p), "Whoever attacks it is at war with you. +0.5 prestige a month, +20 opinion.", () => Do(c, "cityGuard", w => CityStates.guarantee(w, Me(w), w.provinces[pid]), $"You protect {nm}."));
        if (cs.overlord == me.id) kit.Btn($"Annex ({Num(CityStates.annexCost(s, me, p)["gold"])} gold)", CityStates.canAnnex(s, me, p), "The city joins your realm with its buildings and its Watch.", () => Do(c, "cityAnnex", w => CityStates.annex(w, Me(w), w.provinces[pid]), $"{nm} joins your realm."));
        else kit.Btn("Make it a vassal", CityStates.canVassalize(s, me, p), "Needs opinion or fear 60+. It pays you 20% of its income; other protections end.", () => Do(c, "cityVassal", w => CityStates.vassalize(w, Me(w), w.provinces[pid]), $"{nm} is now your vassal."));
        if (cs.protectors.Count > 0) kit.Note("Protectors: " + string.Join(", ", cs.protectors.Select(x => s.kingdoms[x].name)));
        if (cs.overlord is int ov && ov != me.id) kit.Note("Overlord: " + s.kingdoms[ov].name);
        if (Influence.on(s)) InfluenceItems(s, c, me, p, kit);
        kit.Note("To conquer it, send an army: its protectors go to war with you.");
    }

    /// <summary>2.2 influence scale, embassy and the city's exclusive spy actions.</summary>
    static void InfluenceItems(World s, UiCtx c, Kingdom me, Province p, Kit kit)
    {
        int pid = p.id; var cs = p.cityState; string nm = cs.name;
        if (Influence.contested(cs))
        {
            var lead = Influence.leader(cs); double l = Influence.lead(cs);
            kit.Note(lead is int ld ? $"Influence: {Js.Str(Math.Round(l))} toward {s.kingdoms[ld].@short} ({Influence.tierName(l)})" : "Influence: neutral (0)");
        }
        bool prot = cs.protectors.Contains(me.id);
        if (prot)
        {
            double t = Influence.embassyTier(cs, me.id);
            kit.Btn(t == 0 ? $"Build an embassy ({Num(Influence.embassyCost(1))} gold)" : $"Embassy tier {Js.Str(t + 1)} ({Num(Influence.embassyCost(t + 1))} gold)", Influence.canEmbassy(s, me, p),
                $"Vision over the city and its surroundings; each tier lowers the chance that your envoy is assassinated by {Js.Str(Influence.EMBASSY_GUARD * 100)}%. Tiers 4-5 need the city leaning 50+ your way. Upkeep {Js.Str(Influence.EMBASSY_UPKEEP)} gold a month per tier.",
                () => Do(c, "cityEmbassy", w => Influence.buildEmbassy(w, Me(w), w.provinces[pid])));
            var rfi = Influence.canRfi(s, me, p);
            if (Influence.loser(cs) == me.id) kit.Btn("Declare war: Remove foreign influence", rfi, "Against the other protector and the city. No land changes hands. Win: the city leans 25 your way and you take 15% of its treasury. Lose: reparations for 5 years and the scale is locked.",
                () => Do(c, "cityRfi", w => { var r = Influence.declareRfi(w, Me(w), w.provinces[pid]); return r.ok ? Res.Ok() : Res.No(r.reason); }));
        }
        foreach (var rival in cs.protectors.Where(x => x != me.id).ToList())
        {
            int rv = rival; var R = s.kingdoms[rv];
            foreach (var kv in Influence.ACTS)
            {
                if (!prot && kv.Key != "assassinate") continue;
                string act = kv.Key;
                kit.Btn($"{kv.Value.name}{(prot ? "" : " of " + R.@short)}: {Js.Str(Math.Round(Influence.actChance(s, me, rv, act, p) * 100))}% ({Num(Influence.actCost(p, act))} gold)", Influence.canAct(s, me, p, act, rv),
                    kv.Value.desc + (prot ? "" : " A realm that is not a protector ends the protection only by killing BOTH protectors' envoys within a year; then it may take a seat.") + " Needs a free spy; 6 months between uses.",
                    () => Do(c, "citySpy", w => WithRng(w, rng => Influence.act(w, Me(w), w.provinces[pid], act, rv, rng))));
            }
        }
    }

    /// <summary>Diplomacy side menu: every proposal from the realm screen, with the same likely/unlikely read.</summary>
    static void DiplomacyItems(World s, UiCtx c, Kingdom me, Kingdom K, Kit kit)
    {
        int kid = K.id;
        foreach (var w in Wars.warsOf(s, me.id).Where(w => Wars.sideOf(w, kid) != null && Wars.sideOf(w, kid) != Wars.sideOf(w, me.id)))
        { int wid = w.id; kit.Add($"War & peace terms: {w.name}…", () => c.OpenScreen("war", wid), "primary"); }
        // 2.1 confederation: the weaker realm of your culture joins you
        if (K.culture == me.culture && !K.isPlayer)
        {
            var cf = Confederation.canPropose(s, me, K);
            kit.Btn("Propose confederation", cf, cf.ok ? $"They answer at once (score {Js.Str(Math.Round(Confederation.acceptScore(s, me, K)))}, {Js.Str(Confederation.ACCEPT_AT)} needed). Their land, armies, treasury and court join you; their dynasty becomes a noble house." : "Same culture, at most 60% of your power, 75+ opinion both ways, no war.",
                () => Do(c, "confederate", w => Confederation.propose(w, Me(w), w.kingdoms[kid])));
        }
        // 2.0.5 disputed home waters: buy their claim at their price, or sell yours at your price
        var dz = HomeWaters.disputedBetween(s, me.id, kid);
        if (dz.Count > 0)
        {
            double buy = HomeWaters.priceOf(s, kid, me.id, dz), sell = HomeWaters.priceOf(s, me.id, kid, dz);
            kit.Btn($"Buy the disputed waters ({dz.Count} tile{(dz.Count > 1 ? "s" : "")})", HomeWaters.canSell(s, kid, me.id), "They give up their claim: the tiles become your home waters alone and the -10 opinion from the dispute ends. Their price grows with how much the tiles guard their ports and capital, how much you threaten them, and the trade the tiles carry.",
                () => c.ActMsg("buyWaters", w => HomeWaters.aiAcceptsSale(w, kid, w.playerId!.Value, buy) ? (HomeWaters.sell(w, kid, w.playerId!.Value) is var r && r.ok, "Agreed: the waters are yours.") : (false, "They refuse to sell.")), $"{Num(buy)} gold");
            var sellChk = HomeWaters.canSell(s, me.id, kid);
            kit.Btn("Sell them our claim to the disputed waters", sellChk, "You give up your claim for gold: the tiles become their home waters alone and the -10 opinion from the dispute ends.",
                () => c.ActMsg("sellWaters", w => HomeWaters.priceOf(w, kid, w.playerId!.Value, dz) >= sell * 0.8 && !Rivals.areRivals(w, kid, w.playerId!.Value) ? (HomeWaters.sell(w, w.playerId!.Value, kid) is var r && r.ok, "They paid for the waters.") : (false, "They won't pay that much.")), $"{Num(sell)} gold");
        }
        foreach (var (type, a) in C.ACTIONS)
        {
            if (type == "peace") continue;
            if (type is "transfer" or "coalition") { kit.Add($"{a.name}…", () => c.OpenScreen("kingdom", kid)); continue; }
            var data = new ProposalData(); string label = a.name;
            if (type == "gift") { data.gold = 300; label = "Send a gift (300 gold)"; }
            if (type == "tribute") { data.gold = 50; label = "Demand tribute (50 gold a month)"; }
            if (type == "marriage")
            {
                var kin = Chars.livingOf(s, me.id).Where(x => x.dynasty == me.dynasty && x.spouse == null && Chars.isAdult(s, x) && Chars.age(s, x) < 40 && x.captive == null).ToList();
                if (kin.Count == 0) { kit.Btn(a.name, No("No unmarried family member of age"), "", () => { }); continue; }
                var pair = Actions.marriageCandidates(s, me.id, kid, kin[0].id);
                data.rel = kin[0].id; label = pair is var (x1, x2) ? $"Marry {x1.name} to {x2.name}" : a.name;
                if (kin.Count > 1) kit.Add($"{a.name} (choose who)…", () => c.OpenScreen("kingdom", kid));
            }
            var chk = Actions.canPropose(s, me.id, kid, type, data);
            string chance = null, ccls = null;
            if (chk.ok && type is not ("gift" or "guarantee"))
            {
                Actions.Eval ev = null; try { ev = Actions.evaluateProposal(s, me.id, kid, type, data); } catch { ev = null; }
                if (ev != null) (chance, ccls) = ev.score > 15 ? ("likely", "good") : ev.score > 0 ? ("possible", "warn") : ("unlikely", "bad");
            }
            var fed = Treaties.federationOf(s, me.id);
            if (type == "federation") label = fed != null ? $"Invite {K.@short} to the {fed.name}" : $"Found a federation with {K.@short}"; // 1.4.7
            string t = type; var d = data;
            void Send(string fedName)
            {
                if (fedName != null) d.name = fedName.Length > 40 ? fedName[..40] : fedName;
                c.ActMsg("propose:" + t, w =>
                {
                    var res = WithRng(w, rng => Actions.propose(w, w.playerId!.Value, kid, t, d, rng));
                    if (!res.ok) return (false, res.reason);
                    var pr = res as Actions.ProposeRes;
                    return (true, res.msg ?? (pr?.accepted == true ? "Accepted." : "Rejected."));
                });
            }
            kit.Btn(label, chk, a.desc, () =>
            {
                if (t == "federation" && fed == null) c.Prompt("Name the federation", "Name", $"League of {me.@short}", nm => { if (!string.IsNullOrWhiteSpace(nm)) Send(nm.Trim()); });
                else Send(null);
            }, chance, ccls);
        }
        // 1.4.6 rivals: every realm keeps one; the rivalry sours relations and war score against it counts 20% more
        if (Rivals.rivalOf(s, me.id) != kid)
        {
            kit.Sep();
            kit.Btn($"Name {K.@short} our rival", Rivals.canChooseRival(s, me, kid), "Relations -30 both ways; no alliance, pact or marriage with them; war score against them counts 20% more. A rival can be changed once in 10 years.",
                () => c.Act("rival", w => { Rivals.setRival(w, Me(w), kid, "chosen"); return (true, null); }, $"{K.name} is now your rival."));
        }
        else kit.Note($"{K.@short ?? K.name} is your rival.");
        kit.Sep(); kit.Add("Realm screen…", () => c.OpenScreen("kingdom", kid));
    }

    /// <summary>War side menu: declare war under each casus belli you hold (Conquest), or go to the realm screen.</summary>
    static void WarItems(World s, UiCtx c, Kingdom me, Kingdom K, Kit kit)
    {
        int kid = K.id;
        if (Wars.isAtWar(s, me.id, kid)) return;
        var cw = Wars.canDeclareWar(s, me.id, kid);
        string breaks = cw.breaks?.Count > 0 ? " This breaks: " + string.Join(", ", cw.breaks.Select(t => C.TREATY_TYPES[t.type]?.name ?? t.type)) + "." : "";
        void Go(string goal, WarsCb cb, string what) => c.Confirm($"Declare war on {K.name}?",
            $"{what}. Your armies must march into their land to besiege and occupy it. Peace is negotiated from the war screen.{breaks}", "Declare war", true,
            () => c.ActMsg("declareWar", w =>
            {
                var r = Wars.declareWar(w, w.playerId!.Value, kid, goal, new Wars.DeclareOpts { cb = cb });
                return (r.ok, r.ok ? $"War declared on {K.name}!" : r.reason);
            }));
        if (cw.independence) { kit.Add("War of independence", () => Go("independence", null, "Fight for your independence"), "danger"); return; }
        if (!cw.ok) { kit.Btn("Declare war", cw, "", () => { }); return; }
        foreach (var cb in CasusBelli.casusBelli(s, me.id, kid))
        {
            var d = C.CB[cb.type]; var cbb = cb;
            kit.Add($"Conquest: {d.name}", () => Go("conquest", cbb, $"{d.name}: {cbb.why}"), "danger", $"threat +{Js.Str(d.threat)}{(cb.type == "none" ? " · −10 legit." : "")}");
        }
        kit.Add("Other war goals…", () => c.OpenScreen("kingdom", kid));
        var al = Treaties.alliesOf(s, kid).Select(x => s.kingdoms[x].@short ?? s.kingdoms[x].name).ToList();
        kit.Note($"Their allies who may join: {(al.Count > 0 ? string.Join(", ", al) : "none known")}");
    }

    /// <summary>Side menu for one of your armies standing in the province.</summary>
    static void ArmyItems(World s, UiCtx c, Army a, Kit kit)
    {
        int aid = a.id; var loc = s.provinces[a.loc];
        kit.Add("Select (then right-click a destination)", () => c.SelectArmy(aid));
        if (a.path.Count > 0) kit.Add("Halt", () => c.Act("halt", w => { var x = w.armies[aid]; if (x != null) { x.path.Clear(); x.progress = 0; x.task = null; } return (true, null); }, null));
        // 2.0.4 army camps
        if (a.camp == null)
        {
            var me = s.K(a.owner); bool free = me != null && Camps.freeCampAt(s, me, loc);
            kit.Btn("Make camp", Camps.canCamp(s, a), "2 days to pitch. In camp: supply falls half as fast and the army refills toward its full strength (0.5% a day, half the recruit price). It cannot march until the camp is struck (1 day). Caught on the first day it fights at -10%.",
                () => c.Act("makeCamp", w => { var x = w.armies[aid]; if (x == null) return (false, "The army is gone."); var r = Camps.makeCamp(w, x); return (r.ok, r.reason); }, null),
                free ? "camp standing: free" : "5k gold · 1.5k wood · 2k stone · 1k iron");
        }
        else if (a.camp.stage != "break") kit.Add("Break camp (1 day)", () => c.Act("breakCamp", w => { var x = w.armies[aid]; if (x == null) return (false, "The army is gone."); var r = Camps.breakCamp(w, x); return (r.ok, r.reason); }, null));
        var others = Armies.armiesAt(s, a.loc).Where(b => b != a && b.owner == a.owner && b.path.Count == 0).Select(b => b.id).ToList();
        if (others.Count > 0) kit.Add(others.Count > 1 ? $"Merge {others.Count} other armies into it" : "Merge 1 other army into it", () => c.Act("merge", w =>
        {
            var x = w.armies[aid]; if (x == null) return (false, "The army is gone.");
            foreach (var bid in others) { var b = w.armies[bid]; if (b != null) Armies.mergeArmies(w, x, b); }
            return (true, null);
        }, null));
        if (Men(a) > 1) kit.Add("Split in half", () => c.Act("split", w =>
        {
            var x = w.armies[aid]; if (x == null) return (false, "The army is gone.");
            var half = new NumMap(); foreach (var (t, v) in x.units) half[t] = Math.Floor(v / 2);
            var r = Armies.splitArmy(w, x, half); if (r.ok) c.SelectArmy(r.army.id);
            return (r.ok, r.reason);
        }, null));
        if (loc.owner == a.owner) kit.Add("Put into the garrison", () => c.Act("toGarrison", w =>
        {
            var x = w.armies[aid]; if (x == null) return (false, "The army is gone.");
            var all = new NumMap(); foreach (var (t, v) in x.units) all[t] = v;
            var r = Armies.toGarrison(w, x, all); if (w.armies[aid] == null) c.SelectArmy(-1);
            return (r.ok, r.reason);
        }, null));
        kit.Add("Set general, formation, stance…", () => c.SelectArmy(aid));
        bool home = loc.owner == a.owner; double men = Men(a);
        kit.Add("Disband…", () => c.Confirm("Disband army?", $"{Num(men)} soldiers will go home{(home ? " and rejoin the population" : "")}.", "Disband", true,
            () => c.Act("disband", w => { var x = w.armies[aid]; if (x == null) return (false, "The army is gone."); Armies.disband(w, x, w.provinces[x.loc].owner == x.owner); c.SelectArmy(-1); return (true, null); }, "Army disbanded.")), "danger");
    }

    // ------------------------------------------------------------------ ctx14.js (1.4 actions)
    /// <summary>The capital's court actions inside "Crown &amp; court": prestige uses, King's Peace, private wars.</summary>
    static void Crown14(World s, UiCtx c, Kingdom me, Province p, Kit kit)
    {
        if (p.owner != me.id || p.id != me.capital) return;
        var P = C.PRESTIGE; var PW = C.PRIVATE_WAR; var RR = C.RANK_RULES;
        kit.Sep();
        kit.Note($"Prestige {Js.Str(Math.Floor(me.prestige))} · envoys {Js.Str(GreatPowers.envoysFree(s, me))}/{Js.Str(GreatPowers.envoyCap(s, me))} · honour {Js.Str(Math.Round(me.honor ?? 50))} · threat {Js.Str(Math.Round(me.threat))}");
        var pc = Ranks.pendingCrown(s, me);
        if (pc != null)
        {
            var cc = Ranks.canCrown(s, me);
            kit.Btn($"{(pc.kind == "rise" ? "Be crowned" : "Confirm the crown as")} {Cultures.cultureTitle(me.culture, pc.target)} ({Js.Str(cc.prestige)} prestige, {Js.Str(cc.gold)} gold)", cc,
                pc.kind == "rise" ? $"The realm becomes the {Cultures.rankRealm(me.culture, pc.target)} of {me.@short}. Needs stability {Js.Str(RR.stability)} and legitimacy {Js.Str(RR.legitimacy)}. +{Js.Str(RR.coronationLegit)} legitimacy."
                    : $"A new dynasty must be crowned within {Js.Str(RR.usurperYears)} years or the realm drops one rank.", () => Do(c, "crown", w => Ranks.crown(w, Me(w))));
        }
        else kit.Btn($"Hold a coronation ({Js.Str(P["coronation"])} prestige)", GreatPowers.canCoronation(s, me), $"+{Js.Str(P["coronationLegit"])} legitimacy; once every {Js.Str(P["coronationYears"])} years.",
            () => Do(c, "coronation", w => GreatPowers.coronation(w, Me(w))));
        if (Treaties.federationOf(s, me.id) != null)
            kit.Btn($"Host a federation election ({Js.Str(P["hostElection"])} prestige)", GreatPowers.canHostElection(s, me), $"Preside over the federation for {Js.Str(P["electionYears"])} years.",
                () => Do(c, "hostElection", w => GreatPowers.hostElection(w, Me(w))));
        if (!me.tribal)
        {
            bool on = !me.kingsPeace;
            kit.Btn(me.kingsPeace ? "Lift the King's Peace" : "Proclaim the King's Peace", OK,
                $"Bans private wars between your houses at {Js.Str(PW["kingsPeaceLoyalty"])} loyalty for every house; cannot be enforced under {Js.Str(PW["kingsPeaceLegit"])} legitimacy.",
                () => Do(c, "kingsPeace", w => PrivateWars.setKingsPeace(w, Me(w), on), on ? "The King's Peace is proclaimed." : "The King's Peace is lifted."));
        }
        foreach (var pw in PrivateWars.privateWarsOf(s, me))
        {
            var A = s.houses[pw.a]; var B = s.houses[pw.b]; int wid = pw.id; string aid = A.id, bid = B.id;
            kit.Note($"Private war: {A.name} vs {B.name} ({(pw.score >= 0 ? A.name : B.name)} ahead)");
            kit.Btn($"  Arbitrate ({Js.Str(PW["arbitratePrestige"])} prestige)", Need(me.prestige >= PW["arbitratePrestige"], $"Needs {Js.Str(PW["arbitratePrestige"])} prestige."),
                "The more renowned house wins; the loser takes a grievance.", () => Do(c, "arbitrate", w => PrivateWars.arbitratePrivateWar(w, Me(w), wid)));
            kit.Btn("  Forbid it", OK, $"Needs legitimacy {Js.Str(PW["forbidLegit"])}; otherwise they ignore you and you lose {Js.Str(-PW["forbidFail"])} legitimacy.",
                () => Do(c, "forbid", w => PrivateWars.forbidPrivateWar(w, Me(w), wid)));
            kit.Btn($"  Back {A.name}", OK, "The winner turns loyal; the other house feuds with you.", () => Do(c, "backSide", w => PrivateWars.backSide(w, Me(w), wid, aid), $"You back {A.name}."));
            kit.Btn($"  Back {B.name}", OK, "The winner turns loyal; the other house feuds with you.", () => Do(c, "backSide", w => PrivateWars.backSide(w, Me(w), wid, bid), $"You back {B.name}."));
        }
    }

    /// <summary>Tribe camp, vassal, federation, Great Power / prestige and spy side menus for a foreign province.</summary>
    static void Foreign14(World s, UiCtx c, Kingdom me, Province p, Kingdom ownerK, bool hidden, Kit kit)
    {
        var GA = C.GREAT_POWER.actions; var T = C.TRIBES; var P = C.PRESTIGE;
        int pid = p.id;
        // ---- a tribe's camp
        var t = !hidden ? Tribes.tribeAt(s, p) : null;
        if (t != null)
        {
            Tribe Tr(World w) => Tribes.tribeAt(w, w.provinces[pid]);
            kit.Submenu(t.name, () =>
            {
                kit.Note($"{t.name}: goodwill {Js.Str(Math.Round(Tribes.goodwill(t, me.id)))} (above {Js.Str(T.noRaidAbove)} they spare you)");
                kit.Btn($"Gift ({Js.Str(T.giftGold)} gold)", Need(me.res["gold"] >= T.giftGold, $"Needs {Js.Str(T.giftGold)} gold."), $"+{Js.Str(T.giftGoodwill)} goodwill.", () => Do(c, "giftTribe", w => Tribes.giftTribe(w, Me(w), Tr(w))));
                kit.Btn($"Hire a warband ({Js.Str(T.hireCost)} gold a year)", Tribes.canHireWarband(s, me, t), $"{Js.Str(T.hireMen)} riders for a year; counts against your Retinue cap.",
                    () => Do(c, "hireWarband", w => Tribes.hireWarband(w, Me(w), Tr(w), 1), "A warband rides to your capital."));
                kit.Btn($"Horse trade ({Js.Str(T.horseTradeCost)} gold)", Need(me.res["gold"] >= T.horseTradeCost, $"Needs {Js.Str(T.horseTradeCost)} gold."), "Light Cavalry costs 20% less for 5 years.",
                    () => Do(c, "horseTrade", w => Tribes.horseTrade(w, Me(w), Tr(w))));
                foreach (var R in s.kingdoms.Where(k => k.alive && k.id != me.id && k.id >= 0 && k.provinces.Any(q => s.provinces[q].neighbors.Any(n => n.id == pid))).Take(3))
                {
                    int rid = R.id;
                    kit.Btn($"Pay them to raid {R.@short} ({Js.Str(T.raidCost)} gold)", Need(me.res["gold"] >= T.raidCost, $"Needs {Js.Str(T.raidCost)} gold."), "If their spies find out, they gain a casus belli on you.",
                        () => Do(c, "payRaid", w => Tribes.payRaid(w, Me(w), Tr(w), rid)));
                }
                kit.Btn("Marry into the chieftain's kin", Tribes.canMarryTribe(s, me, t), $"+{Js.Str(T.marryGoodwill)} goodwill; after {Js.Str(T.marryClaimYears)} years you may absorb the tribe.",
                    () => Do(c, "marryTribe", w => Tribes.marryTribe(w, Me(w), Tr(w)), "A marriage seals the friendship."));
                kit.Btn("Absorb the tribe", Tribes.canAnnexTribe(s, me, t), "Half their warriors join your capital garrison; the tribe ends.", () => Do(c, "annexTribe", w => Tribes.annexTribe(w, Me(w), Tr(w))));
                int settle = me.provinces.Cast<int?>().FirstOrDefault(x => Tribes.canSettleTribe(s, me, t, x!.Value).ok) ?? -1;
                kit.Btn(settle >= 0 ? $"Settle them at {s.provinces[settle].name}" : "Settle them on your frontier",
                    settle >= 0 ? OK : Tribes.canSettleTribe(s, me, t, me.provinces.Cast<int?>().FirstOrDefault(x => x != me.capital) ?? -1),
                    "They become a Tribal March vassal guarding the border.", () => Do(c, "settleTribe", w => WithRng(w, rng => Tribes.settleTribe(w, Me(w), Tr(w), settle, rng))));
            });
        }
        if (ownerK == null || ownerK.id == me.id || hidden) return;
        int kid = ownerK.id;
        // ---- my vassal: type, tribute, ward, integration
        if (Treaties.overlordOf(s, kid) == me.id) kit.Submenu("Vassal", () =>
        {
            var vt = Subjects.vtypeOf(Subjects.vassalTreaty(s, me.id, kid));
            kit.Note($"Vassal ({C.VASSAL_TYPES[vt].name}), liberty {Js.Str(Math.Round(ownerK.liberty))}");
            foreach (var (id, d) in C.VASSAL_TYPES) if (id != vt) { string vid = id; kit.Btn($"Make {d.name}", OK, d.desc, () => Do(c, "vassalType", w => Subjects.setVassalType(w, Me(w), kid, vid))); }
            if (vt != "march")
            {
                kit.Btn("Raise tribute (+5%)", OK, "More gold; their liberty rises.", () => Do(c, "tribute", w => Subjects.changeTribute(w, Me(w), kid, 1)));
                kit.Btn("Lower tribute (-5%)", OK, "Less gold; their liberty falls.", () => Do(c, "tribute", w => Subjects.changeTribute(w, Me(w), kid, -1)));
            }
            kit.Btn("Demand a ward", OK, "Their heir is raised at your court: loyalty, and a claim if their line fails.", () => Do(c, "ward", w => Subjects.demandWard(w, Me(w), kid)));
            kit.Btn("Begin integration", Subjects.canIntegrate(s, me, kid), "Peaceful annexation over 5 years.", () => Do(c, "integrate", w => Subjects.startIntegration(w, Me(w), kid)));
        });
        // ---- federation (1.4.7: vault levels, withdrawals and loans are on the Federation screen)
        var f = Treaties.federationOf(s, me.id);
        if (f != null && f.members.Contains(kid)) kit.Submenu("Federation", () =>
        {
            int fid = f.id;
            kit.Add("Federation screen…", () => c.OpenScreen("federation", fid));
            kit.Btn("Deposit 1000 gold in the federation vault", Need(me.res["gold"] >= 1000, "Needs 1000 gold."), "Adds to the vault and to your weight in the council.", () => Do(c, "deposit", w => Subjects.deposit(w, Me(w), 1000)));
            var rv = FedRules.canRaiseVault(s, me);
            kit.Btn(rv.ok ? $"Propose vault level {Js.Str(rv.level)}" : "Propose the next vault level", rv, "The council votes; the cost comes from the vault.", () => Do(c, "vaultLevel", w => FedRules.proposeVaultLevel(w, Me(w))));
            double lim = FedRules.withdrawLimit(s, f, me.id);
            kit.Btn($"Request a withdrawal (up to {Js.Str(lim)} gold)…", lim > 0 ? FedRules.canWithdraw(s, me, lim) : No("The vault is empty."), "Asked on the Federation screen; the council votes.", () => c.OpenScreen("federation", fid));
            double lo = Math.Floor((f.vault?.gold ?? 0) * 0.1);
            kit.Btn($"Take a federation loan (up to {Js.Str(lo)} gold)…", lo > 0 ? FedRules.canBorrow(s, me, lo) : No("The vault is empty."), "2% a year, repaid monthly over 2 years.", () => c.OpenScreen("federation", fid));
        });
        if (f != null && !f.members.Contains(kid)) kit.Submenu("Federation", () =>
        {
            kit.Btn($"Propose a federation war on {ownerK.@short}", FedRules.canFedWar(s, me, "realm", kid), "The council votes; if it passes every member marches with you and the Federation Army is raised.",
                () => Do(c, "fedWar", w => FedRules.proposeFedWar(w, Me(w), "realm", kid)));
            if (s.coalitions.Any(x => x.target == kid))
                kit.Btn($"Propose a federation war on {ownerK.@short}'s coalition", FedRules.canFedWar(s, me, "coalition", kid), "Against every member of the coalition against them.",
                    () => Do(c, "fedWar", w => FedRules.proposeFedWar(w, Me(w), "coalition", kid)));
            var of = Treaties.federationOf(s, kid);
            if (of != null && of != f)
                kit.Btn($"Propose a federation war on the {of.name}", FedRules.canFedWar(s, me, "federation", kid), "Against their whole federation (a rival federation: you hold a casus belli).",
                    () => Do(c, "fedWar", w => FedRules.proposeFedWar(w, Me(w), "federation", kid)));
        });
        // ---- Great Power actions and prestige uses
        bool gp = Standing.isGreatPower(s, me.id);
        kit.Submenu(gp ? "Great Power" : "Prestige", () =>
        {
            kit.Note($"{(gp ? "Great Power · " : "")}prestige {Js.Str(Math.Floor(me.prestige))}");
            if (gp)
            {
                foreach (var act in new[] { "demand_tribute", "sphere", "guarantee" })
                {
                    var g = GA[act]; string a2 = act;
                    kit.Btn($"{g.name} ({Js.Str(g.prestige)} prestige{(g.threat > 0 ? $", +{Js.Str(g.threat)} threat" : "")})", GreatPowers.canGpAction(s, me.id, act, kid),
                        act == "demand_tribute" ? "5-10% of their income for 5 years; refusal gives you a casus belli." : act == "sphere" ? "Others need a casus belli to attack them and pay +50% war score." : "You join automatically if they are attacked.",
                        () => Do(c, "gp", w => WithRng(w, rng => GreatPowers.gpAction(w, w.playerId!.Value, a2, kid, null, rng))));
                }
                foreach (var w0 in s.wars.Where(x => x.active && (x.attLeader == kid || x.defLeader == kid)))
                {
                    int wid = w0.id;
                    kit.Btn($"Enforce peace in the {w0.name} ({Js.Str(GA["enforce_peace"].prestige)} prestige)", GreatPowers.canGpAction(s, me.id, "enforce_peace", wid), "White peace; refusal gives you a casus belli.",
                        () => Do(c, "gp", w => WithRng(w, rng => GreatPowers.gpAction(w, w.playerId!.Value, "enforce_peace", wid, null, rng))));
                    kit.Btn($"Call a congress on the {w0.name} ({Js.Str(GA["congress"].prestige)} prestige)", GreatPowers.canGpAction(s, me.id, "congress", wid), "The Great Powers vote on the terms, weighted by power.",
                        () => Do(c, "gp", w => WithRng(w, rng => GreatPowers.gpAction(w, w.playerId!.Value, "congress", wid, null, rng))));
                }
                foreach (var o in s.kingdoms)
                {
                    if (!o.alive || o.id == kid || o.id == me.id) continue;
                    bool inc = (s.incidents?[$"{kid}:{o.id}"]?.Count ?? 0) > 0 || (s.incidents?[$"{o.id}:{kid}"]?.Count ?? 0) > 0;
                    if (!inc) continue;
                    int oid = o.id;
                    kit.Btn($"Arbitrate {ownerK.@short} and {o.@short} ({Js.Str(GA["arbitrate"].prestige)} prestige)", GreatPowers.canGpAction(s, me.id, "arbitrate", kid, new GreatPowers.GpData { other = oid }),
                        "Settles their border quarrel; -1 threat.", () => Do(c, "gp", w => WithRng(w, rng => GreatPowers.gpAction(w, w.playerId!.Value, "arbitrate", kid, new GreatPowers.GpData { other = oid }, rng))));
                }
            }
            kit.Btn($"Press a marriage claim ({Js.Str(P["marriageClaim"])} prestige)", GreatPowers.canMarriageClaim(s, me, kid), "A claim on one of their provinces through royal blood (a casus belli for 5 years).",
                () => Do(c, "marriageClaim", w => GreatPowers.marriageClaim(w, Me(w), kid)));
        }, Js.Str(Math.Floor(me.prestige)));
        // ---- spy network
        double agents = Networks.agentsOn(me, kid);
        kit.Submenu("Spies", () =>
        {
            kit.Note($"Spy network in {ownerK.@short}: {Js.Str(Math.Floor(Networks.netOf(me, kid)))}/100, agents {Js.Str(agents)}");
            kit.Btn("Assign an agent", Need(me.spies > 0, "No free spies (recruit more in Espionage)."), $"Builds the network by about {Js.Str(C.SPY_NET.perSpyMonth)} a month.",
                () => Do(c, "agents", w => Networks.assignAgents(w, Me(w), kid, Networks.agentsOn(Me(w), kid) + 1), "Agent assigned."));
            if (agents > 0) kit.Btn("Recall an agent", OK, "The network will slowly fade.", () => Do(c, "agents", w => Networks.assignAgents(w, Me(w), kid, Networks.agentsOn(Me(w), kid) - 1), "Agent recalled."));
            if (Sim.Spies.on(s))
                foreach (var kv in Espionage.MISSIONS)
                {
                    if (Sim.Spies.RETIRED.Contains(kv.Key) || kv.Key == "expose_fabrication" || kv.Key == "false_intel" || kv.Key == "fabricate_claim") continue;
                    string mt = kv.Key; double ms = kv.Value.spies;
                    var ok = Sim.Spies.canMission(s, me, kid, mt);
                    if (ok.ok && Networks.isNetMission(mt)) ok = Networks.canNetMission(s, me, kid, mt);
                    if (ok.ok && me.spies < ms) ok = Res.No($"Needs {Js.Str(ms)} free spies.");
                    var od = Sim.Spies.odds(s, me, kid, mt, ms);
                    kit.Btn($"{kv.Value.name}: {Js.Str(Math.Round(od.chance * 100))}%", ok, kv.Value.desc + "\n" + Sim.Spies.oddsWhy(od),
                        () => Do(c, "spy", w => Espionage.sendMission(w, Me(w), kid, mt, ms), "Spies dispatched."));
                }
            kit.Add("Send spies on a mission…", () => c.OpenScreen("espionage", kid));
        }, $"network {Js.Str(Math.Floor(Networks.netOf(me, kid)))}");
    }
}
