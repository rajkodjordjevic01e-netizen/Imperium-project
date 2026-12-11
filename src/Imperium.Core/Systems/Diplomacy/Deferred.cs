namespace Imperium.Sim;

/// <summary>
/// 2.2.3 "Decide later" (Rajko 2026-12-11). Non-urgent decisions (diplomatic proposals and demands, marriage offers, calls to
/// arms, noble house demands) can be set aside for up to 30 days. A set-aside item no longer pops up; the player reopens it
/// from Diplomacy > Review. When the 30 days run out the default applies: the proposal, demand or call is refused, and the
/// player is told. Events with choices, battles, prisoners and victories cannot be set aside.
/// </summary>
public static class Deferred
{
    public const double DAYS = 30;
    public static bool canDefer(PendingItem p) => p != null && p.deferUntil == null && p.type is "proposal" or "call_to_arms" or "house_demand";
    public static bool isDeferred(World s, PendingItem p) => p.deferUntil is double d && d > s.day;
    public static Res defer(World s, int pendingId)
    {
        var p = s.pending.FirstOrDefault(x => x.id == pendingId);
        if (p == null || !canDefer(p)) return Res.No("This cannot wait.");
        p.deferUntil = s.day + DAYS;
        return Res.Ok($"Set aside: decide within {Str(DAYS)} days (Diplomacy > Review).");
    }
    public static string label(World s, PendingItem p)
    {
        string from = p.from is int f && s.K(f) is Kingdom K ? K.name : null;
        return p.type switch
        {
            "call_to_arms" => $"the call to arms from {from ?? "an ally"}",
            "house_demand" => "the noble house's demand",
            _ => $"the {(Actions.ACTIONS[p.kind ?? ""]?.name ?? p.kind ?? "proposal").ToLowerInvariant()} from {from ?? "a realm"}",
        };
    }
    /// <summary>Daily: set-aside items whose 30 days ran out are refused.</summary>
    public static void tick(World s)
    {
        if (s.genVersion < 4 || s.pending == null || s.pending.Count == 0) return;
        foreach (var p in s.pending.Where(x => x.deferUntil is double d && d <= s.day).ToList())
        {
            string what = label(s, p);
            if (p.type == "house_demand")
            {
                var h = Houses.houseOf(s, p.house); var me = s.K(s.playerId ?? -1);
                if (h != null && me != null && h.demand != null) Houses.answerDemand(s, me, h, false);
                s.pending.Remove(p);
            }
            else Actions.answerPending(s, p.id, false, new Rng($"{s.seed}:defer:{s.day}:{p.id}"));
            History.notify(s, $"You did not decide in time: {what} was refused.", "warn", "diplomacy");
        }
    }
}
