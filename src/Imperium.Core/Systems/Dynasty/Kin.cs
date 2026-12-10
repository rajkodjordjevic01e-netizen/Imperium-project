namespace Imperium.Sim;

/// <summary>dynasty/kin.js: kinship labels from the family tree and the single Rival bond.</summary>
public static class Kin
{
    static string G(Character c, string m, string f) => c.gender == "f" ? f : m;
    static List<Character> parentsOf(World s, Character c) { var o = new List<Character>(); foreach (var id in new[] { c.father, c.mother }) { var x = id != null ? s.chars[id.Value] : null; if (x != null) o.Add(x); } return o; }
    static List<Character> kidsOf(World s, Character c) { var o = new List<Character>(); foreach (var id in c.children ?? new List<int>()) { var x = s.chars[id]; if (x != null) o.Add(x); } return o; }
    static List<Character> sibsOf(World s, Character c) { var o = new List<Character>(); foreach (var p in parentsOf(s, c)) foreach (var k in kidsOf(s, p)) if (k.id != c.id && !o.Contains(k)) o.Add(k); return o; }
    static bool kidHas(Character x, int id) => x.children != null && x.children.Contains(id);

    /// <summary>kin.js lineOf: the family line a character belongs to (house, royal dynasty, noble line, commoner).</summary>
    public static (string kind, string name, House house) lineOf(World s, Kingdom k, Character c)
    {
        var h = c.house != null ? s.houses?[c.house] : null;
        if (h != null && !h.gone) return ("house", h.name, h);
        if (k != null && c.dynasty != null && c.dynasty == k.dynasty) return ("royal", "Royal dynasty", null);
        if (c.noble && c.dynasty != null) return ("noble", c.dynasty, null);
        return ("commoner", "Commoner", null);
    }

    /// <summary>kin.js kinLabel: short kinship label for the player (relative to the ruler, else the head of the house).</summary>
    public static string kinLabel(World s, Kingdom k, Character c)
    {
        var ruler = k != null ? s.chars[k.rulerId] : null;
        var r = relationTo(s, ruler, c);
        if (r == "self") return "the ruler";
        if (r != null) return $"your {r}";
        var h = c.house != null ? s.houses?[c.house] : null;
        if (h != null && !h.gone)
        {
            if (h.headId == c.id) return $"head of {h.name}";
            var hr = relationTo(s, s.chars[h.headId], c);
            return hr != null ? $"{hr} of the head of {h.name}" : $"kin of {h.name}";
        }
        return "";
    }

    public static string relationTo(World s, Character a, Character c)
    {
        if (a == null || c == null) return null;
        if (a.id == c.id) return "self";
        if (a.spouse == c.id) return G(c, "husband", "wife");
        var pa = parentsOf(s, a); var ka = kidsOf(s, a); var sa = sibsOf(s, a);
        if (pa.Any(x => x.id == c.id)) return G(c, "father", "mother");
        if (ka.Any(x => x.id == c.id)) return G(c, "son", "daughter");
        if (sa.Any(x => x.id == c.id)) return G(c, "brother", "sister");
        if (ka.Any(k => kidHas(k, c.id))) return G(c, "grandson", "granddaughter");
        if (pa.Any(p => parentsOf(s, p).Any(g => g.id == c.id))) return G(c, "grandfather", "grandmother");
        if (pa.Any(p => sibsOf(s, p).Any(u => u.id == c.id))) return G(c, "uncle", "aunt");
        if (sa.Any(x => kidHas(x, c.id))) return G(c, "nephew", "niece");
        if (pa.Any(p => sibsOf(s, p).Any(u => kidHas(u, c.id)))) return "cousin";
        var sp = a.spouse != null ? s.chars[a.spouse.Value] : null;
        if (sp != null && parentsOf(s, sp).Any(x => x.id == c.id)) return G(c, "father-in-law", "mother-in-law");
        if (sp != null && sibsOf(s, sp).Any(x => x.id == c.id)) return G(c, "brother-in-law", "sister-in-law");
        if (sa.Any(x => x.spouse == c.id)) return G(c, "brother-in-law", "sister-in-law");
        if (ka.Any(x => x.spouse == c.id)) return G(c, "son-in-law", "daughter-in-law");
        return null;
    }

    public static void setRival(World s, Character a, Character b, string why)
    {
        if (a == null || b == null || a.id == b.id || !a.alive || !b.alive) return;
        a.rival = b.id; a.rivalWhy = why;
        var K = a.kingdomId != null ? s.K(a.kingdomId) : null;
        if (K != null && (b.id == K.rulerId || a.id == K.rulerId)) History.chronicle(s, "rival", $"{a.name} now counts {b.name} a rival ({why}).", new[] { K.id }, 0);
    }
    public static Character rivalOf(World s, Character c)
    {
        var r = c?.rival != null ? s.chars[c.rival.Value] : null;
        if (r != null && r.alive) return r;
        if (c != null && c.rival != null) c.rival = null;
        return null;
    }
    public static bool isRivalOf(World s, Character a, Character b) => a != null && b != null && rivalOf(s, a)?.id == b.id;
    public static void kinAvenge(World s, Character victim, Character killer, string why = "executed")
    {
        if (victim == null || killer == null) return;
        var list = new List<Character>();
        if (victim.spouse != null) list.Add(s.chars[victim.spouse.Value]);
        list.AddRange(kidsOf(s, victim)); list.AddRange(sibsOf(s, victim));
        var kin = list.Where(c => c != null && c.alive && c.id != killer.id && (s.day - c.born) >= 16 * 365).ToList();
        foreach (var c in kin) setRival(s, c, killer, $"{why} their {relationTo(s, c, victim) ?? "kin"}");
    }
}
