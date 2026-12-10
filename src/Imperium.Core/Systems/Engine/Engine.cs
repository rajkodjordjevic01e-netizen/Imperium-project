namespace Imperium.Sim;

/// <summary>sim/engine.js: one call to tick() advances exactly one day; monthly and yearly systems run on day boundaries.</summary>
public static partial class Engine
{
    public static NumMap diffParams(World state)
    {
        var d = state.settings?.difficulty ?? "normal"; if (string.IsNullOrEmpty(d)) d = "normal";
        var D = DIFFICULTY[d] ?? DIFFICULTY["normal"]; var A = AI_DIFFICULTY[d] ?? AI_DIFFICULTY["normal"];
        var o = NumMap.Of(("diploReason", D.diploReason), ("resourceBonus", D.resourceBonus));
        foreach (var kv in A) o[kv.Key] = kv.Value;
        return o;
    }
    /// <summary>Optional per-phase timing (ms), like engine.js PROFILE.</summary>
    public static Dictionary<string, double> Profile;
    static void prof(string name, Action fn)
    {
        if (Profile == null) { fn(); return; }
        long t0 = System.Diagnostics.Stopwatch.GetTimestamp(); fn();
        Profile[name] = Profile.GetValueOrDefault(name) + System.Diagnostics.Stopwatch.GetElapsedTime(t0).TotalMilliseconds;
    }
    public static void tick(World state)
    {
        if (state.pendingBattle != null || state.pendingNaval != null) return;
        var rng = Rng.FromState(state.rngState);
        state.diffParams = diffParams(state);
        state.day++;
        bool monthly = isMonthStart(state.day), yearly = state.day % DAYS_PER_YEAR == 0;
        prof("economy", () =>
        {
            foreach (var k in Live(state.kingdoms))
            {
                if (!k.alive) continue;
                Economy.economyTick(state, k, rng);
                foreach (var d in Construction.constructionTick(state, k)) if (k.isPlayer) History.notify(state, $"{BUILDINGS[d.b].name} level {Str(d.level)} completed in {state.provinces[d.pid].name}.", "build", "construction", NumMap.Of(("pid", (double)d.pid)));
                foreach (var d in Research.researchTick(state, k)) if (k.isPlayer) History.notify(state, $"Research complete: {TECHS[d.id].name} {Str(d.level)}.", "research", "research");
                Armies.recruitmentTick(state, k);
                Economy.stabilityTick(state, k);
                foreach (var pid in Live(k.provinces)) Economy.populationTick(state, state.provinces[pid], k, rng);
            }
            Coin.coinTickEnd(state);
            if (yearly) Coin.coinYearly(state);
        });
        prof("military", () => { Armies.militaryTick(state, rng); Fleets.fleetTick(state, rng); Barbarians.barbarianArmiesTick(state); });
        prof("diplomacy", () => { Wars.warTick(state); Treaties.treatyTick(state, monthly); });
        prof("other", () =>
        {
            Fog.updateFogMemory(state);
            Espionage.espionageTick(state, rng);
            Expansion.colonyTick(state);
            Lifecycle.processDeathQueue(state, rng);
        });
        prof("market", () => Market.marketTick(state));
        prof("ai", () => AiBrain.aiDay(state, rng));
        if (monthly) prof("monthly", () =>
        {
            FreeGarrison.refillFreeGarrisons(state);
            foreach (var k in Live(state.kingdoms)) if (k.alive) Workforce.autoWorkMonthly(state, k);
            Monthly.economyMonthly(state, rng);
            Prisoners.prisonersMonthly(state);
            Lifecycle.lifecycleMonthly(state, rng);
            prof("nobles", () => Houses.noblesMonthly(state, rng));
            Lifecycle.processDeathQueue(state, rng);
            Rebellion.rebellionMonthly(state, rng);
            Events.eventsMonthly(state, rng);
            Barbarians.barbariansMonthly(state, rng);
            Expansion.independentsMonthly(state, rng);
            Relations.driftRelations(state);
            prof("diplomacyMonthly", () => DiplomacyMonthly.diplomacyMonthly(state, rng, yearly));
            Culture.cultureMonthly(state);
            Ranks.ranksMonthly(state);
            Autonomy.autonomyMonthly(state);
            Crown.crownMonthly(state, rng);
            foreach (var k in Live(state.kingdoms)) if (k.isPlayer && !k.autoManage) Governors.stewardMonthly(state, k);
            prof("faith", () => Faith.faithMonthly(state));
            updateVisibility(state);
            VictoryRules.checkVictory(state);
            foreach (var k in state.kingdoms) { k.lastTradeIncome = k.tradeIncome; k.tradeIncome = 0; }
        });
        if (yearly) yearlyStats(state);
        state.rngState = rng.s;
    }
    static void updateVisibility(World state)
    { using var __prof = Imperium.Core.Prof.S("updateVisibility");
        foreach (var k in state.kingdoms)
        {
            if (!k.alive) continue;
            var known = k.knownKingdoms ??= new IdMap<bool>();
            foreach (var pid in k.provinces) foreach (var n in state.provinces[pid].neighbors) { var o = state.provinces[n.id].owner; if (o != null) known[o.Value] = true; }
            foreach (var t in state.treaties) { if (t.a == k.id) known[t.b] = true; if (t.b == k.id) known[t.a] = true; }
        }
    }
    public static void yearlyStats(World state)
    { using var __prof = Imperium.Core.Prof.S("yearlyStats");
        var alive = state.kingdoms.Where(k => k.alive).ToList();
        double soldiers = 0; foreach (var a in state.armies.ValuesFast()) soldiers += Combat.unitCount(a.units);
        var r = VictoryRules.rankings(state);
        state.stats.yearly.Add(new StatsYearly
        {
            year = Round(state.day / DAYS_PER_YEAR), alive = alive.Count, pop = Round(alive.Sum(k => Or(k.stats.pop, 0))),
            gold = Round(alive.Sum(k => Or(k.stats.prod?["gold"] ?? 0, 0))), soldiers = soldiers, activeWars = state.wars.Count(w => w.active),
            totalWars = state.wars.Count, treaties = state.treaties.Count, alliances = state.treaties.Count(t => t.type == "alliance"),
            federations = state.federations.Count, coalitions = state.coalitions.Count, vassals = state.treaties.Count(t => t.type == "vassal"),
            top = r.Take(3).Select(x => new StatsYearlyTop { name = x.name, prov = x.provinces, score = x.score }).ToList(), maxProv = alive.Count > 0 ? alive.Max(k => k.provinces.Count) : double.NegativeInfinity,
            rebellions = History.eventCount(state, "rebellion"), battles = History.eventCount(state, "battle"),
            player = state.playerId != null ? new StatsYearlyPlayer { prov = state.kingdoms[state.playerId.Value].provinces.Count, alive = state.kingdoms[state.playerId.Value].alive } : null,
        });
    }
    public static void runDays(World state, int n) { for (int i = 0; i < n; i++) tick(state); }
}
