using System.Runtime.CompilerServices;
namespace Imperium.Sim;

/// <summary>
/// 2.2 Influence scale on city states (Rajko 2026-12-11). With two protectors, a scale from -100 (seat A) through 0 to +100
/// (seat B) shows whom the city leans to. Each protector keeps an envoy there (20 gold a month) and pushes the scale with
/// the envoy, gifts, trade and shared faith or culture group; the scale drifts back to 0 when nobody acts.
/// Tiers for the leader: 25 slightly biased (+10% trade), 50 openly (+20%, the loser -10 opinion), 75 loyal (+30%, the
/// loser's armies may not pass, the loser may declare "Remove foreign influence"), 100 completely loyal (the loser loses
/// trade, passage and its envoy). Exclusive spy actions: bribe nobility, slander opposition, assassinate envoys; a third
/// party may only assassinate envoys, and a successful kill ends that protector's protection and opens its seat.
/// </summary>
public static class Influence
{
    public const double ENVOY = 2, GIFT_CAP = 5, TRADE = 1, KIN = 0.5, DRIFT = 1, DEFEND = 15, REFUSE = -20, ENVOY_UPKEEP = 20;
    public const double T1 = 25, T2 = 50, T3 = 75, T4 = 100, LOSER_OPINION = -10;
    public const double RFI_WIN_SCALE = 25, RFI_LOOT = 0.15, RFI_REPARATIONS = 0.25, RFI_YEARS = 5, RFI_COOLDOWN_YEARS = 10;
    public const double BAN_YEARS = 10, ACTION_COOLDOWN = 182, SPY_BONUS_MAX = 0.20, ENVOY_BAN_DAYS = 365, EFFECT_DAYS = 182;
    public const string RFI_CB = "remove_influence";
    static string K(int kid) => kid.ToString();
    public static bool on(World s) => s != null && s.genVersion >= 4;

    [ModuleInitializer]
    internal static void RegisterCb()
    {
        if (!CB.ContainsKey(RFI_CB)) CB[RFI_CB] = new CB_T { name = "Remove foreign influence", threat = 0.5, honor = 0, rel = 0, terms = new() { "tribute", "humiliate" }, desc = "The losing protector of a city state fights the other protector and the city. No land changes hands." };
    }

    // ---------------------------------------------------------------- the scale
    /// <summary>Seats follow the protector list: seat A = first protector, seat B = second. When a seat changes hands the scale resets.</summary>
    static void seats(CityState c)
    {
        int? a = c.protectors.Count > 0 ? c.protectors[0] : null, b = c.protectors.Count > 1 ? c.protectors[1] : null;
        if (a != c.seatA || b != c.seatB) { c.seatA = a; c.seatB = b; c.scale = 0; }
    }
    public static bool contested(CityState c) => c?.seatA != null && c.seatB != null;
    public static int? leader(CityState c) => !contested(c) || c.scale == 0 ? null : c.scale < 0 ? c.seatA : c.seatB;
    public static int? loser(CityState c) => !contested(c) || c.scale == 0 ? null : c.scale < 0 ? c.seatB : c.seatA;
    public static double lead(CityState c) => Math.Abs(c?.scale ?? 0);
    /// <summary>The lean toward kid: positive if the city favours it.</summary>
    public static double leanTo(CityState c, int kid) => !contested(c) ? 0 : kid == c.seatA ? -c.scale : kid == c.seatB ? c.scale : 0;
    public static void push(World s, CityState c, int kid, double pts)
    {
        if (!contested(c) || c.lockUntil > s.day || pts == 0) return;
        if (c.frozen.Get(K(kid), 0) > s.day && pts > 0) return;
        if (kid == c.seatA) c.scale -= pts; else if (kid == c.seatB) c.scale += pts; else return;
        c.scale = Math.Round(Clamp(c.scale, -T4, T4) * 100) / 100;
    }
    public static string tierName(double lead) => lead >= T4 ? "completely loyal" : lead >= T3 ? "loyal" : lead >= T2 ? "openly biased" : lead >= T1 ? "slightly biased" : "neutral";
    public static double tradeBonus(CityState c, int kid) { if (leader(c) != kid) return 0; double l = lead(c); return l >= T3 ? 0.30 : l >= T2 ? 0.20 : l >= T1 ? 0.10 : 0; }
    public static double opinionMod(CityState c, int kid) => loser(c) == kid && lead(c) >= T2 ? LOSER_OPINION : 0;
    /// <summary>At 75 the loser's armies may not pass the city; at 100 it also loses trade and its envoy.</summary>
    public static bool barred(World s, int kid, Province p) => p.cityState is CityState c && loser(c) == kid && lead(c) >= T3 && !Wars.isAtWar(s, kid, leader(c) ?? -1);
    public static bool cutOff(CityState c, int kid) => loser(c) == kid && lead(c) >= T4;
    public static bool hasEnvoy(World s, CityState c, int kid) => c.protectors.Contains(kid) && c.envoyBan.Get(K(kid), 0) <= s.day && !cutOff(c, kid);
    public static double cityYearly(Province p) { var c = p.cityState; double L = p.city?.Get("level", 4) ?? 4; return CityStates.CITY_INCOME * L * (1 + CityStates.PARTNER_INCOME * c.trade.Count) * 12; }
    public static bool banned(World s, CityState c, int kid) => c?.protectBan.Get(K(kid), 0) > s.day;

    /// <summary>Monthly pushes, envoy upkeep, drift, the 100 tier and reparations. Called from CityStates.monthly.</summary>
    public static void monthly(World s, Province p)
    {
        var c = p.cityState; if (c == null || !on(s)) return;
        seats(c);
        foreach (var d in c.debts.ToList())
        {
            if (d.until <= s.day || s.K(d.payer)?.alive != true) { c.debts.Remove(d); continue; }
            var P = s.kingdoms[d.payer]; double g = Math.Min(d.monthly, Math.Max(0, P.res["gold"]));
            if (g <= 0) continue;
            Coin.book(s, P, -g);
            if (d.payee is int pe && s.K(pe)?.alive == true) Coin.book(s, s.kingdoms[pe], g); else { Coin.toAbroad(s, g); c.treasury += g; }
        }
        foreach (var key in c.embassy.Keys().ToList())
        {
            int ek = int.Parse(key); var E = s.K(ek);
            if (E?.alive != true || !c.protectors.Contains(ek)) { c.embassy.Remove(key); continue; }
            double up = EMBASSY_UPKEEP * c.embassy[key]; Coin.book(s, E, -up); Coin.toAbroad(s, up); c.treasury += up;
        }
        if (!contested(c)) { c.scale = 0; return; }
        bool acted = false;
        foreach (var kid in new[] { c.seatA.Value, c.seatB.Value })
        {
            var k = s.kingdoms[kid]; double pts = 0;
            double half = c.slandered.Get(K(kid), 0) > s.day ? 0.5 : 1;
            if (hasEnvoy(s, c, kid) && k.res["gold"] >= ENVOY_UPKEEP) { Coin.book(s, k, -ENVOY_UPKEEP); Coin.toAbroad(s, ENVOY_UPKEEP); c.treasury += ENVOY_UPKEEP; pts += ENVOY * half; }
            pts += Math.Min(GIFT_CAP, c.giftPts.Get(K(kid), 0)) * half;
            if (c.trade.Contains(kid)) pts += TRADE;
            if (k.religion == p.religion || Cultures.groupOf(k.culture) == Cultures.groupOf(p.culture)) pts += KIN;
            if (c.bribed.Get(K(kid), 0) > s.day) pts += 1;
            if (pts > 0) { push(s, c, kid, pts); acted = true; }
        }
        c.giftPts = new NumMap();
        if (!acted && c.lockUntil <= s.day && c.scale != 0) c.scale = Math.Sign(c.scale) * Math.Max(0, Math.Abs(c.scale) - DRIFT);
        if (loser(c) is int lo && lead(c) >= T4) c.trade.Remove(lo);
        if (leader(c) is int le && lead(c) >= T3) History.bump(s, "city.loyalMonths", 1, s.kingdoms[le]);
    }
    /// <summary>A gift: 1 point per 1% of the city's yearly income, at most 5 points a month.</summary>
    public static void onGift(World s, Province p, int kid, double gold)
    {
        var c = p.cityState; if (c == null || !on(s) || !c.protectors.Contains(kid)) return;
        double pts = gold / Math.Max(1, cityYearly(p) * 0.01);
        c.giftPts[K(kid)] = Math.Min(GIFT_CAP, c.giftPts.Get(K(kid), 0) + pts);
    }
    public static void onDefended(World s, Province p, int kid) { if (on(s) && p.cityState != null) { seats(p.cityState); push(s, p.cityState, kid, DEFEND); } }
    public static void onRefused(World s, Province p, int kid) { if (on(s) && p.cityState != null) { seats(p.cityState); push(s, p.cityState, kid, -REFUSE); } }

    // ---------------------------------------------------------------- "Remove foreign influence"
    public static Res canRfi(World s, Kingdom k, Province p)
    {
        if (!on(s) || !CityStates.isCityState(p)) return Res.No("Not a city state.");
        var c = p.cityState; seatsRead(c);
        if (loser(c) != k.id || lead(c) < T3) return Res.No($"Only the losing protector, once the city is loyal to the other ({Str(T3)}+), may do this.");
        if (c.rfiAfter > s.day) return Res.No("A war over this city ended less than 10 years ago.");
        var L = leader(c).Value;
        if (Wars.isAtWar(s, k.id, L)) return Res.No("You are already at war with them.");
        var cd = Wars.canDeclareWar(s, k.id, L); if (!cd.ok) return cd;
        return Res.Ok();
    }
    static void seatsRead(CityState c) { if (!ReadScope.On) seats(c); }
    public static Wars.WarRes declareRfi(World s, Kingdom k, Province p)
    {
        var r = canRfi(s, k, p); if (!r.ok) return new Wars.WarRes { ok = false, reason = r.reason };
        var c = p.cityState; int L = leader(c).Value;
        var w = Wars.declareWar(s, k.id, L, "humiliation", new Wars.DeclareOpts { name = $"Influence over {c.name}", cb = new WarsCb { type = RFI_CB, provinces = new List<int> { p.id }, why = $"{s.kingdoms[L].name} holds {c.name} in its pocket." } });
        if (w.ok) { c.rfiAfter = s.day + RFI_COOLDOWN_YEARS * DAYS_PER_YEAR; History.bump(s, "city.rfiWars", 1, k); }
        if (w.ok && w.war != null && !k.isPlayer)
        {   // 2.2.4: the AI fights it with a real aim: the rival protector's provinces nearest the city (sieges raise the war score)
            var near = s.kingdoms[L].provinces.OrderBy(q => Math.Abs(s.provinces[q].cx - p.cx) + Math.Abs(s.provinces[q].cy - p.cy)).ThenBy(q => q).Take(3).ToList();
            w.war.aiGoal = new IdMap<string> { [k.id] = "influence" };
            w.war.aiAim = new IdMap<WarsAiAim> { [k.id] = new WarsAiAim { provinces = near, value = Math.Round(cityYearly(p)), odds = 0.6 } };
            if (k.mind != null) k.mind.plan = new Plan { type = "war", target = L, worth = Math.Round(cityYearly(p)), why = $"Break {s.kingdoms[L].name}'s hold over {c.name}.", since = s.day, war = w.war.id, aim = near };
        }
        return w;
    }
    /// <summary>The war ends: a win gives the attacker a 25 lean and 15% of the city's treasury; a loss costs it reparations
    /// (25% of a year's income to the other protector and to the city, over 5 years) and locks the scale for 5 years.</summary>
    public static void onWarEnded(World s, War w)
    {
        if (w.cb?.type != RFI_CB || w.cb.provinces == null) return;
        foreach (var pid in w.cb.provinces)
        {
            var p = s.provinces[pid]; if (!CityStates.isCityState(p)) continue;
            var c = p.cityState; seats(c); int att = w.attLeader, def = w.defLeader;
            bool won = w.result?.winner == "att";
            if (won && contested(c) && (att == c.seatA || att == c.seatB))
            {
                c.scale = att == c.seatA ? -RFI_WIN_SCALE : RFI_WIN_SCALE;
                double g = Math.Round(c.treasury * RFI_LOOT); c.treasury -= g;
                var A = s.kingdoms[att]; Coin.book(s, A, g); Coin.coinWorld(s).abroadIn += g;
                History.bump(s, "city.rfiWon");
                History.chronicle(s, "city", $"{A.name} broke the hold of {s.kingdoms[def].name} over {c.name}.", new[] { att, def }, 2);
            }
            else if (w.result?.winner == "def" && s.K(att)?.alive == true)
            {
                var A = s.kingdoms[att]; double monthly = Ai.income(A) * 12 * RFI_REPARATIONS / (RFI_YEARS * 12);
                c.debts.Add(new CityDebt { payer = att, payee = def, monthly = monthly, until = s.day + RFI_YEARS * DAYS_PER_YEAR });
                c.debts.Add(new CityDebt { payer = att, payee = null, monthly = monthly, until = s.day + RFI_YEARS * DAYS_PER_YEAR });
                c.lockUntil = s.day + RFI_YEARS * DAYS_PER_YEAR;
                History.bump(s, "city.rfiLost");
                History.chronicle(s, "city", $"{A.name} failed to break the influence of {s.kingdoms[def].name} over {c.name} and must pay reparations.", new[] { att, def }, 2);
            }
        }
    }

    // ---------------------------------------------------------------- spy actions
    public sealed class SpyAct { public string name; public double cost, chance; public string desc; }
    public static readonly Dictionary<string, SpyAct> ACTS = new()
    {
        ["bribe"] = new SpyAct { name = "Bribe nobility", cost = 0.03, chance = 0.70, desc = "+8 on the scale at once, then +1 a month for 6 months. If caught: -5 and -20 opinion from the city." },
        ["slander"] = new SpyAct { name = "Slander opposition", cost = 0.01, chance = 0.60, desc = "-6 for the rival; its envoy and gifts work at half strength for 6 months. If caught: -8 and -30 opinion from the rival." },
        ["assassinate"] = new SpyAct { name = "Assassinate envoys", cost = 0.05, chance = 0.40, desc = "The rival's envoy dies; no new envoy for 12 months and its influence is frozen. If caught: -15, -50 opinion from the rival and the city, and the rival gains a casus belli." },
    };
    public static double actCost(Province p, string act) => Math.Round(cityYearly(p) * ACTS[act].cost);
    public static double actChance(World s, Kingdom k, int rival, string act, Province p = null)
    {
        var sm = Networks.spymasterSkill(s, k);
        double bonus = Math.Min(SPY_BONUS_MAX, sm * 0.01 + Networks.netOf(k, rival) / 1000);
        double guard = s.K(rival) is Kingdom R ? Spies.defence(s, R) * 0.02 : 0;
        double emb = act == "assassinate" && p?.cityState != null ? EMBASSY_GUARD * embassyTier(p.cityState, rival) : 0;
        return Clamp(ACTS[act].chance + bonus - guard - emb, 0.05, 0.95);
    }
    /// <summary>Who k may act against: a protector acts against the other protector; a third party may only assassinate an envoy of either.</summary>
    public static Res canAct(World s, Kingdom k, Province p, string act, int rival)
    {
        if (!on(s) || !CityStates.isCityState(p)) return Res.No("Not a city state.");
        var c = p.cityState; bool prot = c.protectors.Contains(k.id);
        if (!c.protectors.Contains(rival) || rival == k.id) return Res.No("Choose one of its protectors.");
        if (!prot && act != "assassinate") return Res.No("Only a protector can do this; others may only assassinate envoys.");
        if (prot && !contested(c)) return Res.No("There is no rival protector.");
        if (cutOff(c, k.id)) return Res.No("The city is completely loyal to your rival: you have no way in.");
        if (c.actCd.Get(K(k.id) + ":" + act, 0) > s.day) return Res.No($"Used here less than 6 months ago.");
        if (k.spies < 1) return Res.No("Needs a free spy.");
        if (act == "assassinate" && !hasEnvoy(s, c, rival)) return Res.No("They have no envoy there.");
        double cost = actCost(p, act); if (k.res["gold"] < cost) return Res.No($"Requires {Str(cost)} gold.");
        return Res.Ok();
    }
    public static Res act(World s, Kingdom k, Province p, string act, int rival, Rng rng)
    {
        var r = canAct(s, k, p, act, rival); if (!r.ok) return r;
        var c = p.cityState; seats(c); var R = s.kingdoms[rival];
        double cost = actCost(p, act); Coin.book(s, k, -cost); Coin.toAbroad(s, cost); c.treasury += cost;
        c.actCd[K(k.id) + ":" + act] = s.day + ACTION_COOLDOWN;
        bool ok = rng.Chance(actChance(s, k, rival, act, p));
        History.bump(s, "city.spy." + act, 1, k);
        if (ok)
        {
            if (act == "bribe") { push(s, c, k.id, 8); c.bribed[K(k.id)] = s.day + EFFECT_DAYS; return Res.Ok($"The nobles of {c.name} took your gold."); }
            if (act == "slander") { push(s, c, rival, -6); c.slandered[K(rival)] = s.day + EFFECT_DAYS; return Res.Ok($"Rumours about {R.name} spread through {c.name}."); }
            c.envoyBan[K(rival)] = s.day + ENVOY_BAN_DAYS; c.frozen[K(rival)] = s.day + ENVOY_BAN_DAYS;
            History.chronicle(s, "intrigue", $"The envoy of {R.name} in {c.name} was murdered.", new[] { rival }, 2);
            if (!c.protectors.Contains(k.id))
            {
                // third party (Rajko 09:27): protection ends only once it has killed BOTH protectors' envoys (each kill counts while that envoy ban lasts)
                c.thirdKills[K(k.id) + ":" + K(rival)] = s.day + ENVOY_BAN_DAYS;
                bool both = c.protectors.Count >= 2 && c.protectors.All(x => c.thirdKills.Get(K(k.id) + ":" + K(x), 0) > s.day);
                if (both)
                {
                    var gone = c.protectors.ToList(); c.protectors.Clear(); seats(c);
                    foreach (var g in gone) { c.embassy.Remove(K(g)); }
                    c.claimant[K(k.id)] = s.day + ENVOY_BAN_DAYS;
                    History.bump(s, "city.thirdVacated");
                    History.chronicle(s, "city", $"With both foreign envoys dead, {c.name} has no protector left.", gone.ToArray(), 2);
                    return Res.Ok($"Both envoys in {c.name} are dead: its protectors are gone and you may take their place.");
                }
                return Res.Ok($"The envoy of {R.name} in {c.name} is dead. Kill the other protector's envoy within a year to end their protection.");
            }
            return Res.Ok($"The envoy of {R.name} in {c.name} is dead.");
        }
        // caught: the spy is lost
        History.bump(s, "city.spyCaught." + act);
        var spy = Spies.free(s, k).OrderBy(x => x.skill).ThenBy(x => x.id).FirstOrDefault(); if (spy != null) { k.spyRoster.Remove(spy); Spies.sync(s, k); }
        if (act == "bribe") { push(s, c, k.id, -5); CityStatesOpinion(s, p, k.id, -20); }
        else if (act == "slander") { push(s, c, k.id, -8); Relations.adjust(s, rival, k.id, trust: -30 / 0.6); }
        else
        {
            push(s, c, k.id, -15); CityStatesOpinion(s, p, k.id, -50); Relations.adjust(s, rival, k.id, trust: -50 / 0.6);
            CasusBelli.addClaim(s, rival, k.id, "retribution", null, $"tried to murder our envoy in {c.name}");
        }
        CasusBelli.addIncident(s, rival, k.id);
        return Res.No($"Your agent was caught in {c.name}.");
    }
    static void CityStatesOpinion(World s, Province p, int kid, double d) => CityStates.adjustOpinion(s, p, kid, d);

    // ---------------------------------------------------------------- embassy (Rajko 09:27)
    /// <summary>A protector may build an Embassy at once: 5 tiers, each gives vision over the city and guards its envoy
    /// (-6% assassination success per tier). Tiers 1-3 are open to every protector; tiers 4-5 need the city leaning 50+ its way.</summary>
    public const double EMBASSY_COST = 1500, EMBASSY_UPKEEP = 10, EMBASSY_GUARD = 0.06, EMBASSY_MAX = 5, EMBASSY_OPEN = 3;
    public static double embassyTier(CityState c, int kid) => c?.embassy.Get(K(kid), 0) ?? 0;
    public static double embassyCost(double tier) => EMBASSY_COST * tier;
    public static Res canEmbassy(World s, Kingdom k, Province p)
    {
        if (!on(s) || !CityStates.isCityState(p)) return Res.No("Not a city state.");
        var c = p.cityState; if (!c.protectors.Contains(k.id)) return Res.No("Only a protector can build an embassy here.");
        double t = embassyTier(c, k.id) + 1; if (t > EMBASSY_MAX) return Res.No("The embassy is at its highest tier.");
        if (t > EMBASSY_OPEN && leanTo(c, k.id) < T2) return Res.No($"Tiers 4 and 5 need the city leaning {Str(T2)}+ your way.");
        if (k.res["gold"] < embassyCost(t)) return Res.No($"Requires {Str(embassyCost(t))} gold.");
        return Res.Ok();
    }
    public static Res buildEmbassy(World s, Kingdom k, Province p)
    {
        var r = canEmbassy(s, k, p); if (!r.ok) return r;
        var c = p.cityState; double t = embassyTier(c, k.id) + 1;
        Coin.book(s, k, -embassyCost(t)); Coin.toAbroad(s, embassyCost(t)); c.treasury += embassyCost(t);
        c.embassy[K(k.id)] = t; History.bump(s, "city.embassies", 1, k);
        return Res.Ok($"Embassy in {c.name}: tier {Str(t)}.");
    }
    public static bool hasEmbassy(Province p, int kid) => p.cityState != null && p.cityState.embassy.Get(K(kid), 0) > 0;

    // ---------------------------------------------------------------- AI
    public static void aiCity(World s, Kingdom k, Province p, Rng rng)
    {
        if (!on(s)) return;
        var c = p.cityState; seats(c);
        bool prot = c.protectors.Contains(k.id);
        double yearly = cityYearly(p);
        if (prot && canEmbassy(s, k, p).ok && k.res["gold"] > embassyCost(embassyTier(c, k.id) + 1) * 5 && (contested(c) || embassyTier(c, k.id) < 1)) { buildEmbassy(s, k, p); Usage.aiUse(s, k, "city_embassy"); }
        if (prot && contested(c))
        {
            int rival = c.seatA == k.id ? c.seatB.Value : c.seatA.Value;
            double lean = leanTo(c, k.id);
            // gifts while trailing or short of loyal
            if (lean < T3 && c.giftPts.Get(K(k.id), 0) < GIFT_CAP)
            {
                double g = Math.Round(yearly * 0.01 * GIFT_CAP);
                if (g >= CityStates.GIFT_PER && k.res["gold"] > g * 6 && CityStates.canGift(s, k, p, g).ok) { CityStates.gift(s, k, p, g); Usage.aiUse(s, k, "city_influence_gift"); }
            }
            if ((lean < 0 || (lean >= 60 && lean < T3)) && canAct(s, k, p, "bribe", rival).ok && k.res["gold"] > actCost(p, "bribe") * 4) { act(s, k, p, "bribe", rival, rng); Usage.aiUse(s, k, "city_bribe"); }
            if (lean < 0 && canAct(s, k, p, "slander", rival).ok && k.res["gold"] > actCost(p, "slander") * 4) { act(s, k, p, "slander", rival, rng); Usage.aiUse(s, k, "city_slander"); }
            if (lean <= -T2 && (k.honor ?? 50) < 50 && canAct(s, k, p, "assassinate", rival).ok && k.res["gold"] > actCost(p, "assassinate") * 4) { act(s, k, p, "assassinate", rival, rng); Usage.aiUse(s, k, "city_assassinate"); }
            if (lean <= -T3 && canRfi(s, k, p).ok && Actions.militaryPower(s, k.id) > Actions.militaryPower(s, rival) * 1.2) { var w = declareRfi(s, k, p); if (w.ok) Usage.aiUse(s, k, "city_rfi"); }
        }
        else if (!prot && c.protectors.Count >= 2 && k.rival is int rv && c.protectors.Contains(rv) && (k.honor ?? 50) < 40 && CityStates.inReach(s, p, k.id)
                 && canAct(s, k, p, "assassinate", rv).ok && k.res["gold"] > actCost(p, "assassinate") * 6)
        { act(s, k, p, "assassinate", rv, rng); Usage.aiUse(s, k, "city_assassinate_third"); }
    }
}

public sealed class CityDebt { public int payer; public int? payee; public double monthly, until; }
public sealed partial class CityState
{
    public double scale; public int? seatA, seatB; public double lockUntil, rfiAfter;
    public NumMap embassy = new(), thirdKills = new(), giftPts = new(), bribed = new(), slandered = new(), envoyBan = new(), frozen = new(), actCd = new(), protectBan = new(), claimant = new();
    public List<CityDebt> debts = new();
}
