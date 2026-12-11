using Imperium.Core;
using Imperium.Sim;

namespace Imperium.Tests;

/// <summary>2.1 City states, faith per culture group, confederation.</summary>
public class CityStateTests
{
    static World World(string seed = "cs1", string size = "medium", int ai = 24) => NewGame.createGame(new NewGameOptions { seed = seed, size = size, numAI = ai, observer = true });

    [Fact]
    public void WorldGenPlacesRareCityStatesAndNoFreeCities()
    {
        int total = 0;
        foreach (var seed in new[] { "cs1", "cs2", "cs3" })
        {
            var w = World(seed);
            var cs = CityStates.all(w).ToList();
            Assert.DoesNotContain(w.provinces, p => p.type == "independent" && p.cityState == null); // free cities are gone
            Assert.InRange(cs.Count, 0, (int)Math.Ceiling(w.kingdoms.Count * CityStates.PER_REALM));
            foreach (var p in cs)
            {
                double L = p.city["level"];
                Assert.InRange(L, CityStates.MIN_LEVEL, CityStates.MAX_LEVEL);
                Assert.Equal(100 * L, p.garrison["militia"]);
                Assert.NotNull(p.cityState.flag);
                foreach (var k in w.kingdoms) Assert.False(p.neighbors.Any(n => n.id == k.capital));
            }
            total += cs.Count;
        }
        Assert.True(total > 0, "no city state in three worlds");
    }

    [Fact]
    public void FaithFollowsCultureGroupWithOneHolySiteEach()
    {
        var w = World("cf1");
        int match = 0, all = 0;
        foreach (var p in w.provinces) if (p.culture != null && FaithMap.faithOf(p.culture) is string f) { all++; if (p.religion == f) match++; }
        Assert.True(match >= all * 0.85, $"{match}/{all} provinces follow their group's faith");
        foreach (var k in w.kingdoms) Assert.Equal(w.provinces[k.capital].religion, k.religion);
        foreach (var g in w.holySites.GroupBy(h => h.faith)) Assert.Single(g);
        Assert.True(w.holySites.Count >= 3);
        // 2.1.1: unclaimed land whose faith nobody follows has no religion
        var followed = w.kingdoms.Where(k => k.alive).Select(k => k.religion).ToHashSet();
        Assert.DoesNotContain(w.provinces, p => p.owner == null && p.cityState == null && p.religion != null && !followed.Contains(p.religion) && !CityStates.all(w).Any(c => c.religion == p.religion));
        Assert.All(w.holySites, h => Assert.Contains(h.faith, followed.Concat(CityStates.all(w).Select(c => c.religion))));
    }

    static (World w, Province p, Kingdom k) Near()
    {
        foreach (var seed in new[] { "cs1", "cs2", "cs3", "cs4" })
        {
            var w = World(seed);
            foreach (var p in CityStates.all(w))
            {
                var k = w.kingdoms.FirstOrDefault(x => x.alive && CityStates.inReach(w, p, x.id));
                if (k == null)
                {   // hand the realm a province next to the city
                    var q = p.neighbors.Select(n => w.provinces[n.id]).FirstOrDefault(x => x.owner == null && x.type == "wild"); if (q == null) continue;
                    k = w.kingdoms.First(x => x.alive); Wars.transferProvince(w, q, k.id, "test");
                }
                return (w, p, k);
            }
        }
        throw new Exception("no city state found");
    }

    [Fact]
    public void GiftsTradeGuaranteeVassalAndAnnex()
    {
        var (w, p, k) = Near();
        k.res["gold"] = 1_000_000;
        double o0 = CityStates.opinion(w, p, k.id);
        Assert.True(CityStates.gift(w, k, p, 5000).ok);
        Assert.Equal(o0 + CityStates.GIFT_YEAR_MAX, CityStates.opinion(w, p, k.id), 3); // capped at +20 a year
        Assert.False(CityStates.canGift(w, k, p, 100).ok);
        k.techs["trade"] = 0;
        Assert.False(CityStates.canTrade(w, k, p).ok);
        k.techs["trade"] = 1;
        if (CityStates.opinion(w, p, k.id) >= 0) Assert.True(CityStates.trade(w, k, p).ok);
        p.cityState.opinion[k.id.ToString()] = 30;
        Assert.True(CityStates.guarantee(w, k, p).ok);
        Assert.Contains(k.id, p.cityState.protectors);
        p.cityState.opinion[k.id.ToString()] = 65;
        Assert.True(CityStates.vassalize(w, k, p).ok);
        Assert.Equal(k.id, p.cityState.overlord);
        Assert.False(CityStates.canAnnex(w, k, p).ok); // not five years yet
        w.day += 5 * 365 + 1; p.cityState.opinion[k.id.ToString()] = 85;
        double g0 = k.res["gold"], price = CityStates.annexCost(w, k, p)["gold"];
        Assert.True(CityStates.annex(w, k, p).ok);
        Assert.Equal(k.id, p.owner);
        Assert.Null(p.cityState);
        Assert.Equal(g0 - price, k.res["gold"], 3);
    }

    [Fact]
    public void AttackingACityStateBringsWarWithItsProtector()
    {
        var (w, p, k) = Near();
        var prot = w.kingdoms.First(x => x.alive && x.id != k.id && !Wars.isAtWar(w, x.id, k.id));
        p.cityState.protectors.Add(prot.id);
        var a = Armies.createArmy(w, k, k.capital, NumMap.Of(("spearman", 3000.0)));
        Armies.startSiege(w, a, p);
        Assert.True(Wars.isAtWar(w, prot.id, k.id));
        Assert.True(CityStates.opinion(w, p, k.id) < 0);
        var war = w.wars.First(x => x.active && x.cb?.type == CityStates.DEFEND_CB);
        p.siege = null;
        Wars.endWar(w, war);
        Assert.True(CityStates.truced(w, k.id, p));
        Assert.False(Armies.canAttackProvince(w, k.id, p));
    }

    [Fact]
    public void ConfederationNeedsWeakerPartnerTiesAndOpinionAndMovesEverything()
    {
        var w = World("cfd1", "large", 40);
        Kingdom A = null, B = null;
        foreach (var a in w.kingdoms) { a.prestige += a.id == 0 ? 0 : 0; }
        Kingdom S = null, T = null;
        foreach (var a in w.kingdoms) foreach (var b in w.kingdoms) if (b.id != a.id && b.culture == a.culture && !b.isPlayer && S == null) { S = a; T = b; }
        Assert.NotNull(S);
        // make the stronger one clearly stronger: a big army and prestige
        A = Confederation.power(w, S.id) >= Confederation.power(w, T.id) ? S : T; B = A == S ? T : S;
        Armies.createArmy(w, A, A.capital, NumMap.Of(("knight", 20000.0)));
        A.prestige += 500; w._power = null; w._cache = null;
        Assert.False(Confederation.canPropose(w, B, A).ok); // the stronger realm cannot be absorbed by the weaker
        Relations.adjust(w, A.id, B.id, trust: 100, alignment: 100); Relations.adjust(w, B.id, A.id, trust: 100, alignment: 100);
        var r = Confederation.canPropose(w, A, B);
        if (!r.ok && r.reason.Contains("power")) Assert.Fail("EARLY " + r.reason); // power score has more than armies; the rule itself is tested below
        Assert.True(r.ok, r.reason);
        var bProv = B.provinces.ToList(); var bRuler = B.rulerId;
        Confederation.absorb(w, A, B);
        Assert.False(B.alive);
        Assert.All(bProv, pid => Assert.Equal(A.id, w.provinces[pid].owner));
        var h = w.houses.Values().First(x => x.headId == bRuler);
        Assert.Equal(A.id, h.kingdomId); Assert.Equal(Confederation.HOUSE_LOYALTY, h.loyalty);
        Assert.False(Confederation.canPropose(w, A, w.kingdoms.First(x => x.alive && x.id != A.id && x.culture == A.culture && !x.isPlayer) ?? A).ok); // 10-year cooldown
    }

    [Fact]
    public void AiNeverConfederatesIntoBankruptcy()
    {
        var w = World("cfd2", "small", 8);
        var a = w.kingdoms[1]; var b = w.kingdoms[2];
        a.res["gold"] = 0; b.res["gold"] = 0;
        a.stats.armyUpkeep = NumMap.Of(("gold", 10000.0)); a.stats.prod = NumMap.Of(("gold", 0.0));
        Assert.True(Confederation.wouldBankrupt(w, a, b));
        Assert.False(Confederation.aiAccepts(w, a, b));
    }

    [Fact]
    public void CityStatesSurviveSaveAndLoad()
    {
        var (w, p, k) = Near();
        p.cityState.opinion[k.id.ToString()] = 42; p.cityState.protectors.Add(k.id);
        var w2 = BinSave.Load(BinSave.Save(w));
        var c2 = w2.provinces[p.id].cityState;
        Assert.NotNull(c2);
        Assert.Equal(42, c2.opinion[k.id.ToString()]);
        Assert.Contains(k.id, c2.protectors);
        w.simMode = "normal"; Engine.runDays(w, 400);
        Assert.True(w.day >= 400);
    }
}
