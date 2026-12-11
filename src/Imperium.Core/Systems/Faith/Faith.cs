namespace Imperium.Sim;

/// <summary>faith/faith.js: piety, clergy, conversion, holy sites, holy wars, excommunication, leagues, founded faiths.</summary>
public static partial class Faith
{
    static FAITH_T F => FAITH;
    /// <summary>FAITH_IDENTITY[religion] || state.customFaiths?.[religion]?.identity, as mods (modifiers.js).</summary>
    public static NumMap identityMods(World state, string religion)
    {
        var fid = FAITH_IDENTITY[religion]; if (fid != null) return fid.mods;
        return state.customFaiths?[religion]?.identity?.mods;
    }
    public static string faithName(World state, string f) => (f != null ? RELIGIONS[f]?.name : null) ?? (f != null ? state.customFaiths?[f]?.name : null) ?? f;
    public static string faithColor(World state, string f) => (f != null ? RELIGIONS[f]?.color : null) ?? (f != null ? state.customFaiths?[f]?.color : null) ?? "#999";
    public static double identityHolyWarCostMult(World state, string f)
    {
        var a = f != null ? FAITH_IDENTITY[f] : null; if (a != null) return Or(a.holyWarCostMult, 1);
        var b = f != null ? state.customFaiths?[f]?.identity : null; return b != null ? Or(b.holyWarCostMult, 1) : 1;
    }
    static double T(Province p) => p.buildings?["temple"] ?? 0;
    static List<Kingdom> alive(World state) => state.kingdoms.Where(k => k.alive).ToList();
    public static bool isExcommunicated(World state, Kingdom k) => k != null && k.excommunicated > state.day;
    public static bool inHolyWar(World state, int kid) => Wars.warsOf(state, kid).Any(w => w.holy);

    public static double clergyOf(Province p) => Math.Floor(Math.Min(p.pop * F.clergyShare, T(p) * F.clergyPerTempleLevel));
    public static List<(string, double)> pietyBreakdown(World state, Kingdom k)
    {
        var o = new List<(string, double)>(); void add(string l, double v) { if (Math.Abs(v) >= 0.5) o.Add((l, Round(v))); }
        double temples = 0, clergy = 0;
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.controller != k.id) continue; temples += T(p); clergy += Or(p.clergy, 0); }
        double @base = temples * F.pietyPerTempleLevel + clergy / 100 * F.pietyPer100Clergy;
        add("Temples", temples * F.pietyPerTempleLevel); add("Clergy", clergy / 100 * F.pietyPer100Clergy);
        double sites = 0; foreach (var s in state.holySites ?? new()) if (s.faith == k.religion && s.holder == k.id) sites += F.sitePiety;
        add("Holy sites", sites);
        if (k.government == "theocracy") add("Theocracy", @base * F.theocracyPiety);
        var r = state.chars[k.rulerId]; if (r != null && r.alive && r.traits.Contains("pious")) add("Pious ruler", @base * F.piousRulerPiety);
        if (inHolyWar(state, k.id)) add("Holy war", @base * F.holyWarPiety);
        if (k.tolerant) add("Tolerance", @base * F.tolerancePiety);
        double gross = 0; foreach (var (_, v) in o) gross += Math.Max(0, v);
        double over = Math.Max(0, k.piety - pietyCap(gross)); if (over > 0) add("Idle treasury of faith (above a year of income)", -over * F.pietyDecay);
        if (k.holyKnightUpkeep != 0) add("Holy Order upkeep", -k.holyKnightUpkeep);
        return o;
    }
    public static double pietyCap(double gross) => Math.Max(F.pietyCapMin, gross * F.pietyCapMonths);
    public static double pietyIncome(World state, Kingdom k) { double s = 0; foreach (var (_, v) in pietyBreakdown(state, k)) s += v; return s; }

    public static double conversionRate(World state, Province p, Kingdom k)
    {
        if (k == null || p.religion == k.religion || k.tolerant) return 0;
        return (F.convBase + T(p) * F.convPerTemple + (p.pop > 0 ? Or(p.clergy, 0) / p.pop * F.convClergy : 0)) * (1 + Or(k.mods?.Get("faithSpread", 0) ?? 0, 0));
    }
    public static bool pushFaith(World state, Province p, string f, double amount)
    {
        if (p.religion == f) { p.conv = 0; p.convTo = null; return false; }
        if (!string.IsNullOrEmpty(p.convTo) && p.convTo != f && p.conv > 0) { p.conv -= amount; if (p.conv > 0) return false; amount = -p.conv; p.conv = 0; }
        if (p.convTo != f) { p.convTo = f; p.conv = 0; }
        p.conv += amount;
        if (p.conv >= 1)
        {
            var old = p.religion; p.religion = f; p.conv = 0; p.convTo = null;
            var k = p.owner != null ? state.K(p.owner.Value) : null;
            History.chronicle(state, "faith", $"{p.name} has embraced the {faithName(state, f)} (was {faithName(state, old)}).", k != null ? new[] { k.id } : new int[0], 0);
            return true;
        }
        return false;
    }

    public static void faithMonthly(World state)
    { using var __prof = Imperium.Core.Prof.S("faithMonthly");
        foreach (var p in state.provinces)
        {
            p.clergy = clergyOf(p);
            var k = p.owner != null ? state.K(p.owner.Value) : null;
            double r = conversionRate(state, p, k);
            if (r > 0) pushFaith(state, p, k.religion, r / 12);
            else if (k == null || k.tolerant)
            {
                var press = new List<(string f, double v)>();
                foreach (var n in p.neighbors)
                {
                    var q = n.id >= 0 && n.id < state.provinces.Count ? state.provinces[n.id] : null; if (q == null || n.sea || q.religion == p.religion || T(q) == 0) continue;
                    int i = press.FindIndex(x => x.f == q.religion); double add = T(q) * F.convBorderPerTemple;
                    if (i < 0) press.Add((q.religion, add)); else press[i] = (q.religion, press[i].v + add);
                }
                if (press.Count > 0) { var best = press.OrderByDescending(x => x.v).First(); pushFaith(state, p, best.f, best.v / 12); }
            }
        }
        holySitesMonthly(state);
        var power = new Dictionary<int, double>(); double world = 0; foreach (var k in state.kingdoms) if (k.alive) world += (power[k.id] = Actions.militaryPower(state, k.id));
        foreach (var k in state.kingdoms)
        {
            if (!k.alive) continue;
            double hk = Armies.holyKnightsOf(state, k);
            k.holyOrder = holyOrderBonus(state, k, world > 0 ? power[k.id] / world : 0);
            k.holyKnightUpkeep = hk != 0 ? hk * (UNITS["holy_knight"].pietyUpkeep ?? 0) * (1 + k.holyOrder["att"]) : 0;
            double next = k.piety + pietyIncome(state, k);
            if (next < 0 && hk != 0) deserHolyKnights(state, k);
            k.piety = Math.Max(0, next);
            bool wasHoly = k._holyWar, nowHoly = inHolyWar(state, k.id);
            if (wasHoly != nowHoly) { k._holyWar = nowHoly; k.modsDirty = true; }
        }
        foreach (var k in Live(state.kingdoms)) if (k.alive && k.founding != null && !k.founding.done) foundingWarsCheck(state, k);
        if (state.leagues != null) foreach (var f in state.leagues.Keys())
        {
            var L = state.leagues[f]; L.members = L.members.Where(id => state.K(id)?.alive == true && state.kingdoms[id].religion == f).ToList(); if (L.members.Count == 0) state.leagues.Remove(f);
        }
    }

    public static NumMap holyOrderBonus(World state, Kingdom k, double myShare = 0)
    {
        var al = alive(state);
        var followers = al.Where(x => x.religion == k.religion && !isExcommunicated(state, x)).ToList();
        double share = 0;
        if (followers.Count > 0) { double tot = 0; foreach (var x in al) tot += Actions.militaryPower(state, x.id); double fs = 0; foreach (var x in followers) fs += Actions.militaryPower(state, x.id); share = tot > 0 ? fs / tot : myShare; }
        double att = Math.Min(0.2, 0.02 * followers.Count) + Math.Min(0.15, 0.01 * share * 100 / 2);
        return NumMap.Of(("att", Round(att * 1000) / 1000), ("morale", Math.Min(15, 5 * holySitesHeld(state, k))), ("followers", followers.Count), ("share", share));
    }
    static void deserHolyKnights(World state, Kingdom k)
    {
        double lost = 0;
        foreach (var a in state.armies.Values()) if (a.owner == k.id && a.units["holy_knight"] != 0) { double n = Math.Ceiling(a.units["holy_knight"] * 0.1); a.units["holy_knight"] -= n; lost += n; if (a.units["holy_knight"] == 0) a.units.Remove("holy_knight"); }
        foreach (var pid in k.provinces) { var g = state.provinces[pid].garrison; if (g["holy_knight"] != 0) { double n = Math.Ceiling(g["holy_knight"] * 0.1); g["holy_knight"] -= n; lost += n; if (g["holy_knight"] == 0) g.Remove("holy_knight"); } }
        if (lost != 0 && k.isPlayer) History.chronicle(state, "faith", $"Without piety to sustain them, {Str(lost)} Holy Order Knights left your service.", new[] { k.id }, 1);
    }

    public static void placeHolySites(World state, Rng rng, int perFaith = -1)
    {
        state.holySites = new List<HolySites>();
        foreach (var f in RELIGIONS.Keys())
        {
            var cands = state.provinces.Where(p => p.religion == f && !p.island).ToList();
            var picked = new List<Province>();
            for (int i = 0; i < (perFaith >= 0 ? perFaith : F.sitesPerFaith) && cands.Count > 0; i++)
            {
                Province best = null; double bd = -1;
                foreach (var p in rng.Shuffle(cands.ToList()).Take(40))
                {
                    if (picked.Contains(p)) continue;
                    double d = picked.Count > 0 ? picked.Min(q => Hypot(q.cx - p.cx, q.cy - p.cy)) : rng.Next();
                    if (d > bd) { bd = d; best = p; }
                }
                if (best != null) picked.Add(best);
            }
            foreach (var p in picked) { p.holySite = f; state.holySites.Add(new HolySites { pid = p.id, faith = f, holder = p.controller }); }
        }
    }
    public static void refreshHolySites(World state) { foreach (var s in state.holySites ?? new()) { var p = state.provinces[s.pid]; s.holder = p.owner != null && p.controller == p.owner ? p.owner : null; } }
    static void holySitesMonthly(World state)
    {
        foreach (var s in state.holySites ?? new())
        {
            var p = state.provinces[s.pid]; int? now = p.owner != null && p.controller == p.owner ? p.owner : null;
            if (now != s.holder)
            {
                var O = s.holder != null ? state.K(s.holder.Value) : null;
                if (O != null && O.alive && O.religion == s.faith) { O.stability = Math.Max(0, O.stability - F.siteLossStability); History.chronicle(state, "faith", $"{O.name} lost the holy site of {p.name}.", new[] { O.id }, 2); }
                s.holder = now;
            }
            var K = now != null ? state.K(now.Value) : null;
            if (K != null) K.prestige = K.prestige + (K.religion == s.faith ? F.sitePrestige : F.siteForeignPrestige);
        }
    }
    public static int holySitesHeld(World state, Kingdom k, string faith = null) { faith ??= k.religion; return (state.holySites ?? new()).Count(s => s.faith == faith && s.holder == k.id); }
    public static Kingdom headOfFaith(World state, string f)
    {
        Kingdom best = null; double bs = 0;
        foreach (var k in alive(state)) { if (k.religion != f || isExcommunicated(state, k)) continue; int h = holySitesHeld(state, k, f); double s = h * 100000 + k.piety; if (h != 0 && s > bs) { bs = s; best = k; } }
        return best;
    }

    // ---------------- actions
    static Res need(Kingdom k, double cost) => k.piety >= cost ? null : Res.No($"Needs {Str(cost)} piety (you have {Str(Math.Floor(k.piety))}).");
    public static Res canSendMissionaries(World state, Kingdom k, Province p)
    {
        if (p.religion == k.religion) return Res.No("Already of your faith.");
        if (p.owner != k.id && !p.neighbors.Any(n => state.provinces[n.id]?.owner == k.id)) return Res.No("Only your provinces or provinces bordering your realm.");
        if (p.owner == k.id && k.tolerant) return Res.No("Your realm is tolerant: no conversion at home.");
        return need(k, F.cost["missionary"]) ?? Res.Ok();
    }
    public static Res sendMissionaries(World state, Kingdom k, Province p)
    {
        var c = canSendMissionaries(state, k, p); if (!c.ok) return c;
        k.piety -= F.cost["missionary"];
        if (p.owner != null && p.owner != k.id) Relations.remember(state, p.owner.Value, k.id, "missionaries", 0.5);
        pushFaith(state, p, k.religion, F.missionaryProgress * (1 + Or(k.mods?.Get("faithSpread", 0) ?? 0, 0)));
        return Res.Ok();
    }
    public static double holyWarCost(World state, Kingdom k) => Round(F.cost["holyWar"] * identityHolyWarCostMult(state, k.religion));
    public static Res canHolyWar(World state, Kingdom k, int t)
    {
        var Tk = state.K(t); if (Tk == null || !Tk.alive) return Res.No("Invalid target.");
        if (Tk.religion == k.religion && !isExcommunicated(state, Tk)) return Res.No("Same faith (only an excommunicated realm of your faith can be fought in a holy war).");
        var c = Wars.canDeclareWar(state, k.id, t); if (!c.ok) return c;
        return need(k, holyWarCost(state, k)) ?? new Wars.WarRes { ok = true, breaks = c.breaks };
    }
    public static Res declareHolyWar(World state, Kingdom k, int t, string name = null)
    {
        var c = canHolyWar(state, k, t); if (!c.ok) return c;
        k.piety -= holyWarCost(state, k);
        var Tk = state.kingdoms[t];
        var r = Wars.declareWar(state, k.id, t, "conquest", new Wars.DeclareOpts { name = name ?? $"Holy War of {k.@short} on {Tk.@short}", cb = new WarsCb { type = "holy", provinces = (state.holySites ?? new()).Where(x => x.faith == k.religion && state.provinces[x.pid].owner == t).Select(x => x.pid).ToList() } });
        if (!r.ok) return r;
        var w = r.war; w.holy = true; w.faith = k.religion; w.targetFaith = Tk.religion; History.bump(state, "holywar." + k.religion, 1, k);
        k.prestige += 2;
        foreach (var K in alive(state))
        {
            if (K.id == k.id || K.id == t || w.att.Contains(K.id) || w.def.Contains(K.id)) continue;
            if (K.religion == k.religion && !isExcommunicated(state, K) && (inLeague(state, K.id, k.religion) && inLeague(state, k.id, k.religion) || Relations.opinion(state, K.id, k.id) > 20)) Wars.callToArms(state, w, K.id, "att", k.id);
            else if (K.religion == Tk.religion && Tk.religion != k.religion && inLeague(state, K.id, Tk.religion) && inLeague(state, t, Tk.religion)) Wars.callToArms(state, w, K.id, "def", t);
        }
        foreach (var kid in w.att.Concat(w.def).ToList()) state.kingdoms[kid].modsDirty = true;
        History.chronicle(state, "war", $"{k.name} proclaimed a holy war against {Tk.name} in the name of the {faithName(state, k.religion)}.", new[] { k.id, t }, 3, NumMap.Of(("war", (double)w.id)));
        return new Wars.WarRes { ok = true, war = w };
    }
    public static Res canExcommunicate(World state, Kingdom k, int t)
    {
        var Tk = state.K(t);
        if (Tk == null || !Tk.alive || Tk.id == k.id) return Res.No("Invalid target.");
        if (headOfFaith(state, k.religion)?.id != k.id) return Res.No("Only the head of the faith (the realm holding most of its holy sites) can excommunicate.");
        if (Tk.religion != k.religion) return Res.No("They are not of your faith.");
        if (isExcommunicated(state, Tk)) return Res.No("Already excommunicated.");
        return need(k, F.cost["excommunicate"]) ?? Res.Ok();
    }
    public static Res excommunicate(World state, Kingdom k, int t)
    {
        var c = canExcommunicate(state, k, t); if (!c.ok) return c;
        var Tk = state.kingdoms[t];
        k.piety -= F.cost["excommunicate"]; Tk.excommunicated = state.day + F.excommunicationDays;
        Tk.stability = Math.Max(0, Tk.stability - F.excommunicationStability); Tk.modsDirty = true; Houses.legitimacyEvent(state, Tk, LEGIT["excommunicated"], "excommunicated");
        if (state.leagues?[k.religion] != null) state.leagues[k.religion].members = state.leagues[k.religion].members.Where(x => x != t).ToList();
        Relations.remember(state, t, k.id, "excommunicated");
        History.chronicle(state, "faith", $"{k.name} excommunicated {Tk.name} from the {faithName(state, k.religion)} for five years.", new[] { k.id, t }, 3);
        return Res.Ok();
    }
    public static Res setTolerance(World state, Kingdom k, bool on) { k.tolerant = on; k.modsDirty = true; return Res.Ok(); }
    public static bool inLeague(World state, int kid, string f) => f != null && state.leagues?[f]?.members.Contains(kid) == true;
    public static Res canFoundLeague(World state, Kingdom k)
    {
        if (state.leagues?[k.religion] != null) return Res.No("Your faith already has a league: join it instead.");
        if (isExcommunicated(state, k)) return Res.No("You are excommunicated.");
        return need(k, F.cost["league"]) ?? Res.Ok();
    }
    public static Res foundLeague(World state, Kingdom k)
    {
        var c = canFoundLeague(state, k); if (!c.ok) return c;
        k.piety -= F.cost["league"]; (state.leagues ??= new OMap<League>())[k.religion] = new League { leader = k.id, members = new() { k.id }, since = state.day };
        History.chronicle(state, "faith", $"{k.name} founded the League of the {faithName(state, k.religion)}.", new[] { k.id }, 2);
        return Res.Ok();
    }
    public static Res canJoinLeague(World state, Kingdom k)
    {
        var L = state.leagues?[k.religion]; if (L == null) return Res.No("Your faith has no league yet.");
        if (L.members.Contains(k.id)) return Res.No("Already a member.");
        if (isExcommunicated(state, k)) return Res.No("You are excommunicated.");
        if (Relations.opinion(state, L.leader, k.id) < -20) return Res.No("The league leader will not have you.");
        return Res.Ok();
    }
    public static Res joinLeague(World state, Kingdom k) { var c = canJoinLeague(state, k); if (!c.ok) return c; state.leagues[k.religion].members.Add(k.id); return Res.Ok(); }
    public static Res leaveLeague(World state, Kingdom k) { leaveLeagueOf(state, k, k.religion); return Res.Ok(); }

    public static Res canFoundFaith(World state, Kingdom k)
    {
        if (state.customFaiths?[k.religion] != null) return Res.No("Your realm already follows a founded faith.");
        if (k.founding != null && !k.founding.done) return Res.No("Your founding wars are still being fought.");
        if (!k.provinces.Any(pid => T(state.provinces[pid]) >= FOUNDING.templeLevel)) return Res.No($"Needs a Temple at level {Str(FOUNDING.templeLevel)}.");
        return need(k, FOUNDING.cost) ?? Res.Ok();
    }
    public sealed class FoundRes : Res { public string faith; public int wars; }
    public static Res foundFaith(World state, Kingdom k, string name, string color, List<string> tenets)
    {
        var c = canFoundFaith(state, k); if (!c.ok) return c;
        tenets = (tenets ?? new()).Distinct().Where(t => TENETS[t] != null).ToList();
        if (tenets.Count != FOUNDING.tenetCount) return Res.No($"Choose exactly {Str(FOUNDING.tenetCount)} tenets.");
        name = (name ?? "").Trim(); if (name.Length > 40) name = name.Substring(0, 40); if (name == "") return Res.No("Name your faith.");
        if (RELIGIONS.Values().Any(r => r.name == name) || (state.customFaiths?.Values() ?? new()).Any(f => f.name == name)) return Res.No("That name is taken.");
        k.piety -= FOUNDING.cost;
        string id = "faith_" + state.nextId++, old = k.religion;
        var mods = new NumMap(); foreach (var t in tenets) foreach (var m in TENETS[t].mods) mods[m.Key] = mods[m.Key] + m.Value;
        (state.customFaiths ??= new OMap<CustomFaith>())[id] = new CustomFaith
        {
            name = name, color = System.Text.RegularExpressions.Regex.IsMatch(color ?? "", "^#[0-9a-fA-F]{6}$") ? color : "#b07ad8", tenets = tenets, founder = k.id, day = state.day, from = old,
            identity = new FaithIdentity { mods = mods, holyWarCostMult = 1, desc = string.Join(" ", tenets.Select(t => $"{TENETS[t].name}: {TENETS[t].desc}")) },
        };
        k.religion = id; k.modsDirty = true; k.excommunicated = 0;
        leaveLeagueOf(state, k, old);
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.religion == old) { p.religion = id; p.conv = 0; p.convTo = null; } }
        var cap = state.provinces[k.capital]; if (cap != null) { cap.holySite ??= id; state.holySites.Add(new HolySites { pid = cap.id, faith = id, holder = k.id }); }
        History.chronicle(state, "faith", $"{k.name} broke with the {faithName(state, old)} and founded a new faith: the {name}.", new[] { k.id }, 3);
        var wars = new List<int>();
        var faiths = new List<string>(); foreach (var x in alive(state)) if (!faiths.Contains(x.religion)) faiths.Add(x.religion); faiths.Remove(id);
        foreach (var f in faiths)
        {
            var strongest = alive(state).Where(x => x.religion == f && x.id != k.id && Wars.canDeclareWar(state, x.id, k.id).ok).OrderByDescending(x => Actions.militaryPower(state, x.id)).FirstOrDefault();
            if (strongest == null) continue;
            var r = Wars.declareWar(state, strongest.id, k.id, "conquest", new Wars.DeclareOpts { name = $"War against the {name}", cb = new WarsCb { type = "holy", provinces = new() } });
            if (r.ok) { r.war.holy = true; r.war.faith = f; r.war.targetFaith = id; r.war.founding = k.id; r.war.aiGoal = new IdMap<string> { [strongest.id] = "faith" }; strongest.prestige += 2; wars.Add(r.war.id); strongest.modsDirty = true; }
        }
        k.founding = new Founding { faith = id, old = old, day = state.day, wars = wars, done = false, piety0 = k.piety };
        if (wars.Count == 0) foundingWarsCheck(state, k);
        return new FoundRes { ok = true, faith = id, wars = wars.Count };
    }
    static void leaveLeagueOf(World state, Kingdom k, string f)
    {
        var L = f != null ? state.leagues?[f] : null;
        if (L != null) { L.members = L.members.Where(x => x != k.id).ToList(); if (L.leader == k.id) L.leader = L.members.Count > 0 ? L.members[0] : -1; if (L.members.Count == 0) state.leagues.Remove(f); }
    }
    public static void foundingWarsCheck(World state, Kingdom k)
    {
        var fd = k.founding; if (fd == null || fd.done) return;
        var ws = fd.wars.Select(id => state.wars.FirstOrDefault(w => w.id == id)).Where(w => w != null).ToList();
        bool lost = ws.Any(w => !w.active && w.result != null && ((w.result.winner == "att" && w.def.Contains(k.id)) || (w.result.winner == "def" && w.att.Contains(k.id))) && w.result.terms?.type != "white");
        if (lost)
        {
            fd.done = true; fd.outcome = "lost";
            var f = state.customFaiths?[fd.faith];
            foreach (var p in state.provinces) if (p.religion == fd.faith && p.owner == k.id) { p.religion = fd.old; p.conv = 0; p.convTo = null; }
            k.religion = fd.old; k.piety = Math.Floor(k.piety * (1 - FOUNDING.lossPietyShare)); k.modsDirty = true;
            History.chronicle(state, "faith", $"Defeated, {k.name} abandoned the {f?.name ?? "new faith"} and returned to the {faithName(state, fd.old)}.", new[] { k.id }, 3);
            return;
        }
        if (ws.All(w => !w.active))
        {
            fd.done = true; fd.outcome = "won";
            k.modifiers = (k.modifiers ?? new()).Where(m => m.id != "faith_founded").ToList();
            k.modifiers.Add(new KingdomsModifiers { id = "faith_founded", name = $"The {faithName(state, fd.faith)} stands", mods = FOUNDING.win.Clone(), until = state.day + FOUNDING.winDays });
            k.legitimacy = Math.Min(100, k.legitimacy + FOUNDING.winLegitimacy); k.deterUntil = state.day + FOUNDING.deterDays; k.modsDirty = true;
            if (ws.Count > 0) History.chronicle(state, "faith", $"{k.name} defended the {faithName(state, fd.faith)} against all comers.", new[] { k.id }, 3);
        }
    }
}
