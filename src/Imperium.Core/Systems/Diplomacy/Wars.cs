namespace Imperium.Sim;

/// <summary>diplomacy/wars.js. Part 1: queries.</summary>
public static partial class Wars
{
    public static bool inWar(War w, int kid) => w.att.Contains(kid) || w.def.Contains(kid);
    /// <summary>Is the realm in any active war (the many inline `state.wars.some(...)` checks).</summary>
    public static bool atWar(World state, int kid) { foreach (var w in state.wars) if (w.active && inWar(w, kid)) return true; return false; }
}
