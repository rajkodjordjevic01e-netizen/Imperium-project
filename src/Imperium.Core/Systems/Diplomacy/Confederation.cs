namespace Imperium.Sim;

/// <summary>
/// 2.1 Confederation (Rajko): a peaceful union of two realms of the same culture. The stronger realm proposes; the weaker
/// must accept. Not possible when the weaker has more than 60% of the proposer's power. The AI never confederates, on either
/// side, when the joined realm would go bankrupt (a monthly loss that empties the joined treasury within 24 months).
/// The absorbed realm's land, armies, fleets, treasury, vassals and court come over; its dynasty becomes a noble house.
/// The player is never absorbed.
/// </summary>
public static class Confederation
{
    public const double MAX_POWER_SHARE = 0.6, OPINION = 90, TIE_YEARS = 5, COOLDOWN_YEARS = 10, ACCEPT_AT = 15, BANKRUPT_MONTHS = 24, GRACE_DAYS = 90;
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
        double since = tieSince(s, k.id, t.id);
        if (!(s.day - since >= TIE_YEARS * DAYS_PER_YEAR)) return Res.No($"Needs an alliance or a royal marriage of at least {Str(TIE_YEARS)} years.");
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
    /// <summary>The weaker realm's answer: opinion - 80, +10 no adult heir, +10 when the proposer has 3x its power, +10 allied
    /// 10+ years, -20 if it is a Great Power, -15 if its ruler is ambitious or a Conqueror. Accepts at 15 or more.</summary>
    public static double acceptScore(World s, Kingdom k, Kingdom t)
    {
        double sc = Relations.opinion(s, t.id, k.id) - 80;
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
        }
    }
}
public sealed partial class Kingdom
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public double? lastConfederation;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public double? confederationGraceUntil;
}
