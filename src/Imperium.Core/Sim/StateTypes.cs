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
