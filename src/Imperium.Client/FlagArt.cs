using System.Globalization;
using Imperium.Data;
using Imperium.Sim;

namespace Imperium.Client;

/// <summary>
/// 1.4.7 data/flags.js drawing (flagSVG / drawFlag) as a tiny engine-free rasterizer: field colour, division polygons,
/// and the symbol's SVG path (M L H V C A Z, even-odd fill), 4x4 supersampled, with a dark 1-pixel rim. Images are
/// cached per flag and size, so the front end can turn each into one texture.
/// </summary>
public static class FlagArt
{
    public static string Key(Flag f) => f == null ? "none" : $"{f.colors?[0]}|{f.colors?[1]}|{f.div}|{f.sym}|{f.symColor}";

    static readonly Dictionary<string, (int r, int g, int b)> HEX = C.FLAG_COLORS.ToDictionary(c => c["id"], c => MapImages.ParseColor(c["hex"]));
    public static (int r, int g, int b) Col(string id) => id != null && HEX.TryGetValue(id, out var c) ? c : HEX["red"];

    /// <summary>flags.js sanitizeFlag: null when the colours are not valid.</summary>
    public static Flag Sanitize(Flag f)
    {
        if (f?.colors == null || f.colors.Count < 2 || !HEX.ContainsKey(f.colors[0]) || !HEX.ContainsKey(f.colors[1])) return null;
        return new Flag
        {
            colors = new() { f.colors[0], f.colors[1] },
            div = Flags.DIVISION_IDS.Contains(f.div) ? f.div : "plain",
            sym = f.sym != null && C.SYMBOLS[f.sym] != null ? f.sym : "none",
            symColor = HEX.ContainsKey(f.symColor ?? "") ? f.symColor : f.colors[1],
        };
    }

    static readonly Dictionary<string, MapImages.Rgba> cache = new();
    static readonly object gate = new();

    /// <summary>RGBA image of the flag (w x h pixels). Same object for the same flag and size.</summary>
    public static MapImages.Rgba Render(Flag flag, int w, int h)
    {
        var f = Sanitize(flag) ?? new Flag { colors = new() { "grey", "white" }, div = "plain", sym = "none", symColor = "white" };
        string key = $"{Key(f)}@{w}x{h}";
        lock (gate) if (cache.TryGetValue(key, out var hit)) return hit;
        var img = Draw(f, w, h);
        lock (gate) cache[key] = img;
        return img;
    }

    const int SS = 4;   // supersamples per axis

    static MapImages.Rgba Draw(Flag f, int w, int h)
    {
        int W = w * SS, H = h * SS;
        var idx = new byte[W * H];   // 0 field, 1 second colour, 2 symbol
        foreach (var poly in Division(f.div, W, H)) FillPolys(idx, W, H, new List<List<(double, double)>> { poly }, 1, false);
        if (f.sym != "none" && w >= 8)
        {
            var (bx, by, sz) = SymbolBox(f.div, W, H);
            // 1.4.7's crescent path has two arcs that both become the same semicircle (SVG radius scaling), so it drew
            // nothing; a narrower inner arc gives the intended crescent
            var d = f.sym == "moon" ? "M15 3 A9 9 0 1 0 15 21 A4 9 0 0 1 15 3 Z" : C.SYMBOLS[f.sym].d;
            var subs = PathPolys(d, bx, by, sz / 24.0);
            FillPolys(idx, W, H, subs, 2, true);
        }
        var cols = new[] { Col(f.colors[0]), Col(f.colors[1]), Col(f.symColor) };
        var img = new MapImages.Rgba(w, h);
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int r = 0, g = 0, b = 0;
                for (int sy = 0; sy < SS; sy++) for (int sx = 0; sx < SS; sx++) { var c = cols[idx[(y * SS + sy) * W + x * SS + sx]]; r += c.r; g += c.g; b += c.b; }
                int n = SS * SS, k = (y * w + x) * 4;
                bool rim = x == 0 || y == 0 || x == w - 1 || y == h - 1;
                double m = rim ? 0.3 : 1;   // strokeRect rgba(0,0,0,.7)
                img.Px[k] = (byte)(r / n * m); img.Px[k + 1] = (byte)(g / n * m); img.Px[k + 2] = (byte)(b / n * m); img.Px[k + 3] = 255;
            }
        return img;
    }

    static (double x, double y, double sz) SymbolBox(string div, double W, double H)
    {
        double sz = Math.Min(W, H) * (div == "chief" ? 0.55 : 0.62);
        double cy = div == "chief" ? H * 0.62 : H / 2;
        return (W / 2 - sz / 2, cy - sz / 2, sz);
    }

    static List<List<(double, double)>> Division(string div, double W, double H)
    {
        double b = Math.Min(W, H);
        List<(double, double)> P(params double[] v) { var l = new List<(double, double)>(); for (int i = 0; i < v.Length; i += 2) l.Add((v[i], v[i + 1])); return l; }
        switch (div)
        {
            case "pale": return new() { P(W / 2, 0, W, 0, W, H, W / 2, H) };
            case "fess": return new() { P(0, H / 2, W, H / 2, W, H, 0, H) };
            case "quarterly": return new() { P(W / 2, 0, W, 0, W, H / 2, W / 2, H / 2), P(0, H / 2, W / 2, H / 2, W / 2, H, 0, H) };
            case "cross": { double t = b * 0.11; return new() { P(W * 0.36 - t, 0, W * 0.36 + t, 0, W * 0.36 + t, H, W * 0.36 - t, H), P(0, H / 2 - t, W, H / 2 - t, W, H / 2 + t, 0, H / 2 + t) }; }
            case "saltire": { double t = b * 0.12; return new() { P(0, 0, t, 0, W, H - t, W, H, W - t, H, 0, t), P(W, 0, W, t, t, H, 0, H, 0, H - t, W - t, 0) }; }
            case "chief": return new() { P(0, 0, W, 0, W, H * 0.3, 0, H * 0.3) };
            case "bend": return new() { P(0, 0, W, H, 0, H) };
            case "border": { double t = b * 0.1; return new() { P(0, 0, W, 0, W, t, 0, t), P(0, H - t, W, H - t, W, H, 0, H), P(0, 0, t, 0, t, H, 0, H), P(W - t, 0, W, 0, W, H, W - t, H) }; }
            case "stripes": { double s = H / 5; return new() { P(0, s, W, s, W, 2 * s, 0, 2 * s), P(0, 3 * s, W, 3 * s, W, 4 * s, 0, 4 * s) }; }
            default: return new();
        }
    }

    /// <summary>Scanline fill at pixel centres. evenOdd: all sub-paths together with the even-odd rule (SVG symbols);
    /// otherwise nonzero per polygon (division shapes are simple).</summary>
    static void FillPolys(byte[] idx, int W, int H, List<List<(double x, double y)>> polys, byte val, bool evenOdd)
    {
        var xs = new List<double>();
        for (int y = 0; y < H; y++)
        {
            double cy = y + 0.5; xs.Clear();
            foreach (var p in polys)
                for (int i = 0; i < p.Count; i++)
                {
                    var (x0, y0) = p[i]; var (x1, y1) = p[(i + 1) % p.Count];
                    if ((y0 <= cy && y1 > cy) || (y1 <= cy && y0 > cy)) xs.Add(x0 + (cy - y0) / (y1 - y0) * (x1 - x0));
                }
            if (xs.Count < 2) continue;
            xs.Sort();
            for (int i = 0; i + 1 < xs.Count; i += 2)
            {
                int a = Math.Max(0, (int)Math.Ceiling(xs[i] - 0.5)), e = Math.Min(W - 1, (int)Math.Floor(xs[i + 1] - 0.5));
                for (int x = a; x <= e; x++) idx[y * W + x] = val;
            }
            _ = evenOdd;   // pairing sorted crossings is the even-odd rule; simple division polygons give the same result
        }
    }

    /// <summary>Flattens an SVG path (absolute M L H V C A Z, as in flags.js) into polygons, scaled and offset.</summary>
    static List<List<(double, double)>> PathPolys(string d, double ox, double oy, double sc)
    {
        var res = new List<List<(double, double)>>();
        var cur = new List<(double, double)>();
        double cx = 0, cy = 0, sx = 0, sy = 0;
        var tok = Tokens(d); int i = 0; char cmd = 'M';
        double Num() => double.Parse(tok[i++], CultureInfo.InvariantCulture);
        void Add(double x, double y) => cur.Add((ox + x * sc, oy + y * sc));
        void Close() { if (cur.Count > 2) res.Add(cur); cur = new(); }
        while (i < tok.Count)
        {
            if (char.IsLetter(tok[i][0])) cmd = tok[i++][0];
            switch (cmd)
            {
                case 'M': Close(); cx = Num(); cy = Num(); sx = cx; sy = cy; Add(cx, cy); cmd = 'L'; break;
                case 'L': cx = Num(); cy = Num(); Add(cx, cy); break;
                case 'H': cx = Num(); Add(cx, cy); break;
                case 'V': cy = Num(); Add(cx, cy); break;
                case 'Z': case 'z': cx = sx; cy = sy; Close(); break;
                case 'C':
                {
                    double x1 = Num(), y1 = Num(), x2 = Num(), y2 = Num(), x = Num(), y = Num();
                    for (int k = 1; k <= 12; k++)
                    {
                        double t = k / 12.0, u = 1 - t;
                        Add(u * u * u * cx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x, u * u * u * cy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y);
                    }
                    cx = x; cy = y; break;
                }
                case 'A':
                {
                    double rx = Num(), ry = Num(), rot = Num(), large = Num(), sweep = Num(), x = Num(), y = Num();
                    foreach (var pt in Arc(cx, cy, rx, ry, rot, large != 0, sweep != 0, x, y)) Add(pt.Item1, pt.Item2);
                    cx = x; cy = y; break;
                }
                default: i++; break;
            }
        }
        Close();
        return res;
    }

    static List<string> Tokens(string d)
    {
        var o = new List<string>(); var sb = new System.Text.StringBuilder();
        void Flush() { if (sb.Length > 0) { o.Add(sb.ToString()); sb.Clear(); } }
        foreach (var ch in d)
        {
            if (char.IsLetter(ch)) { Flush(); o.Add(ch.ToString()); }
            else if (ch == ' ' || ch == ',') Flush();
            else if (ch == '-' && sb.Length > 0) { Flush(); sb.Append(ch); }
            else sb.Append(ch);
        }
        Flush();
        return o;
    }

    /// <summary>SVG elliptical arc (endpoint form) flattened to points, excluding the start point.</summary>
    static IEnumerable<(double, double)> Arc(double x1, double y1, double rx, double ry, double phiDeg, bool large, bool sweep, double x2, double y2)
    {
        if (rx == 0 || ry == 0) { yield return (x2, y2); yield break; }
        double phi = phiDeg * Math.PI / 180, cp = Math.Cos(phi), sp = Math.Sin(phi);
        double dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
        double x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
        rx = Math.Abs(rx); ry = Math.Abs(ry);
        double lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry);
        if (lam > 1) { rx *= Math.Sqrt(lam); ry *= Math.Sqrt(lam); }
        double num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
        double co = Math.Sqrt(Math.Max(0, num / den)) * (large == sweep ? -1 : 1);
        double cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx;
        double cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
        double Ang(double ux, double uy, double vx, double vy) { double a = Math.Atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; }
        double t1 = Ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
        double dt = Ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
        if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
        int n = Math.Max(4, (int)Math.Ceiling(Math.Abs(dt) / (Math.PI / 16)));
        for (int k = 1; k <= n; k++)
        {
            double t = t1 + dt * k / n;
            double ex = rx * Math.Cos(t), ey = ry * Math.Sin(t);
            yield return (cp * ex - sp * ey + cx, sp * ex + cp * ey + cy);
        }
    }
}
