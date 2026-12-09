namespace Imperium.Sim;

/// <summary>dev/usage.js: how often AI realms use each mechanic (stats.aiUse).</summary>
public static class Usage
{
    public static void aiUse(World state, Kingdom k, string key, double n = 1)
    {
        if (k == null || !aiControlled(k)) return;
        var st = state.stats ??= new WorldStats { yearly = new() };
        var u = st.aiUse ??= new OMap<AiUseRec>();
        var r = u[key]; if (r == null) u[key] = r = new AiUseRec { n = 0, by = new NumMap() };
        r.n += n; r.by[k.personality] = Or(r.by[k.personality], 0) + n;
    }
}
