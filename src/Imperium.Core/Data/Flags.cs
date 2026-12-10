namespace Imperium.Data;

/// <summary>data/flags.js (sim part): deterministic flag generation.</summary>
public static class Flags
{
    public static readonly string[] COLOR_IDS = { "red", "blue", "green", "black", "purple", "orange", "teal", "maroon", "white", "gold", "sky", "grey" };
    static readonly HashSet<string> LIGHT = new() { "white", "gold", "sky", "grey" };
    public static readonly string[] DIVISION_IDS = { "plain", "pale", "fess", "quarterly", "cross", "saltire", "chief", "bend", "border", "stripes" };
    public static readonly string[] SYMBOL_IDS = { "none", "crown", "star", "moon", "tower", "sword", "sun", "key", "tree", "cross", "lily", "horse", "boar", "anchor", "eagle", "wheel" };
    public static Imperium.Sim.Flag generateFlag(string seed, int id, HashSet<string> taken)
    {
        var rng = new Rng(Rng.HashString($"flag:{seed}:{id}"));
        var ids = COLOR_IDS.ToList();
        for (int tries = 0; tries < 12; tries++)
        {
            var c1 = rng.Pick(ids);
            var pool = ids.Where(c => c != c1 && LIGHT.Contains(c) != LIGHT.Contains(c1)).ToList();
            var c2 = rng.Pick(pool);
            var div = rng.Chance(0.25) ? "plain" : rng.Pick(DIVISION_IDS);
            var sym = rng.Chance(0.12) ? "none" : rng.Pick(SYMBOL_IDS.Where(x => x != "none").ToList());
            var symColor = div == "plain" ? c2 : rng.Pick(ids.Where(c => LIGHT.Contains(c) != LIGHT.Contains(c1)).ToList());
            var f = new Imperium.Sim.Flag { colors = new() { c1, c2 }, div = div, sym = sym, symColor = symColor };
            if (taken == null || !taken.Contains(flagKey(f))) { taken?.Add(flagKey(f)); return f; }
        }
        return new Imperium.Sim.Flag { colors = new() { "red", "white" }, div = "pale", sym = "star", symColor = "gold" };
    }
    public static string flagKey(Imperium.Sim.Flag f) => $"{f.colors[0]}|{f.colors[1]}|{f.div}|{f.sym}|{f.symColor}";
}
