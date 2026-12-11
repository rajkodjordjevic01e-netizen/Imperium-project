namespace Imperium.Sim;

/// <summary>military/armies.js: recruitment, army management, pathfinding and movement, battles on contact,
/// sieges, occupation, pillage, supply and generals. (Manual-battle prompt helpers come with the Godot front end.)</summary>
public static partial class Armies
{
    public const int BARBARIAN = -1;
    public const int MAX_REPORTS = 200;

    // ---------------- recruitment
    public static IdMap<double> drawPlan(World state, Kingdom k, Province p, string type, double need, List<int> from = null)
    {
        var ids = (from != null && from.Count > 0 ? from : new List<int> { p.id }).Where(id => id >= 0 && id < state.provinces.Count && state.provinces[id].owner == k.id && state.provinces[id].controller == k.id).ToList();
        var pools = ids.Select(id => (id, n: Strata.recruitPool(state.provinces[id], type))).Where(x => x.n > 0).ToList();
        double total = 0; foreach (var x in pools) total += x.n;
        if (total < need) return null;
        var plan = new IdMap<double>(); double left = need;
        for (int i = 0; i < pools.Count; i++)
        {
            var (id, n) = pools[i];
            double take = i == pools.Count - 1 ? left : Js.Min(n, left, Round(need * n / total));
            if (take > 0) { plan[id] = take; left -= take; }
        }
        foreach (var (id, n) in pools) { if (left <= 0) break; double more = Math.Min(left, n - Or(plan[id], 0)); if (more > 0) { plan[id] = Or(plan[id], 0) + more; left -= more; } }
        return left > 0 ? null : plan;
    }
    public static double drawPool(World state, Kingdom k, Province p, string type, List<int> from = null)
    {
        double a = 0;
        foreach (var id in from != null && from.Count > 0 ? from : new List<int> { p.id })
        {
            var q = id >= 0 && id < state.provinces.Count ? state.provinces[id] : null;
            a += q != null && q.owner == k.id && q.controller == k.id ? Strata.recruitPool(q, type) : 0;
        }
        return a;
    }
    public sealed class RecruitCheck : Res { public NumMap cost; public double days, popNeed; public IdMap<double> plan; }
    public static RecruitCheck canRecruit(World state, Kingdom k, Province p, string type, double count, List<int> from = null)
    {
        var d = type != null ? UNITS[type] : null; if (d == null || d.noRecruit) return new RecruitCheck { reason = "This unit cannot be recruited." };
        count = Math.Floor(count);
        var cg = p.direct && p.id != k.capital && k.government != null ? CROWN.govs[k.government] : null;
        double crownCut = Or(cg?.levyCost ?? 0, 0) + (cg?.lightCavCost is double lc && lc != 0 && (type == "light_cavalry" || type == "light_cav") ? lc : 0);
        var cost = scaleRes(d.cost, count * Math.Max(0.5, 1 + Or(k.mods.Get("recruitCost", 0), 0) + crownCut) * Tribes.horseDiscount(state, k, type));
        if (cost["gold"] != 0 && !double.IsNaN(cost["gold"])) cost["gold"] *= Coin.priceLevel(k);
        Milestones.adjustCost(k, cost, false);
        RecruitCheck r(string reason) => new() { ok = false, reason = reason, cost = cost };
        if (count <= 0) return r("Choose how many to recruit.");
        if (p.owner != k.id || p.controller != k.id) return r("You must control this province.");
        if (d.req?.b != null) foreach (var kv in d.req.b) if (Economy.lvl(p, kv.Key) < kv.Value) return r($"Requires {BUILDINGS[kv.Key].name} level {Str(kv.Value)} in this province.");
        if (d.req?.t != null) foreach (var kv in d.req.t) if (Or(k.techs[kv.Key], 0) < kv.Value) return r($"Requires technology {kv.Key.Replace('_', ' ')} {Str(kv.Value)}.");
        var bld = Units.trainBuildingOf(type);
        double capacity = trainingCapacity(p, bld);
        double inQueue = 0; foreach (var q in p.recruitQueue) if (Units.trainBuildingOf(q.type) == bld) inQueue += q.count;
        if (inQueue + count > capacity) return r($"{BUILDINGS[bld].name} can train {Str(capacity)} at once ({Str(capacity - inQueue)} free).");
        if (d.holy)
        {
            double cap = holyKnightCap(state, k), used = holyKnightsOf(state, k);
            if (used + count > cap) return r($"Your Temples support {Str(cap)} Holy Order Knights (80 per Temple level); {Str(Math.Max(0, cap - used))} free.");
            double rc = Tribes.retinueCap(state, k), ru = Tribes.retinueUsed(state, k);
            if (ru + count > rc) return r($"Retinue cap: {Str(Math.Max(0, rc - ru))} of {Str(rc)} free (Holy Order Knights and warbands share 40% of the army cap, +5% per Palace level).");
            if (Or(k.piety, 0) < (d.pietyCost ?? double.NaN) * count) return r($"Needs {Str((d.pietyCost ?? double.NaN) * count)} piety (you have {Str(Math.Floor(Or(k.piety, 0)))}).");
        }
        if (d.gunpowder)
        {
            double cap = gunpowderCap(state, k), used = gunpowderUsed(state, k);
            if (used + Units.gunpowderSlots(type, count) > cap) return r($"Your Arsenals support {Str(cap)} gunpowder troops (2 cannon count as 300); {Str(Math.Max(0, cap - used))} free.");
        }
        double popNeed = count * d.pop;
        double pool = drawPool(state, k, p, type, from);
        if (popNeed > pool) return r(Strata.isNobleUnit(type) ? $"Recruited only from the nobility: {Str(pool)} nobles available in the chosen provinces (needs {Str(popNeed)})." : $"Not enough peasants (needs {Str(popNeed)}, {Str(pool)} available after keeping {Str(STRATA.keepPeasants)} villagers).");
        if (k.res["gold"] < 0) return r("The treasury is in debt: recruitment is suspended.");
        if (p.happiness < 10 && p.unrest > 50) return r("The province is in open rebellion.");
        if (!hasRes(k.res, cost)) return r("Not enough resources.");
        var plan = drawPlan(state, k, p, type, popNeed, from); if (plan == null) return r("The chosen provinces cannot spare enough men.");
        return new RecruitCheck { ok = true, cost = cost, days = trainDays(state, k, p, type), popNeed = popNeed, plan = plan };
    }
    public static double holyKnightCap(World state, Kingdom k) { double n = 0; foreach (var pid in k.provinces) n += Economy.lvl(state.provinces[pid], "temple"); return n * 80; }
    public static double holyKnightsOf(World state, Kingdom k)
    {
        double n = 0;
        foreach (var a in byOwner(state, k.id)) n += Or(a.units["holy_knight"], 0);
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; n += Or(p.garrison["holy_knight"], 0); foreach (var q in p.recruitQueue) if (q.type == "holy_knight") n += q.count; }
        return n;
    }
    public static double gunpowderCap(World state, Kingdom k) { double n = 0; foreach (var pid in k.provinces) n += Economy.lvl(state.provinces[pid], "arsenal"); return n * ARSENAL["slotsPerLevel"]; }
    public static double gunpowderUsed(World state, Kingdom k)
    {
        double n = 0;
        foreach (var a in byOwner(state, k.id)) foreach (var kv in a.units) n += Units.gunpowderSlots(kv.Key, kv.Value);
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid];
            var paid = FreeGarrison.paidGarrison(k, p);
            foreach (var kv in paid) n += Units.gunpowderSlots(kv.Key, kv.Value);
            foreach (var q in p.recruitQueue) n += Units.gunpowderSlots(q.type, q.count);
        }
        return n;
    }
    public static double arsenalUpkeepCut(World state, Kingdom k)
    {
        double L = 0;
        foreach (var pid in k.provinces) L = Math.Max(L, Economy.lvl(state.provinces[pid], "arsenal"));
        return Math.Min(ARSENAL["upkeepCutMax"], L * ARSENAL["upkeepCut"]);
    }
    public static double trainingCapacity(Province p, string bld) { double L = Economy.effLvl(p, bld); return L != 0 ? Round(100 * L * (1 + L * 0.1)) : 0; }
    public static double trainDays(World state, Kingdom k, Province p, string type)
    {
        var d = UNITS[type]; double L = Economy.effLvl(p, Units.trainBuildingOf(type));
        return Math.Max(1, Round(d.days * (1 - L * 0.02) * (1 - Economy.lvl(p, "training_grounds") * 0.05) * Math.Max(0.4, 1 + Or(k.mods.Get("trainTime", 0), 0))));
    }
    public static RecruitCheck recruit(World state, Kingdom k, Province p, string type, double count, string dest = "army", List<int> from = null)
    {
        var c = canRecruit(state, k, p, type, count, from); if (!c.ok) return c;
        payRes(k.res, c.cost);
        if (UNITS[type].pietyCost is double pc && pc != 0) k.piety -= pc * Math.Floor(count);
        foreach (var kv in c.plan)
        {
            var q = state.provinces[kv.Key]; double n = kv.Value; q.pop -= n; if (Strata.isNobleUnit(type)) q.nobles = Strata.nobles(q) - n;
            q.happiness = Math.Max(0, q.happiness - Math.Min(5, n / Math.Max(1, q.pop) * 100 * 0.3));
        }
        p.recruitQueue.Add(new ProvincesRecruitQueue { type = type, count = Math.Floor(count), left = c.days, days = c.days, dest = dest, cost = c.cost, pop = c.popNeed, from = c.plan });
        return c;
    }
    public static Res cancelRecruit(World state, Kingdom k, Province p, int i)
    {
        if (i < 0 || i >= p.recruitQueue.Count) return new Res { ok = false };
        var q = p.recruitQueue[i];
        addRes(k.res, q.cost, 0.75);
        if (UNITS[q.type].pietyCost is double pc && pc != 0) k.piety = Or(k.piety, 0) + pc * q.count * 0.75;
        var from = q.from ?? new IdMap<double> { [p.id] = q.pop };
        foreach (var kv in from) { var o = kv.Key >= 0 && kv.Key < state.provinces.Count ? state.provinces[kv.Key] : null; if (o == null) continue; o.pop += kv.Value; if (Strata.isNobleUnit(q.type)) o.nobles = Strata.nobles(o) + kv.Value; }
        p.recruitQueue.RemoveAt(i); return Res.Ok();
    }
    public static void recruitmentTick(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("recruitmentTick");
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid]; if (p.recruitQueue.Count == 0 || p.controller != k.id) continue;
            var seen = new HashSet<string>();
            foreach (var q in p.recruitQueue.ToList())
            {
                var cls = UNITS[q.type].cls; if (seen.Contains(cls)) continue; seen.Add(cls);
                q.left--;
                if (q.left <= 0)
                {
                    p.recruitQueue.RemoveAt(p.recruitQueue.IndexOf(q));
                    if (q.dest == "garrison") p.garrison[q.type] = Or(p.garrison[q.type], 0) + q.count;
                    else if (Reinforce.targetOfDest(q.dest) != null) Reinforce.muster(state, k, p, q);
                    else
                    {
                        var cap = armyCaps(state, k);
                        Army a = null;
                        foreach (var x in state.armies.Values()) if (x.owner == k.id && x.fed == null && x.warband == null && x.loc == p.id && x.path.Count == 0 && x.task == null && !(x.siegeOf is int sg && sg != 0) && Combat.unitCount(x.units) < cap.size) { a = x; break; }
                        if (a == null && fieldArmiesOf(state, k.id).Count < cap.count) a = createArmy(state, k, p.id, new NumMap());
                        double fit = a != null ? Math.Min(q.count, cap.size - Combat.unitCount(a.units)) : 0;
                        if (fit > 0)
                        {
                            a.units[q.type] = Or(a.units[q.type], 0) + fit;
                            a.morale = Math.Min(a.morale, 100) + Economy.lvl(p, "training_grounds") * 2 * fit / Math.Max(1, Combat.unitCount(a.units));
                        }
                        if (q.count > fit) p.garrison[q.type] = Or(p.garrison[q.type], 0) + q.count - fit;
                    }
                }
            }
        }
    }

    // ---------------- army management
    public static class ARMY_CAPS { public const double baseSize = 5000, perPalace = 1000, baseCount = 2, academyPer = 2; }
    public struct Caps { public double size, count; }
    public static Caps armyCaps(World state, Kingdom k)
    {
        var cap = k.capital >= 0 && k.capital < state.provinces.Count ? state.provinces[k.capital] : null;
        double pal = Or(cap?.buildings?["palace"] ?? 0, 0), aca = Or(cap?.buildings?["academy"] ?? 0, 0);
        return new Caps { size = ARMY_CAPS.baseSize + ARMY_CAPS.perPalace * pal, count = ARMY_CAPS.baseCount + Math.Floor(aca / ARMY_CAPS.academyPer) };
    }
    // 2.0.1: the Federation Army is a separate body from its leader's own armies. It has its own cap (vault level), is paid by
    // the vault, and never mixes with the leader's troops (no merges, recruits, garrison transfers or prisoners in or out).
    public static bool isFedArmy(Army a) => a?.fed != null;
    public static Federation fedOfArmy(World state, Army a) { if (a?.fed is not int f) return null; foreach (var x in state.federations) if (x.id == f) return x; return null; }
    /// <summary>The size cap of this army: the federation's cap for the Federation Army, otherwise its owner's Palace cap.</summary>
    public static double sizeCapOf(World state, Army a)
    {
        if (a.fed != null) { var f = fedOfArmy(state, a); return f != null ? Subjects.fedArmyCap(f) : 0; }
        var k = state.K(a.owner); return k != null ? armyCaps(state, k).size : double.PositiveInfinity;
    }
    public static Army createArmy(World state, Kingdom k, int loc, NumMap units, string name = null)
    {
        string nm = !string.IsNullOrEmpty(name) ? name : $"{ordinal(k.armyCounter++)} Army";
        var a = new Army { id = state.nextId++, owner = k.id, name = nm, units = units.Clone(), loc = loc, path = new List<int>(), progress = 0, general = null, morale = 100 + Or(k.mods.Get("morale", 0), 0), formation = "balanced", stance = "defend", task = null, supply = 1, home = loc, created = state.day };
        state.armies[a.id] = a; return a;
    }
    static string ordinal(double n) => Str(n) + (n % 10 == 1 && n % 100 != 11 ? "st" : n % 10 == 2 && n % 100 != 12 ? "nd" : n % 10 == 3 && n % 100 != 13 ? "rd" : "th");
    public static List<Army> fieldArmiesOf(World state, int kid) { var o = new List<Army>(); foreach (var a in byOwner(state, kid)) if (a.fed == null && a.warband == null && !Reinforce.isColumn(a)) o.Add(a); return o; }
    // ---------------------------------------------------------------- armies by owner (2.0 index)
    public static int OwnerVersion;
    public sealed class OwnerIndex { public IdMap<Army> src; public int ver, ownerVer; public Dictionary<int, List<Army>> by = new(); }
    static readonly List<Army> NONE = new();
    /// <summary>The armies of one owner in state.armies order. Rebuilt when an army is added, removed or changes owner. Read only.</summary>
    public static List<Army> byOwner(World state, int kid)
    {
        var x = state._armyIdx;
        if (x == null || !ReferenceEquals(x.src, state.armies) || x.ver != state.armies.Version || x.ownerVer != OwnerVersion)
        {
            x = state._armyIdx = new OwnerIndex { src = state.armies, ver = state.armies.Version, ownerVer = OwnerVersion };
            foreach (var a in state.armies.ValuesFast()) { if (!x.by.TryGetValue(a.owner, out var l)) x.by[a.owner] = l = new List<Army>(); l.Add(a); }
        }
        return x.by.TryGetValue(kid, out var r) ? r : NONE;
    }
    public static List<Army> armiesOf(World state, int kid) => new List<Army>(byOwner(state, kid));
    public static List<Army> armiesAt(World state, int pid) { var o = new List<Army>(); foreach (var a in state.armies.ValuesFast()) if (a.loc == pid && a.embarked == null) o.Add(a); return o; }
    public static Res mergeArmies(World state, Army into, Army from)
    {
        if (into.owner != from.owner || into.loc != from.loc || into == from) return Res.No("Armies must be in the same province.");
        double n1 = Combat.unitCount(into.units), n2 = Combat.unitCount(from.units);
        if (into.fed != from.fed) return Res.No("The Federation Army and the realm's own armies cannot be merged.");
        if (into.owner >= 0)
        {
            double cap = sizeCapOf(state, into);
            if (n1 + n2 > cap) return Res.No(into.fed != null ? $"The Federation Army can hold at most {Str(cap)} men (vault level raises this)." : $"An army can hold at most {Str(cap)} men (Palace raises this).");
        }
        foreach (var kv in from.units) into.units[kv.Key] = Or(into.units[kv.Key], 0) + kv.Value;
        into.morale = (into.morale * n1 + from.morale * n2) / Math.Max(1, n1 + n2);
        if (into.general == null && from.general != null) { into.general = from.general; setGeneralPost(state, from.general.Value, into.id); }
        else if (from.general != null) releaseGeneral(state, from);
        state.armies.Remove(from.id);
        return Res.Ok();
    }
    public sealed class SplitRes : Res { public Army army; }
    public static SplitRes splitArmy(World state, Army a, NumMap units, string name = null)
    {
        foreach (var kv in units) if (Or(a.units[kv.Key], 0) < kv.Value) return new SplitRes { reason = "Not enough troops." };
        if (Combat.unitCount(units) <= 0) return new SplitRes { reason = "Select troops to split off." };
        if (a.fed != null) return new SplitRes { reason = "The Federation Army cannot be split; it belongs to the federation." };
        var k = state.K(a.owner);
        if (k != null && fieldArmiesOf(state, k.id).Count >= armyCaps(state, k).count) return new SplitRes { reason = $"You can field at most {Str(armyCaps(state, k).count)} armies (War Academy raises this)." };
        foreach (var kv in units) a.units[kv.Key] -= kv.Value;
        Camps.lowerPeak(a);
        var b = createArmy(state, k, a.loc, units, name);
        b.morale = a.morale; b.supply = a.supply;
        if (Combat.unitCount(a.units) == 0) disband(state, a);
        return new SplitRes { ok = true, army = b };
    }
    public static void disband(World state, Army a, bool toPop = true)
    {
        if (toPop)
        {
            var p = state.provinces[a.loc];
            if (p.owner == a.owner) foreach (var kv in a.units)
                {
                    double back = kv.Value * UNITS[kv.Key].pop;
                    p.pop += back;
                    if (Strata.isNobleUnit(kv.Key)) p.nobles = Strata.nobles(p) + back;
                }
        }
        releaseGeneral(state, a);
        state.armies.Remove(a.id);
    }
    public static Res dismissUnits(World state, Army a, NumMap units)
    {
        foreach (var kv in units) if (Or(a.units[kv.Key], 0) < kv.Value) return Res.No("Not enough troops.");
        var p = state.provinces[a.loc];
        foreach (var kv in units)
        {
            if (kv.Value == 0 || double.IsNaN(kv.Value)) continue;
            a.units[kv.Key] -= kv.Value;
            if (p.owner == a.owner) { double back = kv.Value * UNITS[kv.Key].pop; p.pop += back; if (Strata.isNobleUnit(kv.Key)) p.nobles = Strata.nobles(p) + back; }
        }
        Camps.lowerPeak(a);
        if (Combat.unitCount(a.units) == 0) disband(state, a, false);
        return Res.Ok();
    }
    public static Res toGarrison(World state, Army a, NumMap units)
    {
        var p = state.provinces[a.loc];
        if (a.fed != null) return Res.No("Federation troops cannot join a realm garrison.");
        if (p.owner != a.owner || p.controller != a.owner) return Res.No("Can only garrison your own controlled province.");
        double cap = Units.fortressStats(Economy.lvl(p, "fortress")).garrisonCap;
        double n = Combat.unitCount(units); double room = cap - Economy.garrisonSize(p);
        if (n > room) return Res.No($"The fortress has room for {Str(room)} more men.");
        foreach (var kv in units) if (Or(a.units[kv.Key], 0) < kv.Value) return Res.No("Not enough troops.");
        foreach (var kv in units) { a.units[kv.Key] -= kv.Value; p.garrison[kv.Key] = Or(p.garrison[kv.Key], 0) + kv.Value; }
        Camps.lowerPeak(a);
        if (Combat.unitCount(a.units) == 0) { releaseGeneral(state, a); state.armies.Remove(a.id); }
        return Res.Ok();
    }
    public static SplitRes fromGarrison(World state, Kingdom k, Province p, NumMap units)
    {
        foreach (var kv in units) if (Or(p.garrison[kv.Key], 0) < kv.Value) return new SplitRes { reason = "Not enough troops in the garrison." };
        if (p.siege != null) return new SplitRes { reason = "The garrison cannot leave during a siege." };
        var cap = armyCaps(state, k);
        Army a = null; foreach (var x in state.armies.Values()) if (x.owner == k.id && x.fed == null && x.warband == null && x.loc == p.id && x.path.Count == 0) { a = x; break; }
        if (a == null && fieldArmiesOf(state, k.id).Count >= cap.count) return new SplitRes { reason = $"You can field at most {Str(cap.count)} armies (War Academy raises this)." };
        if (a != null && Combat.unitCount(a.units) + Combat.unitCount(units) > cap.size) return new SplitRes { reason = $"An army can hold at most {Str(cap.size)} men (Palace raises this)." };
        a ??= createArmy(state, k, p.id, new NumMap());
        foreach (var kv in units) { p.garrison[kv.Key] -= kv.Value; a.units[kv.Key] = Or(a.units[kv.Key], 0) + kv.Value; }
        return new SplitRes { ok = true, army = a };
    }
    public static void setGeneralPost(World state, int cid, int armyId) { var c = state.chars[cid]; if (c != null) c.post = new Post { type = "general", army = armyId }; }
    public static Res assignGeneral(World state, Army a, int cid)
    {
        var c = state.chars[cid];
        if (c == null || !c.alive || c.kingdomId != a.owner) return Res.No("Invalid character.");
        if (c.post != null && c.post.type != "ruler") return Res.No($"{c.name} already holds a post.");
        if (!Chars.mayCommand(state, c, state.K(a.owner))) return Res.No($"By law, women of {state.K(a.owner)?.name ?? "this realm"} may not command armies.");
        releaseGeneral(state, a);
        a.general = cid; if (c.post?.type != "ruler") c.post = new Post { type = "general", army = a.id };
        return Res.Ok();
    }
    public static void releaseGeneral(World state, Army a)
    {
        if (a.general == null) return; var c = state.chars[a.general.Value]; if (c != null && c.post?.type == "general") c.post = null; a.general = null;
    }
    // ---------------- 2.0.1 over-cap attrition (Rajko): when the caps drop (a Palace or War Academy level is lost), armies
    // that no longer fit lose soldiers every day until they do (15% of the excess a day, at least 1% of the men or 50; about 30 days at most). Random unit types, weighted by count; never the general
    // or his bodyguard. Too many field armies: the smallest extra ones melt away; when one is empty its general goes home.
    public static class OVERCAP { public const double excessShare = 0.15, extraArmyShare = 0.2, menShare = 0.01, minDaily = 50, chunk = 10, landedShare = 0.5, landedDays = 7; } // fits within ~30 days
    public static void overCapAttrition(World state, Rng rng)
    {
        foreach (var k in state.kingdoms)
        {
            if (k == null || !k.alive) continue;
            if (k.confederationGraceUntil is double g && state.day < g) continue; // 2.1: 90 days to sort out a confederation's armies
            var field = fieldArmiesOf(state, k.id); if (field.Count == 0) continue;
            var caps = armyCaps(state, k);
            HashSet<int> extra = null;
            if (field.Count > caps.count)
            {   // 2.0.6 (Rajko): the newest armies beyond the count cap melt away and are fully disbanded within ~30 days (20%/day)
                var order = new List<Army>(field);
                order.Sort((x, y) => x.id.CompareTo(y.id));
                extra = new HashSet<int>(); for (int i = (int)caps.count; i < order.Count; i++) extra.Add(order[i].id);
            }
            bool notified = false;
            foreach (var a in field)
            {
                bool over = extra != null && extra.Contains(a.id);
                if (!over) { a.overCapLanded = null; a.overCapAtSea = null; }
                // 2.1.1 (Rajko): an over-cap army at sea is spared until it lands, then it is gone within a week (50% a day)
                if (a.embarked != null) { if (over) a.overCapAtSea = true; continue; }
                bool landed = over && a.overCapAtSea == true;
                if (landed) a.overCapLanded ??= state.day;
                double men = soldiersOf(a), loss = 0;
                if (over) loss = men;
                else if (men > caps.size) loss = men - caps.size;
                if (over && men <= 0) { releaseGeneral(state, a); state.armies.Remove(a.id); History.bump(state, "overcap.disbanded"); continue; } // 2.2.5: a general with no soldiers left is not an army
                if (loss <= 0) continue;
                double take = Math.Min(loss, Math.Max(OVERCAP.minDaily, Math.Ceiling(Math.Max(men * OVERCAP.menShare, loss * (landed ? OVERCAP.landedShare : over ? OVERCAP.extraArmyShare : OVERCAP.excessShare)))));
                if (landed && state.day - a.overCapLanded.Value >= OVERCAP.landedDays - 1) take = loss;
                attrite(a, take, rng);
                History.bump(state, over ? "overcap.extraMen" : "overcap.sizeMen", take); // journal only
                if (k.isPlayer && !notified && isMonthStart(state.day))
                {
                    notified = true;
                    History.notify(state, over ? $"{a.name} is melting away: the realm can field only {Str(caps.count)} armies. Merge or disband to stop the losses."
                        : $"{a.name} is losing men: it is over the army size cap of {Str(caps.size)}.", "bad", "military");
                }
                if (soldiersOf(a) <= 0) { releaseGeneral(state, a); state.armies.Remove(a.id); History.bump(state, "overcap.disbanded"); }
            }
        }
    }
    /// <summary>Soldiers of an army that attrition can take (everyone but the general's bodyguard).</summary>
    public static double soldiersOf(Army a) { double n = 0; foreach (var kv in a.units) if (kv.Key != "bodyguard" && kv.Value > 0) n += kv.Value; return n; }
    static void attrite(Army a, double take, Rng rng)
    {
        while (take > 0)
        {
            double total = soldiersOf(a); if (total <= 0) return;
            double r = rng.Next() * total; string pick = null;
            foreach (var kv in a.units) { if (kv.Key == "bodyguard" || kv.Value <= 0) continue; pick = kv.Key; r -= kv.Value; if (r < 0) break; }
            if (pick == null) return;
            double n = Math.Min(Math.Min(take, OVERCAP.chunk), a.units[pick]);
            a.units[pick] = a.units[pick] - n; if (a.units[pick] <= 0) a.units.Remove(pick);
            take -= n;
        }
        Camps.lowerPeak(a);
    }
    public static double armySpeed(World state, Army a)
    {
        double s = double.PositiveInfinity; foreach (var kv in a.units) if (kv.Value > 0) s = Math.Min(s, UNITS[kv.Key].speed);
        if (double.IsPositiveInfinity(s)) s = 3;
        var k = state.K(a.owner);
        return s * (1 + Or(k?.mods.Get("speed", 0) ?? 0, 0)) * (0.6 + 0.4 * a.supply) * Seasons.moveSeason(state, state.provinces[a.loc]);
    }

    // ---------------- pathfinding
    public static bool canEnter(World state, int kid, Province p)
    {
        if (kid == BARBARIAN) return true;
        if (p.owner == null) return p.cityState == null || !Influence.barred(state, kid, p); // 2.2: a loyal city state bars the losing protector
        if (p.owner == kid || p.controller == kid) return true;
        int o = p.owner.Value;
        if (Wars.isAtWar(state, kid, o)) return true;
        if (Treaties.alliesOf(state, kid).Contains(o)) return true;
        if (Treaties.findTreaty(state, "military_access", kid, o) != null) return true;
        if (Treaties.overlordOf(state, kid) == o || Treaties.overlordOf(state, o) == kid) return true;
        return false;
    }
    /// <summary>Binary heap of (dist, id) pairs, identical in pop order to the JS heap (ties resolved the same way).</summary>
    sealed class Heap
    {
        readonly List<(double d, int i)> h = new();
        public int Count => h.Count;
        public void Push(double d, int i)
        {
            h.Add((d, i)); int k = h.Count - 1;
            while (k > 0) { int pp = (k - 1) >> 1; if (h[pp].d <= h[k].d) break; (h[pp], h[k]) = (h[k], h[pp]); k = pp; }
        }
        public (double d, int i) Pop()
        {
            var t = h[0]; var l = h[^1]; h.RemoveAt(h.Count - 1);
            if (h.Count > 0)
            {
                h[0] = l; int k = 0;
                for (; ; )
                {
                    int a = 2 * k + 1, b = a + 1, m = k;
                    if (a < h.Count && h[a].d < h[m].d) m = a;
                    if (b < h.Count && h[b].d < h[m].d) m = b;
                    if (m == k) break;
                    (h[m], h[k]) = (h[k], h[m]); k = m;
                }
            }
            return t;
        }
    }
    static double roadCost(Neighbor n, Province q) => n.cost * (1 - Math.Min(0.5, Economy.lvl(q, "roads") * 0.08));
    sealed class HopCache { public double day; public Dictionary<long, int[]> m = new(); }
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<World, HopCache> hopCache = new();
    public static int[] pathHops(World state, int kid, int from)
    {
        if (!hopCache.TryGetValue(state, out var c) || c.day != state.day) { c = new HopCache { day = state.day }; hopCache.AddOrUpdate(state, c); }
        long key = (long)kid * 100000 + from; if (c.m.TryGetValue(key, out var hit)) return hit;
        var P = state.provinces; int N = P.Count;
        var dist = new double[N]; Array.Fill(dist, double.PositiveInfinity); var hops = new int[N]; Array.Fill(hops, -1); var done = new bool[N];
        dist[from] = 0; hops[from] = 0;
        var acc = new Dictionary<int, bool>();
        bool enter(Province q)
        {
            if (q.owner == null || q.owner == kid || q.controller == kid || kid == BARBARIAN) return true;
            if (!acc.TryGetValue(q.owner.Value, out var v)) { v = canEnter(state, kid, q); acc[q.owner.Value] = v; }
            return v;
        }
        var heap = new Heap(); heap.Push(0, from);
        while (heap.Count > 0)
        {
            var (d, i) = heap.Pop(); if (done[i]) continue; done[i] = true;
            foreach (var n in P[i].neighbors)
            {
                if (n.sea) continue;
                var q = P[n.id]; if (!enter(q)) continue;
                double cost = roadCost(n, q);
                if (d + cost < dist[n.id]) { dist[n.id] = d + cost; hops[n.id] = hops[i] + 1; heap.Push(d + cost, n.id); }
            }
        }
        c.m[key] = hops;
        return hops;
    }
    public sealed class PathOpts { public bool sea, ignoreAccess; public Func<Province, bool> avoid; }
    public static List<int> findPath(World state, int kid, int from, int to, PathOpts opts = null)
    {
        opts ??= new PathOpts();
        if (from == to) return new List<int>();
        var P = state.provinces; int N = P.Count;
        var dist = new double[N]; Array.Fill(dist, double.PositiveInfinity); var prev = new int[N]; Array.Fill(prev, -1); var done = new bool[N];
        dist[from] = 0;
        var heap = new Heap(); heap.Push(0, from);
        var acc = new Dictionary<int, bool>();
        bool enter(Province q)
        {
            if (q.owner == null || q.owner == kid || q.controller == kid || kid == BARBARIAN) return true;
            if (!acc.TryGetValue(q.owner.Value, out var v)) { v = canEnter(state, kid, q); acc[q.owner.Value] = v; }
            return v;
        }
        while (heap.Count > 0)
        {
            var (d, i) = heap.Pop(); if (done[i]) continue; done[i] = true; if (i == to) break;
            foreach (var n in P[i].neighbors)
            {
                if (n.sea && !opts.sea) continue;
                var q = P[n.id];
                if (n.id != to && !enter(q)) continue;
                if (n.id == to && !opts.ignoreAccess && !enter(q)) continue;
                double cost = roadCost(n, q) + (opts.avoid != null && opts.avoid(q) ? 50 : 0);
                if (d + cost < dist[n.id]) { dist[n.id] = d + cost; prev[n.id] = i; heap.Push(d + cost, n.id); }
            }
        }
        if (double.IsPositiveInfinity(dist[to])) return null;
        var path = new List<int>(); for (int c = to; c != from; c = prev[c]) path.Add(c);
        path.Reverse();
        return path;
    }
    public static double edgeCost(World state, int a, int b)
    {
        foreach (var n in state.provinces[a].neighbors) if (n.id == b) return roadCost(n, state.provinces[b]);
        return 99;
    }
    public sealed class MoveRes : Res { public double days; }
    public static MoveRes orderMove(World state, Army a, int to, ArmiesTask task = null)
    {
        if (a.embarked != null) return new MoveRes { reason = "The army is aboard a fleet. Sail to a coast and land it first." };
        if (a.loc == to) { a.path = new List<int>(); a.task = task; return new MoveRes { ok = true, days = 0 }; }
        var path = findPath(state, a.owner, a.loc, to);
        if (path == null) return new MoveRes { reason = "No route: borders closed (need war, alliance or military access), or the target is across water and needs a fleet." };
        if (a.camp != null) Camps.breakCamp(state, a); // 2.0.4: the army strikes camp (1 day), then marches
        if (a.siegeOf != null) endSiegeFor(state, a);
        a.path = path; a.progress = 0; a.task = task;
        return new MoveRes { ok = true, days = estimateDays(state, a) };
    }
    public static double estimateDays(World state, Army a)
    {
        double c = 0; int prev = a.loc; foreach (var p in a.path) { c += edgeCost(state, prev, p); prev = p; }
        return Math.Ceiling(Math.Max(0, c - a.progress) / Math.Max(0.5, armySpeed(state, a)));
    }

    // ---------------- hostility
    public static bool hostile(World state, int? kidA, int? kidB)
    {
        if (kidA == kidB) return false;
        if (kidA == BARBARIAN || kidB == BARBARIAN) return true;
        return kidA is int a && kidB is int b && Wars.isAtWar(state, a, b);
    }
    public static bool canAttackProvince(World state, int kid, Province p)
    {
        if (p.type == "barbarian") return kid != BARBARIAN;
        if (p.owner == null) return p.type == "independent" && !CityStates.truced(state, kid, p);
        if (p.controller != p.owner && p.controller == kid) return false;
        return kid == BARBARIAN || Wars.isAtWar(state, kid, p.controller ?? p.owner.Value);
    }

    // ---------------- daily military tick
    public static void militaryTick(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("militaryTick");
        foreach (var id in state.armies.Keys())
        {
            var a = state.armies[id]; if (a == null) continue;
            if (Combat.unitCount(a.units) <= 0) { releaseGeneral(state, a); state.armies.Remove(id); continue; }
            if (a.embarked != null) { if (state.fleets?[a.embarked.Value] == null) a.embarked = null; else continue; }
            supplyTick(state, a);
            if (a.path.Count > 0 && a.siegeOf == null && a.camp == null) // 2.0.4: a camped army stays put until the camp is struck
            {
                a.progress += armySpeed(state, a);
                while (a.path.Count > 0 && a.progress >= edgeCost(state, a.loc, a.path[0]))
                {
                    a.progress -= edgeCost(state, a.loc, a.path[0]);
                    int next = a.path[0];
                    if (!canEnter(state, a.owner, state.provinces[next])) { a.path = new List<int>(); a.progress = 0; break; }
                    bool river = false; foreach (var x in state.provinces[a.loc].neighbors) if (x.id == next) { river = x.river; break; }
                    a.crossedRiver = river ? state.day : null;
                    a.loc = next; a.path.RemoveAt(0);
                    if (arrive(state, a, rng)) break;
                }
                if (a.path.Count == 0) a.progress = 0;
            }
        }
        var byLoc = new List<(int loc, List<Army> list)>(); var ix = new Dictionary<int, int>();
        foreach (var a in state.armies.Values())
        {
            if (a.embarked != null) continue;
            if (!ix.TryGetValue(a.loc, out var i)) { ix[a.loc] = i = byLoc.Count; byLoc.Add((a.loc, new List<Army>())); }
            byLoc[i].list.Add(a);
        }
        foreach (var (pid, list) in byLoc) if (list.Count > 1) fieldBattles(state, pid, list, rng);
        foreach (var id in state.armies.Keys())
        {
            var a = state.armies[id]; if (a == null || a.path.Count > 0 || a.embarked != null) continue;
            var p = state.provinces[a.loc];
            if (a.task?.type == "pillage" && canAttackProvince(state, a.owner, p) && p.owner != null) pillage(state, a, p, rng);
            else if (canAttackProvince(state, a.owner, p) && (a.stance == "attack" || a.task != null)) siegeOrOccupy(state, a, p, rng);
        }
        sieges(state, rng);
        Vaults.daily(state, rng); // 2.2: the federation vault's own siege
    }
    static bool arrive(World state, Army a, Rng rng)
    {
        var p = state.provinces[a.loc];
        var here = armiesAt(state, p.id);
        if (here.Any(b => b != a && hostile(state, a.owner, b.owner))) { fieldBattles(state, p.id, here, rng); return true; }
        if (p.type == "barbarian" && a.owner != BARBARIAN && p.camp != null) { attackCamp(state, a, p, rng); return true; }
        return false;
    }
    static double warehouseSupply(World state, int owner, Province p)
    {
        double L = p.owner == owner ? Economy.lvl(p, "warehouse") : 0;
        foreach (var n in p.neighbors) { var q = state.provinces[n.id]; if (q.owner == owner) L = Math.Max(L, Economy.lvl(q, "warehouse")); }
        return 1 - Math.Min(ROLES.warehouseSupplyMax, L * ROLES.warehouseSupply);
    }
    static void supplyTick(World state, Army a)
    {
        var p = state.provinces[a.loc];
        bool friendly = p.owner == a.owner || (a.owner != BARBARIAN && p.owner != null && Treaties.alliesOf(state, a.owner).Contains(p.owner.Value));
        var k = state.K(a.owner);
        double n = Combat.unitCount(a.units);
        double forage = (p.pop / 8 + Economy.effLvl(p, "farm") * 120) * (1 + Or(k?.mods.Get("supply", 0) ?? 0, 0)) * (1 - p.devastation);
        double drain = Camps.up(a) ? Camps.SUPPLY_DRAIN : 1; // 2.0.4: supply falls half as fast in camp
        if (friendly) a.supply = Math.Min(1, a.supply + 0.05);
        else if (n > forage) a.supply = Math.Max(0, a.supply - 0.01 * Math.Min(3, n / Math.Max(1, forage)) * warehouseSupply(state, a.owner, p) * drain);
        else a.supply = Math.Min(1, a.supply + 0.01);
        if (k != null && k.res["food"] <= 0) a.supply = Math.Max(0, a.supply - 0.02 * drain);
        if (!friendly) a.supply = Math.Max(0, a.supply - Seasons.winterAttrition(state, p, k) * drain);
        if (a.supply < 0.4)
        {
            double loss = (0.4 - a.supply) * 0.01;
            foreach (var t in a.units.Keys()) a.units[t] = Math.Floor(a.units[t] * (1 - loss));
            a.morale = Math.Max(10, a.morale - 0.5);
        }
        else a.morale = Math.Min(100 + Or(k?.mods.Get("morale", 0) ?? 0, 0) + (a.general != null ? Combat.generalEffects(state.chars[a.general.Value])["morale"] : 0), a.morale + 1);
    }

    // ---------------- battles
    static readonly NumMap BARB_MODS = NumMap.Of(("infAtt", 0.05), ("cavAtt", 0.1));
    static NumMap sideMods(World state, int kid) => kid == BARBARIAN ? BARB_MODS : state.kingdoms[kid].mods;
    static Character bestGeneral(World state, List<Army> armies)
    {
        Character best = null;
        foreach (var a in armies)
        {
            var c = a.general != null ? state.chars[a.general.Value] : null;
            if (c != null && c.alive && (best == null || c.skills["martial"] > best.skills["martial"])) best = c;
        }
        return best;
    }
    static NumMap sumUnits(List<Army> armies) { var u = new NumMap(); foreach (var a in armies) foreach (var kv in a.units) u[kv.Key] = Or(u[kv.Key], 0) + kv.Value; return u; }
    static double avgMorale(List<Army> armies) { double n = 0, m = 0; foreach (var a in armies) { double c = Combat.unitCount(a.units); n += c; m += a.morale * c; } return n != 0 ? m / n : 100; }
    static void distributeSurvivors(List<Army> armies, NumMap start, NumMap survivors)
    {
        foreach (var a in armies) foreach (var t in a.units.Keys())
            {
                double tot = Or(start[t], 0); if (tot == 0) continue;
                a.units[t] = Math.Floor(a.units[t] * Or(survivors[t], 0) / tot);
            }
    }
    static void fieldBattles(World state, int pid, List<Army> list, Rng rng)
    {
        var p = state.provinces[pid];
        for (int guard = 0; guard < 4; guard++)
        {
            var alive = list.Where(a => state.armies[a.id] != null && a.loc == pid && Combat.unitCount(a.units) > 0).ToList();
            Army A = null, B = null;
            foreach (var x in alive) { foreach (var y in alive) if (x != y && hostile(state, x.owner, y.owner)) { A = x; B = y; break; } if (A != null) break; }
            if (A == null) return;
            var sideA = alive.Where(x => !hostile(state, x.owner, A.owner) && hostile(state, x.owner, B.owner)).ToList();
            var sideB = alive.Where(x => !hostile(state, x.owner, B.owner) && hostile(state, x.owner, A.owner)).ToList();
            bool bIsDef = sideB.Any(x => x.owner == p.controller) || (!sideA.Any(x => x.owner == p.controller) && sideB.Any(x => x.path.Count == 0));
            var att = bIsDef ? sideA : sideB; var def = bIsDef ? sideB : sideA;
            // 2.2 Border Friction: a battle fought on a third realm's land is an incident against both sides
            if (state.genVersion >= 4 && p.owner is int third && third >= 0 && A.owner >= 0 && B.owner >= 0 && third != A.owner && third != B.owner && !Wars.isAtWar(state, third, A.owner) && !Wars.isAtWar(state, third, B.owner))
            { CasusBelli.addIncident(state, third, A.owner); CasusBelli.addIncident(state, third, B.owner); History.bump(state, "friction.battles"); }
            if (battle(state, p, att, def, rng) == null) return;
        }
    }
    public sealed class BattleOpts { public BattleReport result; public bool auto; public NumMap garrison; public Combat.Fort fort; public int? defOwner; }
    public static BattleReport battle(World state, Province p, List<Army> att, List<Army> def, Rng rng, BattleOpts opts = null)
    {
        opts ??= new BattleOpts();
        int aK = att[0].owner; int? dK = def.Count > 0 ? def[0].owner : (opts.defOwner ?? p.controller);
        if (state.manualBattles && opts.result == null && !opts.auto && state.playerId != null && (aK == state.playerId || dK == state.playerId || att.Any(a => a.owner == state.playerId) || def.Any(a => a.owner == state.playerId)))
        {
            state.pendingBattle ??= new PendingBattle { pid = p.id, att = att.Select(a => a.id).ToList(), def = def.Select(a => a.id).ToList(), kind = opts.fort != null ? "siege" : "field", defOwner = opts.defOwner, day = state.day };
            return null;
        }
        foreach (var a in att.Concat(def)) if (a.bloodied) { a.morale = Math.Min(130, a.morale + 5); a.bloodied = false; }
        var au = sumUnits(att);
        NumMap du;
        if (opts.garrison != null) { du = sumUnits(def); foreach (var kv in opts.garrison) du[kv.Key] = Or(du[kv.Key], 0) + kv.Value; }
        else du = sumUnits(def);
        bool river = att.Any(a => a.crossedRiver != null && state.day - a.crossedRiver.Value <= 2);
        var res = opts.result ?? Combat.resolveBattle(
            new Combat.Side { units = au, mods = Camps.freshMods(state, att, sideMods(state, aK)), formation = att[0].formation, general = bestGeneral(state, att), morale = avgMorale(att) },
            new Combat.Side { units = du, mods = Camps.freshMods(state, def, dK != null && dK >= 0 ? state.kingdoms[dK.Value].mods : sideMods(state, BARBARIAN)), formation = def.Count > 0 && !string.IsNullOrEmpty(def[0].formation) ? def[0].formation : "balanced", general = bestGeneral(state, def), morale = def.Count > 0 ? avgMorale(def) : 100 },
            new Combat.Ctx { terrain = p.terrain, river = river, pass = p.pass, fort = opts.fort, assault = opts.fort != null }, rng);
        if (p.pass) History.bump(state, "map.passBattles"); // journal only
        if (river) History.bump(state, "map.riverBattles");
        distributeSurvivors(att, au, res.attacker.survivors);
        if (opts.garrison != null)
        {
            foreach (var t in opts.garrison.Keys()) { double tot = Or(du[t], 0); double surv = Or(res.defender.survivors[t], 0); opts.garrison[t] = tot != 0 ? Math.Floor(opts.garrison[t] * surv / tot) : 0; }
            foreach (var a in def) foreach (var t in a.units.Keys()) { double tot = Or(du[t], 0); a.units[t] = tot != 0 ? Math.Floor(a.units[t] * Or(res.defender.survivors[t], 0) / tot) : 0; }
        }
        else distributeSurvivors(def, du, res.defender.survivors);
        var winners = res.winner == "attacker" ? att : def; var losers = res.winner == "attacker" ? def : att;
        foreach (var a in att) a.morale = Math.Max(10, res.attacker.morale * 0.8 + 10);
        foreach (var a in def) a.morale = Math.Max(10, res.defender.morale * 0.8 + 10);
        foreach (var l in losers) if (state.armies[l.id] != null && Combat.unitCount(l.units) > 0) retreat(state, l);
        if (res.generalSlain != null)
        {
            var side = res.generalSlain == "attacker" ? att : def; var gc = bestGeneral(state, side);
            if (gc?.alive == true) { killInBattle(state, gc, p); foreach (var a in side) if (a.general == gc.id) a.general = null; }
        }
        foreach (var g in att.Concat(def).ToList())
            if (g.general != null)
            {
                var c = state.chars[g.general.Value]; if (c?.alive != true) continue;
                double before = Chars.charLevel(c.xp["gen"]);
                c.xp["gen"] += winners.Contains(g) ? 120 : 50;
                if (Chars.charLevel(c.xp["gen"]) > before) c.skills["martial"] = Math.Min(25, c.skills["martial"] + 1);
                if (losers.Contains(g) && rng.Chance(c.post?.type == "ruler" ? 0.02 : 0.05)) { killInBattle(state, c, p); g.general = null; }
            }
        LegendaryGeneral.afterBattle(state, winners.Where(a => a.general != null).Select(a => a.general.Value), losers.Where(a => a.general != null).Select(a => a.general.Value));
        var pr = Prisoners.takePrisoners(state, res, att, def, aK, dK, rng);
        if (pr != null)
        {
            pr.army = winners.FirstOrDefault(a => state.armies[a.id] != null && a.owner == pr.by)?.id;
            if (res.generalCaptured != null) pr.general = res.generalCaptured;
            pr.place = p.name; pr.day = state.day;
            var W = state.kingdoms[pr.by];
            if (W.isPlayer && state.manualBattles && !W.autoManage)
            {
                if (state.pendingPrisoners != null) Prisoners.resolvePrisoners(state, state.pendingPrisoners, new Prisoners.Choice { soldiers = "release", general = "ransom" }, rng);
                state.pendingPrisoners = pr;
            }
            else Prisoners.resolvePrisoners(state, pr, W.isPlayer ? new Prisoners.Choice { soldiers = "release", general = "ransom" } : AiAnswers.prisonerChoice(state, W, pr), rng);
        }
        double lossA = Combat.unitCount(res.attacker.losses), lossD = Combat.unitCount(res.defender.losses);
        Wars.addCasualtyExhaustion(state, aK, lossA); if (dK != null) Wars.addCasualtyExhaustion(state, dK, lossD);
        var rep = report(state, p, res, aK, dK, opts.fort != null ? "assault" : "field");
        foreach (var w in state.wars)
        {
            if (!w.active) continue; var sa = Wars.sideOf(w, aK); var sd = Wars.sideOf(w, dK); if (sa == null || sd == null || sa == sd) continue;
            double valA = Combat.strength(res.attacker.losses, new NumMap()), valD = Combat.strength(res.defender.losses, new NumMap());
            w.points[sa] += valD / 4000 + (res.winner == "attacker" ? 1 : 0); w.points[sd] += valA / 4000 + (res.winner == "defender" ? 1 : 0);
            w.casualties[sa] += lossA; w.casualties[sd] += lossD; w.battles.Add(rep.id); if (w.battles.Count > 60) w.battles.RemoveAt(0);
        }
        if (aK >= 0) { if (res.winner == "attacker") state.kingdoms[aK].battlesWon++; else state.kingdoms[aK].battlesLost++; }
        if (dK != null && dK >= 0) { if (res.winner == "defender") state.kingdoms[dK.Value].battlesWon++; else state.kingdoms[dK.Value].battlesLost++; }
        res.reportId = rep.id;
        return res;
    }
    static void killInBattle(World state, Character c, Province p)
    {
        c.alive = false; c.died = state.day; c.deathCause = "battle";
        History.chronicle(state, "death", $"{c.name} fell in battle at {p.name}.", c.kingdomId != null ? new[] { c.kingdomId.Value } : new int[0], c.post?.type == "ruler" ? 3 : 2);
        (state.deathQueue ??= new List<int>()).Add(c.id);
    }
    public static void retreat(World state, Army a)
    {
        Camps.overrun(state, a);
        var P = state.provinces;
        int? best = null; double bd = double.PositiveInfinity;
        foreach (var n in P[a.loc].neighbors)
        {
            var q = P[n.id];
            bool ok = a.owner == BARBARIAN ? q.type == "barbarian" || q.owner == null : (q.controller == a.owner || (q.owner != null && Treaties.alliesOf(state, a.owner).Contains(q.owner.Value)));
            if (ok && !armiesAt(state, q.id).Any(b => hostile(state, a.owner, b.owner)) && n.cost < bd) { bd = n.cost; best = q.id; }
        }
        if (a.siegeOf != null) endSiegeFor(state, a);
        a.task = null;
        if (best != null) { a.loc = best.Value; a.path = new List<int>(); a.progress = 0; }
        else if (a.owner != BARBARIAN)
        {
            var home = state.K(a.owner)?.capital; if (home != null) orderMove(state, a, home.Value);
            foreach (var t in a.units.Keys()) a.units[t] = Math.Floor(a.units[t] * 0.85);
        }
        else state.armies.Remove(a.id);
    }
    static BattleReport report(World state, Province p, BattleReport res, int aK, int? dK, string kind)
    {
        string name(int? k) => k == BARBARIAN ? "Barbarians" : k == null ? (p.type == "independent" ? $"Free city of {p.name}" : "Locals") : (state.K(k)?.name is string s && s != "" ? s : "?");
        var rep = res.Shallow();
        rep.id = state.nextId++; rep.day = state.day; rep.kind = kind; rep.pid = p.id; rep.place = p.name;
        rep.attK = aK; rep.defK = dK; rep.attName = name(aK); rep.defName = name(dK);
        rep.log = null; rep.rounds = res.rounds; rep.roundLog = res.log; rep.reportId = null;
        state.reports.Add(rep); if (state.reports.Count > MAX_REPORTS) state.reports.RemoveAt(0);
        double lossA = Combat.unitCount(res.attacker.losses), lossD = Combat.unitCount(res.defender.losses);
        bool big = lossA + lossD > 1500;
        string txt = $"{(kind == "assault" ? "Assault on" : "Battle of")} {p.name}: {(res.winner == "attacker" ? rep.attName : rep.defName)} won ({rep.attName} lost {Str(lossA)}, {rep.defName} lost {Str(lossD)}).";
        var ks = new List<int>(); if (aK >= 0) ks.Add(aK); if (dK is int dk && dk >= 0) ks.Add(dk);
        History.chronicle(state, "battle", txt, ks, big ? 3 : 2, NumMap.Of(("report", rep.id)));
        return rep;
    }

    // ---------------- barbarian camps
    static void attackCamp(World state, Army a, Province p, Rng rng)
    {
        var camp = p.camp; if (camp == null) return;
        var res = battle(state, p, new List<Army> { a }, new List<Army>(), rng, new BattleOpts { garrison = camp.units, defOwner = BARBARIAN });
        if (res.winner == "attacker")
        {
            var k = state.kingdoms[a.owner];
            var loot = NumMap.Of(("gold", 300 * camp.level + Round(Or(camp.loot?["gold"] ?? 0, 0))), ("food", 200 * camp.level), ("iron", 80 * camp.level));
            addRes(k.res, loot); k.prestige += camp.level;
            History.chronicle(state, "barbarian", $"{k.name} destroyed the {camp.name} at {p.name} and took {Str(loot["gold"])} gold in plunder.", new[] { k.id }, 2);
            Tribes.scatterTribe(state, p, a.owner);
            p.camp = null; p.type = "wild";
            state.barbarianDefeats = state.barbarianDefeats + 1;
        }
    }

    // ---------------- siege & occupation
    static void siegeOrOccupy(World state, Army a, Province p, Rng rng)
    {
        if (p.type == "barbarian") { if (p.camp != null) attackCamp(state, a, p, rng); return; }
        double fl = Economy.lvl(p, "fortress");
        double gs = Economy.garrisonSize(p);
        if (fl > 0 || gs > 0)
        {
            if (p.siege == null) startSiege(state, a, p);
            else if (!p.siege.armies.Contains(a.id) && !hostile(state, a.owner, p.siege.by)) p.siege.armies.Add(a.id);
            a.siegeOf = p.id;
        }
        else
        {
            a.occupyDays = Or(a.occupyDays, 0) + 1;
            if (a.occupyDays >= 3) { capture(state, a, p, rng); a.occupyDays = 0; }
        }
    }
    public static void startSiege(World state, Army a, Province p)
    {
        double fl = Economy.lvl(p, "fortress"); var k = p.controller != null ? state.K(p.controller) : null;
        double ft = k != null ? k.mods.Get("fortHp", 0) : 0;
        var fs = Units.fortressStats(fl, ft != 0 && !double.IsNaN(ft) ? ft / 0.08 : 0, Or(TERRAIN[p.terrain].fortress ?? 0, 1));
        if (p.wallHp == 0 || double.IsNaN(p.wallHp) || p.wallHp > fs.wallHp) p.wallHp = fs.wallHp;
        p.siege = new ProvincesSiege { by = a.owner, armies = new List<int> { a.id }, start = state.day, supplies = (30 + fl * 8 + Economy.effLvl(p, "warehouse") * 4) * (p.coastal && !Blockade.isBlockaded(state, p) ? Blockade.OPEN_PORT_SUPPLIES : 1), wallMax = fs.wallHp, towers = fs.towers };
        string defName = p.owner == null ? $"the free city of {p.name}" : p.name;
        var ks = new List<int>(); if (a.owner >= 0) ks.Add(a.owner); if (p.owner is int o && o >= 0) ks.Add(o);
        History.chronicle(state, "siege", $"{(a.owner == BARBARIAN ? "Barbarians" : state.kingdoms[a.owner].name)} laid siege to {defName}.", ks, 2);
        if (p.cityState != null) CityStates.onAttacked(state, p, a.owner); // 2.1: protectors defend their city state
    }
    public static void endSiegeFor(World state, Army a)
    {
        var p = a.siegeOf is int s && s >= 0 && s < state.provinces.Count ? state.provinces[s] : null; a.siegeOf = null;
        if (p?.siege != null) { p.siege.armies = p.siege.armies.Where(x => x != a.id).ToList(); if (p.siege.armies.Count == 0) p.siege = null; }
    }
    public static void sieges(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("sieges");
        foreach (var p in state.provinces)
        {
            var s = p.siege; if (s == null) continue;
            var armies = s.armies.Select(id => state.armies[id]).Where(a => a != null && a.loc == p.id && Combat.unitCount(a.units) > 0).ToList();
            if (armies.Count == 0 || !canAttackProvince(state, s.by, p)) { p.siege = null; foreach (var a in armies) a.siegeOf = null; continue; }
            s.armies = armies.Select(a => a.id).ToList();
            double days = state.day - s.start;
            var mods = sideMods(state, s.by);
            var gen = Combat.generalEffects(bestGeneral(state, armies));
            double dmg = 0; foreach (var a in armies) foreach (var kv in a.units) dmg += (UNITS[kv.Key].wallDmg ?? 0) * kv.Value;
            dmg *= 1 + Or(mods.Get("siegeDmg", 0), 0) + Or(gen["siegeDmg"], 0);
            p.wallHp = Math.Max(0, p.wallHp - dmg);
            if (s.towers != 0 && !double.IsNaN(s.towers)) foreach (var a in armies.Take(1)) foreach (var t in a.units.Keys()) a.units[t] = Math.Max(0, a.units[t] - Math.Floor(a.units[t] * Math.Min(0.01, s.towers / 40000)));
            s.supplies -= Blockade.isBlockaded(state, p) ? Blockade.SIEGE_DRAIN : 1; // 2.0.4: a blockaded port starves twice as fast
            if (s.supplies < 0) { foreach (var t in p.garrison.Keys()) p.garrison[t] = Math.Floor(p.garrison[t] * 0.97); p.pop *= 0.998; }
            double gs = Economy.garrisonSize(p);
            double attStr = Combat.strength(sumUnits(armies), mods);
            double defStr = Combat.strength(p.garrison, p.controller != null ? state.K(p.controller)?.mods ?? new NumMap() : new NumMap()) * (1 + 0.2 * Economy.lvl(p, "fortress")) * (p.wallHp > 0 ? 1.8 : 1);
            if (s.supplies < 0 && (gs == 0 || rng.Chance(0.03 + Math.Min(0.2, -s.supplies / 300))))
            {
                var ks = new List<int>(); if (s.by >= 0) ks.Add(s.by); if (p.owner is int o && o >= 0) ks.Add(o);
                History.chronicle(state, "siege", $"The starving garrison of {p.name} surrendered after {Str(days)} days.", ks, 2);
                p.garrison = new NumMap(); capture(state, armies[0], p, rng); continue;
            }
            bool breached = p.wallHp <= 0;
            double ratio = attStr / Math.Max(1, defStr);
            if ((breached && ratio > 1.2) || ratio > 6 || (days > 30 && ratio > 3) || gs == 0)
            {
                double fl = Economy.lvl(p, "fortress");
                var res = battle(state, p, armies, new List<Army>(), rng, new BattleOpts { garrison = p.garrison, fort = new Combat.Fort { level = fl, wallHp = p.wallHp, wallMax = s.wallMax, towers = s.towers, defBonus = Units.fortressStats(fl).defBonus }, defOwner = p.controller });
                if (res == null) continue;
                if (res.winner == "attacker" || Economy.garrisonSize(p) == 0) capture(state, armies.FirstOrDefault(a => state.armies[a.id] != null) ?? armies[0], p, rng);
            }
        }
    }
    public static void capture(World state, Army a, Province p, Rng rng)
    {
        int by = a.owner;
        if (p.siege != null) foreach (var id in p.siege.armies) if (state.armies[id] != null) state.armies[id].siegeOf = null;
        p.siege = null; p.garrison = new NumMap();
        double fl = Economy.lvl(p, "fortress");
        if (fl > 0) p.buildings["fortress"] = Math.Max(0, fl - 1);
        p.wallHp = 0;
        if (by == BARBARIAN)
        {
            var owner = p.owner;
            p.pop *= 0.85; p.devastation = Math.Min(1, p.devastation + 0.4);
            if (owner != null)
            {
                var k = state.kingdoms[owner.Value];
                double g = Math.Min(k.res["gold"] * 0.15, 3000);
                k.res["gold"] -= g;
                History.chronicle(state, "barbarian", $"Barbarians sacked {p.name}, carrying off {Str(Round(g))} gold.", new[] { owner.Value }, 2);
            }
            retreat(state, a); return;
        }
        var K = state.kingdoms[by];
        if (p.owner == null && p.type == "independent")
        {
            CityStates.onCaptured(state, p, by);
            Wars.transferProvince(state, p, by, "conquest");
            p.city = null;
            History.chronicle(state, "conquest", $"{K.name} conquered the free city of {p.name}.", new[] { by }, 2);
            K.prestige += 3;
            return;
        }
        if (p.owner == null) { Wars.transferProvince(state, p, by, "conquest"); return; }
        var prevController = p.controller;
        p.controller = by; p.occupiedSince = state.day;
        if (p.owner == by || Treaties.alliesOf(state, by).Contains(p.owner.Value)) { p.controller = p.owner; p.occupiedSince = null; }
        var O = state.kingdoms[p.owner.Value];
        History.chronicle(state, "occupation", $"{K.name} took {p.name}{(p.owner != by ? " from " + (state.K(prevController)?.name is string pn && pn != "" ? pn : "its defenders") : "")}.", new[] { by, p.owner.Value }, O.capital == p.id ? 3 : 2);
        // 2.0.4 (Rajko): a realm whose every province is occupied is NOT annexed outright; land changes hands only at the peace table.
    }

    // ---------------- pillage
    static readonly string[] LOOT_RES = { "gold", "food", "wood", "iron" };
    public static void pillage(World state, Army a, Province p, Rng rng)
    {
        if (state.day - p.lastPillage < 60) { a.task = null; return; }
        if (armiesAt(state, p.id).Any(b => hostile(state, a.owner, b.owner))) return;
        var K = a.owner >= 0 ? state.kingdoms[a.owner] : null; var O = state.kingdoms[p.owner.Value];
        double n = Combat.unitCount(a.units);
        if (n < p.pop * 0.05) { a.task = null; return; }
        double killed = Round(p.pop * Math.Min(0.15, 0.05 + n / Math.Max(1, p.pop) * 0.2) * (Economy.lvl(p, "fortress") != 0 ? 0.6 : 1));
        p.pop -= killed; if (p.nobles > p.pop) p.nobles = p.pop; p.devastation = Math.Min(1, p.devastation + 0.3); p.happiness = Math.Max(0, p.happiness - 15); p.lastPillage = state.day;
        double carry = 0; foreach (var kv in a.units) carry += UNITS[kv.Key].carry * kv.Value;
        var loot = new NumMap();
        foreach (var r in LOOT_RES)
        {
            double take = Math.Min(O.res[r] * 0.08, carry / 4) * (1 - Math.Min(ROLES.warehouseLootMax, Economy.lvl(p, "warehouse") * ROLES.warehouseLoot));
            O.res[r] -= take; loot[r] = Round(take);
        }
        if (K != null) { addRes(K.res, loot); Standing.addHonor(state, K, HONOR["pillage"]); CasusBelli.addIncident(state, O.id, K.id); Relations.remember(state, O.id, K.id, "pillaged"); }
        var bs = p.buildings.Keys().Where(b => p.buildings[b] > 0 && b != "fortress").ToList();
        if (bs.Count > 0 && rng.Chance(0.5)) { var b = rng.Pick(bs); p.buildings[b]--; }
        O.warExhaustion = Math.Min(100, O.warExhaustion + 2);
        foreach (var w in state.wars) { if (!w.active) continue; var s = Wars.sideOf(w, a.owner); if (s != null && Wars.sideOf(w, O.id) != null && Wars.sideOf(w, O.id) != s) w.points[s] += killed / 1000; }
        var ks = new List<int>(); if (a.owner >= 0) ks.Add(a.owner); if (O.id >= 0) ks.Add(O.id);
        History.chronicle(state, "pillage", $"{(K != null ? K.name : "Raiders")} pillaged {p.name}: {Str(killed)} villagers killed, {Str(Or(loot["gold"], 0))} gold taken.", ks, 2);
        a.task = null;
    }
}

public sealed partial class Army
{
    /// <summary>2.1.1: the army was over the count cap while at sea; it melts within a week of landing.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public bool? overCapAtSea;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public double? overCapLanded;
}
