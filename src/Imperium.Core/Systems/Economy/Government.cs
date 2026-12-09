namespace Imperium.Sim;

/// <summary>economy/government.js: reform rules (the AI and the realm screen both call these).</summary>
public static class Government
{
    public static bool govRequirementsMet(World state, Kingdom k, string g)
    {
        if (GOVERNMENTS[g].tribesOnly && !k.tribal) return false;
        var req = GOVERNMENTS[g].req; if (req == null) return true;
        if (req.techs != null) foreach (var kv in req.techs) if (Or(k.techs[kv.Key], 0) < kv.Value) return false;
        if (req.buildings != null) foreach (var kv in req.buildings) if (Economy.lvl(state.provinces[k.capital], kv.Key) < kv.Value) return false;
        if (req.loyalHouses is double lh && lh != 0 && !Houses.commonwealthReady(state, k)) return false;
        return true;
    }
    public static (bool ok, string reason) canChangeGovernment(World state, Kingdom k, string g)
    {
        if (GOVERNMENTS[g] == null || g == k.government) return (false, "Already in place.");
        if (!govRequirementsMet(state, k, g)) return (false, "Requirements not met.");
        if (state.day - k.govChanged < GOV_CHANGE.cooldownDays) return (false, $"Reforms are possible once every {Str(Round(GOV_CHANGE.cooldownDays / DPY))} years.");
        if (k.res["gold"] < GOV_CHANGE.cost["gold"]) return (false, $"Requires {Str(GOV_CHANGE.cost["gold"])} gold.");
        return (true, null);
    }
    public static (bool ok, string reason) changeGovernment(World state, Kingdom k, string g)
    {
        var c = canChangeGovernment(state, k, g); if (!c.ok) return c;
        k.res["gold"] -= GOV_CHANGE.cost["gold"]; k.government = g; k.modsDirty = true; k.govChanged = state.day; k.stability = Math.Max(0, k.stability - GOV_CHANGE.stabilityHit);
        History.chronicle(state, "government", $"{k.name} became a {GOVERNMENTS[g].name}.", new[] { k.id }, 3);
        return (true, null);
    }
}
