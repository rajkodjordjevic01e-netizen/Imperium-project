namespace Imperium.Sim;

/// <summary>
/// world/noise.js + world/generator.js (GEN_VERSION 3): seeded terrain grid -> islands, lakes, rivers -> provinces.
/// Faithful port: JS Float32Array buffers are float[] here, and every store into them rounds to float exactly as
/// the typed array does (arithmetic stays in double, like JS). Sorts that can meet ties use the stable JsSort.
/// </summary>
public static partial class Generator
{
    /// <summary>4 = map generator 2 ("Wide Seas", GeneratorV4.cs). 3 = the 1.4.7 generator, kept for parity tests.</summary>
    public const int GEN_VERSION = 4;
    public static readonly Dictionary<string, (int w, int h, int provCells)> WORLD_SIZES_V3 = new()
    {
        ["small"] = (180, 120, 40), ["medium"] = (240, 160, 44), ["large"] = (300, 200, 50), ["extreme"] = (424, 283, 52),
    };
    const int OCEAN = 0, LAKE = 1, PLAINS = 2, FERTILE = 3, FOREST = 4, HILLS = 5, MOUNTAINS = 6, STEPPE = 7, TUNDRA = 8, TAIGA = 9, DESERT = 10, HIGH = 11;
    const int NT = 12;

    // ------------------------------------------------------------------ noise.js
    public static Func<double, double, int, double> MakeNoise(string seed)
    {
        var rng = new Rng(seed);
        var perm = new int[512]; var vals = new float[256];
        for (int i = 0; i < 256; i++) { perm[i] = i; vals[i] = (float)rng.Next(); }
        for (int i = 255; i > 0; i--) { int j = (int)Math.Floor(rng.Next() * (i + 1)); (perm[i], perm[j]) = (perm[j], perm[i]); }
        for (int i = 0; i < 256; i++) perm[i + 256] = perm[i];
        static double S(double t) => t * t * (3 - 2 * t);
        double V(int x, int y) => vals[perm[(x & 255) + perm[y & 255]]];
        double Noise(double x, double y)
        {
            int xi = (int)Math.Floor(x), yi = (int)Math.Floor(y); double xf = x - xi, yf = y - yi;
            double a = V(xi, yi), b = V(xi + 1, yi), c = V(xi, yi + 1), d = V(xi + 1, yi + 1);
            double u = S(xf), w = S(yf);
            return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
        }
        return (x, y, oct) =>
        {
            double amp = 1, freq = 1, total = 0, norm = 0;
            for (int o = 0; o < oct; o++) { total += Noise(x * freq, y * freq) * amp; norm += amp; amp *= 0.5; freq *= 2; }
            return total / norm;
        };
    }

    public static Preset ResolvePreset(string name, Rng rng)
    {
        if (name != "random")
        {
            var src = PRESETS.ContainsKey(name ?? "") ? PRESETS[name] : PRESETS["balanced"];
            var p = new Preset { name = src.name, landRatio = src.landRatio ?? 0, continents = src.continents ?? 0, resourceMult = src.resourceMult ?? 0, specialChance = src.specialChance ?? 0,
                startArmyMult = src.startArmyMult ?? 0, barbarianDensity = src.barbarianDensity ?? 0, independentShare = src.independentShare ?? 0, mountainBias = src.mountainBias ?? 0, desc = src.desc, id = name };
            if (src.aggressionBonus is double ab) (p.extra ??= new())["aggressionBonus"] = System.Text.Json.JsonSerializer.SerializeToElement(ab);
            return p;
        }
        return new Preset { id = "random", name = "Random", landRatio = rng.Float(0.42, 0.6), continents = rng.Int(1, 4), resourceMult = rng.Float(0.9, 1.3), specialChance = rng.Float(0.08, 0.2),
            startArmyMult = rng.Float(0.8, 2), barbarianDensity = rng.Float(0.6, 1.6), independentShare = rng.Float(0.2, 0.45), mountainBias = rng.Float(0, 0.06) };
    }

    // ------------------------------------------------------------------ generateGeography
    public static (WorldMap map, List<Province> provinces, Preset preset) GenerateGeography(string seed, string sizeKey, string presetName, double continentsOpt, int version = GEN_VERSION)
        => version <= 3 ? GenerateGeographyV3(seed, sizeKey, presetName, continentsOpt) : GenerateGeographyV4(seed, sizeKey, presetName, continentsOpt);

    static (WorldMap map, List<Province> provinces, Preset preset) GenerateGeographyV3(string seed, string sizeKey, string presetName, double continentsOpt)
    {
        var rng = new Rng("geo:" + seed);
        var preset = ResolvePreset(presetName, rng);
        if (preset.id == "balanced") preset.desc = "One continent, balanced resources.";   // the 1.4.7 text, kept for parity
        int nCont = continentsOpt >= 1 && continentsOpt <= 5 ? ToInt32(continentsOpt) : Math.Max(1, Math.Min(5, ToInt32(preset.continents) == 0 ? 1 : ToInt32(preset.continents)));
        preset.continents = nCont;
        var (w, h, provCells) = WORLD_SIZES_V3.TryGetValue(sizeKey ?? "", out var sz) ? sz : WORLD_SIZES_V3["medium"];
        int N = w * h;
        var elev = MakeNoise("e" + seed); var moist = MakeNoise("m" + seed); var warp = MakeNoise("w" + seed);
        var centres = new List<double[]>();
        if (nCont <= 1) centres.Add(new[] { 0.5, 0.5, 0.62 });
        else
        {
            double r0 = 0.62 / Math.Sqrt(nCont) * 1.08;
            { double a = rng.Float(0.25, 0.75), b = rng.Float(0.28, 0.72); centres.Add(new[] { a, b, r0 * rng.Float(0.9, 1.1) }); }
            while (centres.Count < nCont)
            {
                double[] best = null; double bd = -1;
                for (int t = 0; t < 40; t++)
                {
                    double c0 = rng.Float(0.16, 0.84), c1 = rng.Float(0.2, 0.8);
                    double d = double.PositiveInfinity; foreach (var o in centres) d = Math.Min(d, Hypot((c0 - o[0]) * ((double)w / h), c1 - o[1]));
                    if (d > bd) { bd = d; best = new[] { c0, c1 }; }
                }
                centres.Add(new[] { best[0], best[1], r0 * rng.Float(0.88, 1.12) });
            }
        }
        var height = new float[N]; var wet = new float[N]; var temp = new float[N];
        var tnoise = MakeNoise("t" + seed);
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                double nx = (double)x / w, ny = (double)y / h;
                double wx = nx + (warp(nx * 3, ny * 3, 3) - 0.5) * 0.25, wy = ny + (warp(nx * 3 + 9, ny * 3 + 9, 3) - 0.5) * 0.25;
                double mask = 0, d1 = double.PositiveInfinity, d2 = double.PositiveInfinity;
                foreach (var c in centres)
                {
                    double dx = (wx - c[0]) / (c[2] * (w > h ? 1 : (double)h / w) * 1.25), dy = (wy - c[1]) / c[2];
                    double dn = Math.Sqrt(dx * dx + dy * dy);
                    mask = Math.Max(mask, 1 - dn);
                    if (dn < d1) { d2 = d1; d1 = dn; } else if (dn < d2) d2 = dn;
                }
                if (centres.Count > 1) mask -= Math.Max(0, 0.16 - (d2 - d1)) * 7;
                double e = elev(nx * 4.2, ny * 4.2 * ((double)h / w) * 1.5, 6);
                double ridge = 1 - Math.Abs(elev(nx * 7 + 31, ny * 7 + 17, 4) - 0.5) * 2;
                height[y * w + x] = (float)(mask * 0.75 + e * 0.55 + ridge * 0.12 - Math.Max(0, 0.04 - Math.Min(Math.Min(nx, ny), Math.Min(1 - nx, 1 - ny))) * 8);
                wet[y * w + x] = (float)moist(nx * 5 + 50, ny * 5 + 50, 4);
                temp[y * w + x] = (float)Math.Max(0, Math.Min(1, 0.02 + 0.96 * ny + (tnoise(nx * 3.5, ny * 3.5, 3) - 0.5) * 0.22));
            }
        var sorted = new double[N]; for (int i = 0; i < N; i++) sorted[i] = height[i];
        Array.Sort(sorted);
        double sea = sorted[(int)Math.Floor(N * (1 - preset.landRatio))];
        var landHeights = sorted.Where(v => v > sea).ToArray();
        double Q(double p) => landHeights[Math.Min(landHeights.Length - 1, (int)Math.Floor(landHeights.Length * p))];
        double mountainT = Q(0.9 - preset.mountainBias), hillT = Q(0.76 - preset.mountainBias);
        var terr = new byte[N];
        int Classify(int i)
        {
            double v = height[i];
            temp[i] = (float)Math.Max(0, temp[i] - Math.Max(0, v - sea) * 0.18);
            double t = temp[i];
            if (t > 0.72) wet[i] = (float)Math.Max(0, wet[i] - (t - 0.72) * 1.1);
            double m = wet[i];
            if (v >= mountainT) return MOUNTAINS;
            if (v >= hillT) return m > 0.58 ? (t < 0.3 ? TAIGA : FOREST) : HILLS;
            if (t < 0.16) return TUNDRA;
            if (t < 0.3) return m > 0.47 ? TAIGA : m < 0.36 ? TUNDRA : PLAINS;
            if (t > 0.8 && m < 0.5) return DESERT;
            if (m > 0.6) return t < 0.36 ? TAIGA : FOREST;
            if (m > 0.5) return FERTILE;
            if (m < 0.4) return t > 0.72 ? DESERT : STEPPE;
            return PLAINS;
        }
        for (int i = 0; i < N; i++) terr[i] = (byte)(height[i] <= sea ? OCEAN : Classify(i));
        int Idx(int x, int y) => y * w + x;
        var nbBuf = new int[4];
        int Nb4(int i, int[] r) { int x = i % w, y = i / w, n = 0; if (x > 0) r[n++] = i - 1; if (x < w - 1) r[n++] = i + 1; if (y > 0) r[n++] = i - w; if (y < h - 1) r[n++] = i + w; return n; }
        // remove tiny islands and mark interior water bodies as lakes
        var comp = new int[N]; Array.Fill(comp, -1);
        var comps = new List<(bool water, List<int> cells)>();
        {
            var nb = new int[4];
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
        }
        foreach (var c in comps)
        {
            if (!c.water && c.cells.Count < 14) foreach (var i in c.cells) terr[i] = OCEAN;
            else if (c.water)
            {
                bool touchesEdge = c.cells.Any(i => { int x = i % w, y = i / w; return x == 0 || y == 0 || x == w - 1 || y == h - 1; });
                if (!touchesEdge && c.cells.Count < 400) foreach (var i in c.cells) terr[i] = LAKE;
            }
        }
        // random small islands
        int nIslands = rng.Int(Math.Max(1, Js.Round(N / 12000.0)), Math.Max(3, Js.Round(N / 3800.0)));
        bool LandNear(int i, int r, HashSet<int> own)
        {
            int x = i % w, y = i / w;
            for (int dy = -r; dy <= r; dy++)
                for (int dx = -r; dx <= r; dx++)
                {
                    int xx = x + dx, yy = y + dy;
                    if (xx < 0 || yy < 0 || xx >= w || yy >= h) return true;
                    int j = yy * w + xx;
                    if (terr[j] >= 2 && !(own != null && own.Contains(j))) return true;
                }
            return false;
        }
        for (int k = 0, tries = 0; k < nIslands && tries < nIslands * 30; tries++)
        {
            int x = rng.Int(6, w - 7), y = rng.Int(6, h - 7), start = Idx(x, y);
            if (terr[start] != OCEAN || LandNear(start, 5, null)) continue;
            int target = rng.Int(14, 14 + Js.Round(JsMath.pow(rng.Next(), 2) * 100));
            var cellSet = new HashSet<int> { start }; var cellList = new List<int> { start }; var front = new List<int> { start };
            var nb = new int[4];
            while (cellSet.Count < target && front.Count > 0)
            {
                int c = front[rng.Int(0, front.Count - 1)];
                int kk = Nb4(c, nb); var nbs = new List<int>();
                for (int q = 0; q < kk; q++) { int n = nb[q]; if (!cellSet.Contains(n) && terr[n] == OCEAN && !LandNear(n, 2, cellSet)) nbs.Add(n); }
                if (nbs.Count == 0) { front.RemoveAt(front.IndexOf(c)); continue; }
                int pick = rng.Pick(nbs); cellSet.Add(pick); cellList.Add(pick); front.Add(pick);
            }
            if (cellSet.Count < 14) continue;
            bool hilly = rng.Chance(0.3);
            foreach (var i in cellList) { height[i] = (float)(sea + 0.01 + rng.Next() * (hilly ? (hillT - sea) * 1.2 : (hillT - sea) * 0.6)); terr[i] = (byte)Classify(i); }
            k++;
        }
        // a few extra inland lakes in wet lowlands
        for (int k = 0; k < Js.Round(N / 6000.0); k++)
        {
            int x = rng.Int(10, w - 11), y = rng.Int(10, h - 11), i = Idx(x, y);
            if (terr[i] < 2 || terr[i] == MOUNTAINS || wet[i] < 0.5) continue;
            int r = rng.Int(1, 2);
            for (int dy = -r; dy <= r; dy++) for (int dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 1) { int j = Idx(x + dx, y + dy); if (terr[j] >= 2) terr[j] = LAKE; }
        }
        var (map, provinces) = BuildProvinces(rng, w, h, provCells, terr, height, wet, temp, sea);
        return (map, provinces, preset);
    }

    /// <summary>Shared by every generator version: rivers, provinces (seeded flood fill), province stats, landmass links, passes.
    /// High Mountain cells (terr 11) belong to no province, so no province edge crosses them.</summary>
    static (WorldMap map, List<Province> provinces) BuildProvinces(Rng rng, int w, int h, int provCells, byte[] terr, float[] height, float[] wet, float[] temp, double sea)
    {
        int N = w * h;
        int Idx(int x, int y) => y * w + x;
        int Nb4(int i, int[] r) { int x = i % w, y = i / w, n = 0; if (x > 0) r[n++] = i - 1; if (x < w - 1) r[n++] = i + 1; if (y > 0) r[n++] = i - w; if (y < h - 1) r[n++] = i + w; return n; }
        var (river, rivers) = MakeRivers(w, h, terr, height, wet, temp, rng);
        // ---- provinces: seeded flood fill with terrain cost
        var land = new List<int>(); for (int i = 0; i < N; i++) if (terr[i] >= 2 && terr[i] != HIGH) land.Add(i);
        double minD = Math.Sqrt(provCells) * 0.95;
        var seeds = new List<int>();
        var grid = new Dictionary<(int, int), List<int>>(); int gs = (int)Math.Ceiling(minD);
        bool OkSeed(int i)
        {
            int x = i % w, y = i / w; int gx = (int)Math.Floor((double)x / gs), gy = (int)Math.Floor((double)y / gs);
            for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++)
                    if (grid.TryGetValue((gx + a, gy + b), out var lst))
                        foreach (var s in lst) { int sx = s % w, sy = s / w; if ((double)(sx - x) * (sx - x) + (double)(sy - y) * (sy - y) < minD * minD) return false; }
            return true;
        }
        void AddSeed(int i) { int x = i % w, y = i / w; var key = (x / gs, y / gs); if (!grid.TryGetValue(key, out var l)) grid[key] = l = new List<int>(); l.Add(i); seeds.Add(i); }
        var order = rng.Shuffle(new List<int>(land));
        foreach (var i in order) if (OkSeed(i)) AddSeed(i);
        double[] COST = { 99, 99, 1, 1, 1.4, 1.7, 3.2, 1, 1.2, 1.5, 1.3, 99 };
        double CellCost(int i) => COST[terr[i]] + (river[i] != 0 ? 1.2 : 0);
        var owner = new int[N]; Array.Fill(owner, -1);
        var dist = new float[N]; Array.Fill(dist, float.PositiveInfinity);
        var heap = new JsHeap3();
        for (int p = 0; p < seeds.Count; p++) { dist[seeds[p]] = 0; heap.Push(0, seeds[p], p); }
        {
            var nb = new int[4];
            while (heap.Count > 0)
            {
                var (d, i, p) = heap.Pop(); if (owner[i] != -1) continue; owner[i] = p;
                int kk = Nb4(i, nb);
                for (int q = 0; q < kk; q++) { int n = nb[q]; if (owner[n] == -1 && terr[n] >= 2 && terr[n] != HIGH) { double nd = d + CellCost(n); if (nd < dist[n]) { dist[n] = (float)nd; heap.Push(nd, n, p); } } }
            }
        }
        // merge small provinces into their largest neighbour
        int[] CountCells() { var c = new int[seeds.Count]; for (int i = 0; i < N; i++) if (owner[i] >= 0) c[owner[i]]++; return c; }
        var counts = CountCells();
        {
            var nb = new int[4];
            for (int pass = 0; pass < 3; pass++)
                for (int p = 0; p < seeds.Count; p++)
                {
                    if (counts[p] == 0 || counts[p] >= provCells * 0.3) continue;
                    var nbKeys = new List<int>(); var nbCount = new Dictionary<int, int>();
                    for (int i = 0; i < N; i++)
                        if (owner[i] == p)
                        {
                            int kk = Nb4(i, nb);
                            for (int q = 0; q < kk; q++) { int o = owner[nb[q]]; if (o >= 0 && o != p) { if (!nbCount.ContainsKey(o)) { nbCount[o] = 0; nbKeys.Add(o); } nbCount[o]++; } }
                        }
                    if (nbKeys.Count == 0) continue;
                    int best = -1, bc = -1; foreach (var k in nbKeys) if (nbCount[k] > bc) { bc = nbCount[k]; best = k; }
                    for (int i = 0; i < N; i++) if (owner[i] == p) owner[i] = best;
                    counts[best] += counts[p]; counts[p] = 0;
                }
        }
        var remap = new int[seeds.Count]; Array.Fill(remap, -1); int np = 0;
        for (int p = 0; p < seeds.Count; p++) if (counts[p] > 0) remap[p] = np++;
        for (int i = 0; i < N; i++) if (owner[i] >= 0) owner[i] = remap[owner[i]];
        // province stats
        var P = new PStat[np];
        for (int p = 0; p < np; p++) P[p] = new PStat { id = p, tcount = new int[NT] };
        {
            var nb = new int[4];
            for (int i = 0; i < N; i++)
            {
                int p = owner[i]; if (p < 0) continue; var pr = P[p]; int x = i % w, y = i / w;
                pr.cells++; pr.sx += x; pr.sy += y; pr.tcount[terr[i]]++; if (river[i] != 0) pr.river++; pr.hsum += height[i]; pr.wsum += wet[i]; pr.tsum += temp[i];
                int kk = Nb4(i, nb);
                for (int q = 0; q < kk; q++)
                {
                    int n = nb[q];
                    if (terr[n] == OCEAN) pr.coastal = true; else if (terr[n] == LAKE) pr.lakeside = true;
                    int q2 = owner[n];
                    if (q2 >= 0 && q2 != p)
                    {
                        if (!pr.nb.TryGetValue(q2, out var e)) { e = new int[2]; pr.nb[q2] = e; pr.nbOrder.Add(q2); }
                        e[0]++; if (river[i] != 0 || river[n] != 0) e[1]++;
                    }
                }
            }
        }
        var provinces = new List<Province>(np);
        foreach (var pr in P)
        {
            double cx = pr.sx / pr.cells, cy = pr.sy / pr.cells;
            if (owner[Idx(Js.RoundI(cx), Js.RoundI(cy))] != pr.id)
            {
                int best = -1; double bd = double.PositiveInfinity;
                for (int i = 0; i < N; i++) if (owner[i] == pr.id) { double d = JsMath.pow(i % w - cx, 2) + JsMath.pow(i / w - cy, 2); if (d < bd) { bd = d; best = i; } }
                cx = best % w; cy = best / w;
            }
            int tid = 2, tc = -1; for (int t = 2; t < NT; t++) if (pr.tcount[t] > tc) { tc = pr.tcount[t]; tid = t; }
            var mix = new NumMap();
            for (int t = 0; t < NT; t++) { double v = Js.Round((double)pr.tcount[t] / pr.cells * 100) / 100; if (v > 0) mix[TERRAIN_BY_ID[t]] = v; }
            var nbs = new List<Neighbor>();
            foreach (var id in pr.nbOrder) { var e = pr.nb[id]; nbs.Add(new Neighbor { id = id, len = e[0], river = e[1] >= 2 }); }
            provinces.Add(new Province
            {
                id = pr.id, cells = pr.cells, cx = Js.Round(cx * 10) / 10, cy = Js.Round(cy * 10) / 10, terrain = TERRAIN_BY_ID[tid], temp = Js.Round(pr.tsum / pr.cells * 100) / 100,
                climate = Terrain.climateOf(pr.tsum / pr.cells), river = pr.river >= 3, coastal = pr.coastal, lakeside = pr.lakeside, mix = mix, neighbors = nbs,
            });
        }
        foreach (var p in provinces)
            foreach (var n in p.neighbors)
            {
                var q2 = provinces[n.id]; double d = Hypot(p.cx - q2.cx, p.cy - q2.cy);
                double tm = (TERRAIN[q2.terrain].move.Value + TERRAIN[p.terrain].move.Value) / 2;
                n.dist = Js.Round(d * 10) / 10; n.cost = Js.Round(d * tm * (n.river ? RIVER_MODS["crossingCost"] : 1) * 10) / 10;
            }
        var compOf = LinkLandmasses(provinces);
        var lmCells = new Dictionary<int, double>(); var lmCount = new Dictionary<int, int>(); var lmKeys = new List<int>();
        for (int i = 0; i < provinces.Count; i++)
        {
            int c = compOf[i];
            if (!lmCells.ContainsKey(c)) { lmCells[c] = 0; lmCount[c] = 0; lmKeys.Add(c); }
            lmCells[c] += provinces[i].cells; lmCount[c]++;
        }
        var lmOrder = new List<int>(lmKeys);
        Js.JsSort(lmOrder, (a, b) => { double r = lmCells[b] - lmCells[a]; if (r == 0) r = a - b; return r < 0 ? -1 : r > 0 ? 1 : 0; });
        var lmId = new Dictionary<int, int>(); for (int i = 0; i < lmOrder.Count; i++) lmId[lmOrder[i]] = i;
        for (int i = 0; i < provinces.Count; i++) { provinces[i].landmass = lmId[compOf[i]]; provinces[i].island = lmCount[compOf[i]] <= 3; }
        bool Rough(Province p) => p.terrain == "mountains" || p.terrain == "hills";
        foreach (var p in provinces)
        {
            p.pass = false;
            if (!Rough(p)) continue;
            var lows = p.neighbors.Where(n => !n.sea && !Rough(provinces[n.id])).Select(n => n.id).ToList();
            if (lows.Count < 2) continue;
            var seen = new HashSet<int> { lows[0], p.id }; var frontier = new List<int> { lows[0] };
            for (int d = 0; d < 5 && frontier.Count > 0; d++)
            {
                var nf = new List<int>();
                foreach (var c in frontier) foreach (var n in provinces[c].neighbors) if (!n.sea && !seen.Contains(n.id) && !Rough(provinces[n.id])) { seen.Add(n.id); nf.Add(n.id); }
                frontier = nf;
            }
            p.pass = lows.Any(l => !seen.Contains(l));
        }
        var map = new WorldMap
        {
            w = w, h = h, terr = terr.Select(t => (double)t).ToList(), river = river.Select(t => (double)t).ToList(), rivers = rivers,
            owner = owner.Select(o => (double)o).ToList(), height = height.Select(v => Js.Round((double)v * 1000) / 1000).ToList(), seaLevel = sea,
        };
        return (map, provinces);
    }

    sealed class PStat
    {
        public int id, cells, river; public double sx, sy, hsum, wsum, tsum; public int[] tcount; public bool coastal, lakeside;
        public Dictionary<int, int[]> nb = new(); public List<int> nbOrder = new();
    }

    static int[] LinkLandmasses(List<Province> provinces)
    {
        var compOf = new int[provinces.Count]; Array.Fill(compOf, -1); int nc = 0;
        foreach (var p in provinces)
        {
            if (compOf[p.id] != -1) continue; var st = new Stack<int>(); st.Push(p.id); compOf[p.id] = nc;
            while (st.Count > 0) { int c = st.Pop(); foreach (var n in provinces[c].neighbors) if (compOf[n.id] == -1) { compOf[n.id] = nc; st.Push(n.id); } }
            nc++;
        }
        var coast = provinces.Where(p => p.coastal).ToList();
        void Link(Province a, Province b)
        {
            double d = Hypot(a.cx - b.cx, a.cy - b.cy);
            double dist = Js.Round(d * 10) / 10, cost = Js.Round(d * 1.8 * 10) / 10;
            a.neighbors.Add(new Neighbor { id = b.id, len = 0, river = false, sea = true, dist = dist, cost = cost });
            b.neighbors.Add(new Neighbor { id = a.id, len = 0, river = false, sea = true, dist = dist, cost = cost });
        }
        var joined = new HashSet<int> { 0 };
        while (joined.Count < nc)
        {
            Province[] best = null; double bd = double.PositiveInfinity;
            foreach (var a in coast) if (joined.Contains(compOf[a.id])) foreach (var b in coast) if (!joined.Contains(compOf[b.id]))
                        { double d = Hypot(a.cx - b.cx, a.cy - b.cy); if (d < bd) { bd = d; best = new[] { a, b }; } }
            if (best == null) break;
            Link(best[0], best[1]); joined.Add(compOf[best[1].id]);
            Province[] alt = null; double ad = double.PositiveInfinity;
            foreach (var a in coast) if (compOf[a.id] == compOf[best[0].id] && a != best[0]) foreach (var b in coast) if (compOf[b.id] == compOf[best[1].id] && b != best[1])
                        { double d = Hypot(a.cx - b.cx, a.cy - b.cy); if (d < ad) { ad = d; alt = new[] { a, b }; } }
            if (alt != null && ad < bd * 1.6 && Hypot(alt[0].cx - best[0].cx, alt[0].cy - best[0].cy) > 12) Link(alt[0], alt[1]);
        }
        return compOf;
    }

    // ------------------------------------------------------------------ rivers
    static (byte[] river, List<List<List<double>>> rivers) MakeRivers(int w, int h, byte[] terr, float[] height, float[] wet, float[] temp, Rng rng)
    {
        int N = w * h;
        var parent = new int[N]; Array.Fill(parent, -1); var done = new byte[N]; var order = new List<int>();
        var heap = new JsHeap2();
        int[] DX = { 1, -1, 0, 0, 1, 1, -1, -1 }, DY = { 0, 0, 1, -1, 1, -1, 1, -1 };
        for (int i = 0; i < N; i++)
            if (terr[i] <= 1)
            {
                done[i] = 1; int x = i % w, y = i / w; bool any = false;
                for (int k = 0; k < 8 && !any; k++) { int X = x + DX[k], Y = y + DY[k]; any = X >= 0 && Y >= 0 && X < w && Y < h && terr[Y * w + X] >= 2; }
                if (any) heap.Push(height[i], i);
            }
        var jitter = new float[N]; for (int i = 0; i < N; i++) jitter[i] = (float)(rng.Next() * 0.002);
        while (heap.Count > 0)
        {
            var (d, i) = heap.Pop(); int x = i % w, y = i / w;
            for (int k = 0; k < 8; k++)
            {
                int X = x + DX[k], Y = y + DY[k]; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
                int n = Y * w + X; if (done[n] != 0) continue;
                done[n] = 1; parent[n] = i; order.Add(n);
                heap.Push(Math.Max(height[n], d + 0.0005) + jitter[n], n);
            }
        }
        var acc = new float[N];
        foreach (var i in order) { double t = temp[i]; acc[i] = (float)(Math.Max(0.05, wet[i] * 1.6 - 0.25) * (t > 0.78 ? 0.35 : t < 0.15 ? 0.6 : 1) * (terr[i] == 5 || terr[i] == 6 || terr[i] == HIGH ? 1.4 : 1)); }
        for (int k = order.Count - 1; k >= 0; k--) { int i = order[k], p = parent[i]; if (p >= 0 && terr[p] >= 2) acc[p] = (float)((double)acc[p] + acc[i]); }
        var landAcc = order.Select(i => (double)acc[i]).ToArray(); Array.Sort(landAcc); Array.Reverse(landAcc);
        int ti = (int)Math.Floor(landAcc.Length * 0.03);
        double T = Math.Max(6, ti < landAcc.Length && landAcc[ti] != 0 ? landAcc[ti] : 6);
        bool IsR(int i) => i >= 0 && terr[i] >= 2 && acc[i] >= T;
        var hasChild = new byte[N];
        foreach (var i in order) if (IsR(i) && parent[i] >= 0) hasChild[parent[i]] = 1;
        var sources = order.Where(i => IsR(i) && hasChild[i] == 0).ToList();
        var traced = new byte[N]; var river = new byte[N]; var rivers = new List<List<List<double>>>();
        double Off(int i, int k) => (double)((uint)((ulong)i * 2654435761UL + (ulong)k * 40503UL) % 1000) / 1000 - 0.5;
        List<double> Pt(int i)
        {
            int x = i % w, y = i / w;
            return new List<double> { Js.Round((x + 0.5 + Off(i, 1) * 0.55) * 10) / 10, Js.Round((y + 0.5 + Off(i, 2) * 0.55) * 10) / 10, Js.Round(Math.Min(4, 0.8 + JsMath.log2(acc[i] / T + 1) * 1.1) * 10) / 10 };
        }
        Js.JsSort(sources, (a, b) => { double r = (double)acc[b] - acc[a]; return r < 0 ? -1 : r > 0 ? 1 : 0; });
        foreach (var s in sources)
        {
            var path = new List<int>(); int c = s;
            while (c >= 0)
            {
                path.Add(c);
                if (terr[c] <= 1 || traced[c] != 0) break;
                traced[c] = 1; c = parent[c];
            }
            if (path.Count < 4) { for (int q = 0; q < path.Count - 1; q++) traced[path[q]] = 0; continue; }
            for (int k = 0; k < path.Count; k++)
            {
                int i = path[k]; if (terr[i] >= 2) river[i] = 1;
                if (k + 1 >= path.Count) continue;
                int j = path[k + 1];
                int dx = j % w - i % w, dy = j / w - i / w;
                if (dx != 0 && dy != 0) { int a = i + dx, b = i + dy * w; int m = height[a] < height[b] ? a : b; if (terr[m] >= 2) river[m] = 1; }
            }
            rivers.Add(path.Select(Pt).ToList());
        }
        return (river, rivers);
    }

    /// <summary>The JS binary heap of [priority, cell] arrays, same sift order (ties resolve identically).</summary>
    sealed class JsHeap2
    {
        readonly List<(double d, int i)> a = new();
        public int Count => a.Count;
        public void Push(double d, int i)
        {
            a.Add((d, i)); int k = a.Count - 1;
            while (k > 0) { int p = (k - 1) >> 1; if (a[p].d <= a[k].d) break; (a[p], a[k]) = (a[k], a[p]); k = p; }
        }
        public (double d, int i) Pop()
        {
            var top = a[0]; var last = a[^1]; a.RemoveAt(a.Count - 1);
            if (a.Count > 0)
            {
                a[0] = last; int k = 0;
                for (; ; )
                {
                    int l = 2 * k + 1, r = l + 1, m = k;
                    if (l < a.Count && a[l].d < a[m].d) m = l;
                    if (r < a.Count && a[r].d < a[m].d) m = r;
                    if (m == k) break;
                    (a[m], a[k]) = (a[k], a[m]); k = m;
                }
            }
            return top;
        }
    }

    sealed class JsHeap3
    {
        readonly List<(double d, int i, int p)> a = new();
        public int Count => a.Count;
        public void Push(double d, int i, int p)
        {
            a.Add((d, i, p)); int k = a.Count - 1;
            while (k > 0) { int q = (k - 1) >> 1; if (a[q].d <= a[k].d) break; (a[q], a[k]) = (a[k], a[q]); k = q; }
        }
        public (double d, int i, int p) Pop()
        {
            var top = a[0]; var last = a[^1]; a.RemoveAt(a.Count - 1);
            if (a.Count > 0)
            {
                a[0] = last; int k = 0;
                for (; ; )
                {
                    int l = 2 * k + 1, r = l + 1, m = k;
                    if (l < a.Count && a[l].d < a[m].d) m = l;
                    if (r < a.Count && a[r].d < a[m].d) m = r;
                    if (m == k) break;
                    (a[m], a[k]) = (a[k], a[m]); k = m;
                }
            }
            return top;
        }
    }
}
