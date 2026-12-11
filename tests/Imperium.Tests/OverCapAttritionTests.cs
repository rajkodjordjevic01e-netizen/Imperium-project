using Imperium.Core;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.0.1 (Rajko): when the army caps drop, armies that no longer fit lose random soldiers until they fit, never the general.</summary>
public class OverCapAttritionTests
{
    [Fact]
    public void ArmiesOverTheCapsShrinkUntilTheyFitAndKeepTheirGeneral()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "oc1", size = "small", numAI = 8, observer = true });
        var k = w.kingdoms.First(x => x.alive);
        foreach (var a in Armies.fieldArmiesOf(w, k.id).ToList()) w.armies.Remove(a.id);
        var caps = Armies.armyCaps(w, k);
        var big = Armies.createArmy(w, k, k.capital, NumMap.Of(("spearman", caps.size + 4400), ("archer", 600), ("bodyguard", 30)));
        var gen = w.chars.Values().First(c => c.alive && c.kingdomId == k.id && c.post == null);
        big.general = gen.id; gen.post = new Post { type = "general", army = big.id };
        var extras = new List<Army>();
        for (int i = 0; i < caps.count; i++) extras.Add(Armies.createArmy(w, k, k.capital, NumMap.Of(("militia", 200 + i))));
        // now one army too many: the NEWEST must be gone within 30 days; the big one must fit
        var rng = new Rng(7);
        for (int d = 0; d < 30; d++) { w.day++; Armies.overCapAttrition(w, rng); }
        Assert.True(Armies.soldiersOf(big) <= caps.size);
        Assert.True(big.units.Get("archer", 0) < 600 && big.units.Get("spearman", 0) < caps.size + 4400); // random types, both lose men
        Assert.Equal(30, big.units.Get("bodyguard", 0));
        Assert.Equal(gen.id, big.general);
        Assert.True(gen.alive);
        Assert.Null(w.armies[extras[^1].id]);
        Assert.Equal((int)caps.count, Armies.fieldArmiesOf(w, k.id).Count);
        if (extras.Count > 1) Assert.Equal(200, Armies.soldiersOf(extras[0])); // older armies that fit are untouched
    }

    [Fact]
    public void AnOverCapArmyThatLandsIsGoneWithinAWeek()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "oc2", size = "small", numAI = 8, observer = true });
        var k = w.kingdoms.First(x => x.alive);
        foreach (var a in Armies.fieldArmiesOf(w, k.id).ToList()) w.armies.Remove(a.id);
        var caps = Armies.armyCaps(w, k);
        var keep = new List<Army>(); for (int i = 0; i < caps.count; i++) keep.Add(Armies.createArmy(w, k, k.capital, NumMap.Of(("spearman", 1000.0))));
        var late = Armies.createArmy(w, k, k.capital, NumMap.Of(("spearman", 4000.0)));
        late.embarked = 12345; // at sea: spared
        var rng = new Rng(3);
        for (int d = 0; d < 20; d++) { w.day++; Armies.overCapAttrition(w, rng); }
        Assert.Equal(4000, Armies.soldiersOf(late));
        late.embarked = null; // lands
        for (int d = 0; d < 7; d++) { w.day++; Armies.overCapAttrition(w, rng); }
        Assert.Null(w.armies[late.id]);
        Assert.All(keep, a => Assert.Equal(1000, Armies.soldiersOf(a)));
    }
}
