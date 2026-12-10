namespace Imperium.Sim;

/// <summary>nobles/houses.js. Part 2: creation, baronies, loyalty, council, demands, conspiracies, legitimacy, laws, monthly.</summary>
public static partial class Houses
{
    static HOUSES_T H => HOUSES;
    public static List<Character> membersOf(World state, House h) => Chars.livingOfHouse(state, h.id);

    public static House createHouse(World state, Rng rng, Kingdom k, Character head = null)
    {
        string id = "h" + state.nextId++;
        string name = head?.dynasty ?? Names.dynastyName(rng, k.culture);
        if (head == null) { rng.Chance(0.8); head = Chars.createChar(state, rng, new Chars.CharOpts { culture = k.culture, gender = "m", dynasty = name, kingdomId = k.id, born = state.day - rng.Int(25, 55) * DAYS_PER_YEAR, noble = true }); }
        var h = new House
        {
            id = id, kingdomId = k.id, name = name, headId = head.id, renown = rng.Int(10, 40), specialty = rng.Pick(H.specialties), goal = rng.Pick(H.goals),
            loyalty = 55, gifts = new(), grievances = new(), seat = false, title = null, imprisoned = false, conspiracy = 0, demand = null, wealth = 0, loyalSince = null, founded = state.day, feud = false, marriage = null,
        };
        (state.houses ??= new OMap<House>())[id] = h;
        if (state._hx != null && state._hx.day == state.day && ReferenceEquals(state._hx.houses, state.houses)) { if (!state._hx.byK.TryGetValue(h.kingdomId, out var a)) state._hx.byK[h.kingdomId] = a = new List<House>(); a.Add(h); }
        head.house = id; head.spec = h.specialty; head.noble = true;
        if (state.genesisOpen && Chars.isAdult(state, head) && rng.Chance(0.7))
        {
            var sp = Chars.createChar(state, rng, new Chars.CharOpts { culture = k.culture, gender = head.gender == "m" ? "f" : "m", dynasty = Names.dynastyName(rng, k.culture), kingdomId = k.id, born = head.born + rng.Int(-5, 5) * DAYS_PER_YEAR, noble = true });
            Chars.marry(state, head, sp); sp.house = id; sp.spec = h.specialty;
            for (int i = 0; i < rng.Int(0, 2); i++)
            {
                double a = Math.Max(0, Chars.age(state, head) - rng.Int(20, 32));
                var kid = Chars.createChar(state, rng, new Chars.CharOpts { culture = k.culture, gender = rng.Chance(0.5) ? "m" : "f", dynasty = name, kingdomId = k.id, born = state.day - a * DAYS_PER_YEAR, father = head.gender == "m" ? head.id : sp.id, mother = head.gender == "m" ? sp.id : head.id, noble = true });
                kid.house = id; kid.spec = h.specialty;
            }
        }
        return h;
    }
    static readonly string[] HOUSE_COLORS = { "#7a2e2e", "#2e4f7a", "#3d6b35", "#7a6a2e", "#5a2e7a", "#2e7a72", "#8a4a1f", "#4a4a4a", "#9a3d6b", "#1f5a8a" };
    public static string houseColor(House h) { uint x = 0; foreach (var ch in (h?.name ?? "") + (h?.id ?? "")) x = unchecked(x * 31 + ch); return HOUSE_COLORS[x % HOUSE_COLORS.Length]; }
    public static double houseTarget(Kingdom k) => Clamp(H.min + Math.Floor(k.provinces.Count / H.perProvinces), H.min, H.max);
    public static void initHouses(World state, Rng rng, Kingdom k)
    {
        if (k.tribal) return;
        var nobles = Chars.livingOf(state, k.id).Where(c => c.noble && c.dynasty != k.dynasty && c.house == null && Chars.isAdult(state, c) && c.spouse == null).ToList();
        while (housesOf(state, k).Count < houseTarget(k) && (state.genesisOpen || nobles.Count > 0))
        {
            Character n = null; if (nobles.Count > 0) { n = nobles[0]; nobles.RemoveAt(0); }
            createHouse(state, rng, k, n);
        }
        assignBaronies(state, k);
    }
    public static void assignBaronies(World state, Kingdom k)
    {
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (pid == k.capital) p.direct = true; if (string.IsNullOrEmpty(p.focus) && pid != k.capital) p.focus = defaultFocus(state, k, p, null); }
        var hs = housesOf(state, k).Where(h => !h.imprisoned).ToList(); if (hs.Count == 0) return;
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid];
            if (pid == k.capital) { p.baron = null; p.direct = true; continue; }
            if (p.direct) { p.baron = null; continue; }
            if (!string.IsNullOrEmpty(p.baron) && houseOf(state, p.baron)?.kingdomId == k.id && !houseOf(state, p.baron).gone) continue;
            var h = hs.OrderBy(a => a.loyalty).ThenBy(a => baronies(state, a).Count).First();
            p.baron = h.id; p.direct = false; if (string.IsNullOrEmpty(p.focus)) p.focus = defaultFocus(state, k, p, h);
            addGift(state, h, BARONS["grantGift"], "granted land");
        }
    }
    static string defaultFocus(World state, Kingdom k, Province p, House h)
    {
        if (h?.specialty == "mercantile") return "economy";
        if (h?.specialty == "martial") return "military";
        if (h?.specialty == "pious") return "faith";
        return (p.buildings?["farm"] ?? 0) < 3 ? "growth" : "economy";
    }
    public static List<Province> baronies(World state, House h) => state.provinces.Where(p => p.baron == h.id && p.owner == h.kingdomId).ToList();

    static double fade(World state, IEnumerable<(double v, double from, double until)> list) { double s = 0; foreach (var g in list) if (g.until > state.day) s += g.v * (g.until - state.day) / Math.Max(1, g.until - g.from); return s; }
    public static void addGift(World state, House h, double v, string why) => h.gifts.Add(new HousesGifts { v = v, from = state.day, until = state.day + H.grievanceDays, why = why });
    public static void addGrievance(World state, House h, double v, string why) => h.grievances.Add(new HousesGrievances { v = -Math.Abs(v), from = state.day, until = state.day + H.grievanceDays, why = why });
    public static double housePower(World state, House h, Kingdom k)
    {
        double mine = 0, all = 0;
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; double n = Or(p.nobles, 0); all += n; if (p.baron == h.id) mine += n; }
        return all > 0 ? mine / all : 0;
    }
    public static Loyalty houseLoyalty(World state, House h)
    {
        var k = state.kingdoms[h.kingdomId]; var head = headOf(state, h);
        var ruler = state.chars[k.rulerId];
        double traits = 0; foreach (var t in head?.traits ?? new List<string>()) traits += t == "loyal" ? 15 : t == "ambitious" ? -12 : t == "greedy" ? -6 : 0;
        double n = Math.Max(1, housesOf(state, k).Count);
        double direct = k.provinces.Count(pid => pid != k.capital && state.provinces[pid].direct);
        return loyaltyFormula(new LoyaltyIn
        {
            @base = 42, attitude = traits + (ruler != null && ruler.traits.Contains("charismatic") ? 5 : 0) - (ruler != null && ruler.traits.Contains("cruel") ? 5 : 0),
            powerShare = housePower(state, h, k), fairShare = 1.5 / n, cultureMatch = head == null || head.culture == k.culture || (k.acceptedCultures ?? new List<string>()).Contains(head.culture),
            faithMatch = true, gifts = Round(fade(state, h.gifts.Select(g => (g.v, g.from, g.until)))), grievances = Round(fade(state, h.grievances.Select(g => (g.v, g.from, g.until)))),
            extra = new()
            {
                ("Clan tradition (Drevan)", Round(Or(k.mods?.Get("houseLoyalty", 0) ?? 0, 0))), ("Council seat", h.seat ? COUNCIL.loyalty : 0), ("Title", h.title != null ? 5 : 0), ("Marriage to the crown", h.marriage != null ? h.marriage.bonus : 0),
                ("Legitimacy of the crown", Round((k.legitimacy - 60) * 0.2)), ("Royal Court", Round(k.courtSpend * COURT["loyaltyPerPct"])),
                ("Feud with the crown", h.feud ? -20 : 0), ("Head is the ruler's rival", head != null && ruler != null && (Kin.isRivalOf(state, head, ruler) || Kin.isRivalOf(state, ruler, head)) ? -10 : 0), ("Imprisoned head", h.imprisoned ? -30 : 0), ("Crown rules land directly", -Math.Min(15, direct * 3)),
                ("Landless", baronies(state, h).Count > 0 ? 0 : -10), ("Commonwealth", k.government == "commonwealth" ? -5 : 0), ("King's Peace", PrivateWars.kingsPeaceLoyalty(k)),
            },
        });
    }
    public static double directSlots() => 0;
    public static double directUsed(World state, Kingdom k) => k.provinces.Count(pid => pid != k.capital && state.provinces[pid].direct);
    public static Res canTakeDirect() => Res.No("Only the capital is ruled directly; other provinces govern themselves by their policy.");
    public static Res grantProvince(World state, Kingdom k, Province p, string hid)
    {
        var h = houseOf(state, hid); if (h == null || h.kingdomId != k.id || p.owner != k.id || p.id == k.capital) return Res.No("Cannot grant this province.");
        var old = houseOf(state, p.baron); if (old != null && old != h) addGrievance(state, old, 10, $"lost {p.name}");
        p.baron = h.id; p.direct = false; if (string.IsNullOrEmpty(p.focus)) p.focus = defaultFocus(state, k, p, h); addGift(state, h, BARONS["grantGift"], $"granted {p.name}");
        return Res.Ok();
    }
    public static Res setFocus(World state, Kingdom k, Province p, string f) { if (f == null || FOCUS[f] == null || p.owner != k.id) return Res.No("Invalid focus."); p.focus = f; return Res.Ok(); }
    public static double levyFactor(World state, Province p)
    {
        if (p.direct) { var k = p.owner != null ? state.K(p.owner.Value) : null; double lv = 0; if (k != null && p.id != k.capital) { var g = k.government != null ? CROWN.govs[k.government] : null; lv = Or(g?.levies ?? 0, 0); } return 1 + lv; }
        if (string.IsNullOrEmpty(p.baron)) return 1; var h = houseOf(state, p.baron); if (h == null) return 1;
        return isLoyal(h) ? BARONS["levyLoyal"] : isDisloyal(h) ? BARONS["levyDisloyal"] : BARONS["levyNeutral"];
    }
    public static double councilSeats(World state, Kingdom k) => Clamp(Math.Floor(COUNCIL.@base + (k.capital >= 0 && k.capital < state.provinces.Count ? state.provinces[k.capital].buildings["palace"] : 0) * COUNCIL.perPalace), COUNCIL.@base, COUNCIL.max);
    public static Res setSeat(World state, Kingdom k, House h, bool on)
    {
        if (on && housesOf(state, k).Count(x => x.seat) >= councilSeats(state, k)) return Res.No($"The council has {Str(councilSeats(state, k))} seats (3 + 1 per 2 Palace levels).");
        if (on && h.imprisoned) return Res.No("Their head is in prison.");
        if (!on && h.seat) addGrievance(state, h, 8, "dismissed from the council");
        h.seat = on; k.modsDirty = true; return Res.Ok();
    }
    public static Res giftHouse(World state, Kingdom k, House h, double gold)
    {
        if (k.res["gold"] < gold) return Res.No($"Needs {Str(gold)} gold.");
        k.res["gold"] -= gold; addGift(state, h, NoblesData.giftLoyalty(gold), "gift"); h.renown = Math.Min(100, h.renown + 1); h.wealth += gold;
        return Res.Ok();
    }
    public static Res grantTitle(World state, Kingdom k, House h)
    {
        if (h.title != null) return Res.No("They already hold a title.");
        if (housesOf(state, k).Count(x => x.title != null) >= Math.Ceiling(housesOf(state, k).Count / 2.0)) return Res.No("At most half the houses can hold titles.");
        h.title = "Count"; h.renown = Math.Min(100, h.renown + 5); return Res.Ok();
    }
    public static Res revokeTitle(World state, Kingdom k, House h) { if (h.title == null) return new Res { ok = false }; h.title = null; addGrievance(state, h, 12, "title revoked"); return Res.Ok(); }
    public static List<Character> marriageableKin(World state, Kingdom k) => Chars.livingOf(state, k.id).Where(c => c.dynasty == k.dynasty && c.spouse == null && Chars.isAdult(state, c) && c.captive == null).ToList();
    public static (Character, Character)? marriageCandidatesFor(World state, Kingdom k, House h, int? relId = null)
    {
        var royals = marriageableKin(state, k).Where(c => relId != null ? c.id == relId : c.id != k.rulerId).ToList();
        var theirs = membersOf(state, h).Where(c => c.spouse == null && Chars.isAdult(state, c) && c.captive == null).ToList();
        foreach (var a in royals) { var b = theirs.Where(x => x.gender != a.gender).OrderBy(x => Math.Abs(x.born - a.born)).FirstOrDefault(); if (b != null) return (a, b); }
        return null;
    }
    public static Res arrangeMarriage(World state, Kingdom k, House h, double dowry, int? relId = null)
    {
        var pair = marriageCandidatesFor(state, k, h, relId); if (pair == null) return Res.No("No unmarried adult pair between your dynasty and this house.");
        if (!DOWRIES.Contains(dowry)) dowry = DOWRIES[0];
        if (k.res["gold"] < dowry) return Res.No($"Needs a dowry of {Str(dowry)} gold.");
        var (p0, p1) = pair.Value;
        k.res["gold"] -= dowry; Chars.marry(state, p0, p1);
        int i = DOWRIES.IndexOf(dowry); h.marriage = new HouseMarriage { a = p0.id, b = p1.id, bonus = new[] { 10, 15, 20 }[i] }; h.renown = Math.Min(100, h.renown + new[] { 3, 5, 8 }[i]); h.feud = false;
        History.chronicle(state, "marriage", $"{p0.name} of {k.name} married {p1.name} of {h.name}.", new[] { k.id }, 1);
        return Res.Ok();
    }
    public static Res imprison(World state, Kingdom k, House h)
    {
        if (h.imprisoned) return Res.No("Already imprisoned.");
        h.imprisoned = true; h.conspiracy = 0; h.seat = false; h.feud = true; k.modsDirty = true;
        foreach (var o in housesOf(state, k)) if (o != h) addGrievance(state, o, 4, $"the arrest of {h.name}");
        History.chronicle(state, "nobles", $"{k.name} threw the head of {h.name} into prison.", new[] { k.id }, 1);
        return Res.Ok();
    }
    public static Res release(World state, Kingdom k, House h) { if (!h.imprisoned) return new Res { ok = false }; h.imprisoned = false; return Res.Ok(); }
    public static Res exile(World state, Kingdom k, House h)
    {
        if (housesOf(state, k).Count <= 1) return Res.No("You cannot exile your last noble house.");
        h.gone = true; h.seat = false;
        foreach (var p in baronies(state, h)) { p.baron = null; p.direct = false; }
        foreach (var c in membersOf(state, h)) { c.kingdomId = null; c.post = null; }
        k.legitimacy = Math.Max(0, k.legitimacy - 5);
        foreach (var o in housesOf(state, k)) addGrievance(state, o, 10, $"the exile of {h.name}");
        assignBaronies(state, k); k.modsDirty = true;
        History.chronicle(state, "nobles", $"{k.name} exiled {h.name}; its lands passed to other houses.", new[] { k.id }, 2);
        return Res.Ok();
    }
    public static Res setCourtSpend(World state, Kingdom k, double pct) { k.courtSpend = pct <= 0 ? 0 : Clamp(Round(pct), COURT["minPct"], COURT["maxPct"]); return Res.Ok(); }
    public static double courtCost(Kingdom k) => Round((k.stats?.prod?.Get("gold", 0) ?? 0) * 30 * k.courtSpend / 100);

    // ---------------- demands and conspiracies
    static bool demandOk(World state, Kingdom k, House h, HouseDemand d) => d.kind switch { "seat" => !h.seat, "gold" => true, "title" => h.title == null, "land" => d.pid != null, _ => false };
    static string demandText(World state, House h, HouseDemand d) => d.kind switch
    {
        "seat" => $"{h.name} demands a seat on the council.",
        "gold" => $"{h.name} demands {Str(d.gold ?? 0)} gold for its services.",
        "title" => $"{h.name} demands a title.",
        _ => $"{h.name} demands the province of {(d.pid != null ? state.provinces[d.pid.Value].name : "undefined")}.",
    };
    static void makeDemand(World state, Kingdom k, House h, Rng rng)
    {
        var kinds = h.goal == "land" ? new[] { "land", "gold" } : h.goal == "office" ? new[] { "seat", "title" } : h.goal == "wealth" ? new[] { "gold", "title" } : new[] { "seat", "gold" };
        var kind = rng.Pick(kinds);
        var d = new HouseDemand { kind = kind, until = state.day + H.demandDays };
        if (kind == "gold") d.gold = Round(Clamp((k.stats?.prod?.Get("gold", 0) ?? 0) * 30 * 0.5, 500, 5000) / 100) * 100;
        if (kind == "land") { var p = k.provinces.Select(pid => state.provinces[pid]).Where(q => q.id != k.capital && q.baron != h.id).OrderByDescending(q => q.pop).FirstOrDefault(); d.pid = p?.id; }
        if (!demandOk(state, k, h, d)) return;
        h.demand = d;
        if (!aiControlled(k)) state.pending.Add(new PendingItem { id = state.nextId++, type = "house_demand", house = h.id, day = state.day, text = demandText(state, h, d) });
        else { answerDemand(state, k, h, AiAnswers.houseDemand(state, k, h, d)); Usage.aiUse(state, k, "house_demand_answered"); }
    }
    public static Res canAnswerDemand(World state, Kingdom k, House h, bool accept)
    {
        var d = h.demand; if (d == null) return Res.No("No demand.");
        if (!accept) return Res.Ok();
        if (d.kind == "gold" && k.res["gold"] < d.gold) return Res.No($"Needs {Str(d.gold ?? 0)} gold.");
        if (d.kind == "seat" && housesOf(state, k).Count(x => x.seat) >= councilSeats(state, k)) return Res.No("No free council seat (dismiss someone first).");
        if (d.kind == "title" && housesOf(state, k).Count(x => x.title != null) >= Math.Ceiling(housesOf(state, k).Count / 2.0)) return Res.No("No title left to grant.");
        return Res.Ok();
    }
    public sealed class AnswerRes : Res { public bool accepted; }
    public static Res answerDemand(World state, Kingdom k, House h, bool accept)
    {
        var d = h.demand; if (d == null) return Res.No("No demand.");
        var c = canAnswerDemand(state, k, h, accept); if (!c.ok) accept = false;
        if (accept)
        {
            if (d.kind == "gold") { k.res["gold"] -= d.gold.Value; h.wealth += d.gold.Value; }
            if (d.kind == "seat") h.seat = true;
            if (d.kind == "title") h.title = "Count";
            if (d.kind == "land" && d.pid != null) grantProvince(state, k, state.provinces[d.pid.Value], h.id);
            addGift(state, h, 8, "demand met"); k.modsDirty = true;
        }
        else addGrievance(state, h, -H.refuseGrievance, "demand refused");
        h.demand = null; state.pending = state.pending.Where(p => !(p.type == "house_demand" && p.house == h.id)).ToList();
        return new AnswerRes { ok = true, accepted = accept };
    }
    static void conspiracyMonthly(World state, Kingdom k, House h, Rng rng)
    {
        if (h.imprisoned || h.loyalty >= H.conspiracyAt) { h.conspiracy = Math.Max(0, h.conspiracy - 2); return; }
        h.conspiracy = h.conspiracy + (H.conspiracyAt - h.loyalty) * H.conspiracyRate * (k.legitimacy < LEGIT["low"] ? 2 : 1) * (headOf(state, h)?.traits.Contains("ambitious") == true ? 1.5 : 1) * PrivateWars.usurperPlotMult(state, h, k);
        if (h.conspiracy >= 100) revolt(state, k, h, rng, "conspiracy");
    }
    static Kingdom revolt(World state, Kingdom k, House h, Rng rng, string why)
    {
        var plotters = housesOf(state, k).Where(x => x == h || (isDisloyal(x) && !x.imprisoned)).ToList();
        var provs = plotters.SelectMany(x => baronies(state, x).Select(p => p.id)).Where(pid => pid != k.capital && state.provinces[pid].controller == k.id).ToList();
        foreach (var x in plotters) x.conspiracy = 0;
        if (provs.Count == 0 || provs.Count >= k.provinces.Count) { k.stability = Math.Max(0, k.stability - 10); return null; }
        var leader = headOf(state, h); if (leader != null) { leader.post = null; leader.kingdomId = k.id; }
        var r = Rebellion.spawnRebellion(state, k, "succession", rng, new Rebellion.SpawnOpts { leader = leader, provinces = provs });
        if (r != null)
        {
            state.nobleRevolts = state.nobleRevolts + 1;
            foreach (var x in plotters) { x.kingdomId = r.id; foreach (var c in membersOf(state, x)) c.kingdomId = r.id; }
            History.chronicle(state, "nobles", $"{(why == "pretender" ? "A pretender" : "A conspiracy")} of {h.name}{(plotters.Count > 1 ? $" and {plotters.Count - 1} other houses" : "")} rose against {k.name}.", new[] { k.id, r.id }, 3);
        }
        return r;
    }

    // ---------------- legitimacy
    public static List<(string, double)> legitimacyBreakdown(World state, Kingdom k)
    {
        var o = new List<(string, double)>(); void add(string l, double v) { if (Math.Abs(v) >= 0.005) o.Add((l, Round(v * 100) / 100)); }
        var hs = housesOf(state, k); var cap = state.provinces[k.capital];
        add("Palace", (cap?.buildings["palace"] ?? 0) * LEGIT["perPalace"]);
        add("Loyal houses", hs.Count(isLoyal) * LEGIT["perLoyalHouse"]);
        add("Disloyal houses", hs.Count(isDisloyal) * LEGIT["perDisloyalHouse"]);
        double same = (double)k.provinces.Count(pid => state.provinces[pid].religion == k.religion) / Math.Max(1, k.provinces.Count);
        add("Faith of the people above 80%", same > 0.8 ? LEGIT["faithShare"] : 0);
        bool elected = k.government == "commonwealth" || k.succession == "elective";
        var ruler = state.chars[k.rulerId]; var heir = Chars.findHeir(state, k).heir;
        if (!elected)
        {
            add("Ruler of 40+ with an adult heir", ruler != null && Chars.age(state, ruler) >= 40 && heir != null && Chars.isAdult(state, heir) ? LEGIT["adultHeir"] : 0);
            add("No heir", heir != null ? 0 : LEGIT["noHeir"]);
            add("Regency", k.regent != null ? LEGIT["regency"] : 0);
        }
        add("Royal Court", k.courtSpend * LEGIT["courtPerPct"]);
        add("Charismatic ruler", ruler != null && ruler.traits.Contains("charismatic") ? 0.1 : 0);
        add("The crown must keep earning it", -(k.legitimacy - 50) * LEGIT["regression"]);
        return o;
    }
    public static void legitimacyEvent(World state, Kingdom k, double delta, string why)
    {
        if (k == null) return; k.legitimacy = Clamp(k.legitimacy + delta, 0, 100);
        if (k.isPlayer && Math.Abs(delta) >= 5) History.notify(state, $"Legitimacy {(delta > 0 ? "+" : "")}{Str(delta)}: {why}.", delta > 0 ? "info" : "bad", "realm");
    }
    public static string lawOf(Kingdom k) => !string.IsNullOrEmpty(k.succession) ? k.succession : (k.government == "commonwealth" ? "elective" : k.tribal ? "tanistry" : k.government == "theocracy" ? "elective" : "primogeniture");
    public static Res canChangeLaw(World state, Kingdom k, string law)
    {
        var L = law != null ? SUCCESSION_LAWS[law] : null; if (L == null) return Res.No("Unknown law.");
        if (lawOf(k) == law) return Res.No("Already your law.");
        if (L.tribalOnly && !k.tribal) return Res.No("Tanistry is for tribal realms.");
        if (k.government == "commonwealth") return Res.No("The Commonwealth always elects its leader.");
        if (state.day - (k.lawChanged ?? -1e9) < LAW_CHANGE["cooldownDays"]) return Res.No("Succession can change once every 10 years.");
        return Res.Ok();
    }
    public static Res changeLaw(World state, Kingdom k, string law)
    {
        var c = canChangeLaw(state, k, law); if (!c.ok) return c;
        k.succession = law; k.lawChanged = state.day; legitimacyEvent(state, k, LAW_CHANGE["legitimacy"], "new succession law"); k.stability = Math.Max(0, k.stability + LAW_CHANGE["stability"]);
        return Res.Ok();
    }
    public sealed class Election { public Character heir; public double share; }
    public static Election election(World state, Kingdom k, int? excludeId = null)
    {
        var hs = housesOf(state, k).Where(h => !h.imprisoned).ToList();
        var cands = Chars.livingOf(state, k.id).Where(c => c.id != excludeId && Chars.isAdult(state, c) && c.captive == null && (c.dynasty == k.dynasty || hs.Any(h => h.headId == c.id))).ToList();
        if (cands.Count == 0) return null;
        var votes = new List<(int id, double v)>();
        foreach (var h in hs)
        {
            double w = 1 + h.renown / 25;
            var pick = h.loyalty >= 50 || h.headId == excludeId
                ? cands.Where(c => c.dynasty == k.dynasty).OrderByDescending(c => c.skills["admin"] + c.skills["diplomacy"]).ThenBy(c => c.id).FirstOrDefault()
                : state.chars[h.headId];
            var c = pick ?? cands[0];
            int i = votes.FindIndex(x => x.id == c.id);
            if (i < 0) votes.Add((c.id, w)); else votes[i] = (c.id, votes[i].v + w);
        }
        double total = votes.Sum(x => x.v); if (total == 0) total = 1;
        var top = votes.OrderByDescending(x => x.v).ThenBy(x => x.id).Select(x => ((int, double)?)x).FirstOrDefault() ?? (cands[0].id, 1);
        return new Election { heir = state.chars[top.Item1], share = top.Item2 / total };
    }

    // ---------------- monthly
    public static void noblesMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("noblesMonthly");
        foreach (var k in state.kingdoms.Where(x => x.alive).ToList())
        {
            if (k.tribal) continue;
            if (housesOf(state, k).Count == 0) initHouses(state, rng, k);
            assignBaronies(state, k);
            var hs = housesOf(state, k);
            foreach (var h in hs)
            {
                var head = headOf(state, h);
                if (head == null || !head.alive || head.kingdomId != k.id)
                {
                    var next = membersOf(state, h).Where(c => c.kingdomId == k.id).OrderBy(c => c.born).FirstOrDefault();
                    if (next != null) { h.headId = next.id; h.imprisoned = false; } else { h.gone = true; foreach (var p in baronies(state, h)) p.baron = null; continue; }
                }
                if (h.marriage != null && !(state.chars[h.marriage.a]?.alive == true && state.chars[h.marriage.b]?.alive == true)) h.marriage = null;
                h.gifts = h.gifts.Where(g => g.until > state.day).ToList(); h.grievances = h.grievances.Where(g => g.until > state.day).ToList();
                h.loyalty = houseLoyalty(state, h).value;
                if (!isLoyal(h)) h.loyalSince = null; else if (h.loyalSince == null) h.loyalSince = state.day;
                h.renown = Clamp(h.renown + (h.seat ? 0.1 : 0) + (h.title != null ? 0.05 : 0) - 0.02, 0, 100);
                if (h.demand != null && h.demand.until < state.day) { if (k.isPlayer) answerDemand(state, k, h, false); else h.demand = null; }
                if (h.demand == null && h.loyalty < 70 && rng.Chance(H.demandChance * (k.legitimacy >= LEGIT["high"] ? 0.5 : 1))) makeDemand(state, k, h, rng);
                conspiracyMonthly(state, k, h, rng);
                if (!k.alive) break;
            }
            if (!k.alive) continue;
            if (hs.Count < H.max) { var big = hs.FirstOrDefault(h => membersOf(state, h).Count > H.maxMembers); if (big != null) splitCadet(state, rng, k, big); }
            if (hs.Count < houseTarget(k) && rng.Chance(0.05))
            {
                var n = Chars.livingOf(state, k.id).FirstOrDefault(c => c.noble && c.house == null && c.dynasty != k.dynasty && Chars.isAdult(state, c) && c.gender != "f");
                if (n != null) createHouse(state, rng, k, n);
            }
            foreach (var pid in k.provinces) state.provinces[pid].levy = levyFactor(state, state.provinces[pid]);
            if (k.courtSpend != 0) { double c = courtCost(k); if (k.res["gold"] >= c) k.res["gold"] -= c; else k.courtSpend = 0; }
            double drift = 0; foreach (var (_, v) in legitimacyBreakdown(state, k)) drift += v;
            k.legitimacy = Clamp(k.legitimacy + drift, 0, 100);
            if (k.legitimacy < LEGIT["crisis"] && k.provinces.Count >= 3 && rng.Chance(LEGIT["pretenderChance"]))
            {
                var h = hs.Where(x => !x.imprisoned && !x.gone).OrderBy(a => a.loyalty).FirstOrDefault();
                if (h != null) revolt(state, k, h, rng, "pretender");
            }
            k.modsDirty = true;
        }
    }
    static void splitCadet(World state, Rng rng, Kingdom k, House h)
    {
        var kids = membersOf(state, h).Where(c => c.id != h.headId && Chars.isAdult(state, c) && c.dynasty == h.name).OrderBy(c => c.born).ToList();
        var founder = kids.Count > 0 ? kids[^1] : null; if (founder == null) return;
        var dn = $"{h.name} the Younger"; founder.dynasty = dn.Length > 40 ? dn.Substring(0, 40) : dn;
        var nh = createHouse(state, rng, k, founder); nh.renown = Round(h.renown / 2); nh.specialty = h.specialty; founder.spec = h.specialty;
        foreach (var cid in founder.children) { var c = state.chars[cid]; if (c != null && c.alive && c.house == h.id) c.house = nh.id; }
        History.chronicle(state, "nobles", $"A cadet branch of {h.name} founded {nh.name}.", new[] { k.id }, 1);
    }
}
