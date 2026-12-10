using Imperium.Data;

namespace Imperium.Battle;

/// <summary>
/// Port of 1.4.7 battle/field.js: the tactical battlefield mirrors the campaign province (terrain mix, climate, river with
/// fords, coast or lake shore) and for sieges a castle whose walls scale with the fortress level. Pure data, no engine.
/// </summary>
public sealed class Field
{
    public const int FW = 1200, FH = 800, CELL = 20, GW = FW / CELL, GH = FH / CELL;
    public static class K { public const byte open = 0, forest = 1, rock = 2, river = 3, ford = 4, water = 5, wall = 6, gate = 7, road = 8; }
    public static bool Passable(byte k) => k == K.open || k == K.forest || k == K.ford || k == K.road;
    static readonly double[] MOVE_COST = { 1, 1.7, 99, 99, 2.4, 99, 99, 99, 0.9 };

    static readonly Dictionary<string, string> GROUND = new()
    {
        ["plains"] = "#9fae62", ["fertile"] = "#86a957", ["forest"] = "#6f9251", ["hills"] = "#a49a63", ["mountains"] = "#9b927f", ["steppe"] = "#bdb178",
        ["tundra"] = "#c9cdc0", ["taiga"] = "#7d957c", ["desert"] = "#dcc58f",
    };

    public sealed class Castle
    {
        public int level; public double cx, cy, hw, hh; public List<(double hw, double hh)> rings; public int thick; public bool dbl; public string material; public List<int> gates; public double cellHp;
    }

    public byte[] kind; public float[] elev, hp, maxHp;
    public string ground, season, terrain, climate, coast, label;
    public bool snow, dunes;
    public List<double> river;
    public Castle castle;

    public sealed class Opts { public Imperium.Sim.Province province; public string seed; public SiegeOpts siege; public string season; }
    public sealed class SiegeOpts { public double level; public double wallRatio = 1; }

    /// <summary>Ground colour shifted toward the season tint of the climate (world/seasons.js seasonalGround).</summary>
    public static string SeasonalGround(string @base, string season, string climate)
    {
        var tint = season != null ? C.SEASON_TINT[season] : null;
        var t = tint == null ? null : (climate ?? "temperate") switch { "arctic" => tint.arctic, "cold" => tint.cold, "temperate" => tint.temperate, "warm" => tint.warm, "hot" => tint.hot, _ => null };
        if (t == null || @base.Length != 7) return @base;
        double a = Math.Min(0.7, t[3] * 2.2);
        int Ch(int i) => (int)Math.Round(Convert.ToInt32(@base.Substring(1 + i * 2, 2), 16) * (1 - a) + t[i] * a);
        return $"#{Ch(0):x2}{Ch(1):x2}{Ch(2):x2}";
    }

    public static Field Make(Opts opts)
    {
        var p = opts.province;
        string pterrain = p?.terrain ?? "plains";
        var rng = new Rng("field:" + (opts.seed ?? "") + ":" + (p?.id ?? 0));
        int N = GW * GH;
        var f = new Field { kind = new byte[N], elev = new float[N], hp = new float[N], maxHp = new float[N] };
        var kind = f.kind; var elev = f.elev;
        int At(int x, int y) => y * GW + x;
        bool Inb(int x, int y) => x >= 0 && y >= 0 && x < GW && y < GH;
        double Share(string t) => p?.mix != null && p.mix.Has(t) ? p.mix[t] : (p?.mix == null && t == pterrain ? 1 : 0);
        void Blob(double cx, double cy, double r, Action<int, double> fn)
        {
            for (int y = (int)Math.Floor(cy - r); y <= cy + r; y++) for (int x = (int)Math.Floor(cx - r); x <= cx + r; x++)
                    if (Inb(x, y)) { double d = Math.Sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / r; if (d < 1) fn(At(x, y), d); }
        }
        bool DeployClear(int y) => y < 4 || y > GH - 5;
        // hills
        double hilly = Share("hills") + Share("mountains") * 1.3 + (pterrain == "hills" ? 0.3 : 0) + (pterrain == "mountains" ? 0.5 : 0);
        int nHills = (int)Math.Round(1 + hilly * 6 + rng.Next() * 2);
        for (int i = 0; i < nHills; i++)
        {
            double cx = rng.Float(4, GW - 4), cy = rng.Float(6, GH - 6), r = rng.Float(4, 9);
            Blob(cx, cy, r, (j, d) => { elev[j] = (float)Math.Min(1, elev[j] + (1 - d * d) * rng.Float(0.5, 0.9)); });
        }
        // rocks
        double rocky = Share("mountains") + (pterrain == "mountains" ? 0.4 : 0) + (p?.pass == true ? 0.3 : 0);
        for (int i = 0; i < (int)Math.Round(rocky * 8); i++)
        {
            double cx = rng.Float(3, GW - 3), cy = rng.Float(8, GH - 8), r = rng.Float(1.5, 3.5);
            Blob(cx, cy, r, (j, d) => { if (d < 0.8) kind[j] = K.rock; });
        }
        if (p?.pass == true) for (int y = 6; y < GH - 6; y++) { int w = 8 + (int)Math.Round(Math.Sin(y * 0.4) * 2); for (int x = 0; x < w; x++) { kind[At(x, y)] = K.rock; kind[At(GW - 1 - x, y)] = K.rock; } }
        // forests
        double woody = Share("forest") + Share("taiga") + (pterrain == "forest" || pterrain == "taiga" ? 0.35 : 0);
        int nWood = (int)Math.Round(woody * 14 + rng.Next() * 2);
        for (int i = 0; i < nWood; i++)
        {
            double cx = rng.Float(2, GW - 2), cy = rng.Float(5, GH - 5), r = rng.Float(2, 6);
            Blob(cx, cy, r, (j, d) => { if (kind[j] == K.open && d < 0.9 + rng.Next() * 0.2) kind[j] = K.forest; });
        }
        // coast or lake shore
        if (p != null && (p.coastal || p.lakeside))
        {
            f.coast = rng.Chance(0.5) ? "left" : "right";
            for (int y = 0; y < GH; y++) { int w = 3 + (int)Math.Round(2 + Math.Sin(y * 0.3 + rng.Next()) * 1.5); for (int x = 0; x < w; x++) kind[At(f.coast == "left" ? x : GW - 1 - x, y)] = K.water; }
        }
        // river with fords
        if (p?.river == true && opts.siege == null)
        {
            f.river = new List<double>(); double y = GH / 2.0 + rng.Float(-3, 3);
            for (int x = 0; x < GW; x++)
            {
                y += rng.Float(-0.6, 0.6);
                y = Math.Max(GH / 2.0 - 6, Math.Min(GH / 2.0 + 6, y));
                f.river.Add(y);
                for (int dy = -1; dy <= 1; dy++)
                {
                    int yy = (int)Math.Round(y, MidpointRounding.AwayFromZero) + dy;
                    if (Inb(x, yy) && kind[At(x, yy)] != K.water) { kind[At(x, yy)] = K.river; elev[At(x, yy)] = 0; }
                }
            }
            int nf = rng.Int(2, 3);
            for (int fo = 0; fo < nf; fo++)
            {
                int fx = (int)Math.Round(GW * (fo + 1.0) / (nf + 1) + rng.Float(-4, 4));
                for (int x = fx - 2; x <= fx + 2; x++) for (int dy = -2; dy <= 2; dy++)
                    {
                        int yy = (int)Math.Round(f.river[Math.Max(0, Math.Min(GW - 1, x))], MidpointRounding.AwayFromZero) + dy;
                        if (Inb(x, yy) && kind[At(x, yy)] == K.river) kind[At(x, yy)] = K.ford;
                    }
            }
        }
        // castle
        if (opts.siege != null)
        {
            int L = (int)Math.Max(1, Math.Min(10, opts.siege.level <= 0 ? 1 : opts.siege.level));
            int hw = (int)Math.Round(7 + L * 0.9), hh = (int)Math.Round(5 + L * 0.55);
            int cx = GW / 2, cy = (int)Math.Round(GH * 0.3);
            int thick = L >= 4 ? 2 : 1; bool dbl = L >= 7;
            string material = L <= 2 ? "wood" : L <= 7 ? "stone" : "great";
            double cellHp = (60 + 55 * L) * (thick == 2 ? 1.4 : 1) * Math.Max(0.1, opts.siege.wallRatio);
            var rings = new List<(int hw, int hh)> { (hw, hh) }; if (dbl) rings.Add((hw + 4, hh + 3));
            for (int y = cy - hh - 6; y <= cy + hh + 6; y++) for (int x = cx - hw - 6; x <= cx + hw + 6; x++) if (Inb(x, y) && kind[At(x, y)] != K.water) { kind[At(x, y)] = K.open; elev[At(x, y)] *= 0.3f; }
            var gates = new List<int>();
            foreach (var r in rings)
                for (int y = cy - r.hh; y <= cy + r.hh; y++) for (int x = cx - r.hw; x <= cx + r.hw; x++)
                    {
                        int edge = Math.Min(Math.Min(x - (cx - r.hw), (cx + r.hw) - x), Math.Min(y - (cy - r.hh), (cy + r.hh) - y));
                        if (edge < 0 || edge >= thick || !Inb(x, y)) continue;
                        int j = At(x, y);
                        bool isGate = y > cy && Math.Abs(x - cx + 0.5) <= 1 && (cy + r.hh) - y < thick;
                        kind[j] = isGate ? K.gate : K.wall; f.hp[j] = f.maxHp[j] = (float)(isGate ? cellHp * 2 : cellHp);
                        if (isGate) gates.Add(j);
                    }
            for (int y = cy + hh + 1; y < GH; y++) foreach (int x in new[] { cx - 1, cx }) if (Inb(x, y) && (kind[At(x, y)] == K.open || kind[At(x, y)] == K.forest)) kind[At(x, y)] = K.road;
            f.castle = new Castle { level = L, cx = cx * CELL, cy = cy * CELL, hw = hw * CELL, hh = hh * CELL, rings = rings.Select(r => ((double)r.hw * CELL, (double)r.hh * CELL)).ToList(), thick = thick, dbl = dbl, material = material, gates = gates, cellHp = cellHp };
        }
        for (int y = 0; y < GH; y++) if (DeployClear(y)) for (int x = 0; x < GW; x++) { int j = At(x, y); if (kind[j] == K.rock || kind[j] == K.forest) kind[j] = K.open; }
        string climate = p?.climate ?? "temperate";
        f.ground = SeasonalGround(GROUND.GetValueOrDefault(pterrain, GROUND["plains"]), opts.season, climate);
        f.season = opts.season; f.terrain = pterrain; f.climate = climate;
        f.snow = climate == "arctic" || pterrain == "tundra" || (opts.season == "winter" && climate == "cold");
        f.dunes = pterrain == "desert";
        f.label = $"{p?.name ?? "Battlefield"} · {pterrain}{(p?.river == true ? ", river" : "")}{(p?.coastal == true ? ", coast" : "")}{(f.castle != null ? $", castle level {f.castle.level}" : "")}";
        return f;
    }

    public static int CellAt(double x, double y) { int cx = (int)Math.Floor(x / CELL), cy = (int)Math.Floor(y / CELL); return cx < 0 || cy < 0 || cx >= GW || cy >= GH ? -1 : cy * GW + cx; }

    public bool ClearLine(double sx, double sy, double tx, double ty, Func<byte, int, bool> pass)
    {
        int n = (int)Math.Ceiling(Math.Sqrt((tx - sx) * (tx - sx) + (ty - sy) * (ty - sy)) / (CELL / 2.0));
        for (int i = 1; i <= n; i++) { int c = CellAt(sx + (tx - sx) * i / n, sy + (ty - sy) * i / n); if (c >= 0 && !pass(kind[c], c)) return false; }
        return true;
    }

    /// <summary>A* on the cell grid; waypoints in field coordinates (excluding the start), or null when already there.</summary>
    public List<(double x, double y)> FindPath(double sx, double sy, double tx, double ty, Func<byte, int, bool> pass)
    {
        int s = CellAt(sx, sy), t = CellAt(tx, ty); if (s < 0 || t < 0) return new() { (tx, ty) };
        if (ClearLine(sx, sy, tx, ty, pass)) return new() { (tx, ty) };
        int N = GW * GH; var g = new float[N]; Array.Fill(g, float.PositiveInfinity); var came = new int[N]; Array.Fill(came, -1); var closed = new bool[N];
        var heap = new PriorityQueue<int, float>(); heap.Enqueue(s, 0); g[s] = 0;
        double Hx(int i) { int dx = i % GW - t % GW, dy = i / GW - t / GW; return Math.Sqrt(dx * dx + dy * dy); }
        int iter = 0, best = s; double bh = Hx(s);
        while (heap.Count > 0 && iter++ < 6000)
        {
            int c = heap.Dequeue(); if (closed[c]) continue; closed[c] = true;
            if (c == t) break;
            double hc = Hx(c); if (hc < bh) { bh = hc; best = c; }
            int x = c % GW, y = c / GW;
            for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++)
                {
                    if (dx == 0 && dy == 0) continue; int X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= GW || Y >= GH) continue;
                    int n = Y * GW + X; if (closed[n] || !pass(kind[n], n)) continue;
                    if (dx != 0 && dy != 0 && (!pass(kind[y * GW + X], y * GW + X) || !pass(kind[Y * GW + x], Y * GW + x))) continue;
                    float ng = g[c] + (float)((dx != 0 && dy != 0 ? 1.414 : 1) * MOVE_COST[kind[n]]);
                    if (ng < g[n]) { g[n] = ng; came[n] = c; heap.Enqueue(n, (float)(ng + Hx(n))); }
                }
        }
        int goal = came[t] != -1 || s == t ? t : best;
        if (goal == s) return null;
        var cells = new List<int>(); for (int c = goal; c != s && c != -1; c = came[c]) cells.Add(c); cells.Reverse();
        var pts = new List<(double, double)>(); int? prevDir = null;
        for (int i = 0; i < cells.Count; i++)
        {
            int c = cells[i]; int? dir = i + 1 < cells.Count ? cells[i + 1] - c : null;
            if (dir != prevDir || dir == null) pts.Add(((c % GW + 0.5) * CELL, (c / GW + 0.5) * CELL));
            prevDir = dir;
        }
        if (pts.Count > 0 && goal == t) pts[^1] = (tx, ty);
        return pts;
    }
}
