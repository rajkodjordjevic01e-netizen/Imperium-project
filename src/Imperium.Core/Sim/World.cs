namespace Imperium.Sim;

public sealed partial class World
{
    /// <summary>Rebuild derived data after a load (indexes, caches). Saves hold only primary state.</summary>
    public void AfterLoad()
    {
    }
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
    /// <summary>1.4.7 PEACE_STATS: the province's last economy while not occupied (not saved).</summary>
    [System.Text.Json.Serialization.JsonIgnore] public ProvinceStats peaceStats;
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
