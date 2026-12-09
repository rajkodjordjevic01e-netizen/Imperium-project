namespace Imperium.Sim;

/// <summary>military/armies.js. Part 1: Arsenal upkeep.</summary>
public static partial class Armies
{
    public static double arsenalUpkeepCut(World state, Kingdom k)
    {
        double L = 0;
        foreach (var pid in k.provinces) L = Math.Max(L, Economy.lvl(state.provinces[pid], "arsenal"));
        return Math.Min(ARSENAL["upkeepCutMax"], L * ARSENAL["upkeepCut"]);
    }
}
