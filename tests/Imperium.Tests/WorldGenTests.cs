using Imperium.Sim;

namespace Imperium.Tests;

public class WorldGenTests
{
    [Fact]
    public void CreateGameMatches147DaySave()
    {
        // tests/fixtures/p1_day0.imp = 1.4.7 createGame({seed:'p1', size:'large', numAI:40, observer:true}) + manualBattles=false
        string dir = AppContext.BaseDirectory;
        while (!File.Exists(Path.Combine(dir, "tests", "fixtures", "p1_day0.imp"))) dir = Path.GetDirectoryName(dir)!;
        var js = BinSave.Load(File.ReadAllBytes(Path.Combine(dir, "tests", "fixtures", "p1_day0.imp")));
        var cs = NewGame.createGame(new NewGameOptions { seed = "p1", size = "large", numAI = 40, observer = true, genVersion = 3 });
        cs.manualBattles = false;
        Assert.Equal(JsSave.ExportBody(js), JsSave.ExportBody(cs));
    }

    [Fact]
    public void NewWorldRunsAYear()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "t1", size = "small", numAI = 10 });
        w.simMode = "normal";
        Engine.runDays(w, 365);
        Assert.Equal(365, w.day);
        Assert.True(w.kingdoms.Count(k => k.alive) >= 5);
    }
}
