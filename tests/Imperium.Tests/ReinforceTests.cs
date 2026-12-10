using Imperium.Core;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.0.3 recruit into an army: raised at the nearest province, marched as a column, joined at 80% morale.</summary>
public class ReinforceTests
{
    [Fact]
    public void RecruitsMarchToTheArmyAndJoinIt()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "rf1", size = "small", numAI = 8 });
        var k = w.K(w.playerId)!; k.res["gold"] = 1e6; k.res["wood"] = 1e5; k.res["iron"] = 1e5; k.res["food"] = 1e5;
        var a = Armies.fieldArmiesOf(w, k.id).First();
        // move the army two provinces away from the capital, inside the realm or just outside
        var far = k.provinces.Select(id => w.provinces[id]).Where(p => p.id != k.capital).OrderByDescending(p => Math.Abs(p.cx - w.provinces[k.capital].cx) + Math.Abs(p.cy - w.provinces[k.capital].cy)).First();
        a.loc = far.id; a.path.Clear(); double before = Combat.unitCount(a.units); double m0 = a.morale;
        var pl = Reinforce.plan(w, k, a, "spearman", 100);
        Assert.True(pl.ok, pl.reason);
        Assert.True(pl.mult >= 1 && pl.mult <= 1.3 + 1e-9);
        Assert.Equal(Math.Round(1 + Math.Min(0.3, 0.03 * pl.travelDays), 6), Math.Round(pl.mult, 6));
        Assert.True(Reinforce.recruit(w, k, a, "spearman", 100).ok);
        Assert.Equal(Armies.fieldArmiesOf(w, k.id).Count, Armies.fieldArmiesOf(w, k.id).Count(x => !Reinforce.isColumn(x)));
        bool sawColumn = false;
        for (int d = 0; d < 120 && Combat.unitCount(a.units) < before + 100; d++)
        {
            Engine.tick(w);
            if (w.armies.Values().Any(x => Reinforce.isColumn(x) && x.task.target == a.id)) sawColumn = true;
            a = w.armies[a.id]!;
        }
        Assert.True(sawColumn || pl.travelDays == 0);
        Assert.True(Combat.unitCount(a.units) >= before + 99, $"army has {Combat.unitCount(a.units)}, wanted {before + 100}");
        Assert.DoesNotContain(w.armies.Values(), x => Reinforce.isColumn(x) && x.task.target == a.id);
    }
}
