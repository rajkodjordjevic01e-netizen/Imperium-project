namespace Imperium.Sim;

/// <summary>events/history.js: chronicle (permanent history), AI activity feed, player notifications.</summary>
public static class History
{
    const int MAX_HISTORY = 6000, MAX_NOTES = 300, MAX_ACTIVITY = 40;
    [ThreadStatic] static List<HistoryEntry> trimmedList; [ThreadStatic] static int trimmedCount;
    public static HistoryEntry chronicle(World state, string type, string text, IEnumerable<int> kingdoms = null, double importance = 2, NumMap extra = null)
    { using var __prof = Imperium.Core.Prof.S("chronicle");
        var ks = kingdoms as List<int> ?? (kingdoms != null ? new List<int>(kingdoms) : new List<int>()); // a live list stays live, as in JS (the entry shares the array)
        var e = new HistoryEntry { day = state.day, type = type, text = text, k = ks, imp = importance };
        if (extra != null) e.x = extra;
        state.history.Add(e);
        var st = state.stats ??= new WorldStats { yearly = new() };
        var counts = st.counts ??= new NumMap();
        counts[type] = counts[type] + 1;
        state.journal?.Event(state, e);
        if (state.history.Count > MAX_HISTORY)
        {
            int n = state.history.Count;
            if (ReferenceEquals(trimmedList, state.history) && trimmedCount == n - 1)
            {
                // Trimmed on the previous add: the same filter now only drops the one entry that just left the recent window.
                int i = n - MAX_HISTORY / 2; if (state.history[i].imp < 3) state.history.RemoveAt(i);
            }
            else
            {
                var keep = new List<HistoryEntry>(n);
                for (int i = 0; i < n; i++) { var h = state.history[i]; if (h.imp >= 3 || i > n - MAX_HISTORY / 2) keep.Add(h); }
                state.history = keep;
            }
            trimmedList = state.history; trimmedCount = state.history.Count;
        }
        if (state.playerId != null && state.kingdoms[state.playerId.Value].alive)
        {
            int pk = state.playerId.Value;
            if (ks.Contains(pk)) notify(state, text, importance >= 3 ? "major" : "info", type);
            else if (importance >= 3 && knows(state, pk, ks)) notify(state, text, "world", type);
        }
        return e;
    }
    static bool knows(World state, int pk, List<int> kingdoms)
    {
        var p = state.kingdoms[pk];
        foreach (var k in kingdoms) if (k == pk || (p.knownKingdoms != null && p.knownKingdoms[k])) return true;
        return false;
    }
    public static void notify(World state, string text, string kind = "info", string type = null, NumMap data = null)
    {
        state.notes.Add(new Note { id = state.nextId++, day = state.day, text = text, kind = kind, type = type, data = data, read = false });
        if (state.notes.Count > MAX_NOTES) state.notes.RemoveRange(0, state.notes.Count - MAX_NOTES);
    }
    public static void activity(World state, int kid, string text, string reason = null)
    {
        var k = state.kingdoms[kid];
        k.activity.Add(new KingdomsActivity { day = state.day, text = text, reason = reason });
        if (k.activity.Count > MAX_ACTIVITY) k.activity.RemoveRange(0, k.activity.Count - MAX_ACTIVITY);
    }
    /// <summary>2.0.3: a plain counter in stats.counts (no chronicle entry); with a realm, the player's share is also kept under "key.player".</summary>
    public static void bump(World state, string key, double n = 1, Kingdom k = null)
    {
        var counts = (state.stats ??= new WorldStats { yearly = new() }).counts ??= new NumMap();
        counts[key] = counts[key] + n;
        if (k?.isPlayer == true) counts[key + ".player"] = counts[key + ".player"] + n;
    }
    public static double eventCount(World state, string type) => state.stats?.counts?[type] ?? 0;
}
