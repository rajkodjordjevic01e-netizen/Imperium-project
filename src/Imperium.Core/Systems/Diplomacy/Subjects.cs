namespace Imperium.Sim;

/// <summary>diplomacy/subjects.js. Part 1: vassal types and realm modifiers.</summary>
public static partial class Subjects
{
    public static string vtypeOf(Treaty t) => t?.data?.vtype != null && VASSAL_TYPES[t.data.vtype] != null ? t.data.vtype : "feudal";
    public static double tributeRate(Treaty t) => Math.Max(0, VASSAL_TYPES[vtypeOf(t)].rate + Or(t.data.rateAdj, 0));
    public static void subjectMods(World state, Kingdom k, Modifiers.Put put)
    {
        Treaty t = null; foreach (var x in state.treaties) if (x.type == "vassal" && x.b == k.id) { t = x; break; }
        if (t != null && vtypeOf(t) == "march") put("March vassal", "unitHp", VASSAL_TYPES["march"].defense ?? double.NaN);
        var f = Treaties.federationOf(state, k.id);
        if (f != null) { bool ft = FedRules.hasMilestone(f, FED.at["freeTrade"]); put(ft ? "Federation: no market fee (vault 2)" : "Federation common market", "marketFee", -Market.baseFee * (ft ? 1 : FEDERATION.marketFee)); }
        if (f != null && FedRules.hasMilestone(f, FED.at["trade"])) put("Federation trade (vault 9)", "trade", FED.trade);
    }
}
