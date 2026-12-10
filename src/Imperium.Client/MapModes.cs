using Imperium.Core;
using Imperium.Sim;
using Imperium.Data;

namespace Imperium.Client;

/// <summary>A realm name drawn on the map (1.4.7 map.js labels): area-weighted centre in map cells, size = sqrt(cells).</summary>
public struct RealmLabel { public int Kid; public string Name; public float X, Y, Size; public bool Mine; public int Provinces; }

/// <summary>
/// 1.4.7 ui/map.js map modes, fog veil and seasonal tint, computed on the sim thread (inside ReadScope) into the
/// province palette the overlay shader reads. Rows per province: 0 fill, 1 stripe, 2 border key (realm as the player
/// believes it under fog) + owned flag, 3 highlight (UI thread), 4 season tint, 5 fog veil.
/// </summary>
public static class MapModes
{
    public static readonly (string id, string label)[] All =
    {
        ("political", "Political"), ("terrain", "Terrain"), ("economic", "Economy"), ("resource", "Resources"), ("diplomatic", "Diplomacy"),
        ("military", "Military"), ("religion", "Religion"), ("culture", "Culture"), ("population", "Population"), ("unrest", "Unrest"),
    };
    public const int Rows = 6;

    static readonly HashSet<string> Live = new() { "economic", "population", "unrest", "military", "resource", "religion", "culture" };

    /// <summary>1.4.7 overlaySignature: when it is unchanged the previous palette is reused.</summary>
    public static string Signature(World s, string mode, int me, long ownerSig)
    {
        var sig = $"{mode}:{me}:{ownerSig}";
        if (Live.Contains(mode)) sig += ":" + s.day / 15;
        if (mode == "diplomatic")
        {
            int wars = 0; foreach (var w in s.wars) if (w.active) wars++;
            sig += ":" + string.Join(",", s.greatPowers ?? new()) + ":" + s.coalitions.Count + ":" + s.treaties.Count + ":" + wars + ":" + s.day / 30;
        }
        sig += ":f" + VisionSig(s) + ":" + Seasons.seasonOf(s.day);
        return sig;
    }

    static long VisionSig(World s)
    {
        if (!Fog.fogOn(s)) return 0;
        var v = Fog.visionOf(s, s.playerId.Value); long h = 0;
        for (int i = 0; i < v.Length; i++) if (v[i] != 0) h = (h * 31 + i) % 1_000_000_000;
        // the remembered owners change what fogged land shows
        if (s.fogSeen != null) for (int i = 0; i < s.fogSeen.owner.Count; i++) h = (h * 7 + (long)s.fogSeen.owner[i] + 10) % 1_000_000_007;
        return h;
    }

    static (double r, double g, double b) Lerp((double r, double g, double b) a, (double r, double g, double b) b, double t) => (a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
    static (double, double, double) Heat(double t) => t < 0.5 ? Lerp((170, 50, 40), (220, 200, 90), t * 2) : Lerp((220, 200, 90), (70, 160, 70), (t - 0.5) * 2);

    struct PC { public bool On; public (double r, double g, double b) C; public double A; public bool HasStripe; public (double r, double g, double b) S; }
    static PC Col((double, double, double) c, double a) => new() { On = true, C = c, A = a };
    static (double, double, double) RGB(string hex) { var (r, g, b) = MapImages.ParseColor(hex); return (r, g, b); }

    /// <summary>The whole palette for one mode (provinces x Rows RGBA) plus realm labels.</summary>
    public static (byte[] pal, RealmLabel[] labels) Build(World s, string mode, int me)
    {
        int n = s.provinces.Count; var px = new byte[n * Rows * 4];
        void Set(int x, int row, double r, double g, double b, double a)
        {
            int k = (row * n + x) * 4;
            px[k] = (byte)Math.Clamp(Math.Round(r), 0, 255); px[k + 1] = (byte)Math.Clamp(Math.Round(g), 0, 255); px[k + 2] = (byte)Math.Clamp(Math.Round(b), 0, 255);
            px[k + 3] = (byte)Math.Clamp(Math.Round(a * 255), 0, 255);
        }
        var kc = new Dictionary<int, (double, double, double)>();
        (double, double, double) KC(int kid) { if (!kc.TryGetValue(kid, out var c)) kc[kid] = c = RGB(s.kingdoms[kid].color); return c; }
        bool fogOn = Fog.fogOn(s);
        var vis = fogOn ? Fog.visionOf(s, s.playerId.Value) : null;
        bool Fogged(int pid) => fogOn && vis[pid] == 0;
        int? SeenOwner(int pid, out bool known)
        {
            known = true;
            if (!Fogged(pid)) return s.provinces[pid].owner;
            var m = s.fogSeen; if (m == null || m.owner[pid] == -9) { known = false; return null; }
            return m.owner[pid] < 0 ? null : (int)m.owner[pid];
        }
        // per-mode helpers computed once
        Federation fed = null; Coalition co = null; HashSet<int> allies = null;
        int dme = me;
        if (mode == "diplomatic" && s.K(dme) != null)
        {
            fed = Treaties.federationOf(s, dme); co = Treaties.coalitionAgainst(s, dme); allies = new HashSet<int>(Treaties.alliesOf(s, dme));
        }
        PC Diplo(int o)
        {
            if (Wars.isAtWar(s, dme, o)) return Col((200, 40, 30), 0.7);
            if (Treaties.overlordOf(s, o) == dme) return Col((80, 140, 210), 0.65);
            if (Treaties.overlordOf(s, dme) == o) return Col((120, 80, 180), 0.65);
            if (allies.Contains(o)) return Col((70, 170, 70), 0.65);
            var sh = GreatPowers.sphereHolder(s, o);
            if (sh == dme) return Col((60, 170, 170), 0.65);
            if (sh != null) return Col((150, 150, 175), 0.55);
            if (Treaties.hasTreaty(s, "truce", dme, o) || Treaties.hasTreaty(s, "nap", dme, o)) return Col((200, 150, 90), 0.55);
            double op = Relations.opinion(s, o, dme);
            return Col(op >= 0 ? Lerp((200, 200, 190), (120, 190, 110), op / 100) : Lerp((200, 200, 190), (190, 90, 70), -op / 100), 0.5);
        }
        PC Color(Province p)
        {
            var m = mode;
            if (m == "terrain") return default;
            if (Fogged(p.id))
            {
                if (m != "political" && m != "diplomatic") return default;
                var so = SeenOwner(p.id, out _);
                return so is int o && o < s.kingdoms.Count ? Col(KC(o), 0.28) : default;
            }
            if (m == "political")
            {
                if (p.owner is int o)
                {
                    var r = Col(KC(o), 0.5);
                    if (p.controller is int c && c != o) { r.HasStripe = true; r.S = KC(c); }
                    return r;
                }
                if (p.type == "independent") return Col((235, 228, 210), 0.35);
                if (p.type == "barbarian") return Col((120, 30, 25), 0.4);
                return default;
            }
            if (m == "religion") return Col(RGB(Faith.faithColor(s, p.religion)), 0.55);
            if (m == "culture")
            {
                var grp = Cultures.groupOf(p.culture);
                var b = RGB(C.CULTURE_GROUPS[grp]?.color ?? "#888");
                int idx = C.CULTURES.Keys().Where(c => C.CULTURES[c].group == grp).ToList().IndexOf(p.culture);
                double f = 0.8 + 0.2 * idx;
                return Col((Math.Min(255, Math.Round(b.Item1 * f)), Math.Min(255, Math.Round(b.Item2 * f)), Math.Min(255, Math.Round(b.Item3 * f))), 0.55);
            }
            if (m == "population") return Col(Lerp((240, 230, 200), (120, 30, 60), Math.Min(1, p.pop / 40000)), 0.6);
            if (p.owner == null) return Col((40, 40, 40), 0.25);
            if (m == "economic") { double g = p.stats?.prod?.Get("gold", 0) ?? 0; return Col(Heat(Math.Min(1, g / 60)), 0.6); }
            if (m == "unrest") return Col(Heat(Math.Min(1, p.happiness / 100)), p.unrest > 50 ? 0.85 : 0.6);
            if (m == "military") { double f = Economy.lvl(p, "fortress"), g = Economy.garrisonSize(p); return Col(Lerp((220, 210, 180), (150, 30, 30), Math.Min(1, f / 8 * 0.6 + g / 3000 * 0.4)), 0.6); }
            if (m == "resource")
            {
                var pr = p.stats?.prod; if (pr == null) return default;
                var vals = new (string g, double v)[] { ("food", pr.Get("food", 0) * 0.5), ("wood", pr.Get("wood", 0) * 0.8), ("stone", pr.Get("stone", 0)), ("iron", pr.Get("iron", 0) * 1.4) };
                var top = vals[0]; foreach (var x in vals) if (x.v > top.v) top = x;   // JS sort is stable: first of equals wins
                return Col(top.g switch { "food" => (226, 196, 80), "wood" => (70, 130, 60), "stone" => (160, 156, 150), _ => (90, 120, 160) }, 0.6);
            }
            if (m == "diplomatic")
            {
                if (s.K(dme) == null) return default;
                if (p.owner == dme) return Col((230, 190, 70), 0.7);
                if (p.owner is not int o) return default;
                var r = Diplo(o);
                if (co != null && co.members.Contains(o)) { r.HasStripe = true; r.S = (200, 40, 30); }
                else if (fed != null && fed.members.Contains(o)) { r.HasStripe = true; r.S = (70, 170, 70); }
                return r;
            }
            return default;
        }
        var season = Seasons.seasonOf(s.day);
        var tint = C.SEASON_TINT[season];
        List<double> Tint(string cl) => tint == null ? null : (cl ?? "temperate") switch
        { "arctic" => tint.arctic, "cold" => tint.cold, "temperate" => tint.temperate, "warm" => tint.warm, "hot" => tint.hot, _ => null };
        var shownOwner = new int?[n];
        for (int pid = 0; pid < n; pid++)
        {
            var p = s.provinces[pid];
            var pc = Color(p);
            if (pc.On) { Set(pid, 0, pc.C.r, pc.C.g, pc.C.b, pc.A); if (pc.HasStripe) Set(pid, 1, pc.S.r, pc.S.g, pc.S.b, 1); }
            var so = SeenOwner(pid, out bool known); shownOwner[pid] = so;
            int key = so is int o ? o + 1 : 1000 + pid;
            Set(pid, 2, key & 255, key >> 8, so != null ? 255 : 0, 1);
            var t = Tint(p.climate); if (t != null) Set(pid, 4, t[0], t[1], t[2], t[3]);
            if (Fogged(pid)) Set(pid, 5, 38, 30, 22, known ? 0.36 : 0.62);
        }
        // realm labels (only realms the player knows)
        var sx = new Dictionary<int, (double x, double y, double n)>();
        for (int pid = 0; pid < n; pid++)
            if (shownOwner[pid] is int o)
            {
                var p = s.provinces[pid]; sx.TryGetValue(o, out var a);
                sx[o] = (a.x + p.cx * p.cells, a.y + p.cy * p.cells, a.n + p.cells);
            }
        var labels = new List<RealmLabel>();
        foreach (var k in s.kingdoms)
        {
            if (!k.alive || k.provinces.Count == 0 || !Fog.knowsKingdom(s, k.id) || !sx.TryGetValue(k.id, out var a) || a.n <= 0) continue;
            labels.Add(new RealmLabel { Kid = k.id, Name = (k.@short ?? k.name ?? "").ToUpperInvariant(), X = (float)(a.x / a.n + 0.5), Y = (float)(a.y / a.n + 0.5), Size = (float)Math.Sqrt(a.n), Mine = k.id == s.playerId, Provinces = k.provinces.Count });
        }
        return (px, labels.ToArray());
    }

    /// <summary>1.4.7 map.legend(): swatch colour (#rrggbb, null = text only) and text, per mode.</summary>
    public static List<(string sw, string text)> Legend(World s, string mode)
    {
        var L = new List<(string, string)>();
        string Rgb(int r, int g, int b) => $"#{r:x2}{g:x2}{b:x2}";
        switch (mode)
        {
            case "political": L.Add(("#e9c96a", "Capital")); L.Add(("#efe6d0", "Free city")); L.Add(("#5a1a14", "Barbarian camp")); L.Add((null, "Striped = occupied")); break;
            case "terrain": foreach (var (k, c) in MapImages.TerrainColors()) L.Add((Rgb(c.r, c.g, c.b), C.TERRAIN[k]?.name ?? k)); break;
            case "economic": L.Add((null, "Gold income per month:")); L.Add((Rgb(170, 50, 40), "low")); L.Add((Rgb(220, 200, 90), "")); L.Add((Rgb(70, 160, 70), "high")); L.Add((null, "dashed lines = trade agreements")); break;
            case "resource": L.Add((null, "Main output:")); L.Add((Rgb(226, 196, 80), "Food")); L.Add((Rgb(70, 130, 60), "Wood")); L.Add((Rgb(160, 156, 150), "Stone")); L.Add((Rgb(90, 120, 160), "Iron")); break;
            case "military": L.Add((null, "Fortification & garrison:")); L.Add((Rgb(220, 210, 180), "weak")); L.Add((Rgb(150, 30, 30), "strong")); break;
            case "diplomatic": L.Add((Rgb(230, 190, 70), "Selected realm")); L.Add((Rgb(70, 170, 70), "Ally")); L.Add((Rgb(80, 140, 210), "Vassal")); L.Add((Rgb(200, 40, 30), "At war")); L.Add((Rgb(200, 150, 90), "Truce/NAP; others by opinion")); break;
            case "religion":
                foreach (var k in C.RELIGIONS.Keys()) L.Add((MapImagesHex(C.RELIGIONS[k].color), C.RELIGIONS[k].name));
                if (s.customFaiths != null) foreach (var k in s.customFaiths.Keys()) L.Add((MapImagesHex(s.customFaiths[k].color), s.customFaiths[k].name));
                break;
            case "culture": foreach (var k in C.CULTURE_GROUPS.Keys()) L.Add((MapImagesHex(C.CULTURE_GROUPS[k].color), C.CULTURE_GROUPS[k].name)); L.Add((null, "(shades: named cultures)")); break;
            case "population": L.Add((Rgb(240, 230, 200), "sparse")); L.Add((Rgb(120, 30, 60), "dense (40k+)")); break;
            case "unrest": L.Add((null, "Happiness:")); L.Add((Rgb(170, 50, 40), "miserable")); L.Add((Rgb(220, 200, 90), "")); L.Add((Rgb(70, 160, 70), "content")); break;
        }
        return L;
    }
    static string MapImagesHex(string c) { var (r, g, b) = MapImages.ParseColor(c); return $"#{r:x2}{g:x2}{b:x2}"; }
}
