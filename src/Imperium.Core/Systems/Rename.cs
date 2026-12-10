namespace Imperium.Sim;

/// <summary>2.0.2 (Rajko): the player may rename their provinces, realm, family (dynasty), heir and armies. Cosmetic only:
/// the new names are stored in the save and shown everywhere; nothing else changes.</summary>
public static class Rename
{
    public const int MAX = 40;
    public static string clean(string name) { var t = (name ?? "").Trim(); while (t.Contains("  ")) t = t.Replace("  ", " "); return t.Length > MAX ? t[..MAX].TrimEnd() : t; }
    static Res check(string t) => t.Length == 0 ? Res.No("Enter a name.") : Res.Ok();

    public static Res province(World s, Kingdom k, Province p, string name)
    {
        var t = clean(name); var r = check(t); if (!r.ok) return r;
        if (k == null || p.owner != k.id) return Res.No("You can only rename your own provinces.");
        p.name = t; return Res.Ok();
    }
    /// <summary>The realm's own name; the rank title in front of it ("Kingdom of ...") still follows its rank.</summary>
    public static Res realm(World s, Kingdom k, string name)
    {
        var t = clean(name); var r = check(t); if (!r.ok) return r;
        if (k.nameFixed || string.IsNullOrEmpty(k.@short)) k.name = t;
        else { k.@short = t; k.name = Ranks.rankedName(k, k.rank); }
        return Res.Ok();
    }
    /// <summary>The family name of the ruling dynasty: every member, living or dead, carries the new name.</summary>
    public static Res dynasty(World s, Kingdom k, string name)
    {
        var t = clean(name); var r = check(t); if (!r.ok) return r;
        string old = k.dynasty; if (string.IsNullOrEmpty(old)) return Res.No("This realm has no ruling dynasty.");
        if (t == old) return Res.Ok();
        foreach (var c in s.chars.Values()) if (c.dynasty == t) return Res.No("Another family already bears that name.");
        foreach (var c in s.chars.Values()) if (c.dynasty == old) c.dynasty = t;
        foreach (var x in s.kingdoms) { if (x == null) continue; if (x.dynasty == old) x.dynasty = t; if (x.rankDynasty == old) x.rankDynasty = t; if (x.dynastyName == old) x.dynastyName = t; }
        return Res.Ok();
    }
    /// <summary>A member of the player's own dynasty (the heir, or any kin).</summary>
    public static Res character(World s, Kingdom k, Character c, string name)
    {
        var t = clean(name); var r = check(t); if (!r.ok) return r;
        if (c == null || !c.alive || c.kingdomId != k.id || c.dynasty != k.dynasty) return Res.No("You can only rename members of your own dynasty.");
        c.name = t; return Res.Ok();
    }
    public static Res army(World s, Kingdom k, Army a, string name)
    {
        var t = clean(name); var r = check(t); if (!r.ok) return r;
        if (a == null || a.owner != k.id || a.fed != null) return Res.No("You can only rename your own armies.");
        a.name = t; return Res.Ok();
    }
}
