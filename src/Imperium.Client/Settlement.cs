using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;

namespace Imperium.Client;

/// <summary>1.4.7 ui/settlement.js (1.1, approved art direction): a province's town as an isometric, hand-drawn parchment
/// illustration. Each building stands on its own plot and is drawn more elaborately with level: 1-3 timber and thatch,
/// 4-6 stone footings with timber upper floors, 7-10 dressed stone with tiled roofs and banners in the realm's colours.
/// Ground and sky follow terrain, climate and season. Unclaimed land is empty. Drawn as SVG (SvgCanvas), same strokes.</summary>
public static class Settlement
{
    public const double W = 1000, H = 640, TW = 58, TH = 29, OX = W / 2, OY = 178;
    const string INK = "#3a2a18";
    static (double x, double y) Iso(double x, double y, double z = 0) => (OX + (x - y) * TW / 2, OY + (x + y) * TH / 2 - z);
    static readonly Dictionary<string, double[]> PLOTS = new()
    {
        ["palace"] = new[] { 6.2, 6.2, 2.2, 2.2 }, ["town_hall"] = new[] { 8.6, 6.4, 1.4, 1.4 }, ["temple"] = new[] { 6.4, 8.8, 1.5, 1.5 }, ["market"] = new[] { 8.7, 8.7, 1.6, 1.6 },
        ["guildhall"] = new[] { 10.2, 7.4, 1.2, 1.2 }, ["university"] = new[] { 4.6, 6.6, 1.4, 1.4 }, ["embassy"] = new[] { 4.7, 8.6, 1.1, 1.1 }, ["spy_guild"] = new[] { 10.3, 9.6, 1.0, 1 },
        ["warehouse"] = new[] { 10.6, 5.2, 1.4, 1 }, ["academy"] = new[] { 6.6, 4.4, 1.5, 1.2 }, ["barracks"] = new[] { 2.3, 4.2, 1.6, 1.1 }, ["archery_range"] = new[] { 2.1, 6.2, 1.5, 1.2 },
        ["stables"] = new[] { 2.2, 8.3, 1.6, 1.1 }, ["siege_workshop"] = new[] { 4.4, 2.6, 1.5, 1.2 }, ["training_grounds"] = new[] { 8.6, 2.6, 1.8, 1.3 }, ["arsenal"] = new[] { 11.6, 3.0, 1.3, 1.2 },
        ["houses"] = new double[4], ["farm"] = new double[4], ["lumber_mill"] = new[] { 12.3, 11.6, 1.1, 1 }, ["quarry"] = new[] { 1.2, 11.8, 1.2, 1.2 }, ["iron_mine"] = new[] { 0.6, 0.8, 1.4, 1.4 },
        ["harbor"] = new double[4], ["roads"] = new double[4], ["fortress"] = new double[4],
    };
    static readonly Dictionary<string, string[]> SKY = new() { ["arctic"] = new[] { "#cfd6dc", "#eef0ee" }, ["cold"] = new[] { "#b9c9d4", "#e9ece6" }, ["temperate"] = new[] { "#a9c6da", "#efe9d6" }, ["warm"] = new[] { "#c9d6d8", "#f3e6c6" }, ["hot"] = new[] { "#e6d3a6", "#f6ead0" } };
    static readonly Dictionary<string, string> GROUND = new() { ["plains"] = "#c8bf86", ["fertile"] = "#a9bf78", ["forest"] = "#8ea46c", ["hills"] = "#c0a97e", ["mountains"] = "#b0a696", ["steppe"] = "#d2c290", ["tundra"] = "#cfd0c2", ["taiga"] = "#8a9c84", ["desert"] = "#e3cd98" };
    static readonly Dictionary<string, string[]> MAT = new() { ["wood"] = new[] { "#b48d5c", "#9a7448", "#c9a65e" }, ["mixed"] = new[] { "#bdb4a2", "#a39a88", "#a8603e" }, ["stone"] = new[] { "#d2c9b6", "#b3a993", "#8a4a36" } };

    public sealed record Hit(string id, double level, double x0, double y0, double x1, double y1);
    public sealed record Scene(string svg, List<Hit> hits, bool hidden, string title, int? owner, string ownerText, string sub);

    /// <summary>Reads the province (call under ReadScope on the sim thread) and draws the scene.</summary>
    public static Scene Build(World s, int pid)
    {
        using var _ro = ReadScope.Enter();
        var p = s.provinces[pid];
        bool hidden = s.playerId != null && Fog.fogged(s, pid);
        var g = new SvgCanvas(W, H);
        var hits = Draw(g, s, p, hidden);
        string season = Seasons.seasonOf(s.day);
        string sub = $"{Nice(p.terrain)} · {p.climate ?? "temperate"} climate · {C.SEASONS[season].name.ToLowerInvariant()}{(p.owner != null && !hidden ? $" · population {Util.fmtNum(Math.Round(p.pop))}" : "")}";
        return new Scene(g.ToSvg(), hits, hidden, p.name, p.owner, p.owner == null ? (p.type == "independent" ? "Free city" : p.type == "barbarian" ? "Barbarian camp" : "Unclaimed") : null, sub);
    }
    static string Nice(string t) => string.IsNullOrEmpty(t) ? "" : char.ToUpperInvariant(t[0]) + t.Substring(1).Replace('_', ' ');

    static uint HashStr(string str) { uint x = 2166136261; foreach (char ch in str) { x ^= ch; x = unchecked(x * 16777619); } return x; }
    static Func<double> Mulberry(uint seed)
    {
        int a = unchecked((int)seed);
        return () =>
        {
            unchecked
            {
                a = a + 0x6D2B79F5;
                int t = (a ^ (int)((uint)a >> 15)) * (1 | a);
                t = (t + (t ^ (int)((uint)t >> 7)) * (61 | t)) ^ t;
                return (uint)(t ^ (int)((uint)t >> 14)) / 4294967296.0;
            }
        };
    }

    static string Hex(string id) { var (r, gg, b) = FlagArt.Col(id); return $"#{r:x2}{gg:x2}{b:x2}"; }

    public static List<Hit> Draw(SvgCanvas g, World s, Province p, bool hidden)
    {
        var hits = new List<Hit>(); var rnd = Mulberry(HashStr(p.name + Js.Str(p.id)));
        string climate = p.climate ?? "temperate", season = Seasons.seasonOf(s.day);
        bool snowy = season == "winter" && (climate == "arctic" || climate == "cold");
        var k = p.owner is int o ? s.kingdoms[o] : null;
        string c1 = k?.flag?.colors != null ? Hex(k.flag.colors[0]) : "#8a2a20", c2 = k?.flag?.colors != null ? Hex(k.flag.colors[1]) : "#e8d8a8";
        double L(string id) => hidden || p.owner == null ? 0 : p.buildings?.Get(id, 0) ?? 0;
        bool water = p.coastal || p.lakeside;
        var sky = SKY.GetValueOrDefault(climate, SKY["temperate"]);
        g.fillStyle = g.LinearGradient(0, 0, 0, H, (0, sky[0]), (0.55, sky[1]), (1, "#e9dfc4")); g.fillRect(0, 0, W, H);
        g.fillStyle = "rgba(90,80,60,.18)"; g.strokeStyle = "rgba(58,42,24,.35)"; g.lineWidth = 1.2;
        double peaks = p.terrain == "mountains" ? 1.8 : p.terrain == "hills" ? 1 : 0.5;
        double HZ = OY - 12; g.beginPath(); g.moveTo(0, HZ);
        for (double x = 0; x <= W; x += 40) g.lineTo(x, HZ - (Math.Sin(x * 0.013 + p.id) + 1) * 22 * peaks - rnd() * 10 * peaks);
        g.lineTo(W, HZ + 14); g.lineTo(0, HZ + 14); g.closePath(); g.fill(); g.stroke();
        string ground = snowy ? "#eef0ec" : Imperium.Battle.Field.SeasonalGround(GROUND.GetValueOrDefault(p.terrain, "#c8bf86"), season, climate);
        g.fillStyle = g.LinearGradient(0, HZ + 14, 0, H, (0, ground + "88"), (1, ground + "22")); g.fillRect(0, HZ + 14, W, H - HZ - 14);
        Tile(g, 0, 0, 14, 14, ground, "rgba(58,42,24,.5)");
        for (int i = 0; i < 260; i++) { var (x, y) = Iso(rnd() * 14, rnd() * 14); g.fillStyle = $"rgba(60,50,30,{Js.Str(0.05 + rnd() * 0.07)})"; g.fillRect(x, y, 2, 1); }
        if (water) Tile(g, -3, 11.5, 17, 4, snowy ? "#9fb6c4" : "#7fa6bd", "rgba(58,42,24,.5)");
        if (p.river)
        {
            g.strokeStyle = "#7fa6bd"; g.lineWidth = 9; g.lineCap = "round"; g.beginPath(); var (x, y) = Iso(14, 3); g.moveTo(x, y);
            for (double t = 0; t <= 1; t += 0.1) { var (a, b) = Iso(14 - t * 14, 3 + Math.Sin(t * 3) * 1.5 + t * 2); g.lineTo(a, b); }
            g.stroke(); g.strokeStyle = "rgba(58,42,24,.4)"; g.lineWidth = 1; g.stroke(); g.lineCap = "butt";
        }
        var items = new List<(double d, Action f, bool wall)>();
        int forest = p.terrain == "forest" || p.terrain == "taiga" ? 26 : 9;
        for (int i = 0; i < forest; i++)
        {
            double x = rnd() * 14, y = rnd() * 14;
            if (Math.Sqrt((x - 7) * (x - 7) + (y - 7) * (y - 7)) < 4.5 + (L("houses") > 0 ? 1.5 : 0)) continue;
            if (water && y > 11.2) continue;
            items.Add((x + y, () => Tree(g, x, y, p.terrain == "taiga" || climate == "cold" || climate == "arctic", snowy, season), false));
        }
        if (p.owner == null || hidden)
        {
            if (p.type == "barbarian" && !hidden) for (int i = 0; i < 5; i++) { double x = 6 + rnd() * 2.5, y = 6 + rnd() * 2.5; items.Add((x + y, () => Tent(g, x, y), false)); }
            if (p.type == "independent" && !hidden) for (int i = 0; i < 9; i++) { double x = 5.5 + rnd() * 3, y = 5.5 + rnd() * 3; items.Add((x + y, () => Box(g, x, y, 0.7, 0.6, 14, "wood", c1, c2, 1), false)); }
            foreach (var it in items.OrderBy(i => i.d)) it.f();
            Paper(g, rnd);
            if (hidden) { g.fillStyle = "rgba(40,30,20,.35)"; g.fillRect(0, 0, W, H); }
            return hits;
        }
        double R = L("roads");
        if (R > 0 || L("palace") > 0)
        {
            g.strokeStyle = R >= 7 ? "#b9b2a2" : R >= 4 ? "#c4b391" : "#b59c70"; g.lineWidth = 6 + R * 0.8; g.lineCap = "round";
            var lines = new[] { ((0.5, 7.6), (13.5, 7.6)), ((7.6, 0.5), (7.6, 13.5)) };
            foreach (var (a, b) in lines) { g.beginPath(); var A = Iso(a.Item1, a.Item2); var B = Iso(b.Item1, b.Item2); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); }
            if (R >= 4)
            {
                g.strokeStyle = "rgba(58,42,24,.35)"; g.lineWidth = 1; g.setLineDash(new double[] { 3, 4 });
                foreach (var (a, b) in lines) { g.beginPath(); var A = Iso(a.Item1, a.Item2); var B = Iso(b.Item1, b.Item2); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); }
                g.setLineDash(Array.Empty<double>());
            }
            g.lineCap = "butt";
        }
        double F = L("farm");
        for (int i = 0; i < Math.Min(10, F); i++)
        {
            double x = 0.4 + (i % 5) * 1.4, y = 10.6 + Math.Floor(i / 5.0) * 1.5;
            if (water && y > 11) Field(g, 11 + (i % 3) * 1.0, 0.4 + Math.Floor(i / 3.0) * 1.3, season, snowy); else Field(g, x, y, season, snowy);
        }
        if (F > 0) PushHit(hits, "farm", F, 1.2, 10.8, 2, 2);
        double Hb = L("harbor");
        if (Hb > 0) { for (int i = 0; i < Math.Min(5, 1 + Math.Floor(Hb / 2)); i++) Pier(g, 3 + i * 2.2, 11.6, Hb, c1); PushHit(hits, "harbor", Hb, 3, 11.6, 5, 2); }
        double Ho = L("houses");
        double hcount = Math.Min(34, Ho * 3 + (p.pop > 5000 ? 3 : 1));
        for (int i = 0; i < hcount; i++)
        {
            double a = rnd() * Math.PI * 2, r = 2.2 + rnd() * (1.5 + Ho * 0.32); double x = 7 + Math.Cos(a) * r, y = 7 + Math.Sin(a) * r;
            if (x < 0.3 || y < 0.3 || x > 13.3 || y > 13.3) continue; if (water && y > 11.2) continue;
            items.Add((x + y, () => Box(g, x, y, 0.55, 0.5, 12 + rnd() * 6, Stage(Ho), c1, c2, Ho, true), false));   // 1.4.7 rolls the height when drawing
        }
        if (Ho > 0) PushHit(hits, "houses", Ho, 9.5, 4.2, 1.5, 1.5);
        double Fo = L("fortress"); if (Fo > 0) { items.Add((0, () => Walls(g, Fo, c1, c2), true)); PushHit(hits, "fortress", Fo, 3.2, 3.2, 1, 1); }
        foreach (var (id, pl) in PLOTS)
        {
            double lv = L(id); if (lv == 0) continue; double x = pl[0], y = pl[1], w = pl[2], d = pl[3]; if (w == 0) continue;
            double sc = 0.8 + Math.Min(10, lv) * 0.035;
            items.Add((x + y + w + d, () => Building(g, id, x, y, w * sc, d * sc, lv, c1, c2, snowy), false));
            PushHit(hits, id, lv, x, y, w, d);
        }
        var baronH = p.baron != null && !p.direct && s.houses != null ? s.houses[p.baron] : null;
        if (baronH != null && k != null && p.id != k.capital) items.Add((12.2, () => Banner(g, Iso(10.6, 1.6, 0), Houses.houseColor(baronH), c2), false));
        var vf = Vaults.fedAt(s, p.id); // 2.2: the federation vault stands here
        if (vf != null) { double vl = vf.vault.level; bool sieged = vf.vault.siegeBy != null; items.Add((10.3 + 9.4 + 3.2, () => VaultArt(g, 10.3, 9.4, vl, sieged), false)); }
        foreach (var it in items.Where(i => i.wall)) it.f();
        foreach (var it in items.Where(i => !i.wall).OrderBy(i => i.d)) it.f();
        if (snowy) { g.fillStyle = "rgba(255,255,255,.85)"; for (int i = 0; i < 160; i++) g.fillRect(rnd() * W, rnd() * H, 2, 2); }
        Paper(g, rnd);
        return hits;
    }

    static void PushHit(List<Hit> hits, string id, double level, double x, double y, double w, double d)
    {
        var (ax, ay) = Iso(x, y); var (bx, by) = Iso(x + w, y + d);
        hits.Add(new Hit(id, level, Math.Min(ax, bx) - 30, Math.Min(ay, by) - 60, Math.Max(ax, bx) + 30, Math.Max(ay, by) + 10));
    }
    static string Stage(double lv) => lv >= 7 ? "stone" : lv >= 4 ? "mixed" : "wood";

    static void Tile(SvgCanvas g, double x, double y, double w, double d, string fill, string stroke)
    {
        g.beginPath(); var a = Iso(x, y); var b = Iso(x + w, y); var c = Iso(x + w, y + d); var e = Iso(x, y + d);
        g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(e.x, e.y); g.closePath(); g.fillStyle = fill; g.fill();
        if (stroke != null) { g.strokeStyle = stroke; g.lineWidth = 1.2; g.stroke(); }
    }
    static void Face(SvgCanvas g, (double x, double y)[] pts, string fill)
    {
        g.beginPath(); g.moveTo(pts[0].x, pts[0].y); for (int i = 1; i < pts.Length; i++) g.lineTo(pts[i].x, pts[i].y); g.closePath();
        g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.1; g.stroke();
    }
    static (double x, double y) Up((double x, double y) q, double z) => (q.x, q.y - z);
    static string Shade(string hex) { int n = Convert.ToInt32(hex.Substring(1), 16); int F(int v) => Math.Max(0, (int)Math.Round(v * 0.82)); return $"rgb({F(n >> 16)},{F((n >> 8) & 255)},{F(n & 255)})"; }

    /// <summary>An isometric box with a roof. kind gable | flat | spire | dome.</summary>
    static void Box(SvgCanvas g, double x, double y, double w, double d, double ht, string st, string c1, string c2, double lv, bool small = false, string kind = "gable")
    {
        var m = MAT[st]; string wallL = m[0], wallR = m[1], roof = m[2];
        var A = Iso(x, y + d); var B = Iso(x + w, y + d); var Cc = Iso(x + w, y); var Dp = Iso(x, y);
        Face(g, new[] { A, B, Up(B, ht), Up(A, ht) }, wallL);
        Face(g, new[] { B, Cc, Up(Cc, ht), Up(B, ht) }, wallR);
        if (st == "mixed")
        {
            g.fillStyle = "rgba(150,145,135,.9)";
            foreach (var (p0, p1) in new[] { (A, B), (B, Cc) }) { g.beginPath(); g.moveTo(p0.x, p0.y); g.lineTo(p1.x, p1.y); var u1 = Up(p1, ht * 0.4); var u0 = Up(p0, ht * 0.4); g.lineTo(u1.x, u1.y); g.lineTo(u0.x, u0.y); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke(); }
        }
        if (st == "wood" && !small) { g.strokeStyle = "rgba(58,42,24,.45)"; g.lineWidth = 0.7; for (int i = 1; i < 4; i++) { g.beginPath(); var a = Up(A, ht * i / 4); var b = Up(B, ht * i / 4); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); } }
        if (st == "stone" && !small) { g.strokeStyle = "rgba(58,42,24,.3)"; g.lineWidth = 0.6; for (int i = 1; i < 5; i++) { g.beginPath(); var a = Up(B, ht * i / 5); var b = Up(Cc, ht * i / 5); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); } }
        g.fillStyle = "#3a2a18"; var mid = ((A.x + B.x) / 2, (A.y + B.y) / 2); g.fillRect(mid.Item1 - 2, mid.Item2 - Math.Min(9, ht * 0.45), 4, Math.Min(9, ht * 0.45));
        var top = new[] { Up(A, ht), Up(B, ht), Up(Cc, ht), Up(Dp, ht) };
        if (kind == "flat") { Face(g, top, wallR); Battlements(g, top); }
        else if (kind == "spire" || kind == "dome")
        {
            Face(g, top, roof);
            double cx = (top[0].x + top[2].x) / 2, cy = (top[0].y + top[2].y) / 2, r = Math.Max(6, (B.x - A.x) * 0.35);
            if (kind == "dome") { g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.closePath(); g.fillStyle = st == "stone" ? "#7d8f9a" : roof; g.fill(); g.strokeStyle = INK; g.stroke(); }
            else { g.beginPath(); g.moveTo(cx - r * 0.6, cy); g.lineTo(cx, cy - r * 3.2 - lv * 2); g.lineTo(cx + r * 0.6, cy); g.closePath(); g.fillStyle = roof; g.fill(); g.strokeStyle = INK; g.stroke(); }
        }
        else
        {
            double rh = Math.Max(6, (B.x - A.x) * 0.32);
            var m1 = ((top[0].x + top[3].x) / 2, (top[0].y + top[3].y) / 2 - rh); var m2 = ((top[1].x + top[2].x) / 2, (top[1].y + top[2].y) / 2 - rh);
            Face(g, new[] { top[0], top[1], m2, m1 }, roof);
            Face(g, new[] { top[1], top[2], m2 }, Shade(roof));
            if (st == "wood" && !small)
            {
                g.strokeStyle = "rgba(90,70,30,.5)"; g.lineWidth = 0.6;
                for (int i = 1; i < 5; i++) { double t = i / 5.0; g.beginPath(); g.moveTo(top[0].x + (top[1].x - top[0].x) * t, top[0].y + (top[1].y - top[0].y) * t); g.lineTo(m1.Item1 + (m2.Item1 - m1.Item1) * t, m1.Item2 + (m2.Item2 - m1.Item2) * t); g.stroke(); }
            }
        }
        if (lv >= 7 && !small) Banner(g, Up(Cc, ht + 4), c1, c2);
    }
    /// <summary>2.2 federation vault: a squat walled strongroom with a gilded dome, corner towers, treasure chests and the
    /// federation's gold-on-blue banner; bigger and richer with the vault level, with smoke when it is under siege.</summary>
    static void VaultArt(SvgCanvas g, double x, double y, double lv, bool sieged)
    {
        double w = 1.7 + Math.Min(11, lv) * 0.05, ht = 26 + lv * 1.5;
        // outer curtain wall
        Box(g, x - 0.35, y - 0.35, w + 0.7, w + 0.7, 9, "stone", "#2b4a7a", "#d4af37", 1, true, "flat");
        // the strongroom
        var A = Iso(x, y + w); var B = Iso(x + w, y + w); var C = Iso(x + w, y); var D = Iso(x, y);
        Face(g, new[] { A, B, Up(B, ht), Up(A, ht) }, "#cfc6b2");
        Face(g, new[] { B, C, Up(C, ht), Up(B, ht) }, "#aca28c");
        g.strokeStyle = "rgba(58,42,24,.35)"; g.lineWidth = 0.6;
        for (int i = 1; i < 6; i++) { g.beginPath(); var a = Up(A, ht * i / 6); var b = Up(B, ht * i / 6); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.beginPath(); a = Up(B, ht * i / 6); b = Up(C, ht * i / 6); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
        // iron-bound door
        var mid = ((A.x + B.x) / 2, (A.y + B.y) / 2); g.fillStyle = "#3a2a18"; g.fillRect(mid.Item1 - 4, mid.Item2 - 11, 8, 11);
        g.strokeStyle = "#6e6e6e"; g.lineWidth = 1; for (int i = 1; i < 3; i++) { g.beginPath(); g.moveTo(mid.Item1 - 4, mid.Item2 - 11 * i / 3); g.lineTo(mid.Item1 + 4, mid.Item2 - 11 * i / 3); g.stroke(); }
        var top = new[] { Up(A, ht), Up(B, ht), Up(C, ht), Up(D, ht) };
        Face(g, top, "#b9af98"); Battlements(g, top);
        // gilded dome
        double cx = (top[0].x + top[2].x) / 2, cy = (top[0].y + top[2].y) / 2, r = Math.Max(8, (B.x - A.x) * 0.42);
        g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.closePath(); g.fillStyle = "#d4af37"; g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
        g.fillStyle = "rgba(255,245,200,.6)"; g.beginPath(); g.arc(cx - r * 0.35, cy - r * 0.45, r * 0.22, 0, Math.PI * 2); g.fill();
        // corner towers
        foreach (var (tx, ty) in new[] { (x - 0.45, y - 0.45), (x + w + 0.05, y - 0.45), (x - 0.45, y + w + 0.05) })
            Box(g, tx, ty, 0.42, 0.42, ht * 0.8, "stone", "#2b4a7a", "#d4af37", 1, true, "flat");
        // chests at the door, more with the level
        for (int i = 0; i < Math.Min(5, 1 + Math.Floor(lv / 2)); i++)
        {
            var (bx, by) = Iso(x + 0.2 + i * 0.32, y + w + 0.55);
            g.fillStyle = "#7a4e22"; g.fillRect(bx - 4, by - 5, 8, 5); g.strokeStyle = INK; g.lineWidth = 0.6; g.strokeRect(bx - 4, by - 5, 8, 5);
            g.fillStyle = "#d4af37"; g.fillRect(bx - 4, by - 6, 8, 1.5); g.fillRect(bx - 0.8, by - 4, 1.6, 2);
        }
        Banner(g, Up(C, ht + 2), "#2b4a7a", "#d4af37");
        if (sieged)
        {
            g.fillStyle = "rgba(70,60,50,.35)";
            for (int i = 0; i < 6; i++) { g.beginPath(); g.arc(cx - 10 + i * 5, cy - r - 8 - i * 6, 6 + i * 1.5, 0, Math.PI * 2); g.fill(); }
        }
    }
    static void Battlements(SvgCanvas g, (double x, double y)[] top)
    {
        g.fillStyle = "#b3a993";
        for (double t = 0.05; t < 1; t += 0.22) { double x = top[0].x + (top[1].x - top[0].x) * t, y = top[0].y + (top[1].y - top[0].y) * t; g.fillRect(x - 2, y - 5, 4, 5); g.strokeStyle = INK; g.lineWidth = 0.6; g.strokeRect(x - 2, y - 5, 4, 5); }
    }
    static void Banner(SvgCanvas g, (double x, double y) at, string c1, string c2)
    {
        var (x, y) = at; g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 22); g.stroke();
        g.fillStyle = c1; g.beginPath(); g.moveTo(x, y - 22); g.lineTo(x + 14, y - 18); g.lineTo(x, y - 13); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = c2; g.fillRect(x + 1, y - 19, 5, 3);
    }
    static void Building(SvgCanvas g, string id, double x, double y, double w, double d, double lv, string c1, string c2, bool snowy)
    {
        string st = Stage(lv); double ht = 16 + lv * 2.4;
        switch (id)
        {
            case "palace":
                Box(g, x, y, w, d, ht + 14, st, c1, c2, lv, false, lv >= 4 ? "flat" : "gable");
                if (lv >= 4) { Box(g, x - 0.2, y - 0.2, 0.6, 0.6, ht + 30, st, c1, c2, lv, true, "spire"); Box(g, x + w - 0.4, y - 0.2, 0.6, 0.6, ht + 30, st, c1, c2, lv, true, "spire"); }
                Banner(g, Iso(x + w / 2, y + d / 2, ht + 26), c1, c2); break;
            case "temple": Box(g, x, y, w, d, ht + 6, st, c1, c2, lv, false, "spire"); break;
            case "university": Box(g, x, y, w, d, ht + 4, st, c1, c2, lv, false, "dome"); break;
            case "academy": case "barracks": Box(g, x, y, w, d, ht, st, c1, c2, lv, false, lv >= 4 ? "flat" : "gable"); break;
            case "market": for (int i = 0; i < 2 + Math.Min(4, Math.Floor(lv / 2)); i++) Stall(g, x + (i % 3) * 0.55, y + Math.Floor(i / 3.0) * 0.7, i % 2 == 1 ? c1 : "#d8c48a"); break;
            case "training_grounds":
                Tile(g, x, y, w, d, snowy ? "#e6e6e0" : "#cdb68a", INK);
                for (int i = 0; i < Math.Min(8, lv); i++) { var (px, py) = Iso(x + 0.3 + (i % 4) * 0.4, y + 0.3 + Math.Floor(i / 4.0) * 0.5); g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - 9); g.moveTo(px - 3, py - 6); g.lineTo(px + 3, py - 6); g.stroke(); }
                break;
            case "archery_range":
                Tile(g, x, y, w, d, snowy ? "#e6e6e0" : "#bfae80", INK);
                for (int i = 0; i < Math.Min(4, 1 + Math.Floor(lv / 3)); i++) { var (px, py) = Iso(x + w - 0.2, y + 0.3 + i * 0.3); g.fillStyle = "#e8dcc0"; g.beginPath(); g.arc(px, py - 7, 5, 0, 7); g.fill(); g.strokeStyle = "#a03020"; g.lineWidth = 1.5; g.beginPath(); g.arc(px, py - 7, 2.5, 0, 7); g.stroke(); }
                Box(g, x, y, 0.5, 0.5, 12, st, c1, c2, lv, true); break;
            case "stables": Box(g, x, y, w, d, ht - 4, st, c1, c2, lv); Fence(g, x - 0.1, y + d + 0.1, w + 0.4); break;
            case "siege_workshop":
                Box(g, x, y, w, d, ht - 2, st, c1, c2, lv);
                { var (px, py) = Iso(x + w + 0.3, y + d / 2); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(px - 8, py); g.lineTo(px + 8, py); g.moveTo(px, py); g.lineTo(px + 10, py - 18); g.stroke(); }
                break;
            case "arsenal":
                Box(g, x, y, w, d, ht, "stone", c1, c2, lv, false, "flat");
                { var (px, py) = Iso(x + w + 0.2, y + d); g.fillStyle = "#2a2420"; g.fillRect(px - 8, py - 4, 14, 4); g.beginPath(); g.arc(px - 6, py, 3, 0, 7); g.arc(px + 4, py, 3, 0, 7); g.fill(); }
                break;
            case "lumber_mill":
                Box(g, x, y, w, d, ht - 4, "wood", c1, c2, lv);
                for (int i = 0; i < Math.Min(5, lv); i++) { var (px, py) = Iso(x - 0.3, y + 0.2 + i * 0.2); g.fillStyle = "#9a7448"; g.beginPath(); g.ellipse(px, py - i, 9, 3, 0, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke(); }
                break;
            case "quarry":
                Tile(g, x, y, w + lv * 0.08, d + lv * 0.08, "#a8a090", INK);
                for (int i = 0; i < 3 + lv; i++) { var (px, py) = Iso(x + (i * 0.37) % w, y + (i * 0.61) % d); g.fillStyle = "#8c8578"; g.fillRect(px - 3, py - 3, 6, 4); g.strokeStyle = INK; g.lineWidth = 0.6; g.strokeRect(px - 3, py - 3, 6, 4); }
                break;
            case "iron_mine":
                {
                    var (px, py) = Iso(x + w / 2, y + d / 2); g.fillStyle = "#9a8a74"; g.beginPath(); g.moveTo(px - 40, py + 10); g.quadraticCurveTo(px, py - 34 - lv * 2, px + 40, py + 10); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.1; g.stroke();
                    g.fillStyle = "#2a2018"; g.beginPath(); g.arc(px, py + 6, 8, Math.PI, 0); g.fill();
                    if (lv >= 4) { g.strokeStyle = "#6a5034"; g.lineWidth = 2; g.beginPath(); g.moveTo(px + 9, py + 8); g.lineTo(px + 30, py + 14); g.stroke(); }
                }
                break;
            case "warehouse": Box(g, x, y, w, d, ht - 6, st, c1, c2, lv); break;
            default: Box(g, x, y, w, d, ht, st, c1, c2, lv); break;
        }
    }
    static void Stall(SvgCanvas g, double x, double y, string awning)
    {
        Box(g, x, y, 0.45, 0.4, 8, "wood", awning, awning, 1, true);
        var (px, py) = Iso(x + 0.22, y + 0.2, 13); g.fillStyle = awning; g.beginPath(); g.moveTo(px - 10, py); g.lineTo(px + 10, py); g.lineTo(px + 7, py - 6); g.lineTo(px - 7, py - 6); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke();
    }
    static void Fence(SvgCanvas g, double x, double y, double len)
    {
        g.strokeStyle = INK; g.lineWidth = 0.9; var (ax, ay) = Iso(x, y); var (bx, by) = Iso(x + len, y);
        g.beginPath(); g.moveTo(ax, ay - 5); g.lineTo(bx, by - 5); g.stroke();
        for (double t = 0; t <= 1; t += 0.2) { g.beginPath(); g.moveTo(ax + (bx - ax) * t, ay + (by - ay) * t); g.lineTo(ax + (bx - ax) * t, ay + (by - ay) * t - 7); g.stroke(); }
    }
    static void Field(SvgCanvas g, double x, double y, string season, bool snowy)
    {
        string col = snowy ? "#e8e8e2" : season == "autumn" ? "#d9b45a" : season == "summer" ? "#b9b462" : season == "spring" ? "#93b066" : "#b0a07a";
        Tile(g, x, y, 1.2, 1.2, col, "rgba(58,42,24,.55)");
        g.strokeStyle = "rgba(58,42,24,.3)"; g.lineWidth = 0.7;
        for (int i = 1; i < 6; i++) { g.beginPath(); var a = Iso(x + i * 0.2, y); var b = Iso(x + i * 0.2, y + 1.2); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    }
    static void Pier(SvgCanvas g, double x, double y, double lv, string c1)
    {
        Tile(g, x, y, 0.4, 1.8, "#a88a5c", INK);
        if (lv >= 2)
        {
            var (px, py) = Iso(x + 0.9, y + 1.2); g.fillStyle = "#6b4a2a"; g.beginPath(); g.moveTo(px - 14, py); g.lineTo(px + 14, py); g.lineTo(px + 9, py + 6); g.lineTo(px - 9, py + 6); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.9; g.stroke();
            g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - 22); g.stroke();
            g.fillStyle = lv >= 7 ? c1 : "#e8dcc0"; g.beginPath(); g.moveTo(px + 1, py - 21); g.quadraticCurveTo(px + 12, py - 12, px + 1, py - 3); g.closePath(); g.fill(); g.stroke();
        }
    }
    static void Tree(SvgCanvas g, double x, double y, bool conifer, bool snowy, string season)
    {
        var (px, py) = Iso(x, y); g.strokeStyle = INK; g.lineWidth = 1;
        g.fillStyle = "#6b4a2a"; g.fillRect(px - 1.5, py - 8, 3, 8);
        if (conifer) { g.fillStyle = snowy ? "#e8eee8" : "#4f6e4a"; g.beginPath(); g.moveTo(px - 8, py - 6); g.lineTo(px, py - 30); g.lineTo(px + 8, py - 6); g.closePath(); g.fill(); g.stroke(); }
        else { g.fillStyle = snowy ? "#d8dcd4" : season == "autumn" ? "#c48a3a" : season == "winter" ? "#9a8a6a" : "#6f8f4f"; g.beginPath(); g.arc(px, py - 16, 9, 0, 7); g.fill(); g.stroke(); }
    }
    static void Tent(SvgCanvas g, double x, double y)
    {
        var (px, py) = Iso(x, y); g.fillStyle = "#9a6a4a"; g.beginPath(); g.moveTo(px - 12, py); g.lineTo(px, py - 18); g.lineTo(px + 12, py); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
    }
    static void Walls(SvgCanvas g, double lv, string c1, string c2)
    {
        double r = 4.6 + lv * 0.12, x0 = 7 - r, y0 = 7 - r, x1 = 7 + r, y1 = 7 + r; string st = Stage(lv); double ht = 10 + lv * 2;
        string fill = st == "wood" ? "#9a7448" : st == "mixed" ? "#b3a993" : "#cfc6b2";
        void Seg((double, double) a, (double, double) b)
        {
            var A = Iso(a.Item1, a.Item2); var B = Iso(b.Item1, b.Item2); Face(g, new[] { A, B, (B.x, B.y - ht), (A.x, A.y - ht) }, fill);
            if (st == "wood") { g.strokeStyle = INK; g.lineWidth = 0.7; for (double t = 0; t <= 1; t += 0.05) { double x = A.x + (B.x - A.x) * t, y = A.y + (B.y - A.y) * t; g.beginPath(); g.moveTo(x, y - ht); g.lineTo(x, y - ht - 4); g.stroke(); } }
            else { g.fillStyle = fill; for (double t = 0.02; t < 1; t += 0.06) { double x = A.x + (B.x - A.x) * t, y = A.y + (B.y - A.y) * t; g.fillRect(x - 2, y - ht - 4, 4, 4); g.strokeStyle = INK; g.lineWidth = 0.5; g.strokeRect(x - 2, y - ht - 4, 4, 4); } }
        }
        Seg((x0, y0), (x1, y0)); Seg((x0, y0), (x0, y1)); Seg((x1, y0), (x1, y1)); Seg((x0, y1), (x1, y1));
        var (gx, gy) = Iso(7.6, y1); g.fillStyle = "#3a2a18"; g.beginPath(); g.arc(gx, gy - 6, 6, Math.PI, 0); g.lineTo(gx + 6, gy); g.lineTo(gx - 6, gy); g.fill();
        if (lv >= 7) Banner(g, (gx, gy - ht - 2), c1, c2);
    }
    static void Paper(SvgCanvas g, Func<double> rnd)
    {
        for (int i = 0; i < 1400; i++) { g.fillStyle = $"rgba(110,85,50,{Js.Str(Math.Round(rnd() * 0.05, 3))})"; g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1); }
        g.fillStyle = g.RadialGradient(W / 2, H / 2, H * 0.35, W * 0.65, (0, "rgba(0,0,0,0)"), (1, "rgba(90,60,30,.35)")); g.fillRect(0, 0, W, H);
    }
}
