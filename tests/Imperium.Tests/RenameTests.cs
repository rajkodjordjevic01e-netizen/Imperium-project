using Imperium.Core;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.0.2: renaming provinces, realm, family, heir and armies; names survive a save.</summary>
public class RenameTests
{
    [Fact]
    public void RenamesStickAndSurviveSaves()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "rn1", size = "small", numAI = 8 });
        var k = w.K(w.playerId)!; var p = w.provinces[k.capital];
        Assert.True(Rename.province(w, k, p, "  New   Haven ").ok); Assert.Equal("New Haven", p.name);
        Assert.False(Rename.province(w, k, p, "   ").ok);
        var other = w.provinces.First(q => q.owner != null && q.owner != k.id);
        Assert.False(Rename.province(w, k, other, "Mine").ok);
        Assert.True(Rename.realm(w, k, "Aurora").ok); Assert.EndsWith("Aurora", k.name);
        string old = k.dynasty; int members = w.chars.Values().Count(c => c.dynasty == old);
        Assert.True(Rename.dynasty(w, k, "Valemont").ok);
        Assert.Equal("Valemont", k.dynasty); Assert.Equal(members, w.chars.Values().Count(c => c.dynasty == "Valemont")); Assert.Equal(0, w.chars.Values().Count(c => c.dynasty == old));
        var heir = Chars.findHeir(w, k).heir;
        if (heir != null && heir.dynasty == k.dynasty) { Assert.True(Rename.character(w, k, heir, "Aldric").ok); Assert.Equal("Aldric", heir.name); }
        var a = Armies.fieldArmiesOf(w, k.id).First(); Assert.True(Rename.army(w, k, a, new string('x', 60)).ok); Assert.Equal(Rename.MAX, a.name.Length);
        var copy = BinSave.Load(BinSave.Save(w));
        Assert.Equal("New Haven", copy.provinces[k.capital].name); Assert.Equal(k.name, copy.K(k.id)!.name); Assert.Equal("Valemont", copy.K(k.id)!.dynasty); Assert.Equal(a.name, copy.armies[a.id]!.name);
    }
}
