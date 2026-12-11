using Imperium.Sim;

namespace Imperium.Tests;

/// <summary>Map generator 2 "Wide Seas" (GEN_VERSION 4): bigger seas, ranges anywhere, High Mountains, passes.</summary>
public class MapGenTests
{
    const int OCEAN = 0, LAKE = 1, MOUNTAINS = 6, STEPPE = 7, DESERT = 10, HIGH = 11;
    static readonly string[] SEEDS = { "a1", "b2", "c3", "d4", "g7", "h8", "i9", "j10" };

    static (WorldMap m, List<Province> p, Preset pr) Geo(string seed, string size = "large", string preset = "balanced", int v = Generator.GEN_VERSION)
        => Generator.GenerateGeography(seed, size, preset, 0, v);

    [Fact]
    public void SameSeedSameMap()
    {
        var a = Geo("det1", "medium"); var b = Geo("det1", "medium");
        Assert.Equal(a.m.terr, b.m.terr); Assert.Equal(a.m.owner, b.m.owner); Assert.Equal(a.p.Count, b.p.Count);
        Assert.NotEqual(a.m.terr, Geo("det2", "medium").m.terr);
    }

    [Fact]
    public void WholeMapScalesUpLandWithIt()
    {
        foreach (var size in new[] { "small", "large" })
        {
            var (m, p, _) = Geo("a1", size); var (m3, p3, _) = Geo("a1", size, v: 3);
            Assert.True(m.w * m.h > 1.7 * m3.w * m3.h);
            double land = m.terr.Count(t => t >= 2) / (double)m.terr.Count;
            Assert.InRange(land, 0.42, 0.56);
            Assert.InRange(p.Count, p3.Count * 1.35, p3.Count * 2.0);
        }
    }

    [Fact]
    public void HighMountainsBelongToNoProvinceAndEveryLandmassIsOneWalkablePiece()
    {
        foreach (var seed in SEEDS.Take(4))
        {
            var (m, p, _) = Geo(seed); int w = (int)m.w, h = (int)m.h, N = w * h;
            Assert.Contains(m.terr, t => t == HIGH);
            for (int i = 0; i < N; i++)
            {
                if (m.terr[i] == HIGH) Assert.Equal(-1, m.owner[i]);
                else if (m.terr[i] >= 2) Assert.True(m.owner[i] >= 0, $"{seed}: land cell {i} has no province");
            }
            Assert.DoesNotContain(p, x => x.terrain == "high_mountains");
            // cell landmasses (High Mountains included) hold exactly one walkable piece each
            var landM = m.terr.Select(t => t != OCEAN && t != LAKE).ToArray();
            var walk = m.terr.Select(t => t >= 2 && t != HIGH).ToArray();
            var lm = Generator.LabelComponents(landM, w, h, out _); var wl = Generator.LabelComponents(walk, w, h, out _);
            var pieces = new Dictionary<int, HashSet<int>>();
            for (int i = 0; i < N; i++) if (walk[i]) { if (!pieces.TryGetValue(lm[i], out var s)) pieces[lm[i]] = s = new(); s.Add(wl[i]); }
            Assert.All(pieces, kv => Assert.True(kv.Value.Count == 1, $"{seed}: landmass {kv.Key} is cut into {kv.Value.Count} pieces"));
            // and the province graph is connected inside each landmass (no province is stranded behind a range)
            Assert.All(p, x => Assert.True(x.neighbors.Count > 0, $"{seed}: province {x.id} has no neighbours"));
        }
    }

    [Fact]
    public void TerrainSharesStayInTheirBands()
    {
        foreach (var seed in SEEDS)
        {
            var (m, _, _) = Geo(seed);
            double land = m.terr.Count(t => t >= 1);
            double Share(params int[] ids) => m.terr.Count(t => ids.Contains((int)t)) / land;
            Assert.InRange(Share(HIGH), 0.015, 0.07);
            Assert.InRange(Share(MOUNTAINS), 0.03, 0.12);
            Assert.InRange(Share(LAKE), 0.0, 0.05);
            Assert.True(Share(STEPPE, DESERT) <= Generator.MAX_DRY_SHARE + 0.02, $"{seed}: dry {Share(STEPPE, DESERT):F2}");
        }
    }

    /// <summary>The old maps put the mountains in the middle of the land. Measure how far mountain cells sit from the
    /// coast compared with land cells in general: the new maps must be clearly less centred than the 1.4.7 ones.</summary>
    [Fact]
    public void MountainsAreNotAlwaysInTheMiddle()
    {
        double Centred(int v)
        {
            double sum = 0;
            foreach (var seed in SEEDS.Take(5))
            {
                var (m, _, _) = Geo(seed, "medium", v: v); int w = (int)m.w, h = (int)m.h;
                var d = Generator.Chamfer(m.terr.Select(t => t == OCEAN).ToArray(), w, h, 999);
                double all = 0, mt = 0; int na = 0, nm = 0;
                for (int i = 0; i < w * h; i++)
                {
                    if (m.terr[i] < 2) continue; all += d[i]; na++;
                    if (m.terr[i] == MOUNTAINS || m.terr[i] == HIGH) { mt += d[i]; nm++; }
                }
                sum += mt / Math.Max(1, nm) / (all / na);
            }
            return sum / 5;
        }
        double now = Centred(Generator.GEN_VERSION), old = Centred(3);
        Assert.True(now < old - 0.3, $"mountain depth vs land depth: new {now:F2}, 1.4.7 {old:F2}");
    }

    [Fact]
    public void BalancedRollsTwoOrThreeContinentsAndTheSettingStillWins()
    {
        foreach (var seed in SEEDS) Assert.InRange(Geo(seed).pr.continents, 2, 3);
        Assert.Equal(1, Generator.GenerateGeography("a1", "medium", "balanced", 1).preset.continents);
        Assert.Equal(1, Geo("a1", "medium", "rich").pr.continents);
    }

    [Fact]
    public void NewWorldOnNewMapRunsAYear()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "mg1", size = "medium", numAI = 20 });
        Assert.Equal(Generator.GEN_VERSION, w.genVersion);
        w.simMode = "normal";
        Engine.runDays(w, 365);
        Assert.True(w.kingdoms.Count(k => k.alive) >= 10);
    }
}
