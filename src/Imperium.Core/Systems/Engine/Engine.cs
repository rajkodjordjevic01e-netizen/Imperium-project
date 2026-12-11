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
        bool normal = Cadence.Normal(state);
        bool monthly = isMonthStart(state.day), yearly = state.day % DAYS_PER_YEAR == 0;
        Rng D(int sys, int sub = 0) => Cadence.Dice(state, rng, sys, sub);
        bool M(int dom) => Cadence.Monthly(state, dom);
        prof("economy", () =>
        {
            foreach (var k in Live(state.kingdoms))
            {
                if (!k.alive) continue;
                var r = D(Cadence.SYS_ECONOMY, k.id);
                Economy.economyTick(state, k, r);
                foreach (var d in Construction.constructionTick(state, k)) if (k.isPlayer) History.notify(state, $"{BUILDINGS[d.b].name} level {Str(d.level)} completed in {state.provinces[d.pid].name}.", "build", "construction", NumMap.Of(("pid", (double)d.pid)));
                foreach (var d in Research.researchTick(state, k)) if (k.isPlayer) History.notify(state, $"Research complete: {TECHS[d.id].name} {Str(d.level)}.", "research", "research");
                Armies.recruitmentTick(state, k);
                Economy.stabilityTick(state, k);
                foreach (var pid in Live(k.provinces)) Economy.populationTick(state, state.provinces[pid], k, r);
            }
            Coin.coinTickEnd(state);
            if (yearly) Coin.coinYearly(state);
        });
        prof("military", () => { Armies.militaryTick(state, D(Cadence.SYS_MILITARY)); Armies.overCapAttrition(state, D(Cadence.SYS_OVERCAP)); Reinforce.columnsTick(state); Camps.tick(state); Fleets.fleetTick(state, D(Cadence.SYS_FLEET)); Fleets.overCapTick(state); Blockade.tick(state); Barbarians.barbarianArmiesTick(state); });
        prof("diplomacy", () => { Wars.warTick(state); Treaties.treatyTick(state, M(Cadence.Dom("treaties", 0))); });
        prof("other", () =>
        {
            Fog.updateFogMemory(state);
            Espionage.espionageTick(state, D(Cadence.SYS_ESPIONAGE));
            Expansion.colonyTick(state);
            Lifecycle.processDeathQueue(state, D(Cadence.SYS_DEATHS));
            Deferred.tick(state);
        });
        prof("market", () => Market.marketTick(state));
        prof("ai", () => AiBrain.aiDay(state, rng));
        if (!normal) { if (monthly) prof("monthly", () => monthlyParity(state, rng, yearly)); }
        else prof("monthly", () => monthlyNormal(state, rng));
        if (yearly) yearlyStats(state);
        state.rngState = rng.s;
    }
    /// <summary>1.4.7 order: everything on the first day of the month, one dice stream.</summary>
    static void monthlyParity(World state, Rng rng, bool yearly)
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
    }
    /// <summary>2.0 normal mode: the same monthly systems with their own dice; the ones that are neutral to move run on their own
    /// day of the month, and each realm's workforce plan on the realm's own day, so the month's work is spread.
    /// DEFAULT: every system on day 1 (1.4.7 timing). Paired tests (docs/PORT_PROGRESS.md) showed that spreading monthly
    /// systems shifts the world over decades (6 seeds x 50 years: wars 0.68x, rebellions 0.61x, treasuries 2.2x), while
    /// own dice alone stay within noise. The per-system days (Cadence.Dom, IMP_DOM=name=day) and per-realm workforce days
    /// (IMP_DOM=autowork=-1) remain for future, separately validated spreading.</summary>
    static void monthlyNormal(World state, Rng rng)
    {
        Rng D(int sys, int sub = 0) => Cadence.Dice(state, rng, sys, sub);
        bool M(int dom) => Cadence.Monthly(state, dom);
        foreach (var k in Live(state.kingdoms)) if (k.alive && (Cadence.Dom("autowork", 0) >= 0 ? M(Cadence.Dom("autowork", 0)) : Cadence.RealmMonthly(state, k))) Workforce.autoWorkMonthly(state, k);
        if (M(Cadence.Dom("garrisons", 0))) { FreeGarrison.refillFreeGarrisons(state); Prisoners.prisonersMonthly(state); foreach (var k in state.kingdoms) { k.lastTradeIncome = k.tradeIncome; k.tradeIncome = 0; } }
        if (M(Cadence.Dom("econMonthly", 0))) Monthly.economyMonthly(state, D(Cadence.SYS_ECON_MONTHLY));
        if (M(Cadence.Dom("lifecycle", 0))) { Lifecycle.lifecycleMonthly(state, D(Cadence.SYS_LIFECYCLE)); Lifecycle.processDeathQueue(state, D(Cadence.SYS_DEATHS2)); }
        if (M(Cadence.Dom("nobles", 0))) { prof("nobles", () => Houses.noblesMonthly(state, D(Cadence.SYS_NOBLES))); Lifecycle.processDeathQueue(state, D(Cadence.SYS_DEATHS2, 1)); }
        if (M(Cadence.Dom("rebellion", 0))) Rebellion.rebellionMonthly(state, D(Cadence.SYS_REBELLION));
        if (M(Cadence.Dom("events", 0))) Events.eventsMonthly(state, D(Cadence.SYS_EVENTS));
        if (M(Cadence.Dom("barbarians", 0))) { Barbarians.barbariansMonthly(state, D(Cadence.SYS_BARBARIANS)); Expansion.independentsMonthly(state, D(Cadence.SYS_INDEPENDENTS)); }
        if (M(Cadence.Dom("citystates", 0))) { CityStates.monthly(state, D(Cadence.SYS_CITYSTATES)); CityStates.aiMonthly(state, D(Cadence.SYS_CITYSTATES, 1)); Confederation.aiMonthly(state, D(Cadence.SYS_CONFED)); } // 2.1
        if (M(Cadence.Dom("citystates", 0))) Spies.monthly(state); // 2.2 espionage: ageing spies, automatic forgery exposure
        if (M(Cadence.Dom("relations", 0))) Relations.driftRelations(state);
        if (M(Cadence.Dom("diplomacy", 0))) prof("diplomacyMonthly", () => DiplomacyMonthly.diplomacyMonthly(state, D(Cadence.SYS_DIPLOMACY), Cadence.Yearly(state, Cadence.Dom("diplomacy", 0))));
        if (M(Cadence.Dom("culture", 0))) { Culture.cultureMonthly(state); Ranks.ranksMonthly(state); }
        if (M(Cadence.Dom("autonomy", 0))) { Governors.houseGovernorsMonthly(state); Autonomy.autonomyMonthly(state); Crown.crownMonthly(state, D(Cadence.SYS_CROWN)); foreach (var k in Live(state.kingdoms)) if (k.isPlayer && !k.autoManage) Governors.stewardMonthly(state, k); }
        if (M(Cadence.Dom("faith", 0))) prof("faith", () => Faith.faithMonthly(state));
        if (M(Cadence.Dom("visibility", 0))) { updateVisibility(state); VictoryRules.checkVictory(state); }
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
