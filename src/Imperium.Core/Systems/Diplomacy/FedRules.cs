namespace Imperium.Sim;

/// <summary>diplomacy/federation.js. Part 1: vault levels (class named FedRules: Federation is the state type).</summary>
public static partial class FedRules
{
    public static double fedLevel(Federation f) => Or(f?.vault?.level ?? 0, 0);
    public static bool hasMilestone(Federation f, double lvl) => fedLevel(f) >= lvl;
}
