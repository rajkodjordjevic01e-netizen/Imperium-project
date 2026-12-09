namespace Imperium.Sim;

/// <summary>naval/fleets.js. Part 1: queries and upkeep.</summary>
public static partial class Fleets
{
    public static List<Fleet> fleetsOf(World state, int kid) { var r = new List<Fleet>(); if (state.fleets != null) foreach (var f in state.fleets.ValuesFast()) if (f.owner == kid) r.Add(f); return r; }
    public static List<Fleet> fleetsAt(World state, int pid) { var r = new List<Fleet>(); if (state.fleets != null) foreach (var f in state.fleets.ValuesFast()) if (f.loc == pid) r.Add(f); return r; }
    public static double shipCount(Fleet f) { double s = 0; foreach (var t in SHIP_TYPES) s += Or(f.ships[t], 0); return s; }
    public static double capacity(Fleet f) { double s = 0; foreach (var t in SHIP_TYPES) s += Or(f.ships[t], 0) * SHIPS[t].carry; return s; }
    public static double fleetUpkeepDaily(World state, Kingdom k)
    {
        double g = 0; foreach (var f in fleetsOf(state, k.id)) foreach (var t in SHIP_TYPES) g += Or(f.ships[t], 0) * SHIPS[t].upkeep;
        return g / 30;
    }
}
