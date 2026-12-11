using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;
using static Imperium.Data.C;

namespace Imperium.Client.Screens;

/// <summary>Court hub (1.4.7 screens/nobles.js, dynasty.js) and the Realm hub's Cultures and Market tabs (cultures.js,
/// market.js).</summary>
public static class CourtScreens
{
    public static void Register(Dictionary<string, ScreenDef> d)
    {
        d["nobles"] = new ScreenDef { Title = "Noble Houses", Render = Nobles };
        d["ledger"] = new ScreenDef { Title = "Realm Ledger", Render = Ledger };
        d["dynasty"] = new ScreenDef { Title = "Dynasty & Court", Render = Dynasty };
        d["cultures"] = new ScreenDef { Title = "Cultures", Render = CulturesScreen };
        d["market"] = new ScreenDef { Title = "Trade Market", Render = MarketScreen };
    }

    static UNode Section(string title, params object[] kids) => Card(H4(title), kids);
    static Kingdom MeK(World s, UiCtx c) => c.Me is int m && m >= 0 && m < s.kingdoms.Count ? s.kingdoms[m] : null;
    static string R(double x) => Js.Str(Math.Round(x));
    static string R1(double x) => Js.Str(Math.Round(x * 10) / 10);
    static string TipRows(IEnumerable<(string, double)> rows) => string.Join("\n", rows.Select(r => $"{r.Item1}: {(r.Item2 > 0 ? "+" : "")}{Js.Str(Math.Round(r.Item2 * 100) / 100)}"));
    static string F2(double x) => x.ToString("F2", System.Globalization.CultureInfo.InvariantCulture);
    static Kingdom Me(World w) => w.kingdoms[w.playerId!.Value];
    static House HouseIn(World w, string id) => w.houses?[id];

    // ---------------------------------------------------------------- noble houses
    static UNode HouseCard(World s, UiCtx c, Kingdom k, House hh)
    {
        var head = Houses.headOf(s, hh); var L = Houses.houseLoyalty(s, hh); var lands = Houses.baronies(s, hh);
        string hid = hh.id;
        var kin = Houses.marriageableKin(s, k);
        int? relId = c.Val("marry:" + hid) is string rv && int.TryParse(rv, out var ri) && kin.Any(x => x.id == ri) ? ri : kin.FirstOrDefault(x => x.id != k.rulerId)?.id ?? kin.FirstOrDefault()?.id;
        var pair = relId != null ? Houses.marriageCandidatesFor(s, k, hh, relId) : null;
        bool seatsFull = Houses.housesOf(s, k).Count(x => x.seat) >= Houses.councilSeats(s, k);
        string loyCls = Houses.isLoyal(hh) ? "good" : Houses.isDisloyal(hh) ? "bad" : "";
        var pills = RowC("nowrap", T(hh.name, "gold"));
        if (hh.title != null) pills.Kids.Add(T(hh.title, "small"));
        if (hh.seat) pills.Kids.Add(T("Council", "small good"));
        if (hh.imprisoned) pills.Kids.Add(T("Head imprisoned", "small bad"));
        if (hh.feud) pills.Kids.Add(T("Feud", "small bad"));
        var card = Card(RowC("nowrap", Swatch(Houses.houseColor(hh)),
            Col(pills, T($"{(head != null ? $"{head.name}, {Js.Str(Chars.age(s, head))}" : "no head")} · {SPECIALTY_NAMES[hh.specialty] ?? hh.specialty} · goal: {hh.goal} · renown {R(hh.renown)}", "small muted")).Cl("grow"),
            Col(T($"Loyalty {R(hh.loyalty)}", "small " + loyCls), BarV(hh.loyalty, 100, Houses.isLoyal(hh) ? "green" : Houses.isDisloyal(hh) ? "red" : "")).W(120)
                .Tip($"Loyalty {Js.Str(L.value)}\n{TipRows(L.parts)}\n\nLoyal at {Js.Str(HOUSES.loyal)}+, disloyal under {Js.Str(HOUSES.disloyal)}, plotting under 30.")),
            T($"Lands: {(lands.Count > 0 ? string.Join(", ", lands.Select(p => p.name)) : "none (landless)")} · share of the realm's nobles {R(Houses.housePower(s, hh, k) * 100)}% · members {Houses.membersOf(s, hh).Count}"
                + (hh.conspiracy > 0 ? $" · conspiracy {R(hh.conspiracy)}%" : "") + (hh.demand != null ? " · has a demand pending" : ""), "small" + (hh.conspiracy > 0 ? " bad" : "")));
        if (!k.isPlayer) return card;
        void Do(string what, Func<World, House, Res> f) => c.ActMsg("house:" + what, w => { var h2 = HouseIn(w, hid); if (h2 == null) return (false, "The house is gone."); var r = f(w, h2); return (r.ok, r.ok ? r.msg : r.reason); });
        var row = Row();
        row.Kids.Add(Btn(hh.seat ? "Dismiss from council" : "Give council seat", () => Do("seat", (w, h2) => Houses.setSeat(w, Me(w), h2, !h2.seat)), "small",
            hh.seat ? "Dismissing a councillor angers the house." : seatsFull ? $"All {Js.Str(Houses.councilSeats(s, k))} seats are taken." : $"+{Js.Str(COUNCIL.loyalty)} loyalty; the council gives a bonus by the house's specialty.",
            !hh.seat && (seatsFull || hh.imprisoned)));
        for (int i = 0; i < GIFTS.Count; i++)
        {
            double g = GIFTS[i]; int li = i;
            row.Kids.Add(Btn($"Gift {Num(g)}", () => Do("gift", (w, h2) => Houses.giftHouse(w, Me(w), h2, g)), "small", $"+{new[] { 5, 10, 15 }[li]} loyalty, fading over 5 years.", k.res.Get("gold", 0) < g));
        }
        row.Kids.Add(hh.title != null ? Btn("Revoke title", () => Do("title", (w, h2) => Houses.revokeTitle(w, Me(w), h2)), "small", "Revoking a title is a grievance.")
            : Btn("Grant title", () => Do("title", (w, h2) => Houses.grantTitle(w, Me(w), h2)), "small", "+5 loyalty and renown. At most half the houses hold titles."));
        card.Kids.Add(row);
        if (hh.marriage == null && kin.Count > 0)
        {
            var mrow = RowC("nowrap", Select(kin.Select(x => (Js.Str(x.id), ArmyPanel.CharLabel(s, k, x), (string)null)), Js.Str(relId ?? -1), v => { c.Vals["marry:" + hid] = v; c.Refresh(); })
                .Tip("Which of your kin to marry into this house. The house chooses whom it offers."));
            int? rel = relId;
            for (int i = 0; i < DOWRIES.Count; i++)
            {
                double dw = DOWRIES[i]; int li = i;
                mrow.Kids.Add(Btn($"Marriage ({Num(dw)})", () => Do("marry", (w, h2) => Houses.arrangeMarriage(w, Me(w), h2, dw, rel)), "small",
                    pair is { } p ? $"Marry {p.Item1.name} to {p.Item2.name}. Dowry {Num(dw)} gold: +{new[] { 10, 15, 20 }[li]} loyalty while the marriage lasts; ends a feud." : "This house has no unmarried adult of the opposite sex to offer.",
                    pair == null || k.res.Get("gold", 0) < dw));
            }
            card.Kids.Add(mrow);
        }
        string hname = hh.name;
        card.Kids.Add(Row(hh.imprisoned ? Btn("Release head", () => Do("release", (w, h2) => Houses.release(w, Me(w), h2)), "small")
                : Btn("Imprison head", () => Do("imprison", (w, h2) => Houses.imprison(w, Me(w), h2)), "small", "Stops a conspiracy at once, but the house feuds with you and the others are alarmed."),
            Btn("Exile", () => c.Confirm("Exile house", $"Exile {hname}? Its lands pass to other houses, legitimacy falls by 5 and every other house takes a grievance.", "Exile", true,
                () => Do("exile", (w, h2) => Houses.exile(w, Me(w), h2))), "small danger", "The house leaves the realm; its lands go to other houses. −5 legitimacy and every house is alarmed.")));
        return card;
    }

    static UNode FamilyTree(World s, House hh)
    {
        var head = Houses.headOf(s, hh);
        if (head == null) return T("No head.", "muted small");
        var col = Col();
        void Walk(Character ch, int depth)
        {
            string line = $"{new string(' ', depth * 3)}{(depth > 0 ? "└ " : "")}{ch.name}{(ch.alive ? $", {Js.Str(Chars.age(s, ch))}" : $" († {Util.fmtDate(ch.died ?? 0)})")}{(ch.spouse is int sp && s.chars[sp] != null ? $" ⚭ {s.chars[sp].name}" : "")}{(ch.id == hh.headId ? " (head)" : "")}";
            col.Kids.Add(T(line, "small" + (ch.alive ? "" : " muted")));
            if (depth < 3) foreach (var id in ch.children ?? new()) if (s.chars[id] is { } kid) Walk(kid, depth + 1);
        }
        Walk(head, 0);
        return col;
    }

    static UNode Nobles(World s, UiCtx c, int _)
    {
        var k = MeK(s, c); if (k == null) return T("No realm.", "muted");
        var hs = Houses.housesOf(s, k);
        var left = Col(T($"{hs.Count} houses · council {hs.Count(x => x.seat)} / {Js.Str(Houses.councilSeats(s, k))} seats (3 + 1 per 2 Palace levels) · crown lands {Crown.crownLands(s, k).Count} / {Js.Str(Crown.crownSlots(s, k))}. Barons run every province except the capital and crown lands; they pass on 90% of its yield.", "small muted"));
        if (hs.Count == 0) left.Kids.Add(T(k.tribal ? "Tribes have clans, not noble houses." : "The realm has no noble houses.", "muted"));
        foreach (var hh in hs.OrderBy(x => x.loyalty)) left.Kids.Add(HouseCard(s, c, k, hh));
        var right = Col();
        right.Kids.Add(Section("Royal Court", T("A gold sink that buys legitimacy and house loyalty.", "small muted"),
            Choice(new[] { 0, 3, 5, 7, 10 }.Select(p => (Js.Str(p), p > 0 ? p + "%" : "None", p > 0 ? $"Spend {p}% of income on the court: +{F2(p * LEGIT["courtPerPct"])} legitimacy a month, +{Js.Str(p * COURT["loyaltyPerPct"])} loyalty for every house." : "No court spending.")),
                Js.Str(k.courtSpend), v => { double p = double.Parse(v, System.Globalization.CultureInfo.InvariantCulture); c.Act("court", w => { var r = Houses.setCourtSpend(w, Me(w), p); return (r.ok, r.reason); }, null); }),
            k.courtSpend > 0 ? T($"About {Num(Houses.courtCost(k))} gold a month.", "small") : null));
        var lb = Houses.legitimacyBreakdown(s, k); double drift = lb.Sum(x => x.Item2);
        right.Kids.Add(Section("Legitimacy", Col(T($"{R(k.legitimacy)} ({(drift >= 0 ? "+" : "")}{F2(drift)} a month)"), BarV(k.legitimacy, 100, k.legitimacy >= LEGIT["high"] ? "green" : k.legitimacy < LEGIT["low"] ? "red" : "")).Tip(TipRows(lb)),
            T("80+: +2 stability, +5% tax, fewer demands. Under 50: −2 stability and conspiracies grow twice as fast. Under 30: pretenders may rise in civil war.", "small muted")));
        string cur = Houses.lawOf(k);
        var laws = Row();
        foreach (var (id, d) in SUCCESSION_LAWS)
        {
            if (d.tribalOnly && !k.tribal) continue;
            var ok = Houses.canChangeLaw(s, k, id); string lid = id;
            laws.Kids.Add(Btn(d.name, () => c.Act("law", w => { var r = Houses.changeLaw(w, Me(w), lid); return (r.ok, r.reason); }, $"Succession law: {d.name}."), "small" + (cur == id ? " primary" : ""),
                $"{d.name}\n{d.desc}" + (cur == id ? "" : ok.ok ? $"\nChanging costs {Js.Str(-LAW_CHANGE["legitimacy"])} legitimacy and {Js.Str(-LAW_CHANGE["stability"])} stability; once every {R(LAW_CHANGE["cooldownDays"] / Util.DPY)} years." : "\n" + ok.reason),
                cur != id && !ok.ok));
        }
        right.Kids.Add(Section("Succession law", laws));
        if (k.government != "commonwealth")
        {
            bool ready = Houses.commonwealthReady(s, k);
            right.Kids.Add(Section("Path to the Commonwealth", T($"Needs Civil Law {Js.Str(COMMONWEALTH["civilLaw"])}, University {Js.Str(COMMONWEALTH["university"])} in the capital and {Js.Str(COMMONWEALTH["loyalHouses"])}+ houses loyal for about {R(COMMONWEALTH["loyalDays"] / Util.DPY)} years. Houses loyal that long: {hs.Count(x => x.loyalSince is double ls && s.day - ls >= COMMONWEALTH["loyalDays"])}.", "small" + (ready ? " good" : " muted"))));
        }
        if (hs.Count > 0)
        {
            string pick = c.Val("nobleTree") is string pt && hs.Any(x => x.id == pt) ? pt : hs[0].id;
            right.Kids.Add(Section("Family trees", Choice(hs.Select(x => (x.id, x.name, (string)null)), pick, v => { c.Vals["nobleTree"] = v; c.Refresh(); }), FamilyTree(s, hs.First(x => x.id == pick))));
        }
        return RowC("cols", left.W(560), right.W(400));
    }

    // ---------------------------------------------------------------- realm ledger
    static UNode Ledger(World s, UiCtx c, int _)
    {
        var k = MeK(s, c); if (k == null) return T("No realm.", "muted");
        var hs = Houses.housesOf(s, k);
        var ab = Economy.adminBreakdown(s, k); double used = Economy.adminUsed(s, k), cap = k.mods.Get("adminCapTotal", 0), ox = Economy.overextension(s, k);
        var internalBox = Section("Internal",
            Col(T($"Admin budget {R1(used)} / {R1(cap)}", "gold"), BarV(used, Math.Max(1, cap), ox > 0 ? "red" : "green"),
                ox > 0 ? T($"Over budget by {R1(ox)}: lower output and growing unrest.", "small bad") : null).Tip(TipRows(ab.Select(x => (x.label, x.v))) + $"\n\nCapacity {R1(cap)} (Palace, Town Hall, techs, ruler)."),
            Kv("Stability", T(R(k.stability)).Tip(TipRows(Economy.stabilityBreakdown(s, k).Select(x => (x.label, x.v)))), "Legitimacy", R(k.legitimacy), "Provinces", Js.Str(k.provinces.Count),
                "Unrest > 50", Js.Str(k.provinces.Count(pid => s.provinces[pid].unrest > 50)), "Gold a month", Num(Math.Round(k.stats.prod.Get("gold", 0) * 30)), "Treasury", Num(Math.Round(k.res.Get("gold", 0)))));
        var nob = Section("Nobles",
            Kv("Houses", Js.Str(hs.Count), "Loyal (60+)", Js.Str(hs.Count(Houses.isLoyal)), "Disloyal (<35)", Js.Str(hs.Count(Houses.isDisloyal)), "Plotting", Js.Str(hs.Count(x => x.conspiracy > 0)),
                "Council", $"{hs.Count(x => x.seat)} / {Js.Str(Houses.councilSeats(s, k))}", Crown.crownName(k), $"{Crown.crownLands(s, k).Count} / {Js.Str(Crown.crownSlots(s, k))}",
                "Royal Court", k.courtSpend > 0 ? $"{Js.Str(k.courtSpend)}%" : "none", "Succession", SUCCESSION_LAWS[Houses.lawOf(k)]?.name ?? "—"),
            Row(Btn("Open noble houses", () => c.OpenScreen("nobles"), "small")));
        var vassals = Treaties.vassalsOf(s, k.id).Select(v => s.kingdoms[v]).Where(v => v.alive).ToList();
        var ext = Section("External",
            Kv("Wars", Js.Str(Wars.warsOf(s, k.id).Count), "Vassals", vassals.Count > 0 ? string.Join(", ", vassals.Select(v => $"{(string.IsNullOrEmpty(v.@short) ? v.name : v.@short)} (liberty {R(v.liberty)})")) : "none",
                "Overlord", k.overlord is int ov ? s.kingdoms[ov].name : "none", "Prestige", R(k.prestige), "Honour", R(k.honor ?? 50),
                "Threat", R(k.threat), "Great Power", Standing.isGreatPower(s, k.id) ? "yes" : "no", "Power share", (Standing.powerShare(s, k.id) * 100).ToString("F1", System.Globalization.CultureInfo.InvariantCulture) + "%",
                "Envoys free", $"{Js.Str(GreatPowers.envoysFree(s, k))} / {Js.Str(GreatPowers.envoyCap(s, k))}",
                "Claims held", Js.Str((s.claims ?? new()).Count(x => x.holder == k.id && x.until > s.day)), "Claims against you", Js.Str((s.claims ?? new()).Count(x => x.target == k.id && x.until > s.day)),
                "Spy networks", Js.Str(k.spyNet?.Count ?? 0), "Private wars", Js.Str(PrivateWars.privateWarsOf(s, k).Count), "King's Peace", k.kingsPeace ? "proclaimed" : "no",
                "Retinue", $"{Js.Str(Tribes.retinueUsed(s, k))} / {Js.Str(Tribes.retinueCap(s, k))}"));
        return RowC("cols", internalBox.W(470), Col(nob, ext).W(470));
    }

    // ---------------------------------------------------------------- dynasty & court
    static string PostName(World s, Character ch) => ch.post == null ? "" : ch.post.type switch
    {
        "ruler" => "♛ Ruler",
        "governor" => $"Governor of {(ch.post.pid is int p && p >= 0 && p < s.provinces.Count ? s.provinces[p].name : "?")}",
        "general" => $"General of {(ch.post.army is int a && s.armies[a] != null ? s.armies[a].name : "an army")}",
        "admiral" => $"Admiral of {(ch.post.fleet is int f && s.fleets?[f] != null ? s.fleets[f].name : "a fleet")}",
        _ => ch.post.type,
    };
    static string CharTip(World s, Character ch)
    {
        var k = ch.kingdomId is int kid ? s.K(kid) : null;
        var line = k != null ? Kin.lineOf(s, k, ch) : default; string kin = k != null ? Kin.kinLabel(s, k, ch) : null; var rv = Kin.rivalOf(s, ch);
        return $"{ch.name}\n{line.name}{(line.kind == "house" && line.house != null ? $" (house loyalty {R(line.house.loyalty)})" : "")}{(kin != null ? " · " + kin : "")}\n"
            + (rv != null ? $"Rival: {rv.name}{(ch.rivalWhy != null ? " (" + ch.rivalWhy + ")" : "")}\n" : "")
            + $"Administration {Js.Str(ch.skills.Get("admin", 0))} · Martial {Js.Str(ch.skills.Get("martial", 0))} · Diplomacy {Js.Str(ch.skills.Get("diplomacy", 0))} · Intrigue {Js.Str(ch.skills.Get("intrigue", 0))}\n"
            + $"Loyalty {R(ch.loyalty)} · Health {R(ch.health)}\nGovernor rank {Js.Str(Chars.charLevel(ch.xp?.Get("gov", 0) ?? 0))} · General rank {Js.Str(Chars.charLevel(ch.xp?.Get("gen", 0) ?? 0))}"
            + (ch.spouse is int sp && s.chars[sp] != null ? "\nMarried to " + s.chars[sp].name : "");
    }
    static string Traits(Character ch) => string.Join(", ", (ch.traits ?? new()).Select(t => TRAITS[t]?.name ?? t));
    static UNode Person(World s, Character ch, int rulerId) =>
        Card(T(ch.name + (ch.id == rulerId ? " ♛" : ""), ch.alive ? "gold" : "muted"),
            T(ch.alive ? $"age {Js.Str(Chars.age(s, ch))}" : $"died {Util.fmtDate(ch.died ?? 0)}{(ch.deathCause != null ? " (" + ch.deathCause + ")" : "")}", "small muted"),
            ch.traits?.Count > 0 ? T(Traits(ch), "small", string.Join("\n", ch.traits.Select(t => $"{TRAITS[t]?.name}: {TRAITS[t]?.desc}"))) : null,
            ch.post != null ? T(PostName(s, ch), "small") : null).Tip(CharTip(s, ch)).W(170);

    static UNode Dynasty(World s, UiCtx c, int _)
    {
        var k = MeK(s, c); if (k == null) return T("No realm.", "muted");
        var ruler = s.chars[k.rulerId]; var hr = Chars.findHeir(s, k);
        var left = Col();
        left.Kids.Add(Section("The crown",
            RowC("nowrap", ruler != null ? Person(s, ruler, k.rulerId) : T("The throne is empty.", "muted"),
                hr?.heir != null ? Col(T($"Heir ({hr.claim})", "small muted"), Person(s, hr.heir, -1)) : T("No heir! The realm faces a succession crisis.", "bad")),
            Kv("Title", Culture.rulerTitle(s, k), "Gender law", Chars.genderLawText(k.culture), "House", k.dynasty, "Succession law", SUCCESSION_LAWS[Houses.lawOf(k)]?.name ?? Nice(GOVERNMENTS[k.government]?.succession),
                "Legitimacy", R(k.legitimacy), "Regent", k.regent is int rg && s.chars[rg] != null ? s.chars[rg].name : "none"),
            T("When the ruler dies, the heir inherits. A child heir rules under a regent. With no heir, a noble claims the throne or the realm passes through marriage to another dynasty. Disputed successions can spark civil war.", "small muted")));
        var tree = Col();
        if (ruler != null)
        {
            var parents = new[] { ruler.father, ruler.mother }.Where(x => x is int).Select(x => s.chars[x!.Value]).Where(x => x != null).ToList();
            if (parents.Count > 0) tree.Kids.Add(Col(T("Parents", "small muted"), RowC("wrap", parents.Select(x => Person(s, x, k.rulerId)).ToArray())));
            var spouse = ruler.spouse is int sp ? s.chars[sp] : null;
            tree.Kids.Add(Col(T("Ruler", "small muted"), RowC("wrap", Person(s, ruler, k.rulerId), spouse != null ? Person(s, spouse, -1) : null)));
            var kids = (ruler.children ?? new()).Select(id => s.chars[id]).Where(x => x != null).ToList();
            if (kids.Count > 0) tree.Kids.Add(Col(T("Children", "small muted"), RowC("wrap", kids.Select(x => Person(s, x, k.rulerId)).ToArray())));
            var grand = kids.SelectMany(x => x.children ?? new()).Select(id => s.chars[id]).Where(x => x != null).ToList();
            if (grand.Count > 0) tree.Kids.Add(Col(T("Grandchildren", "small muted"), RowC("wrap", grand.Select(x => Person(s, x, k.rulerId)).ToArray())));
        }
        left.Kids.Add(Section("Royal family", tree));
        var court = Chars.courtOf(s, k).Where(x => x.alive).OrderByDescending(x => x.post != null ? 1 : 0).ToList();
        var tbl = Table(Th(new[] { "Name", "Family", "Age", "Adm", "Mar", "Dip", "Int", "Loyalty", "Traits", "Post" }.Select(t => T(t, "muted"))));
        foreach (var ch in court)
        {
            bool rivalOfRuler = Kin.rivalOf(s, ch)?.id == k.rulerId;
            var line = Kin.lineOf(s, k, ch); string kin = Kin.kinLabel(s, k, ch);
            tbl.Kids.Add(Tr(null, T(ch.name + (ch.dynasty == k.dynasty ? " ⚜" : "") + (rivalOfRuler ? " ⚔" : ""), rivalOfRuler ? "bad" : null, CharTip(s, ch)),
                T(string.Join(" · ", new[] { line.name, kin }.Where(x => !string.IsNullOrEmpty(x))), "small"), T(Js.Str(Chars.age(s, ch)), "right"),
                T(Js.Str(ch.skills.Get("admin", 0)), "right"), T(Js.Str(ch.skills.Get("martial", 0)), "right"), T(Js.Str(ch.skills.Get("diplomacy", 0)), "right"), T(Js.Str(ch.skills.Get("intrigue", 0)), "right"),
                T(R(ch.loyalty), "right" + (ch.loyalty < 35 ? " bad" : "")), T(Traits(ch), "small"),
                ch.post != null ? T(PostName(s, ch), "small") : T(Chars.isAdult(s, ch) ? "available" : "child", "small muted")));
        }
        var right = Section($"Court ({court.Count})", tbl, T("Appoint governors from a province panel and generals from an army panel. Disloyal ambitious nobles may plot. ⚜ marks members of the royal house, ⚔ a rival of the ruler.", "small muted"));
        return RowC("cols", left.W(420), right.W(560));
    }

    // ---------------------------------------------------------------- cultures
    static string Pct(double v) => v >= 0.995 ? "100%" : v < 0.01 && v > 0 ? "<1%" : R(v * 100) + "%";
    static string ColorOf(string cu) => CULTURE_GROUPS[Cultures.groupOf(cu)]?.color ?? "#888888";
    static UNode MixBar(IEnumerable<(string label, double v, string color)> parts)
    {
        var row = RowC("nowrap mix");
        foreach (var (l, v, col) in parts) if (v > 0) { var sw = Swatch(col, $"{l}: {Pct(v)}"); sw.MinW = (float)Math.Max(2, v * 300); row.Kids.Add(sw); }
        return row;
    }

    static UNode CulturesScreen(World s, UiCtx c, int _)
    {
        var k = MeK(s, c); if (k == null) return T("No realm.", "muted");
        var pop = Culture.realmCultures(s, k); double total = pop.Sum(x => x.Value); if (total == 0) total = 1;
        var byCulture = pop.OrderByDescending(x => x.Value).ToList();
        var byGroup = new Dictionary<string, double>(); foreach (var (cu, n) in byCulture) { var g = Cultures.groupOf(cu); byGroup[g] = byGroup.GetValueOrDefault(g) + n; }
        double slots = Culture.acceptedSlots(s, k); int used = k.acceptedCultures?.Count ?? 0;
        var G = CULTURE_GROUPS[Cultures.groupOf(k.culture)];
        var left = Col();
        left.Kids.Add(Section($"{Culture.cultureName(k.culture)} ({G?.name} group)", Kv("Ruler's title", Culture.rulerTitle(s, k), "Accepted cultures", $"{used} of {Js.Str(slots)}", "Group homeland", G?.where ?? "—"), T(G?.desc ?? "", "small muted")));
        var pc = Section("People by culture", MixBar(byCulture.Select(x => (Culture.cultureName(x.Key), x.Value / total, ColorOf(x.Key)))));
        foreach (var (cu, n) in byCulture)
        {
            bool acc = Culture.isAccepted(k, cu), prim = cu == k.culture; var can = Culture.canAcceptCulture(s, k, cu); string cc = cu;
            pc.Kids.Add(RowC("nowrap", Swatch(ColorOf(cu)), T(Culture.cultureName(cu) + $" · {CULTURE_GROUPS[Cultures.groupOf(cu)]?.name}{(prim ? " · primary" : acc ? " · accepted" : "")}", acc ? null : "bad").Cl("grow"),
                T($"{Num(Math.Round(n))} ({Pct(n / total)})", "small"),
                prim ? null : Btn(acc ? "Revoke" : "Accept", () => c.Act("culture", w => acc ? Culture.revokeCulture(w, Me(w), cc) : Culture.acceptCulture(w, Me(w), cc), acc ? "Culture no longer accepted." : "Culture accepted."), "small",
                    acc ? "Stop accepting this culture." : can.ok ? "Accept: its people no longer count as foreign (no happiness or tax penalty)." : can.reason, !acc && !can.ok)));
        }
        pc.Kids.Add(T($"Accepted cultures: 1 + 1 per 3 Palace levels. People of a culture you have not accepted give up to {Js.Str(CULTURE_RULES.foreignHappy)} happiness and {R(CULTURE_RULES.foreignTax * 100)}% tax, in proportion to their share of the province.", "small muted"));
        left.Kids.Add(pc);
        var pg = Section("People by culture group", MixBar(byGroup.Select(x => (CULTURE_GROUPS[x.Key]?.name ?? x.Key, x.Value / total, CULTURE_GROUPS[x.Key]?.color ?? "#888888"))));
        foreach (var (g, n) in byGroup.OrderByDescending(x => x.Value)) pg.Kids.Add(RowC("nowrap", Swatch(CULTURE_GROUPS[g]?.color ?? "#888888"), T(CULTURE_GROUPS[g]?.name ?? g).Cl("grow"), T(Pct(n / total), "small")));
        left.Kids.Add(pg);
        var rows = k.provinces.Select(pid => s.provinces[pid]).OrderBy(p => Culture.sharesOf(p).Get(k.culture, 0)).ThenByDescending(p => p.pop).ToList();
        var tbl = Table(Th(new[] { "Province", "People", "Culture mix", Culture.cultureName(k.culture), "Per year", "Not accepted" }.Select(t => T(t, "muted"))));
        foreach (var p in rows)
        {
            var sh = Culture.sharesOf(p).OrderByDescending(x => x.Value).ToList();
            double yearly = sh.Sum(x => x.Key == k.culture ? 0 : Math.Min(x.Value, Culture.assimilationRate(s, p, k, x.Key)));
            double f = Culture.foreignShare(s, p); int pid = p.id;
            tbl.Kids.Add(Tr(() => { c.CloseScreen(); c.CenterOn(pid); c.SelectProvince(pid); }, T(p.name), T(Num(Math.Round(p.pop)), "right"),
                Col(MixBar(sh.Select(x => (Culture.cultureName(x.Key), x.Value, ColorOf(x.Key)))), T(string.Join(" · ", sh.Take(3).Select(x => $"{Culture.cultureName(x.Key)} {Pct(x.Value)}")), "small muted")),
                T(Pct(Culture.sharesOf(p).Get(k.culture, 0)), "right"), T(yearly > 0 ? $"+{F2(yearly * 100)}%" : "—", "right small"), T(f > 0.005 ? Pct(f) : "—", "right " + (f > 0.005 ? "bad" : "muted"))));
        }
        var right = Section("Provinces", tbl, T($"Assimilation is very slow: each year about {F2(CULTURE_RULES.assimilationPerYear * 100)}% of a province's people take up your culture ({(CULTURE_RULES.assimilationPerYear * CULTURE_RULES.sameGroupMult * 100).ToString("F1", System.Globalization.CultureInfo.InvariantCulture)}% within the same group), +{R(CULTURE_RULES.templeMult * 100)}% faster per Temple and Town Hall level, +{R(CULTURE_RULES.nobleMult * 100)}% with a full noble class. A conquered province keeps its people for generations.", "small muted"));
        return RowC("cols", left.W(420), right.W(560));
    }

    // ---------------------------------------------------------------- market
    /// <summary>2.2 single market: your realm market trades on its own; you set how many days of each good to keep, and
    /// can make an emergency purchase at +25%.</summary>
    static UNode MarketScreen22(World s, UiCtx c, Kingdom k)
    {
        var mk = s.market;
        var root = Col(RowC("cols",
            Section("Your realm market", Kv("Trade fee", (RealmMarket.tradeFee(s, k) * 100).ToString("F1", System.Globalization.CultureInfo.InvariantCulture) + "%", "Gold", Num(k.res.Get("gold", 0)), "Storage", Num(k.storage))).W(420),
            Section("How the market works", T("Your merchants trade every month on the shared world market: they buy what runs short and sell surpluses. Set a stock target to tell them how many days of a good to keep: below it they buy, well above it they sell. Without a target they follow their own judgement. In an emergency you can buy at once, at a 25% premium. Markets, Harbors, Roads, the Trade and Transportation technologies lower the fee.", "small")).W(520)));
        var tbl = Table(Th(new[] { "Good", "Price", "World stock", "You have", "Days", "Keep", "Emergency buy", "Price history" }.Select(t => T(t, "muted"))));
        foreach (var g in RealmMarket.GOODS)
        {
            var d = mk.goods[g]; double q = c.ValInt("mkt:" + g, 500); string gg = g;
            var qb = Market.quote(s, k, g, q); double cost = Math.Ceiling(qb.gold * Market.EMERGENCY_PREMIUM);
            double use = Math.Max(1, Math.Max(k.use?.Get(g, 0) ?? 0, RealmMarket.baseUse(k, g)));
            double tgt = k.stockDays?.Get(g, 0) ?? 0;
            tbl.Kids.Add(Tr(null, T(Nice(g)), T(F2(d.price)), T(Num(d.stock), "right"), T(Num(k.res.Get(g, 0)), "right"), T(Num(k.res.Get(g, 0) / use), "right", "Days your stock lasts at today's use."),
                Select(RealmMarket.STOCK_CHOICES.Select(v => (Js.Str(v), v == 0 ? "auto" : $"{Js.Str(v)} days", (string)null)), Js.Str(tgt), v => c.Act("stockTarget", w => { var r = RealmMarket.setStockTarget(w, Me(w), gg, double.Parse(v, System.Globalization.CultureInfo.InvariantCulture)); return (r.ok, r.reason); }, null)),
                RowC("nowrap", Input(Js.Str(q), t => { if (int.TryParse(t, out var v) && v > 0) c.Vals["mkt:" + gg] = Js.Str(v); }, "qty", () => c.Refresh()).W(70),
                    Btn($"Buy ({Num(cost)}g)", () => c.ActMsg("trade", w => { var r = ContextMenu.WithRng(w, rng => Market.trade(w, Me(w), gg, q, rng)); return (r.ok, r.msg); }), "small primary", $"Arrives at once; costs about {Num(cost)} gold with the fee and the 25% premium.")),
                d.hist.Count > 1 ? Chart(d.hist.Select((v, i) => ((double)i, v))).Cl("spark") : T("—", "muted")));
        }
        root.Kids.Add(Section("Goods", tbl));
        return root;
    }
    static UNode MarketScreen(World s, UiCtx c, int _)
    {
        var k = MeK(s, c); if (k == null) return T("No realm.", "muted");
        var mk = s.market; double cap = Market.transportCap(s, k), used = k.marketTrades.Get("buy", 0) + k.marketTrades.Get("sell", 0);
        if (s.genVersion >= 4) return MarketScreen22(s, c, k);
        var root = Col(RowC("cols",
            Section("Your trading house", Kv("Market fee", (Market.fee(s, k) * 100).ToString("F1", System.Globalization.CultureInfo.InvariantCulture) + "%", "Transport this month", $"{Num(used)} / {Num(cap)}", "Gold", Num(k.res.Get("gold", 0)), "Storage", Num(k.storage))).W(420),
            Section("How the market works", T("All realms trade on one shared market with limited stock. Buying drains stock and raises the price; selling floods it and lowers the price. Stocks drift back toward equilibrium each month. Fees fall with Markets and the Trade technology; Markets and Transportation raise how much you can move per month. Caravans may be raided while you are at war.", "small")).W(520)));
        var tbl = Table(Th(new[] { "Good", "Price", "Stock", "You have", "Quantity", "Buy", "Sell", "Price history" }.Select(t => T(t, "muted"))));
        foreach (var g in TRADE_GOODS)
        {
            var d = mk.goods[g]; double q = c.ValInt("mkt:" + g, 500);
            var qb = Market.quote(s, k, g, q); var qs = Market.quote(s, k, g, -q);
            double trend = d.hist.Count > 1 ? d.price - d.hist[Math.Max(0, d.hist.Count - 6)] : 0;
            string gg = g;
            void DoTrade(int sign) => c.ActMsg("trade", w => { var r = ContextMenu.WithRng(w, rng => Market.trade(w, Me(w), gg, sign * q, rng)); return (r.ok, r.msg); });
            tbl.Kids.Add(Tr(null, T(Nice(g)), RowC("nowrap", T(F2(d.price)), T(trend > 0.01 ? "▲" : trend < -0.01 ? "▼" : "•", trend > 0.01 ? "bad small" : trend < -0.01 ? "good small" : "muted small")),
                T(Num(d.stock), "right", $"Equilibrium stock {Num(d.eq)}"), T(Num(k.res.Get(g, 0)), "right"),
                Input(Js.Str(q), t => { if (int.TryParse(t, out var v) && v > 0) c.Vals["mkt:" + gg] = Js.Str(v); }, "qty", () => c.Refresh()).W(80),
                Btn($"Buy ({Num(qb.gold)}g)", () => DoTrade(1), "small primary", $"Cost about {Num(qb.gold)} gold including fee"),
                Btn($"Sell ({Num(qs.gold)}g)", () => DoTrade(-1), "small", $"Earn about {Num(qs.gold)} gold after fee"),
                d.hist.Count > 1 ? Chart(d.hist.Select((v, i) => ((double)i, v))).Cl("spark").Tip($"Last {d.hist.Count} months: {F2(d.hist.Min())} to {F2(d.hist.Max())}") : T("—", "muted")));
        }
        root.Kids.Add(Section("Goods", tbl, T($"Prices can move between {Js.Str(Market.minPrice)}× and {Js.Str(Market.maxPrice)}× of each good's base price. Quotes update as you change the quantity.", "small muted")));
        return root;
    }
}
