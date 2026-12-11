namespace Imperium.Sim;

/// <summary>dynasty/lifecycle.js: monthly aging, deaths, births, marriages, loyalty, succession, regencies.</summary>
public static partial class Lifecycle
{
    public static void lifecycleMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("lifecycleMonthly");
        foreach (var K in state.kingdoms)
        {
            double yrs = K.alive && K.government != null ? GOVERNMENTS[K.government]?.electionYears ?? 0 : 0;
            if (yrs == 0 || state.day - K.lastSuccession < yrs * DAYS_PER_YEAR) continue;
            var old = state.chars[K.rulerId];
            var h = Chars.findHeir(state, K, K.rulerId);
            if (h.heir == null) { K.lastSuccession = state.day; continue; }
            K.lastElectionShare = h.share;
            if (old != null) old.post = null;
            setRuler(state, K, h.heir, "elected"); K.regent = null;
            if (K.lastElectionShare != null) K.legitimacy = Round(K.lastElectionShare.Value * 100);
            History.chronicle(state, "succession", $"{K.name} held its election. {h.heir.name} replaces {(old != null ? old.name : "the old leader")} at the head of the Commonwealth.", new[] { K.id }, 2);
        }
        var chars = state.chars.Values();
        foreach (var c in chars)
        {
            if (!c.alive) continue;
            var K = c.kingdomId != null ? state.K(c.kingdomId) : null;
            if (rng.Chance(Chars.deathChance(state, c, K?.mods.Get("mortality", 0) ?? 0) / 12)) { killChar(state, c, "natural causes", rng); continue; }
            if (K == null || !K.alive) continue;
            if (c.gender == "f" && c.spouse != null && state.chars[c.spouse.Value]?.alive == true)
            {
                double a = Chars.age(state, c);
                if (a >= ADULT_AGE && a <= 44 && c.children.Count < 6 && rng.Chance(0.3 / 12 * (a > 38 ? 0.4 : 1)))
                {
                    var father = state.chars[c.spouse.Value];
                    bool royalLine = father.dynasty == K.dynasty || c.dynasty == K.dynasty;
                    var g = rng.Chance(0.5) ? "m" : "f";
                    var kid = Chars.createChar(state, rng, new Chars.CharOpts
                    {
                        culture = K.culture, gender = g, dynasty = father.dynasty == K.dynasty || !royalLine ? father.dynasty : c.dynasty,
                        kingdomId = father.kingdomId ?? c.kingdomId, born = state.day, father = father.id, mother = c.id, noble = father.noble && c.noble,
                    });
                    {
                        string hh = !string.IsNullOrEmpty(father.house) && kid.dynasty == father.dynasty ? father.house : !string.IsNullOrEmpty(c.house) && kid.dynasty == c.dynasty ? c.house : null;
                        if (hh != null) { kid.house = hh; kid.spec = !string.IsNullOrEmpty(father.spec) ? father.spec : c.spec; kid.noble = true; }
                    }
                    if (K.rulerId == father.id || K.rulerId == c.id) History.chronicle(state, "birth", $"A child, {kid.name}, was born to {state.chars[K.rulerId].name} of {K.name}.", new[] { K.id }, 1);
                }
            }
            var ruler = state.chars[K.rulerId];
            if (c.id != K.rulerId)
            {
                double target = 55 + (c.post != null ? 10 : 0) + (ruler?.traits.Contains("charismatic") == true ? 8 : 0) - (ruler?.traits.Contains("cruel") == true ? 6 : 0) + (K.legitimacy - 60) * 0.3 + (c.dynasty == K.dynasty ? 15 : 0) - (K.government == "commonwealth" && c.noble ? 8 : 0);
                foreach (var t in c.traits) if (t == "loyal") target += 25; else if (t == "ambitious") target -= 15; else if (t == "greedy") target -= 8;
                c.loyalty = Clamp(c.loyalty + (target - c.loyalty) * 0.05, 0, 100);
            }
            if (c.gender == "f" && c.post != null && c.post.type != "ruler")
            {
                string office = c.post.type == "governor" ? "governor" : c.post.type == "general" || c.post.type == "admiral" ? "command" : null;
                if (office != null && !Chars.canHold(state, c, office, K.culture, office == "governor" && Chars.availableForPost(state, K).Any(x => x.gender != "f"))) releasePost(state, c);
            }
            if (c.post?.type == "governor")
            {
                double before = Chars.charLevel(c.xp["gov"]);
                c.xp["gov"] += 30;
                if (Chars.charLevel(c.xp["gov"]) > before)
                {
                    var s = rng.Pick(SKILL_PICK);
                    c.skills[s] = Math.Min(25, c.skills[s] + 1);
                }
            }
        }
        foreach (var K in state.kingdoms)
        {
            if (!K.alive) continue;
            if (K.regent != null)
            {
                var r = state.chars[K.rulerId];
                if (r != null && Chars.isAdult(state, r))
                {
                    K.regent = null;
                    History.chronicle(state, "regency", $"{r.name} came of age and took personal rule of {K.name}.", new[] { K.id }, 2);
                }
                else if (state.chars[K.regent.Value]?.alive != true) K.regent = pickRegent(state, K);
            }
            if (rng.Chance(0.25)) arrangeCourtMarriage(state, K, rng);
            foreach (var c in Chars.courtOf(state, K))
            {
                if (c.id == K.rulerId || !Chars.isAdult(state, c) || c.loyalty > 20 || !string.IsNullOrEmpty(c.house)) continue;
                if (rng.Chance(0.02 * (1 + (50 - K.stability) / 50)))
                {
                    state.events.queued ??= new List<QueuedEvent>();
                    state.events.queued.Add(new QueuedEvent { kid = K.id, type = "conspiracy", @char = c.id });
                    break;
                }
            }
        }
    }
    static readonly List<string> SKILL_PICK = new() { "admin", "admin", "diplomacy", "intrigue" };
    static int? pickRegent(World state, Kingdom K)
    {
        var ruler = state.chars[K.rulerId];
        if (ruler != null)
            foreach (var id in new[] { ruler.mother, ruler.father })
            {
                var c = id != null ? state.chars[id.Value] : null;
                if (c?.alive == true && c.kingdomId == K.id && Chars.isAdult(state, c)) return c.id;
            }
        var court = Chars.courtOf(state, K).Where(c => Chars.isAdult(state, c) && c.id != K.rulerId)
            .OrderByDescending(c => c.skills["admin"] + c.loyalty / 10).ThenBy(c => c.id).ToList();
        return court.Count > 0 ? court[0].id : null;
    }
    static void arrangeCourtMarriage(World state, Kingdom K, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("arrangeCourtMarriage");
        string playerDyn = K.isPlayer && !K.autoManage ? K.dynasty : null;
        List<Character> single(Kingdom k) => Chars.courtOf(state, k).Where(c => c.spouse == null && Chars.isAdult(state, c) && Chars.age(state, c) < 45 && c.captive == null && c.dynasty != playerDyn && !(c.post?.type == "ruler" && k.isPlayer && !k.autoManage)).ToList();
        var here = single(K);
        var men = here.Where(c => c.gender != "f").OrderByDescending(c => c.dynasty == K.dynasty ? 1 : 0).ThenBy(c => c.born).ToList();
        foreach (var m in men.Take(2).ToList())
        {
            bool fits(Character x) => x.gender == "f" && x.dynasty != m.dynasty && x.spouse == null && Math.Abs(x.born - m.born) < 12 * DAYS_PER_YEAR;
            var w = here.FirstOrDefault(fits);
            if (w == null)
            {
                foreach (var nid in NewGame.neighborsOf(state, K))
                {
                    var N = state.K(nid); if (N?.alive != true || N.id == K.id) continue;
                    w = single(N).FirstOrDefault(x => fits(x) && x.dynasty != N.dynasty); if (w != null) break;
                }
            }
            if (w == null || !rng.Chance(0.35)) continue;
            Chars.marry(state, m, w); w.kingdomId = m.kingdomId;
            if (!string.IsNullOrEmpty(m.house)) { w.house = m.house; w.spec = m.spec; }
            int ix = here.IndexOf(w); if (ix >= 0) here.RemoveAt(ix); else if (here.Count > 0) here.RemoveAt(here.Count - 1);
            bool notable = m.id == K.rulerId || Chars.findHeir(state, K).heir?.id == m.id || (!string.IsNullOrEmpty(m.house) && state.houses?[m.house]?.headId == m.id);
            if (notable) History.chronicle(state, "marriage", $"{m.name} of {m.dynasty} married {w.name} of {w.dynasty}.", new[] { K.id }, 1);
        }
    }
    public static void royalMarriage(World state, int a, int b, Character ca, Character cb)
    {
        var A = state.kingdoms[a]; var B = state.kingdoms[b];
        Chars.marry(state, ca, cb);
        var heirA = Chars.findHeir(state, A).heir; Chars.findHeir(state, B);
        bool aStays = ca.id == A.rulerId || ca.id == heirA?.id;
        var mover = aStays ? cb : ca; int dest = aStays ? a : b;
        if (mover.post != null) mover.post = null;
        mover.kingdomId = dest;
        Treaties.addTreaty(state, "marriage", a, b, null, new TreatiesData { chars = new List<double> { ca.id, cb.id } });
        Relations.remember(state, a, b, "royal_marriage"); Relations.remember(state, b, a, "royal_marriage");
        foreach (var pid in A.provinces.Concat(B.provinces).ToList()) { var p = state.provinces[pid]; p.happiness = Math.Min(120, p.happiness + 3); }
        History.chronicle(state, "royal_marriage", $"{ca.name} of {A.name} wed {cb.name} of {B.name}, binding the two houses.", new[] { a, b }, 3);
    }
    static void releasePost(World state, Character c)
    { using var __prof = Imperium.Core.Prof.S("releasePost");
        if (c.post?.type == "governor" && c.post.pid is int pp) { var p = state.provinces[pp]; if (p?.governor == c.id) p.governor = null; }
        if (c.post?.type == "general" && c.post.army is int ai) { var a = state.armies[ai]; if (a?.general == c.id) a.general = null; }
        if (c.post?.type == "admiral" && c.post.fleet is int fi) { var f = state.fleets?[fi]; if (f?.admiral == c.id) f.admiral = null; }
        c.post = null;
    }
    public static void killChar(World state, Character c, string cause, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("killChar");
        if (c.alive && state.stats?.counts != null) state.stats.counts["char_died"] = Or(state.stats.counts["char_died"], 0) + 1;
        DeathNotice.onDeath(state, c, cause, c.post);
        c.alive = false; c.died = state.day; c.deathCause = cause;
        var K = c.kingdomId != null ? state.K(c.kingdomId) : null;
        if (c.post?.type == "governor" && c.post.pid is int pp) { var p = state.provinces[pp]; if (p != null && p.governor == c.id) { p.governor = null; p.happiness = Math.Max(0, p.happiness - 5); } }
        if (c.post?.type == "general" && c.post.army is int ai) { var a = state.armies[ai]; if (a != null && a.general == c.id) a.general = null; }
        c.post = c.post?.type == "ruler" ? c.post : null;
        if (K != null && K.alive && K.rulerId == c.id) succession(state, K, c, rng);
        else if (K != null && K.regent == c.id) K.regent = pickRegent(state, K);
    }
    public static void processDeathQueue(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("processDeathQueue");
        if (state.deathQueue == null || state.deathQueue.Count == 0) return;
        foreach (var id in Live(state.deathQueue))
        {
            var c = state.chars[id];
            if (c != null && state.stats?.counts != null) state.stats.counts["char_died"] = Or(state.stats.counts["char_died"], 0) + 1;
            var K = c != null && c.kingdomId != null ? state.K(c.kingdomId) : null;
            if (K?.alive == true && K.rulerId == c.id) { DeathNotice.onDeath(state, c, c.deathCause, c.post); succession(state, K, c, rng); }
            else if (c != null) killChar(state, c, !string.IsNullOrEmpty(c.deathCause) ? c.deathCause : "battle", rng);
        }
        state.deathQueue = new List<int>();
    }

    static readonly Dictionary<string, double> CLAIM_LEGIT = new() { ["direct"] = 0, ["elected"] = 0, ["tanist"] = -5, ["seniority"] = -3, ["grandchild"] = -5, ["sibling"] = -10, ["consort"] = -15, ["distant"] = -20, ["usurper"] = -35, ["none"] = -40 };
    static double claimLegit(string c) => c != null && CLAIM_LEGIT.TryGetValue(c, out var v) ? v : -20;
    public static void succession(World state, Kingdom K, Character dead, Rng rng)
    {
        if (dead != null) dead.post = null;
        var fh = Chars.findHeir(state, K, dead?.id); var heir = fh.heir; var claim = fh.claim; var share = fh.share;
        string deadName = dead != null ? dead.name : "The ruler";
        if (heir == null || claim == "usurper")
        {
            var kin = new List<Character>();
            if (dead != null)
            {
                var ids = new List<int>(dead.children); foreach (var id in dead.children) ids.AddRange(state.chars[id]?.children ?? new List<int>());
                foreach (var id in ids) { var x = state.chars[id]; if (x?.alive == true) kin.Add(x); }
            }
            Kingdom foreign = null;
            foreach (var c in kin) { var f = state.kingdoms.FirstOrDefault(k => k.alive && k.id != K.id && k.rulerId == c.id); if (f != null) { foreign = f; break; } }
            if (foreign != null)
            {
                History.chronicle(state, "inheritance", $"{deadName} of {K.name} died without an heir at home. By right of blood, {foreign.name} inherits the realm.", new[] { K.id, foreign.id }, 3);
                foreach (var pid in K.provinces.ToList()) Wars.transferProvince(state, state.provinces[pid], foreign.id, "inheritance");
                return;
            }
        }
        if (heir == null)
        {
            var n = Chars.findLeader(state, K);
            var nn = n ?? Chars.createNoble(state, rng, K);
            nn.loyalty = 50; nn.kingdomId = K.id;
            setRuler(state, K, nn, "usurper");
            History.chronicle(state, "succession", $"{deadName} of {K.name} died with no heir. {nn.name} of {nn.dynasty} seized the throne.", new[] { K.id }, 3);
            K.dynasty = nn.dynasty;
            return;
        }
        var oldDyn = K.dynasty;
        setRuler(state, K, heir, claim);
        if (claim == "elected" && share != null) K.legitimacy = K.government == "commonwealth" ? Round(share.Value * 100) : Math.Max(0, K.legitimacy - (share < 0.5 ? 10 : 0));
        if (heir.dynasty != oldDyn) K.dynasty = heir.dynasty;
        bool minor = !Chars.isAdult(state, heir);
        if (minor) K.regent = pickRegent(state, K);
        History.chronicle(state, "succession", $"{deadName} of {K.name} died. {heir.name} ({claim}) succeeded{(minor ? ", under a regency" : "")}.", new[] { K.id }, 3);
        var court = Chars.courtOf(state, K).Where(c => c.id != heir.id && Chars.isAdult(state, c)).ToList();
        var rivals = court.Where(c => Kin.isRivalOf(state, c, heir) || (dead != null && (c.father == dead.id || c.mother == dead.id)) || (c.dynasty == oldDyn && c.loyalty < 45) || (c.traits.Contains("ambitious") && c.loyalty < 35)).ToList();
        if (dead != null) foreach (var c in court) if ((c.father == dead.id || c.mother == dead.id) && !(heir.father == dead.id || heir.mother == dead.id) && Kin.rivalOf(state, c) == null) Kin.setRival(state, c, heir, "passed over for the throne");
        bool weak = claimLegit(claim) <= -10 || minor;
        if (rivals.Count > 0 && K.provinces.Count >= 3)
        {
            var rival = rivals.OrderBy(a => a.loyalty).First();
            double p = Clamp((weak ? 0.35 : 0.08) + (50 - K.stability) / 150 + (rival.traits.Contains("ambitious") ? 0.15 : 0) + (Kin.isRivalOf(state, rival, heir) ? 0.2 : 0) - rival.loyalty / 200, 0, 0.8);
            if (rng.Chance(p)) Rebellion.spawnRebellion(state, K, "succession", rng, new Rebellion.SpawnOpts { leader = rival });
            else if (weak) K.stability = Math.Max(0, K.stability - 8);
        }
        foreach (var t in state.treaties.ToList()) if (t.type == "marriage" && (t.a == K.id || t.b == K.id)) { int o = t.a == K.id ? t.b : t.a; Relations.remember(state, K.id, o, "supported_succession", 0.5); }
        if (!K.isPlayer) History.activity(state, K.id, $"New ruler {heir.name} takes the throne.", $"Succession ({claim}).");
    }
    public static void setRuler(World state, Kingdom K, Character c, string claim)
    { using var __prof = Imperium.Core.Prof.S("setRuler");
        if (c.post != null && c.post.type == "governor" && c.post.pid is int pp) { var p = state.provinces[pp]; if (p != null) p.governor = null; }
        if (c.post != null && c.post.type == "general" && c.post.army is int ai) { var a = state.armies[ai]; if (a != null) a.general = null; }
        c.kingdomId = K.id; c.post = new Post { type = "ruler" }; K.rulerId = c.id;
        K.legitimacy = Clamp(70 + claimLegit(claim), 0, 100);
        K.stability = Clamp(K.stability - 5 + claimLegit(claim) / 3, 0, 100);
        K.lastSuccession = state.day;
    }
}
