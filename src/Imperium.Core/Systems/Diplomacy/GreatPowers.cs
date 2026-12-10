namespace Imperium.Sim;

/// <summary>diplomacy/greatpowers.js: Great Power actions, prestige spending and envoys.</summary>
public static partial class GreatPowers
{
    static OMap<GREAT_POWER_actions_T> GA => GREAT_POWER.actions;

    // ---------- envoys ----------
    public static double embassyLevel(World state, Kingdom k) => k != null && k.capital >= 0 && k.capital < state.provinces.Count ? Economy.lvl(state.provinces[k.capital], "embassy") : 0;
    public static double envoyCap(World state, Kingdom k) => ENVOYS["base"] + ENVOYS["perEmbassy"] * embassyLevel(state, k) + (Or(Treaties.federationOf(state, k.id)?.vault?.level ?? 0, 0) >= FED.at["envoy"] ? FED.envoy : 0);
    static int busy(World state, Kingdom k) { int n = 0; if (k.envoyJobs != null) foreach (var d in k.envoyJobs) if (d > state.day) n++; return n; }
    public static double envoysFree(World state, Kingdom k) => envoyCap(state, k) - busy(state, k);
    public static void useEnvoy(World state, Kingdom k, double? days = null)
    {
        k.envoyJobs = (k.envoyJobs ?? new List<double>()).Where(d => d > state.day).ToList();
        k.envoyJobs.Add(state.day + (days ?? ENVOYS["proposalDays"]));
    }
    public static bool needsEnvoy(string type) => type != "peace" && type != "gift";
    public static double embassyAcceptance(World state, Kingdom k) => embassyLevel(state, k) * ENVOYS["acceptPerLevel"];
    public static bool revealsCb(World state, Kingdom k) => embassyLevel(state, k) >= ENVOYS["revealCbLevel"];

    // ---------- Great Power actions ----------
    static int spheresCount(World state, int kid) { int n = 0; foreach (var t in state.treaties) if (t.type == "sphere" && t.a == kid) n++; return n; }
    public static int? sphereHolder(World state, int kid) { foreach (var t in state.treaties) if (t.type == "sphere" && t.b == kid) return t.a; return null; }
    static void pay(Kingdom k, double n) { k.prestige = Or(k.prestige, 0) - n; }

    public sealed class GpData { public int? other; }
    public sealed class GpRes : Res { public bool contested, pending; public bool? accepted; }

    public static Res canGpAction(World state, int kid, string act, int target, GpData data = null)
    {
        data ??= new GpData();
        var k = state.K(kid); var a = act != null ? GA[act] : null;
        if (a == null) return Res.No("Unknown action.");
        if (k?.alive != true) return Res.No("Invalid realm.");
        if (!Standing.isGreatPower(state, kid) && !(act == "congress" && Standing.grandFederationOf(state, kid) != null)) return Res.No("Only a Great Power can do this.");
        if (Or(k.prestige, 0) < a.prestige) return Res.No($"Needs {Str(a.prestige)} prestige (you have {Str(Math.Floor(Or(k.prestige, 0)))}).");
        if (act != "guarantee" && envoysFree(state, k) <= 0) return Res.No("No free envoys (build an Embassy).");
        if (act == "enforce_peace" || act == "congress")
        {
            var w = state.wars.FirstOrDefault(x => x.id == target && x.active);
            if (w == null) return Res.No("No such war.");
            if (Wars.sideOf(w, kid) != null) return Res.No("You are fighting in this war.");
            if (w.goal == "civil_war") return Res.No("A civil war is an internal matter.");
            if (act == "congress" && w.att.Count + w.def.Count < 3 && (state.day - w.start) < DAYS_PER_YEAR) return Res.No("Only for big wars (3+ realms or over a year long).");
            return Res.Ok();
        }
        var T = state.K(target);
        if (T?.alive != true || target == kid) return Res.No("Invalid target.");
        if (act == "demand_tribute")
        {
            if (Standing.powerScore(state, target) >= Standing.powerScore(state, kid) * (a.maxRatio ?? double.NaN)) return Res.No("They have more than half your power.");
            if (Treaties.hasTreaty(state, "gp_tribute", kid, target)) return Res.No("They already pay you.");
            if (Treaties.overlordOf(state, target) == kid) return Res.No("Your own vassal.");
        }
        if (act == "sphere")
        {
            if (spheresCount(state, kid) >= (a.max ?? double.NaN)) return Res.No($"At most {Str(a.max ?? double.NaN)} realms in your sphere.");
            if (sphereHolder(state, target) != null) return Res.No("Already in a sphere of influence.");
            if (Standing.isGreatPower(state, target)) return Res.No("Great Powers cannot be in a sphere.");
            if (!NewGame.neighborsOf(state, k).Contains(target)) return Res.No("Must be a neighbour.");
            if (Standing.powerScore(state, target) >= Standing.powerScore(state, kid) * 0.5) return Res.No("Only small neighbours (under half your power).");
        }
        if (act == "guarantee" && Treaties.hasTreaty(state, "guarantee", kid, target)) return Res.No("Already guaranteed.");
        if (act == "arbitrate")
        {
            var other = data.other; if (other == null || state.K(other)?.alive != true) return Res.No("Choose the second realm.");
            int n = (state.incidents?[target + ":" + other]?.Count ?? 0) + (state.incidents?[other + ":" + target]?.Count ?? 0);
            if (n == 0) return Res.No("No border friction between them.");
        }
        return Res.Ok();
    }

    static int contest(World state, int kid, string act, List<int> victims, Rng rng)
    {
        double cost = GA[act].prestige;
        var rivals = (state.greatPowers ?? new List<int>()).Where(g => g != kid && !victims.Contains(g) && state.K(g)?.alive == true && !state.kingdoms[g].isPlayer
            && Or(state.kingdoms[g].prestige, 0) >= cost * 1.5
            && victims.Any(v => Treaties.alliesOf(state, g).Contains(v) || sphereHolder(state, v) == g || Treaties.hasTreaty(state, "guarantee", g, v) || Treaties.overlordOf(state, v) == g)).ToList();
        foreach (var g in rivals)
        {
            var G = state.kingdoms[g];
            if (rng != null && !rng.Chance(0.6)) continue;
            pay(G, cost);
            int win = Standing.powerScore(state, g) > Standing.powerScore(state, kid) ? g : kid;
            History.chronicle(state, "great_power", $"{G.name} contested {state.kingdoms[kid].name}'s {GA[act].name}; {state.kingdoms[win].name} prevailed.", new[] { kid, g }, 2);
            if (win == g) { Relations.remember(state, kid, g, "insulted", 0.5); return g; }
        }
        return kid;
    }

    public static Res gpAction(World state, int kid, string act, int target, GpData data = null, Rng rng = null)
    {
        data ??= new GpData();
        var c = canGpAction(state, kid, act, target, data); if (!c.ok) return c;
        var K = state.kingdoms[kid]; var a = GA[act];
        pay(K, a.prestige);
        if (a.threat != 0 && !double.IsNaN(a.threat)) Standing.addThreat(state, K, a.threat, a.name);
        if (act != "guarantee") useEnvoy(state, K, ENVOYS["gpActionDays"]);
        switch (act)
        {
            case "enforce_peace":
                {
                    var w = state.wars.First(x => x.id == target);
                    if (contest(state, kid, act, new List<int> { w.attLeader, w.defLeader }, rng) != kid) return new GpRes { ok = true, contested = true, msg = "A rival Great Power blocked your demand." };
                    return demandOf(state, kid, w.attLeader, "gp_enforce_peace", new ProposalData { war = w.id }, rng);
                }
            case "demand_tribute":
                {
                    if (contest(state, kid, act, new List<int> { target }, rng) != kid) return new GpRes { ok = true, contested = true, msg = "A rival Great Power blocked your demand." };
                    double ratio = Standing.powerScore(state, target) / Math.Max(1, Standing.powerScore(state, kid));
                    double rate = a.rate[0] + (a.rate[1] - a.rate[0]) * Clamp(1 - ratio / a.maxRatio.Value, 0, 1);
                    return demandOf(state, kid, target, "gp_tribute", new ProposalData { rate = Round(rate * 100) / 100 }, rng);
                }
            case "sphere":
                {
                    if (contest(state, kid, act, new List<int> { target }, rng) != kid) return new GpRes { ok = true, contested = true, msg = "A rival Great Power blocked your claim." };
                    Treaties.addTreaty(state, "sphere", kid, target);
                    Relations.adjust(state, target, kid, trust: 5);
                    History.chronicle(state, "great_power", $"{state.kingdoms[target].name} fell into the sphere of influence of {K.name}.", new[] { kid, target }, 2);
                    return Res.Ok($"{state.kingdoms[target].name} is now in your sphere of influence.");
                }
            case "guarantee":
                Treaties.addTreaty(state, "guarantee", kid, target);
                Relations.remember(state, target, kid, "defended_us", 0.5);
                History.chronicle(state, "treaty", $"{K.name} guaranteed the independence of {state.kingdoms[target].name}.", new[] { kid, target }, 2);
                return Res.Ok($"You now guarantee {state.kingdoms[target].name}.");
            case "congress": return congress(state, kid, state.wars.First(x => x.id == target));
            case "arbitrate":
                {
                    int other = data.other.Value;
                    foreach (var key in new[] { target + ":" + other, other + ":" + target }) state.incidents?.Remove(key);
                    Relations.adjust(state, target, kid, trust: 3); Relations.adjust(state, other, kid, trust: 3);
                    History.chronicle(state, "great_power", $"{K.name} arbitrated the border quarrel between {state.kingdoms[target].name} and {state.kingdoms[other].name}.", new[] { kid, target, other }, 1);
                    return Res.Ok("The border quarrel is settled.");
                }
        }
        return Res.No("Unknown action.");
    }

    static GpRes demandOf(World state, int kid, int target, string kind, ProposalData data, Rng rng)
    {
        var T = state.kingdoms[target]; var K = state.kingdoms[kid];
        if (T.isPlayer && !T.autoManage)
        {
            state.pending.Add(new PendingItem { id = state.nextId++, type = "proposal", kind = kind, from = kid, data = data, day = state.day });
            History.notify(state, $"{K.name}, a Great Power, makes a demand of you.", "diplomacy", "proposal");
            return new GpRes { ok = true, pending = true };
        }
        bool accept = demandAcceptance(state, kid, target, kind, data) + (rng != null ? (rng.Next() - 0.5) * 10 : 0) > 0;
        if (accept) { applyDemand(state, kid, target, kind, data); return new GpRes { ok = true, accepted = true, msg = $"{T.name} gave in." }; }
        refuseDemand(state, kid, target, kind);
        return new GpRes { ok = true, accepted = false, msg = $"{T.name} refused. You gain a casus belli (Retribution)." };
    }
    public static double demandAcceptance(World state, int kid, int target, string kind, ProposalData data)
    {
        var T = state.K(target);
        if (T?.mind != null && (!T.isPlayer || T.autoManage)) { var j = AiAnswers.judgeDemand(state, kid, target, kind, data); if (j != null) return j.Value; }
        double backers = 0; foreach (var a in Treaties.alliesOf(state, target)) backers += Standing.powerScore(state, a);
        double ratio = Standing.powerScore(state, kid) / Math.Max(1, Standing.powerScore(state, target) + backers * 0.5);
        if (kind == "gp_enforce_peace")
        {
            var w = state.wars.FirstOrDefault(x => x.id == data.war); if (w?.active != true) return -999;
            Wars.computeWarScore(state, w);
            double myScore = Wars.sideOf(w, target) == "att" ? w.score : -w.score;
            return (ratio - 1) * 20 - myScore * 0.6 + Or(T.warExhaustion, 0) * 0.3;
        }
        return (ratio - 2) * 15 + (T.stability < 40 ? 5 : 0) - (Wars.warsOf(state, target).Count > 0 ? 0 : 5);
    }
    public static void applyDemand(World state, int kid, int target, string kind, ProposalData data)
    {
        var K = state.kingdoms[kid]; var T = state.kingdoms[target];
        if (kind == "gp_enforce_peace")
        {
            var w = state.wars.FirstOrDefault(x => x.id == data.war); if (w?.active != true) return;
            Wars.makePeace(state, w, new PeaceTerms { type = "white" });
            History.chronicle(state, "great_power", $"{K.name} enforced peace in the {w.name}.", new[] { kid, w.attLeader, w.defLeader }, 3);
        }
        else if (kind == "gp_tribute")
        {
            Treaties.addTreaty(state, "gp_tribute", kid, target, null, new TreatiesData { rate = data.rate ?? double.NaN, years = GA["demand_tribute"].years ?? double.NaN });
            Relations.remember(state, target, kid, "insulted", 0.4);
            History.chronicle(state, "great_power", $"{T.name} agreed to pay {Str(Round((data.rate ?? double.NaN) * 100))}% of its income to {K.name}.", new[] { kid, target }, 2);
        }
    }
    public static void refuseDemand(World state, int kid, int target, string kind)
    {
        CasusBelli.addClaim(state, kid, target, "retribution", why: kind == "gp_tribute" ? "refused a Great Power's demand for tribute" : "refused to make peace");
        Relations.remember(state, kid, target, "rejected_proposal", 0.5);
        History.chronicle(state, "great_power", $"{state.kingdoms[target].name} defied {state.kingdoms[kid].name}.", new[] { kid, target }, 2);
    }

    static Res congress(World state, int kid, War w)
    {
        Wars.computeWarScore(state, w);
        string winner = w.score >= 0 ? "att" : "def", loser = winner == "att" ? "def" : "att";
        double yes = 0, no = 0;
        foreach (var g in state.greatPowers ?? new List<int>())
        {
            var G = state.K(g); if (G?.alive != true) continue; double ps = Standing.powerScore(state, g);
            var s = Wars.sideOf(w, g);
            double leans = s == winner ? 1 : s == loser ? -1 : (G.personality == "conqueror" ? 0.3 : -0.3) + Clamp(Math.Abs(w.score) / 100, 0, 0.5);
            if (leans > 0) yes += ps; else no += ps;
        }
        int lw = winner == "att" ? w.attLeader : w.defLeader, ll = winner == "att" ? w.defLeader : w.attLeader;
        var terms = new PeaceTerms { winner = winner, clauses = new List<Clause>() };
        if (yes > no)
        {
            var side = winner == "att" ? w.att : w.def;
            var occ = state.kingdoms[ll].provinces.Where(pid => state.provinces[pid].controller is int c && side.Contains(c)).ToList();
            var pick = new List<int>(); double cost = 0;
            foreach (var pid in occ)
            {
                double c = Wars.peaceCost(state, w, new PeaceTerms { winner = winner, clauses = new List<Clause> { new Clause { type = "cede", province = pid } } }) * 0.5;
                if (cost + c <= Math.Abs(w.score) + 10 && pick.Count < state.kingdoms[ll].provinces.Count - 1) { pick.Add(pid); cost += c; }
            }
            if (pick.Count > 0) terms = new PeaceTerms { winner = winner, clauses = pick.Select(pid => new Clause { type = "cede", province = pid }).ToList() };
        }
        Wars.makePeace(state, w, terms);
        History.chronicle(state, "great_power", $"A congress called by {state.kingdoms[kid].name} ended the {w.name}: {(terms.clauses.Count == 0 ? "status quo" : state.kingdoms[lw].name + " keeps " + terms.clauses.Count + " province(s)")}.", new[] { kid, lw, ll }, 3);
        return Res.Ok("The congress has ruled.");
    }

    // ---------- prestige spending ----------
    public static Res canCoronation(World state, Kingdom k)
    {
        if (Ranks.pendingCrown(state, k) != null) return Ranks.canCrown(state, k);
        if (Or(k.prestige, 0) < PRESTIGE["coronation"]) return Res.No($"Needs {Str(PRESTIGE["coronation"])} prestige.");
        if (k.lastCoronation != null && state.day - k.lastCoronation.Value < PRESTIGE["coronationYears"] * DAYS_PER_YEAR) return Res.No($"Once every {Str(PRESTIGE["coronationYears"])} years.");
        if (double.IsNaN(k.legitimacy)) return Res.No("No crown to place.");
        return Res.Ok();
    }
    public static Res coronation(World state, Kingdom k)
    {
        if (Ranks.pendingCrown(state, k) != null) return Ranks.crown(state, k);
        var c = canCoronation(state, k); if (!c.ok) return c;
        pay(k, PRESTIGE["coronation"]); k.lastCoronation = state.day;
        k.legitimacy = Math.Min(100, k.legitimacy + PRESTIGE["coronationLegit"]);
        History.chronicle(state, "court", $"A grand coronation was held in {k.name}.", new[] { k.id }, 2);
        return Res.Ok($"Coronation held: +{Str(PRESTIGE["coronationLegit"])} legitimacy.");
    }
    public static Res canMarriageClaim(World state, Kingdom k, int target)
    {
        var T = state.K(target);
        if (T?.alive != true || target == k.id) return Res.No("Invalid target.");
        if (!Treaties.hasTreaty(state, "marriage", k.id, target)) return Res.No("Needs a royal marriage with them.");
        if (Or(k.prestige, 0) < PRESTIGE["marriageClaim"]) return Res.No($"Needs {Str(PRESTIGE["marriageClaim"])} prestige.");
        if ((state.claims ?? new List<Claim>()).Any(c => c.holder == k.id && c.target == target && c.why == "royal marriage" && c.until > state.day)) return Res.No("You already press a marriage claim.");
        if (T.provinces.Count < 2) return Res.No("They have no province to spare.");
        return Res.Ok();
    }
    public static Res marriageClaim(World state, Kingdom k, int target)
    {
        var c = canMarriageClaim(state, k, target); if (!c.ok) return c;
        var T = state.kingdoms[target];
        var cand = T.provinces.Where(pid => pid != T.capital).ToList();
        var border = cand.Where(pid => state.provinces[pid].neighbors.Any(n => state.provinces[n.id].owner == k.id)).ToList();
        int pid = (border.Count > 0 ? border : cand)[0];
        pay(k, PRESTIGE["marriageClaim"]);
        CasusBelli.addClaim(state, k.id, target, "claim", new List<int> { pid }, "royal marriage");
        Relations.remember(state, target, k.id, "insulted", 0.3);
        return Res.Ok($"You press a claim on {state.provinces[pid].name}.");
    }
    public static Res canHostElection(World state, Kingdom k)
    {
        var f = Treaties.federationOf(state, k.id);
        if (f == null) return Res.No("Not in a federation.");
        if (f.leader == k.id) return Res.No("You already preside.");
        if (f.elected != null && f.elected.until > state.day) return Res.No("An elected president still serves.");
        if (Or(k.prestige, 0) < PRESTIGE["hostElection"]) return Res.No($"Needs {Str(PRESTIGE["hostElection"])} prestige.");
        return Res.Ok();
    }
    public static Res hostElection(World state, Kingdom k)
    {
        var c = canHostElection(state, k); if (!c.ok) return c;
        var f = Treaties.federationOf(state, k.id);
        pay(k, PRESTIGE["hostElection"]);
        f.elected = new FedTerm { kid = k.id, until = state.day + PRESTIGE["electionYears"] * DAYS_PER_YEAR };
        History.chronicle(state, "federation", $"{k.name} was elected president of the {f.name}.", new[] { k.id }, 2);
        return Res.Ok($"You preside over the {f.name} for {Str(PRESTIGE["electionYears"])} years.");
    }

    /// <summary>Monthly: Great Power tribute payments (share of the payer's income).</summary>
    public static void gpTributeMonthly(World state)
    { using var __prof = Imperium.Core.Prof.S("gpTributeMonthly");
        foreach (var t in state.treaties)
        {
            if (t.type != "gp_tribute") continue;
            var A = state.K(t.a); var B = state.K(t.b); if (A?.alive != true || B?.alive != true) continue;
            double g = Math.Max(0, Or(B.stats?.prod?.Get("gold", 0) ?? 0, 0) * 30 * Or(t.data.rate, 0.05));
            if (B.res["gold"] >= g) { Coin.crownTransfer(state, B, A, g); t.data.paid = Or(t.data.paid, 0) + g; }
        }
    }
}
