using Imperium.Client.Audio;
using Xunit;
using Xunit.Abstractions;

namespace Imperium.Tests;

public class AudioTests
{
    readonly ITestOutputHelper log;
    public AudioTests(ITestOutputHelper log) { this.log = log; }

    [Fact]
    public void EverySoundRendersAudibleFiniteAndRepeatable()
    {
        var sw = System.Diagnostics.Stopwatch.StartNew(); double total = 0;
        foreach (var (id, def) in Sounds.ALL)
        {
            var t0 = sw.Elapsed.TotalMilliseconds;
            var vars = Sounds.Render(id);
            Assert.True(vars.Length >= 1, id);
            foreach (var v in vars)
            {
                double peak = 0; foreach (var x in v) { Assert.True(float.IsFinite(x), id); peak = Math.Max(peak, Math.Abs(x)); }
                Assert.True(peak > 0.1 && peak <= 1.0001, $"{id} peak {peak}");
                total += v.Length / (double)Dsp.SR;
            }
            log.WriteLine($"{id}: {vars.Length} x {vars[0].Length / (double)Dsp.SR:F2}s in {sw.Elapsed.TotalMilliseconds - t0:F0} ms");
        }
        log.WriteLine($"all {Sounds.ALL.Count} sounds, {total:F0} s of audio, in {sw.Elapsed.TotalSeconds:F1} s");
        Assert.Equal(Sounds.Render("ui.click")[2], Sounds.Render("ui.click")[2]);   // same seed, same sound
    }

    [Fact]
    public void DumpForComparison()
    {   // IMPERIUM_SOUND_DUMP=dir: first variant of each sound, unbaked, as raw float32 (compare with 1.4.7's renderSound)
        var dir = Environment.GetEnvironmentVariable("IMPERIUM_SOUND_DUMP"); if (dir == null) return;
        foreach (var id in Sounds.ALL.Keys) { var v = Sounds.Render(id, false)[0]; var b = new byte[v.Length * 4]; Buffer.BlockCopy(v, 0, b, 0, b.Length); File.WriteAllBytes(Path.Combine(dir, id + ".cs.f32"), b); }
    }

    [Fact]
    public void NotificationsAndAmbiencePickTheRightSounds()
    {
        Assert.Equal(("ev.war", 9), AudioLogic.NoteSound("war", "major", ""));
        Assert.Equal(("ev.war", 9), AudioLogic.NoteSound("war", "info", "Aurelia declared war on you"));
        Assert.Equal(("ev.built", 4), AudioLogic.NoteSound("construction", "build", ""));
        Assert.Equal(("ev.chime", 1), AudioLogic.NoteSound("x", "world", ""));
        var snow = AudioLogic.AmbienceMix("winter", "cold", zoom: 5);
        Assert.Equal(0.9, snow["amb.winter"]); Assert.Equal(0, snow["amb.birds"]);
        var sea = AudioLogic.AmbienceMix("summer", water: true, zoom: 5);
        Assert.Equal(0.9, sea["amb.sea"]);
        var town = AudioLogic.AmbienceMix("spring", terrain: "forest", zoom: 10, city: 1);
        Assert.Equal(1, town["amb.market"]); Assert.Equal(1, town["amb.birds"]);
        Assert.All(AudioLogic.AmbienceMix("spring", paused: true).Values, v => Assert.Equal(0, v));
        int rainy = Enumerable.Range(0, 3000).Count(d => AudioLogic.AmbientRain(d * 3, 17, "autumn", "temperate"));
        Assert.InRange(rainy, 600, 840);   // 0.16 x 1.5 = 24% of 3-day spells
    }
}
