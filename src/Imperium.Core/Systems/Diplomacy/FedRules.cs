namespace Imperium.Sim;

/// <summary>diplomacy/federation.js (class named FedRules: Federation is the state type). 1.4.7 federation rework:
/// founding, member cap, dues and arrears, 11-level vault, withdrawals and loans by vote, federation wars, rival federations.</summary>
public static partial class FedRules
{
    public static double fedLevel(Federation f) => Or(f?.vault?.level ?? 0, 0);
    public static bool hasMilestone(Federation f, double lvl) => fedLevel(f) >= lvl;
    public static Federation fedOfKid(World state, int kid) => Treaties.federationOf(state, kid);
    static int living(World state) { int n = 0; foreach (var k in state.kingdoms) if (k.alive && k.id >= 0) n++; return n; }
    public static double fedMaxMembers(World state) => Clamp(Round(living(state) / FED.membersPerRealms), FED.membersMin, FED.membersMax);
    public static double monthlyIncome(Kingdom K) => Math.Max(0, Or(K.stats?.prod?.Get("gold", 0) ?? 0, 0) * 30);
    static double sumMap(IdMap<double> m) { double s = 0; if (m != null) foreach (var kv in m) s += kv.Value; return s; }

    public static Federation ensureFed(Federation f)
    {
        f.cohesion ??= FEDERATION.cohesionStart;
        f.vault ??= new Vault { level = 0, gold = 0, deposits = new IdMap<double>() };
        f.contrib ??= new IdMap<double>();
        f.arrears ??= new IdMap<double>();
        f.withdrawn ??= new IdMap<double>();
        f.lastAsk ??= new IdMap<double>();
        f.loans ??= new List<FedLoan>();
        f.votes ??= new List<FedVote>();
        return f;
    }

    // ---------------------------------------------------------------- council
    public sealed class VoteRes { public double share; public bool passed; public IdMap<bool> by; }
    public static VoteRes fedVote(World state, Federation f, string what, Func<int, bool> want)
    {
        ensureFed(f);
        double yes = 0, tot = 0; var by = new IdMap<bool>();
        double depTot = Or(sumMap(f.vault?.deposits), 1);
        foreach (var m in f.members)
        {
            double w = Standing.powerScore(state, m) + 0.5 * (Or(f.vault?.voluntary?[m] ?? 0, 0) / depTot) * f.members.Count;
            bool v = want(m); by[m] = v; tot += w; if (v) yes += w;
        }
        double share = tot != 0 ? yes / tot : 0; bool passed = share > 0.5;
        f.votes.Add(new FedVote { day = state.day, what = what, share = Round(share * 100), passed = passed, by = by });
        if (f.votes.Count > 10) f.votes.RemoveRange(0, f.votes.Count - 10);
        return new VoteRes { share = share, passed = passed, by = by };
    }

    // ---------------------------------------------------------------- founding and joining
    public static Res canFound(World state, int a, int b)
    {
        var A = state.K(a); var B = state.K(b);
        if (A?.alive != true || B?.alive != true || a == b || b < 0) return Res.No("Invalid realm.");
        if (Treaties.federationOf(state, a) != null) return Res.No("You already belong to a federation.");
        if (Treaties.federationOf(state, b) != null) return Res.No("They already belong to a federation.");
        if (Rivals.areRivals(state, a, b)) return Res.No("You cannot sign a treaty with a rival.");
        bool allied = state.treaties.Any(t => t.type == "alliance" && ((t.a == a && t.b == b) || (t.a == b && t.b == a)));
        if (!allied && (Relations.opinion(state, a, b) < FED.foundOpinion || Relations.opinion(state, b, a) < FED.foundOpinion)) return Res.No($"Allied, or opinion of +{Str(FED.foundOpinion)} both ways, is needed.");
        return Res.Ok();
    }
    public static Res canInvite(World state, int by, int kid)
    {
        var f = Treaties.federationOf(state, by); if (f == null) return Res.No("Not in a federation.");
        var K = state.K(kid); if (K?.alive != true || kid < 0) return Res.No("Invalid realm.");
        if (f.members.Contains(kid)) return Res.No("Already a member.");
        if (Treaties.federationOf(state, kid) != null) return Res.No("They already belong to a federation.");
        double cap = fedMaxMembers(state); if (f.members.Count >= cap) return Res.No($"The federation is full ({f.members.Count}/{Str(cap)}).");
        foreach (var r in f.members) if (Rivals.areRivals(state, r, kid)) return Res.No($"{shortName(K)} is the rival of {shortName(state.kingdoms[r])}.");
        return Res.Ok();
    }
    static string shortName(Kingdom k) => string.IsNullOrEmpty(k.@short) ? k.name : k.@short;
    public static VoteRes inviteVote(World state, Federation f, int by, int kid) => fedVote(state, f, $"admit {state.kingdoms[kid].name}", m => m == by || Relations.opinion(state, m, kid) > 0);

    // ---------------------------------------------------------------- money
    public static double vaultCapOf(Federation f) => fedLevel(f) != 0 ? FED.capacity[(int)fedLevel(f) - 1] : FED.capacity0;
    public static double fedArmyCapOf(Federation f) => FEDERATION.armyBase + FEDERATION.armyPerVault * fedLevel(f);
    static void dues(World state, Federation f)
    {
        foreach (var m in f.members)
        {
            var K = state.kingdoms[m]; double inc = monthlyIncome(K);
            double room() => Math.Max(0, vaultCapOf(f) - f.vault.gold);
            double owe = Or(f.arrears[m], 0);
            if (owe > 0) { double g = Js.Min(owe, Math.Max(0, K.res["gold"]), room()); if (g > 0) { pay(state, f, K, g, false); owe -= g; } f.arrears[m] = owe > 0.5 ? owe : 0; }
            if (room() <= 0) continue;
            double due = Math.Min(inc * FED.dues, room());
            double paid = Math.Min(due, Math.Max(0, K.res["gold"]));
            if (paid > 0) pay(state, f, K, paid, false);
            if (due - paid > 0.5) f.arrears[m] = Or(f.arrears[m], 0) + (due - paid);
            double vol = Js.Min(inc * Clamp(Or(f.contrib[m], 0), 0, FED.voluntaryMax), room(), Math.Max(0, K.res["gold"]));
            if (vol > 0 && !(f.arrears[m] > 0)) pay(state, f, K, vol, true);
        }
    }
    static void pay(World state, Federation f, Kingdom K, double g, bool voluntary)
    {
        Coin.book(state, K, -g); f.vault.gold += g; f.vault.deposits[K.id] = Or(f.vault.deposits[K.id], 0) + g;
        if (voluntary) { f.vault.voluntary ??= new IdMap<double>(); f.vault.voluntary[K.id] = Or(f.vault.voluntary[K.id], 0) + g; }
    }
    public static bool inArrears(Federation f, int kid) => Or(f.arrears?[kid] ?? 0, 0) > 0.5;
    public static Res setContribution(World state, Kingdom k, double share)
    {
        var f = Treaties.federationOf(state, k.id); if (f == null) return Res.No("Not in a federation.");
        ensureFed(f); f.contrib[k.id] = Clamp(Round(share * 100) / 100, 0, FED.voluntaryMax);
        return Res.Ok();
    }

    // ---------------------------------------------------------------- vault levels
    public sealed class RaiseRes : Res { public double cost; public double level; }
    public static RaiseRes canRaiseVault(World state, Kingdom k)
    {
        var f = Treaties.federationOf(state, k.id); if (f == null) return new RaiseRes { reason = "Not in a federation." };
        ensureFed(f); double L = fedLevel(f); if (L >= FED.levels) return new RaiseRes { reason = "The vault is at its highest level." };
        if (f.vault.gold < FED.cost[(int)L]) return new RaiseRes { reason = $"The vault needs {Str(FED.cost[(int)L])} gold (holds {Str(Round(f.vault.gold))})." };
        return new RaiseRes { ok = true, cost = FED.cost[(int)L], level = L + 1 };
    }
    public static Res proposeVaultLevel(World state, Kingdom k)
    {
        var c = canRaiseVault(state, k); if (!c.ok) return c;
        var f = Treaties.federationOf(state, k.id);
        bool full = f.vault.gold >= vaultCapOf(f) * FED.aiLevelAt;
        var v = fedVote(state, f, $"raise the vault to level {Str(c.level)}", m => m == k.id || full || Relations.opinion(state, m, k.id) > 20);
        if (!v.passed) return Res.No($"The council voted it down ({Str(Round(v.share * 100))}% in favour).");
        f.vault.gold -= c.cost; Coin.toPeople(state, state.kingdoms[f.leader], c.cost); f.vault.level = c.level;
        History.chronicle(state, "federation", $"The {f.name} raised its vault to level {Str(c.level)}: {FED.milestones[(int)c.level - 1]}.", f.members, 2);
        return Res.Ok($"The vault is now level {Str(c.level)}.");
    }

    // ---------------------------------------------------------------- withdrawals
    public static double withdrawLimit(World state, Federation f, int kid)
    {
        double strongest = 1e-9; foreach (var m in f.members) strongest = Math.Max(strongest, Standing.powerScore(state, m));
        return Math.Floor(f.vault.gold * FED.withdrawShare * Math.Min(1, Standing.powerScore(state, kid) / strongest));
    }
    public static Res canWithdraw(World state, Kingdom k, double amount)
    {
        var f = Treaties.federationOf(state, k.id); if (f == null) return Res.No("Not in a federation.");
        ensureFed(f);
        if (inArrears(f, k.id)) return Res.No("You are in arrears: pay what you owe first.");
        double since = state.day - (f.lastAsk.TryGetValue(k.id, out var la) ? la : -1e9); if (since < FED.withdrawCooldown) return Res.No($"You may ask again in {Str(FED.withdrawCooldown - since)} days.");
        double lim = withdrawLimit(state, f, k.id);
        if (!(amount > 0)) return Res.No("Ask for some gold.");
        if (amount > lim) return Res.No($"At most {Str(lim)} gold.");
        return Res.Ok();
    }
    static bool withdrawYes(World state, Federation f, int m, int asker, double amount) => m == asker || (Relations.opinion(state, m, asker) > 0 && Or(f.vault.deposits[asker], 0) - Or(f.withdrawn[asker], 0) >= amount);
    public static Res requestWithdrawal(World state, Kingdom k, double amount)
    {
        var c = canWithdraw(state, k, amount); if (!c.ok) return c;
        var f = Treaties.federationOf(state, k.id);
        f.lastAsk[k.id] = state.day;
        if (amount > f.vault.gold * FED.bigShare) f.cohesion = Clamp(f.cohesion.Value + FED.bigCohesion, 0, 100);
        var v = fedVote(state, f, $"{k.name} withdraws {Str(Round(amount))} gold", m => withdrawYes(state, f, m, k.id, amount));
        if (!v.passed)
        {
            foreach (var m in f.members) if (m != k.id && !v.by[m]) Relations.remember(state, k.id, m, "vault_refused");
            return Res.No($"The council refused ({Str(Round(v.share * 100))}% in favour).");
        }
        f.vault.gold -= amount; Coin.book(state, k, amount); f.withdrawn[k.id] = Or(f.withdrawn[k.id], 0) + amount;
        if (state.stats != null) { var st = state.stats.fed ??= new NumMap(); st["withdrawals"] = Or(st["withdrawals"], 0) + 1; st["withdrawn"] = Or(st["withdrawn"], 0) + amount; }
        History.chronicle(state, "federation", $"The {f.name} paid {Str(Round(amount))} gold from its vault to {k.name}.", new[] { k.id }, 1);
        return Res.Ok($"The council agreed: {Str(Round(amount))} gold.");
    }

    // ---------------------------------------------------------------- loans (vault level 6)
    public static Res canBorrow(World state, Kingdom k, double amount)
    {
        var f = Treaties.federationOf(state, k.id); if (f == null) return Res.No("Not in a federation.");
        ensureFed(f);
        if (!hasMilestone(f, FED.at["loans"])) return Res.No($"Loans need vault level {Str(FED.at["loans"])}.");
        if (inArrears(f, k.id)) return Res.No("You are in arrears.");
        if (f.loans.Any(l => l.kid == k.id)) return Res.No("You already have a loan.");
        double max = Math.Floor(f.vault.gold * FED.loanShare);
        if (!(amount > 0) || amount > max) return Res.No($"Up to {Str(max)} gold.");
        return Res.Ok();
    }
    public static Res takeLoan(World state, Kingdom k, double amount)
    {
        var c = canBorrow(state, k, amount); if (!c.ok) return c;
        var f = Treaties.federationOf(state, k.id);
        double total = amount * (1 + FED.loanRate * FED.loanMonths / 12);
        f.loans.Add(new FedLoan { kid = k.id, principal = amount, monthly = total / FED.loanMonths, left = FED.loanMonths, day = state.day });
        f.vault.gold -= amount; Coin.book(state, k, amount);
        if (state.stats != null) { var st = state.stats.fed ??= new NumMap(); st["loans"] = Or(st["loans"], 0) + 1; }
        History.chronicle(state, "federation", $"{k.name} borrowed {Str(Round(amount))} gold from the vault of the {f.name}.", new[] { k.id }, 1);
        return Res.Ok($"Borrowed {Str(Round(amount))} gold, {Str(Round(total / FED.loanMonths))} a month for {Str(FED.loanMonths)} months.");
    }
    static void loansMonthly(World state, Federation f)
    {
        foreach (var l in f.loans)
        {
            var K = state.K(l.kid); if (K?.alive != true || !f.members.Contains(l.kid)) { l.left = 0; continue; }
            double g = Math.Min(l.monthly, Math.Max(0, K.res["gold"]));
            if (g > 0) { Coin.book(state, K, -g); f.vault.gold += g; }
            if (l.monthly - g > 0.5) f.arrears[l.kid] = Or(f.arrears[l.kid], 0) + (l.monthly - g);
            l.left--;
        }
        f.loans = f.loans.Where(l => l.left > 0).ToList();
    }

    // ---------------------------------------------------------------- embezzlement
    public sealed class EmbRes : Res { public double caught; }
    public static EmbRes canEmbezzle(World state, Kingdom k)
    {
        var f = Treaties.federationOf(state, k.id); if (f == null || f.leader != k.id) return new EmbRes { reason = "Only the president can reach the vault." };
        if (!(f.vault.gold > 1000)) return new EmbRes { reason = "The vault is nearly empty." };
        double last = f.lastEmbezzle != null && f.lastEmbezzle.TryGetValue(k.id, out var le) ? le : -1e9;
        if (state.day - last < DAYS_PER_YEAR) return new EmbRes { reason = "Once a year at most." };
        return new EmbRes { ok = true, caught = hasMilestone(f, FED.at["exposed"]) ? 1 : FED.embezzleCatch };
    }
    public static Res embezzle(World state, Kingdom k, Rng rng)
    {
        var c = canEmbezzle(state, k); if (!c.ok) return c;
        var f = Treaties.federationOf(state, k.id);
        double share = FEDERATION.embezzle[0] + rng.Next() * (FEDERATION.embezzle[1] - FEDERATION.embezzle[0]);
        double g = Round(f.vault.gold * share);
        f.vault.gold -= g; Coin.book(state, k, g); (f.lastEmbezzle ??= new IdMap<double>())[k.id] = state.day;
        if (rng.Next() < c.caught)
        {
            f.cohesion = Clamp(f.cohesion.Value + FEDERATION.embezzleCohesion, 0, 100);
            Standing.addHonor(state, k, FED.embezzleHonour, "caught embezzling from the federation vault");
            f.disgraced = new FedTerm { kid = k.id, until = state.day + 5 * DAYS_PER_YEAR }; if (f.elected?.kid == k.id) f.elected = null;
            foreach (var m in f.members) if (m != k.id) Relations.remember(state, m, k.id, "broke_treaty", 0.5);
            History.chronicle(state, "federation", $"{k.name} was caught embezzling {Str(g)} gold from the vault of the {f.name} and lost the presidency.", f.members, 3);
            return Res.Ok($"You took {Str(g)} gold, and were caught.");
        }
        return Res.Ok($"You took {Str(g)} gold unseen.");
    }

    // ---------------------------------------------------------------- federation wars
    public static List<int> fedWarTargets(World state, Federation f, string kind, int target)
    {
        if (kind == "coalition") { var co = state.coalitions.FirstOrDefault(c => c.target == target); return co != null ? co.members.Where(m => !f.members.Contains(m)).ToList() : new List<int>(); }
        if (kind == "federation") { var g = Treaties.federationOf(state, target); return g != null && g != f ? g.members.ToList() : new List<int>(); }
        return new List<int> { target };
    }
    public sealed class FedWarCheck : Res { public List<int> targets; }
    public static FedWarCheck canFedWar(World state, Kingdom k, string kind, int target)
    {
        var f = Treaties.federationOf(state, k.id); if (f == null) return new FedWarCheck { reason = "Not in a federation." };
        var ts = fedWarTargets(state, f, kind, target);
        if (ts.Count == 0) return new FedWarCheck { reason = kind == "federation" ? "They are not in another federation." : kind == "coalition" ? "No such coalition." : "Invalid target." };
        if (ts.Any(t => f.members.Contains(t))) return new FedWarCheck { reason = "A federation never fights its own members." };
        var al = Treaties.alliesOf(state, k.id);
        if (ts.Any(t => al.Contains(t) && !f.members.Contains(t))) return new FedWarCheck { reason = "One of them is your ally." };
        if (Wars.warsOf(state, k.id).Any(w => ts.Any(t => w.att.Contains(t) || w.def.Contains(t)))) return new FedWarCheck { reason = "Already at war with them." };
        return new FedWarCheck { ok = true, targets = ts };
    }
    public sealed class FedWarOpts { public string goal; public string name; }
    public static Wars.WarRes proposeFedWar(World state, Kingdom k, string kind, int target, FedWarOpts opts = null)
    {
        opts ??= new FedWarOpts();
        var c = canFedWar(state, k, kind, target); if (!c.ok) return new Wars.WarRes { ok = false, reason = c.reason };
        var f = Treaties.federationOf(state, k.id);
        int lead = kind == "realm" ? target : kind == "coalition" ? c.targets[0] : (Treaties.federationOf(state, target)?.leader ?? target);
        var v = fedVote(state, f, $"war on {state.kingdoms[lead].name}{(kind == "realm" ? "" : kind == "coalition" ? " and its coalition" : " and its federation")}",
            m => m == k.id || (Relations.opinion(state, m, lead) < 0 && !Treaties.alliesOf(state, m).Any(a => c.targets.Contains(a) && !f.members.Contains(a))));
        if (!v.passed) return new Wars.WarRes { ok = false, reason = $"The council voted it down ({Str(Round(v.share * 100))}% in favour)." };
        var r = Wars.declareWar(state, k.id, lead, opts.goal ?? "conquest", new Wars.DeclareOpts { name = opts.name ?? $"{f.name} War" });
        if (!r.ok) return r;
        r.war.fed = f.id;
        foreach (var m in f.members) if (m != k.id && !r.war.att.Contains(m) && !r.war.def.Contains(m)) Wars.joinWar(state, r.war, m, "att");
        foreach (var t in c.targets) if (t != lead && !r.war.att.Contains(t) && !r.war.def.Contains(t)) Wars.joinWar(state, r.war, t, "def");
        if (state.stats != null) { var st = state.stats.fed ??= new NumMap(); st["wars"] = Or(st["wars"], 0) + 1; st["wars_" + kind] = Or(st["wars_" + kind], 0) + 1; }
        return r;
    }
    public static void commonDefence(World state, War w, int defender)
    {
        var f = Treaties.federationOf(state, defender); if (f == null || !hasMilestone(f, FED.at["commonDefence"])) return;
        foreach (var m in f.members) if (m != defender && !w.att.Contains(m) && !w.def.Contains(m)) Wars.joinWar(state, w, m, "def", true);
    }

    // ---------------------------------------------------------------- rival federations
    sealed class RivalCache { public (int, int, double) sig; public Dictionary<int, int> of = new(); }
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<World, RivalCache> rivalCache = new();
    public static bool inRivalFeds(World state, int a, int b)
    {
        rivalCache.TryGetValue(state, out var c);
        double h = 7; foreach (var f in state.federations) h = h * 31 + f.members.Count;
        var sig = (state.day, state.federations.Count, h); // JS compared the string `${day}|${count}|${h}`; same equality
        if (c == null || c.sig != sig)
        {
            c = new RivalCache { sig = sig };
            foreach (var f in state.federations) foreach (var m in f.members) c.of[m] = f.id;
            rivalCache.AddOrUpdate(state, c);
        }
        return c.of.TryGetValue(a, out var fa) && c.of.TryGetValue(b, out var fb) && fa != fb;
    }

    // ---------------------------------------------------------------- monthly
    public static void fedMonthly(World state, Federation f)
    {
        ensureFed(f);
        dues(state, f);
        loansMonthly(state, f);
        int owing = f.members.Count(m => inArrears(f, m));
        if (owing != 0) f.cohesion = Clamp(f.cohesion.Value - owing * FED.arrearsCohesion, 0, 100);
        if (hasMilestone(f, FED.at["warFund"]))
            foreach (var m in f.members)
            {
                if (!Wars.warsOf(state, m).Any(w => w.fed == f.id)) continue;
                var K = state.kingdoms[m]; double g = Math.Min(f.vault.gold, Or(K.stats?.armyUpkeep?.Get("gold", 0) ?? 0, 0) * 30 * FED.warFund);
                if (g > 0) { f.vault.gold -= g; Coin.book(state, K, g); }
            }
        if (hasMilestone(f, FED.at["cohesionFloor"])) f.cohesion = Math.Max(f.cohesion.Value, FED.cohesionFloor);
        if (state.stats != null) { var st = state.stats.fed ??= new NumMap(); st["maxLevel"] = Math.Max(Or(st["maxLevel"], 0), fedLevel(f)); st["maxMembers"] = Math.Max(Or(st["maxMembers"], 0), f.members.Count); }
    }

    // ---------------------------------------------------------------- AI
    public static void fedAiMonthly(World state, Federation f)
    {
        foreach (var m in f.members)
        {
            var K = state.kingdoms[m]; if (!aiControlled(K) || K.mind == null) continue;
            double want = K.mind.plan?.type == "prepare" && K.res["gold"] > monthlyIncome(K) * 6 ? 0.05 : 0;
            f.contrib[m] = want;
            if (canRaiseVault(state, K).ok && f.vault.gold >= vaultCapOf(f) * FED.aiLevelAt) proposeVaultLevel(state, K);
            double need = Js.Max(0, -K.res["gold"], Or(K.mind.warChest, 0) - K.res["gold"]);
            if (need > 0 && !inArrears(f, m))
            {
                double lim = withdrawLimit(state, f, m), net = Or(f.vault.deposits[m], 0) - Or(f.withdrawn[m], 0);
                double ask = Math.Floor(Js.Min(need, lim, Math.Max(0, net)));
                if (ask >= 500 && canWithdraw(state, K, ask).ok) requestWithdrawal(state, K, ask);
                else if (K.res["gold"] < 0 && canBorrow(state, K, Math.Min(-K.res["gold"], Math.Floor(f.vault.gold * FED.loanShare))).ok) takeLoan(state, K, Math.Min(-K.res["gold"], Math.Floor(f.vault.gold * FED.loanShare)));
            }
        }
    }
}
