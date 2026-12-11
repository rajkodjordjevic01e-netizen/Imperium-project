namespace Imperium.Sim;

/// <summary>Options for a new game (sim/newgame.js DEFAULT_SETTINGS plus the player's setup choices).</summary>
public sealed class NewGameOptions
{
    public string seed = "imperium", size = "medium", difficulty = "normal", startingResources = "normal", startingConditions = "balanced", preset = "balanced";
    public double continents = 0, numAI = 40, aggression = 1.0, speed = 1, aiBonus = 0;
    public bool fog = true, observer = false;
    /// <summary>Map generator version: 4 = map generator 2 (default), 3 = the 1.4.7 generator (parity tests).</summary>
    public int genVersion = Generator.GEN_VERSION;
    public string playerName, playerCultureGroup, playerCulture, playerReligion, playerGov, rulerName, dynastyName;
    public Flag playerFlag;
    public Dictionary<string, bool> victory;
}

/// <summary>sim/newgame.js createGame: builds the complete day-0 state. Faithful port (same random streams and order),
/// checked against 1.4.7 day-0 saves. The result is round-tripped through the save format so it is exactly what
/// loading a 1.4.7 day-0 save gives (no in-memory aliasing that a save would break).</summary>
public static partial class NewGame
{
    public const int SAVE_VERSION = 16;
    static readonly Dictionary<string, double> START_RES = new() { ["low"] = 0.5, ["normal"] = 1, ["high"] = 2 };

    public static World createGame(NewGameOptions o)
    {
        var settings = new Settings
        {
            continents = o.continents, fog = o.fog, seed = o.seed, size = o.size, numAI = Math.Max(5, Math.Min(100, ToInt32(o.numAI))), difficulty = o.difficulty, aggression = o.aggression,
            startingResources = o.startingResources, startingConditions = o.startingConditions, preset = o.preset, speed = o.speed,
            victory = new SettingsVictory { military = V(o, "military"), economic = V(o, "economic"), diplomatic = V(o, "diplomatic"), territorial = V(o, "territorial"), dynastic = V(o, "dynastic") },
            intervals = new SettingsIntervals { aiEval = null, diplomacy = 30, market = 1, events = 1 }, aiBonus = o.aiBonus, playerName = o.playerName, observer = o.observer,
        };
        void Extra(string k, object v) { if (v != null) (settings.extra ??= new())[k] = System.Text.Json.JsonSerializer.SerializeToElement(v, v.GetType(), StateJson.Options); }
        Extra("playerCultureGroup", o.playerCultureGroup); Extra("playerCulture", o.playerCulture); Extra("playerReligion", o.playerReligion); Extra("playerGov", o.playerGov);
        Extra("rulerName", o.rulerName); Extra("dynastyName", o.dynastyName); Extra("playerFlag", o.playerFlag);
        string seed = o.seed;
        var (map, geo, preset) = Generator.GenerateGeography(seed, settings.size, settings.preset, settings.continents, o.genVersion);
        var rng = new Rng("setup:" + seed);
        var state = new World
        {
            version = SAVE_VERSION, genesisOpen = true, calendar = "real365", claims = new(), incidents = new(), genVersion = o.genVersion, seed = seed, settings = settings, preset = preset,
            day = 0, nextId = 1, rngState = 0, map = map, provinces = new(), kingdoms = new(), chars = new(), armies = new(), fleets = new(), wars = new(), treaties = new(), federations = new(),
            coalitions = new(), relations = new(), market = null, history = new(), notes = new(), reports = new(), intel = new(), spyMissions = new(), colonyMissions = new(),
            stats = new WorldStats { yearly = new(), counts = new() }, events = new EventsState { active = new(), cooldown = new() }, victory = new Victory { achieved = new() },
            playerId = o.observer ? null : 0, pending = new(),
        };
        int nK = ToInt32(settings.numAI) + 1;
        int H = (int)map.h, W = (int)map.w;
        var placed = Culture.placeCultures(geo, W, H);
        foreach (var g in geo)
        {
            var t = TERRAIN[g.terrain]; string cul = placed[g.id];
            g.name = Names.placeName(rng, cul); g.culture = cul; g.cultures = NumMap.Of((cul, 1.0)); g.owner = null; g.controller = null; g.type = "wild";
            g.pop = Round(rng.Int(300, 1400) * t.housing.Value); g.buildings = new(); g.queue = new(); g.happiness = 60; g.unrest = 0; g.taxOverride = null;
            g.governor = null; g.garrison = new(); g.wallHp = 0; g.religion = null; g.special = null; g.devastation = 0; g.lastPillage = -999; g.conqueredDay = -9999;
            g.colony = false; g.camp = null; g.city = null; g.occupiedSince = null; g.recruitQueue = new(); g.siege = null; g.stats = null; g.coreOf = new();
            state.provinces.Add(g);
        }
        var P = state.provinces;
        var relSeeds = rng.Shuffle(new List<Province>(P)).Take(3).ToList();
        foreach (var p in P)
        {
            int best = 0; double bd = double.PositiveInfinity;
            for (int i = 0; i < relSeeds.Count; i++) { var s = relSeeds[i]; double d = JsMath.pow(s.cx - p.cx, 2) + JsMath.pow(s.cy - p.cy, 2); if (d < bd) { bd = d; best = i; } }
            p.religion = RELIGION_IDS[best];
        }
        Faith.placeHolySites(state, new Rng("holy:" + seed));
        state.leagues = new(); state.customFaiths = new();
        foreach (var p in P) if (rng.Chance(preset.specialChance)) p.special = rng.Pick(SPECIAL_IDS);
        // ---- capitals via farthest-point sampling over good provinces
        string[] GOOD = { "plains", "fertile", "forest", "hills", "steppe" };
        var good = P.Where(p => GOOD.Contains(p.terrain) && p.cells >= 20 && p.neighbors.Count(n => !n.sea) >= 3).ToList();
        int Lm(Province p) => (int)p.landmass;
        var goodBy = new Dictionary<int, int>(); var goodKeys = new List<int>();
        foreach (var p in good) { if (!goodBy.ContainsKey(Lm(p))) { goodBy[Lm(p)] = 0; goodKeys.Add(Lm(p)); } goodBy[Lm(p)]++; }
        var quota = new Dictionary<int, int>(); var quotaKeys = new List<int>();
        void QSet(int lm, int v) { if (!quota.ContainsKey(lm)) quotaKeys.Add(lm); quota[lm] = v; }
        {
            int want = Math.Min(nK, good.Count), given = 0; var rem = new List<(double f, int lm)>();
            foreach (var lm in goodKeys) { int c = goodBy[lm]; double exact = (double)want * c / good.Count; QSet(lm, Math.Min(c, (int)Math.Floor(exact))); given += quota[lm]; rem.Add((exact - Math.Floor(exact), lm)); }
            JsSort(rem, (x, y) => { double r = y.f - x.f; if (r == 0) r = x.lm - y.lm; return r < 0 ? -1 : r > 0 ? 1 : 0; });
            foreach (var (_, lm) in rem) { if (given >= want) break; if (quota[lm] < goodBy[lm]) { quota[lm]++; given++; } }
        }
        int QGet(int lm) => quota.TryGetValue(lm, out var v) ? v : 0;
        var firstPool = good.Where(p => QGet(Lm(p)) > 0).ToList();
        var caps = new List<Province> { rng.Pick(firstPool.Count > 0 ? firstPool : good) };
        QSet(Lm(caps[0]), QGet(Lm(caps[0])) - 1);
        while (caps.Count < nK && caps.Count < good.Count)
        {
            Province best = null; double bd = -1;
            bool anyQuota = quotaKeys.Any(k => quota[k] > 0);
            foreach (var p in good)
            {
                if (caps.Contains(p)) continue;
                if (anyQuota && !(QGet(Lm(p)) > 0)) continue;
                double d = double.PositiveInfinity; foreach (var c in caps) d = Math.Min(d, Hypot(p.cx - c.cx, p.cy - c.cy));
                double score = d * (0.85 + 0.3 * rng.Next()) * (p.terrain == "fertile" || p.river ? 1.05 : 1);
                if (score > bd) { bd = score; best = p; }
            }
            if (best == null) break;
            caps.Add(best); QSet(Lm(best), QGet(Lm(best)) - 1);
        }
        if (o.playerCultureGroup != null && !o.observer)
        {
            int j = caps.FindIndex(c => Cultures.groupOf(c.culture) == o.playerCultureGroup);
            if (j > 0) (caps[0], caps[j]) = (caps[j], caps[0]);
        }
        // 2.0 (Rajko 2026-12-10): the player may pick the culture inside the group. Start in a capital of that culture when there is one;
        // otherwise the group's start is kept and its capital takes the chosen culture. Null = 1.4.7 behaviour (no dice used either way).
        if (o.playerCulture != null && !o.observer && CULTURES.ContainsKey(o.playerCulture))
        {
            int j = caps.FindIndex(c => c.culture == o.playerCulture);
            if (j > 0) (caps[0], caps[j]) = (caps[j], caps[0]);
            else if (j < 0)
            {
                if (Cultures.groupOf(caps[0].culture) != CULTURES[o.playerCulture].group)
                { int g = caps.FindIndex(c => Cultures.groupOf(c.culture) == CULTURES[o.playerCulture].group); if (g > 0) (caps[0], caps[g]) = (caps[g], caps[0]); }
                caps[0].culture = o.playerCulture;
                if (caps[0].cultures != null) { caps[0].cultures.Clear(); caps[0].cultures[o.playerCulture] = 1; }
            }
        }
        // ---- kingdoms
        var used = new HashSet<string>(); var takenFlags = new HashSet<string>();
        var playerFlag = SanitizeFlag(o.playerFlag);
        if (playerFlag != null) takenFlags.Add(Flags.flagKey(playerFlag));
        const double hueStep = 137.508;
        int START_SIZE = settings.size == "small" ? 3 : 4;
        for (int i = 0; i < caps.Count; i++)
        {
            var cap = caps[i]; string culture = cap.culture;
            var nm = Names.kingdomName(rng, culture, used);
            string personality = rng.Pick(PERSONALITY_IDS);
            string hsl = $"hsl({(long)Round(i * hueStep % 360)}, {55 + i % 3 * 10}%, {42 + i % 4 * 6}%)";
            var k = new Kingdom
            {
                id = i, name = i == 0 && o.playerName != null ? o.playerName : nm.name, @short = nm.@short, nameFixed = i == 0 && o.playerName != null, isPlayer = i == 0 && !o.observer,
                alive = true, capital = cap.id, culture = culture, religion = i == 0 && o.playerReligion != null && RELIGION_IDS.Contains(o.playerReligion) ? o.playerReligion : cap.religion,
                government = i == 0 && o.playerGov != null && STARTING_GOVS.Contains(o.playerGov) ? o.playerGov : "feudal_monarchy", acceptedCultures = new(), piety = 0, tolerant = false, excommunicated = 0,
                personality = personality, tradition = personality, color = hsl,
                res = NumMap.Of(("food", 1500.0), ("wood", 1200.0), ("stone", 900.0), ("iron", 500.0), ("gold", 1500.0)), rp = new(), use = new(), foodRatio = 1.1, matIndex = 1, techs = new(),
                research = new KingdomsResearch { civil = null, military = null }, researchQueue = new(),
                taxLevel = 2, provinces = new(), stability = 60, legitimacy = 70, warExhaustion = 0, prestige = 0, honor = 50, threat = 0, spies = 2, spyMissions = new(),
                overlord = null, liberty = 0, dynasty = null, regent = null, modifiers = new(), mods = new(), activity = new(), aiMemory = new KingdomsAiMemory { goals = new(), lastEval = -1 },
                stats = new KingdomStats(), founded = 0, knownKingdoms = new(), marketTrades = NumMap.Of(("buy", 0.0), ("sell", 0.0)), wars = 0, battlesWon = 0, battlesLost = 0, rebelOf = null,
                autoManage = false, armyCounter = 1, foodShortageDays = 0, lastStats = null,
            };
            k.flag = i == 0 && playerFlag != null ? playerFlag : Flags.generateFlag(seed, i, takenFlags);
            if (i == 0) k.personality = "diplomat";
            state.kingdoms.Add(k);
            Claim(state, k, cap, true);
        }
        for (int round = 1; round < START_SIZE; round++)
        {
            foreach (var k in rng.Shuffle(new List<Kingdom>(state.kingdoms)))
            {
                Province best = null; double bs = double.NegativeInfinity;
                foreach (var pid in k.provinces)
                    foreach (var n in P[pid].neighbors)
                    {
                        var q = P[n.id]; if (q.owner != null || n.sea) continue;
                        double s = provinceValue(q) - Hypot(q.cx - P[k.capital].cx, q.cy - P[k.capital].cy) * 0.05 + rng.Next() * 0.5;
                        if (s > bs) { bs = s; best = q; }
                    }
                if (best != null) Claim(state, k, best, false);
            }
        }
        {
            double Sc(Kingdom k) { double a = 0; foreach (var pid in k.provinces) a += provinceValue(P[pid]); return a; }
            var sorted = state.kingdoms.Select(Sc).ToList(); JsSort(sorted, (a, b) => a < b ? -1 : a > b ? 1 : 0);
            double median = sorted.Count > 0 ? sorted[sorted.Count / 2] : 0;
            foreach (var k in state.kingdoms)
            {
                if (Sc(k) >= median * FAIR_START) continue;
                Province best = null; double bs = double.NegativeInfinity;
                foreach (var pid in k.provinces) foreach (var n in P[pid].neighbors) { var q = P[n.id]; if (q.owner == null && !n.sea && q.type != "barbarian" && provinceValue(q) > bs) { bs = provinceValue(q); best = q; } }
                if (best != null) Claim(state, k, best, false); else { var c = P[k.capital]; c.buildings["farm"] = c.buildings.Get("farm", 0) + 2; }
                k.fairStart = true;
            }
        }
        var scores = state.kingdoms.Select(k => { double s = 0; foreach (var pid in k.provinces) s += provinceValue(P[pid]); return s; }).ToList();
        double maxS = scores.Max();
        for (int i = 0; i < state.kingdoms.Count; i++)
        {
            var k = state.kingdoms[i];
            double mult = START_RES.TryGetValue(settings.startingResources ?? "", out var sr) ? sr : 1;
            double comp = settings.startingConditions == "varied" ? 1 + (rng.Next() - 0.5) * 0.6 : 1 + (maxS - scores[i]) / Math.Max(1, maxS) * 0.8;
            foreach (var r in k.res.Keys()) k.res[r] = Round(k.res[r] * mult * comp);
            k.startScore = Round(scores[i] * 10) / 10;
        }
        Fleets.buildSeaGraph(state);
        bool v21 = o.genVersion >= 4; // 2.1 (Rajko): faith per culture group, city states, no buyable free cities; the 1.4.7 generator keeps 1.4.7 rules
        if (v21) FaithMap.assign(state, new Rng("faith:" + seed), o.playerReligion);
        // ---- independent cities, barbarians, wilderness
        var unowned = P.Where(p => p.owner == null).ToList();
        rng.Shuffle(unowned);
        var capSet = new List<int>(); foreach (var k in state.kingdoms) if (!capSet.Contains(k.capital)) capSet.Add(k.capital);
        int nBarb = (int)Round(nK * 0.35 * Or(preset.barbarianDensity, 1));
        int barbs = 0;
        int MinHops(Province p) { int m = 99; foreach (var c in capSet) m = Math.Min(m, Hop(P, p.id, c, 4)); return m; }
        string[] WILD = { "mountains", "hills", "forest", "steppe", "tundra", "taiga", "desert" };
        string[] KINDS = { "raiders", "tribe", "raiders", "slavers" };
        foreach (var p in unowned)
        {
            if (barbs < nBarb && WILD.Contains(p.terrain) && MinHops(p) >= 3)
            {
                string kind = p.terrain == "steppe" || p.terrain == "desert" ? "horde" : rng.Pick(KINDS);
                p.type = "barbarian";
                var camp = new Camp { kind = kind };
                camp.name = Names.barbarianName(rng, kind); camp.level = rng.Int(1, 4); camp.army = null; camp.threat = rng.Int(0, 40); camp.raidCooldown = rng.Int(60, 240); camp.loot = NumMap.Of(("gold", 0.0));
                p.camp = camp;
                p.pop = Round(p.pop * 0.6); barbs++;
                camp.units = campUnits(camp, rng, Or(preset.startArmyMult, 1));
            }
        }
        var remaining = P.Where(p => p.owner == null && p.type == "wild").ToList();
        int nCity = v21 ? 0 : (int)Round(remaining.Count * Or(preset.independentShare, 0.35));
        foreach (var p in remaining.Take(nCity))
        {
            int level = rng.Int(1, 5);
            p.type = "independent";
            p.city = NumMap.Of(("level", (double)level), ("growth", 0.0));
            p.pop = Round((2000 + level * 1500 + rng.Int(0, 1500)) * TERRAIN[p.terrain].housing.Value);
            p.buildings = StartLevels(new (string, double)[] { ("farm", 1 + level), ("lumber_mill", 1 + (level >> 1)), ("quarry", 1 + (level >> 1)), ("houses", 1 + level), ("fortress", Math.Min(6, Math.Ceiling(level * 0.9))), ("market", level >= 3 ? 1 : 0) }, false);
            p.garrison = NumMap.Of(("militia", 60.0 * level), ("spearman", 50.0 * level), ("archer", 30.0 * level));
        }
        if (v21) CityStates.place(state, new Rng("cities:" + seed), P, state.kingdoms.Count);
        // ---- royal families, techs, starting armies
        foreach (var k in state.kingdoms)
        {
            Chars.createRoyalFamily(state, rng, k);
            if (k.id == 0 && !o.observer)
            {
                var r = state.chars[k.rulerId];
                if (o.rulerName != null) r.name = o.rulerName.Length > 40 ? o.rulerName[..40] : o.rulerName;
                if (o.dynastyName != null)
                {
                    string old = k.dynasty, nd = o.dynastyName.Length > 40 ? o.dynastyName[..40] : o.dynastyName;
                    foreach (var kv in state.chars) if (kv.Value.dynasty == old && kv.Value.kingdomId == k.id) kv.Value.dynasty = nd;
                    k.dynasty = nd;
                }
            }
            double fo = rng.Int(0, 1), mi = rng.Int(0, 1), sm = rng.Int(0, 1);
            k.techs = NumMap.Of(("agriculture", 1.0), ("forestry", fo), ("mining", mi), ("smithing", sm), ("centralization", 1.0));
            var cap = P[k.capital];
            double am = Or(preset.startArmyMult, 1);
            var units = NumMap.Of(("spearman", Round(220 * am)), ("archer", Round(120 * am)), ("militia", Round(150 * am)));
            if (cap.buildings.Get("stables", 0) != 0) units["light_cavalry"] = Round(40 * am);
            var army = new Army { id = state.nextId++, owner = k.id, name = "1st Army", units = units, loc = cap.id, path = new(), progress = 0, general = null, morale = 100, formation = "balanced", stance = "defend", task = null, supply = 1, inBattle = false, home = cap.id, created = 0 };
            state.armies[army.id] = army; k.armyCounter = 2;
            k.mods = Modifiers.computeMods(state, k);
        }
        state.houses = new();
        { var hr = new Rng("houses:" + seed); foreach (var k in state.kingdoms) { Houses.initHouses(state, hr, k); k.courtSpend = 0; } }
        foreach (var a in state.kingdoms)
            foreach (var b in state.kingdoms)
            {
                if (a.id == b.id) continue;
                var r = Relations.rel(state, a.id, b.id);
                r.alignment = (a.culture == b.culture ? 6 : 0) + (a.religion == b.religion ? 10 : -6) + rng.Int(-8, 8);
                if (bordering(state, a, b)) { r.hostility = 8 + rng.Int(0, 12); r.fear = 5; }
            }
        foreach (var k in state.kingdoms) { k.knownKingdoms = new(); foreach (var n in neighborsOf(state, k)) k.knownKingdoms[n] = true; }
        state.market = Market.initMarket(state);
        Tribes.initTribes(state, settings.size, state.kingdoms.Count);
        FreeGarrison.refillFreeGarrisons(state, true);
        foreach (var k in state.kingdoms) Economy.recomputeKingdom(state, k);
        Faith.refreshHolySites(state);
        state.rngState = new Rng("sim:" + seed).s;
        Fog.updateFogMemory(state);
        History.chronicle(state, "start", $"The age begins. {state.kingdoms.Count} realms vie for {(preset.continents > 1 ? Str(preset.continents) + " continents" : "the continent")}.", new int[0], 3);
        foreach (var k in state.kingdoms) Ranks.initRank(state, k);
        foreach (var k in state.kingdoms) History.chronicle(state, "founding", $"{k.name} is ruled by {state.chars[k.rulerId].name} of {k.dynasty} from {P[k.capital].name}.", new[] { k.id }, 1);
        state.genesisOpen = false;
        // what loading a 1.4.7 day-0 save gives
        var world = JsSave.Import(JsSave.ExportBody(state));
        return world;
    }

    static bool V(NewGameOptions o, string k) => o.victory == null || !o.victory.TryGetValue(k, out var b) || b;

    static NumMap StartLevels((string b, double L)[] o, bool isCap)
    {
        var m = new NumMap();
        foreach (var (b, L) in o) m[b] = Buildings.convertOldLevel(b, L, isCap);
        return m;
    }

    static void Claim(World state, Kingdom k, Province p, bool isCapital)
    {
        var t = TERRAIN[p.terrain];
        p.owner = k.id; p.controller = k.id; p.type = "core"; p.coreOf = new List<int> { k.id };
        p.religion = k.religion; p.culture = k.culture; p.cultures = NumMap.Of((k.culture, 1.0));
        if (isCapital)
        {
            p.pop = Round(9000 * t.housing.Value);
            p.buildings = StartLevels(new (string, double)[] { ("farm", 5), ("lumber_mill", 3), ("quarry", 2), ("iron_mine", 1), ("houses", 4), ("warehouse", 2), ("market", 1), ("barracks", 2), ("archery_range", 1), ("fortress", 2), ("palace", 1), ("temple", 1), ("university", 1), ("town_hall", 1) }, true);
            p.garrison = NumMap.Of(("spearman", 350.0), ("archer", 250.0));
            p.happiness = 75;
        }
        else
        {
            p.pop = Round(4500 * t.housing.Value);
            p.buildings = StartLevels(new (string, double)[] { ("farm", 3), ("lumber_mill", 2), ("quarry", 1), ("houses", 2), ("fortress", 1) }, false);
            p.garrison = NumMap.Of(("spearman", 140.0), ("archer", 100.0));
            p.happiness = 65;
        }
        if (p.coastal && isCapital) p.buildings["harbor"] = 1;
        k.provinces.Add(p.id);
    }

    static int Hop(List<Province> P, int a, int b, int max)
    {
        if (a == b) return 0; var f = new List<int> { a }; var seen = new HashSet<int> { a };
        for (int d = 1; d <= max; d++)
        {
            var nf = new List<int>();
            foreach (var c in f) foreach (var n in P[c].neighbors) { if (n.id == b) return d; if (seen.Add(n.id)) nf.Add(n.id); }
            f = nf;
        }
        return max + 1;
    }

    public static Flag SanitizeFlag(Flag f)
    {
        if (f == null || f.colors == null) return null;
        bool Ok(string c) => c != null && Flags.COLOR_IDS.Contains(c);
        var colors = f.colors.Take(2).ToList();
        if (colors.Count != 2 || !colors.All(Ok)) return null;
        return new Flag { colors = colors, div = Flags.DIVISION_IDS.Contains(f.div) ? f.div : "plain", sym = Flags.SYMBOL_IDS.Contains(f.sym) ? f.sym : "none", symColor = Ok(f.symColor) ? f.symColor : colors[1] };
    }
}
