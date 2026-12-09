namespace Imperium.Sim;

/// <summary>diplomacy/treaties.js. Part 1: lookups.</summary>
public static partial class Treaties
{
    public static Federation federationOf(World state, int kid) { foreach (var f in state.federations) if (f.members.Contains(kid)) return f; return null; }
}
