namespace Imperium.Sim;

/// <summary>diplomacy/actions.js: diplomatic actions for every kingdom; proposals judged by an explainable score.</summary>
public static partial class Actions
{
    public sealed record ActionDef(string name, string desc);
    public static readonly OMap<ActionDef> ACTIONS = new()
    {
        ["alliance"] = new("Propose Alliance", "Mutual military support in all wars."),
        ["defensive_pact"] = new("Propose Defensive Pact", "Defend each other if attacked."),
        ["nap"] = new("Propose Non-Aggression Pact", "10 years without war between you."),
        ["trade"] = new("Propose Trade Agreement", "Both earn gold from commerce. Requires Trade 2 (proposer)."),
        ["military_access"] = new("Request Military Access", "Your armies may cross their land."),
        ["marriage"] = new("Propose Royal Marriage", "Wed an unmarried member of your family to theirs."),
        ["vassalize"] = new("Demand Vassalage", "Demand they submit as your vassal. Works on much weaker, fearful realms."),
        ["tribute"] = new("Demand Tribute", "Demand monthly gold payments for 5 years."),
        ["federation"] = new("Invite to Federation", "Found a federation (allies, or +50 opinion both ways) or invite them into yours (council vote, then they answer)."),
        ["coalition"] = new("Invite to Coalition", "Join a league against a dominant power."),
        ["guarantee"] = new("Guarantee Independence", "Promise to defend them (no acceptance needed)."),
        ["gift"] = new("Send Gift", "Send gold to improve relations."),
        ["peace"] = new("Offer Peace", "Propose terms to end a war."),
        ["transfer"] = new("Request Province", "Ask them to cede a border province for gold."),
    };

    static PowerCache cache(World state)
    {
        var c = state._cache;
        if (c == null || c.day != state.day) c = state._cache = new PowerCache { day = state.day };
        return c;
    }
    /// <summary>Cached per day: AI calls this thousands of times.</summary>
    public static double militaryPower(World state, int kid)
    {
        var c = cache(state);
        if (c.power.TryGetValue(kid, out var v)) return v;
        var rv = rawPower(state, kid); if (AiDbg.P) Console.Error.WriteLine($"MP {state.day} {kid} {Str(rv)} {new System.Diagnostics.StackTrace().GetFrame(1)?.GetMethod()?.Name}"); return c.power[kid] = rv;
    }
    static double rawPower(World state, int kid)
    {
        double s = 0; var K = state.kingdoms[kid];
        foreach (var a in Armies.byOwner(state, kid)) s += Combat.strength(a.units, K.mods);
        foreach (var pid in K.provinces) s += Combat.strength(state.provinces[pid].garrison, K.mods) * 0.5;
        return s + 1;
    }
    public static double blocPower(World state, int kid, double factor = 0.6)
    {
        double s = militaryPower(state, kid);
        foreach (var a in Treaties.alliesOf(state, kid)) s += militaryPower(state, a) * factor;
        foreach (var v in Treaties.vassalsOf(state, kid)) s += militaryPower(state, v) * 0.7;
        return s;
    }

    public sealed class Eval { public bool accept; public double score; public List<(string, double)> reasons; }
    static List<(string, double)> baseReasons(World state, int from, int to)
    {
        var o = new List<(string, double)>();
        double op = Relations.opinion(state, to, from); o.Add(("Opinion of you", Round(op * 0.6)));
        var d = Relations.dims(state, to, from);
        if (d.trust != 0 && !double.IsNaN(d.trust)) o.Add(("Trust", Round(d.trust * 0.3)));
        var F = state.kingdoms[from];
        o.Add(("Diplomatic reputation", Round(Or(F.mods.Get("acceptance", 0), 0) + Standing.honorAcceptance(F))));
        double emb = Economy.lvl(state.provinces[F.capital], "embassy"); if (emb != 0 && !double.IsNaN(emb)) o.Add(("Your embassy", emb * 2 + GreatPowers.embassyAcceptance(state, F)));
        return o;
    }
    static Eval no999(string why) => new() { accept = false, score = -999, reasons = new() { (why, -999) } };
    public static Eval evaluateProposal(World state, int from, int to, string type, ProposalData data = null)
    { using var __prof = Imperium.Core.Prof.S("evaluateProposal");
        data ??= new ProposalData();
        var F = state.kingdoms[from]; var T = state.kingdoms[to];
        var r = baseReasons(state, from, to);
        void add(string l, double v) => r.Add((l, Round(v)));
        double pFrom = blocPower(state, from), pTo = blocPower(state, to);
        double ratio = pFrom / pTo;
        var enemiesT = Wars.enemiesOf(state, to); var enemiesF = Wars.enemiesOf(state, from);
        bool sharedEnemy = enemiesT.Any(e => enemiesF.Contains(e));
        var threatsTo = threatsOf(state, to);
        bool sharedThreat = threatsTo.Any(t => threatsOf(state, from).Contains(t));
        if (Wars.isAtWar(state, from, to) && type != "peace") return no999("You are at war");
        if ((type == "alliance" || type == "federation" || type == "defensive_pact") && Standing.honorRefuses(F)) return no999("Your honour is under 30: nobody trusts your word");
        switch (type)
        {
            case "alliance":
            case "defensive_pact":
                add("Base reluctance", type == "alliance" ? -35 : -25);
                add("Your relative strength", Clamp((ratio - 0.5) * 20, -20, 25));
                if (sharedEnemy) add("Common enemy", 30);
                if (sharedThreat) add("Common threat", 20);
                if (T.religion == F.religion) add("Same faith", 8);
                if (enemiesF.Count > 0 && type == "alliance") add("Would drag them into your wars", -12 * enemiesF.Count);
                if (Treaties.alliesOf(state, to).Count >= 3) add("Already has many allies", -15);
                if (Treaties.hasTreaty(state, "marriage", from, to)) add("Royal marriage", 15);
                break;
            case "nap": add("Base", -5); add("They fear your strength", Clamp((ratio - 1) * 15, -10, 25)); if (NewGame.bordering(state, F, T)) add("Shared border", 5); break;
            case "trade":
                if (Or(F.techs["trade"], 0) < 2) return no999("You need the Trade technology at level 2");
                add("Base", 5); add("Mutual profit", 15); if (Wars.warsOf(state, from).Count > 0) add("You are at war (risky)", -10);
                if (T.personality == "merchant") add("Merchant realm", 15);
                break;
            case "military_access": add("Base", -10); if (sharedEnemy) add("Common enemy", 25); break;
            case "marriage":
                {
                    add("Base", 0); if (Treaties.hasTreaty(state, "marriage", from, to)) add("Already related", -20);
                    var fr = state.chars[F.rulerId]; var tr = state.chars[T.rulerId];
                    if (fr != null && tr != null && fr.dynasty == tr.dynasty) add("Same dynasty", -30);
                    add("Prestige", Clamp((F.prestige - T.prestige) / 5, -10, 10));
                    break;
                }
            case "vassalize":
                add("Base reluctance", -60);
                add("Your overwhelming strength", Clamp((ratio - 2.5) * 18, -40, 60));
                add("Fear of you", Relations.dims(state, to, from).fear * 0.5);
                if (T.provinces.Count > 4) add("Too large to submit", -10 * (T.provinces.Count - 4));
                if (Treaties.overlordOf(state, to) != null) return no999("Already a vassal");
                if (Wars.warsOf(state, to).Count > 0) add("Desperate in war", 15);
                break;
            case "tribute": add("Base reluctance", -45); add("Your strength", Clamp((ratio - 1.5) * 20, -30, 45)); add("Fear", Relations.dims(state, to, from).fear * 0.4); break;
            case "federation":
                add("Base", -20);
                if (Treaties.hasTreaty(state, "alliance", from, to)) add("Existing alliance", 25);
                else add("Not allied", Relations.opinion(state, to, from) >= 50 ? -10 : -30);
                if (sharedThreat) add("Common threat", 15);
                if (Treaties.federationOf(state, to) != null) add("Already in a federation", -100);
                { var f = Treaties.federationOf(state, from); if (f != null && !Subjects.admissionPasses(state, f, to)) add("The federation council votes against", -100); }
                break;
            case "coalition":
                {
                    int target = data.target.Value; var tgt = state.kingdoms[target];
                    add("Base", -15);
                    add("Fear of " + tgt.@short, Relations.dims(state, to, target).fear * 0.6 + Relations.dims(state, to, target).hostility * 0.5);
                    add(tgt.@short + " is dominant", Clamp((blocPower(state, target) / averagePower(state) - 2) * 15, -10, 30));
                    if (Treaties.alliesOf(state, to).Contains(target)) add("Allied to " + tgt.@short, -80);
                    add("Opinion of " + tgt.@short, -Relations.opinion(state, to, target) * 0.4);
                    double gs = state.gpSuspect?[to + ":" + target] ?? 0;
                    if (gs != 0 && !double.IsNaN(gs)) add("A Great Power on their border", GREAT_POWER.suspicion["coalitionAccept"]);
                    break;
                }
            case "transfer":
                {
                    var p = state.provinces[data.pid.Value]; double gold = Or(data.gold ?? 0, 0);
                    add("Base reluctance", -50); if (T.capital == data.pid) return no999("Never their capital");
                    add("Gold offered", gold / 60 - p.pop / 400); add("Your strength", Clamp((ratio - 1.5) * 10, -10, 20));
                    break;
                }
            case "peace":
                {
                    var w = state.wars.FirstOrDefault(x => x.id == data.war); if (w == null) return no999("No such war");
                    double keep = w.score;
                    Wars.computeWarScore(state, w);
                    double s = Wars.evaluatePeace(state, w, to, data.terms);
                    if (ReadScope.On) w.score = keep;   // a screen asking "would they accept?" must not refresh the score early
                    return new Eval { accept = s > 0, score = Round(s), reasons = new() { ("War score / exhaustion / terms", Round(s)) } };
                }
        }
        if (T.mind != null && (!T.isPlayer || T.autoManage) && type != "gift") add("Their interests", AiAnswers.judgeProposal(state, T, F, type, data));
        double score = 0; foreach (var x in r) score += x.Item2;
        return new Eval { accept = score > 0, score = score, reasons = r };
    }
    public static List<int> threatsOf(World state, int kid)
    {
        militaryPower(state, kid);
        var c = state._cache;
        if (c.threats.TryGetValue(kid, out var t) && t != null) return t;
        return c.threats[kid] = rawThreats(state, kid);
    }
    static List<int> rawThreats(World state, int kid)
    {
        var o = new List<int>(); var seen = new HashSet<int>();
        foreach (var e in Wars.enemiesOf(state, kid)) if (seen.Add(e)) o.Add(e);
        double mine = militaryPower(state, kid);
        foreach (var n in NewGame.neighborsOf(state, state.kingdoms[kid]))
        {
            var k = state.kingdoms[n];
            if (k.alive && militaryPower(state, k.id) > mine * 1.5 && Relations.dims(state, kid, k.id).hostility + Relations.dims(state, k.id, kid).hostility > 30) if (seen.Add(k.id)) o.Add(k.id);
        }
        return o;
    }
    public static double averagePower(World state)
    {
        double s = 0; int n = 0; foreach (var k in state.kingdoms) if (k.alive) { s += militaryPower(state, k.id); n++; }
        return s / Math.Max(1, n);
    }

    static readonly HashSet<string> SIMPLE = new() { "alliance", "defensive_pact", "nap", "trade", "military_access" };
    static readonly HashSet<string> NO_RIVAL = new() { "alliance", "defensive_pact", "nap", "marriage", "federation" };
    public static Res canPropose(World state, int from, int to, string type, ProposalData data = null)
    {
        data ??= new ProposalData();
        var F = state.K(from); var T = state.K(to);
        if (F?.alive != true || T?.alive != true || from == to) return Res.No("Invalid target.");
        if (state.pending.Any(p => p.type == "proposal" && p.from == from && p.kind == type) && T.isPlayer) return Res.No("Proposal already pending.");
        if (SIMPLE.Contains(type) && Treaties.hasTreaty(state, type, from, to)) return Res.No($"You already have a {TREATY_TYPES[type].name}.");
        if (type == "peace")
        {
            var w = state.wars.FirstOrDefault(x => x.id == data.war); if (w?.active != true) return Res.No("The war is over.");
            var terms = data.terms ?? new PeaceTerms { clauses = new List<Clause>() };
            var v = PeaceTable.termsValid(state, w, terms, !string.IsNullOrEmpty(data.terms?.winner) && data.terms.winner != Wars.sideOf(w, from)); if (!v.ok) return v;
        }
        if (PeaceTies.banned(state, type, from, to)) return Res.No("A peace treaty forbids this for 10 years.");
        if (type == "alliance" && PeaceApply.allianceBanned(state, from, to)) return Res.No("A peace treaty forbids this alliance for 10 years.");
        if (type == "alliance" && Treaties.overlordOf(state, to) != null && Treaties.overlordOf(state, to) != from) return Res.No("They are a vassal and cannot ally.");
        if (type == "marriage") { var pair = marriageCandidates(state, from, to, data.rel); if (pair == null) return Res.No("No unmarried adults available on both sides."); }
        if (type == "trade" && Or(F.techs["trade"], 0) < 2) return Res.No("Requires Trade technology level 2.");
        if (type == "federation") { var c = Treaties.federationOf(state, from) != null ? FedRules.canInvite(state, from, to) : FedRules.canFound(state, from, to); if (!c.ok) return c; }
        if (type == "vassalize" && Treaties.overlordOf(state, from) != null) return Res.No("A vassal cannot take vassals.");
        if (type == "vassalize" && Treaties.vassalsOf(state, from).Count >= 2 + Or(F.mods.Get("vassals", 0), 0)) return Res.No("Vassal capacity reached (research Vassal Administration).");
        if (type == "gift" && F.res["gold"] < Or(data.gold ?? 0, 0)) return Res.No("Not enough gold.");
        if (type == "transfer" && (data.pid is not int tp || tp < 0 || tp >= state.provinces.Count || state.provinces[tp].owner != to)) return Res.No("They do not own that province.");
        if (type == "transfer" && F.res["gold"] < Or(data.gold ?? 0, 0)) return Res.No("Not enough gold.");
        if (type == "coalition" && (data.target == to || data.target == from)) return Res.No("Invalid coalition target.");
        if (NO_RIVAL.Contains(type) && Rivals.areRivals(state, from, to)) return Res.No("You cannot sign a treaty with a rival.");
        int count(int kid, string tt) { int n = 0; foreach (var x in state.treaties) if (x.type == tt && (x.a == kid || x.b == kid)) n++; return n; }
        double? lim = type switch { "alliance" => LIMITS["allies"], "nap" => LIMITS["naps"], "defensive_pact" => LIMITS["defensivePacts"], "marriage" => LIMITS["marriages"], _ => null };
        if (lim != null) { if (count(from, type) >= lim) return Res.No($"At most {Str(lim.Value)} at a time."); if (count(to, type) >= lim) return Res.No($"They already have {Str(lim.Value)}."); }
        if (type == "coalition" && (Treaties.coalitionsOf(state, to).Count >= LIMITS["coalitions"] && !Treaties.coalitionsOf(state, to).Any(c => c.target == data.target))) return Res.No($"They are already in {Str(LIMITS["coalitions"])} coalitions.");
        if (type == "coalition" && (Treaties.coalitionsOf(state, from).Count >= LIMITS["coalitions"] && !Treaties.coalitionsOf(state, from).Any(c => c.target == data.target))) return Res.No($"You are already in {Str(LIMITS["coalitions"])} coalitions.");
        if (type == "vassalize" && Or(F.prestige, 0) < PRESTIGE["demandVassal"]) return Res.No($"Needs {Str(PRESTIGE["demandVassal"])} prestige.");
        if (type == "guarantee" && Or(F.prestige, 0) < 5) return Res.No("Needs 5 prestige.");
        if (GreatPowers.needsEnvoy(type) && GreatPowers.envoysFree(state, F) <= 0) return Res.No("No free envoys (each proposal ties one up for 30 days; build an Embassy).");
        return Res.Ok();
    }
    public static (Character, Character)? marriageCandidates(World state, int from, int to, int? rel = null)
    {
        List<Character> pick(int kid)
        {
            var K = state.kingdoms[kid];
            return Chars.livingOf(state, kid).Where(c => c.spouse == null && Chars.isAdult(state, c) && Chars.age(state, c) < 40 && c.dynasty == K.dynasty && c.captive == null).ToList();
        }
        var A = pick(from).Where(c => rel == null || c.id == rel).ToList(); var B = pick(to);
        foreach (var a in A)
        {
            var b = B.Where(x => x.gender != a.gender).OrderBy(x => Math.Abs(x.born - a.born)).FirstOrDefault();
            if (b != null) return (a, b);
        }
        return null;
    }
    public sealed class ProposeRes : Res { public bool pending; public bool? accepted; public Eval evaluation; }
    static string actName(string type) => ACTIONS[type]?.name ?? type;
    public static Res propose(World state, int from, int to, string type, ProposalData data = null, Rng rng = null)
    {
        data ??= new ProposalData();
        var c = canPropose(state, from, to, type, data); if (!c.ok) return c;
        var F = state.kingdoms[from]; var T = state.kingdoms[to];
        Usage.aiUse(state, F, "proposal"); if (type == "guarantee") Usage.aiUse(state, F, "guarantee");
        if (GreatPowers.needsEnvoy(type)) GreatPowers.useEnvoy(state, F);
        if (type == "guarantee") F.prestige -= 5;
        if (type == "gift")
        {
            double g = data.gold ?? double.NaN;
            Coin.crownTransfer(state, F, T, g);
            Relations.remember(state, to, from, "gift", Math.Min(2, g / 500));
            Relations.adjust(state, to, from, trust: Math.Min(10, g / 100));
            return new ProposeRes { ok = true, accepted = true, msg = $"{T.name} gratefully accepted your gift." };
        }
        if (type == "guarantee")
        {
            Treaties.addTreaty(state, "guarantee", from, to);
            Relations.remember(state, to, from, "defended_us", 0.5);
            History.chronicle(state, "treaty", $"{F.name} guaranteed the independence of {T.name}.", new[] { from, to }, 2);
            return new ProposeRes { ok = true, accepted = true, msg = $"You now guarantee {T.name}." };
        }
        if (T.isPlayer && !T.autoManage)
        {
            state.pending.Add(new PendingItem { id = state.nextId++, type = "proposal", kind = type, from = from, data = data, day = state.day });
            var nm = System.Text.RegularExpressions.Regex.Replace(actName(type), "^(Propose|Demand|Request|Invite to|Offer|Send) ", "").ToLowerInvariant();
            History.notify(state, $"{F.name} proposes: {nm}.", "diplomacy", "proposal");
            return new ProposeRes { ok = true, pending = true };
        }
        var ev = evaluateProposal(state, from, to, type, data);
        double reason = state.diffParams != null && state.diffParams.Has("diploReason") ? state.diffParams["diploReason"] : 0.8;
        double noise = rng != null ? (rng.Next() - 0.5) * 20 * (1 - reason) : 0;
        bool accept = ev.score + noise > 0;
        if (!accept) { Relations.remember(state, from, to, "rejected_proposal", 0.3); return new ProposeRes { ok = true, accepted = false, evaluation = ev, msg = $"{T.name} rejected the proposal." }; }
        applyProposal(state, from, to, type, data);
        return new ProposeRes { ok = true, accepted = true, evaluation = ev, msg = $"{T.name} accepted: {actName(type)}." };
    }
    public static void applyProposal(World state, int from, int to, string type, ProposalData data = null)
    {
        data ??= new ProposalData();
        var F = state.kingdoms[from]; var T = state.kingdoms[to];
        switch (type)
        {
            case "alliance": case "defensive_pact": case "nap": case "trade": case "military_access":
                Treaties.addTreaty(state, type, from, to); History.chronicle(state, "treaty", $"{F.name} and {T.name} signed a {TREATY_TYPES[type].name}.", new[] { from, to }, type == "alliance" ? 3 : 2); break;
            case "marriage": { var pair = marriageCandidates(state, from, to, data.rel); if (pair != null) Lifecycle.royalMarriage(state, from, to, pair.Value.Item1, pair.Value.Item2); break; }
            case "vassalize":
                F.prestige = Or(F.prestige, 0) - PRESTIGE["demandVassal"]; Treaties.addTreaty(state, "vassal", from, to, null, new TreatiesData { rate = 0.15, since = state.day });
                T.overlord = from;
                foreach (var t in state.treaties.Where(x => x.type == "alliance" && (x.a == to || x.b == to)).ToList()) Treaties.removeTreaty(state, t);
                Treaties.leaveFederation(state, to);
                History.chronicle(state, "vassal", $"{T.name} submitted as a vassal of {F.name}.", new[] { from, to }, 3);
                break;
            case "tribute":
                {
                    double g = data.gold is double dg && dg != 0 && !double.IsNaN(dg) ? dg : Round(Math.Max(20, Or(T.stats.prod?.Get("gold", 0) ?? 0, 50) * 4));
                    Treaties.addTreaty(state, "tribute", to, from, null, new TreatiesData { gold = g, years = 5 });
                    History.chronicle(state, "tribute", $"{T.name} agreed to pay tribute to {F.name}.", new[] { from, to }, 2);
                    break;
                }
            case "federation":
                {
                    var f = Treaties.federationOf(state, from);
                    if (f != null) { if (FedRules.canInvite(state, from, to).ok && FedRules.inviteVote(state, f, from, to).passed) { f.members.Add(to); History.chronicle(state, "federation", $"{T.name} joined the {f.name}.", new[] { to, from }, 2); } }
                    else if (FedRules.canFound(state, from, to).ok) Treaties.createFederation(state, from, to, data.name);
                    break;
                }
            case "coalition":
                {
                    int target = data.target.Value;
                    var co = Treaties.coalitionAgainst(state, target);
                    if (co == null)
                    {
                        co = new Coalition { id = state.nextId++, target = target, members = new List<int> { from }, formed = state.day, leader = from };
                        state.coalitions.Add(co);
                        History.chronicle(state, "coalition", $"A coalition formed against {state.kingdoms[target].name}, led by {F.name}.", new[] { from, target }, 3);
                    }
                    if (!co.members.Contains(to)) { co.members.Add(to); History.chronicle(state, "coalition", $"{T.name} joined the coalition against {state.kingdoms[target].name}.", new[] { to, target }, 2); }
                    break;
                }
            case "transfer":
                {
                    var p = state.provinces[data.pid.Value]; double g = data.gold ?? double.NaN;
                    Coin.crownTransfer(state, F, T, g); transferForGold(state, p, from);
                    History.chronicle(state, "transfer", $"{T.name} sold {p.name} to {F.name} for {(data.gold is double dd ? Str(dd) : "undefined")} gold.", new[] { from, to }, 2);
                    break;
                }
            case "peace": { var w = state.wars.FirstOrDefault(x => x.id == data.war); if (w != null) Wars.makePeace(state, w, data.terms); break; }
        }
    }
    static void transferForGold(World state, Province p, int to) { Wars.transferProvince(state, p, to, "treaty"); p.conqueredDay = state.day - 400; }

    /// <summary>Player answer to a pending proposal.</summary>
    public static Res answerPending(World state, int pendingId, bool accept, Rng rng = null)
    {
        int i = state.pending.FindIndex(p => p.id == pendingId); if (i < 0) return new Res { ok = false };
        var p = state.pending[i]; state.pending.RemoveAt(i);
        int me = state.playerId ?? -1;
        var data = p.data as ProposalData ?? new ProposalData();
        if (p.type == "proposal")
        {
            if (accept)
            {
                if (p.kind == "peace") { var w = state.wars.FirstOrDefault(x => x.id == data.war); if (w != null && w.active) Wars.makePeace(state, w, data.terms); }
                else if (p.kind.StartsWith("gp_")) GreatPowers.applyDemand(state, p.from.Value, me, p.kind, data);
                else applyProposal(state, p.from.Value, me, p.kind, data);
            }
            else if (p.kind.StartsWith("gp_")) GreatPowers.refuseDemand(state, p.from.Value, me, p.kind);
            else Relations.remember(state, p.from.Value, me, "rejected_proposal", 0.5);
            return Res.Ok();
        }
        if (p.type == "call_to_arms")
        {
            var w = state.wars.FirstOrDefault(x => x.id == p.war);
            if (w != null && w.active)
            {
                if (accept) { Wars.joinWar(state, w, me, p.side); Relations.remember(state, p.from.Value, me, "helped_in_war", 0.5); }
                else
                {
                    Relations.remember(state, p.from.Value, me, "refused_call");
                    var t = Treaties.findTreaty(state, "alliance", me, p.from.Value) ?? Treaties.findTreaty(state, "defensive_pact", me, p.from.Value);
                    if (t != null)
                    {
                        Treaties.removeTreaty(state, t);
                        Standing.addHonor(state, state.kingdoms[me], HONOR["refuseCall"], "refused a call to arms");
                        History.notify(state, $"Your pact with {state.kingdoms[p.from.Value].name} is void because you refused to help.", "warning");
                    }
                }
            }
            return Res.Ok();
        }
        return new Res { ok = false };
    }

    /// <summary>Player/AI: break a treaty voluntarily.</summary>
    public static Res cancelTreaty(World state, int kid, int treatyId)
    {
        var t = state.treaties.FirstOrDefault(x => x.id == treatyId); if (t == null || (t.a != kid && t.b != kid)) return Res.No("No such treaty.");
        if (t.type == "vassal" && t.b == kid) return Res.No("A vassal must fight for independence.");
        if (t.type == "trade" || t.type == "military_access") { Treaties.removeTreaty(state, t); return Res.Ok(); }
        if (t.type == "vassal" && t.a == kid) { Treaties.removeTreaty(state, t); state.kingdoms[t.b].overlord = null; return Res.Ok(); }
        Treaties.breakTreaty(state, t, kid, "by renouncing it"); return Res.Ok();
    }
}
