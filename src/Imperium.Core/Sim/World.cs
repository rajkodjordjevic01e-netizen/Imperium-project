namespace Imperium.Sim;

public sealed partial class World
{
    /// <summary>Rebuild derived data after a load (indexes, caches). Saves hold only primary state.</summary>
    public void AfterLoad()
    {
        // 1.4.7 never saved PEACE_STATS, so parity runs must forget it on load; normal mode keeps it (G5: save/load/continue is exact)
        if (!Cadence.Normal(this)) foreach (var p in provinces) p.peaceStats = null;
        // stats.workers is the province's live worker map (an alias, as in 1.4.7); a load must restore the alias, not a frozen copy
        else foreach (var p in provinces) { if (p.peaceStats != null) p.peaceStats.workers = p.workers; if (p.stats != null) p.stats.workers = p.workers; }
    }
    /// <summary>"normal" = 2.0 rules (per-system dice, staggered monthly work, threads); null = parity with 1.4.7.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public string simMode;
}

public interface IJournalHook { void Event(World state, HistoryEntry e); }
public sealed partial class World
{
    /// <summary>Run Journal hook (headless runs only, never saved).</summary>
    [System.Text.Json.Serialization.JsonIgnore] public IJournalHook journal;
}

/// <summary>Per-day house index (houses.js state._hx; not saved).</summary>
public sealed class HouseIndex { public int day; public OMap<House> houses; public Dictionary<int, List<House>> byK = new(); }
public sealed partial class World
{
    [System.Text.Json.Serialization.JsonIgnore] public HouseIndex _hx;
}
public sealed partial class Province
{
    /// <summary>1.4.7 PEACE_STATS: the province's last economy while not occupied (saved in normal mode only; cleared on load in parity mode).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public ProvinceStats peaceStats;
}
public sealed partial class KingdomsResearch
{
    /// <summary>k.research[track] (JS reads the track by name).</summary>
    public ResearchSlot this[string tr]
    {
        get => tr == "civil" ? civil : tr == "military" ? military : null;
        set { if (tr == "civil") civil = value; else if (tr == "military") military = value; }
    }
}
public sealed partial class Kingdom
{
    /// <summary>k.matIndex ?? 1 (older saves lack it; the C# field reads 0 when absent).</summary>
    public double matIndexOr1() => matIndex == 0 ? 1 : matIndex;
}
public sealed partial class World
{
    /// <summary>state.kingdoms[id] with JS semantics: undefined (null) for null, -1 (barbarians) or out of range.</summary>
    public Kingdom K(int? id) => id is int i && i >= 0 && i < kingdoms.Count ? kingdoms[i] : null;
}
/// <summary>The { ok, reason, msg } result most JS actions return.</summary>
public class Res
{
    public bool ok; public string reason; public string msg;
    public static Res Ok(string msg = null) => new() { ok = true, msg = msg };
    public static Res No(string reason) => new() { ok = false, reason = reason };
}
public sealed partial class Province
{
    /// <summary>p.conqueredDay ?? d (the field is always set in 1.4.7 saves).</summary>
    public double conqueredDayOr(double d) => double.IsNaN(conqueredDay) ? d : conqueredDay;
}

/// <summary>actions.js state._cache: per-day military power and threats (not saved).</summary>
public sealed class PowerCache { public double day; public Dictionary<int, double> power = new(); public Dictionary<int, List<int>> threats = new(); }
public sealed partial class World
{
    [System.Text.Json.Serialization.JsonIgnore] public PowerCache _cache;
    /// <summary>engine.js: state.diffParams (DIFFICULTY + AI_DIFFICULTY of the chosen level; not saved).</summary>
    [System.Text.Json.Serialization.JsonIgnore] public NumMap diffParams;
}

/// <summary>characters.js state._chx: per-day index of living characters (not saved).</summary>
/// <summary>
/// Living characters by realm and by house, in id order. JS rebuilt this once a day (and appended characters born that day);
/// 2.0 keeps it and, at the first use each day, applies only the characters whose realm, house or life changed since
/// (they stay where they were until then, exactly like the JS daily snapshot).
/// </summary>
public sealed class CharIndex
{
    public int day; public IdMap<Character> chars; public List<Character> all = new(); public Dictionary<int, List<Character>> byK = new(); public Dictionary<string, List<Character>> byH = new();
    internal readonly List<Character> pending = new();
    internal void Touch(Character c) { if (!c._ixPending) { c._ixPending = true; pending.Add(c); } }
}
public sealed partial class World
{
    [System.Text.Json.Serialization.JsonIgnore] public CharIndex _chx;
    [System.Text.Json.Serialization.JsonIgnore] public Treaties.AllyCache _allyCache;
    [System.Text.Json.Serialization.JsonIgnore] public Relations.RelIdx _relIdx;
    [System.Text.Json.Serialization.JsonIgnore] public Armies.OwnerIndex _armyIdx;
    /// <summary>newgame.js: true while the world is being generated (characters may appear from nothing).</summary>
    public bool genesisOpen;
}

/// <summary>newgame.js state._ncache: per-day realm neighbours (not saved).</summary>
public sealed class NeighborCache { public double day; public Dictionary<int, List<int>> n = new(); }
public sealed partial class World
{
    [System.Text.Json.Serialization.JsonIgnore] public NeighborCache _ncache;
}
/// <summary>Per-day fog vision cache (fog.js WeakMap; not saved).</summary>
public sealed class VisionCache { public int day; public Dictionary<int, byte[]> m = new(); }
public sealed partial class World
{
    [System.Text.Json.Serialization.JsonIgnore] public VisionCache _vision;
}
