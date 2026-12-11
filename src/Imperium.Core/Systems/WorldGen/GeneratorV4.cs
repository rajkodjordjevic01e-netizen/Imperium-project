namespace Imperium.Sim;

/// <summary>
/// Map generator 2 "Wide Seas" (GEN_VERSION 4, design: imperium-docs/mapgen/DESIGN_MAPGEN_2.md).
/// Land shape and height are made separately: continents are warped ellipses of uneven size with a minimum ocean gap,
/// height comes from curved mountain ranges laid anywhere on the land, so mountains are no longer always central.
/// Ranges get foothills, valleys beside them, a rain shadow east of them, and a High Mountain spine broken by passes.
/// High Mountains (terr 11) belong to no province. Every landmass stays one walkable piece (passes are carved if needed).
/// Rivers, provinces and links are the shared BuildProvinces stage.
/// </summary>
public static partial class Generator
{
    public static readonly Dictionary<string, (int w, int h, int provCells)> WORLD_SIZES = new()
    {
        ["small"] = (240, 160, 40), ["medium"] = (320, 214, 44), ["large"] = (400, 268, 50), ["extreme"] = (560, 374, 52),
    };
    /// <summary>Minimum ocean cells between two continents, per size.</summary>
    public static readonly Dictionary<string, int> CONTINENT_GAP = new() { ["small"] = 18, ["medium"] = 24, ["large"] = 30, ["extreme"] = 38 };
    /// <summary>Share of the map that is land, per world type: a little under the 1.4.7 values (0.45-0.58), which went into wider gaps
    /// between continents. The grid is ~1.8x bigger, so the land grows with it (Rajko 2026-12-11).</summary>
    public static readonly Dictionary<string, double> LAND_SHARE_V4 = new() { ["balanced"] = 0.50, ["rich"] = 0.52, ["militarized"] = 0.50, ["fragmented"] = 0.45 };
    public const double MAX_DRY_SHARE = 0.35;   // steppe + desert, share of land

    static (WorldMap map, List<Province> provinces, Preset preset) GenerateGeographyV4(string seed, string sizeKey, string presetName, double continentsOpt)
    {
        var rng = new Rng("geo4:" + seed);
        var preset = ResolvePreset(presetName, rng);
        double landShare = preset.id == "random" ? 0.42 + (preset.landRatio - 0.42) / 0.18 * 0.14 : LAND_SHARE_V4.TryGetValue(preset.id ?? "", out var ls) ? ls : 0.33;
        preset.landRatio = Math.Round(landShare * 1000) / 1000;
        int nCont;
        if (continentsOpt >= 1 && continentsOpt <= 5) nCont = ToInt32(continentsOpt);
        else if (preset.id == "balanced") nCont = rng.Int(2, 3);
        else nCont = Math.Max(1, Math.Min(5, ToInt32(preset.continents) == 0 ? 1 : ToInt32(preset.continents)));
        preset.continents = nCont;
        string sk = WORLD_SIZES.ContainsKey(sizeKey ?? "") ? sizeKey : "medium";
        var (w, h, provCells) = WORLD_SIZES[sk];
        int N = w * h; double scale = w / 400.0;
        var warpN = MakeNoise("w4" + seed); var detailN = MakeNoise("d4" + seed); var fineN = MakeNoise("f4" + seed);
        var lowN = MakeNoise("l4" + seed); var ridgeN = MakeNoise("r4" + seed); var basinN = MakeNoise("b4" + seed);
        var moistN = MakeNoise("m4" + seed); var tempN = MakeNoise("t4" + seed);
        double asp = (double)w / h;
        double Nz(Func<double, double, int, double> f, int x, int y, double freq, int oct, double off = 0) => f((double)x / h * freq + off, (double)y / h * freq + off, oct);

        // ---- 1. continents: spaced centres, uneven sizes, own direction and elongation
        var weights = new double[nCont]; double wsum = 0;
        for (int k = 0; k < nCont; k++) { weights[k] = JsMath.pow(0.4 + rng.Next() * 0.8, 1.5); wsum += weights[k]; }
        var cen = new List<(double x, double y, double r, double ang, double el)>();
        double landTarget = landShare * N;
        for (int k = 0; k < nCont; k++)
        {
            double bx = 0, by = 0, bd = -1;
            for (int t = 0; t < 60; t++)
            {
                double cx = rng.Float(0.2, 0.8) * w, cy = rng.Float(0.26, 0.74) * h;
                if (nCont == 1) { cx = rng.Float(0.4, 0.6) * w; cy = rng.Float(0.42, 0.58) * h; }
                double d = double.PositiveInfinity; foreach (var o in cen) d = Math.Min(d, Hypot(cx - o.x, cy - o.y));
                if (d > bd) { bd = d; bx = cx; by = cy; }
            }
            double r = Math.Sqrt(landTarget * weights[k] / wsum / Math.PI) * 1.25;
            cen.Add((bx, by, r, rng.Float(0, Math.PI), rng.Float(1.0, 2.2)));
        }
        var shape = new double[N]; var label = new int[N]; var detail = new float[N];
        double margin = 0.06 * h, soft = 0.14 * h;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int i = y * w + x;
                double wx = (Nz(warpN, x, y, 2.5, 4) - 0.5) * 0.35 * h, wy = (Nz(warpN, x, y, 2.5, 4, 17.3) - 0.5) * 0.35 * h;
                double best = -9; int bl = 0;
                for (int k = 0; k < cen.Count; k++)
                {
                    var c = cen[k];
                    double dx = x + wx - c.x, dy = y + wy - c.y, ca = Math.Cos(c.ang), sa = Math.Sin(c.ang), se = Math.Sqrt(c.el);
                    double u = (dx * ca + dy * sa) / (c.r * se), v = (-dx * sa + dy * ca) / (c.r / se);
                    double f = 1 - Math.Sqrt(u * u + v * v);
                    if (f > best) { best = f; bl = k; }
                }
                double dt = Nz(detailN, x, y, 4, 6); detail[i] = (float)dt;
                double e = Math.Min(Math.Min(x, w - 1 - x), Math.Min(y, h - 1 - y));
                double s = best + (dt - 0.5) * 0.9 + (Nz(fineN, x, y, 14, 4) - 0.5) * 0.28;
                if (e < soft) s -= JsMath.pow((soft - e) / soft, 1.5) * 1.2;
                if (e < margin * 0.5) s = -9;
                shape[i] = s; label[i] = bl;
            }
        var sorted = (double[])shape.Clone(); Array.Sort(sorted);
        double cut = sorted[Math.Min(N - 1, (int)Math.Floor(N * (1 - landShare * 1.06)))];
        var land = new bool[N]; for (int i = 0; i < N; i++) land[i] = shape[i] > cut;
        // ---- 2. ocean gap between continents
        int gap = CONTINENT_GAP[sk];
        if (nCont > 1)
            for (int k = 0; k < nCont; k++)
            {
                var src = new bool[N]; bool any = false;
                for (int i = 0; i < N; i++) if (land[i] && label[i] != k) { src[i] = true; any = true; }
                if (!any) continue;
                var d = Chamfer(src, w, h, gap + 2);
                for (int i = 0; i < N; i++) if (land[i] && label[i] == k && d[i] < gap) land[i] = false;
            }
        var terr = new byte[N];
        for (int i = 0; i < N; i++) terr[i] = (byte)(land[i] ? PLAINS : OCEAN);
        // ---- 3. specks out (the shared pass below removes islands under 14 cells); islets in open ocean
        {
            var dl = Chamfer(land, w, h, 10);
            int nIsl = (int)Js.Round(N / 9000.0);
            for (int k = 0, tries = 0; k < nIsl && tries < nIsl * 30; tries++)
            {
                int x = rng.Int(8, w - 9), y = rng.Int(8, h - 9);
                if (dl[y * w + x] < 9 || Math.Min(Math.Min(x, w - 1 - x), Math.Min(y, h - 1 - y)) < margin * 0.6) continue;
                double rr = rng.Float(2.5, 5.5);
                int R = (int)Math.Ceiling(rr * 1.4);
                for (int dy = -R; dy <= R; dy++)
                    for (int dx = -R; dx <= R; dx++)
                    {
                        int j = (y + dy) * w + x + dx;
                        if (dx * dx + dy * dy < JsMath.pow(rr * (0.7 + 0.6 * detail[j]), 2)) { land[j] = true; terr[j] = (byte)PLAINS; }
                    }
                k++;
            }
        }
        // ---- 4. mountain ranges: curved ridges, anywhere on the land
        var rf = new float[N]; var spine = new bool[N];
        var lmLabel = LabelComponents(land, w, h, out var lmSizes);
        var lmCells = new List<int>[lmSizes.Count]; for (int c = 0; c < lmCells.Length; c++) lmCells[c] = new List<int>();
        for (int i = 0; i < N; i++) if (lmLabel[i] >= 0 && lmSizes[lmLabel[i]] >= 400) lmCells[lmLabel[i]].Add(i);
        for (int c = 0; c < lmCells.Length; c++)
        {
            var cells = lmCells[c]; if (cells.Count < 400) continue;
            int nr = Math.Max(1, (int)Js.Round(cells.Count / 4500.0 * rng.Float(0.7, 1.4) * (1 + preset.mountainBias * 8)));
            for (int r = 0; r < nr; r++)
            {
                int s0 = cells[rng.Int(0, cells.Count - 1)];
                double px = s0 % w, py = s0 / w, ang = rng.Float(0, Math.PI * 2), len = rng.Float(30, 110) * scale, width = rng.Float(4, 9), peak = rng.Float(0.7, 1.0);
                bool hasSpine = peak > 0.74;
                int run = rng.Int(14, 30), gapLeft = 0, offLand = 0;
                for (int st = 0; st < len; st++)
                {
                    int ix = (int)px, iy = (int)py;
                    if (ix < 3 || iy < 3 || ix > w - 4 || iy > h - 4) break;
                    offLand = land[iy * w + ix] ? 0 : offLand + 1; if (offLand > 8) break;
                    bool core = hasSpine && gapLeft == 0;
                    if (gapLeft > 0) { gapLeft--; if (gapLeft == 0) run = rng.Int(14, 30); }
                    else if (--run <= 0) gapLeft = rng.Int(3, 5);
                    double wv = width * (0.6 + 0.8 * detail[iy * w + ix]); int R = (int)Math.Ceiling(wv * 2.2);
                    for (int dy = -R; dy <= R; dy++)
                        for (int dx = -R; dx <= R; dx++)
                        {
                            int X = ix + dx, Y = iy + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
                            int j = Y * w + X; double d = Math.Sqrt(dx * dx + dy * dy);
                            double rd = 1 - Math.Abs(Nz(ridgeN, X, Y, 6, 4) - 0.5) * 2;
                            double v = peak * Math.Exp(-(d / wv) * (d / wv)) * (0.55 + 0.45 * rd);
                            if (v > rf[j]) rf[j] = (float)v;
                            if (core && d < wv * 0.45) spine[j] = true;
                        }
                    ang += Gauss(rng) * 0.12; px += Math.Cos(ang); py += Math.Sin(ang);
                }
            }
        }
        var elev = new float[N]; var temp = new float[N]; var wet = new float[N]; var height = new float[N];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int i = y * w + x;
                elev[i] = (float)(Nz(lowN, x, y, 3, 5) * 0.42 + rf[i] * 0.75);
                temp[i] = (float)Math.Max(0, Math.Min(1, 0.02 + 0.96 * y / h + (Nz(tempN, x, y, 3.5, 3) - 0.5) * 0.22 - elev[i] * 0.08));
                wet[i] = (float)Nz(moistN, x, y, 5, 4);
            }
        // ---- 5. rain shadow: west wind, drier east of ranges; land median moisture kept
        {
            var before = LandValues(wet, land); double med0 = Median(before);
            for (int y = 0; y < h; y++) { double acc = 0; for (int x = 0; x < w; x++) { int i = y * w + x; acc = acc * 0.97 + rf[i] * 0.06; wet[i] = (float)Math.Max(0, Math.Min(1, wet[i] - acc * 0.9)); } }
            double shift = med0 - Median(LandValues(wet, land));
            for (int i = 0; i < N; i++) { double m = Math.Max(0, Math.Min(1, wet[i] + shift)); if (temp[i] > 0.72) m = Math.Max(0, m - (temp[i] - 0.72) * 1.1); wet[i] = (float)m; }
        }
        // ---- 6. lakes: low basins away from ranges and coasts
        var lake = new bool[N];
        {
            var dOcean = Chamfer(Not(land), w, h, 8);
            var bv = new float[N]; var vals = new List<double>();
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int i = y * w + x; bv[i] = (float)(Nz(basinN, x, y, 9, 3) + (Nz(fineN, x, y, 14, 4, 5.1) - 0.5) * 0.15); if (land[i]) vals.Add(bv[i]); }
            vals.Sort(); double lt = vals.Count > 0 ? vals[(int)(vals.Count * 0.08)] : 0;
            for (int i = 0; i < N; i++) lake[i] = land[i] && bv[i] < lt && rf[i] < 0.25 && dOcean[i] >= 6;
            var ll = LabelComponents(lake, w, h, out var lsz);
            for (int i = 0; i < N; i++) if (lake[i] && (lsz[ll[i]] < 5 || lsz[ll[i]] > 220)) lake[i] = false;   // no specks, no inland seas with thin rims
        }
        // ---- 7. classify (elevation bands by land quantile, climate as 1.4.7, valleys, dry-share cap)
        var lv = LandValues(elev, land); lv.Sort();
        double Q(double p) => lv[Math.Max(0, Math.Min(lv.Count - 1, (int)Math.Floor(lv.Count * p)))];
        double hmT = Q(0.94) * 0.97, mT = Q(0.90 - preset.mountainBias), hT = Q(0.77 - preset.mountainBias);
        double wetBoost = 0;
        for (int pass = 0; pass < 8; pass++)
        {
            int dry = 0, lc = 0;
            for (int i = 0; i < N; i++)
            {
                if (!land[i]) { terr[i] = OCEAN; continue; }
                terr[i] = (byte)ClassifyV4(elev[i], temp[i], Math.Min(1, wet[i] + wetBoost), rf[i], spine[i], hmT, mT, hT);
                if (lake[i] && terr[i] != HIGH) terr[i] = LAKE;
                if (terr[i] >= 2) { lc++; if (terr[i] == STEPPE || terr[i] == DESERT) dry++; }
            }
            if (lc == 0 || (double)dry / lc <= MAX_DRY_SHARE) break;
            wetBoost += 0.03;
        }
        // ---- 8. passes: every landmass one walkable piece
        CarvePasses(terr, w, h);
        // ---- height for shading, river flow and sea depth: land above sea by elevation, sea deeper away from coast
        const double SEA = 0.5;
        {
            var dCoast = Chamfer(LandMask(terr), w, h, 40);
            for (int i = 0; i < N; i++)
                height[i] = terr[i] == OCEAN ? (float)(SEA - 0.02 - Math.Min(1, dCoast[i] / 30.0) * 0.3) : (float)(SEA + 0.02 + elev[i] * 0.5);
        }
        // ---- shared clean-up as 1.4.7: tiny islands removed, enclosed water under 400 cells = lake
        {
            int Nb4(int i, int[] r) { int x = i % w, y = i / w, n = 0; if (x > 0) r[n++] = i - 1; if (x < w - 1) r[n++] = i + 1; if (y > 0) r[n++] = i - w; if (y < h - 1) r[n++] = i + w; return n; }
            var comp = new int[N]; Array.Fill(comp, -1); var nb = new int[4];
            var comps = new List<(bool water, List<int> cells)>();
            for (int i = 0; i < N; i++)
            {
                if (comp[i] != -1) continue;
                bool isWater = terr[i] <= 1; var stack = new Stack<int>(); stack.Push(i); comp[i] = comps.Count; var cells = new List<int>();
                while (stack.Count > 0)
                {
                    int c = stack.Pop(); cells.Add(c);
                    int k = Nb4(c, nb);
                    for (int q = 0; q < k; q++) { int n = nb[q]; if (comp[n] == -1 && (terr[n] <= 1) == isWater) { comp[n] = comps.Count; stack.Push(n); } }
                }
                comps.Add((isWater, cells));
            }
            foreach (var c in comps)
            {
                if (!c.water && c.cells.Count < 14) foreach (var i in c.cells) { terr[i] = OCEAN; height[i] = (float)(SEA - 0.03); }
                else if (c.water)
                {
                    bool touchesEdge = c.cells.Any(i => { int x = i % w, y = i / w; return x == 0 || y == 0 || x == w - 1 || y == h - 1; });
                    if (!touchesEdge && c.cells.Count < 400) foreach (var i in c.cells) terr[i] = LAKE;
                    else if (!touchesEdge) foreach (var i in c.cells) if (terr[i] == LAKE) terr[i] = OCEAN;
                }
            }
        }
        var (map, provinces) = BuildProvinces(rng, w, h, provCells, terr, height, wet, temp, SEA);
        return (map, provinces, preset);
    }

    static int ClassifyV4(double v, double t, double m, double rf, bool spine, double hmT, double mT, double hT)
    {
        if (spine && v >= hmT) return HIGH;
        if (v >= mT) return MOUNTAINS;
        if (v >= hT) return m > 0.58 ? (t < 0.3 ? TAIGA : FOREST) : HILLS;
        if (rf > 0.12 && rf < 0.35 && m > 0.42 && t >= 0.3 && t < 0.8) return FERTILE;   // valley beside a range
        if (t < 0.16) return TUNDRA;
        if (t < 0.3) return m > 0.47 ? TAIGA : m < 0.36 ? TUNDRA : PLAINS;
        if (t > 0.8 && m < 0.5) return DESERT;
        if (m > 0.6) return t < 0.36 ? TAIGA : FOREST;
        if (m > 0.5) return FERTILE;
        if (m < 0.4) return t > 0.72 ? DESERT : STEPPE;
        return PLAINS;
    }

    /// <summary>Joins every walkable pocket of a landmass to its largest walkable part by carving a 3-cell-wide pass
    /// (High Mountains become Mountains, lake cells become plains) along the shortest way.</summary>
    static void CarvePasses(byte[] terr, int w, int h)
    {
        int N = w * h;
        for (int iter = 0; iter < 400; iter++)
        {
            var landM = new bool[N]; var walk = new bool[N];
            for (int i = 0; i < N; i++) { landM[i] = terr[i] != OCEAN; walk[i] = terr[i] >= 2 && terr[i] != HIGH; }
            var lm = LabelComponents(landM, w, h, out _);
            var wl = LabelComponents(walk, w, h, out var wsz);
            // largest walkable piece per landmass
            var big = new Dictionary<int, int>();
            for (int i = 0; i < N; i++) if (walk[i]) { int l = lm[i], c = wl[i]; if (!big.TryGetValue(l, out var b) || wsz[c] > wsz[b] || (wsz[c] == wsz[b] && c < b)) big[l] = c; }
            int target = -1;
            for (int i = 0; i < N && target < 0; i++) if (walk[i] && big[lm[i]] != wl[i]) target = lm[i];
            if (target < 0) return;
            int main = big[target];
            // BFS from the main piece through non-ocean cells of this landmass until another walkable piece is reached
            var prev = new int[N]; Array.Fill(prev, -2); var q = new Queue<int>();
            for (int i = 0; i < N; i++) if (walk[i] && wl[i] == main) { prev[i] = -1; q.Enqueue(i); }
            int hit = -1;
            while (q.Count > 0 && hit < 0)
            {
                int c = q.Dequeue(); int x = c % w, y = c / w;
                foreach (var n in new[] { x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, y > 0 ? c - w : -1, y < h - 1 ? c + w : -1 })
                {
                    if (n < 0 || prev[n] != -2 || lm[n] != target) continue;
                    prev[n] = c;
                    if (walk[n] && wl[n] != main) { hit = n; break; }
                    q.Enqueue(n);
                }
            }
            if (hit < 0) return;
            for (int c = prev[hit]; c >= 0 && prev[c] != -1; c = prev[c])
            {
                int x = c % w, y = c / w;
                for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++)
                    {
                        int X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
                        int j = Y * w + X;
                        if (terr[j] == HIGH) terr[j] = MOUNTAINS; else if (terr[j] == LAKE && dx == 0 && dy == 0) terr[j] = PLAINS;
                    }
            }
        }
    }

    // ------------------------------------------------------------------ helpers
    static double Gauss(Rng rng) { double u = Math.Max(1e-12, rng.Next()), v = rng.Next(); return Math.Sqrt(-2 * Math.Log(u)) * Math.Cos(2 * Math.PI * v); }
    static bool[] Not(bool[] a) { var r = new bool[a.Length]; for (int i = 0; i < a.Length; i++) r[i] = !a[i]; return r; }
    static bool[] LandMask(byte[] terr) { var r = new bool[terr.Length]; for (int i = 0; i < terr.Length; i++) r[i] = terr[i] != OCEAN; return r; }
    static List<double> LandValues(float[] a, bool[] land) { var r = new List<double>(); for (int i = 0; i < a.Length; i++) if (land[i]) r.Add(a[i]); return r; }
    static double Median(List<double> v) { if (v.Count == 0) return 0.5; var s = v.ToArray(); Array.Sort(s); return s[s.Length / 2]; }

    /// <summary>Approximate Euclidean distance (cells) to the nearest source cell, two-pass chamfer 1/√2; capped at max.</summary>
    public static float[] Chamfer(bool[] src, int w, int h, double max)
    {
        int N = w * h; var d = new float[N]; const float D1 = 1f, D2 = 1.41421356f;
        for (int i = 0; i < N; i++) d[i] = src[i] ? 0 : (float)max;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int i = y * w + x; float v = d[i];
                if (x > 0) v = Math.Min(v, d[i - 1] + D1);
                if (y > 0) { v = Math.Min(v, d[i - w] + D1); if (x > 0) v = Math.Min(v, d[i - w - 1] + D2); if (x < w - 1) v = Math.Min(v, d[i - w + 1] + D2); }
                d[i] = v;
            }
        for (int y = h - 1; y >= 0; y--)
            for (int x = w - 1; x >= 0; x--)
            {
                int i = y * w + x; float v = d[i];
                if (x < w - 1) v = Math.Min(v, d[i + 1] + D1);
                if (y < h - 1) { v = Math.Min(v, d[i + w] + D1); if (x < w - 1) v = Math.Min(v, d[i + w + 1] + D2); if (x > 0) v = Math.Min(v, d[i + w - 1] + D2); }
                d[i] = v;
            }
        return d;
    }

    /// <summary>4-connected components of the true cells; -1 elsewhere.</summary>
    public static int[] LabelComponents(bool[] m, int w, int h, out List<int> sizes)
    {
        int N = w * h; var lab = new int[N]; Array.Fill(lab, -1); sizes = new List<int>(); var st = new Stack<int>();
        for (int i = 0; i < N; i++)
        {
            if (!m[i] || lab[i] >= 0) continue;
            int id = sizes.Count, n = 0; lab[i] = id; st.Push(i);
            while (st.Count > 0)
            {
                int c = st.Pop(); n++; int x = c % w, y = c / w;
                if (x > 0 && m[c - 1] && lab[c - 1] < 0) { lab[c - 1] = id; st.Push(c - 1); }
                if (x < w - 1 && m[c + 1] && lab[c + 1] < 0) { lab[c + 1] = id; st.Push(c + 1); }
                if (y > 0 && m[c - w] && lab[c - w] < 0) { lab[c - w] = id; st.Push(c - w); }
                if (y < h - 1 && m[c + w] && lab[c + w] < 0) { lab[c + w] = id; st.Push(c + w); }
            }
            sizes.Add(n);
        }
        return lab;
    }
}
