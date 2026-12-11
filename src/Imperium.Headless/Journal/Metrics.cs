#nullable disable
using System.Globalization;
using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Data.C;

namespace Imperium.Headless.Journal;

/// <summary>Shared context for one sample (journal.js context()).</summary>
public sealed class Ctx
{
    public List<Kingdom> alive; public List<Province> owned;
    public double? landChanges; public double yearMsPerDay, yearMaxMs;
    Dictionary<int, List<Army>> byOwner; World s;
    public Ctx(World s) { this.s = s; alive = s.kingdoms.Where(k => k.alive).ToList(); owned = s.provinces.Where(p => p.owner != null).ToList(); }
    public List<Army> ArmiesOf(int id)
    {
        if (byOwner == null) { byOwner = new(); foreach (var (_, a) in s.armies) { if (!byOwner.TryGetValue(a.owner, out var l)) byOwner[a.owner] = l = new(); l.Add(a); } }
        return byOwner.TryGetValue(id, out var r) ? r : new();
    }
    /// <summary>JS median: sorted finite values, element at length >> 1.</summary>
    public static double? Median(IEnumerable<double> xs) { var a = xs.Where(double.IsFinite).OrderBy(x => x).ToList(); return a.Count > 0 ? a[a.Count >> 1] : null; }
}

/// <summary>One metric. World metrics return double?, a string-keyed map of double? or a list of numbers; realm metrics return double? (or a string, kept only in the decade table).</summary>
public sealed class Metric
{
    public string system, id, label; public bool realm;
    public Func<World, Ctx, object> world; public Func<World, Kingdom, Ctx, object> perRealm;
    public string Key => system + "." + id;
}

/// <summary>Every system's journal metrics (the 1.4.7 */journal-metrics.js files), same ids, labels and meaning.</summary>
public static class Metrics
{
    static readonly List<Metric> all = new();
    public static IReadOnlyList<Metric> All { get { if (all.Count == 0) Register(); return all; } }
    static void W(string sys, string id, string label, Func<World, Ctx, object> f) => all.Add(new Metric { system = sys, id = id, label = label, world = f });
    static void R(string sys, string id, string label, Func<World, Kingdom, Ctx, object> f) => all.Add(new Metric { system = sys, id = id, label = label, realm = true, perRealm = f });

    static double Cnt(World s, string t) => s.stats?.counts != null && s.stats.counts.Has(t) ? s.stats.counts[t] : 0;
    static double Income(Kingdom k) => k.stats?.prod?.Get("gold", 0) ?? 0;
    static double FoodUseDay(Kingdom k) => (k.stats?.foodUse ?? 0) + (k.stats?.armyUpkeep?.Get("food", 0) ?? 0);
    static double GoodValue(Kingdom k, NumMap cost) { double t = 0; foreach (var kv in cost) t += kv.Key == "gold" ? kv.Value : kv.Value * RealmMarket.realmPrice(k, kv.Key); return t; }
    static Dictionary<string, double?> CountBy<T>(IEnumerable<T> xs, Func<T, string> key) { var m = new Dictionary<string, double?>(); foreach (var x in xs) { var k = key(x); if (string.IsNullOrEmpty(k)) continue; m[k] = (m.GetValueOrDefault(k) ?? 0) + 1; } return m; }
    public static string Num(double v) => v.ToString("R", CultureInfo.InvariantCulture);
    static double SumMind(World s, Func<KingdomsMindStats, double> f) { double n = 0; foreach (var k in s.kingdoms) { var st = k.mind?.stats; if (st != null) n += f(st); } return n; }
    static readonly double TREE = TECHS.Where(kv => !kv.Value.gp).Sum(kv => kv.Value.max);
    static double TreeShare(Kingdom k) { double t = 0; if (k.techs != null) foreach (var kv in k.techs) { var d = TECHS[kv.Key]; if (d != null && !d.gp) t += kv.Value; } return t / TREE; }
    static double Tech(Kingdom k, string t) => k.techs?.Get(t, 0) ?? 0;

    /// <summary>Where a realm came from (Rajko 2026-12-11): "original" = made at world start, "rebel" = made later by a
    /// rebellion, civil war, separatists or splintering (every realm made after day 0 comes from Rebellion.newKingdom).</summary>
    public static string Origin(Kingdom k) => k.founded <= 0 && k.rebelOf == null ? "original" : "rebel";
    public static readonly string[] ORIGINS = { "original", "rebel" };
    static Dictionary<string, double?> ByOrigin(Func<string, double?> f) { var d = new Dictionary<string, double?>(); foreach (var o in ORIGINS) d[o] = f(o); return d; }
    static Dictionary<string, double?> ShareByOrigin(IEnumerable<Kingdom> alive, Func<Kingdom, double> f)
    {
        double tot = 0; var by = new Dictionary<string, double>(); foreach (var o in ORIGINS) by[o] = 0;
        foreach (var k in alive) { double v = Math.Max(0, f(k)); tot += v; by[Origin(k)] += v; }
        return ByOrigin(o => tot > 0 ? Math.Round(1000 * by[o] / tot) / 10 : 0);
    }

    static void Register()
    {
        // economy
        R("economy", "gold", "Treasury (gold)", (s, k, c) => k.res["gold"]);
        R("economy", "incomeMonth", "Gross gold income per month", (s, k, c) => Income(k) * 30);
        R("economy", "treasuryMonths", "Treasury in months of income", (s, k, c) => k.res["gold"] / Math.Max(1, Income(k) * 30));
        W("economy", "debtShare", "Share of realms in debt (%)", (s, c) => 100.0 * c.alive.Count(k => k.res["gold"] < 0) / Math.Max(1, c.alive.Count));
        R("economy", "foodMonths", "Food stock in months of use", (s, k, c) => k.res["food"] / Math.Max(1, FoodUseDay(k) * 30));
        W("economy", "famineProvShare", "Owned provinces in famine (%)", (s, c) => 100.0 * c.owned.Count(p => p.famine > 0) / Math.Max(1, c.owned.Count));
        R("economy", "univ5Days", "University 5 in days of gold income", (s, k, c) => GoodValue(k, Construction.buildCost(k, "university", 5)) / Math.Max(1, Income(k)));
        W("economy", "worldPrice", "World price per good", (s, c) => RealmMarket.GOODS.ToDictionary(g => g, g => s.market?.goods?[g]?.price));
        W("economy", "priceBand", "World price position, 0 = floor, 1 = cap", (s, c) => RealmMarket.GOODS.ToDictionary(g => g, g => { double b = MARKET.basePrice[g]; var p = s.market?.goods?[g]?.price; return p == null ? (double?)null : (p.Value - b * MARKET.minPrice) / (b * MARKET.maxPrice - b * MARKET.minPrice); }));
        W("economy", "realmPriceMedian", "Median realm price per good", (s, c) => RealmMarket.GOODS.ToDictionary(g => g, g => Ctx.Median(c.alive.Select(k => RealmMarket.realmPrice(k, g)))));
        W("economy", "stockMedian", "Median realm stockpile per good", (s, c) => new[] { "food", "wood", "stone", "iron" }.ToDictionary(g => g, g => Ctx.Median(c.alive.Select(k => k.res.Get(g, 0)))));
        W("economy", "taxLevels", "Realms per tax level", (s, c) => CountBy(c.alive, k => Num(k.taxLevel)));
        R("economy", "corruptionShare", "Corruption, % of last year's gross income", (s, k, c) => k.lastYear != null && k.lastYear.Get("income", 0) > 0 ? 100 * k.lastYear.Get("corruption", 0) / k.lastYear["income"] : null);
        R("economy", "coinFactor", "People's coin against a month of output value (1 = the 1.4.5.2 level)", (s, k, c) => k.coinFactor);
        R("economy", "peopleCoin", "Coin held by the people", (s, k, c) => k.coin);
        R("economy", "purses", "Coin in province funds", (s, k, c) => k.provinces.Sum(pid => s.provinces[pid].purse));
        W("economy", "worldCoin", "All coin in the world", (s, c) => Coin.worldCoin(s));
        W("economy", "coinFlows", "Coin since the start: minted, paid in from abroad, carried abroad, worn, created outside the books", (s, c) => { var w = Coin.coinWorld(s); return new Dictionary<string, double?> { ["minted"] = w.minted, ["abroadIn"] = w.abroadIn, ["abroadOut"] = w.abroadOut, ["worn"] = w.worn, ["created"] = w.created + w.voided, ["merchants"] = w.pool }; });
        W("economy", "coinBooksError", "Coin books: actual minus expected, % of world coin", (s, c) => { double a = Coin.worldCoin(s); return s.coin?.ready == true ? 100 * (a - Coin.expectedCoin(s)) / Math.Max(1, Math.Abs(a)) : null; });
        R("economy", "buildingsQueued", "Buildings in construction", (s, k, c) => (double)k.provinces.Sum(pid => s.provinces[pid].queue?.Count ?? 0));

        // population, research, engine (core-metrics.js)
        W("population", "worldPop", "World population", (s, c) => c.owned.Sum(p => p.pop));
        W("population", "provincePop", "Median province population", (s, c) => Ctx.Median(c.owned.Select(p => p.pop)));
        W("population", "happiness", "Median province happiness", (s, c) => Ctx.Median(c.owned.Select(p => p.happiness)));
        W("population", "unhappyProvShare", "Provinces under 30 happiness (%)", (s, c) => 100.0 * c.owned.Count(p => p.happiness < 30) / Math.Max(1, c.owned.Count));
        W("population", "nobleShare", "Nobles as % of population", (s, c) => 100 * c.owned.Sum(p => p.nobles) / Math.Max(1, c.owned.Sum(p => p.pop)));
        W("population", "plagueProvinces", "Provinces with plague", (s, c) => (double)c.owned.Count(p => p.plague != null && p.plague > s.day));
        R("population", "realmPop", "Realm population", (s, k, c) => k.stats?.pop ?? 0);
        R("research", "treeShare", "Share of the tech tree researched (%)", (s, k, c) => 100 * TreeShare(k));
        W("research", "gunpowderRealms", "Realms with gunpowder", (s, c) => (double)c.alive.Count(k => Tech(k, "gunpowder") > 0));
        W("research", "gunpowderReady", "Realms meeting the gunpowder prerequisites", (s, c) => (double)c.alive.Count(k => new[] { "smithing", "siege_engineering", "architecture", "mining" }.All(t => Tech(k, t) >= 6)));
        W("engine", "msPerDay", "Average ms per game day this year", (s, c) => c.yearMsPerDay);
        W("engine", "slowestDay", "Slowest day this year (ms)", (s, c) => c.yearMaxMs);
        W("engine", "heapMB", "Memory in use (MB)", (s, c) => GC.GetTotalMemory(false) / 1048576.0);
        W("engine", "historyLen", "Chronicle entries kept", (s, c) => (double)s.history.Count);

        // ai
        R("ai", "plan", "Plan", (s, k, c) => k.mind?.plan?.type);
        R("ai", "planWorth", "Worth of the plan (crowns)", (s, k, c) => k.mind?.plan?.worth);
        R("ai", "goldPrice", "Price of gold", (s, k, c) => k.mind?.goldPrice);
        R("ai", "rho", "Marginal worth per crown", (s, k, c) => k.mind?.rho);
        R("ai", "homeWorst", "Worst province revolt risk (24 months)", (s, k, c) => k.mind?.home?.worst);
        W("ai", "goalOutcomes", "War aims met / failed / plans given up (cumulative)", (s, c) => new Dictionary<string, double?> { ["done"] = SumMind(s, x => x.aimsMet), ["failed"] = SumMind(s, x => x.aimsFailed), ["dropped"] = SumMind(s, x => x.plansDropped) });
        W("ai", "goalCompletion", "AI wars ended with aim met (%, cumulative)", (s, c) => { double d = SumMind(s, x => x.aimsMet), f = SumMind(s, x => x.aimsFailed); return 100 * d / Math.Max(1, d + f); });
        W("ai", "goalTypes", "Plans held by type", (s, c) => CountBy(c.alive, k => k.mind?.plan?.type));
        W("ai", "warsDeclared", "AI wars declared (cumulative)", (s, c) => SumMind(s, x => x.warsDeclared));
        W("ai", "guardBreachDeclared", "Wars declared with the Home Front guard breached (cumulative)", (s, c) => SumMind(s, x => x.guardBreachDeclared));
        W("ai", "guardHeld", "Wars held back by the Home Front guard (cumulative)", (s, c) => SumMind(s, x => x.guardHeld));
        W("ai", "oddsCalibration", "Conquest wars by the odds the AI saw (tenths): wars / aims met", (s, c) => { var m = new SortedDictionary<int, double[]>(); foreach (var k in s.kingdoms) { var cal = k.mind?.stats?.calib; if (cal == null) continue; foreach (var (b, v) in cal) { if (!m.TryGetValue(b, out var x)) m[b] = x = new double[2]; x[0] += v[0]; x[1] += v[1]; } } return m.ToDictionary(kv => kv.Key.ToString(), kv => (object)kv.Value.ToList()); });
        W("ai", "warbandsHired", "Tribe warbands hired by the AI (cumulative)", (s, c) => SumMind(s, x => x.warbandsHired));
        W("ai", "warbandGold", "Gold spent on warbands by the AI (cumulative)", (s, c) => SumMind(s, x => x.warbandGold));
        W("ai", "warbandMen", "Men under warband contract now", (s, c) => { double n = 0; foreach (var (_, a) in s.armies) if (a.warband != null && a.warbandUntil > s.day) n += Combat.unitCount(a.units); return n; });
        W("ai", "plansCancelled", "War plans given up (cumulative)", (s, c) => SumMind(s, x => x.plansDropped));

        // war
        W("war", "activeWars", "Wars running", (s, c) => (double)s.wars.Count(w => w.active));
        W("war", "warsTotal", "Wars ever (cumulative)", (s, c) => (double)s.wars.Count);
        W("war", "battles", "Battles (cumulative)", (s, c) => Cnt(s, "battle"));
        W("war", "landChanges", "Provinces that changed owner, any cause (cumulative)", (s, c) => c.landChanges);
        W("war", "conquests", "Free cities conquered (chronicle \"conquest\", cumulative)", (s, c) => Cnt(s, "conquest"));
        W("war", "peaces", "Peace treaties (cumulative)", (s, c) => Cnt(s, "peace"));
        W("war", "treatiesBroken", "Treaties broken (cumulative)", (s, c) => Cnt(s, "treaty_broken"));
        R("war", "soldiers", "Soldiers in the field", (s, k, c) => k.stats?.soldiers ?? 0);
        R("war", "armyFill", "Largest army as % of its size cap", (s, k, c) => { var a = c.ArmiesOf(k.id); if (a.Count == 0) return 0.0; double cap = Armies.armyCaps(s, k).size; return 100 * a.Max(x => Combat.unitCount(x.units)) / Math.Max(1, cap); });
        W("war", "armies", "Armies on the map", (s, c) => (double)s.armies.Count);
        W("war", "fleets", "Fleets", (s, c) => (double)(s.fleets?.Count ?? 0));
        // 2.0.3 naval activity (counters in stats.counts "naval.*"; ".player" keys are the player's share)
        W("naval", "shipsAfloat", "Ships afloat by type", (s, c) => { var m = new Dictionary<string, double?> { ["light"] = 0, ["medium"] = 0, ["heavy"] = 0 }; if (s.fleets != null) foreach (var f in s.fleets.Values()) if (f.owner >= 0) foreach (var t in SHIP_TYPES) m[t] = (m[t] ?? 0) + (f.ships.Has(t) ? f.ships[t] : 0); return m; });
        W("naval", "fleetsAlive", "Fleets afloat (realms only)", (s, c) => (double)(s.fleets?.Values().Count(f => f.owner >= 0 && Fleets.shipCount(f) > 0) ?? 0));
        W("naval", "realmsWithFleets", "Realms with at least one ship", (s, c) => (double)c.alive.Count(k => Fleets.fleetsOf(s, k.id).Any(f => Fleets.shipCount(f) > 0)));
        W("naval", "harborLevels", "Harbour levels standing (all owned provinces)", (s, c) => c.owned.Sum(p => Economy.lvl(p, "harbor")));
        W("naval", "shipsQueued", "Ships in shipyard queues", (s, c) => c.owned.Sum(p => p.shipQueue?.Sum(q => q.count) ?? 0));
        W("naval", "admiralsNow", "Fleets with an admiral", (s, c) => (double)(s.fleets?.Values().Count(f => f.owner >= 0 && f.admiral != null) ?? 0));
        W("naval", "embarkedNow", "Armies at sea", (s, c) => (double)s.armies.Values().Count(a => a.embarked != null));
        W("naval", "huntingNow", "Fleets hunting an enemy fleet", (s, c) => (double)(s.fleets?.Values().Count(f => f.task?.type == "hunt") ?? 0));
        W("naval", "built", "Ships launched by type (cumulative)", (s, c) => new Dictionary<string, double?> { ["light"] = Cnt(s, "naval.built.light"), ["medium"] = Cnt(s, "naval.built.medium"), ["heavy"] = Cnt(s, "naval.built.heavy"),
            ["player"] = Cnt(s, "naval.built.light.player") + Cnt(s, "naval.built.medium.player") + Cnt(s, "naval.built.heavy.player") });
        W("naval", "harborsBuilt", "Harbour levels completed (cumulative)", (s, c) => new Dictionary<string, double?> { ["all"] = Cnt(s, "naval.harborLevels"), ["player"] = Cnt(s, "naval.harborLevels.player") });
        W("naval", "battles", "Sea battles (cumulative)", (s, c) => new Dictionary<string, double?> { ["all"] = Cnt(s, "naval.battles"), ["attackerWon"] = Cnt(s, "naval.attackerWon"), ["player"] = Cnt(s, "naval.battles.player"), ["playerWon"] = Cnt(s, "naval.playerWon"), ["playerLost"] = Cnt(s, "naval.playerLost") });
        W("naval", "sunk", "Ships sunk, flagships sunk, soldiers drowned (cumulative)", (s, c) => new Dictionary<string, double?> { ["ships"] = Cnt(s, "naval.sunk"), ["flagships"] = Cnt(s, "naval.flagshipsSunk"), ["drowned"] = Cnt(s, "naval.drowned"), ["playerShips"] = Cnt(s, "naval.sunk.player") });
        W("naval", "landings", "Armies embarked, landed, and landed on enemy soil (cumulative)", (s, c) => new Dictionary<string, double?> { ["embarks"] = Cnt(s, "naval.embarks"), ["landings"] = Cnt(s, "naval.landings"), ["invasions"] = Cnt(s, "naval.invasions"), ["playerInvasions"] = Cnt(s, "naval.invasions.player") });
        W("naval", "admirals", "Admirals appointed (cumulative)", (s, c) => new Dictionary<string, double?> { ["all"] = Cnt(s, "naval.admirals"), ["player"] = Cnt(s, "naval.admirals.player") });
        W("naval", "hunts", "AI fleet hunts ordered (cumulative)", (s, c) => Cnt(s, "naval.hunts"));
        // 2.0.4 blockades: port-days = one port blockaded for one day
        W("naval", "blockadeDays", "Blockaded port-days, blockades begun, AI blockade orders (cumulative)", (s, c) => new Dictionary<string, double?> { ["all"] = Cnt(s, "naval.blockadeDays"), ["player"] = Cnt(s, "naval.blockadeDays.player"), ["byPlayer"] = Cnt(s, "naval.blockadeDays.byPlayer"), ["begun"] = Cnt(s, "naval.blockades"), ["aiOrders"] = Cnt(s, "naval.blockadeOrders") });
        W("naval", "blockadedNow", "Ports blockaded now", (s, c) => (double)Blockade.map(s).Count);
        W("naval", "overCap", "2.2.5 fleet caps: ships broken up at sea, fleets lost, fleets over a cap now", (s, c) => new Dictionary<string, double?> { ["ships"] = Cnt(s, "naval.overCapLost"), ["fleets"] = Cnt(s, "naval.overCapSunk"), ["now"] = s.fleets == null ? 0 : s.kingdoms.Where(k => k.alive && k.id >= 0).Sum(k => { var fl = Fleets.fleetsOf(s, k.id); var cp = Fleets.fleetCaps(s, k); return (double)(Math.Max(0, fl.Count - cp.count) + fl.Count(f => Fleets.shipCount(f) > cp.size)); }) });
        // 2.0.5 home waters
        W("naval", "waters", "Disputed sea tiles now, water sales and tiles sold (cumulative), AI purchases", (s, c) => new Dictionary<string, double?> { ["disputed"] = HomeWaters.disputes(s).list.Count, ["sales"] = Cnt(s, "waters.sales"), ["tiles"] = Cnt(s, "waters.tilesSold"), ["ai"] = Cnt(s, "waters.aiBuys"), ["settled"] = s.waterRights?.Count ?? 0 });
        W("war", "terrainHolds", "AI armies sent to hold better ground instead of attacking (cumulative)", (s, c) => Cnt(s, "ai.terrain.hold"));
        // 2.1 city states, confederation, faith
        W("cities", "now", "City states standing, protected, vassals", (s, c) => { var l = CityStates.all(s).ToList(); return new Dictionary<string, double?> { ["alive"] = l.Count, ["protected"] = l.Count(p => p.cityState.protectors.Count > 0), ["vassal"] = l.Count(p => p.cityState.overlord != null), ["trade"] = l.Sum(p => p.cityState.trade.Count) }; });
        W("spies", "acts", "2.2 espionage: spies caught, separatist revolts, forgeries exposed, spies on rosters (now)", (s, c) => new Dictionary<string, double?> { ["caught"] = Cnt(s, "spy.caught"), ["separatism"] = Cnt(s, "spy.separatism"), ["separatismTried"] = Cnt(s, "spy.separatismTried"), ["exposed"] = Cnt(s, "spy.exposed"), ["roster"] = s.kingdoms.Where(k => k.alive).Sum(k => (double)(k.spyRoster?.Count ?? 0)) });
        W("cities", "influence", "2.2 influence scale: contested cities, loyal (75+) and complete (100) now; embassies, bribes, slanders, assassinations, influence wars (cumulative)", (s, c) => new Dictionary<string, double?> { ["contested"] = CityStates.all(s).Count(p => Influence.contested(p.cityState)), ["loyal"] = CityStates.all(s).Count(p => Influence.lead(p.cityState) >= Influence.T3), ["complete"] = CityStates.all(s).Count(p => Influence.lead(p.cityState) >= Influence.T4), ["embassies"] = Cnt(s, "city.embassies"), ["bribe"] = Cnt(s, "city.spy.bribe"), ["slander"] = Cnt(s, "city.spy.slander"), ["assassinate"] = Cnt(s, "city.spy.assassinate"), ["rfiWars"] = Cnt(s, "city.rfiWars") });
        W("fed", "vault", "2.2 federation vaults: sieges, vaults taken, soldiers sent home at splits (cumulative); vaults standing now", (s, c) => new Dictionary<string, double?> { ["sieges"] = Cnt(s, "fed.vaultSieges"), ["taken"] = Cnt(s, "fed.vaultsTaken"), ["armySplit"] = Cnt(s, "fed.armySplit"), ["standing"] = s.federations?.Count(f => f.vault?.pid != null) ?? 0 });
        W("peace", "ties", "2.2 peace terms that cut ties: active 10-year bans (now)", (s, c) => new Dictionary<string, double?> { ["bans"] = s.peaceBans?.Count(x => x["until"] > s.day) ?? 0 });
        W("cities", "acts", "City state gifts, trade deals, guarantees, vassalized, annexed, conquered, sieges, defence wars (cumulative)", (s, c) => new Dictionary<string, double?> { ["gifts"] = Cnt(s, "city.gifts"), ["trade"] = Cnt(s, "city.trade"), ["guarantees"] = Cnt(s, "city.guarantees"), ["vassalized"] = Cnt(s, "city.vassalized"), ["annexed"] = Cnt(s, "city.annexed"), ["conquered"] = Cnt(s, "city.conquered"), ["sieges"] = Cnt(s, "city.sieges"), ["defenceWars"] = Cnt(s, "city.defenceWars") });
        W("cities", "confederations", "Confederations (cumulative)", (s, c) => Cnt(s, "confederations"));
        W("cities", "confedCourt", "Confederation courtship gifts (cumulative)", (s, c) => Cnt(s, "confed.court")); // 2.2.4
        // 2.2.3 journal pass (Rajko): every 2.x feature gets its own numbers
        W("map", "terrain", "2.0 map: passes, high-mountain map cells, owned pass provinces (now); battles in passes and across rivers (cumulative)", (s, c) => new Dictionary<string, double?> { ["passes"] = s.provinces.Count(p => p.pass), ["highMountains"] = s.map?.terr?.Count(x => x == 11) ?? 0, ["passesOwned"] = c.owned.Count(p => p.pass), ["passBattles"] = Cnt(s, "map.passBattles"), ["riverBattles"] = Cnt(s, "map.riverBattles") });
        W("faith", "holySites", "2.1 holy sites: total, held by their own faith, held by others, unheld (now)", (s, c) => { var l = s.holySites ?? new(); return new Dictionary<string, double?> { ["all"] = l.Count, ["own"] = l.Count(h => h.holder is int hk && s.K(hk)?.alive == true && s.kingdoms[hk].religion == h.faith), ["other"] = l.Count(h => h.holder is int hk && s.K(hk)?.alive == true && s.kingdoms[hk].religion != h.faith), ["none"] = l.Count(h => h.holder == null || s.K(h.holder.Value)?.alive != true) }; });
        W("faith", "faithsAlive", "2.1 faiths with at least one realm or city-state follower (now)", (s, c) => (double)C.RELIGION_IDS.Count(f => c.alive.Any(k => k.religion == f)));
        W("cities", "rfi", "2.2 Remove foreign influence wars: declared, won, lost (cumulative); third parties that emptied both seats", (s, c) => new Dictionary<string, double?> { ["wars"] = Cnt(s, "city.rfiWars"), ["won"] = Cnt(s, "city.rfiWon"), ["lost"] = Cnt(s, "city.rfiLost"), ["thirdVacated"] = Cnt(s, "city.thirdVacated") });
        W("cities", "spyActs", "2.2 city spy actions tried and caught, by action (cumulative)", (s, c) => new Dictionary<string, double?> { ["bribe"] = Cnt(s, "city.spy.bribe"), ["bribeCaught"] = Cnt(s, "city.spyCaught.bribe"), ["slander"] = Cnt(s, "city.spy.slander"), ["slanderCaught"] = Cnt(s, "city.spyCaught.slander"), ["assassinate"] = Cnt(s, "city.spy.assassinate"), ["assassinateCaught"] = Cnt(s, "city.spyCaught.assassinate") });
        W("cities", "scale", "2.2 influence scale now: median lead of contested cities, cities by tier (0-24 / 25-49 / 50-74 / 75-99 / 100)", (s, c) => { var l = CityStates.all(s).Select(p => p.cityState).Where(Influence.contested).Select(Influence.lead).ToList(); return new Dictionary<string, double?> { ["medianLead"] = Ctx.Median(l), ["t0"] = l.Count(x => x < 25), ["t25"] = l.Count(x => x >= 25 && x < 50), ["t50"] = l.Count(x => x >= 50 && x < 75), ["t75"] = l.Count(x => x >= 75 && x < 100), ["t100"] = l.Count(x => x >= 100) }; });
        W("cities", "embassyTiers", "2.2 embassies now by tier (1-5)", (s, c) => { var m = new Dictionary<string, double?>(); for (int i = 1; i <= 5; i++) m["t" + i] = 0; foreach (var p in CityStates.all(s)) foreach (var kv in p.cityState.embassy) if (kv.Value >= 1 && kv.Value <= 5) m["t" + (int)kv.Value] = m["t" + (int)kv.Value] + 1; return m; });
        W("peace", "newTerms", "2.2 new peace terms used (cumulative): stop protection, stop trade, end pact, end guarantee, end access", (s, c) => { double G(string t) => s.stats?.peace?.clauses?.Get(t, 0) ?? 0; return new Dictionary<string, double?> { ["stop_protection"] = G("stop_protection"), ["stop_trade"] = G("stop_trade"), ["end_pact"] = G("end_pact"), ["end_guarantee"] = G("end_guarantee"), ["end_access"] = G("end_access") }; });
        W("fed", "vaultSites", "2.2 vaults now: standing, in a capital (must be 0), without a site, median walls % of max", (s, c) => { var fs = s.federations ?? new(); var caps = new HashSet<int>(c.alive.Select(k => k.capital)); return new Dictionary<string, double?> { ["standing"] = fs.Count(f => f.vault?.pid != null), ["inCapital"] = fs.Count(f => f.vault?.pid is int v && caps.Contains(v)), ["noSite"] = fs.Count(f => f.vault != null && f.vault.pid == null), ["wallsPct"] = Ctx.Median(fs.Where(f => f.vault?.pid != null).Select(f => 100 * (f.vault.wallHp ?? 0) / Math.Max(1, Vaults.wallMax(s, s.provinces[f.vault.pid.Value])))) }; });
        W("fed", "army", "2.0.1 federation armies now: armies, soldiers", (s, c) => { var l = s.armies.Values().Where(a => a.fed != null).ToList(); return new Dictionary<string, double?> { ["armies"] = l.Count, ["men"] = l.Sum(a => Combat.unitCount(a.units)) }; });
        W("army", "overCap", "2.0.6/2.1.1 over-cap attrition: men lost from extra armies, from oversized armies, armies disbanded (cumulative)", (s, c) => new Dictionary<string, double?> { ["extraMen"] = Cnt(s, "overcap.extraMen"), ["sizeMen"] = Cnt(s, "overcap.sizeMen"), ["disbanded"] = Cnt(s, "overcap.disbanded") });
        W("army", "reinforce", "2.0.3 recruit into army: columns sent, columns joined (cumulative)", (s, c) => new Dictionary<string, double?> { ["columns"] = Cnt(s, "reinforce.columns"), ["joined"] = Cnt(s, "reinforce.joined") });
        W("research", "milestones", "2.0.1 wood and iron milestones: realms that reached each (now)", (s, c) => { var m = new Dictionary<string, double?>(); foreach (var ms in Milestones.ALL) m[ms.tech + ms.level] = c.alive.Count(k => (k.techs?.Get(ms.tech, 0) ?? 0) >= ms.level); return m; });
        W("economy", "market22", "2.2 single market: realms with a stock target (now), emergency buys (cumulative)", (s, c) => new Dictionary<string, double?> { ["withTargets"] = c.alive.Count(k => k.stockDays != null && k.stockDays.Count > 0), ["emergencyBuys"] = Cnt(s, "market.emergencyBuys") });
        W("events", "reconnected", "2.2 reconnected event choices taken (cumulative)", (s, c) => new Dictionary<string, double?> { ["buyGrain"] = Cnt(s, "event.fix.buyGrain"), ["silverVein"] = Cnt(s, "event.fix.silverVein"), ["sellCrownLand"] = Cnt(s, "event.fix.sellCrownLand"), ["huntBandits"] = Cnt(s, "event.fix.huntBandits"), ["promisePeace"] = Cnt(s, "event.fix.promisePeace") });
        W("politics", "friction", "2.2 Border Friction from new sources: battles on a third realm's land, exposed paid raids (cumulative)", (s, c) => new Dictionary<string, double?> { ["battles"] = Cnt(s, "friction.battles"), ["raids"] = Cnt(s, "friction.raids") });
        W("nobles", "governors", "2.2 governors now: house-named (baron provinces), crown-appointed, provinces without one", (s, c) => { double h = 0, cr = 0, none = 0; foreach (var k in c.alive) foreach (var pid in k.provinces) { var p = s.provinces[pid]; bool has = p.governor is int g && s.chars[g]?.alive == true; if (!has) none++; else if (Governors.houseRuled(s, k, p)) h++; else cr++; } return new Dictionary<string, double?> { ["house"] = h, ["crown"] = cr, ["none"] = none }; });
        W("army", "legend", "2.2.3 Legendary Generals: now, made, lost by defeat (cumulative); longest win streak alive", (s, c) => { double now = 0, best = 0; foreach (var (_, ch) in s.chars) { if (!ch.alive) continue; if (LegendaryGeneral.has(ch)) now++; if (ch.winStreak > best) best = ch.winStreak; } return new Dictionary<string, double?> { ["now"] = now, ["made"] = Cnt(s, "legend.made"), ["lost"] = Cnt(s, "legend.lost"), ["bestStreak"] = best }; });
        W("economy", "fishing", "2.2.3 fishing: food caught per day (world), harbour provinces fishing, harbour provinces blockaded", (s, c) => { double f = 0, n = 0, b = 0; foreach (var p in c.owned) { if (!p.coastal || Economy.lvl(p, "harbor") <= 0) continue; double x = Economy.fishing(s, p); if (x > 0) { f += x; n++; } else b++; } return new Dictionary<string, double?> { ["food"] = Math.Round(f), ["provinces"] = n, ["blockaded"] = b }; });
        W("spies", "rosterSkill", "2.2 spies now: median skill, share at skill 5+ (%)", (s, c) => { var l = c.alive.SelectMany(k => k.spyRoster ?? new()).Select(x => x.skill).ToList(); return new Dictionary<string, double?> { ["medianSkill"] = Ctx.Median(l), ["skilled"] = l.Count > 0 ? Math.Round(1000.0 * l.Count(x => x >= 5) / l.Count) / 10 : 0 }; });
        W("faith", "realmsPerFaith", "Realms per faith", (s, c) => { var d = new Dictionary<string, double?>(); foreach (var f in C.RELIGION_IDS) d[f] = s.kingdoms.Count(k => k.alive && k.religion == f); return d; });
        W("faith", "holyWarsBy", "Holy wars declared per faith (cumulative)", (s, c) => { var d = new Dictionary<string, double?>(); foreach (var f in C.RELIGION_IDS) d[f] = Cnt(s, "holywar." + f); return d; });
        // 2.0.4 army camps
        W("camps", "made", "Camps made, reused, struck, destroyed; AI camp orders (cumulative)", (s, c) => new Dictionary<string, double?> { ["made"] = Cnt(s, "camps.made"), ["reused"] = Cnt(s, "camps.reused"), ["broken"] = Cnt(s, "camps.broken"), ["destroyed"] = Cnt(s, "camps.destroyed"), ["ai"] = Cnt(s, "camps.ai"), ["player"] = Cnt(s, "camps.made.player") });
        W("camps", "regenMen", "Soldiers regained in camp (cumulative)", (s, c) => new Dictionary<string, double?> { ["all"] = Cnt(s, "camps.regenMen"), ["player"] = Cnt(s, "camps.regenMen.player") });
        W("camps", "now", "Armies in camp now", (s, c) => (double)s.armies.Values().Count(a => a.camp != null));
        R("naval", "ships", "Ships afloat", (s, k, c) => Fleets.fleetsOf(s, k.id).Sum(f => Fleets.shipCount(f)));
        R("war", "warExhaustion", "War exhaustion", (s, k, c) => k.warExhaustion);

        // politics
        W("politics", "realmsAlive", "Realms alive", (s, c) => (double)c.alive.Count);
        // origins (2.2.3 tooling): realms made at world start vs realms made by rebellions
        R("origins", "origin", "Origin (original or rebel)", (s, k, c) => Origin(k));
        W("origins", "alive", "Realms alive by origin", (s, c) => ByOrigin(o => c.alive.Count(k => Origin(k) == o)));
        W("origins", "ever", "Realms ever existed by origin", (s, c) => ByOrigin(o => s.kingdoms.Count(k => Origin(k) == o)));
        W("origins", "fallen", "Realms fallen by origin (cumulative)", (s, c) => ByOrigin(o => s.kingdoms.Count(k => Origin(k) == o && !k.alive)));
        W("origins", "survival", "Share of realms of each origin still alive (%)", (s, c) => ByOrigin(o => { int n = s.kingdoms.Count(k => Origin(k) == o); return n > 0 ? Math.Round(1000.0 * c.alive.Count(k => Origin(k) == o) / n) / 10 : null; }));
        W("origins", "landShare", "Share of owned provinces by origin (%)", (s, c) => ShareByOrigin(c.alive, k => k.provinces.Count));
        W("origins", "popShare", "Share of population by origin (%)", (s, c) => ShareByOrigin(c.alive, k => k.provinces.Sum(pid => s.provinces[pid].pop)));
        W("origins", "powerShare", "Share of power score by origin (%)", (s, c) => ShareByOrigin(c.alive, k => Standing.powerScore(s, k.id)));
        W("origins", "top10", "Realms of each origin among the 10 largest", (s, c) => { var top = c.alive.OrderByDescending(k => k.provinces.Count).ThenBy(k => k.id).Take(10).ToList(); return ByOrigin(o => top.Count(k => Origin(k) == o)); });
        W("origins", "lifespan", "Median years lived by fallen realms of each origin", (s, c) => ByOrigin(o => Ctx.Median(s.kingdoms.Where(k => !k.alive && Origin(k) == o && k.fallen > 0).Select(k => (k.fallen - Math.Max(0, k.founded)) / 365.0)) is double m ? Math.Round(m * 10) / 10 : null));
        W("origins", "medianProvinces", "Median provinces per living realm by origin", (s, c) => ByOrigin(o => Ctx.Median(c.alive.Where(k => Origin(k) == o).Select(k => (double)k.provinces.Count))));
        W("politics", "realmsEver", "Realms ever existed", (s, c) => (double)s.kingdoms.Count);
        R("politics", "provinces", "Provinces per realm", (s, k, c) => (double)k.provinces.Count);
        W("politics", "largestShare", "Largest realm share of owned provinces (%)", (s, c) => 100.0 * Math.Max(0, c.alive.Count > 0 ? c.alive.Max(k => k.provinces.Count) : 0) / Math.Max(1, c.owned.Count));
        W("politics", "unowned", "Unowned provinces", (s, c) => (double)(s.provinces.Count - c.owned.Count));
        W("politics", "rebellions", "Rebellions (cumulative)", (s, c) => Cnt(s, "rebellion"));
        W("politics", "realmsFallen", "Realms fallen (cumulative)", (s, c) => Cnt(s, "fall") + Cnt(s, "eliminated"));
        W("politics", "successions", "Successions (cumulative)", (s, c) => Cnt(s, "succession"));
        R("politics", "stability", "Stability", (s, k, c) => k.stability);
        R("politics", "legitimacy", "Legitimacy", (s, k, c) => k.legitimacy);
        R("politics", "honour", "Honour", (s, k, c) => k.honor);
        R("politics", "threat", "Threat", (s, k, c) => k.threat);
        R("politics", "prestige", "Prestige", (s, k, c) => k.prestige);
        R("politics", "rank", "Realm rank", (s, k, c) => k.rank ?? 0);
        W("politics", "treaties", "Treaties by type", (s, c) => CountBy(s.treaties, t => t.type));
        W("politics", "coalitions", "Coalitions", (s, c) => (double)(s.coalitions?.Count ?? 0));
        W("politics", "federations", "Federations", (s, c) => (double)(s.federations?.Count ?? 0));
        W("politics", "greatPowers", "Great Powers", (s, c) => (double)(s.greatPowers?.Count ?? 0));
        W("politics", "governments", "Realms per government", (s, c) => CountBy(c.alive, k => k.government));
        W("politics", "peaces", "Peace treaties (cumulative)", (s, c) => s.stats?.peace?.n ?? 0);
        W("politics", "peacesMulti", "Peace treaties with 2+ clauses (cumulative)", (s, c) => s.stats?.peace?.multi ?? 0);
        W("politics", "peaceClauses", "Peace clauses by type (cumulative)", (s, c) => { var m = new Dictionary<string, double?>(); if (s.stats?.peace?.clauses != null) foreach (var kv in s.stats.peace.clauses) m[kv.Key] = kv.Value; return m; });
        W("politics", "fedMembers", "Federation sizes", (s, c) => (s.federations ?? new()).Select(f => (double)f.members.Count).ToList());
        W("politics", "fedLevels", "Federation vault levels", (s, c) => (s.federations ?? new()).Select(f => f.vault?.level ?? 0).ToList());
        W("politics", "fedMaxLevel", "Highest vault level ever", (s, c) => s.stats?.fed?.Get("maxLevel", 0) ?? 0);
        W("politics", "fedWithdrawals", "Vault withdrawals (cumulative)", (s, c) => s.stats?.fed?.Get("withdrawals", 0) ?? 0);
        W("politics", "fedLoans", "Vault loans (cumulative)", (s, c) => s.stats?.fed?.Get("loans", 0) ?? 0);
        W("politics", "fedWars", "Federation wars (cumulative)", (s, c) => s.stats?.fed?.Get("wars", 0) ?? 0);
        W("politics", "fedArrears", "Members in arrears", (s, c) => (double)(s.federations ?? new()).Sum(f => f.arrears == null ? 0 : f.arrears.Count(kv => kv.Value > 0.5)));
        W("politics", "fedOverCap", "Federations above the member cap", (s, c) => (double)(s.federations ?? new()).Count(f => f.members.Count > Math.Min(10, Math.Max(3, JsRound(c.alive.Count / 6.0)))));
        W("politics", "rivalLess", "Realms without a rival past their grace", (s, c) => (double)c.alive.Count(k => k.rival == null && (k.rivalGraceUntil ?? 0) <= s.day));
        W("politics", "rivalLessMonths", "Realm-months without a rival (cumulative, living realms)", (s, c) => c.alive.Sum(k => k.rivalLessMonths));
        W("politics", "tribesInCamp", "Tribes with a camp", (s, c) => (double)(s.tribes ?? new()).Count(t => t.camp != null));

        // faith
        W("faith", "provincesByFaith", "Owned provinces per faith", (s, c) => CountBy(c.owned, p => p.religion));
        W("faith", "largestFaithShare", "Largest faith share of provinces (%)", (s, c) => { var m = CountBy(c.owned, p => p.religion); return 100 * Math.Max(0, m.Count > 0 ? m.Values.Max() ?? 0 : 0) / Math.Max(1, c.owned.Count); });
        W("faith", "faithEvents", "Faith events (cumulative)", (s, c) => Cnt(s, "faith"));
        W("faith", "holyWars", "Holy wars (cumulative)", (s, c) => (double)s.wars.Count(w => w.holy));
        W("faith", "foundedFaiths", "Founded faiths", (s, c) => (double)(s.customFaiths?.Count ?? 0));
        R("faith", "piety", "Piety", (s, k, c) => k.piety);
        W("faith", "provincesByCultureGroup", "Owned provinces per culture group", (s, c) => CountBy(c.owned, p => p.culture != null ? Cultures.groupOf(p.culture) : null));
        W("faith", "mixedProvinces", "Provinces with a second culture over 10%", (s, c) => (double)c.owned.Count(p => p.cultures != null && p.cultures.Values().Count(v => v > 0.1) > 1));

        // nobles
        R("nobles", "houseLoyalty", "Average house loyalty", (s, k, c) => { var h = Houses.housesOf(s, k); return h.Count > 0 ? h.Average(x => x.loyalty) : null; });
        W("nobles", "disloyalHouses", "Disloyal houses (loyalty under 35)", (s, c) => (double)c.alive.Sum(k => Houses.housesOf(s, k).Count(h => h.loyalty < 35)));
        W("nobles", "privateWars", "Private wars running", (s, c) => (double)(s.privateWars?.Count ?? 0));
        W("nobles", "livingChars", "Living characters", (s, c) => { double n = 0; foreach (var (_, ch) in s.chars) if (ch.alive) n++; return n; });
        W("nobles", "charsFromNothing", "Characters created from nothing (cumulative)", (s, c) => Cnt(s, "char_from_nothing"));
        W("nobles", "nobleRevolts", "Noble revolts (cumulative)", (s, c) => s.nobleRevolts);
    }
    /// <summary>JS Math.round.</summary>
    public static double JsRound(double x) => Math.Floor(x + 0.5);
}
