namespace Imperium.Sim;

/// <summary>faith/faith.js. Part 1: identity bonuses.</summary>
public static partial class Faith
{
    /// <summary>FAITH_IDENTITY[religion] || state.customFaiths?.[religion]?.identity, as mods (modifiers.js).</summary>
    public static NumMap identityMods(World state, string religion)
    {
        var fid = FAITH_IDENTITY[religion]; if (fid != null) return fid.mods;
        return state.customFaiths?[religion]?.identity?.mods;
    }
}
