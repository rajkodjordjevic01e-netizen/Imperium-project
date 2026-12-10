using Imperium.Core;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.0.1 (Rajko): the Federation Army and its cap are kept apart from the leader's own armies and caps.</summary>
public class FederationArmyTests
{
    [Fact]
    public void FederationArmyNeverMixesWithTheLeadersArmies()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "fa1", size = "small", numAI = 8, observer = true });
        var k = w.kingdoms.First(x => x.alive);
        var own = Armies.createArmy(w, k, k.capital, NumMap.Of(("spearman", 400)));
        var fed = Armies.createArmy(w, k, k.capital, NumMap.Of(("spearman", 3000)));
        fed.fed = 0; // federation id 0 is a real id: it must count as a federation army too
        Assert.DoesNotContain(fed, Armies.fieldArmiesOf(w, k.id));
        Assert.Contains(own, Armies.fieldArmiesOf(w, k.id));
        Assert.False(Armies.mergeArmies(w, own, fed).ok);
        Assert.False(Armies.mergeArmies(w, fed, own).ok);
        Assert.False(Armies.splitArmy(w, fed, NumMap.Of(("spearman", 100))).ok);
        Assert.False(Armies.toGarrison(w, fed, NumMap.Of(("spearman", 100))).ok);
        var s = Economy.recomputeKingdom(w, k);
        Assert.Equal(Armies.armiesOf(w, k.id).Where(a => a.fed == null && a.warband == null).Sum(a => Combat.unitCount(a.units)), s.soldiers); // the leader neither counts nor pays the Federation Army (the vault pays it)
        Assert.Equal(0, Armies.sizeCapOf(w, fed)); // no such federation in this world: no room, never the leader's Palace cap
        Assert.DoesNotContain(DevTools.Invariants(w), v => v.check == "army-count-cap");
    }
}
