using Imperium.Core;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.2 Cleanup (Rajko 2026-12-11): named spies, the city-state influence scale, embassies, third-party envoy
/// killings, new peace terms, the federation vault as a building and the equal split on disband.</summary>
public class Cleanup22Tests
{
    static World New(string seed) => NewGame.createGame(new NewGameOptions { seed = seed, size = "small", numAI = 10, observer = true });
    static (World w, Province p, Kingdom A, Kingdom B, Kingdom C) City(string seed)
    {
        var w = New(seed);
        Assert.True(w.genVersion >= 4);
        var p = w.provinces.First(x => x.cityState != null);
        var ks = w.kingdoms.Where(k => k.alive).Take(3).ToList();
        p.cityState.protectors.Clear(); p.cityState.protectors.Add(ks[0].id); p.cityState.protectors.Add(ks[1].id);
        foreach (var k in ks) k.res["gold"] = 1e6;
        Influence.monthly(w, p); // seats follow the protector list
        return (w, p, ks[0], ks[1], ks[2]);
    }

    [Fact]
    public void SpiesAreNamedDeterministicAndCapitalsDefendBetter()
    {
        var w = New("s22a"); var w2 = New("s22a");
        var k = w.kingdoms.First(x => x.alive); var T = w.kingdoms.First(x => x.alive && x.id != k.id);
        var r1 = Spies.roster(w, k); var r2 = Spies.roster(w2, w2.kingdoms[k.id]);
        Assert.Equal(r1.Select(x => x.name), r2.Select(x => x.name));
        Assert.All(r1, x => Assert.Contains(' ', x.name));
        Assert.Equal(k.spies, r1.Count(x => x.on == null && x.mission == null));
        var court = Spies.odds(w, k, T.id, "scout_court", 1);
        Assert.Equal(T.capital, court.pid);
        Assert.Equal(-Spies.CAPITAL_DEF, court.capital);
        Assert.InRange(court.chance, 0.03, 0.95);
    }

    [Fact]
    public void InfluenceScaleTiersAndCutOff()
    {
        var (w, p, A, B, _) = City("s22b"); var c = p.cityState;
        Assert.Equal(0, c.scale);
        Influence.push(w, c, B.id, 30);
        Assert.Equal(B.id, Influence.leader(c)); Assert.Equal(A.id, Influence.loser(c));
        Assert.Equal(0.10, Influence.tradeBonus(c, B.id)); Assert.Equal(0, Influence.tradeBonus(c, A.id));
        Influence.push(w, c, B.id, 50);
        Assert.Equal(0.30, Influence.tradeBonus(c, B.id));
        Assert.True(Influence.barred(w, A.id, p)); Assert.False(Influence.cutOff(c, A.id));
        Influence.push(w, c, B.id, 50);
        Assert.Equal(100, Influence.lead(c));
        Assert.True(Influence.cutOff(c, A.id));
        Assert.False(Influence.canAct(w, A, p, "bribe", B.id).ok); // at 100 the loser has no way in
        Assert.True(Influence.canRfi(w, A, p).ok || Wars.isAtWar(w, A.id, B.id));
    }

    [Fact]
    public void EmbassyTiersFourAndFiveNeedFiftyLean()
    {
        var (w, p, A, B, C) = City("s22c"); var c = p.cityState;
        Assert.False(Influence.canEmbassy(w, C, p).ok);
        for (int t = 1; t <= 3; t++) Assert.True(Influence.buildEmbassy(w, A, p).ok);
        Assert.False(Influence.canEmbassy(w, A, p).ok);
        Influence.push(w, c, A.id, 50);
        Assert.True(Influence.buildEmbassy(w, A, p).ok);
        Assert.Equal(4, Influence.embassyTier(c, A.id));
        // each tier guards the envoy against assassination
        Assert.True(Influence.actChance(w, B, A.id, "assassinate", p) <= Influence.ACTS["assassinate"].chance + 0.2 - 4 * Influence.EMBASSY_GUARD + 1e-9);
    }

    [Fact]
    public void ThirdPartyEndsProtectionOnlyAfterKillingBothEnvoys()
    {
        var (w, p, A, B, C) = City("s22d"); var c = p.cityState;
        void Kill(Kingdom target)
        {
            for (int i = 0; i < 400; i++)
            {
                c.actCd.Clear();
                while (C.spies < 1) Assert.True(Spies.recruit(w, C).ok || Grow(w, C));
                var r = Influence.act(w, C, p, "assassinate", target.id, new Rng($"t{i}:{target.id}"));
                if (!Influence.hasEnvoy(w, c, target.id)) return;
            }
            Assert.Fail("no kill in 400 tries");
        }
        Kill(A);
        Assert.Equal(2, c.protectors.Count); // one kill vacates nothing
        Kill(B);
        Assert.Empty(c.protectors);
        Assert.True(c.claimant.Get(C.id.ToString(), 0) > w.day);
    }
    static bool Grow(World w, Kingdom k) { k.spyRoster?.Clear(); Spies.sync(w, k); return Spies.recruit(w, k).ok; }

    [Fact]
    public void StopProtectionBansForTenYears()
    {
        var (w, p, A, B, _) = City("s22e");
        PeaceTies.apply(w, new Clause { type = "stop_protection", province = p.id }, A, B.id);
        Assert.DoesNotContain(A.id, p.cityState.protectors);
        Assert.True(Influence.banned(w, p.cityState, A.id));
        var X = w.kingdoms.First(k => k.alive && k.id != A.id && k.id != B.id);
        PeaceTies.apply(w, new Clause { type = "end_pact", with = X.id }, A, B.id);
        Assert.True(PeaceTies.banned(w, "defensive_pact", A.id, X.id));
        Assert.False(PeaceTies.banned(w, "alliance", A.id, X.id));
    }

    [Fact]
    public void VaultIsABuildingLootedHalfAndSplitEqually()
    {
        var w = New("s22f");
        var ks = w.kingdoms.Where(k => k.alive).Take(4).ToList();
        var f = Treaties.createFederation(w, ks[0].id, ks[1].id, "Test League");
        Assert.NotNull(f);
        Subjects.initFederation(f);
        Vaults.ensure(w, f);
        // 2.2.1 (Rajko): any province of the president except a capital; the province carries the trait
        var site = Vaults.site(w, f);
        Assert.NotNull(site);
        Assert.Equal(ks[0].id, site.owner);
        Assert.DoesNotContain(w.kingdoms, k => k.alive && k.capital == site.id);
        Assert.Equal(Vaults.TRAIT, Vaults.trait(w, site));
        Assert.True(f.vault.wallHp > 0);
        f.vault.gold = 10000; f.vault.level = 3;
        double before = ks[2].res["gold"];
        Vaults.capture(w, f, ks[2].id, "stormed");
        Assert.Equal(before + 5000, ks[2].res["gold"], 3);
        Assert.Equal(0, f.vault.gold); Assert.Equal(1, f.vault.level);
        Assert.Equal(ks[0].id, Vaults.site(w, f).owner); // rebuilt in a province of the president
        Assert.NotEqual(ks[0].capital, f.vault.pid);       // never a capital

        f.vault.gold = 9000;
        double g0 = ks[0].res["gold"], g1 = ks[1].res["gold"];
        Vaults.split(w, f);
        Assert.Equal(ks[0].res["gold"] - g0, ks[1].res["gold"] - g1, 3);
        Assert.Equal(4500, ks[1].res["gold"] - g1, 3);
    }
}

/// <summary>2.2.3 (Rajko 2026-12-11): Legendary General, decide later, death notices, realm origins.</summary>
public class Cleanup223Tests
{
    [Fact]
    public void LegendaryGeneralNeedsFiveStraightWinsAndAnyLossRemovesIt()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "lg1", size = "small", numAI = 6, observer = true });
        var g = w.chars.Values().First(c => c.alive);
        for (int i = 0; i < 4; i++) LegendaryGeneral.afterBattle(w, new[] { g.id }, new int[0]);
        Assert.False(LegendaryGeneral.has(g));
        LegendaryGeneral.afterBattle(w, new[] { g.id }, new int[0]);
        Assert.True(LegendaryGeneral.has(g));
        Assert.Equal(LegendaryGeneral.ATT, Combat.generalEffects(g)["att"] - Combat.generalEffects(new Character { skills = g.skills, traits = g.traits.Where(t => t != LegendaryGeneral.TRAIT).ToList(), spec = g.spec })["att"], 6);
        Assert.Equal(1.1, LegendaryGeneral.moraleMult(g, null), 6);
        Assert.Equal(0.9, LegendaryGeneral.moraleMult(null, g), 6);
        LegendaryGeneral.afterBattle(w, new int[0], new[] { g.id });
        Assert.False(LegendaryGeneral.has(g)); Assert.Equal(0, g.winStreak);
    }

    [Fact]
    public void DecideLaterWaitsThirtyDaysThenRefuses()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "dl1", size = "small", numAI = 6 });
        var from = w.kingdoms.First(k => k.alive && !k.isPlayer);
        var p = new PendingItem { id = w.nextId++, type = "proposal", kind = "nap", from = from.id, day = w.day, data = new ProposalData() };
        w.pending.Add(p);
        Assert.False(Deferred.canDefer(new PendingItem { type = "event" }));
        Assert.True(Deferred.defer(w, p.id).ok);
        Assert.True(Deferred.isDeferred(w, p));
        Assert.False(Deferred.defer(w, p.id).ok); // once
        Engine.runDays(w, 29); Assert.Contains(p, w.pending);
        Engine.runDays(w, 2); Assert.DoesNotContain(p, w.pending);
        Assert.Contains(w.notes, n => n.text.Contains("did not decide in time"));
    }

    [Fact]
    public void DynastyDeathIsNotified()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "dn1", size = "small", numAI = 6 });
        var me = w.K(w.playerId)!;
        var kin = w.chars.Values().First(c => c.alive && c.dynasty == me.dynasty && c.id != me.rulerId);
        Lifecycle.killChar(w, kin, "natural causes", new Rng("x"));
        Assert.Contains(w.notes, n => n.type == "death" && n.text.Contains(kin.name));
    }

    [Fact]
    public void HarbourFishingIsATokenAmount()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "fi1", size = "small", numAI = 6, observer = true });
        var p = w.provinces.First(x => x.coastal && x.owner != null);
        p.buildings["harbor"] = 0; Assert.Equal(0, Economy.fishing(w, p));
        p.buildings["harbor"] = 2; Assert.Equal(p.pop * Imperium.Data.C.ECO2.food * 0.02, Economy.fishing(w, p), 6);
        p.buildings["harbor"] = 9; Assert.Equal(p.pop * Imperium.Data.C.ECO2.food * 0.05, Economy.fishing(w, p), 6);
        var inland = w.provinces.First(x => !x.coastal && x.owner != null); inland.buildings["harbor"] = 3; Assert.Equal(0, Economy.fishing(w, inland));
    }

    [Fact]
    public void AiCourtsAWeakerKinRealmTowardConfederation()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "cc1", size = "small", numAI = 8, observer = true });
        var ks = w.kingdoms.Where(x => x.alive && !x.tribal && x.id >= 0).OrderByDescending(x => Confederation.power(w, x.id)).ToList();
        var k = ks.First(); var t = ks.Last();
        Standing.powerScores(w)[t.id] = Confederation.power(w, k.id) * 0.3; // a much weaker kin realm (month-cached scores)
        Assert.True(Confederation.power(w, t.id) <= Confederation.MAX_POWER_SHARE * Confederation.power(w, k.id));
        t.culture = k.culture; t.personality = "diplomat"; t.overlord = null; k.overlord = null;
        var r = w.chars[t.rulerId]; if (r?.traits != null) r.traits = r.traits.Where(x => x != "ambitious").ToList();
        foreach (var o in w.kingdoms) if (o.id != k.id && o.id != t.id) o.culture = "zz_none"; // only one candidate
        Relations.adjust(w, t.id, k.id, trust: 60);
        k.res["gold"] = 1e6;
        double before = Relations.opinion(w, t.id, k.id), mineBefore = Relations.opinion(w, k.id, t.id);
        Assert.InRange(before, Confederation.COURT_MIN_OPINION, Confederation.OPINION - 0.01);
        Confederation.court(w, k, new Rng("cc"));
        Assert.True(Relations.opinion(w, t.id, k.id) > before);
        Assert.True(Relations.opinion(w, k.id, t.id) > mineBefore);
        Assert.Equal(1, w.stats.counts["confed.court"]);
    }
}

public class Cleanup225Tests
{
    [Fact]
    public void FleetsOverTheCapBreakUpAtSeaWithinThirtyDays()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "fc1", size = "small", numAI = 6, observer = true });
        var k = w.kingdoms.First(x => x.alive && x.provinces.Any(pid => w.provinces[pid].coastal));
        foreach (var pid in k.provinces) w.provinces[pid].buildings.Remove("harbor");
        var port = w.provinces[k.provinces.First(pid => w.provinces[pid].coastal)];
        var caps = Fleets.fleetCaps(w, k); Assert.Equal(1, caps.count); Assert.Equal(10, caps.size);
        var f = Fleets.createFleet(w, k, port.id, NumMap.Of(("light", 16.0)));
        var sea = w.provinces.First(p => p.seaWater != null && p.owner != k.id);
        f.loc = sea.id; f.path.Clear();
        Fleets.overCapTick(w); Assert.Equal(15, Fleets.shipCount(f)); // 6 extra, 1/30 of them (rounded up) on day 1
        for (int d = 0; d < 29; d++) Fleets.overCapTick(w);
        Assert.Equal(10, Fleets.shipCount(f)); Assert.Null(f.overCapSeaDays);
        var g = Fleets.createFleet(w, k, sea.id, NumMap.Of(("light", 3.0))); // a second fleet over the count cap
        for (int d = 0; d < 30; d++) Fleets.overCapTick(w);
        Assert.Null(w.fleets[g.id]); Assert.NotNull(w.fleets[f.id]);
        port.buildings["harbor"] = 1; // a fleet in its own harbour loses nothing
        var h = Fleets.createFleet(w, k, port.id, NumMap.Of(("light", 20.0)));
        for (int d = 0; d < 40; d++) Fleets.overCapTick(w);
        Assert.Equal(20, Fleets.shipCount(h));
        k.res["gold"] = 1e7; k.res["wood"] = 1e7; k.res["iron"] = 1e7;
        Assert.False(Fleets.canBuildShips(w, k, port, "light", 1).ok); // 1 x 12 ships allowed, 30 afloat
    }

    [Fact]
    public void ExtraArmyWithOnlyItsGeneralIsDisbanded()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "oc1", size = "small", numAI = 6, observer = true });
        var k = w.kingdoms.First(x => x.alive && Armies.fieldArmiesOf(w, x.id).Count > 0);
        var cap = Armies.armyCaps(w, k).count;
        var a0 = Armies.fieldArmiesOf(w, k.id)[0];
        int added = 0; while (Armies.fieldArmiesOf(w, k.id).Count <= cap) { var a = Armies.createArmy(w, k, a0.loc, NumMap.Of(("bodyguard", 1.0))); added++; Assert.True(added < 20); }
        var last = Armies.fieldArmiesOf(w, k.id).OrderBy(a => a.id).Last();
        Armies.overCapAttrition(w, new Rng("oc"));
        Assert.Null(w.armies[last.id]);
    }
}

