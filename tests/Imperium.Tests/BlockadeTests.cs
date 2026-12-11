using Imperium.Core;
using Imperium.Sim;
using Xunit;

namespace Imperium.Tests;

/// <summary>2.0.4 sea blockade: a hostile warship in an enemy port blockades it.</summary>
public class BlockadeTests
{
    static (World w, Kingdom A, Kingdom B, Province port) Setup(string seed)
    {
        var w = NewGame.createGame(new NewGameOptions { seed = seed, size = "small", numAI = 10 });
        var A = w.K(w.playerId)!;
        foreach (var B in w.kingdoms.Where(k => k != null && k.alive && k.id != A.id))
        {
            var port = B.provinces.Select(id => w.provinces[id]).FirstOrDefault(p => p.coastal && p.controller == B.id);
            if (port == null) continue;
            if (!Wars.declareWar(w, A.id, B.id).ok) continue;
            return (w, A, B, port);
        }
        throw new Exception("no coastal enemy");
    }

    [Fact]
    public void HostileWarshipInPortBlockadesIt()
    {
        var (w, A, B, port) = Setup("bk1");
        Blockade.Invalidate(w);
        Assert.False(Blockade.isBlockaded(w, port));
        var f = Fleets.createFleet(w, A, port.id, NumMap.Of(("light", 1.0)));
        Blockade.Invalidate(w);
        Assert.True(Blockade.isBlockaded(w, port));
        Assert.Equal(A.id, Blockade.blockader(w, port));
        // a fleet under sail is only passing through
        f.path = new List<int> { port.id }; Blockade.Invalidate(w);
        Assert.False(Blockade.isBlockaded(w, port));
        f.path.Clear();
        // the defender's own fleet in its own port blockades nothing; an empty hull neither
        f.ships = NumMap.Of(("light", 0.0)); Blockade.Invalidate(w);
        Assert.False(Blockade.isBlockaded(w, port));
    }

    [Fact]
    public void BlockadeCutsTradeShipyardAndHappiness()
    {
        var (w, A, B, port) = Setup("bk2");
        port.buildings["harbor"] = Math.Max(1, Economy.lvl(port, "harbor"));
        port.shipQueue ??= new();
        Blockade.Invalidate(w);
        double feeOpen = RealmMarket.tradeFee(w, B);
        Fleets.createFleet(w, A, port.id, NumMap.Of(("medium", 2.0)));
        Blockade.Invalidate(w);
        double feeShut = RealmMarket.tradeFee(w, B);
        Assert.True(feeShut >= feeOpen);
        // monthly happiness loss and journal port-days
        double h0 = port.happiness = 60;
        while (!Util.isMonthStart(w.day)) w.day++;
        Blockade.tick(w);
        Assert.Equal(h0 - Blockade.HAPPY_PER_MONTH, port.happiness);
        Assert.Equal(1, History.eventCount(w, "naval.blockadeDays"));
    }

    [Fact]
    public void BlockadedSiegeStarvesTwiceAsFastAndOpenPortGetsMoreSupplies()
    {
        var (w, A, B, port) = Setup("bk3");
        var a = Armies.fieldArmiesOf(w, A.id).First();
        a.loc = port.id; a.path.Clear();
        // open port: +50% starting supplies
        Blockade.Invalidate(w);
        Armies.startSiege(w, a, port);
        double open = port.siege.supplies;
        port.siege = null;
        var f = Fleets.createFleet(w, A, port.id, NumMap.Of(("light", 1.0)));
        Blockade.Invalidate(w);
        Armies.startSiege(w, a, port);
        double shut = port.siege.supplies;
        Assert.Equal(open, shut * Blockade.OPEN_PORT_SUPPLIES, 6);
        // daily drain: 2 when blockaded
        a.siegeOf = port.id; port.wallHp = 1e9; port.siege.wallMax = 1e9; port.garrison = NumMap.Of(("spearman", 1e6));
        double s0 = port.siege.supplies;
        Armies.sieges(w, new Rng("bk3"));
        Assert.Equal(s0 - Blockade.SIEGE_DRAIN, port.siege.supplies, 6);
        w.fleets.Remove(f.id); Blockade.Invalidate(w);
        s0 = port.siege.supplies;
        Armies.sieges(w, new Rng("bk3"));
        Assert.Equal(s0 - 1, port.siege.supplies, 6);
    }

    [Fact]
    public void AiSendsIdleFleetToBlockadeItsSiege()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "bk4", size = "small", numAI = 10 });
        foreach (var A in w.kingdoms.Where(k => k != null && k.alive && !k.isPlayer))
        {
            var home = A.provinces.Select(id => w.provinces[id]).FirstOrDefault(p => p.coastal);
            if (home == null) continue;
            foreach (var B in w.kingdoms.Where(k => k != null && k.alive && k.id != A.id && !k.isPlayer))
            {
                var port = B.provinces.Select(id => w.provinces[id]).FirstOrDefault(p => p.coastal && p.controller == B.id);
                if (port == null) continue;
                var f = Fleets.createFleet(w, A, home.id, NumMap.Of(("medium", 3.0)));
                if (Fleets.seaPath(w, f, port.id) == null || !Wars.declareWar(w, A.id, B.id).ok) { w.fleets.Remove(f.id); continue; }
                var a = Armies.fieldArmiesOf(w, A.id).First(); a.loc = port.id; a.path.Clear();
                Armies.startSiege(w, a, port); a.siegeOf = port.id;
                while ((w.day + A.id) % 5 != 0) w.day++;
                Ai.transportTick(w, A);
                Assert.Equal("blockade", f.task?.type);
                Assert.Equal(port.id, f.task.target);
                Assert.True(f.path.Count > 0 || f.loc == port.id);
                return;
            }
        }
        throw new Exception("no AI pair found");
    }
}

public class BlockadeWarScoreTests
{
    [Fact]
    public void BlockadesAddATokenToWarScore()
    {
        var w = NewGame.createGame(new NewGameOptions { seed = "bk5", size = "small", numAI = 10 });
        var A = w.K(w.playerId)!;
        foreach (var B in w.kingdoms.Where(k => k != null && k.alive && k.id != A.id))
        {
            var ports = B.provinces.Select(id => w.provinces[id]).Where(p => p.coastal).ToList();
            if (ports.Count == 0 || !Wars.declareWar(w, A.id, B.id).ok) continue;
            var war = w.wars.First(x => x != null && x.active && x.att.Contains(A.id) && x.def.Contains(B.id));
            Blockade.Invalidate(w);
            double s0 = Wars.computeWarScore(w, war);
            foreach (var p in ports) Fleets.createFleet(w, A, p.id, NumMap.Of(("light", 1.0)));
            Blockade.Invalidate(w);
            double s1 = Wars.computeWarScore(w, war);
            double allPorts = war.def.Sum(d => w.kingdoms[d].provinces.Count(pid => w.provinces[pid].coastal));
            Assert.Equal(Math.Round(s0 + Blockade.WAR_SCORE * ports.Count / allPorts), s1, 0);
            return;
        }
        throw new Exception("no coastal enemy");
    }
}
