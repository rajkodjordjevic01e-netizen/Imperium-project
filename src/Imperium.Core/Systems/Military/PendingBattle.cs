namespace Imperium.Sim;

/// <summary>1.4.7 military/armies.js pendingBattleInfo / resolvePendingBattle: the player's "Auto-resolve or Manual" choice.</summary>
public static partial class Armies
{
    public sealed class SideInfo { public int kid; public NumMap units; public NumMap mods; public Character general; public string formation; public double morale; }
    public sealed class PendingInfo
    {
        public Province p; public List<Army> att, def; public int aK; public int? dK; public bool siege; public double fortLevel, wallRatio;
        public SideInfo attacker, defender; public int playerSide;
    }

    /// <summary>Everything the battle prompt and the tactical view need about the pending battle (null when it no longer stands).</summary>
    public static PendingInfo pendingBattleInfo(World state)
    {
        var pb = state.pendingBattle; if (pb == null) return null;
        var p = state.provinces[pb.pid];
        var att = pb.att.Select(id => state.armies[id]).Where(a => a != null).ToList();
        var def = pb.def.Select(id => state.armies[id]).Where(a => a != null).ToList();
        if (att.Count == 0) return null;
        int aK = att[0].owner; int? dK = def.Count > 0 ? def[0].owner : (pb.defOwner ?? p.controller);
        bool siege = pb.kind == "siege";
        double fl = Economy.lvl(p, "fortress"); var fs = Units.fortressStats(fl);
        var defUnits = sumUnits(def);
        if (siege && p.garrison != null) foreach (var kv in p.garrison) defUnits[kv.Key] = Or(defUnits[kv.Key], 0) + kv.Value;
        SideInfo Side(int? kid, List<Army> list, NumMap units) => new()
        {
            kid = kid ?? BARBARIAN, units = units, mods = kid != null && kid >= 0 ? state.kingdoms[kid.Value].mods : sideMods(state, BARBARIAN), general = bestGeneral(state, list),
            formation = list.Count > 0 && !string.IsNullOrEmpty(list[0].formation) ? list[0].formation : "balanced", morale = list.Count > 0 ? avgMorale(list) : 100,
        };
        return new PendingInfo
        {
            p = p, att = att, def = def, aK = aK, dK = dK, siege = siege, fortLevel = fl,
            wallRatio = siege && p.siege != null ? Math.Clamp(p.wallHp / Math.Max(1, p.siege.wallMax > 0 ? p.siege.wallMax : fs.wallHp), 0, 1) : 1,
            attacker = Side(aK, att, sumUnits(att)), defender = Side(dK, def, defUnits),
            playerSide = aK == state.playerId || att.Any(a => a.owner == state.playerId) ? 0 : 1,
        };
    }

    /// <summary>Resolve the pending battle: result null = auto-resolve, or a finished tactical battle (Battle.Tactical.ToResult).</summary>
    public static BattleReport resolvePendingBattle(World state, Rng rng, BattleReport result = null)
    {
        var info = pendingBattleInfo(state); var pb = state.pendingBattle; state.pendingBattle = null;
        if (info == null) return null;
        var p = info.p;
        if (info.siege)
        {
            double fl = Economy.lvl(p, "fortress"); var fs = Units.fortressStats(fl);
            double wallMax = p.siege?.wallMax ?? fs.wallHp, towers = p.siege?.towers ?? fs.towers;
            if (result?.extra != null && result.extra.TryGetValue("wallDamage", out var wd) && result.extra.TryGetValue("wallTotal", out var wt) && wt.GetDouble() > 0)
                p.wallHp = Math.Max(0, p.wallHp - wallMax * wd.GetDouble() / wt.GetDouble());
            var res = battle(state, p, info.att, new List<Army>(), rng, new BattleOpts { garrison = p.garrison, fort = new Combat.Fort { level = fl, wallHp = p.wallHp, wallMax = wallMax, towers = towers, defBonus = fs.defBonus }, defOwner = pb.defOwner, auto = true, result = result });
            if (res != null && (res.winner == "attacker" || Economy.garrisonSize(p) == 0)) capture(state, info.att.FirstOrDefault(a => state.armies[a.id] != null) ?? info.att[0], p, rng);
            return res;
        }
        return battle(state, p, info.att, info.def, rng, new BattleOpts { auto = true, result = result });
    }
}

public static partial class Fleets
{
    /// <summary>naval.js resolvePendingNaval (auto-resolve; the manual naval view passes its result later).</summary>
    public static BattleReport resolvePendingNaval(World state, Rng rng)
    {
        var pn = state.pendingNaval; state.pendingNaval = null; if (pn == null) return null;
        var att = pn.att.Select(id => state.fleets[id]).Where(f => f != null).ToList(); var def = pn.def.Select(id => state.fleets[id]).Where(f => f != null).ToList();
        if (att.Count == 0 || def.Count == 0) return null;
        return navalBattle(state, pn.pid, att, def, rng);
    }
}
