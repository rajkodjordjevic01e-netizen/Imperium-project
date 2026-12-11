namespace Imperium.Sim;

/// <summary>economy/economy.js: production, employment, taxation, consumption, upkeep, population, happiness, stability.</summary>
public static class Economy
{
    public static double weariness(Kingdom k) => Math.Max(0, Or(k.warExhaustion, 0) - HAPPY["warExhaustionFree"]);
    public static double lvl(Province p, string b) => Or(p.buildings[b], 0);
    public static double effLvl(Province p, string b) => Or(p.buildings[b], 0) * Buildings.levelScale(b);
    /// <summary>2.2.3 fishing (Rajko): a coastal province with a harbour catches a token amount of food: 1% of its own
    /// food need per harbour level, at most 5%. A naval blockade stops it; a land siege does not.</summary>
    public const double FISH_PER_LEVEL = 0.01, FISH_MAX = 0.05;
    public static double fishing(World state, Province p)
    {
        if (!p.coastal) return 0; double L = lvl(p, "harbor"); if (L <= 0) return 0;
        if (Blockade.isBlockaded(state, p)) return 0;
        return p.pop * ECO2.food * Math.Min(FISH_MAX, FISH_PER_LEVEL * L);
    }
    public static bool isCapital(World state, Province p) => p.owner != null && state.kingdoms[p.owner.Value]?.capital == p.id;
    public static Character governorOf(World state, Province p) { var c = p.governor != null ? state.chars[p.governor.Value] : null; return c != null && c.alive ? c : null; }

    static NumMap governorBonus(Character c)
    {
        var g = NumMap.Of(("prod", 0), ("tax", 0), ("happiness", 0), ("rebellion", 0), ("buildTime", 0), ("research", 0), ("stability", 0));
        if (c == null) return g;
        g["prod"] += c.skills["admin"] * 0.008; g["tax"] += c.skills["admin"] * 0.008; g["happiness"] += Math.Floor(c.skills["diplomacy"] / 5); g["stability"] += c.skills["admin"] / 8;
        foreach (var t in c.traits) { var e = TRAITS[t]?.governor; if (e != null) foreach (var kv in e) g[kv.Key] = Or(g[kv.Key], 0) + kv.Value; }
        if (c.loyalty < 30) g["tax"] -= 0.1;
        return g;
    }

    public static double housingOf(World state, Province p, Kingdom k)
    {
        var t = TERRAIN[p.terrain];
        return Round((ECON.baseHousing * (t.housing ?? double.NaN) * Math.Sqrt(p.cells / 44) + lvl(p, "houses") * ECO2.shelterPerHouse + Or(p.extraShelter, 0)) * (1 + Or(k?.mods["housing"] ?? 0, 0)) * (isCapital(state, p) ? 1.25 : 1) * (p.river ? 1.1 : 1));
    }
    public static double overextension(World state, Kingdom k) => Math.Max(0, adminUsed(state, k) - k.mods["adminCapTotal"]);
    public static double adminUsed(World state, Kingdom k) { double a = 0; foreach (var (_, v) in adminBreakdown(state, k)) a += v; return a; }
    public static List<(string label, double v)> adminBreakdown(World state, Kingdom k)
    {
        double direct = Crown.crownAdmin(state, k), annexed = 0;
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.annexedDay != null && state.day - p.annexedDay.Value < 1800) annexed++; }
        var r = new List<(string, double)>();
        void add(string l, double v) { if (v != 0 && !double.IsNaN(v)) r.Add((l, v)); }
        add("Provinces", k.provinces.Count); add("Crown lands", direct); add("Recent annexations", annexed * 2); add("Accepted cultures", k.acceptedCultures?.Count ?? 0);
        return r;
    }

    public static ProvinceStats provinceEconomy(World state, Province p, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("provinceEconomy");
        var m = k.mods;
        var gov = governorBonus(governorOf(state, p));
        bool occupied = p.controller != p.owner;
        Workforce.ensureWork(p, k);
        double labor = Workforce.workforceOf(p);
        var workers = p.workers;
        double wsum = 0; foreach (var s2 in SECTORS) wsum += Or(workers[s2], 0);
        double employed = Math.Min(labor, wsum);
        double unemployed = Math.Max(0, labor - employed);
        double happyEff = p.happiness >= PROD["happyFull"] ? 1 : p.happiness >= PROD["happyRiot"] ? 0.75 + (p.happiness - PROD["happyRiot"]) / 100 : 0.5;
        bool riot = p.happiness < PROD["happyRiot"], rebellion = p.happiness < PROD["rebellionHappy"] && p.unrest > PROD["rebellionUnrest"];
        double ox = overextension(state, k) * ECON.overextensionProd * (1 + Or(m["overextension"], 0));
        double colonyEff = p.colony ? Clamp(ECON.colonyBaseEff + Or(m["colonyEff"], 0), 0.3, 1) : 1;
        double general = (1 + lvl(p, "guildhall") * PROD["guildhall"] + lvl(p, "fortress") * PROD["fortress"] + gov["prod"] + (isCapital(state, p) ? PROD["capital"] : 0)) * happyEff * (1 - p.devastation * 0.7) * Math.Max(0.3, 1 - ox) * colonyEff * Or(state.preset.resourceMult, 1) * (rebellion || occupied ? 0 : 1);
        var prod = NumMap.Of(("food", 0), ("wood", 0), ("stone", 0), ("iron", 0), ("gold", 0));
        var @out = new NumMap(8); for (int si = 0; si < SECTORS.Count; si++) { var s2 = SECTORS[si]; @out[s2] = sectorOutputMemo(p, si, s2, Or(workers[s2], 0), k); }
        prod["food"] = @out["farm"] * Seasons.foodSeason(state, p) * (1 + Or(m["food"], 0)) * general;
        if (state.genVersion >= 4) prod["food"] += fishing(state, p);
        prod["wood"] = @out["lumber_mill"] * (1 + Or(m["wood"], 0)) * general;
        prod["stone"] = @out["quarry"] * (1 + Or(m["stone"], 0)) * general;
        prod["iron"] = @out["iron_mine"] * (1 + Or(m["iron"], 0)) * general;
        double tradeMult = (1 + Or(m["trade"], 0) + lvl(p, "roads") * PROD["roadsTrade"] + lvl(p, "harbor") * PROD["harborTrade"]) * (p.coastal ? COAST_MODS["trade"] : 1);
        double merchant = @out["market"] * tradeMult * general;
        if (p.coastal && Blockade.isBlockaded(state, p)) merchant *= 1 - Blockade.TRADE_LOSS; // 2.0.4: sea trade stops
        var guild = guildOf(p);
        if (guild != null) { var g = ROLES.guilds[guild]; if (g.res == "gold") merchant *= 1 + lvl(p, "guildhall") * g.per; else prod[g.res] *= 1 + lvl(p, "guildhall") * g.per; }
        double value = prod["food"] * RealmMarket.realmPrice(k, "food") + prod["wood"] * RealmMarket.realmPrice(k, "wood") + prod["stone"] * RealmMarket.realmPrice(k, "stone") + prod["iron"] * RealmMarket.realmPrice(k, "iron") + merchant;
        double valueBase = prod["food"] * 0.5 + prod["wood"] * 0.7 + prod["stone"] * 0.9 + prod["iron"] * 1.4 + merchant;
        double taxLevel = p.taxOverride ?? k.taxLevel;
        double tax = riot || occupied ? 0 : value * RealmMarket.taxLevelOf(taxLevel).share * (1 + Or(m["tax"], 0) + lvl(p, "town_hall") * ECO2.townHall + gov["tax"]) * Strata.strataTaxMult(p) * (1 + CULTURE_RULES.foreignTax * Culture.foreignShare(state, p)) * (p.pop > 0 ? 1 - Or(p.clergy, 0) / p.pop : 1) * Coin.coinFactor(k);
        prod["gold"] = tax;
        var cy = Crown.crownYield(state, k, p);
        if (cy is Crown.Yield y) { prod["gold"] = (prod["gold"] - tax) * y.gold + tax * y.tax; foreach (var r in prod.Keys()) prod[r] *= y.all; }
        double share = Houses.crownShare(state, p); double baronGold = 0;
        if (share < 1) { baronGold = prod["gold"] * BARONS["withheld"]; foreach (var r in prod.Keys()) prod[r] *= share; }
        var consumption = NumMap.Of(("food", p.pop * ECO2.food));
        double silver = rebellion || occupied ? 0 : Coin.silverBase(state, p, Or(workers["iron_mine"], 0)) * (1 + Or(m["iron"], 0)) * general;
        double shelter = housingOf(state, p, k);
        return new ProvinceStats { labor = labor, jobs = labor, employed = employed, unemployed = unemployed, workers = workers, @out = @out, value = value, valueBase = valueBase, silver = silver, merchant = merchant, prod = prod, tax = tax, consumption = consumption, crownShare = share, baronGold = baronGold, housing = shelter, shelter = shelter, riot = riot, rebellion = rebellion, gov = gov, happyEff = happyEff, taxLevel = taxLevel, ox = ox };
    }

    /// <summary>Workforce.sectorOutput memoised per province and sector on everything it reads (same value, same bits).</summary>
    static double sectorOutputMemo(Province p, int si, string s, double n, Kingdom k)
    {
        var a = p._secMemo ??= new Province.SecMemo[8];
        ref var m = ref a[si];
        var b = p.buildings; double pop = si == 4 ? p.pop : 0, ms = Milestones.crowdMult(k, s) * 7 + Milestones.yieldMult(k, p, s);
        if (m.set && BitConverter.DoubleToInt64Bits(m.n) == BitConverter.DoubleToInt64Bits(n) && m.b == b && m.bv == b.Version && BitConverter.DoubleToInt64Bits(m.pop) == BitConverter.DoubleToInt64Bits(pop) && m.k == k && (object)m.culture == k?.culture && (object)m.terrain == p.terrain && m.river == p.river && m.coastal == p.coastal && m.cells.Equals(p.cells) && BitConverter.DoubleToInt64Bits(m.ms) == BitConverter.DoubleToInt64Bits(ms)) return m.r;
        double r = Workforce.sectorOutput(p, s, n, k);
        m = new Province.SecMemo { set = true, n = n, b = b, bv = b.Version, pop = pop, k = k, culture = k?.culture, terrain = p.terrain, river = p.river, coastal = p.coastal, cells = p.cells, r = r, ms = ms };
        return r;
    }
    public static double maintenanceOf(Province p)
    {
        if (p._maintB == p.buildings && p._maintV == p.buildings.Version) return p._maint;
        double g = maintenanceRaw(p);
        p._maintB = p.buildings; p._maintV = p.buildings.Version; p._maint = g;
        return g;
    }
    static double maintenanceRaw(Province p)
    {
        double g = 0;
        foreach (var kv in p.buildings) { double L = kv.Value; var d = BUILDINGS[kv.Key]; if (L == 0 || double.IsNaN(L) || d == null || d.cost["gold"] == 0) continue; g += d.cost["gold"] * JsMath.pow(d.growth, L - 1) * ECON.maintenance / 30; }
        return g;
    }
    public static double storageCap(World state, Kingdom k)
    {
        double w = 0; foreach (var pid in k.provinces) w += lvl(state.provinces[pid], "warehouse");
        return Round((ECON.baseStorage + w * (BUILDINGS["warehouse"].storage ?? 0)) * (1 + Or(k.mods["storage"], 0)) * (1 + k.provinces.Count * 0.05));
    }
    public static NumMap unitUpkeep(World state, Kingdom k, NumMap units, double mult = 1)
    {
        var u = NumMap.Of(("gold", 0), ("food", 0), ("iron", 0)); double um = (1 + Or(k.mods["upkeep"], 0)) * mult;
        double g = 0, f = 0, i = 0;
        foreach (var kv in units)
        {
            var d = UNITS[kv.Key]; double n = kv.Value;
            if (d == null || n == 0 || double.IsNaN(n)) continue;
            g += d.upkeep["gold"] * n * um * (d.gunpowder ? 1 - Or(k.arsenalCut, 0) : 1) * Coin.priceLevel(k);
            f += d.upkeep["food"] * n * um * ECO2.armyFoodMult;
            i += Or(d.upkeep["iron"], 0) * n * um;
        }
        u["gold"] = g; u["food"] = f; u["iron"] = i;
        return u;
    }

    public static KingdomStats recomputeKingdom(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("recomputeKingdom");
        if (k.modsDirty || k.mods == null || !k.mods.Has("adminCapTotal") || (state.day + k.id) % 5 == 0) { k.mods = Modifiers.computeMods(state, k); k.modsDirty = false; }
        k.storage = storageCap(state, k);
        k.arsenalCut = Armies.arsenalUpkeepCut(state, k);
        var s = new KingdomStats { pop = 0, value = 0, valueBase = 0, prod = NumMap.Of(("food", 0), ("wood", 0), ("stone", 0), ("iron", 0), ("gold", 0)), tax = 0, foodUse = 0, armyUpkeep = NumMap.Of(("gold", 0), ("food", 0), ("iron", 0)), maintenance = 0, employed = 0, unemployed = 0, labor = 0, happiness = 0, soldiers = 0, garrison = 0, provinces = k.provinces.Count };
        double pl = Coin.priceLevel(k);
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid];
            var e = provinceEconomy(state, p, k); p.stats = e; if (p.controller == p.owner) p.peaceStats = e;
            s.pop += p.pop; s.value += e.value; s.valueBase += e.valueBase; s.employed += e.employed; s.unemployed += e.unemployed; s.labor += e.labor; s.tax += e.tax; s.foodUse += e.consumption["food"];
            foreach (var kv in e.prod) s.prod[kv.Key] = s.prod[kv.Key] + kv.Value;
            s.happiness += p.happiness * p.pop;
            s.maintenance += maintenanceOf(p) * pl;
            var gu = unitUpkeep(state, k, FreeGarrison.paidGarrison(k, p), ECON.garrisonUpkeepMult);
            s.armyUpkeep["gold"] += gu["gold"];
            s.garrisonGold = s.garrisonGold + gu["gold"];
            s.armyUpkeep["food"] += gu["food"];
            s.armyUpkeep["iron"] += gu["iron"];
            if (p.garrison != null) foreach (var kv in p.garrison) s.garrison += Or(kv.Value, 0);
        }
        foreach (var a in Armies.byOwner(state, k.id))
        {
            if (a.warband != null) { foreach (var kv in a.units) s.soldiers += kv.Value; continue; }
            if (a.fed != null) continue; // 2.0.1: the Federation Army is paid by the vault and is not the leader's own force
            bool away = state.provinces[a.loc].owner != k.id;
            var au = unitUpkeep(state, k, a.units, away ? ECON.campaignUpkeepMult : 1);
            s.armyUpkeep["gold"] += au["gold"];
            s.fieldGold = s.fieldGold + au["gold"];
            s.armyUpkeep["food"] += au["food"];
            s.armyUpkeep["iron"] += au["iron"];
            foreach (var kv in a.units) s.soldiers += kv.Value;
        }
        s.fleetUpkeep = Fleets.fleetUpkeepDaily(state, k) * pl; s.armyUpkeep["gold"] += s.fleetUpkeep;
        s.happiness = s.pop > 0 ? s.happiness / s.pop : 0;
        s.overextension = overextension(state, k);
        k.stats = s;
        return s;
    }

    static readonly string[] LEDGER_F = { "income", "troops", "buildings", "corruption", "ironBuy" };
    static readonly string[] WSI = { "wood", "stone", "iron" };
    public static void economyTick(World state, Kingdom k, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("economyTick");
        foreach (var pid in k.provinces) Workforce.workforceTick(state.provinces[pid], k);
        var start = NumMap.Of(("food", k.res["food"]), ("wood", k.res["wood"]), ("stone", k.res["stone"]), ("iron", k.res["iron"]));
        Coin.settleCoin(state, k);
        var s = recomputeKingdom(state, k);
        Coin.coinDaily(state, k, s);
        double cap = k.storage;
        double fuel = Milestones.charcoal(k) * s.prod["iron"];   // 2.0.1 Blast furnaces burn wood; without it the bonus iron is lost
        if (fuel > 0)
        {
            double used = Math.Min(fuel, Math.Max(0, k.res["wood"] + s.prod["wood"]));
            s.prod["wood"] -= used;
            if (used < fuel) s.prod["iron"] -= s.prod["iron"] * Milestones.charcoal(k) / (1 + Or(k.mods["iron"], 0)) * (1 - used / fuel);
        }
        foreach (var r in WSI) k.res[r] = Math.Min(cap, k.res[r] + s.prod[r]);
        k.lack ??= new OMap<bool>();
        foreach (var kv in ECO2.needs) { var r = kv.Key; double want = s.pop * kv.Value; k.lack[r] = k.res[r] < want; k.res[r] = Math.Max(0, k.res[r] - want); }
        Coin.collectTaxes(state, k, s);
        Coin.mintSilver(state, k, s);
        var led = k.ledger ??= NumMap.Of(("income", 0), ("troops", 0), ("buildings", 0), ("corruption", 0), ("ironBuy", 0));
        foreach (var f in LEDGER_F) if (!led.Has(f) || !Finite(led[f])) led[f] = 0;
        led["income"] += s.prod["gold"]; led["troops"] += s.armyUpkeep["gold"]; led["buildings"] += s.maintenance;
        k.upkeepDue = Or(k.upkeepDue, 0) + s.armyUpkeep["gold"] + s.maintenance; k.maintDue = Or(k.maintDue, 0) + s.maintenance;
        k.ironDue = Or(k.ironDue, 0) + s.armyUpkeep["iron"];
        double softCap = Math.Max(ECON.treasuryMin, s.prod["gold"] * DPY);
        s.treasuryCap = softCap;
        s.treasuryLoss = k.res["gold"] > softCap ? (k.res["gold"] - softCap) * ECON.corruption / 30 : 0;
        bool ms = isMonthStart(state.day); // stays on day 1 in normal mode too: realm trade shares the world coin pool with the monthly pool spend (staggering it shifted wealth and war rates)
        if (ms)
        {
            if (k.res["gold"] < 0 && Or(k.debtDays, 0) > SHORTAGE["debtGraceDays"])
            {
                k.upkeepDue = Math.Max(0, k.upkeepDue - Or(k.maintDue, 0));
                Province wp = null; string wb = null; double wv = 0;
                foreach (var pid in k.provinces)
                {
                    var p = state.provinces[pid];
                    foreach (var kv in p.buildings) { double L = kv.Value; var d = BUILDINGS[kv.Key]; if (L == 0 || double.IsNaN(L) || d == null || d.cost["gold"] == 0) continue; double v = d.cost["gold"] * JsMath.pow(d.growth, L - 1); if (v > wv) { wv = v; wp = p; wb = kv.Key; } }
                }
                if (wp != null) { wp.buildings[wb] = wp.buildings[wb] - 1; k.modsDirty = true; History.chronicle(state, "economy", $"Unpaid builders let the {BUILDINGS[wb].name} of {wp.name} fall into disrepair.", new[] { k.id }, 1); }
            }
            k.maintDue = 0;
            double corr = k.res["gold"] > softCap ? (k.res["gold"] - softCap) * ECON.corruption : 0;
            if (k.ledger != null) k.ledger["corruption"] += corr;
            k.res["gold"] -= k.upkeepDue + corr;
            k.lastUpkeepPaid = Round(k.upkeepDue); k.upkeepDue = 0;
            double due = Or(k.ironDue, 0);
            double ironPaid = Math.Min(k.res["iron"], due), shortI = due - ironPaid;
            k.res["iron"] -= ironPaid;
            if (shortI > 0) { double g = shortI * Or(state.market?.goods?["iron"]?.price ?? 0, 1.4) * 1.5; Coin.book(state, k, -g); Coin.toPool(state, g); if (k.ledger != null) k.ledger["ironBuy"] += g; }
            k.lastIronUpkeep = Round(due); k.ironDue = 0;
        }
        double foodNet = s.prod["food"] - s.foodUse - s.armyUpkeep["food"];
        k.res["food"] = Math.Min(cap, k.res["food"] + foodNet);
        if (ms && k.res["food"] > 0) { s.foodSpoiled = k.res["food"] * spoilRate(state, k); k.res["food"] -= s.foodSpoiled; k.lastSpoiled = Round(s.foodSpoiled); }
        k.foodPriority = k.res["food"] < (s.foodUse + s.armyUpkeep["food"]) * 30;
        RealmMarket.realmMarketDaily(state, k, s, start);
        if (ms) RealmMarket.realmTradeMonthly(state, k);
        k.lastNet = NumMap.Of(("food", foodNet), ("gold", s.prod["gold"] - s.armyUpkeep["gold"] - s.maintenance - s.treasuryLoss), ("wood", s.prod["wood"]), ("stone", s.prod["stone"]), ("iron", s.prod["iron"]));
        if (k.res["food"] < 0)
        {
            double deficit = -k.res["food"]; k.res["food"] = 0; k.foodShortageDays++;
            double severity = Clamp(deficit / Math.Max(1, s.foodUse), 0, 1);
            foreach (var pid in k.provinces)
            {
                var p = state.provinces[pid];
                p.pop -= p.pop * SHORTAGE["starvation"] * severity * Math.Min(3, 1 + k.foodShortageDays / 60);
                if (p.nobles > p.pop) p.nobles = p.pop;   // 2.0.7: strata invariant in tiny starving provinces
                p.famine = Math.Min(1, Or(p.famine, 0) + 0.02 * severity + 0.005);
            }
            foreach (var a in state.armies.ValuesFast()) if (a.owner == k.id && a.fed == null) a.supply = Math.Max(0, a.supply - SHORTAGE["armySupply"] * severity);
            thinPaidGarrisons(k, state, 1 - (1 - SHORTAGE["debtDesertKeep"]) * severity);
        }
        else
        {
            k.foodShortageDays = Math.Max(0, k.foodShortageDays - 2);
            foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.famine != 0 && !double.IsNaN(p.famine)) p.famine = Math.Max(0, p.famine - 0.01); }
        }
        if (k.res["gold"] < 0)
        {
            k.debtDays = Or(k.debtDays, 0) + 1;
            if (k.debtDays > SHORTAGE["debtGraceDays"])
            {
                foreach (var a in state.armies.ValuesFast()) if (a.owner == k.id && a.fed == null) foreach (var t in a.units.Keys()) a.units[t] = Math.Floor(a.units[t] * SHORTAGE["debtDesertKeep"]);
                thinPaidGarrisons(k, state, SHORTAGE["debtDesertKeep"]);
            }
        }
        else k.debtDays = 0;
    }

    static void thinPaidGarrisons(Kingdom k, World state, double keep)
    {
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid]; if (p.garrison == null) continue;
            var paid = FreeGarrison.paidGarrison(k, p);
            foreach (var kv in paid) { double lose = Math.Ceiling(kv.Value * (1 - keep)); if (lose > 0) p.garrison[kv.Key] = Math.Max(0, Or(p.garrison[kv.Key], 0) - lose); }
        }
    }

    public readonly record struct Growth(double natural, double delta, double births, double deaths);
    static readonly NumMap EMPTY = new();
    public static Growth growthOf(Province p, Kingdom k, double happiness)
    {
        var e = p.stats; var m = k != null ? k.mods : EMPTY;
        double shelter = e.shelter;
        double crowd = p.pop / Math.Max(1, shelter);
        double famine = Or(p.famine, 0);
        double health = famine > 0 ? 0 : Clamp((happiness - 35) / 35, -0.5, 1.15);
        double local = e.consumption["food"] > 0 ? e.prod["food"] / e.consumption["food"] : 1;
        double F = 0.6 * (k?.foodRatio ?? 1) + 0.4 * Math.Min(local, 1.5);
        var G = ECO2.growth;
        double births = p.pop * (ECON.birthRate / DPY) * (1 + Or(m["popGrowth"], 0)) * (1 - famine * 0.8) * (crowd > 1 ? G["crowdBirths"] : 1);
        double deaths = p.pop * (ECON.deathRate / DPY) * (1 + Or(m["mortality"], 0)) * (1 + famine * 2) * (p.plague is double pg && pg != 0 ? 3 : 1);
        double natural = births - deaths;
        natural = natural > 0 ? natural * Math.Max(0, health) : natural;
        natural += p.pop * (G["foodWeight"] * Clamp(F - 1, G["foodLo"], G["foodHi"]) + (health > 0 ? G["perHouse"] * lvl(p, "houses") : 0)) / DPY;
        double delta = natural;
        if (happiness < 40) delta -= p.pop * ECON.emigrationRate / 30 * (40 - happiness) / 40;
        return new Growth(natural, delta, births, deaths);
    }
    public static double unrestStep(World state, Province p, Kingdom k, double unrest, double happiness, double stability)
    {
        var e = p.stats; var m = k != null ? k.mods : EMPTY;
        double th = lvl(p, "town_hall"), damp = 1 - Math.Min(ROLES.townHallDampMax, th * ROLES.townHallDamp);
        double u0 = unrest, u = unrest;
        if (happiness < 30) u = Math.Min(150, u + (30 - happiness) * 0.04 * (1 + Or(m["rebellion"], 0) + Or(e.gov["rebellion"], 0)));
        else u = Math.Max(0, u - 0.4 - th * ROLES.townHallDecay);
        bool core = p.coreOf.Contains(k.id);
        if (e.ox > 0) u = Math.Min(150, u + overextension(state, k) * 0.015 * (core ? 1 : 2));
        if (stability < 35) u = Math.Min(150, u + (35 - stability) * 0.012 * (core ? 1 : 2) * (p.culture != k.culture ? 1.5 : 1));
        if (u > u0) u = u0 + (u - u0) * damp;
        return u;
    }
    public static void populationTick(World state, Province p, Kingdom k, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("populationTick");
        var e = p.stats; if (e == null) return;
        var m = k != null ? k.mods : EMPTY;
        double shelter = e.shelter;
        double crowd = p.pop / Math.Max(1, shelter);
        var gr = growthOf(p, k, p.happiness);
        double natural = gr.natural, delta = gr.delta, births = gr.births, deaths = gr.deaths;
        if (crowd > 0.95 && !(p.plague is double pg && pg != 0) && rng != null && rng.Chance(0.0003)) p.plague = state.day + 60;
        if (p.pop > 0)
        {
            double n0 = Strata.nobles(p), pe0 = p.pop - n0, other = delta - natural;
            Strata.nobleTick(p, births / p.pop, deaths / p.pop, other, isCapital(state, p), Or(m["nobleGrowth"], 0));
            double pd = natural * pe0 / p.pop + other * (1 - 0.5 * n0 / p.pop);
            delta = pd + (p.nobles - n0);
        }
        p.pop = Math.Max(50, p.pop + delta);
        p.happyTarget = happinessTarget(state, p, k);
        double diff = p.happyTarget - p.happiness;
        p.happiness = Clamp(p.happiness + Math.Sign(diff) * Math.Min(Math.Abs(diff), 0.5 + Math.Abs(diff) * 0.02), 0, 120);
        p.unrest = unrestStep(state, p, k, p.unrest, p.happiness, k.stability);
        if (p.devastation > 0) p.devastation = Math.Max(0, p.devastation - 0.002 * (1 + Or(k.mods?["devastationRecovery"] ?? 0, 0)));
    }

    static readonly NumMap GUILD_VALUE = NumMap.Of(("food", 0.5), ("wood", 0.7), ("stone", 0.9), ("iron", 1.4), ("gold", 1));
    public static string guildOf(Province p)
    {
        if (lvl(p, "guildhall") == 0) return null;
        if (p.guild != null && ROLES.guilds[p.guild] != null) return p.guild;
        var w = p.workers ?? new NumMap();
        var o = NumMap.Of(("food", Or(w["farm"], 0) * 0.042 + Or(w["harbor"], 0) * 0.035), ("wood", Or(w["lumber_mill"], 0) * 0.025), ("stone", Or(w["quarry"], 0) * 0.02), ("iron", Or(w["iron_mine"], 0) * 0.015), ("gold", Or(w["market"], 0) * 0.035));
        string best = "merchants"; double bv = -1;
        foreach (var kv in ROLES.guilds) { var g = kv.Value; double v = o[g.res] * GUILD_VALUE[g.res] * g.per; if (v > bv) { bv = v; best = kv.Key; } }
        return best;
    }
    public static double spoilRate(World state, Kingdom k)
    {
        double w = 0; foreach (var pid in k.provinces) w += lvl(state.provinces[pid], "warehouse");
        return ECON.foodSpoil * (1 - Math.Min(ROLES.warehouseSpoilMax, w * ROLES.warehouseSpoil));
    }

    static double dimin(double L) => L <= 0 ? 0 : (1 - JsMath.pow(0.85, L)) / 0.15;
    public static List<(string label, double v)> happinessBreakdown(World state, Province p, Kingdom k) { var o = new List<(string, double)>(); happinessParts(state, p, k, o); return o; }
    /// <summary>The happiness parts; with o == null only their sum (labels not built), same order of addition.</summary>
    static double happinessParts(World state, Province p, Kingdom k, List<(string, double)> o)
    {
        var e = p.stats ?? provinceEconomy(state, p, k);
        var m = k.mods; double sum = 0;
        void add(string label, double v) { if (Math.Abs(v) >= 0.5) { double r = Round(v); sum += r; o?.Add((label, r)); } }
        var tl = RealmMarket.taxLevelOf(e.taxLevel);
        add("Base", HAPPY["base"]);
        add("Taxes: " + tl.name, tl.happy);
        add("Temple", HAPPY["temple"] * dimin(lvl(p, "temple")) * (1 + Or(m["templePower"], 0)));
        add("University", dimin(effLvl(p, "university")));
        { double f = Culture.foreignShare(state, p); if (f > 0.005) add(o == null ? null : $"Foreign culture ({Str(Round(f * 100))}% not accepted)", CULTURE_RULES.foreignHappy * f); }
        add("Fortress", lvl(p, "fortress") * HAPPY["fortress"]);
        add("Town hall", lvl(p, "town_hall") * HAPPY["townHall"]);
        add("Capital", isCapital(state, p) ? HAPPY["capital"] : 0);
        add("Kingdom modifiers", Or(m["happiness"], 0));
        add("Governor", e.gov["happiness"]);
        add("Stability", (k.stability - 50) * HAPPY["stability"]);
        bool sf = p.religion == k.religion;
        add(sf ? "State faith" : k.tolerant ? "Foreign faith (tolerated)" : "Foreign faith", sf ? HAPPY["stateFaith"] : HAPPY["foreignFaith"] * (k.tolerant ? 0.5 : 1) + lvl(p, "temple"));
        add("Clergy", Math.Min(FAITH.clergyHappyMax, Or(p.clergy, 0) / 100 * FAITH.clergyHappyPer100));
        add("Idle workers", -Clamp(e.unemployed / Math.Max(1, e.labor) - 0.2, 0, 1) * 30);
        add("Quarry and mine work", -(Or(p.workers?["quarry"] ?? 0, 0) * WORK["quarryUnhappy"] + Or(p.workers?["iron_mine"] ?? 0, 0) * WORK["ironUnhappy"]) / 1000);
        add("Famine", -Or(p.famine, 0) * HAPPY["famine"]);
        double sh = e.shelter; double cr = p.pop / Math.Max(1, sh);
        add("Overcrowding", -Clamp((cr - 0.95) / 0.05, 0, 1) * 6 - Clamp((cr - 1) / 0.5, 0, 1) * 14);
        if (lvl(p, "houses") != 0) add("Houses", lvl(p, "houses") * 0.5);
        if (k.lack != null && k.lack["wood"]) add("No firewood", -5);
        add("War exhaustion", -weariness(k) * HAPPY["warExhaustion"]);
        add("Overextension", -overextension(state, k) * ECON.overextensionHappy * (1 + Or(m["overextension"], 0)));
        add("Occupied", p.controller != p.owner ? HAPPY["occupied"] : 0);
        add("Other cultures", (1 - Culture.ownShare(p, k)) * HAPPY["foreignCulture"]);
        bool core = p.coreOf.Contains(k.id);
        add("Recently conquered", core ? 0 : -Math.Max(0, 30 - (state.day - p.conqueredDay) / 24));
        add("Integration effort", !core && state.day - p.conqueredDay < HAPPY["integrationDays"] ? HAPPY["integration"] : 0);
        add("Colony distance", p.colony ? -Math.Min(25, distance(state, p, state.provinces[k.capital]) * 0.12) : 0);
        add("Devastation", -p.devastation * HAPPY["devastation"]);
        add("Plague", p.plague is double pg && pg != 0 ? HAPPY["plague"] : 0);
        add("Garrison", Math.Min(5, garrisonSize(p) / 300));
        add("Honour", Clamp(((k.honor ?? 50) - 50) / 8, -5, 3));
        add("Restless nobles (long peace)", -Monthly.restlessness(state, k));
        if (p.modifiers != null) foreach (var ev in p.modifiers) add(ev.name, Or(ev.happiness, 0));
        return sum;
    }
    public static double happinessTarget(World state, Province p, Kingdom k) => Clamp(happinessParts(state, p, k, null), 0, isCapital(state, p) ? 120 : 100);
    public static double garrisonSize(Province p) { double n = 0; if (p.garrison != null) foreach (var kv in p.garrison) n += Or(kv.Value, 0); return n; }
    public static double distance(World state, Province a, Province b) => Hypot(a.cx - b.cx, a.cy - b.cy);

    public static List<(string label, double v)> stabilityBreakdown(World state, Kingdom k)
    {
        var o = new List<(string, double)>();
        void add(string l, double v) { if (Math.Abs(v) >= 0.5) o.Add((l, Round(v))); }
        add("Base", STAB["base"]);
        add("Government & laws", Or(k.mods["stability"], 0));
        add("Legitimacy", (k.legitimacy - 50) * STAB["legitimacy"]);
        { var le = Houses.legitimacyEffects(k); add(string.IsNullOrEmpty(le.label) ? "Legitimacy band" : le.label, le.stability); }
        add("Average happiness", (Or(k.stats?.happiness ?? 0, 50) - 50) * STAB["happiness"]);
        add("War exhaustion", -weariness(k) * STAB["warExhaustion"]);
        add("Overextension", -overextension(state, k) * STAB["overextension"]);
        add("Size of the realm", -Math.Max(0, k.provinces.Count - STAB["sizeFree"]) * STAB["sizePerProvince"]);
        double foreign = 0;
        if (k.provinces.Count > 0) { foreach (var pid in k.provinces) { var q = state.provinces[pid]; foreign += Math.Max(1 - Culture.ownShare(q, k), q.religion != k.religion ? 1 : 0); } foreign /= k.provinces.Count; }
        add("Foreign subjects", -foreign * STAB["foreignSubjects"]);
        add("Debt", k.res["gold"] < 0 ? STAB["debt"] : 0);
        add("Famine", k.foodShortageDays > 0 ? -Math.Min(20, k.foodShortageDays / 3) : 0);
        add("Regency", k.regent != null && k.regent != 0 ? STAB["regency"] : 0);
        add("Recent reform", state.day - k.govChanged < DPY ? -15 : k.government == "commonwealth" && state.day - k.govChanged < 2 * DPY ? -8 : 0);
        return o;
    }
    public static void stabilityTick(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("stabilityTick");
        double s = 0; foreach (var (_, v) in stabilityBreakdown(state, k)) s += v;
        double target = Clamp(s, 0, 100);
        k.stability = Clamp(k.stability + (target - k.stability) * STAB["drift"], 0, 100);
        k.stabilityTarget = target;
        if (!Wars.atWar(state, k.id)) k.warExhaustion = Math.Max(0, k.warExhaustion - STAB["peaceExhaustionDecay"]);
    }
}
