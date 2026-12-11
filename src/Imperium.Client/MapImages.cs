using Imperium.Core;
using Imperium.Sim;
using Imperium.Data;

namespace Imperium.Client;

/// <summary>
/// Builds the world map's bitmaps as plain RGBA byte arrays (no engine types), so they can be tested and snapshotted
/// headless and handed to Godot as Image data. Look follows 1.4.7 ui/map.js: baked terrain (once per world) with
/// hillshade, noise, coastlines and rivers; a political overlay with realm colours, occupation stripes and borders.
/// </summary>
public static class MapImages
{
    public const int CS = 6;   // terrain pixels per map cell
    public const int R = 4;    // overlay pixels per map cell

    public static IEnumerable<(string k, (int r, int g, int b) c)> TerrainColors() { foreach (var kv in TCOL) yield return (kv.Key, kv.Value); }
    static readonly Dictionary<string, (int r, int g, int b)> TCOL = new()
    {
        ["ocean"] = (44, 82, 108), ["lake"] = (62, 112, 140), ["plains"] = (176, 170, 104), ["fertile"] = (134, 168, 86),
        ["forest"] = (72, 112, 58), ["hills"] = (158, 136, 92), ["mountains"] = (132, 124, 114), ["steppe"] = (196, 178, 120),
        ["tundra"] = (184, 188, 172), ["taiga"] = (66, 98, 80), ["desert"] = (222, 196, 138), ["high_mountains"] = (226, 223, 216),
    };

    public sealed class Rgba
    {
        public int W, H; public byte[] Px;
        public Rgba(int w, int h) { W = w; H = h; Px = new byte[w * h * 4]; }
        public void Blend(int x, int y, int r, int g, int b, double a)
        {
            if ((uint)x >= (uint)W || (uint)y >= (uint)H) return;
            int k = (y * W + x) * 4; double ia = 1 - a;
            Px[k] = (byte)(Px[k] * ia + r * a); Px[k + 1] = (byte)(Px[k + 1] * ia + g * a); Px[k + 2] = (byte)(Px[k + 2] * ia + b * a);
            Px[k + 3] = (byte)Math.Max(Px[k + 3], (int)(a * 255));
        }
    }

    static byte B(double v) => (byte)Math.Clamp((int)Math.Round(v), 0, 255);

    public static Rgba BakeTerrain(World w)
    {
        var m = w.map; int W = (int)m.w, H = (int)m.h;
        var img = new Rgba(W * CS, H * CS); var d = img.Px;
        double Ht(int x, int y) => m.height[Math.Clamp(y, 0, H - 1) * W + Math.Clamp(x, 0, W - 1)];
        uint rs = 12345; double Rnd() { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / (double)0x7fffffff; }
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++)
            {
                int i = y * W + x; int tid = (int)m.terr[i]; string t = C.TERRAIN_BY_ID[tid];
                var (cr, cg, cb) = TCOL[t];
                if (t == "ocean")
                {
                    double depth = Math.Clamp((m.seaLevel - m.height[i]) * 3, 0, 1);
                    cr = (int)(62 + (26 - 62) * depth); cg = (int)(112 + (52 - 112) * depth); cb = (int)(134 + (76 - 134) * depth);
                }
                for (int py = 0; py < CS; py++)
                    for (int px = 0; px < CS; px++)
                    {
                        double fx = x + (px + 0.5) / CS - 0.5, fy = y + (py + 0.5) / CS - 0.5;
                        int x0 = (int)Math.Floor(fx), y0 = (int)Math.Floor(fy); double tx = fx - x0;
                        double shade = tid >= 2 ? ((Ht(x0 - 1, y0 - 1) - Ht(x0 + 1, y0 + 1)) * (1 - tx) + (Ht(x0, y0 - 1) - Ht(x0 + 2, y0 + 1)) * tx) * 260 : 0;
                        double n = (Rnd() - 0.5) * 10;
                        int k = ((y * CS + py) * W * CS + x * CS + px) * 4;
                        d[k] = B(cr + shade + n); d[k + 1] = B(cg + shade + n); d[k + 2] = B(cb + shade * 0.8 + n); d[k + 3] = 255;
                    }
            }
        // coastlines
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++)
            {
                int i = y * W + x; bool land = m.terr[i] >= 2;
                if (x < W - 1 && land != (m.terr[i + 1] >= 2)) for (int py = 0; py < CS; py++) img.Blend((x + 1) * CS, y * CS + py, 20, 30, 30, 0.55);
                if (y < H - 1 && land != (m.terr[i + W] >= 2)) for (int px = 0; px < CS; px++) img.Blend(x * CS + px, (y + 1) * CS, 20, 30, 30, 0.55);
            }
        Glyphs(w, img);
        if (m.rivers != null) Rivers(img, m.rivers, CS);
        return img;
    }

    static void Tri(Rgba img, double ax, double ay, double bx, double by, double cx, double cy, int r, int g, int b, double a)
    {
        int minX = (int)Math.Floor(Math.Min(ax, Math.Min(bx, cx))), maxX = (int)Math.Ceiling(Math.Max(ax, Math.Max(bx, cx)));
        int minY = (int)Math.Floor(Math.Min(ay, Math.Min(by, cy))), maxY = (int)Math.Ceiling(Math.Max(ay, Math.Max(by, cy)));
        double E(double x0, double y0, double x1, double y1, double px, double py) => (x1 - x0) * (py - y0) - (y1 - y0) * (px - x0);
        double area = E(ax, ay, bx, by, cx, cy); if (area == 0) return;
        for (int y = minY; y <= maxY; y++)
            for (int x = minX; x <= maxX; x++)
            {
                double px = x + 0.5, py = y + 0.5;
                double w0 = E(bx, by, cx, cy, px, py) / area, w1 = E(cx, cy, ax, ay, px, py) / area, w2 = E(ax, ay, bx, by, px, py) / area;
                if (w0 >= 0 && w1 >= 0 && w2 >= 0) img.Blend(x, y, r, g, b, a);
            }
    }

    static void Glyphs(World w, Rgba img)
    {
        var m = w.map; int W = (int)m.w, H = (int)m.h;
        uint rs = 999; double Rnd() { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / (double)0x7fffffff; }
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++)
            {
                string t = C.TERRAIN_BY_ID[(int)m.terr[y * W + x]];
                double cx = x * CS + CS / 2.0, cy = y * CS + CS / 2.0;
                if (t == "mountains" && (x * 7 + y * 13) % 3 == 0)
                {
                    Tri(img, cx - 5, cy + 3, cx, cy - 5, cx + 5, cy + 3, 90, 82, 74, 0.9);
                    Tri(img, cx - 1.6, cy - 2.3, cx, cy - 5, cx + 1.6, cy - 2.3, 240, 240, 240, 0.8);
                }
                else if (t == "high_mountains" && (x * 5 + y * 3) % 2 == 0)
                {
                    Tri(img, cx - 5.5, cy + 3.5, cx, cy - 6, cx + 5.5, cy + 3.5, 118, 112, 106, 0.85);
                    Tri(img, cx - 2.6, cy - 1.5, cx, cy - 6, cx + 2.6, cy - 1.5, 250, 250, 252, 0.95);
                }
                else if (t == "taiga" && (x * 3 + y * 7) % 2 == 0) Tri(img, cx - 2, cy + 2.5, cx, cy - 4.5, cx + 2, cy + 2.5, 24, 48, 36, 0.8);
                else if (t == "forest" && (x * 3 + y * 7) % 2 == 0) Tri(img, cx - 2.5 + Rnd(), cy + 2, cx + Rnd() - 0.5, cy - 3.5, cx + 2.5, cy + 2, 38, 66, 32, 0.75);
                else if (t == "hills" && (x * 5 + y * 11) % 4 == 0)
                    for (double a = Math.PI * 1.1; a <= Math.PI * 1.9; a += 0.12) img.Blend((int)(cx + Math.Cos(a) * 3.5), (int)(cy + 2 + Math.Sin(a) * 3.5), 90, 70, 40, 0.6);
            }
    }

    /// <summary>1.4.7 RIVER_LOOK: the rivers redrawn in their seasonal look (frozen in winter, muddy in spring and autumn), only over
    /// land whose province has one of the season's climates. Null when the season has no look. Same size as the terrain bake.</summary>
    public static Rgba SeasonRivers(World w, string season)
    {
        var m = w.map; if (m.rivers == null || !Imperium.Data.C.RIVER_LOOK.TryGetValue(season ?? "", out var rl) || rl == null) return null;
        int W = (int)m.w, H = (int)m.h;
        var img = new Rgba(W * CS, H * CS);
        var mt = System.Text.RegularExpressions.Regex.Match(rl.color, @"rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)");
        int r = int.Parse(mt.Groups[1].Value), g = int.Parse(mt.Groups[2].Value), b = int.Parse(mt.Groups[3].Value);
        double a = double.Parse(mt.Groups[4].Value, System.Globalization.CultureInfo.InvariantCulture);
        Rivers(img, m.rivers, CS, r, g, b, a);
        var on = w.provinces.Select(p => rl.climates.Contains(p.climate ?? "temperate")).ToArray();
        for (int y = 0; y < H * CS; y++)
            for (int x = 0; x < W * CS; x++)
            {
                int pid = (int)m.owner[(y / CS) * W + x / CS];
                if (pid < 0 || !on[pid]) img.Px[(y * W * CS + x) * 4 + 3] = 0;
            }
        return img;
    }

    /// <summary>Rivers: quadratic curves through segment midpoints, width growing downstream (ui/map.js drawRivers).</summary>
    public static void Rivers(Rgba img, List<List<List<double>>> rivers, double scale, int r = 64, int g = 118, int b = 165, double a = 0.95)
    {
        foreach (var rv in rivers)
        {
            if (rv.Count < 2) continue;
            for (int k = 0; k < rv.Count - 1; k++)
            {
                double x0 = k > 0 ? (rv[k - 1][0] + rv[k][0]) / 2 : rv[0][0], y0 = k > 0 ? (rv[k - 1][1] + rv[k][1]) / 2 : rv[0][1];
                double qx = rv[k][0], qy = rv[k][1], wd = rv[k].Count > 2 ? rv[k][2] : 1;
                double x1 = k < rv.Count - 2 ? (rv[k][0] + rv[k + 1][0]) / 2 : rv[k + 1][0], y1 = k < rv.Count - 2 ? (rv[k][1] + rv[k + 1][1]) / 2 : rv[k + 1][1];
                double lw = Math.Max(0.6, wd * scale / 6), rad = lw / 2;
                for (int s = 0; s <= 12; s++)
                {
                    double t = s / 12.0, u = 1 - t;
                    double px = (u * u * x0 + 2 * u * t * qx + t * t * x1) * scale, py = (u * u * y0 + 2 * u * t * qy + t * t * y1) * scale;
                    Disc(img, px, py, rad, r, g, b, a);
                }
            }
        }
    }

    static void Disc(Rgba img, double cx, double cy, double rad, int r, int g, int b, double a)
    {
        int x0 = (int)Math.Floor(cx - rad - 1), x1 = (int)Math.Ceiling(cx + rad + 1), y0 = (int)Math.Floor(cy - rad - 1), y1 = (int)Math.Ceiling(cy + rad + 1);
        for (int y = y0; y <= y1; y++)
            for (int x = x0; x <= x1; x++)
            {
                double dx = x + 0.5 - cx, dy = y + 0.5 - cy, dist = Math.Sqrt(dx * dx + dy * dy);
                double cov = Math.Clamp(rad + 0.5 - dist, 0, 1);
                if (cov <= 0) continue;
                int k = (y * img.W + x) * 4;
                if ((uint)x >= (uint)img.W || (uint)y >= (uint)img.H) continue;
                img.Blend(x, y, r, g, b, a * cov * 0.6);
            }
    }

    // ------------------------------------------------------------------ political overlay

    public static (int r, int g, int b) ParseColor(string c)
    {
        if (string.IsNullOrEmpty(c)) return (128, 128, 128);
        if (c[0] == '#' && c.Length >= 7) { int n = Convert.ToInt32(c.Substring(1, 6), 16); return ((n >> 16) & 255, (n >> 8) & 255, n & 255); }
        var mt = System.Text.RegularExpressions.Regex.Match(c, @"hsl\((\d+),\s*(\d+)%,\s*(\d+)%\)");
        if (mt.Success)
        {
            double h = int.Parse(mt.Groups[1].Value) / 360.0, s = int.Parse(mt.Groups[2].Value) / 100.0, l = int.Parse(mt.Groups[3].Value) / 100.0;
            int F(int n) { double k = (n + h * 12) % 12; double a = s * Math.Min(l, 1 - l); return (int)Math.Round(255 * (l - a * Math.Max(-1, Math.Min(k - 3, Math.Min(9 - k, 1))))); }
            return (F(0), F(8), F(4));
        }
        return (128, 128, 128);
    }

    /// <summary>Political overlay at R px per cell: realm colour at 50% (occupied land striped with the occupier),
    /// independents pale, barbarians dark red, realm borders dark and thick, province borders faint.</summary>
    public static Rgba Political(World w, DayView v)
    {
        var m = w.map; int W = (int)m.w, H = (int)m.h;
        var img = new Rgba(W * R, H * R); var d = img.Px;
        int nK = w.kingdoms.Count;
        var kc = new (int r, int g, int b)[nK];
        for (int i = 0; i < nK; i++) kc[i] = ParseColor(w.kingdoms[i].color);
        var cell = m.owner;
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++)
            {
                int pid = (int)cell[y * W + x]; if (pid < 0) continue;
                int o = v.Owner[pid], c = v.Controller[pid];
                (int r, int g, int b) col; double a;
                bool stripe = false; (int r, int g, int b) sc = default;
                if (o >= 0) { col = kc[o]; a = 0.5; if (c >= 0 && c != o) { stripe = true; sc = kc[c]; } }
                else if (v.ProvType[pid] == 1) { col = (235, 228, 210); a = 0.35; }
                else if (v.ProvType[pid] == 2) { col = (120, 30, 25); a = 0.4; }
                else continue;
                for (int py = 0; py < R; py++)
                    for (int px = 0; px < R; px++)
                    {
                        int X = x * R + px, Y = y * R + py, k = (Y * W * R + X) * 4;
                        var cc = stripe && (X + Y) % 6 < 3 ? sc : col;
                        d[k] = (byte)cc.r; d[k + 1] = (byte)cc.g; d[k + 2] = (byte)cc.b; d[k + 3] = (byte)(a * 255);
                    }
            }
        // borders on cell edges
        int Key(int pid) => pid < 0 ? -1 : v.Owner[pid] >= 0 ? v.Owner[pid] : 100000 + pid;
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++)
            {
                int a = (int)cell[y * W + x];
                for (int dir = 0; dir < 2; dir++)
                {
                    int nx = x + (dir == 0 ? 1 : 0), ny = y + (dir == 1 ? 1 : 0);
                    if (nx >= W || ny >= H) continue;
                    int b = (int)cell[ny * W + nx]; if (a == b) continue;
                    bool thick;
                    if (a < 0 || b < 0) { if (!(a >= 0 && v.Owner[a] >= 0 || b >= 0 && v.Owner[b] >= 0)) continue; thick = true; }
                    else thick = Key(a) != Key(b);
                    for (int s = 0; s < R; s++)
                    {
                        if (dir == 0)
                        {
                            int X = nx * R;
                            if (thick) { Solid(img, X - 1, y * R + s, 25, 18, 10, 0.85); Solid(img, X, y * R + s, 25, 18, 10, 0.85); }
                            else Solid(img, X, y * R + s, 40, 30, 20, 0.35);
                        }
                        else
                        {
                            int Y = ny * R;
                            if (thick) { Solid(img, x * R + s, Y - 1, 25, 18, 10, 0.85); Solid(img, x * R + s, Y, 25, 18, 10, 0.85); }
                            else Solid(img, x * R + s, Y, 40, 30, 20, 0.35);
                        }
                    }
                }
            }
        return img;
    }

    static void Solid(Rgba img, int x, int y, int r, int g, int b, double a)
    {
        if ((uint)x >= (uint)img.W || (uint)y >= (uint)img.H) return;
        int k = (y * img.W + x) * 4;
        // composite the border over whatever overlay colour is there (premultiplied-free "over")
        double da = img.Px[k + 3] / 255.0, oa = a + da * (1 - a);
        if (oa <= 0) return;
        img.Px[k] = (byte)((r * a + img.Px[k] * da * (1 - a)) / oa);
        img.Px[k + 1] = (byte)((g * a + img.Px[k + 1] * da * (1 - a)) / oa);
        img.Px[k + 2] = (byte)((b * a + img.Px[k + 2] * da * (1 - a)) / oa);
        img.Px[k + 3] = (byte)(oa * 255);
    }

    /// <summary>Composite overlay (any scale) over terrain into a new image at terrain size (for headless snapshots).</summary>
    public static Rgba Compose(Rgba terrain, Rgba overlay)
    {
        var o = new Rgba(terrain.W, terrain.H); Array.Copy(terrain.Px, o.Px, o.Px.Length);
        for (int y = 0; y < o.H; y++)
            for (int x = 0; x < o.W; x++)
            {
                int sx = x * overlay.W / o.W, sy = y * overlay.H / o.H, k = (sy * overlay.W + sx) * 4;
                double a = overlay.Px[k + 3] / 255.0; if (a <= 0) continue;
                o.Blend(x, y, overlay.Px[k], overlay.Px[k + 1], overlay.Px[k + 2], a);
            }
        return o;
    }

    // ------------------------------------------------------------------ GPU map (shaders/provinces.gdshader)

    /// <summary>Province-id texture: one texel per map cell, r,g = province id + 1 (0 = water).</summary>
    public static Rgba ProvinceIds(World w)
    {
        int W = (int)w.map.w, H = (int)w.map.h; var img = new Rgba(W, H);
        for (int i = 0; i < W * H; i++) { int v = (int)w.map.owner[i] + 1; img.Px[i * 4] = (byte)(v & 255); img.Px[i * 4 + 1] = (byte)(v >> 8); img.Px[i * 4 + 3] = 255; }
        return img;
    }

    /// <summary>Political palette (provinces x 4 rows): fill, occupation stripe, border key + owned flag, highlight.</summary>
    public static Rgba PoliticalPalette(World w, DayView v, int selected = -1, int hover = -1)
    {
        int n = v.Owner.Length; var img = new Rgba(n, 4);
        var kc = new (int r, int g, int b)[w.kingdoms.Count];
        for (int i = 0; i < kc.Length; i++) kc[i] = ParseColor(w.kingdoms[i].color);
        void Set(int x, int row, int r, int g, int b, double a) { int k = (row * n + x) * 4; img.Px[k] = (byte)r; img.Px[k + 1] = (byte)g; img.Px[k + 2] = (byte)b; img.Px[k + 3] = (byte)Math.Round(a * 255); }
        for (int p = 0; p < n; p++)
        {
            int o = v.Owner[p], c = v.Controller[p];
            if (o >= 0) { var col = kc[o]; Set(p, 0, col.r, col.g, col.b, 0.5); if (c >= 0 && c != o) { var sc = kc[c]; Set(p, 1, sc.r, sc.g, sc.b, 1); } }
            else if (v.ProvType[p] == 1) Set(p, 0, 235, 228, 210, 0.35);
            else if (v.ProvType[p] == 2) Set(p, 0, 120, 30, 25, 0.4);
            int key = o >= 0 ? o + 1 : 1000 + p;
            Set(p, 2, key & 255, key >> 8, o >= 0 ? 255 : 0, 1);
            if (p == selected) Set(p, 3, 255, 233, 160, 0.45);
            else if (p == hover) Set(p, 3, 255, 255, 255, 0.18);
        }
        return img;
    }

    /// <summary>Small terrain preview, one pixel per cell (setup screen, 1.4.7 menu.js drawGeo).</summary>
    public static Rgba Preview(WorldMap m)
    {
        int W = (int)m.w, H = (int)m.h; var img = new Rgba(W, H);
        for (int i = 0; i < W * H; i++)
        {
            var (r, g, b) = TCOL[C.TERRAIN_BY_ID[(int)m.terr[i]]];
            if (m.river != null && m.river[i] != 0 && m.terr[i] >= 2) (r, g, b) = (70, 125, 170);
            img.Px[i * 4] = (byte)r; img.Px[i * 4 + 1] = (byte)g; img.Px[i * 4 + 2] = (byte)b; img.Px[i * 4 + 3] = 255;
        }
        return img;
    }
}
