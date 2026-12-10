using Imperium.Core;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.0.4: a fully occupied realm is not annexed outright; it keeps its land until the peace table.</summary>
public class OccupationTests
{
    [Fact]
    public void FullyOccupiedRealmKeepsItsProvinces()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "oc1", size = "small", numAI = 8 });
        var k = w.K(w.playerId)!;
        var a = Armies.fieldArmiesOf(w, k.id).First();
        var O = w.kingdoms.Where(x => x != null && x.id != k.id && x.alive && x.provinces.Count > 0 && !Treaties.alliesOf(w, k.id).Contains(x.id)).OrderBy(x => x.provinces.Count).First();
        var provs = O.provinces.ToList();
        foreach (var pid in provs) Armies.capture(w, a, w.provinces[pid], new Rng("oc1"));
        Assert.True(O.alive);
        Assert.Equal(provs, O.provinces.ToList());
        foreach (var pid in provs)
        {
            Assert.Equal(O.id, w.provinces[pid].owner);
            Assert.Equal(k.id, w.provinces[pid].controller);
        }
    }
}
