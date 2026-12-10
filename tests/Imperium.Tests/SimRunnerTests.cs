using Imperium.Sim;

namespace Imperium.Tests;

public class SimRunnerTests
{
    static World Load() => BinSave.Load(File.ReadAllBytes(Fixture("p1_day0.imp")));
    static string Fixture(string name)
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
        {
            var p = Path.Combine(d.FullName, "tests", "fixtures", name);
            if (File.Exists(p)) return p;
        }
        throw new FileNotFoundException(name);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("normal")]
    public void RunnerMatchesSingleThread(string mode)
    {
        var a = Load(); a.simMode = mode;
        using var r = new SimRunner<int>(a, w => w.day, lead: 3) { Running = true };
        r.TakeFrames(40);
        r.Running = false;
        var (body, day) = r.Invoke(w => (JsSave.ExportBody(w), w.day));
        Assert.True(day >= 40 && day <= 43);
        var b = Load(); b.simMode = mode;
        Engine.runDays(b, day);
        Assert.Equal(JsSave.ExportBody(b), body);
    }

    [Fact]
    public void CommandsRunBeforeNextComputedDayAndAreLogged()
    {
        var a = Load();
        using var r = new SimRunner<int>(a, w => w.day, lead: 2) { Running = true };
        var f = r.TakeFrames(5);
        r.Running = false;
        int computed = r.Invoke(w => w.day);
        r.Post("gift", w => w.kingdoms[1].res["gold"] += 1000);
        r.Running = true;
        r.TakeFrames(5);
        r.Running = false;
        var log = r.CommandLog;
        Assert.Single(log);
        Assert.Equal(computed + 1, log[0].Day);
        Assert.True(computed >= f.Day && computed <= f.Day + 2);

        // Replaying the log on one thread gives the same world.
        var (body, end) = r.Invoke(w => (JsSave.ExportBody(w), w.day));
        var b = Load();
        Engine.runDays(b, log[0].Day - 1);
        b.kingdoms[1].res["gold"] += 1000;
        Engine.runDays(b, end - b.day);
        Assert.Equal(JsSave.ExportBody(b), body);
    }

    [Fact]
    public void PausedRunnerComputesNothingAndAnswersInvoke()
    {
        var a = Load();
        using var r = new SimRunner<int>(a, w => w.day);
        Thread.Sleep(100);
        Assert.Equal(0, r.Queued);
        Assert.Equal(0, r.Invoke(w => w.day));
        Assert.False(r.TryTakeFrame(out _));
    }
}
