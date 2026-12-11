// 2.0.5 (Rajko): the AI considers terrain. Its battle and war odds use the same multipliers the battle resolver applies
// (Combat.resolveBattle): terrain defence, river crossing x1.15, mountain passes x1.1, the defender's hill/mountain culture bonus,
// cavalry and archer terrain factors, fortress walls; and it prices movement and seasonal attrition in enemy land.
// It reads only what the player can read: terrain, rivers, fortress levels, season, climate, visible armies.
using static Imperium.Sim.Combat;
namespace Imperium.Sim;

public static partial class Ai
{
    /// <summary>Strength split by class (same per-unit formula as Combat.strength).</summary>
    public struct Mix { public double inf, ranged, cav, other; public double total => inf + ranged + cav + other; }
    public static Mix mixOf(NumMap units, NumMap mods)
    {
        var m = new Mix(); if (units == null) return m;
        double hpm = 1 + Or(mods?.Get("unitHp", 0) ?? 0, 0);
        foreach (var kv in units)
        {
            var d = UNITS[kv.Key]; double n = kv.Value; if (d == null || n <= 0 || double.IsNaN(n)) continue;
            if (d.cls == "siege") { m.other += n * 2; continue; }
            double am = 1 + Or(mods?.Get(d.cls == "infantry" ? "infAtt" : d.cls == "ranged" ? "rangedAtt" : d.cls == "cavalry" ? "cavAtt" : "-", 0) ?? 0, 0);
            double s = n * Math.Sqrt(d.att * am * (d.hp * hpm) * (1 + d.def / Combat.COMBAT.defenseScale));
            if (d.cls == "infantry") m.inf += s; else if (d.cls == "ranged") m.ranged += s; else if (d.cls == "cavalry") m.cav += s; else m.other += s;
        }
        return m;
    }
    static TERRAIN_T terrainOf(Province p) => TERRAIN[p?.terrain ?? ""] ?? TERRAIN["plains"];
    /// <summary>A side's fighting value on this ground: cavalry scaled by the terrain's cavalry factor, archers by its archer factor
    /// (attackers only suffer a bad one, defenders only gain a good one, as in the resolver).</summary>
    public static double groundValue(Mix m, Province p, bool attacker)
    {
        var T = terrainOf(p); double cav = Or(T.cavalry ?? 1, 1), arch = Or(T.archer ?? 1, 1);
        double archF = attacker ? Math.Min(1, arch) : Math.Max(1, arch);
        // ranged fire is only part of a battle (ranged rounds, then half): weight its terrain factor by 0.6
        return m.inf + m.other + m.cav * cav + m.ranged * (1 + (archF - 1) * 0.6);
    }
    /// <summary>The defender's multiplier from the ground: terrain defence, a river crossed by the attacker, a pass, hill culture.</summary>
    public static double defenceMult(Province p, NumMap defMods, bool riverCrossing)
    {
        var T = terrainOf(p);
        double hill = p.terrain == "hills" || p.terrain == "mountains" ? 1 + Or(defMods?.Get("hillDef", 0) ?? 0, 0) : 1;
        return Or(T.defense ?? 1, 1) * (riverCrossing ? RIVER_MODS["defenseAcross"] : 1) * (p.pass ? 1.1 : 1) * hill;
    }
    /// <summary>Effective strength ratio attacker : defender for a field battle in province p.</summary>
    public static double fieldRatio(NumMap att, NumMap attMods, NumMap def, NumMap defMods, Province p, bool riverCrossing)
    {
        double a = groundValue(mixOf(att, attMods), p, true);
        double d = groundValue(mixOf(def, defMods), p, false) * defenceMult(p, defMods, riverCrossing);
        return a / Math.Max(1, d);
    }
    /// <summary>Does the step from a into b cross a river?</summary>
    public static bool crossesRiver(World s, int a, int b) { foreach (var n in s.provinces[a].neighbors) if (n.id == b) return n.river; return false; }

    /// <summary>The garrison's strength behind intact walls, as the siege rule weighs it (sieges(): x(1 + 0.2 fortress) x1.8 walls),
    /// times the ground's defence.</summary>
    public static double wallStrength(Province p, NumMap defMods) =>
        strength(p.garrison ?? new NumMap(), defMods) * (1 + 0.2 * Economy.lvl(p, "fortress")) * (Economy.lvl(p, "fortress") > 0 ? 1.8 : 1) * defenceMult(p, defMods, false);
    /// <summary>Days a garrison holds out by starvation (the siege supply rule; an open port eats from the sea).</summary>
    public static double starveDays(World s, Province p)
    {
        double fl = Economy.lvl(p, "fortress");
        double sup = (30 + fl * 8 + Economy.effLvl(p, "warehouse") * 4) * (p.coastal && !Blockade.isBlockaded(s, p) ? Blockade.OPEN_PORT_SUPPLIES : 1);
        return Economy.garrisonSize(p) > 0 ? sup + 20 : 3;
    }
    /// <summary>Share of an army expected to be lost to season and climate over a stay of `days` in enemy land (0..0.7):
    /// supply falls by the attrition rate a day and men die once it is under 40%.</summary>
    public static double attritionShare(World s, Kingdom k, Province p, double days)
    {
        double rate = Seasons.winterAttrition(s, p, k);
        if (rate <= 0) return 0;
        return Math.Min(0.7, rate * days * 0.5);
    }
    /// <summary>Movement cost of a march of `hops` steps ending in province p (mountains and forests are slower).</summary>
    public static double marchFactor(Province p, int hops) => hops * (0.5 + 0.5 * Or(terrainOf(p).move ?? 1, 1));
}

public static partial class Ai
{
    /// <summary>Odds for army `a` meeting `foe` in province pid, with the roles the battle code would give: the side holding the
    /// province defends (else the side already standing there); an attacker stepping over a river gives the defender x1.15.</summary>
    public static double battleOdds(World s, Kingdom k, Army a, NumMap foe, int foeOwner, int pid)
    {
        var p = s.provinces[pid]; var F = s.K(foeOwner); var fm = F?.mods ?? new NumMap();
        bool weDefend = p.controller == k.id || (p.controller != foeOwner && a.loc == pid && a.path.Count == 0);
        int from = a.path.Count > 1 ? a.path[^2] : a.loc;
        bool river = from != pid && crossesRiver(s, from, pid);
        double edge = LegendaryGeneral.edge(s, a); // 2.2.3: the AI counts its Legendary Generals
        if (weDefend) return 1 - odds(fieldRatio(foe, fm, a.units, k.mods, p, false) / edge);
        return odds(fieldRatio(a.units, k.mods, foe, fm, p, river) * edge);
    }
    /// <summary>Best own-held neighbour of the enemy's province where one of our armies, defending, has odds of 0.6+ against it.</summary>
    public static (Army army, int pid) holdGround(World s, Kingdom k, List<Army> arms, Army e)
    {
        var F = s.K(e.owner); var fm = F?.mods ?? new NumMap();
        Army best = null; int bestPid = -1; double bestO = 0.6;
        foreach (var n in s.provinces[e.loc].neighbors)
        {
            var q = s.provinces[n.id]; if (q.controller != k.id) continue;
            foreach (var a in arms)
            {
                var hops = Armies.pathHops(s, k.id, a.loc); if (hops[q.id] < 0 || hops[q.id] > 3) continue;
                double o = 1 - odds(fieldRatio(e.units, fm, a.units, k.mods, q, n.river) * LegendaryGeneral.edge(s, e) / LegendaryGeneral.edge(s, a));
                if (o > bestO) { bestO = o; best = a; bestPid = q.id; }
            }
        }
        return (best, bestPid);
    }
}

public static partial class Ai
{
    /// <summary>The class mix of all the realm's land armies (what it would march with).</summary>
    public static Mix realmMix(World s, Kingdom k)
    {
        var all = new NumMap();
        foreach (var a in Armies.armiesOf(s, k.id)) if (a.embarked == null && !Reinforce.isColumn(a)) foreach (var kv in a.units) all[kv.Key] = Or(all[kv.Key], 0) + kv.Value;
        return mixOf(all, k.mods);
    }
}
