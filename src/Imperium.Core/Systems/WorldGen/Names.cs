using System.Text.RegularExpressions;
namespace Imperium.Sim;

/// <summary>world/names.js: procedural names from each culture's syllable pools.</summary>
public static class Names
{
    static readonly List<string> TITLES = new() { "Kingdom", "Duchy", "Principality", "Realm", "Grand Duchy", "March", "Crown", "Dominion" };
    static string cap(string s) => s.Length == 0 ? s : s.Substring(0, 1).ToUpperInvariant() + s.Substring(1);
    static readonly Regex R1 = new("([aeiou])\\1+", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static readonly Regex R2 = new("([aeiou])[aeiou]([aeiou])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static string smooth(string s) => R2.Replace(R1.Replace(s, "$1"), "$1$2");

    public static string placeName(Rng rng, string culture)
    {
        var c = Cultures.poolOf(culture);
        var raw = rng.Pick(c.pre) + rng.Pick(c.mid) + rng.Pick(c.suf);
        return cap(culture == "kalevan" ? raw : smooth(raw));
    }
    public static (string name, string @short) kingdomName(Rng rng, string culture, HashSet<string> used)
    {
        for (int i = 0; i < 50; i++)
        {
            var b = placeName(rng, culture);
            var words = Cultures.poolOf(culture).realm ?? TITLES;
            var name = $"{rng.Pick(rng.Chance(0.6) ? words : TITLES)} of {b}";
            if (!used.Contains(b)) { used.Add(b); return (name, b); }
        }
        var bb = placeName(rng, culture) + used.Count; used.Add(bb); return ("Realm of " + bb, bb);
    }
    static readonly List<string> DYN = new() { "ard", "ing", "ell", "an" };
    public static string dynastyName(Rng rng, string culture)
    {
        var c = Cultures.poolOf(culture);
        return "House " + cap(rng.Pick(c.pre) + rng.Pick(c.dyn ?? DYN));
    }
    public static string personName(Rng rng, string culture, string gender)
    {
        var c = Cultures.poolOf(culture);
        return rng.Pick(gender == "f" ? c.female : c.male);
    }
    static readonly List<string> BA = new() { "Ashen", "Black", "Howling", "Red", "Iron", "Wild", "Bone", "Storm", "Wolf", "Raven", "Grey", "Blood" };
    static readonly List<string> BB = new() { "Hill", "Fang", "Marsh", "Spear", "Moon", "Skull", "Tusk", "Antler" };
    public static string barbarianName(Rng rng, string kind)
    {
        var b = kind switch { "raiders" => "Raiders", "horde" => "Horde", "tribe" => "Tribe", "slavers" => "Slavers", _ => "Clan" };
        var x = rng.Pick(BA); var y = rng.Pick(BB);
        return $"{x} {y} {b}";
    }
    public static string tribeName(Rng rng, string kind)
    {
        var c = CULTURES["tarkhai"].pool; var b = kind switch { "raiders" => "Raiders", "horde" => "Horde", "tribe" => "Clan", "slavers" => "Riders", _ => "Clan" };
        var raw = rng.Pick(c.pre) + rng.Pick(c.mid) + rng.Pick(c.suf);
        return $"{cap(smooth(raw))} {b}";
    }
}
