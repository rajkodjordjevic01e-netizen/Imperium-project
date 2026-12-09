namespace Imperium.Sim;

// TEMPORARY (P3): signatures of AI functions the systems call. Replaced by the real ports in P4; throwing keeps a
// missing port from silently changing results.
public static partial class AiAnswers
{
    public static bool answerCall(World state, Kingdom K, int caller, int? enemyLeader, int wars) => throw new NotImplementedException("AI port (P4)");
    public static bool houseDemand(World state, Kingdom k, House h, HouseDemand d) => throw new NotImplementedException("AI port (P4)");
    public static double? judgeDemand(World state, int kid, int target, string kind, object data) => throw new NotImplementedException("AI port (P4)");
    public static double? judgePeace(World state, War w, int judge, PeaceTerms terms) => throw new NotImplementedException("AI port (P4)");
    public static double judgeProposal(World state, Kingdom T, Kingdom F, string type, ProposalData data) => throw new NotImplementedException("AI port (P4)");
    public static Prisoners.Choice prisonerChoice(World state, Kingdom k, ReportsPrisoners pr) => throw new NotImplementedException("AI port (P4)");
    public static string vassalType(World state, Kingdom O, Kingdom V) => throw new NotImplementedException("AI port (P4)");
    public static void warEnded(World state, War w, PeaceTerms terms, string winner) => throw new NotImplementedException("AI port (P4)");
}
public static partial class AiMemory { public static void rememberLoss(World state, int kid, int pid) => throw new NotImplementedException("AI port (P4)"); }
public static partial class AiRival { public static void aiRivalMonthly(World state, Kingdom k) => throw new NotImplementedException("AI port (P4)"); }
public static partial class AiAnswers { public static int eventChoice(World state, Kingdom k, Events.EventDef ev, QueuedEvent data) => throw new NotImplementedException("AI port (P4)"); }
public static partial class AiBrain { public static void aiDay(World state, Rng rng) => throw new NotImplementedException("AI port (P4)"); }
