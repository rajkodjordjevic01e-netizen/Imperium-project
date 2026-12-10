namespace Imperium.Sim;

/// <summary>culture/culture.js (1.2, 1.4.2 mixed shares): accepted cultures, assimilation, placement at world generation.</summary>
public static class Culture
{
    static CULTURE_RULES_T R => CULTURE_RULES;
    public static string cultureName(string c) => CULTURES[c]?.name ?? (LEGACY_CULTURE[c] != null ? CULTURES[LEGACY_CULTURE[c]]?.name : null) ?? c;
    public static NumMap sharesOf(Province p) => p.cultures != null && p.cultures.Count > 0 ? p.cultures : p.culture != null ? NumMap.Of((p.culture, 1)) : new NumMap();
    public static double foreignShare(World state, Province p)
    {
        var k = p.owner != null ? state.kingdoms[p.owner.Value] : null; if (k == null) return 0;
        double f = 0; foreach (var kv in sharesOf(p)) if (!isAccepted(k, kv.Key)) f += kv.Value;
        return f;
    }
    public static double ownShare(Province p, Kingdom k)
    {
        if (k == null) return 0;
        if (p.cultures != null && p.cultures.Count > 0) return Or(p.cultures[k.culture], 0);
        return p.culture != null && p.culture == k.culture ? 1 : 0;
    }
    public static string rulerTitle(World state, Kingdom k) => Cultures.cultureTitle(k.culture, k.rank ?? Cultures.rankBySize(k.culture, k.provinces?.Count ?? 0));
    public static bool isAccepted(Kingdom k, string c) => k != null && (c == k.culture || (k.acceptedCultures?.Contains(c) ?? false));
    public static double acceptedSlots(World state, Kingdom k) { var cap = state.provinces[k.capital]; return R.acceptedBase + Math.Floor((cap?.buildings?["palace"] ?? 0) * R.acceptedPerPalace); }
    public static (bool ok, string reason) canAcceptCulture(World state, Kingdom k, string c)
    {
        if (CULTURES[c] == null) return (false, "Unknown culture.");
        if (isAccepted(k, c)) return (false, "Already accepted.");
        if ((k.acceptedCultures?.Count ?? 0) >= acceptedSlots(state, k)) return (false, $"All {acceptedSlots(state, k)} accepted-culture slots are used (1 + 1 per 3 Palace levels).");
        bool any = false; foreach (var pid in k.provinces) if (state.provinces[pid].culture == c) { any = true; break; }
        if (!any) return (false, "None of your provinces has this culture.");
        return (true, null);
    }
    public static (bool ok, string reason) acceptCulture(World state, Kingdom k, string c)
    {
        var r = canAcceptCulture(state, k, c); if (!r.ok) return r;
        (k.acceptedCultures ??= new List<string>()).Add(c); k.modsDirty = true;
        return (true, null);
    }
    public static (bool ok, string reason) revokeCulture(World state, Kingdom k, string c) { k.acceptedCultures = (k.acceptedCultures ?? new List<string>()).Where(x => x != c).ToList(); return (true, null); }
    public static bool foreignCulture(World state, Province p) => foreignShare(state, p) > 0.5;
    public static double assimilationRate(World state, Province p, Kingdom k, string from)
    {
        if (k == null || from == null || from == k.culture) return 0;
        double r = R.assimilationPerYear * (Cultures.groupOf(from) == Cultures.groupOf(k.culture) ? R.sameGroupMult : 1);
        r *= 1 + p.buildings["temple"] * R.templeMult + p.buildings["town_hall"] * R.townHallMult + (p.nobles > 0 && p.pop > 0 && p.nobles / p.pop >= 0.03 ? R.nobleMult : 0);
        return r;
    }
    public static void cultureMonthly(World state)
    { using var __prof = Imperium.Core.Prof.S("cultureMonthly");
        foreach (var p in state.provinces)
        {
            var k = p.owner != null ? state.kingdoms[p.owner.Value] : null;
            if (p.cultures == null) p.cultures = p.culture != null ? NumMap.Of((p.culture, 1)) : new NumMap();
            if (k == null || k.culture == null) continue;
            var sh = p.cultures; double moved = 0;
            foreach (var c in sh.Keys())
            {
                if (c == k.culture) continue;
                double m = Math.Min(sh[c], assimilationRate(state, p, k, c) / 12);
                sh[c] -= m; moved += m;
                if (sh[c] < R.minShare) { moved += sh[c]; sh.Remove(c); }
            }
            if (moved > 0) sh[k.culture] = Or(sh[k.culture], 0) + moved;
            p.assim = Or(sh[k.culture], 0);
            string top = null; double tv = 0;
            foreach (var kv in sh) if (top == null || kv.Value > tv || (kv.Value == tv && string.CompareOrdinal(kv.Key, top) < 0)) { top = kv.Key; tv = kv.Value; }
            if (top != null && top != p.culture)
            {
                var old = p.culture; p.culture = top;
                History.chronicle(state, "culture", $"Most people of {p.name} now count themselves {cultureName(top)} (were mostly {cultureName(old)}).", new[] { k.id }, 0);
            }
        }
    }
    public static NumMap realmCultures(World state, Kingdom k)
    {
        var o = new NumMap(); foreach (var pid in k.provinces) { var p = state.provinces[pid]; foreach (var kv in sharesOf(p)) o[kv.Key] = o[kv.Key] + kv.Value * p.pop; }
        return o;
    }
    public static double cultureOpinion(Kingdom ka, Kingdom kb)
    {
        if (ka?.culture == null || kb?.culture == null) return 0;
        var a = Cultures.groupOf(ka.culture); var b = Cultures.groupOf(kb.culture);
        if (a == b) return R.relationsSameGroup;
        return R.opposite[a] == b ? R.relationsOpposite : 0;
    }
    // ---------------------------------------------------------------- world generation
    public static List<string> placeCultures(List<Province> provinces, double W, double H)
    {
        string raw(Province p)
        {
            if (p.climate == "arctic" || p.climate == "cold") return "northern";
            if (p.climate == "hot" || (p.climate == "warm" && (p.terrain == "desert" || p.terrain == "steppe"))) return "southern";
            if (p.climate == "temperate" && p.temp < R.drevanTempMax && !p.island && (p.terrain == "forest" || p.terrain == "hills" || p.river)) return "drevan";
            if (p.terrain == "hills" || p.terrain == "mountains") return "highland";
            if (p.island || p.coastal) return "maritime";
            return "imperial";
        }
        var g = provinces.Select(raw).ToList();
        for (int it = 0; it < 2; it++)
        {
            var prev = g;
            g = provinces.Select((p, i) =>
            {
                if (prev[i] == "northern" || (prev[i] == "southern" && p.climate == "hot")) return prev[i];
                var c = new NumMap(); c[prev[i]] = 1.5;
                if (p.neighbors != null) foreach (var n in p.neighbors) if (!n.sea && n.id >= 0 && n.id < provinces.Count && provinces[n.id] != null) c[prev[n.id]] = c[prev[n.id]] + 1;
                string best = null; double bv = double.NegativeInfinity; foreach (var kv in c) if (kv.Value > bv) { bv = kv.Value; best = kv.Key; } // stable sort: first of the highest
                return best;
            }).ToList();
        }
        return provinces.Select((p, i) => named(g[i], p, W, H)).ToList();
    }
    static string named(string group, Province p, double W, double H)
    {
        double nx = p.cx / W, ny = p.cy / H;
        switch (group)
        {
            case "imperial": return nx < 0.5 ? "aurelian" : "vasilean";
            case "highland": return nx < 0.5 ? "eadmark" : "dunvaric";
            case "maritime": return ny < 0.45 ? "skerrish" : ny > 0.62 ? "corsani" : "serenese";
            case "northern": return nx < 0.5 ? "hrodmark" : "kalevan";
            case "drevan": return nx < 0.36 ? "lechan" : nx < 0.68 ? "rasan" : "volodan";
            default: return p.terrain == "desert" || p.terrain == "steppe" ? "farsani" : "zahiri";
        }
    }
    public static string migrateCulture(string c) => CULTURES[c] != null ? c : LEGACY_CULTURE[c] ?? "aurelian";
}
