using System.Text.Json;
using System.Text.Json.Serialization;
namespace Imperium.Sim;

/// <summary>Hand-typed state shapes the schema scan could not infer (no sample in the test saves).</summary>
public sealed class CustomFaith
{
    public string name; public string color; public List<string> tenets; public int founder; public double day; public string from;
    public FaithIdentity identity;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}
public sealed class FaithIdentity
{
    public NumMap mods; public double holyWarCostMult = 1; public string desc;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}
/// <summary>Peace terms (1.4.7 peace table): { winner, clauses }; old single-term objects keep type/provinces/gold.</summary>
public sealed class PeaceTerms
{
    public string winner; public List<Clause> clauses;
    public string type; public List<int> provinces; public double? gold;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
    public PeaceTerms Copy() => (PeaceTerms)MemberwiseClone();
}
/// <summary>One peace clause: cede, gold, reparations, vassalize, break_alliance, leave_*, release_*, humiliate, prisoners, claims, independence.</summary>
public sealed class Clause
{
    public string type; public int? province; public double? gold; public double? years; public int? with; public int? vassal; public int? target;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
    public Clause Copy() => (Clause)MemberwiseClone();
}
/// <summary>A request waiting for the player (state.pending): call_to_arms, offers, demands...</summary>
public sealed class PendingItem
{
    public int id; public string type; public int? war; public string side; public int? from; public double day;
    public string kind; public object data; public string house; public string text;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed class FedLoan { public int kid; public double principal; public double monthly; public double left; public double day; }
public sealed class FedTerm { public int kid; public double until; }

/// <summary>Data of a diplomatic proposal or demand waiting for the player.</summary>
public sealed class ProposalData { public int? war; public double? rate; public PeaceTerms terms; public int? target; public int? pid; public double? gold; public int? rel; public string name; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

public sealed class AiUseRec { public double n; public NumMap by; }

public sealed class QueuedEvent { public int kid; public string type; public int? @char; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

/// <summary>A player battle waiting for the Auto/Manual choice.</summary>
public sealed class PendingBattle { public int pid; public List<int> att; public List<int> def; public string kind; public int? defOwner; public double day; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

public sealed partial class BattleReport { public BattleReport Shallow() => (BattleReport)MemberwiseClone(); }

public sealed class HouseDemand { public string kind; public double until; public double? gold; public int? pid; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }
public sealed class HouseMarriage { public int a; public int b; public double bonus; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

/// <summary>A private war between two noble houses of one realm (1.4).</summary>
public sealed class PrivateWar { public int id; public int kid; public string a; public string b; public double start; public double score; public string crown; public string backed; public double menA; public double menB; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }
