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
    public string kind; public object data; public string house; public string text; public string victory; public string @event; public string title;
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public double? deferUntil; // 2.2.3 "Decide later"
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

/// <summary>A realm's founding of its own faith and the wars it must survive (1.2).</summary>
public sealed class Founding { public string faith; public string old; public double day; public List<int> wars; public bool done; public double piety0; public string outcome; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

/// <summary>One intelligence report (state.intel[observer][target][kind]).</summary>
public sealed class IntelRec { public double day; public IntelData data; public double accuracy; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }
/// <summary>Union of the four report shapes (scout_military, scout_economy, scout_tech, scout_court); unused fields stay unset.</summary>
public sealed class IntelData
{
    public double? soldiers; public NumMap units; public List<FortIntel> forts; public double? armies;
    public double? gold, food, income, pop, foodNet;
    public NumMap techs; public string researching;
    public string ruler; public List<string> traits; public double? stability, legitimacy, warExhaustion; public string personality;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}
public sealed class FortIntel { public int pid; public double level; public double garrison; }

/// <summary>Settlers on their way to found a colony (state.colonyMissions).</summary>
public sealed class ColonyMission { public int id; public int owner; public int target; public double arrive; public double settlers; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

public sealed class VictoryAchieved { public string type; public double day; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

/// <summary>A player sea battle waiting for the Auto/Manual choice.</summary>
public sealed class PendingNaval { public int pid; public List<int> att; public List<int> def; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

/// <summary>1.4.6.6 AI conquest watch entry (security.js conquestRiseRate).</summary>
public sealed class AiConquest { public int pid; public int kid; public double day; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }
/// <summary>settings.aiDuel (tuning duel runs): odd/even realms think with a candidate knob set.</summary>
public sealed class AiDuel { public int? side; public NumMap candidate; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }
public sealed partial class Settings { public NumMap aiKnobs; public AiDuel aiDuel; }
public sealed partial class Province
{
    public bool investSetByPlayer; public bool focusSetByPlayer;
    // Memo slots for pure functions of the province's maps (keyed on map identity + version; never saved).
    internal sealed class PaidMemo { public Kingdom k; public NumMap b, g, t; public int bv, gv, tv; public NumMap r; }
    [System.Text.Json.Serialization.JsonIgnore] internal PaidMemo _paidMemo;
    internal struct SecMemo { public bool set, river, coastal; public double n, pop, cells, r, ms; public NumMap b; public int bv; public Kingdom k; public string culture, terrain; }
    [System.Text.Json.Serialization.JsonIgnore] internal SecMemo[] _secMemo;
    [System.Text.Json.Serialization.JsonIgnore] internal NumMap _maintB; [System.Text.Json.Serialization.JsonIgnore] internal int _maintV = -1; [System.Text.Json.Serialization.JsonIgnore] internal double _maint;
}
/// <summary>ai/war.js: an army being ferried over the sea (gather -> sail -> return).</summary>
public sealed class ArmyTransport { public int fleet; public int port; public int target; public string stage; public double since; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }
public sealed partial class War { public List<int> Side(string s) => s == "att" ? att : def; }
