// ai/brain.js: one brain for every AI realm. Daily execution, monthly reviews under a fixed work cap, yearly strategy.
namespace Imperium.Sim;

public static partial class Ai
{
    static readonly Dictionary<string, List<double>> KNOB_RANGE = typeof(KNOB_RANGES_T).GetFields().ToDictionary(f => f.Name, f => (List<double>)f.GetValue(KNOB_RANGES));

    public static NumMap diffParams(World state) => Engine.diffParams(state);
    static NumMap AD(World state) => state.diffParams ?? Engine.diffParams(state);

    public static NumMap knobsFor(World state, Kingdom k)
    {
        var duel = state.settings?.aiDuel;
        var set = KNOBS.Clone();
        if (state.settings?.aiKnobs != null) foreach (var kv in state.settings.aiKnobs) set[kv.Key] = kv.Value;
        if (duel != null && k.id % 2 == (duel.side ?? 1) && duel.candidate != null) foreach (var kv in duel.candidate) set[kv.Key] = kv.Value;
        foreach (var id in KNOB_IDS) set[id] = Clamp(set[id], KNOB_RANGE[id][0], KNOB_RANGE[id][1]);
        return set;
    }

    public static Mind ensureMind(World state, Kingdom k)
    {
        if (k.mind?.v == 3) return k.mind;
        var ad = AD(state);
        if (string.IsNullOrEmpty(k.tradition)) k.tradition = !string.IsNullOrEmpty(k.personality) ? k.personality : "diplomat";
        var duel = state.settings?.aiDuel;
        k.mind = new Mind
        {
            v = 3, pers = null, rulerId = null, knobs = knobsFor(state, k), duel = duel != null && k.id % 2 == (duel.side ?? 1),
            plan = new Plan { type = "develop", target = null, worth = 0, why = "Grow the realm in peace.", since = state.day }, candidates = new(), prospects = new(),
            memory = emptyMemory(), log = new(), stats = new KingdomsMindStats(),
            nextExchequer = state.day + (k.id * 7) % Math.Max(1, ad["exchequerDays"]), nextStrategy = state.day + (k.id * 11) % 60,
            atWar = false, sig = null, shock = "first thought", rho = 1, armyTarget = 0, warChest = 0,
        };
        return k.mind;
    }

    static List<War> shockCheck(World state, Kingdom k, Mind mind)
    {
        var wars = Wars.warsOf(state, k.id);
        string ids = string.Join(",", wars.Select(w => w.id.ToString()));
        string sig = $"{k.rulerId}|{ids}|{(k.res["gold"] < 0 ? 1 : 0)}|{k.capital}";
        if (mind.sig != null && sig != mind.sig)
        {
            var parts = mind.sig.Split('|'); string r0 = parts[0], w0 = parts.Length > 1 ? parts[1] : "";
            if (string.IsNullOrEmpty(mind.shock))
                mind.shock = k.rulerId.ToString() != r0 ? "new ruler" : ids != w0 ? "war" : k.res["gold"] < 0 ? "debt" : "capital";
        }
        mind.sig = sig;
        mind.atWar = wars.Count > 0;
        if (mind.atWar && mind.plan?.type != "war")
        {
            var mine = wars.FirstOrDefault(w => w.aiGoal != null && !string.IsNullOrEmpty(w.aiGoal.Get(k.id)));
            mind.plan = mine != null
                ? new Plan { type = "war", target = mine.attLeader == k.id ? mine.defLeader : mine.attLeader, worth = mind.plan?.worth ?? 0, why = "Win the war.", since = state.day, war = mine.id, aim = mine.aiAim?.Get(k.id)?.provinces ?? new List<int>() }
                : new Plan { type = "defend", target = null, worth = 0, why = "We are at war.", since = state.day };
        }
        else if (!mind.atWar && (mind.plan?.type == "war" || mind.plan?.type == "defend")) mind.plan = new Plan { type = "develop", target = null, worth = 0, why = "Recover and grow.", since = state.day };
        return wars;
    }

    public static void aiTick(World state, Kingdom k, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("aiTick");
        if (!k.alive || !aiControlled(k)) return;
        var mind = ensureMind(state, k);
        var ad = AD(state);
        shockCheck(state, k, mind);
        if (mind.atWar && (state.day + k.id) % 3 == 0) campaign(state, k, mind, ad, rng);
        if (mind.atWar && (state.day + k.id) % 15 == 0 && mind.knobs != null) peace(state, k, mind, ad, rng);
        if ((state.day + k.id) % 10 == 0) organiseArmies(state, k, mind, ad, rng);
        if ((state.day + k.id) % 30 == 7) RealmMarket.aiStockTargets(state, k); // 2.2.4
        if (!mind.atWar && (state.day + k.id) % 5 == 0) defendHome(state, k);
        transportTick(state, k);
    }

    public static void aiDay(World state, Rng rng)
    {
        var ad = AD(state);
        var due = new List<Kingdom>(); int alive = 0;
        foreach (var k in Live(state.kingdoms))
        {
            if (!k.alive) continue; alive++;
            if (!aiControlled(k)) continue;
            aiTick(state, k, Cadence.Dice(state, rng, Cadence.SYS_AITICK, k.id));
            var m = k.mind; if (m != null && (!string.IsNullOrEmpty(m.shock) || m.nextExchequer <= state.day)) due.Add(k);
        }
        int cap = (int)Math.Max(TIME_BUDGET["reviewsPerDayMin"], Math.Ceiling(alive * TIME_BUDGET["reviewsSpread"] / Math.Max(1, ad["exchequerDays"])));
        due = due.OrderBy(a => string.IsNullOrEmpty(a.mind.shock) ? 1 : 0).ThenBy(a => a.mind.nextExchequer).ThenBy(a => a.id).ToList();
        var st = state.stats ??= new WorldStats { yearly = new() };
        st.aiReviews += Math.Min(cap, due.Count);
        st.aiDeferred += Math.Max(0, due.Count - cap);
        foreach (var k in due.Take(cap)) review(state, k, ad, Cadence.Dice(state, rng, Cadence.SYS_REVIEW, k.id));
    }

    public static void review(World state, Kingdom k, NumMap ad = null, Rng rng = null)
    { using var __prof = Imperium.Core.Prof.S("review");
        ad ??= diffParams(state);
        var mind = ensureMind(state, k);
        var knobs = mind.knobs ??= knobsFor(state, k);
        var shock = mind.shock; mind.shock = null;
        if (refreshPersonality(state, k, mind) && mind.log.Count > 0)
            decide(state, k, mind, "strategy", "A new ruler weighs the realm's aims.", $"Temperament: {(PERSONALITIES.TryGetValue(k.personality ?? "", out var pd) ? pd.name : k.personality)}.", quiet: true);
        mind.revoltLimit = revoltLimitOf(mind.pers, knobs);
        mind.minOdds = minOddsOf(mind.pers, knobs);
        bondsMonthly(state, k);
        guard(state, k, mind);
        if (!string.IsNullOrEmpty(shock) || state.day >= mind.nextStrategy)
        {
            strategy(state, k, mind, knobs, ad, rng);
            mind.nextStrategy = state.day + ad["strategyDays"];
        }
        exchequer(state, k, mind, knobs, rng);
        courtMonthly(state, k, mind, ledger(state, k, mind, knobs));
        strategyMonthly(state, k, mind, knobs, ad, rng);
        mind.nextExchequer = state.day + ad["exchequerDays"];
        mind.lastReview = state.day;
        mind._hfc = null; mind._base = null;
    }
}

// Entry points the systems call (kept under the names the P3 port used).
public static partial class AiMemory { public static void rememberLoss(World state, int kid, int pid) => Ai.rememberLoss(state, kid, pid); }
public static partial class AiRival { public static void aiRivalMonthly(World state, Kingdom k) => Ai.aiRivalMonthly(state, k); }
public static partial class AiBrain { public static void aiDay(World state, Rng rng) => Ai.aiDay(state, rng); }
