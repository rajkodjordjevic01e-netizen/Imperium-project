namespace Imperium.Sim;

/// <summary>territory/barbarians.js: camps regrow, level up, raid; raiders return home.</summary>
public static partial class Barbarians
{
    const double CAP_PER_LEVEL = 380;
    public static void barbariansMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("barbariansMonthly");
        Tribes.tribesMonthly(state, rng);
        var camps = state.provinces.Where(p => p.type == "barbarian" && p.camp != null).ToList();
        foreach (var p in camps)
        {
            var c = p.camp;
            double cap = CAP_PER_LEVEL * c.level * Or(state.preset.barbarianDensity, 1);
            double n = Combat.unitCount(c.units);
            if (n < cap) { var grow = NewGame.campUnits(c, rng, 1); foreach (var t in grow) c.units[t.Key] = c.units[t.Key] + Round(t.Value * 0.06); }
            if (rng.Chance(1.0 / 48) && c.level < 10) c.level++;
            c.threat += (rng.Int(2, 6) + c.level) * (c.tribe != null ? TRIBES.raidThreatMult : 1);
            c.raidCooldown = Math.Max(0, c.raidCooldown - 30);
            if (c.threat >= 100 && c.raidCooldown == 0 && n > 100) launchRaid(state, p, rng);
        }
        if (state.day % 720 == 0 && camps.Count < state.campTarget)
        {
            var wild = state.provinces.Where(p => p.type == "wild" && p.owner == null && !p.neighbors.Any(n => state.provinces[n.id].owner != null)).ToList();
            if (wild.Count > 0)
            {
                var p = rng.Pick(wild);
                var kind = p.terrain == "steppe" || p.terrain == "desert" ? "horde" : rng.Pick(new[] { "raiders", "tribe", "slavers" });
                p.type = "barbarian"; p.camp = new Camp { kind = kind, name = Names.barbarianName(rng, kind), level = rng.Int(1, 3), threat = 0, raidCooldown = 180, loot = NumMap.Of(("gold", 0.0)) };
                p.camp.units = NewGame.campUnits(p.camp, rng, 1);
                History.chronicle(state, "barbarian", $"A new barbarian band, the {p.camp.name}, gathered at {p.name}.", new int[0], 2);
            }
        }
    }
    static void launchRaid(World state, Province p, Rng rng)
    {
        var c = p.camp;
        var targets = new List<(Province q, int d)>();
        var seen = new HashSet<int> { p.id }; var frontier = new List<int> { p.id };
        for (int d = 1; d <= 5; d++)
        {
            var nf = new List<int>();
            foreach (var id in frontier) foreach (var n in state.provinces[id].neighbors)
            {
                if (!seen.Add(n.id)) continue; nf.Add(n.id);
                var q = state.provinces[n.id];
                if (q.owner != null && q.controller == q.owner && Tribes.raidAllowed(state, p, q.owner.Value)) targets.Add((q, d));
            }
            frontier = nf;
        }
        if (targets.Count == 0) { c.threat = 50; return; }
        var raidUnits = new NumMap(); foreach (var t in c.units.Keys()) { raidUnits[t] = Round(c.units[t] * 0.6); c.units[t] -= raidUnits[t]; }
        var pick = rng.Weighted(targets, t => (t.q.pop / 1000) / (1 + Economy.garrisonSize(t.q) / 200 + Economy.lvl(t.q, "fortress")) / t.d);
        var army = new Army { id = state.nextId++, owner = Armies.BARBARIAN, name = c.name, units = raidUnits, loc = p.id, path = new(), progress = 0, general = null, morale = 100, formation = "wide", stance = "attack", task = new ArmiesTask { type = c.kind == "tribe" ? "siege" : "pillage", target = pick.q.id }, supply = 1, home = p.id, created = state.day, raid = true };
        var path = Armies.findPath(state, Armies.BARBARIAN, p.id, pick.q.id);
        if (path == null) { foreach (var t in raidUnits) c.units[t.Key] += t.Value; return; }
        army.path = path;
        state.armies[army.id] = army;
        c.threat = 0; c.raidCooldown = 240;
        Tribes.paidRaidLanded(state, p, rng);
        if (pick.q.owner != null) History.chronicle(state, "barbarian", $"The {c.name} rode out to raid {pick.q.name} ({state.kingdoms[pick.q.owner.Value].name}).", new[] { pick.q.owner.Value }, 2);
    }
    public static void barbarianArmiesTick(World state)
    {
        foreach (var id in state.armies.Keys())
        {
            var a = state.armies[id]; if (a == null || a.owner != Armies.BARBARIAN) continue;
            var home = state.provinces[a.home];
            if (a.loc == a.home && a.path.Count == 0)
            {
                if (home.camp != null) foreach (var t in a.units) home.camp.units[t.Key] = home.camp.units[t.Key] + t.Value;
                state.armies.Remove(id); continue;
            }
            if (state.day - a.created > 240 || home.camp == null) { state.armies.Remove(id); continue; }
            if (a.path.Count == 0 && a.task == null && a.siegeOf == null) { var path = Armies.findPath(state, Armies.BARBARIAN, a.loc, a.home); if (path != null) a.path = path; else state.armies.Remove(id); }
        }
    }
}
