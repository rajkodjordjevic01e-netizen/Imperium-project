namespace Imperium.Sim;

/// <summary>dynasty/characters.js: characters, families, aging, succession (class Chars: Character is the state type).</summary>
public static partial class Chars
{
    public static double age(World state, Character c) => Math.Floor(((c.alive ? state.day : (c.died ?? double.NaN)) - c.born) / DAYS_PER_YEAR);
    public static bool isAdult(World state, Character c) => age(state, c) >= ADULT_AGE;

    public sealed class CharOpts
    {
        public string name, culture, gender, dynasty; public int? kingdomId; public double born; public int? father, mother; public bool noble;
    }
    static readonly List<int> N123 = new() { 1, 2, 3 };
    static readonly double[] NW = { 0.45, 0.4, 0.15 };
    public static Character createChar(World state, Rng rng, CharOpts o)
    { using var __prof = Imperium.Core.Prof.S("createChar");
        int id = state.nextId++;
        if (!state.genesisOpen && o.father == null && o.mother == null && state.stats != null)
        {
            var cc = state.stats.counts ??= new NumMap(); cc["char_from_nothing"] = Or(cc["char_from_nothing"], 0) + 1;
        }
        else if (!state.genesisOpen && state.stats?.counts != null) state.stats.counts["char_born"] = Or(state.stats.counts["char_born"], 0) + 1;
        var traits = new List<string>();
        int n = rng.Weighted(N123, x => NW[x - 1]);
        foreach (var pid in new[] { o.father, o.mother })
        {
            var p = pid is int pi ? state.chars[pi] : null;
            if (p != null) foreach (var t in p.traits) if (rng.Chance(0.35) && !traits.Contains(t)) traits.Add(t);
        }
        while (traits.Count < n) { var t = rng.Pick(TRAIT_IDS); if (!traits.Contains(t) && !traits.Contains(TRAITS[t].opposite)) traits.Add(t); }
        double sk() => Clamp(Round(rng.Gauss(6, 3)), 0, 20);
        string name = !string.IsNullOrEmpty(o.name) ? o.name : Names.personName(rng, o.culture, o.gender);
        var skills = new NumMap(); skills["admin"] = sk(); skills["martial"] = sk(); skills["diplomacy"] = sk(); skills["intrigue"] = sk();
        double tl = 0; foreach (var t in traits) tl += TRAITS[t].loyalty ?? 0;
        double loyalty = Clamp(55 + tl + rng.Int(-10, 10), 0, 100);
        double th = 0; foreach (var t in traits) th += TRAITS[t].health ?? 0;
        double health = Clamp(70 + th + rng.Int(-10, 10), 10, 100);
        var c = new Character
        {
            id = id, name = name, dynasty = o.dynasty, kingdomId = o.kingdomId, gender = o.gender,
            born = o.born, died = null, alive = true, father = o.father, mother = o.mother, spouse = null, children = new List<int>(),
            traits = traits.Take(4).ToList(), skills = skills, loyalty = loyalty, xp = NumMap.Of(("gov", 0), ("gen", 0)), health = health,
            noble = o.noble, culture = o.culture, post = null, deathCause = null,
        };
        state.chars[id] = c;
        if (state._chx != null && state._chx.chars == state.chars) indexAdd(state._chx, c);
        if (c.father != null && state.chars[c.father.Value] != null) state.chars[c.father.Value].children.Add(id);
        if (c.mother != null && state.chars[c.mother.Value] != null) state.chars[c.mother.Value].children.Add(id);
        return c;
    }

    public static void marry(World state, Character a, Character b) { a.spouse = b.id; b.spouse = a.id; }

    public static void createRoyalFamily(World state, Rng rng, Kingdom k)
    {
        double day = state.day;
        var dyn = Names.dynastyName(rng, k.culture);
        rng.Chance(0.82); const string rg = "m";
        var ruler = createChar(state, rng, new CharOpts { culture = k.culture, gender = rg, dynasty = dyn, kingdomId = k.id, born = day - rng.Int(24, 48) * DAYS_PER_YEAR });
        var spDyn = Names.dynastyName(rng, k.culture);
        var sp = createChar(state, rng, new CharOpts { culture = k.culture, gender = "f", dynasty = spDyn, kingdomId = k.id, born = ruler.born + rng.Int(-6, 6) * DAYS_PER_YEAR, noble = true });
        marry(state, ruler, sp);
        var father = ruler; var mother = sp;
        int nKids = rng.Int(1, 4);
        double rulerAge = age(state, ruler);
        for (int i = 0; i < nKids; i++)
        {
            double ageK = Math.Max(0, rulerAge - rng.Int(18, 30) - i * 2);
            if (ageK < 0) continue;
            var g = rng.Chance(0.5) ? "m" : "f";
            double born = day - ageK * DAYS_PER_YEAR - rng.Int(0, 300);
            createChar(state, rng, new CharOpts { culture = k.culture, gender = g, dynasty = dyn, kingdomId = k.id, born = born, father = father.id, mother = mother.id });
        }
        if (rng.Chance(0.6)) { var g = rng.Chance(0.5) ? "m" : "f"; double born = ruler.born + rng.Int(-5, 8) * DAYS_PER_YEAR; createChar(state, rng, new CharOpts { culture = k.culture, gender = g, dynasty = dyn, kingdomId = k.id, born = born }); }
        k.rulerId = ruler.id; k.dynasty = dyn;
        ruler.post = new Post { type = "ruler" };
        for (int i = 0; i < rng.Int(2, 3); i++) createNoble(state, rng, k);
    }
    public static Character createNoble(World state, Rng rng, Kingdom k)
    {
        var g = rng.Chance(0.75) ? "m" : "f";
        var dyn = Names.dynastyName(rng, k.culture);
        double born = state.day - rng.Int(18, 45) * DAYS_PER_YEAR;
        return createChar(state, rng, new CharOpts { culture = k.culture, gender = g, dynasty = dyn, kingdomId = k.id, born = born, noble = true });
    }

    // ---------------------------------------------------------------- per-day index (state._chx)
    static int ById(List<Character> l, int id)
    {
        int lo = 0, hi = l.Count - 1;
        while (lo <= hi) { int m = (lo + hi) >> 1; int v = l[m].id; if (v == id) return m; if (v < id) lo = m + 1; else hi = m - 1; }
        return ~lo;
    }
    static void put(List<Character> l, Character c) { int i = ById(l, c.id); if (i < 0) l.Insert(~i, c); }
    static void take(List<Character> l, Character c) { if (l == null) return; int i = ById(l, c.id); if (i >= 0) l.RemoveAt(i); }
    static void indexAdd(CharIndex x, Character c)
    {
        c._ix = x; c._ixK = c.kingdomId; c._ixH = c.house;
        put(x.all, c);
        if (c.kingdomId is int kk) { if (!x.byK.TryGetValue(kk, out var a)) x.byK[kk] = a = new List<Character>(); put(a, c); }
        if (c.house != null) { if (!x.byH.TryGetValue(c.house, out var a)) x.byH[c.house] = a = new List<Character>(); put(a, c); }
    }
    static void indexRemove(CharIndex x, Character c)
    {
        take(x.all, c);
        if (c._ixK is int k0) take(x.byK.GetValueOrDefault(k0), c);
        if (c._ixH != null) take(x.byH.GetValueOrDefault(c._ixH), c);
        c._ixK = null; c._ixH = null;
    }
    /// <summary>A new day: apply yesterday's changes (deaths leave, moves change lists), matching a fresh JS rebuild.</summary>
    static void refresh(CharIndex x)
    {
        foreach (var c in x.pending)
        {
            c._ixPending = false;
            if (!c.alive) { indexRemove(x, c); c._ix = null; continue; }
            if (c._ixK != c.kingdomId) { if (c._ixK is int k0) take(x.byK.GetValueOrDefault(k0), c); if (c.kingdomId is int kk) { if (!x.byK.TryGetValue(kk, out var a)) x.byK[kk] = a = new List<Character>(); put(a, c); } c._ixK = c.kingdomId; }
            if (!string.Equals(c._ixH, c.house)) { if (c._ixH != null) take(x.byH.GetValueOrDefault(c._ixH), c); if (c.house != null) { if (!x.byH.TryGetValue(c.house, out var a)) x.byH[c.house] = a = new List<Character>(); put(a, c); } c._ixH = c.house; }
        }
        x.pending.Clear();
    }
    public static CharIndex charIndex(World state)
    {
        var x = state._chx;
        if (x == null || x.chars != state.chars)
        {
            x = state._chx = new CharIndex { day = state.day, chars = state.chars };
            foreach (var c in state.chars.ValuesFast()) if (c.alive) indexAdd(x, c); else c._ix = null;
        }
        else if (x.day != state.day) { refresh(x); x.day = state.day; }
        return x;
    }
    static readonly List<Character> EMPTY = new();
    public static List<Character> livingOf(World state, int kid)
    {
        var src = charIndex(state).byK.TryGetValue(kid, out var a) ? a : EMPTY;
        var r = new List<Character>(src.Count); foreach (var c in src) if (c.alive && c.kingdomId == kid) r.Add(c); return r;
    }
    public static List<Character> livingOfHouse(World state, string hid)
    {
        var src = hid != null && charIndex(state).byH.TryGetValue(hid, out var a) ? a : EMPTY;
        var r = new List<Character>(src.Count); foreach (var c in src) if (c.alive && c.house == hid) r.Add(c); return r;
    }
    public static List<Character> livingAll(World state) { var r = new List<Character>(); foreach (var c in charIndex(state).all) if (c.alive) r.Add(c); return r; }
    public static List<Character> courtOf(World state, Kingdom k) => livingOf(state, k.id);
    public static List<Character> availableForPost(World state, Kingdom k, string office = null)
    { using var __prof = Imperium.Core.Prof.S("availableForPost");
        var free = courtOf(state, k).Where(c => isAdult(state, c) && c.post == null && c.captive == null).ToList();
        if (office == null) return free;
        bool men = free.Any(c => c.gender != "f");
        return free.Where(c => canHold(state, c, office, k.culture, men)).ToList();
    }
    public static Character findLeader(World state, Kingdom K, List<Character> prefer = null, string culture = null)
    {
        culture ??= K?.culture;
        int? heirId = K != null ? findHeirBy(state, K, null, _ => true).heir?.id : null;
        bool okc(Character c) => c != null && c.alive && isAdult(state, c) && c.captive == null && c.post?.type != "ruler" && c.id != heirId
            && !(c.house != null && state.houses?[c.house]?.headId == c.id) && canHold(state, c, "ruler", culture, false);
        foreach (var c in prefer ?? EMPTY) if (okc(c)) return c;
        if (K != null) { var court = courtOf(state, K).Where(okc).OrderBy(c => c.loyalty).ThenBy(c => c.id).ToList(); if (court.Count > 0) return court[0]; }
        var all = livingAll(state);
        var abroad = all.Where(c => okc(c) && c.noble && c.culture == culture).OrderBy(c => c.loyalty).ThenBy(c => c.id).ToList();
        return abroad.FirstOrDefault() ?? all.FirstOrDefault(c => okc(c) && c.noble);
    }
    public static double deathChance(World state, Character c, double mortalityMod)
    { using var __prof = Imperium.Core.Prof.S("deathChance");
        double a = age(state, c);
        double p = a < 5 ? 0.02 : a < 16 ? 0.004 : a < 40 ? 0.006 : a < 50 ? 0.012 : a < 60 ? 0.03 : a < 70 ? 0.07 : a < 80 ? 0.16 : 0.35;
        p *= 1.6 - c.health / 100;
        p *= 1 + Or(mortalityMod, 0);
        return p;
    }
    /// <summary>1.4.2 gender law. kCulture: the realm's culture (JS k?.culture), null falls back to the character's.</summary>
    public static bool canHold(World state, Character c, string office, string kCulture = null, bool maleAvailable = false)
    { using var __prof = Imperium.Core.Prof.S("canHold");
        if (c == null || c.gender != "f") return true;
        var law = Cultures.genderLawOf(!string.IsNullOrEmpty(kCulture) ? kCulture : c.culture);
        if (law.women != "fallback") return false;
        if (office == "command" && !law.commandFallback) return false;
        return !maleAvailable;
    }
    public static bool mayCommand(World state, Character c, Kingdom k) => canHold(state, c, "command", k?.culture, false);
    public static string genderLawText(string culture)
    {
        var L = Cultures.genderLawOf(culture);
        return L.women != "fallback" ? "Men only: women cannot rule, govern or command." : $"Men first: a woman may rule or govern only when no eligible man exists{(L.commandFallback ? ", and may lead armies" : "")}.";
    }
    public sealed class Heir { public Character heir; public string claim; public double? share; }
    public static Heir findHeir(World state, Kingdom k, int? excludeId = null)
    { using var __prof = Imperium.Core.Prof.S("findHeir");
        var male = findHeirBy(state, k, excludeId, c => c.gender != "f");
        if (male.heir != null || Cultures.genderLawOf(k.culture).women != "fallback") return male;
        return findHeirBy(state, k, excludeId, _ => true);
    }
    static bool anyHouse(World state, int kid) { foreach (var kv in state.houses) if (kv.Value.kingdomId == kid && !kv.Value.gone) return true; return false; }
    static Heir findHeirBy(World state, Kingdom k, int? excludeId, Func<Character, bool> ok)
    {
        string law = k.succession == "elective" ? "election" : !string.IsNullOrEmpty(k.succession) ? k.succession : (k.government != null ? GOVERNMENTS[k.government]?.succession : null) ?? "primogeniture";
        var ruler = state.chars[k.rulerId];
        bool alive(int? id) { if (id == null) return false; var c = state.chars[id.Value]; return c != null && c.alive && c.id != excludeId && c.kingdomId == k.id && ok(c); }
        var court = courtOf(state, k).Where(c => c.id != excludeId && c.id != k.rulerId && ok(c)).ToList();
        if (law == "election" && state.houses != null && anyHouse(state, k.id))
        {
            var e = Houses.election(state, k, excludeId); if (e?.heir != null && ok(e.heir)) return new Heir { heir = e.heir, claim = "elected", share = e.share };
        }
        if (law == "tanistry")
        {
            var fam = court.Where(c => c.dynasty == k.dynasty && isAdult(state, c)).OrderByDescending(c => c.skills["martial"] + c.skills["admin"]).ThenBy(c => c.id).ToList();
            if (fam.Count > 0) return new Heir { heir = fam[0], claim = "tanist" };
        }
        if (law == "election")
        {
            var cands = court.Where(c => isAdult(state, c)).ToList();
            if (cands.Count == 0) return new Heir { heir = null, claim = "none" };
            double sc(Character c) => c.skills["admin"] + c.skills["diplomacy"] + (c.dynasty == k.dynasty ? 3 : 0);
            cands = cands.OrderByDescending(sc).ThenBy(c => c.id).ToList();
            return new Heir { heir = cands[0], claim = "elected" };
        }
        if (law == "seniority")
        {
            var fam = court.Where(c => c.dynasty == k.dynasty && isAdult(state, c)).OrderBy(c => c.born).ToList();
            if (fam.Count > 0) return new Heir { heir = fam[0], claim = "seniority" };
        }
        if (ruler != null)
        {
            var kids = ruler.children.Select(id => state.chars[id]).Where(c => alive(c.id)).OrderBy(c => c.born).ToList();
            if (kids.Count > 0) return new Heir { heir = kids[0], claim = "direct" };
            var grand = ruler.children.SelectMany(id => state.chars[id].children).Select(id => state.chars[id]).Where(c => alive(c.id)).OrderBy(c => c.born).ToList();
            if (grand.Count > 0) return new Heir { heir = grand[0], claim = "grandchild" };
            var sibIds = new List<int>();
            foreach (var pid in new[] { ruler.father, ruler.mother }) if (pid != null) foreach (var id in state.chars[pid.Value]?.children ?? new List<int>()) if (!sibIds.Contains(id)) sibIds.Add(id);
            var sibs = sibIds.Select(id => state.chars[id]).Where(c => c != null && alive(c.id) && c.id != ruler.id).OrderBy(c => c.born).ToList();
            if (sibs.Count > 0) return new Heir { heir = sibs[0], claim = "sibling" };
            var consort = ruler.spouse != null ? state.chars[ruler.spouse.Value] : null;
            if (consort != null && alive(consort.id) && isAdult(state, consort)) return new Heir { heir = consort, claim = "consort" };
        }
        var fam2 = court.Where(c => c.dynasty == k.dynasty).OrderBy(c => c.born).ToList();
        if (fam2.Count > 0) return new Heir { heir = fam2[0], claim = "distant" };
        var nobles = court.Where(c => isAdult(state, c)).OrderByDescending(c => c.skills["admin"] + c.skills["martial"]).ThenBy(c => c.id).ToList();
        if (nobles.Count > 0) return new Heir { heir = nobles[0], claim = "usurper" };
        return new Heir { heir = null, claim = "none" };
    }
    public static double charLevel(double xp) => Math.Min(20, Math.Floor(Math.Sqrt(xp / 50)));
}
