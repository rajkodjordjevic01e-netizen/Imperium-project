namespace Imperium.Sim;

/// <summary>2.2.3 (Rajko): a notification when a member of the player's dynasty, or an official the player installed
/// (governor, general, admiral, spymaster), dies: name, post and cause. Genversion 4+ worlds only.</summary>
public static class DeathNotice
{
    static readonly Dictionary<string, string> CAUSE = new()
    {
        ["old_age"] = "of old age", ["age"] = "of old age", ["natural"] = "of natural causes", ["natural causes"] = "of natural causes", ["illness"] = "of illness", ["disease"] = "of disease", ["plague"] = "of the plague",
        ["battle"] = "in battle", ["assassination"] = "by an assassin's hand", ["executed"] = "by execution", ["childbirth"] = "in childbirth", ["accident"] = "in an accident",
    };
    public static string causeText(string cause) => cause != null && CAUSE.TryGetValue(cause, out var t) ? t : "";
    public static string postText(World s, Kingdom P, Character c, Post post)
    {
        if (post?.type == "ruler") return "ruler";
        if (post?.type == "governor" && post.pid is int pid && pid >= 0 && pid < s.provinces.Count) return $"governor of {s.provinces[pid].name}";
        if (post?.type == "general") return post.army is int a && s.armies[a] is Army ar ? $"general of {ar.name}" : "general";
        if (post?.type == "admiral") return post.fleet is int f && s.fleets?[f] is Fleet fl ? $"admiral of {fl.name}" : "admiral";
        if (P.spymaster == c.id) return "spymaster";
        return null;
    }
    /// <summary>Call while the character's post is still set.</summary>
    public static void onDeath(World s, Character c, string cause, Post post)
    {
        if (s.genVersion < 4 || c == null || s.playerId is not int pid || s.K(pid) is not Kingdom P || !P.alive) return;
        bool kin = !string.IsNullOrEmpty(P.dynasty) && c.dynasty == P.dynasty;
        string what = c.kingdomId == P.id ? postText(s, P, c, post) : null;
        bool official = what != null;
        if (!kin && !official) return;
        string role = what ?? (kin ? "of your dynasty" : null);
        string age = c.born <= s.day ? $", aged {Str(Math.Floor((s.day - c.born) / DAYS_PER_YEAR))}" : "";
        string how = causeText(cause);
        string text = what != null ? $"{c.name}, {what}{(kin ? " and of your dynasty" : "")}{age}, has died{(how != "" ? " " + how : "")}."
                                   : $"{c.name} of your dynasty{age} has died{(how != "" ? " " + how : "")}.";
        History.notify(s, text, "bad", "death");
    }
}
