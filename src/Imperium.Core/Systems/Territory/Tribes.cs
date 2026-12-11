namespace Imperium.Sim;

/// <summary>territory/tribes.js: fixed named frontier tribes (goodwill, warbands, raids, settlement).</summary>
public static partial class Tribes
{
    static readonly List<string> STEPPE = new() { "steppe", "desert", "tundra", "taiga", "hills", "mountains", "forest" };
    static TRIBES_T T => TRIBES;
    public static Tribe tribeOf(World state, int? id) => id == null || state.tribes == null ? null : state.tribes.FirstOrDefault(t => t.id == id.Value);
    public static Tribe tribeAt(World state, Province p) => p?.camp?.tribe != null ? tribeOf(state, p.camp.tribe) : null;
    public static double goodwill(Tribe t, int kid) => t.goodwill != null && t.goodwill.TryGetValue(kid, out var v) ? v : T.goodwillStart;
    public static void addGoodwill(Tribe t, int kid, double v) { t.goodwill ??= new(); t.goodwill[kid] = Clamp(goodwill(t, kid) + v, 0, 100); }
    static Province campOf(World state, Tribe t) => t.camp != null ? state.provinces[t.camp.Value] : null;

    public static double tribeCountFor(double realms) => Clamp(Round(realms / T.perRealms), T.min, T.max);
    public static void initTribes(World state, string size, double? realms = null)
    {
        double n = realms != null ? tribeCountFor(realms.Value) : (T.count.Has(size) ? T.count[size] : T.count["medium"]);
        var camps = state.provinces.Where(p => p.type == "barbarian" && p.camp != null).ToList();
        camps = camps.OrderBy(p => STEPPE.IndexOf(p.terrain)).ThenByDescending(p => p.camp.level).ThenBy(p => p.id).ToList();
        state.tribes = new List<Tribe>();
        var nameRng = new Rng("tribes:" + state.seed);
        foreach (var p in camps.Take((int)n))
        {
            if (state.day == 0) p.camp.name = Names.tribeName(nameRng, p.camp.kind);
            var t = new Tribe { id = state.tribes.Count, name = p.camp.name, kind = p.camp.kind, camp = p.id, goodwill = new(), rel = new(), hired = null, married = null, rebuildAt = null };
            p.camp.tribe = t.id; state.tribes.Add(t);
        }
        var keep = new HashSet<int>(state.tribes.Select(t => t.camp.Value));
        foreach (var p in camps) if (!keep.Contains(p.id)) { p.camp = null; p.type = "wild"; }
        foreach (var id in state.armies.Keys())
        {
            var a = state.armies[id]; if (a == null || a.owner != Armies.BARBARIAN || keep.Contains(a.home)) continue;
            int? best = null; double bd = double.PositiveInfinity;
            foreach (var pid in keep) { var q = state.provinces[pid]; var h = state.provinces[a.loc]; var d = Hypot(q.cx - h.cx, q.cy - h.cy); if (d < bd) { bd = d; best = pid; } }
            if (best == null) state.armies.Remove(id); else a.home = best.Value;
        }
        state.campTarget = 0;
    }

    public static double retinueCap(World state, Kingdom k) { double pal = Economy.lvl(state.provinces[k.capital], "palace"); return Round(Armies.armyCaps(state, k).size * (RETINUE["base"] + RETINUE["perPalace"] * pal)); }
    public static double warbandMen(World state, Kingdom k) { double n = 0; foreach (var a in state.armies.ValuesFast()) if (a.owner == k.id && a.warband != null) n += Combat.unitCount(a.units); return n; }
    public static double retinueUsed(World state, Kingdom k) => Armies.holyKnightsOf(state, k) + warbandMen(state, k);

    static Res check(World state, Kingdom k, Tribe t, double gold)
    {
        if (t == null || k == null || !k.alive) return Res.No("Invalid tribe.");
        if (gold != 0 && k.res["gold"] < gold) return Res.No($"Needs {Str(gold)} gold.");
        return Res.Ok();
    }
    public static Res giftTribe(World state, Kingdom k, Tribe t, double? goldArg = null, double iron = 0)
    {
        double gold = goldArg ?? T.giftGold;
        var c = check(state, k, t, gold); if (!c.ok) return c;
        if (iron != 0 && k.res["iron"] < iron) return Res.No($"Needs {Str(iron)} iron.");
        k.res["gold"] -= gold; if (iron != 0) k.res["iron"] -= iron;
        addGoodwill(t, k.id, (gold / T.giftGold) * T.giftGoodwill + iron * T.ironGoodwill);
        return Res.Ok($"{t.name}: goodwill {Str(Round(goodwill(t, k.id)))}.");
    }
    public static Res canHireWarband(World state, Kingdom k, Tribe t)
    {
        var c = check(state, k, t, T.hireCost); if (!c.ok) return c;
        if (campOf(state, t) == null) return Res.No("The tribe is scattered.");
        if (t.hired != null && t.hired.until > state.day) return Res.No("Already hired by someone.");
        if (goodwill(t, k.id) < 40) return Res.No("They do not trust you enough (goodwill 40).");
        double free = retinueCap(state, k) - retinueUsed(state, k);
        if (free < T.hireMen) return Res.No($"Retinue cap: {Str(Math.Max(0, free))} of {Str(retinueCap(state, k))} free (needs {Str(T.hireMen)}).");
        if (Combat.unitCount(campOf(state, t).camp.units) < T.hireMen) return Res.No("Too few warriors in camp.");
        return Res.Ok();
    }
    public sealed class HireRes : Res { public Army army; }
    public static Res hireWarband(World state, Kingdom k, Tribe t, double years = 1)
    {
        var c = canHireWarband(state, k, t); if (!c.ok) return c;
        var p = campOf(state, t); var units = new NumMap(); double tot = Combat.unitCount(p.camp.units);
        foreach (var u in p.camp.units.Keys()) { double n = Round(p.camp.units[u] * T.hireMen / tot); units[u] = n; p.camp.units[u] -= n; }
        k.res["gold"] -= T.hireCost * years;
        double until = state.day + Clamp(years, T.hireYears[0], T.hireYears[1]) * DAYS_PER_YEAR;
        int home = k.capital;
        var a = new Army { id = state.nextId++, owner = k.id, name = $"{t.name} warband", units = units, loc = home, path = new(), progress = 0, general = null, morale = 90, formation = "balanced", stance = "attack", task = null, supply = 1, home = home, created = state.day, warband = t.id, warbandUntil = until };
        state.armies[a.id] = a; t.hired = new TribeHire { by = k.id, until = until, army = a.id };
        addGoodwill(t, k.id, 5);
        History.chronicle(state, "tribe", $"{k.name} hired a warband of the {t.name}.", new[] { k.id }, 1);
        return new HireRes { ok = true, army = a };
    }
    public static Res horseTrade(World state, Kingdom k, Tribe t)
    {
        var c = check(state, k, t, T.horseTradeCost); if (!c.ok) return c;
        if (goodwill(t, k.id) < 30) return Res.No("They will not trade with you (goodwill 30).");
        k.res["gold"] -= T.horseTradeCost; k.horseTrade = state.day + 5 * DAYS_PER_YEAR; addGoodwill(t, k.id, 3);
        return Res.Ok("Light Cavalry costs 20% less for 5 years.");
    }
    public static double horseDiscount(World state, Kingdom k, string type) => type == "light_cavalry" && k.horseTrade > state.day ? 1 - T.horseDiscount : 1;
    public static Res payRaid(World state, Kingdom k, Tribe t, int target)
    {
        var c = check(state, k, t, T.raidCost); if (!c.ok) return c;
        if (campOf(state, t) == null) return Res.No("The tribe is scattered.");
        if (state.K(target) == null || !state.K(target).alive || target == k.id) return Res.No("Invalid target.");
        k.res["gold"] -= T.raidCost; t.paidRaid = new TribePaidRaid { by = k.id, target = target, until = state.day + DAYS_PER_YEAR };
        campOf(state, t).camp.threat = Math.Max(campOf(state, t).camp.threat, 90); campOf(state, t).camp.raidCooldown = 0;
        return Res.Ok($"The {t.name} will raid {state.kingdoms[target].name}.");
    }
    public static Res canMarryTribe(World state, Kingdom k, Tribe t) { if (t.married != null) return Res.No("Their chieftain's kin are already married."); return check(state, k, t, 0); }
    public static Res marryTribe(World state, Kingdom k, Tribe t)
    {
        var c = canMarryTribe(state, k, t); if (!c.ok) return c;
        t.married = new TribeMarriage { kid = k.id, day = state.day }; addGoodwill(t, k.id, T.marryGoodwill);
        History.chronicle(state, "tribe", $"A daughter of the {t.name}'s chieftain married into the court of {k.name}.", new[] { k.id }, 1);
        return Res.Ok();
    }
    public static Res canAnnexTribe(World state, Kingdom k, Tribe t)
    {
        if (t.married == null || t.married.kid != k.id || state.day - t.married.day < T.marryClaimYears * DAYS_PER_YEAR) return Res.No($"Needs a marriage with their chieftain's kin {Str(T.marryClaimYears)} years old.");
        var p = campOf(state, t); if (p == null) return Res.No("The tribe is scattered.");
        if (!p.neighbors.Any(n => state.provinces[n.id].owner == k.id)) return Res.No("Their camp must border your land.");
        return Res.Ok();
    }
    public static Res canSettleTribe(World state, Kingdom k, Tribe t, int pid)
    {
        var p = pid >= 0 && pid < state.provinces.Count ? state.provinces[pid] : null;
        if (p == null || p.owner != k.id || pid == k.capital) return Res.No("Choose one of your provinces (not the capital).");
        if (campOf(state, t) == null) return Res.No("The tribe is scattered.");
        if (goodwill(t, k.id) < 50) return Res.No("They need goodwill 50 to settle.");
        if (!p.neighbors.Any(n => !n.sea && state.provinces[n.id].owner != k.id)) return Res.No("Must be a frontier province.");
        if (Treaties.overlordOf(state, k.id) != null) return Res.No("A vassal cannot settle tribes.");
        return Res.Ok();
    }
    public sealed class SettleRes : Res { public Kingdom vassal; }
    public static Res settleTribe(World state, Kingdom k, Tribe t, int pid, Rng rng)
    {
        var c = canSettleTribe(state, k, t, pid); if (!c.ok) return c;
        var camp = campOf(state, t);
        var V = Rebellion.newKingdom(state, rng, new Rebellion.NewKingdomOpts { culture = "tarkhai", religion = k.religion, provinces = new() { pid }, name = $"Tribal March of the {System.Text.RegularExpressions.Regex.Replace(t.name, "^The ", "")}", personality = "defender", parent = null, leaderFrom = k.id });
        V.tribal = true; V.government = "tribal";
        {
            var p = state.provinces[pid]; var sh = p.cultures ?? NumMap.Of((p.culture, 1.0));
            foreach (var cc in sh.Keys()) sh[cc] *= 0.7; sh["tarkhai"] = sh["tarkhai"] + 0.3; p.cultures = sh;
        }
        Treaties.addTreaty(state, "vassal", k.id, V.id, null, new TreatiesData { rate = 0, since = state.day }); V.overlord = k.id; Subjects.setVassalType(state, k, V.id, "march");
        var g = state.provinces[pid].garrison; foreach (var u in camp.camp.units) g[u.Key] = g[u.Key] + u.Value;
        camp.camp = null; camp.type = "wild"; t.camp = null; t.settled = V.id;
        History.chronicle(state, "tribe", $"{k.name} settled the {t.name} at {state.provinces[pid].name} as a Tribal March.", new[] { k.id, V.id }, 3);
        return new SettleRes { ok = true, vassal = V };
    }
    public static Res annexTribe(World state, Kingdom k, Tribe t)
    {
        var c = canAnnexTribe(state, k, t); if (!c.ok) return c;
        var p = campOf(state, t);
        var units = p.camp.units;
        var g = state.provinces[k.capital].garrison; foreach (var u in units) g[u.Key] = g[u.Key] + Round(u.Value * 0.5);
        p.camp = null; p.type = "wild"; t.camp = null; t.settled = k.id;
        History.chronicle(state, "tribe", $"The {t.name} joined {k.name} through marriage.", new[] { k.id }, 2);
        return Res.Ok();
    }

    public static void tribesMonthly(World state, Rng rng)
    {
        var tribes = (state.tribes ?? new List<Tribe>()).Where(t => t.settled == null).ToList();
        foreach (var t in tribes)
        {
            if (t.goodwill != null) foreach (var kid in t.goodwill.Keys())
            {
                double g = t.goodwill[kid]; t.goodwill[kid] = g + Math.Sign(T.goodwillStart - g) * Math.Min(0.5, Math.Abs(T.goodwillStart - g));
                var K = state.K(kid); if (K == null || !K.alive) t.goodwill.Remove(kid);
            }
            if (t.hired != null && t.hired.until <= state.day)
            {
                var a = state.armies[t.hired.army];
                if (a != null) { var p = campOf(state, t); if (p != null) foreach (var u in a.units) p.camp.units[u.Key] = p.camp.units[u.Key] + u.Value; state.armies.Remove(a.id); }
                t.hired = null;
            }
            if (t.camp == null && t.rebuildAt != null && state.day >= t.rebuildAt.Value) rebuild(state, t, rng);
        }
        for (int i = 0; i < tribes.Count; i++) for (int j = i + 1; j < tribes.Count; j++)
        {
            var a = tribes[i]; var b = tribes[j];
            double r = Clamp(a.rel[b.id] + rng.Int(-4, 4), -100, 100); a.rel[b.id] = b.rel[a.id] = r;
            if (r < -50) foreach (var t in new[] { a, b }) { var p = campOf(state, t); if (p != null) foreach (var u in p.camp.units.Keys()) p.camp.units[u] = Round(p.camp.units[u] * 0.98); }
        }
    }
    static void rebuild(World state, Tribe t, Rng rng)
    {
        var wild = state.provinces.Where(p => p.type == "wild" && p.owner == null && p.camp == null && !p.neighbors.Any(n => state.provinces[n.id].owner != null)).ToList();
        if (wild.Count == 0) { t.rebuildAt = state.day + T.rebuildDays; return; }
        wild = wild.OrderBy(p => STEPPE.IndexOf(p.terrain)).ToList();
        var pp = wild[Math.Min(wild.Count - 1, rng.Int(0, Math.Min(5, wild.Count - 1)))];
        pp.type = "barbarian"; pp.camp = new Camp { kind = t.kind, name = t.name, level = 1, threat = 0, raidCooldown = 180, loot = NumMap.Of(("gold", 0.0)), tribe = t.id };
        pp.camp.units = NewGame.campUnits(pp.camp, rng, 0.5);
        t.camp = pp.id; t.rebuildAt = null;
        History.chronicle(state, "tribe", $"The {t.name} raised a new camp at {pp.name}.", new int[0], 1);
    }
    public static void scatterTribe(World state, Province p, int? by)
    {
        var t = tribeAt(state, p); if (t == null) return;
        t.camp = null; t.rebuildAt = state.day + T.rebuildDays;
        if (by != null && by >= 0) { t.goodwill ??= new(); t.goodwill[by.Value] = 0; }
    }
    public static bool raidAllowed(World state, Province p, int kid)
    {
        var t = tribeAt(state, p); if (t == null) return true;
        if (t.paidRaid != null && t.paidRaid.until > state.day) return kid == t.paidRaid.target;
        return goodwill(t, kid) <= T.noRaidAbove && t.hired?.by != kid && t.married?.kid != kid;
    }
    public static void paidRaidLanded(World state, Province p, Rng rng)
    {
        var t = tribeAt(state, p); if (t?.paidRaid == null) return;
        int by = t.paidRaid.by, target = t.paidRaid.target; t.paidRaid = null;
        var V = state.K(target);
        if (V != null && V.alive && rng.Chance(0.3 + 0.05 * Or(V.mods?.Get("spyDef", 0) ?? 0, 0)))
        {
            CasusBelli.addClaim(state, target, by, "retribution", null, "paid tribes to raid us");
            if (state.genVersion >= 4) { CasusBelli.addIncident(state, target, by); History.bump(state, "friction.raids"); } // 2.2 Border Friction
            if (V.isPlayer) History.notify(state, $"Your spies learned that {state.kingdoms[by].name} paid the {t.name} to raid you.", "warning", "spy");
        }
    }
}
