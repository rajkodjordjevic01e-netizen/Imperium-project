using Imperium.Core;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.0.5: the AI's battle odds use the battle resolver's terrain rules; home waters and disputed waters.</summary>
public class TerrainAiTests
{
    static Province Of(World w, string terrain) => w.provinces.First(p => p.terrain == terrain && !p.pass);

    [Fact]
    public void GroundChangesTheOdds()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "ta1", size = "small", numAI = 8 });
        var inf = NumMap.Of(("spearman", 1000.0)); var cav = NumMap.Of(("light_cavalry", 1000.0));
        var mods = new NumMap();
        var plains = Of(w, "plains"); var mts = w.provinces.FirstOrDefault(p => p.terrain == "mountains" && !p.pass) ?? Of(w, "hills"); var forest = Of(w, "forest");
        double rPlains = Ai.fieldRatio(inf, mods, inf, mods, plains, false), rMts = Ai.fieldRatio(inf, mods, inf, mods, mts, false);
        Assert.True(rMts < rPlains, $"mountains {rMts} vs plains {rPlains}");
        Assert.Equal(rPlains / 1.15, Ai.fieldRatio(inf, mods, inf, mods, plains, true), 6);
        // cavalry loses more than infantry in a forest; and gains on plains
        double cavForest = Ai.fieldRatio(cav, mods, inf, mods, forest, false) / Ai.fieldRatio(cav, mods, inf, mods, plains, false);
        double infForest = Ai.fieldRatio(inf, mods, inf, mods, forest, false) / Ai.fieldRatio(inf, mods, inf, mods, plains, false);
        Assert.True(cavForest < infForest);
        // highland culture's hill defence counts for the defender in hills
        var hills = Of(w, "hills");
        Assert.True(Ai.fieldRatio(inf, mods, inf, NumMap.Of(("hillDef", 0.15)), hills, false) < Ai.fieldRatio(inf, mods, inf, mods, hills, false));
    }

    [Fact]
    public void WinterCampaignsBleedExceptForNortherners()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "ta2", size = "small", numAI = 8 });
        var cold = w.provinces.FirstOrDefault(p => p.climate == "arctic" || p.climate == "cold");
        if (cold == null) return;
        while (Seasons.seasonOf(w.day) != "winter") w.day += 10;
        var k = w.kingdoms.First(x => x.alive);
        double saved = k.mods["noWinterAttrition"];
        k.mods["noWinterAttrition"] = 0;
        Assert.True(Ai.attritionShare(w, k, cold, 60) > 0.1);
        k.mods["noWinterAttrition"] = 1;
        Assert.Equal(0, Ai.attritionShare(w, k, cold, 60));
        k.mods["noWinterAttrition"] = saved;
    }

    [Fact]
    public void DisputedWatersCostOpinionGiveACasusBelliAndCanBeSold()
    {
        // a start world has few shared coasts, so hand a coastal neighbour of one realm to another realm
        var w = NewGame.createGame(new NewGameOptions { seed = "hw1", size = "small", numAI = 12 });
        int zone = -1;
        if (HomeWaters.disputes(w).list.Count > 0) zone = HomeWaters.disputes(w).list[0].zone;
        else
        {
            foreach (var p in w.provinces)
            {
                if (!HomeWaters.isSea(p) || p.owner is not int a0) continue;
                int other = -1; foreach (var q in HomeWaters.touching(w, p.id)) if (q != p.id && w.provinces[q].owner == null) { other = q; break; }
                if (other < 0) continue;
                var b0 = w.kingdoms.First(x => x.alive && x.id != a0 && x.provinces.Count > 0);
                Wars.transferProvince(w, w.provinces[other], b0.id, "test");
                HomeWaters.Invalidate(w); zone = p.id; break;
            }
        }
        Assert.True(zone >= 0, "no coastal zone shared with unclaimed land");
        var cl = HomeWaters.claimants(w, zone); int a = cl[0], b = cl[1];
        Assert.True(HomeWaters.disputed(w, zone));
        Assert.Equal(HomeWaters.OPINION, HomeWaters.opinion(w, a, b));
        Assert.Contains(CasusBelli.casusBelli(w, a, b), x => x.type == HomeWaters.CB_TYPE);
        double price = HomeWaters.priceOf(w, b, a, HomeWaters.disputedBetween(w, a, b));
        Assert.True(price >= HomeWaters.BASE_PRICE);
        w.kingdoms[a].res["gold"] = price + 10;
        double g0 = w.kingdoms[b].res["gold"];
        Assert.True(HomeWaters.sell(w, b, a).ok);
        Assert.Equal(g0 + price, w.kingdoms[b].res["gold"]);
        Assert.False(HomeWaters.disputed(w, zone));
        Assert.True(HomeWaters.isHome(w, a, zone));
        Assert.False(HomeWaters.isHome(w, b, zone));
        Assert.Equal(0, HomeWaters.opinion(w, a, b) == 0 && HomeWaters.disputedBetween(w, a, b).Count == 0 ? 0 : 1);
    }

    [Fact]
    public void OwnCoastIsHomeWatersAndNeutralBeyond()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "hw9", size = "small", numAI = 8 });
        var k = w.K(w.playerId)!;
        var port = k.provinces.Select(id => w.provinces[id]).FirstOrDefault(p => HomeWaters.isSea(p));
        if (port == null) return;
        Assert.True(HomeWaters.isHome(w, k.id, port.id));
        var far = w.provinces.FirstOrDefault(p => HomeWaters.isSea(p) && HomeWaters.claimants(w, p.id).Count == 0);
        if (far != null) Assert.False(HomeWaters.isHome(w, k.id, far.id));
    }

    [Fact]
    public void HeavyShipsStayOffRiversAndMediumShipsFightWorseThere()
    {
        Assert.True(Fleets.canSailRiver("light"));
        Assert.True(Fleets.canSailRiver("medium"));
        Assert.False(Fleets.canSailRiver("heavy"));
        Assert.Equal(0.95, Fleets.waterMult("medium", "river"), 6);
        Assert.Equal(1.5, Fleets.waterMult("light", "river"), 6);
        Assert.Equal(1, Fleets.waterMult("heavy", "coast"), 6);
    }
}
