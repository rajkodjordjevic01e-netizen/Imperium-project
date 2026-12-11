namespace Imperium.Sim;

/// <summary>
/// 2.0.4 sea blockade (Rajko). A hostile fleet with at least one warship lying in an enemy coastal province's port blockades it:
/// a besieged garrison there eats its supplies twice as fast (an open port gets +50% starting supplies instead), the port's sea trade
/// and shipyard stop, the province loses 25% of its trade income and 1 happiness a month. Only a sea battle breaks it.
/// </summary>
public static class Blockade
{
    public const double SIEGE_DRAIN = 2, OPEN_PORT_SUPPLIES = 1.5, TRADE_LOSS = 0.25, HAPPY_PER_MONTH = 1, WAR_SCORE = 5;

    /// <summary>Blockaded ports (province id -> blockading realm), rebuilt from the fleets on demand; never saved.</summary>
    public sealed class Cache { public double day = double.NaN; public Dictionary<int, int> by = new(); }
    static readonly object gate = new();

    /// <summary>Recomputed when the day changes or after fleets moved (Invalidate).</summary>
    public static Dictionary<int, int> map(World state)
    {
        var c = state._blockade;
        if (c != null && c.day == state.day) return c.by;
        lock (gate)
        {
            c = state._blockade;
            if (c != null && c.day == state.day) return c.by;
            var by = new Dictionary<int, int>();
            if (state.fleets != null)
                foreach (var f in state.fleets.Values())
                {
                    if (f.path.Count > 0 || f.task?.type == "retreat" || Fleets.shipCount(f) < 1) continue;
                    var p = state.provinces[f.loc];
                    if (!p.coastal || p.controller is not int ctl || by.ContainsKey(p.id)) continue;
                    if (Fleets.navalHostile(state, f.owner, ctl)) by[p.id] = f.owner;
                }
            if (!ReadScope.On) state._blockade = new Cache { day = state.day, by = by }; // screens never fill the cache
            return by;
        }
    }
    public static void Invalidate(World state) => state._blockade = null;
    public static bool isBlockaded(World state, Province p) => p.coastal && map(state).ContainsKey(p.id);
    public static int? blockader(World state, Province p) => p.coastal && map(state).TryGetValue(p.id, out var k) ? k : null;

    /// <summary>Daily, after the fleets moved and fought: journal port-days, notes on start/end for the player, monthly happiness loss.</summary>
    public static void tick(World state)
    {
        var prev = state._blockade?.by; Invalidate(state);
        var now = map(state);
        bool month = Util.isMonthStart(state.day);
        foreach (var kv in now)
        {
            var p = state.provinces[kv.Key]; var victim = state.K(p.controller);
            History.bump(state, "naval.blockadeDays", 1, victim);
            if (state.K(kv.Value)?.isPlayer == true) History.bump(state, "naval.blockadeDays.byPlayer", 1);
            if (month) p.happiness = Math.Max(0, p.happiness - HAPPY_PER_MONTH);
            if (prev != null && !prev.ContainsKey(p.id))
            {
                History.bump(state, "naval.blockades", 1, victim);
                var B = state.K(kv.Value); string bn = B?.name ?? "Pirates";
                if (victim?.isPlayer == true) History.notify(state, $"{bn} blockades the port of {p.name}: its sea trade and shipyard have stopped.", "warning", "fleet", NumMap.Of(("pid", (double)p.id)));
                else if (B?.isPlayer == true) History.notify(state, $"Our fleet blockades the port of {p.name}.", "info", "fleet", NumMap.Of(("pid", (double)p.id)));
            }
        }
        if (prev != null)
            foreach (var pid in prev.Keys)
                if (!now.ContainsKey(pid) && state.K(state.provinces[pid].controller)?.isPlayer == true)
                    History.notify(state, $"The blockade of {state.provinces[pid].name} is lifted.", "good", "fleet", NumMap.Of(("pid", (double)pid)));
    }
}

public sealed partial class World
{
    [System.Text.Json.Serialization.JsonIgnore] public Blockade.Cache _blockade;
}
