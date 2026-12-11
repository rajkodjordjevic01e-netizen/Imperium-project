using System.Runtime.CompilerServices;
namespace Imperium.Sim;

/// <summary>
/// 2.1 City states (Rajko, design "Imperium 2.1 City States &amp; Faith"). A city state is one rich walled province (type
/// "independent" so sieges and capture work as for any free city) with a small record: name, flag, level, treasury, an
/// opinion of each realm and the fear each strong neighbour inspires. Realms can gift, trade, guarantee (max 2 protectors),
/// vassalize and finally annex it; attacking it brings war with every protector. It never expands and has no court, so no
/// character is ever created for it. The old buyable free cities are gone from world generation (their land is wilderness).
/// </summary>
public static class CityStates
{
    public const double PER_REALM = 0.09, MIN_LEVEL = 4, MAX_LEVEL = 7, CAP_LEVEL = 10, WATCH_REGROW = 0.04, LEVEL_CHANCE = 1.0 / 60;
    public const double SAME_CULTURE = 15, SAME_FAITH = 15, GIFT_PER = 100, GIFT_YEAR_MAX = 20, TRADE_MONTH = 1, TRADE_MAX = 30, PROTECTOR = 20;
    public const double SIEGE_HIT = -30, CONQUEROR_GRUDGE = -10, DRIFT = 0.05, FEAR_LO = 10, FEAR_HI = 50, FEAR_RANGE = 2;
    public const double TRADE_OPINION = 0, GUARANTEE_OPINION = 25, VASSAL_AT = 60, ANNEX_AT = 80, ANNEX_YEARS = 5, TRIBUTE = 0.2;
    public const double REALM_TRADE_GOLD = 20, CITY_INCOME = 40, PARTNER_INCOME = 0.25, PROTECTOR_PRESTIGE = 0.5, TRUCE_DAYS = 3650, PROTECTOR_HIT = -30;
    public const string DEFEND_CB = "defend_city";

    public static bool isCityState(Province p) => p != null && p.owner == null && p.cityState != null && p.type == "independent";
    public static IEnumerable<Province> all(World s) { foreach (var p in s.provinces) if (isCityState(p)) yield return p; }
    static string K(int kid) => kid.ToString();
    static double level(Province p) => p.city?.Get("level", MIN_LEVEL) ?? MIN_LEVEL;

    // ---------------------------------------------------------------- world generation (map generator 2 worlds only)
    public static void place(World state, Rng rng, List<Province> P, int nRealms)
    {
        double want = nRealms * PER_REALM; int n = (int)Math.Floor(want); if (rng.Chance(want - n)) n++;
        var caps = state.kingdoms.Select(k => k.capital).Distinct().ToList();
        var placed = new List<Province>();
        var cands = P.Where(p => p.owner == null && p.type == "wild" && !p.island && p.neighbors.Any(x => !x.sea)).ToList();
        var scored = cands.Select(p => (p, s: rng.Next() + (p.river ? 0.5 : 0) + (p.coastal ? 0.3 : 0))).OrderByDescending(x => x.s).Select(x => x.p).ToList();
        foreach (var p in scored)
        {
            if (placed.Count >= n) break;
            if (caps.Any(c => hops(P, p.id, c, 3) < 3)) continue;
            if (placed.Any(q => hops(P, p.id, q.id, 6) < 6)) continue;
            found(state, rng, p, rng.Int((int)MIN_LEVEL, (int)MAX_LEVEL));
            placed.Add(p);
        }
    }
    static void found(World state, Rng rng, Province p, int L)
    {
        var near = state.kingdoms.Where(k => k.alive).OrderBy(k => Hypot(state.provinces[k.capital].cx - p.cx, state.provinces[k.capital].cy - p.cy)).FirstOrDefault();
        if (near != null) { p.culture = near.culture; p.cultures = NumMap.Of((near.culture, 1.0)); p.religion = FaithMap.faithOf(near.culture) ?? p.religion; }
        p.type = "independent";
        p.city = NumMap.Of(("level", (double)L), ("growth", 0.0));
        p.pop = Round((6000 + 3000 * L) * TERRAIN[p.terrain].housing.Value);
        var b = new NumMap();
        void put(string k, double v) { if (v > 0) b[k] = Buildings.convertOldLevel(k, v, false); }
        put("fortress", Math.Min(8, L)); put("market", L / 2); put("houses", L + 1); put("farm", L + 1); if (p.coastal) put("harbor", L / 2);
        p.buildings = b;
        p.garrison = fullWatch(L);
        p.cityState = new CityState { name = p.name, flag = Flags.generateFlag(state.seed + ":city", p.id, new HashSet<string>()), treasury = 2000 * L, founded = state.day };
    }
    public static NumMap fullWatch(double L) => NumMap.Of(("militia", 100.0 * L), ("spearman", 100.0 * L), ("archer", 50.0 * L));
    static int hops(List<Province> P, int a, int b, int max)
    {
        if (a == b) return 0; var f = new List<int> { a }; var seen = new HashSet<int> { a };
        for (int d = 1; d <= max; d++)
        {
            var nf = new List<int>();
            foreach (var c in f) foreach (var x in P[c].neighbors) { if (x.id == b) return d; if (seen.Add(x.id)) nf.Add(x.id); }
            f = nf;
        }
        return max + 1;
    }

    // ---------------------------------------------------------------- strength, opinion, fear
    public static double strength(World s, Province p) => Combat.strength(p.garrison) * (1 + 0.2 * Economy.lvl(p, "fortress")) + 1;
    public static double baseOpinion(World s, Province p, Kingdom k)
    {
        var c = p.cityState; double o = 0;
        if (k.culture == p.culture) o += SAME_CULTURE;
        if (k.religion == p.religion) o += SAME_FAITH;
        if (c.protectors.Contains(k.id) || c.overlord == k.id) o += PROTECTOR;
        o += c.tradeBonus.Get(K(k.id), 0);
        o += CONQUEROR_GRUDGE * (s.cityGrudge?.Get(K(k.id), 0) ?? 0);
        o += Influence.opinionMod(c, k.id);
        return o;
    }
    public static double opinion(World s, Province p, int kid) => p.cityState?.opinion.Get(K(kid), double.NaN) is double v && !double.IsNaN(v) ? v : (s.K(kid) is Kingdom k ? baseOpinion(s, p, k) : 0);
    public static void adjustOpinion(World s, Province p, int kid, double d) => setOpinion(p, kid, opinion(s, p, kid) + d);
    static void setOpinion(Province p, int kid, double v) => p.cityState.opinion[K(kid)] = Math.Round(Clamp(v, -100, 100) * 100) / 100;
    public static bool inReach(World s, Province p, int kid)
    {
        foreach (var n in p.neighbors) { var q = s.provinces[n.id]; if (q.owner == kid) return true; foreach (var m in q.neighbors) if (s.provinces[m.id].owner == kid) return true; }
        return false;
    }
    public static double fear(World s, Province p, int kid)
    {
        if (!inReach(s, p, kid)) return 0;
        double ratio = Actions.militaryPower(s, kid) / strength(s, p);
        return Math.Round(Clamp((ratio - FEAR_LO) / (FEAR_HI - FEAR_LO) * 100, 0, 100));
    }

    // ---------------------------------------------------------------- monthly
    public static void monthly(World s, Rng rng)
    {
        if (s.genVersion >= 4) FaithMap.stripUnfollowed(s);
        bool newYear = Math.Floor(s.day / DAYS_PER_YEAR) != Math.Floor((s.day - 30) / DAYS_PER_YEAR);
        foreach (var p in s.provinces)
        {
            var c = p.cityState; if (c == null) continue;
            if (p.owner != null || p.type != "independent") { p.cityState = null; continue; }
            double L = level(p);
            c.protectors.RemoveAll(x => s.K(x)?.alive != true);
            c.trade.RemoveAll(x => s.K(x)?.alive != true);
            if (c.overlord is int ov && s.K(ov)?.alive != true) c.overlord = null;
            if (newYear) c.gifts = new NumMap();
            // the Watch regrows while the city is not besieged
            if (p.siege == null)
            {
                var full = fullWatch(L);
                foreach (var kv in full) p.garrison[kv.Key] = Math.Min(kv.Value, p.garrison.Get(kv.Key, 0) + Math.Ceiling(kv.Value * WATCH_REGROW));
            }
            if (rng.Chance(LEVEL_CHANCE) && L < CAP_LEVEL)
            {
                p.city["level"] = ++L;
                p.buildings["fortress"] = Math.Max(p.buildings.Get("fortress", 0), Buildings.convertOldLevel("fortress", Math.Min(8, L), false));
                p.buildings["houses"] = Math.Max(p.buildings.Get("houses", 0), Buildings.convertOldLevel("houses", L + 1, false));
                p.buildings["farm"] = Math.Max(p.buildings.Get("farm", 0), Buildings.convertOldLevel("farm", L + 1, false));
            }
            p.pop = Math.Min(p.pop * 1.002, (6000 + 3000 * L) * 1.3 * TERRAIN[p.terrain].housing.Value);
            // income and tribute (the city's coin is abroad: it enters the realms' books as coin from abroad)
            double income = CITY_INCOME * L * (1 + PARTNER_INCOME * c.trade.Count);
            if (c.overlord is int o2) { double t = income * TRIBUTE; income -= t; payIn(s, s.kingdoms[o2], t); }
            c.treasury += income;
            Influence.monthly(s, p);
            foreach (var kid in c.trade) { var k = s.kingdoms[kid]; payIn(s, k, REALM_TRADE_GOLD * L * (1 + Or(k.mods.Get("trade", 0), 0) + Influence.tradeBonus(c, kid))); c.tradeBonus[K(kid)] = Math.Min(TRADE_MAX, c.tradeBonus.Get(K(kid), 0) + TRADE_MONTH); }
            foreach (var kid in c.protectors) s.kingdoms[kid].prestige += PROTECTOR_PRESTIGE;
            // opinion drifts 5% a month toward its base (gifts and sieges fade)
            foreach (var k in s.kingdoms)
            {
                if (!k.alive) continue;
                bool known = c.opinion.Has(K(k.id));
                if (!known && !inReach(s, p, k.id)) continue;
                double cur = known ? c.opinion[K(k.id)] : baseOpinion(s, p, k), tgt = baseOpinion(s, p, k);
                setOpinion(p, k.id, cur + (tgt - cur) * DRIFT);
            }
        }
    }
    static void payIn(World s, Kingdom k, double amt) { if (!(amt > 0)) return; Coin.book(s, k, amt); Coin.coinWorld(s).abroadIn += amt; }
    static void payOut(World s, Kingdom k, double amt) { if (!(amt > 0)) return; Coin.book(s, k, -amt); Coin.toAbroad(s, amt); }

    // ---------------------------------------------------------------- actions
    public static double giftRoom(Province p, int kid) => Math.Max(0, GIFT_YEAR_MAX - p.cityState.gifts.Get(K(kid), 0));
    public static Res canGift(World s, Kingdom k, Province p, double gold)
    {
        if (!isCityState(p)) return Res.No("Not a city state.");
        if (!(gold >= GIFT_PER)) return Res.No($"A gift is at least {Str(GIFT_PER)} gold.");
        if (k.res["gold"] < gold) return Res.No($"Requires {Str(gold)} gold.");
        if (giftRoom(p, k.id) <= 0) return Res.No("The city has had enough of your gifts this year.");
        if (p.siege?.by == k.id) return Res.No("You are besieging it.");
        return Res.Ok();
    }
    public static Res gift(World s, Kingdom k, Province p, double gold)
    {
        var r = canGift(s, k, p, gold); if (!r.ok) return r;
        double gain = Math.Min(giftRoom(p, k.id), Math.Floor(gold / GIFT_PER));
        payOut(s, k, gold); p.cityState.treasury += gold;
        p.cityState.gifts[K(k.id)] = p.cityState.gifts.Get(K(k.id), 0) + gain;
        setOpinion(p, k.id, opinion(s, p, k.id) + gain);
        Influence.onGift(s, p, k.id, gold);
        History.bump(s, "city.gifts", 1, k);
        return Res.Ok($"{p.cityState.name} thanks you (+{Str(gain)} opinion).");
    }
    public static int tradeSlots(Province p) => (int)Math.Ceiling(level(p) / 2);
    public static Res canTrade(World s, Kingdom k, Province p)
    {
        if (!isCityState(p)) return Res.No("Not a city state.");
        var c = p.cityState;
        if (c.trade.Contains(k.id)) return Res.No("You already trade with it.");
        if (Or(k.techs.Get("trade", 0), 0) < 1) return Res.No("Requires the Trade technology.");
        if (opinion(s, p, k.id) < TRADE_OPINION) return Res.No("Its opinion of you must be 0 or better.");
        if (Influence.cutOff(c, k.id)) return Res.No("It is completely loyal to your rival and will not trade with you.");
        if (c.trade.Count >= tradeSlots(p)) return Res.No($"It already has {tradeSlots(p)} trade partners.");
        if (p.siege?.by == k.id || c.truce.Get(K(k.id), 0) > s.day) return Res.No("It does not trade with an enemy.");
        return Res.Ok();
    }
    public static Res trade(World s, Kingdom k, Province p) { var r = canTrade(s, k, p); if (!r.ok) return r; p.cityState.trade.Add(k.id); History.bump(s, "city.trade", 1, k); return Res.Ok(); }
    public static Res canGuarantee(World s, Kingdom k, Province p)
    {
        if (!isCityState(p)) return Res.No("Not a city state.");
        var c = p.cityState;
        if (c.protectors.Contains(k.id)) return Res.No("You already protect it.");
        if (c.overlord != null) return Res.No("It is a vassal: its overlord protects it.");
        if (c.protectors.Count >= 2) return Res.No("It already has two protectors.");
        if (Influence.banned(s, c, k.id)) return Res.No("You gave up protecting it at the peace table; you may not protect it again for 10 years.");
        bool claimant = c.claimant.Get(K(k.id), 0) > s.day; // 2.2: the realm that emptied its seats may take one at once
        if (!claimant && opinion(s, p, k.id) < GUARANTEE_OPINION) return Res.No($"Its opinion of you must be {Str(GUARANTEE_OPINION)} or better.");
        if (p.siege != null && p.siege.by == k.id) return Res.No("You are besieging it.");
        return Res.Ok();
    }
    public static Res guarantee(World s, Kingdom k, Province p) { var r = canGuarantee(s, k, p); if (!r.ok) return r; p.cityState.protectors.Add(k.id); History.bump(s, "city.guarantees", 1, k); return Res.Ok(); }
    public static Res endGuarantee(World s, Kingdom k, Province p) { if (p.cityState?.protectors.Remove(k.id) != true) return Res.No("You do not protect it."); return Res.Ok(); }
    public static Res canVassalize(World s, Kingdom k, Province p)
    {
        if (!isCityState(p)) return Res.No("Not a city state.");
        var c = p.cityState;
        if (c.overlord == k.id) return Res.No("It is already your vassal.");
        if (c.overlord != null) return Res.No("It is already another realm's vassal.");
        if (p.siege != null) return Res.No("It is under siege.");
        double o = opinion(s, p, k.id), f = fear(s, p, k.id);
        if (o < VASSAL_AT && f < VASSAL_AT) return Res.No($"Needs its opinion of you or its fear of you at {Str(VASSAL_AT)} (now {Str(Math.Round(o))} / {Str(f)}).");
        double mine = Actions.militaryPower(s, k.id);
        foreach (var pr in c.protectors) if (pr != k.id && Actions.militaryPower(s, pr) > mine) return Res.No($"{s.kingdoms[pr].name} protects it and is stronger than you.");
        return Res.Ok();
    }
    public static Res vassalize(World s, Kingdom k, Province p)
    {
        var r = canVassalize(s, k, p); if (!r.ok) return r;
        var c = p.cityState;
        foreach (var pr in c.protectors) if (pr != k.id) Relations.adjust(s, pr, k.id, trust: PROTECTOR_HIT / 0.6);
        c.protectors.Clear(); c.overlord = k.id; c.vassalSince = s.day;
        History.chronicle(s, "vassal", $"The city state of {c.name} became a vassal of {k.name}.", new[] { k.id }, 2);
        History.bump(s, "city.vassalized", 1, k);
        return Res.Ok();
    }
    public static NumMap annexCost(World s, Kingdom k, Province p) { var c = Expansion.annexCost(s, k, p); c["gold"] = Round(c["gold"] * 0.5); return c; }
    public static Res canAnnex(World s, Kingdom k, Province p)
    {
        if (!isCityState(p)) return Res.No("Not a city state.");
        var c = p.cityState;
        if (c.overlord != k.id) return Res.No("It must be your vassal first.");
        if (s.day - c.vassalSince < ANNEX_YEARS * DAYS_PER_YEAR) return Res.No($"It must have been your vassal for {Str(ANNEX_YEARS)} years.");
        double o = opinion(s, p, k.id), f = fear(s, p, k.id);
        if (o < ANNEX_AT && f < ANNEX_AT) return Res.No($"Needs its opinion of you or its fear of you at {Str(ANNEX_AT)}.");
        var cost = annexCost(s, k, p);
        if (k.res["gold"] < cost["gold"]) return Res.No($"Requires {Str(cost["gold"])} gold.");
        return Res.Ok();
    }
    public static Res annex(World s, Kingdom k, Province p)
    {
        var r = canAnnex(s, k, p); if (!r.ok) return r;
        var cost = annexCost(s, k, p); payOut(s, k, cost["gold"]);
        string name = p.cityState.name;
        Wars.transferProvince(s, p, k.id, "annexation");
        p.city = null; p.cityState = null; p.happiness = 70; p.conqueredDay = s.day; p.coreOf = new List<int> { k.id };
        History.chronicle(s, "annexation", $"{k.name} absorbed the city state of {name}.", new[] { k.id }, 2);
        History.bump(s, "city.annexed", 1, k);
        return Res.Ok();
    }

    // ---------------------------------------------------------------- war
    public static bool truced(World s, int kid, Province p) => p.cityState != null && p.cityState.truce.Get(K(kid), 0) > s.day;
    /// <summary>A realm lays siege to a city state: opinion falls there and in every city state of its faith, the realm loses
    /// its trade there, and every protector (and the overlord) goes to war with it.</summary>
    public static void onAttacked(World s, Province p, int by)
    {
        var c = p.cityState; if (c == null || by < 0 || s.K(by) is not Kingdom A) return;
        foreach (var q in all(s)) if (q == p || q.religion == p.religion) setOpinion(q, by, opinion(s, q, by) + SIEGE_HIT);
        c.trade.Remove(by); c.protectors.Remove(by);
        if (c.overlord == by) c.overlord = null;
        var defenders = new List<int>(c.protectors); if (c.overlord is int ov) defenders.Add(ov);
        foreach (var d in defenders)
        {
            if (d == by || s.K(d)?.alive != true || Wars.isAtWar(s, d, by)) continue;
            var w = Wars.declareWar(s, d, by, "conquest", new Wars.DeclareOpts { name = $"Defence of {c.name}", cb = new WarsCb { type = DEFEND_CB, provinces = new List<int> { p.id }, why = $"{A.name} attacked {c.name}." } });
            if (w.ok) { History.bump(s, "city.defenceWars", 1, s.kingdoms[d]); Influence.onDefended(s, p, d); }
            else Influence.onRefused(s, p, d);
        }
        History.bump(s, "city.sieges", 1, A);
    }
    /// <summary>Capture ends the city state; every city state now likes the conqueror 10 less, for good.</summary>
    public static void onCaptured(World s, Province p, int by)
    {
        if (p.cityState == null) return;
        s.cityGrudge ??= new NumMap(); s.cityGrudge[K(by)] = s.cityGrudge.Get(K(by), 0) + 1;
        History.bump(s, "city.conquered", 1, s.K(by));
        p.cityState = null;
    }
    /// <summary>A war over a city state ends and the city still stands: the attacker gets a 10-year truce with it.</summary>
    public static void onWarEnded(World s, War w)
    {
        Influence.onWarEnded(s, w);
        if (w.cb?.type != DEFEND_CB || w.cb.provinces == null) return;
        foreach (var pid in w.cb.provinces)
        {
            var p = s.provinces[pid]; if (!isCityState(p)) continue;
            foreach (var a in w.def) p.cityState.truce[K(a)] = s.day + TRUCE_DAYS;
        }
    }

    // ---------------------------------------------------------------- AI (same rules as the player)
    public static void aiMonthly(World s, Rng rng)
    {
        var cities = all(s).ToList(); if (cities.Count == 0) return;
        foreach (var k in s.kingdoms)
        {
            if (!k.alive || k.isPlayer || k.id < 0 || k.tribal) continue;
            foreach (var p in cities)
            {
                if (!isCityState(p) || !inReach(s, p, k.id)) continue;
                var c = p.cityState; if (c.truce.Get(K(k.id), 0) > s.day) continue;
                if (canAnnex(s, k, p).ok && k.res["gold"] > annexCost(s, k, p)["gold"] * (s.genVersion >= 4 ? 1.2 : 2)) { annex(s, k, p); Usage.aiUse(s, k, "city_annex"); continue; }
                if ((s.genVersion >= 4 || fear(s, p, k.id) >= VASSAL_AT) && canVassalize(s, k, p).ok) { vassalize(s, k, p); Usage.aiUse(s, k, "city_vassalize"); continue; }
                bool trader = k.personality == "merchant" || k.personality == "diplomat";
                if (canTrade(s, k, p).ok) { trade(s, k, p); Usage.aiUse(s, k, "city_trade"); }
                Influence.aiCity(s, k, p, rng);
                int? rival = k.rival;
                bool guards = rival is int rv && (inReach(s, p, rv) || Treaties.alliesOf(s, rv).Any(x => inReach(s, p, x)));
                if ((guards || p.religion == k.religion || (k.personality == "merchant" && c.trade.Contains(k.id))) && canGuarantee(s, k, p).ok) { guarantee(s, k, p); Usage.aiUse(s, k, "city_guarantee"); }
                // gifts: diplomats and merchants buy their way to the trade or protection threshold
                double o = opinion(s, p, k.id);
                double goal = !c.trade.Contains(k.id) ? TRADE_OPINION : !c.protectors.Contains(k.id) && (guards || p.religion == k.religion) ? GUARANTEE_OPINION : double.NaN;
                // 2.2.4 AI awareness: ambitious realms buy a city's loyalty toward vassalage (60), then annexation (80)
                if (s.genVersion >= 4 && aiAmbition(s, k, p))
                {
                    double tgt = c.overlord == k.id ? ANNEX_AT : VASSAL_AT;
                    if (o < tgt) { double g = Math.Min(giftRoom(p, k.id), Math.Ceiling(tgt - o)) * GIFT_PER; if (g >= GIFT_PER && k.res["gold"] > g * 4 && canGift(s, k, p, g).ok) { gift(s, k, p, g); Usage.aiUse(s, k, "city_gift_ambition"); } }
                    continue;
                }
                if (trader && !double.IsNaN(goal) && o < goal && o > goal - GIFT_YEAR_MAX)
                {
                    double g = Math.Min(giftRoom(p, k.id), Math.Ceiling(goal - o)) * GIFT_PER;
                    if (g >= GIFT_PER && k.res["gold"] > g * 3 && canGift(s, k, p, g).ok) { gift(s, k, p, g); Usage.aiUse(s, k, "city_gift"); }
                }
            }
        }
    }

    /// <summary>2.2.4: who works toward owning a city state: a realm that borders it, can outmatch every protector,
    /// is not allied to one of them and has six months of income in hand,
    /// or that already holds it as a vassal.</summary>
    static bool aiAmbition(World s, Kingdom k, Province p)
    {
        var c = p.cityState; if (c.overlord == k.id) return true; if (c.overlord != null) return false;
        if (!p.neighbors.Any(n => s.provinces[n.id].owner == k.id)) return false;
        double mine = Actions.militaryPower(s, k.id);
        foreach (var pr in c.protectors) if (pr != k.id && (Actions.militaryPower(s, pr) > mine || Treaties.alliesOf(s, k.id).Contains(pr))) return false;
        return k.res["gold"] > Ai.income(k) * 6;
    }

    [ModuleInitializer]
    internal static void RegisterCb()
    {
        if (!CB.ContainsKey(DEFEND_CB)) CB[DEFEND_CB] = new CB_T { name = "Defend the free city", threat = 0.0, honor = 5, rel = 5, terms = new() { "tribute", "humiliate" }, desc = "A protector defends a city state that was attacked." };
    }
}

/// <summary>2.1: one faith per culture group (Rajko). The three old faiths keep their rules; four are new.</summary>
public static class FaithMap
{
    public static readonly Dictionary<string, string> BY_GROUP = new()
    {
        ["imperial"] = "radiant", ["highland"] = "covenant", ["northern"] = "ancestors",
        ["maritime"] = "tidewardens", ["southern"] = "burning_sun", ["drevan"] = "thunder_oak", ["steppe"] = "open_sky",
    };
    public static string faithOf(string culture) => culture != null && BY_GROUP.TryGetValue(Cultures.groupOf(culture) ?? "", out var f) ? f : null;
    public const double BORDER_FLIP = 0.10; public const int HOLY_SITES = 1;
    /// <summary>World generation (map generator 2): each province takes its culture group's faith; 10% of provinces bordering
    /// another group take the neighbour's faith. Realms follow their capital's faith (the player's setup choice wins).</summary>
    /// <summary>2.1.1 (Rajko): a faith with no followers does not exist on a tile; unclaimed land whose faith no realm or
    /// city state follows has no religion.</summary>
    public static void stripUnfollowed(World state)
    {
        var followed = new HashSet<string>();
        foreach (var k in state.kingdoms) if (k.alive && k.religion != null) followed.Add(k.religion);
        foreach (var p in state.provinces) if (p.cityState != null && p.religion != null) followed.Add(p.religion);
        foreach (var p in state.provinces)
            if (p.owner == null && p.cityState == null && p.religion != null && !followed.Contains(p.religion)) { p.religion = null; p.conv = 0; p.convTo = null; }
    }
    public static void assign(World state, Rng rng, string playerReligion)
    {
        var P = state.provinces;
        foreach (var p in P) if (faithOf(p.culture) is string f) p.religion = f;
        var flips = new List<(Province p, string f)>();
        foreach (var p in P)
        {
            var g = Cultures.groupOf(p.culture); if (g == null) continue;
            var other = p.neighbors.Where(n => !n.sea).Select(n => P[n.id]).FirstOrDefault(q => q.culture != null && Cultures.groupOf(q.culture) != g && faithOf(q.culture) != null);
            if (other != null && rng.Chance(BORDER_FLIP)) flips.Add((p, faithOf(other.culture)));
        }
        foreach (var (p, f) in flips) p.religion = f;
        foreach (var k in state.kingdoms)
        {
            k.religion = k.id == 0 && playerReligion != null && RELIGIONS.ContainsKey(playerReligion) ? playerReligion : P[k.capital].religion;
            foreach (var pid in k.provinces) P[pid].religion = k.religion;
        }
        stripUnfollowed(state);
        Faith.placeHolySites(state, new Rng("holy2:" + state.seed), HOLY_SITES); // Rajko: 1 holy site per religion
    }
}

public sealed partial class CityState
{
    public string name; public Flag flag; public double treasury; public double founded;
    public NumMap opinion = new(); public NumMap gifts = new(); public NumMap tradeBonus = new(); public NumMap truce = new();
    public List<int> protectors = new(); public List<int> trade = new();
    public int? overlord; public double vassalSince;
}
public sealed partial class Province
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public CityState cityState;
}
public sealed partial class World
{
    /// <summary>2.1: how many city states each realm has conquered (-10 opinion each, in every city state).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public NumMap cityGrudge;
}
