namespace Imperium.Data;

/// <summary>2.0.1 (approved 2026-12-09): wood and iron scarcity milestones inside existing techs. They push the price
/// cap later in the century; they never remove scarcity. Effects are mods keys read by the economy.</summary>
public static class Milestones
{
    public sealed record M(string tech, int level, string name, string desc, (string key, double v)[] mods);
    public static readonly M[] ALL =
    {
        new("forestry", 5, "Coppicing", "Woods are cut in rotation and grow back: lumber camps suffer 25% less from crowding.", new[] { ("woodCrowd", 0.25) }),
        new("forestry", 8, "Water sawmills", "+10% wood in provinces on a river.", new[] { ("riverWood", 0.10) }),
        new("mining", 5, "Shaft mining", "Deeper shafts: iron mines suffer 25% less from crowding.", new[] { ("ironCrowd", 0.25) }),
        new("mining", 8, "Blast furnaces", "+10% iron, but the furnaces burn 0.1 wood for every iron mined (no wood, no bonus).", new[] { ("iron", 0.10), ("charcoal", 0.10) }),
        new("smithing", 5, "Fine smithing", "Units and buildings need 10% less iron.", new[] { ("ironCost", -0.10) }),
        new("architecture", 5, "Stone building", "Buildings use 25% less wood and as much more stone.", new[] { ("woodToStone", 0.25) }),
    };
    public static void apply(Kingdom k, Modifiers.Put put)
    {
        foreach (var m in ALL) if (k.techs[m.tech] >= m.level) foreach (var (key, v) in m.mods) put($"tech {m.tech} {m.level}: {m.name}", key, v);
    }
    public static IEnumerable<M> of(string tech) { foreach (var m in ALL) if (m.tech == tech) yield return m; }
    static double mod(Kingdom k, string key) => k?.mods != null && k.mods.Has(key) ? k.mods[key] : 0;
    /// <summary>Crowding room multiplier for a work sector (Coppicing, Shaft mining).</summary>
    public static double crowdMult(Kingdom k, string sector) => sector == "lumber_mill" ? 1 + mod(k, "woodCrowd") : sector == "iron_mine" ? 1 + mod(k, "ironCrowd") : 1;
    /// <summary>Yield multiplier for a work sector in this province (Water sawmills).</summary>
    public static double yieldMult(Kingdom k, Province p, string sector) => sector == "lumber_mill" && p.river ? 1 + mod(k, "riverWood") : 1;
    public static double charcoal(Kingdom k) => mod(k, "charcoal");
    public static double ironCost(Kingdom k) => Math.Max(0, 1 + mod(k, "ironCost"));
    public static double woodToStone(Kingdom k) => mod(k, "woodToStone");
    /// <summary>Fine smithing (less iron) and, for buildings, Stone building (wood moved to stone). Changes the map in place.</summary>
    public static void adjustCost(Kingdom k, NumMap c, bool building)
    {
        if (c.Has("iron") && c["iron"] > 0) { double f = ironCost(k); if (f != 1) c["iron"] = Js.Round(c["iron"] * f); }
        if (building && c.Has("wood") && c["wood"] > 0) { double sh = woodToStone(k); if (sh > 0) { double moved = Js.Round(c["wood"] * sh); c["wood"] -= moved; c["stone"] = (c.Has("stone") ? c["stone"] : 0) + moved; } }
    }
}
