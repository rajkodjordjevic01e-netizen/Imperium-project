namespace Imperium.Sim;

/// <summary>
/// 2.1 Confederation (Rajko): a peaceful union of two realms of the same culture. The stronger realm proposes; the weaker
/// must accept. Not possible when the weaker has more than 60% of the proposer's power. The AI never confederates, on either
/// side, when the joined realm would go bankrupt (a monthly loss that empties the joined treasury within 24 months).
/// 2.1.1 (Rajko): no alliance or marriage needed; 75 opinion both ways is enough to try.
/// The absorbed realm's land, armies, fleets, treasury, vassals and court come over; its dynasty becomes a noble house.
/// The player is never absorbed.
/// </summary>
public static class Confederation
{
    public const double MAX_POWER_SHARE = 0.6, OPINION = 75, SCORE_BASE = 60, COOLDOWN_YEARS = 10, ACCEPT_AT = 15, BANKRUPT_MONTHS = 24, GRACE_DAYS = 90;
    public const double HOUSE_LOYALTY = 80, LEGITIMACY = 5, PRESTIGE = 10, NEIGHBOUR_TRUST = -10 / 0.6;

    static double tieSince(World s, int a, int b)
    {
        double best = double.PositiveInfinity;
        foreach (var t in s.treaties) if ((t.type == "alliance" || t.type == "marriage") && ((t.a == a && t.b == b) || (t.a == b && t.b == a))) best = Math.Min(best, t.start);
        return best;
    }
    public static double power(World s, int kid) => Math.Max(0.01, Standing.powerScore(s, kid));
    public static Res canPropose(World s, Kingdom k, Kingdom t)
    {
        if (k == null || t == null || !k.alive || !t.alive || k.id == t.id) return Res.No("No such realm.");
        if (t.isPlayer) return Res.No("Your realm is never absorbed.");
        if (k.tribal || t.tribal) return Res.No("Tribes do not confederate.");
        if (k.culture != t.culture) return Res.No("Only a realm of your own culture can join you.");
        if (t.overlord != null && t.overlord != k.id) return Res.No("It is another realm's vassal.");
        if (k.overlord != null) return Res.No("You are a vassal yourself.");
        if (Wars.atWar(s, k.id) || Wars.atWar(s, t.id)) return Res.No("Neither realm may be at war.");
        if (power(s, t.id) > MAX_POWER_SHARE * power(s, k.id)) return Res.No($"It has more than {Str(MAX_POWER_SHARE * 100)}% of your power.");
        foreach (var x in new[] { k, t }) if (x.lastConfederation is double d && s.day - d < COOLDOWN_YEARS * DAYS_PER_YEAR) return Res.No($"{x.name} confederated less than {Str(COOLDOWN_YEARS)} years ago.");
        if (Relations.opinion(s, k.id, t.id) < OPINION || Relations.opinion(s, t.id, k.id) < OPINION) return Res.No($"Needs opinion {Str(OPINION)}+ both ways.");
        return Res.Ok();
    }
    /// <summary>True when the joined realm would lose money every month and empty its treasury within 24 months.</summary>
    public static bool wouldBankrupt(World s, Kingdom a, Kingdom b)
    {
        double net = Ai.income(a) + Ai.income(b) - Ai.upkeepMonth(a) - Ai.upkeepMonth(b) - (a.stats?.fleetUpkeep ?? 0) - (b.stats?.fleetUpkeep ?? 0);
        double gold = Math.Max(0, a.res["gold"]) + Math.Max(0, b.res["gold"]);
        return net < 0 && gold + net * BANKRUPT_MONTHS < 0;
    }
    /// <summary>The weaker realm's answer: opinion - 60, +10 no adult heir, +10 when the proposer has 3x its power, +10 allied
    /// 10+ years, -20 if it is a Great Power, -15 if its ruler is ambitious or a Conqueror. Accepts at 15 or more.</summary>
    public static double acceptScore(World s, Kingdom k, Kingdom t)
    {
        double sc = Relations.opinion(s, t.id, k.id) - SCORE_BASE; // 2.1.1: 75 opinion is enough to try (Rajko); 75 - 60 = the 15 needed
        var h = Chars.findHeir(s, t)?.heir; if (h == null || !Chars.isAdult(s, h)) sc += 10;
        if (power(s, k.id) >= 3 * power(s, t.id)) sc += 10;
        if (s.day - tieSince(s, k.id, t.id) >= 10 * DAYS_PER_YEAR) sc += 10;
        if (Standing.isGreatPower(s, t.id)) sc -= 20;
        var r = s.chars[t.rulerId];
        if (t.personality == "conqueror" || r?.traits?.Contains("ambitious") == true) sc -= 15;
        return sc;
    }
    public static bool aiAccepts(World s, Kingdom k, Kingdom t) => acceptScore(s, k, t) >= ACCEPT_AT && !wouldBankrupt(s, k, t);
    /// <summary>The player proposes; the AI answers at once.</summary>
    public static Res propose(World s, Kingdom k, Kingdom t)
    {
        var r = canPropose(s, k, t); if (!r.ok) return r;
        if (!aiAccepts(s, k, t)) return Res.No($"{t.name} declines (score {Str(Math.Round(acceptScore(s, k, t)))} of {Str(ACCEPT_AT)} needed{(wouldBankrupt(s, k, t) ? "; the union would bankrupt it" : "")}).");
        absorb(s, k, t);
        return Res.Ok($"{t.name} joins your realm.");
    }

    public static void absorb(World s, Kingdom N, Kingdom K)
    {
        string kname = K.name;
        var P = s.provinces; int oldCap = K.capital;
        // treasury and stores
        Coin.crownTransfer(s, K, N, Math.Max(0, K.res["gold"]));
        foreach (var r in new[] { "food", "wood", "stone", "iron" }) { N.res[r] = N.res[r] + Math.Max(0, K.res[r]); K.res[r] = 0; }
        N.piety = N.piety + Math.Max(0, K.piety);
        // vassals pass to the new overlord
        foreach (var t in s.treaties) if (t.type == "vassal" && t.a == K.id && t.b != N.id) { t.a = N.id; s.kingdoms[t.b].overlord = N.id; }
        s.treaties = s.treaties.Where(t => !(t.type == "vassal" && t.a == N.id && t.b == K.id)).ToList();
        // armies and fleets (the federation army stays with the federation)
        foreach (var a in s.armies.ValuesFast()) if (a.owner == K.id && a.fed == null) { a.owner = N.id; a.task = null; }
        if (s.fleets != null) foreach (var f in s.fleets.ValuesFast()) if (f.owner == K.id) { f.owner = N.id; f.task = null; }
        N.confederationGraceUntil = s.day + GRACE_DAYS;
        // court: the dynasty becomes a noble house; other houses and courtiers move over
        var ruler = s.chars[K.rulerId];
        foreach (var h in s.houses?.Values() ?? Enumerable.Empty<House>()) if (h.kingdomId == K.id) h.kingdomId = N.id;
        foreach (var c in s.chars.ValuesFast()) if (c.alive && c.kingdomId == K.id) { c.kingdomId = N.id; c.post = null; }
        if (ruler != null && ruler.alive)
        {
            var h = Houses.createHouse(s, new Rng("confed:" + s.seed + ":" + K.id + ":" + s.day), N, ruler);
            h.loyalty = HOUSE_LOYALTY;
            foreach (var c in s.chars.ValuesFast()) if (c.alive && c.dynasty == K.dynasty && c.house == null && c.kingdomId == N.id) c.house = h.id;
        }
        // land: capital-only buildings of the old capital become Town Hall levels of equal value (max 10)
        var cap = P[oldCap];
        double tl = 0; foreach (var b in new[] { "palace", "academy", "embassy", "spy_guild" }) { tl += cap.buildings.Get(b, 0); cap.buildings.Remove(b); }
        if (tl > 0) cap.buildings["town_hall"] = Math.Min(10, cap.buildings.Get("town_hall", 0) + tl);
        foreach (var pid in K.provinces.ToList())
        {
            var p = P[pid];
            Wars.transferProvince(s, p, N.id, "confederation");
            p.conqueredDay = s.day; p.coreOf = new List<int> { N.id };
        }
        if (K.alive) Wars.eliminate(s, K, N.id);
        N.legitimacy = Math.Min(100, N.legitimacy + LEGITIMACY); N.prestige += PRESTIGE;
        N.lastConfederation = s.day; K.lastConfederation = s.day;
        // realms that bordered either: a bigger neighbour
        var border = new HashSet<int>();
        foreach (var pid in N.provinces) foreach (var n in P[pid].neighbors) if (P[n.id].owner is int o && o != N.id) border.Add(o);
        foreach (var o in border) Relations.adjust(s, o, N.id, trust: NEIGHBOUR_TRUST);
        N.modsDirty = true;
        History.chronicle(s, "treaty", $"{kname} joined {N.name} in a confederation.", new[] { N.id }, 3);
        History.bump(s, "confederations", 1, N);
    }

    /// <summary>AI: a realm proposes to a same-culture partner it already meets every condition with (never the player).</summary>
    public static void aiMonthly(World s, Rng rng)
    {
        foreach (var k in s.kingdoms)
        {
            if (!k.alive || k.isPlayer || k.id < 0 || k.tribal) continue;
            foreach (var t in s.kingdoms)
            {
                if (!t.alive || t.id == k.id || t.isPlayer || t.culture != k.culture) continue;
                if (!canPropose(s, k, t).ok) continue;
                if (wouldBankrupt(s, k, t)) continue;
                if (!aiAccepts(s, k, t)) continue;
                absorb(s, k, t); Usage.aiUse(s, k, "confederate");
                break;
            }
            if (k.alive && s.genVersion >= 4) court(s, k, rng);
        }
    }
    public const double COURT_MIN_OPINION = 30;
    /// <summary>2.2.4 AI awareness: a realm courts the same-culture partner that meets every condition except opinion. It sends a
    /// monthly gift (raising the partner's opinion of it) and warms to the partner itself, until both sides reach 75. Skips
    /// partners that would refuse anyway (Great Powers, conquerors, ambitious rulers) and unions that would go bankrupt.</summary>
    public static void court(World s, Kingdom k, Rng rng)
    {
        if (k.isPlayer || k.tribal || k.overlord != null || Wars.atWar(s, k.id)) return;
        if (k.lastConfederation is double d0 && s.day - d0 < COOLDOWN_YEARS * DAYS_PER_YEAR) return;
        double inc = Math.Max(0, Ai.income(k));
        double g = Math.Clamp(inc, 500, 3000);
        if (k.res["gold"] < g * 4) return;
        Kingdom best = null; double bestOp = double.NegativeInfinity;
        foreach (var t in s.kingdoms)
        {
            if (!t.alive || t.id == k.id || t.isPlayer || t.tribal || t.culture != k.culture) continue;
            if (t.overlord != null && t.overlord != k.id) continue;
            if (Wars.atWar(s, t.id) || Standing.isGreatPower(s, t.id) || t.personality == "conqueror") continue;
            if (t.lastConfederation is double d1 && s.day - d1 < COOLDOWN_YEARS * DAYS_PER_YEAR) continue;
            if (power(s, t.id) > MAX_POWER_SHARE * power(s, k.id)) continue;
            if (s.chars[t.rulerId]?.traits?.Contains("ambitious") == true) continue;
            double op = Relations.opinion(s, t.id, k.id);
            if (op < COURT_MIN_OPINION) continue;
            if (op >= OPINION && Relations.opinion(s, k.id, t.id) >= OPINION) continue; // already there: aiMonthly decides
            if (wouldBankrupt(s, k, t)) continue;
            if (op > bestOp) { bestOp = op; best = t; }
        }
        if (best == null) return;
        if (bestOp < OPINION)
        {
            var r = Actions.propose(s, k.id, best.id, "gift", new ProposalData { gold = Math.Round(g) }, rng);
            if (!r.ok) return;
        }
        Relations.adjust(s, k.id, best.id, trust: 8); // the suitor warms to the realm it courts
        Usage.aiUse(s, k, "confed_court"); History.bump(s, "confed.court", 1, k);
    }
}
public sealed partial class Kingdom
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public double? lastConfederation;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public double? confederationGraceUntil;
}
