// ai/court.js, ai/faith.js and ai/intrigue.js: the noble houses, the faith and the spies, priced in crowns.
using static Imperium.Sim.Houses;
namespace Imperium.Sim;

public static partial class Ai
{
    const double SEP_SCOUT = 20; // 2.2.4: unrest at which a restless region is worth arming (Support separatism pushes it toward 50)
    // ================================================================ court.js
    const double RISK_MONTHS = 36;
    static double houseYield(World state, Kingdom k, House h) { double s = 0; foreach (var p in baronies(state, h)) s += p.stats != null ? provinceYield(state, k, p) : 0; return s; }
    public static double houseRevoltChance(World state, Kingdom k, House h, double? loyN = null, double? consp = null)
    {
        double loy = loyN ?? h.loyalty, c = consp ?? h.conspiracy;
        if (h.imprisoned || loy >= HOUSES.conspiracyAt) return 0;
        var head = headOf(state, h);
        double rate = (HOUSES.conspiracyAt - loy) * HOUSES.conspiracyRate * (k.legitimacy < LEGIT["low"] ? 2 : 1) * (head != null && head.traits.Contains("ambitious") ? 1.5 : 1) * PrivateWars.usurperPlotMult(state, h, k);
        return Clamp(RISK_MONTHS * rate / Math.Max(1, 100 - c), 0, 1);
    }
    static double houseCost(World state, Kingdom k, House h, double loy, Ledger L)
    {
        double y = houseYield(state, k, h);
        double rising = y * L.A * 0.6 + L.inc * 3;
        double skim = loy < HOUSES.disloyal ? y * 0.1 * L.A * (1 - loy / HOUSES.disloyal) : 0;
        return houseRevoltChance(state, k, h, loy) * rising + skim;
    }
    public static double loyaltyWorth(World state, Kingdom k, House h, double dl, Ledger L, double keep = 0.6) => houseCost(state, k, h, h.loyalty, L) - houseCost(state, k, h, h.loyalty + dl * keep, L);

    static List<AiOption> courtOptions(World state, Kingdom k, Mind mind, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("courtOptions");
        var o = new List<AiOption>();
        var hs = housesOf(state, k).Where(h => !h.imprisoned).ToList(); if (hs.Count == 0) return o;
        foreach (var h in hs)
        {
            double bg = 0, bw = 0; bool has = false;
            foreach (var g in new double[] { 500, 2000, 5000 }) { double w = loyaltyWorth(state, k, h, Imperium.Data.NoblesData.giftLoyalty(g), L); if (w > 0 && (!has || w / g > bw / bg)) { bg = g; bw = w; has = true; } }
            var hh = h;
            if (has) { double g = bg; o.Add(new AiOption { id = "gift_house", label = $"Gift {Str(g)} crowns to {h.name}", worth = bw, cost = g, gold = g, area = "court", act = _ => { var r = giftHouse(state, k, hh, g); if (r.ok) Usage.aiUse(state, k, "house_gift"); return r; } }); }
            if (h.marriage == null && marriageCandidatesFor(state, k, h) != null)
            {
                double bd = 0, bmw = 0; bool hm = false; double[] loys = { 10, 15, 20 };
                for (int i = 0; i < DOWRIES.Count; i++) { double d = DOWRIES[i]; double w = loyaltyWorth(state, k, h, loys[i], L, 1); if (w > 0 && (!hm || w / d > bmw / bd)) { bd = d; bmw = w; hm = true; } }
                if (hm) { double d = bd; o.Add(new AiOption { id = "house_marriage", label = $"Marry into {h.name}", worth = bmw, cost = d, gold = d, area = "court", act = _ => { var r = arrangeMarriage(state, k, hh, d); if (r.ok) Usage.aiUse(state, k, "house_marriage"); return r; } }); }
            }
        }
        for (int i = 0; i < hs.Count; i++) for (int j = i + 1; j < hs.Count; j++)
        {
            var a = hs[i]; var b = hs[j]; if (PrivateWars.grudge(a, b) < PRIVATE_WAR["threshold"] - 12 || (k.kingsPeace && k.legitimacy >= PRIVATE_WAR["kingsPeaceLegit"])) continue;
            double w = (houseYield(state, k, a) + houseYield(state, k, b)) * PRIVATE_WAR["devastation"] * 18;
            o.Add(new AiOption { id = "feud_marriage", label = $"Broker a marriage between {a.name} and {b.name}", worth = w, cost = 1000, gold = 1000, area = "court", act = _ => { var r = PrivateWars.brokerMarriage(state, k, a, b); bool ok = r == null || r.ok; if (ok) Usage.aiUse(state, k, "feud_marriage"); return ok; } });
        }
        return o;
    }
    static double specialtyWorth(World state, Kingdom k, Mind mind, House h, Ledger L)
    {
        var b = h.specialty != null && COUNCIL.bonus.TryGetValue(h.specialty, out var bb) ? bb : new NumMap();
        double w = 0;
        if (b["tax"] != 0) w += L.inc * b["tax"] * L.A;
        if (b["civilResearch"] != 0) w += L.inc * 0.3 * b["civilResearch"] * L.A;
        if (b["infAtt"] != 0) w += (mind.atWar || mind.plan?.type == "prepare" ? L.inc * 0.5 : L.inc * 0.05) * L.A * 0.06;
        if (b["stability"] != 0) w += L.inc * 0.02 * L.A;
        if (b["spyAtt"] != 0) w += L.inc * 0.01 * L.A;
        return w;
    }
    static int IdCmp(string a, string b) => string.CompareOrdinal(a, b) < 0 ? -1 : 1;
    public static void courtMonthly(World state, Kingdom k, Mind mind, Ledger L)
    {
        var hs = housesOf(state, k); if (hs.Count == 0) return;
        double seats = councilSeats(state, k);
        var free = hs.Where(h => !h.imprisoned).ToList();
        var seated = free.Where(h => h.seat).ToList();
        double keep(House h) => specialtyWorth(state, k, mind, h, L) + (houseCost(state, k, h, h.loyalty - COUNCIL.loyalty - 8 * 0.6, L) - houseCost(state, k, h, h.loyalty, L));
        double gain(House h) => specialtyWorth(state, k, mind, h, L) + loyaltyWorth(state, k, h, COUNCIL.loyalty, L, 1);
        var cands = free.Where(h => !h.seat).Select(h => (h, w: gain(h))).ToList();
        JsSort(cands, (a, b) => b.w != a.w ? (b.w - a.w > 0 ? 1 : -1) : IdCmp(a.h.id, b.h.id));
        foreach (var c in cands)
        {
            if (seated.Count < seats) { c.h.seat = true; seated.Add(c.h); k.modsDirty = true; continue; }
            var ws = seated.Select(h => (h, w: keep(h))).ToList(); JsSort(ws, (a, b) => a.w - b.w > 0 ? 1 : a.w - b.w < 0 ? -1 : 0);
            if (ws.Count > 0 && c.w > ws[0].w * 1.5 + L.inc * 0.5)
            {
                var worst = ws[0].h;
                worst.seat = false; worst.grievances.Add(new HousesGrievances { v = -8, from = state.day, until = state.day + HOUSES.grievanceDays, why = "dismissed from the council" });
                c.h.seat = true; seated[seated.IndexOf(worst)] = c.h; k.modsDirty = true;
                decide(state, k, mind, "court", $"Gave {worst.name}'s council seat to {c.h.name}.", "Their counsel is worth more.", quiet: true);
            }
            break;
        }
        int titled = hs.Count(h => !string.IsNullOrEmpty(h.title));
        if (titled < Math.Ceiling(hs.Count / 2.0))
        {
            var tc = hs.Where(h => string.IsNullOrEmpty(h.title) && !h.imprisoned).Select(h => (h, w: loyaltyWorth(state, k, h, 5, L, 1) + 1)).ToList();
            JsSort(tc, (a, b) => b.w != a.w ? (b.w - a.w > 0 ? 1 : -1) : IdCmp(a.h.id, b.h.id));
            if (tc.Count > 0 && grantTitle(state, k, tc[0].h).ok) Usage.aiUse(state, k, "title_granted");
        }
        foreach (var h in hs)
        {
            if (h.imprisoned || h.conspiracy < 50) continue;
            double arrestCost = 0; foreach (var o2 in hs) if (o2 != h && !o2.imprisoned) arrestCost += houseCost(state, k, o2, o2.loyalty - 4 * 0.6, L) - houseCost(state, k, o2, o2.loyalty, L);
            arrestCost += houseYield(state, k, h) * 0.1 * L.A;
            double buyCost = 5000 * L.gp + houseCost(state, k, h, h.loyalty + 15 * 0.6, L);
            if (arrestCost < buyCost || k.res["gold"] < 5000) { if (imprison(state, k, h).ok) { Usage.aiUse(state, k, "house_imprisoned"); decide(state, k, mind, "court", $"Threw the head of {h.name} into prison.", $"A conspiracy was close to rising ({Str(Round(h.conspiracy))}%)."); } }
        }
        // 1.4.7 compares houseLoyalty's {value, parts} object with a number: never true, so the AI never releases a prisoner.
        if ((state.day + k.id * 3) % 360 < 31)
        {
            double best = k.courtSpend, bw = double.NegativeInfinity;
            foreach (var pct in new[] { 0, COURT["minPct"], 5, 7, COURT["maxPct"] })
            {
                double dl = (pct - k.courtSpend) * COURT["loyaltyPerPct"];
                double w = 0; foreach (var h in hs) if (!h.imprisoned) w += houseCost(state, k, h, h.loyalty, L) - houseCost(state, k, h, h.loyalty + dl, L);
                double legit = k.legitimacy + (pct - k.courtSpend) * LEGIT["courtPerPct"] / LEGIT["regression"];
                w += legitimacyWorth(k, legit, L) - legitimacyWorth(k, k.legitimacy, L);
                w -= (pct - k.courtSpend) / 100 * L.inc * L.A * L.gp;
                if (w > bw + 1e-6) { bw = w; best = pct; }
            }
            if (best != k.courtSpend) { setCourtSpend(state, k, best); decide(state, k, mind, "court", $"Set the Royal Court to {Str(best)}% of income.", "Loyalty and legitimacy are worth that much.", quiet: true); }
        }
        privateWarCrown(state, k, mind, L);
        successionLaw(state, k, mind);
        baronFocus(state, k, mind);
    }
    static double legitimacyWorth(Kingdom k, double legit, Ledger L)
    {
        double w = 0;
        if (legit < LEGIT["crisis"]) w -= L.inc * 6 * LEGIT["pretenderChance"] * 36;
        if (legit < LEGIT["low"]) w -= L.inc * 4;
        if (legit >= LEGIT["high"]) w += L.inc * 0.05 * L.A;
        return w;
    }
    static void privateWarCrown(World state, Kingdom k, Mind mind, Ledger L)
    {
        foreach (var w in PrivateWars.privateWarsOf(state, k))
        {
            if (w.crown != "allow") continue;
            var A = state.houses[w.a]; var B = state.houses[w.b];
            double burn = (houseYield(state, k, A) + houseYield(state, k, B)) * PRIVATE_WAR["devastation"] * 12;
            if (k.legitimacy >= PRIVATE_WAR["forbidLegit"]) { PrivateWars.forbidPrivateWar(state, k, w.id); Usage.aiUse(state, k, "private_war_forbid"); continue; }
            var lose = A.renown >= B.renown ? B : A;
            if (k.prestige >= PRIVATE_WAR["arbitratePrestige"] + 5 && burn > loyaltyWorth(state, k, lose, 10, L)) { PrivateWars.arbitratePrivateWar(state, k, w.id); Usage.aiUse(state, k, "private_war_arbitrate"); continue; }
            w.crown = "allowed"; Usage.aiUse(state, k, "private_war_allow");
        }
        if ((state.day + k.id) % 360 < 31)
        {
            var hs = housesOf(state, k).Where(h => !h.imprisoned).ToList();
            if (hs.Count < 4) return;
            double gain = 0;
            for (int i = 0; i < hs.Count; i++) for (int j = i + 1; j < hs.Count; j++) if (PrivateWars.grudge(hs[i], hs[j]) >= PRIVATE_WAR["threshold"] - 15) gain += (houseYield(state, k, hs[i]) + houseYield(state, k, hs[j])) * PRIVATE_WAR["devastation"] * 12;
            double cost = 0; foreach (var h in hs) cost = cost + houseCost(state, k, h, h.loyalty + (k.kingsPeace ? 5 : -5), L) - houseCost(state, k, h, h.loyalty, L); // JS reduce order: (s + a) - b
            bool on = k.legitimacy >= PRIVATE_WAR["kingsPeaceLegit"] && gain > Math.Abs(cost) * 1.2;
            if (on != k.kingsPeace) { PrivateWars.setKingsPeace(state, k, on); Usage.aiUse(state, k, "kings_peace"); }
        }
    }
    static void successionLaw(World state, Kingdom k, Mind mind)
    {
        if ((state.day + k.id * 11) % 3600 >= 31 || k.tribal || k.government == "commonwealth") return;
        var law = lawOf(k); var ruler = state.chars.Get(k.rulerId);
        var hs = housesOf(state, k);
        // 1.4.7: findHeir returns { heir, claim } and isAdult() of that object is false, so the heir always counts as weak
        // and never as adult (kept for parity).
        bool weak = true, heirAdult = false;
        double loyal = hs.Count > 0 ? hs.Count(h => h.loyalty >= 50) / (double)hs.Count : 0;
        string want = null;
        if (law == "primogeniture" && weak && loyal >= 0.6) want = "elective";
        else if (law == "primogeniture" && !heirAdult && ruler != null && Chars.age(state, ruler) >= 55) want = "seniority";
        if (want != null && canChangeLaw(state, k, want).ok && changeLaw(state, k, want).ok) { Usage.aiUse(state, k, "succession_law"); decide(state, k, mind, "court", $"Changed the succession law to {(SUCCESSION_LAWS[want]?.name ?? want)}.", weak ? "The heir is weak." : "Secure the line."); }
    }
    static void baronFocus(World state, Kingdom k, Mind mind)
    {
        if ((state.day + k.id) % 180 >= 31) return;
        var front = new HashSet<int>();
        var T = mind.plan?.target != null ? state.K(mind.plan.target.Value) : null;
        if (T != null && (mind.plan.type == "prepare" || mind.plan.type == "conquest" || mind.plan.type == "war"))
            foreach (var pid in k.provinces) if (state.provinces[pid].neighbors.Any(n => state.provinces[n.id].owner == T.id)) front.Add(pid);
        foreach (var pid in k.provinces)
        {
            var p = state.provinces[pid]; if (pid == k.capital || p.focusSetByPlayer) continue;
            double foodRatio = p.stats?.extra != null && p.stats.extra.TryGetValue("foodRatio", out var fr) && fr.ValueKind == System.Text.Json.JsonValueKind.Number ? fr.GetDouble() : 1;
            string want = p.religion != k.religion ? "faith" : front.Contains(pid) ? "military" : foodRatio < 0.9 ? "growth" : "economy";
            if (p.focus != want) { p.focus = want; p.focusSetByAi = true; }
        }
    }
    public static bool answerHouseDemand(World state, Kingdom k, House h, HouseDemand d, Ledger L)
    {
        if (d.kind == "gold") return k.res["gold"] > d.gold * 1.5 && loyaltyWorth(state, k, h, 8 - HOUSES.refuseGrievance, L) > d.gold * L.gp;
        if (d.kind == "seat") return housesOf(state, k).Count(x => x.seat) < councilSeats(state, k);
        if (d.kind == "title") return true;
        if (d.kind == "land") { var p = d.pid != null && d.pid >= 0 && d.pid < state.provinces.Count ? state.provinces[d.pid.Value] : null; return p != null && isDisloyal(h) && loyaltyWorth(state, k, h, 8 - HOUSES.refuseGrievance, L) > (p.stats != null ? provinceYield(state, k, p) * 0.1 * L.A : 0); }
        return true;
    }

    // ================================================================ faith.js
    static double pietyGross(World state, Kingdom k) { double s = 0; foreach (var (_, v) in Faith.pietyBreakdown(state, k)) s += Math.Max(0, v); return s; }
    static List<AiOption> faithOptions(World state, Kingdom k, Mind mind, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("faithOptions");
        var o = new List<AiOption>();
        double piety = k.piety;
        double Pp(double n) => n * L.piety;
        var cost = FAITH.cost;
        if (!k.tolerant)
        {
            var home = k.provinces.Select(pid => state.provinces[pid]).Where(p => p.religion != k.religion && p.stats != null).OrderByDescending(p => p.pop).ThenBy(p => p.id).Take(4).ToList();
            foreach (var p in home)
            {
                if (!Faith.canSendMissionaries(state, k, p).ok) continue;
                var a = whatIf(state, k, p); var b = whatIf(state, k, p, () => { var r = p.religion; p.religion = k.religion; return () => { p.religion = r; }; });
                double w = stateWorth(state, k, p, a, b, L) * FAITH.missionaryProgress * (1 + k.mods["faithSpread"]) - Pp(cost["missionary"]);
                var pp = p;
                if (w > 0) o.Add(new AiOption { id = "missionaries", label = $"Send missionaries to {p.name}", worth = w, cost = 0, gold = 0, lever = true, area = "faith", act = _ => { var r = Faith.sendMissionaries(state, k, pp); if (r.ok) Usage.aiUse(state, k, "missionaries"); return r; } });
            }
        }
        if ((state.day + k.id * 5) % 360 < 31)
        {
            double w = 0;
            foreach (var pid in k.provinces)
            {
                var p = state.provinces[pid]; if (p.stats == null || p.religion == k.religion) continue;
                var a = whatIf(state, k, p); var b = whatIf(state, k, p, () => { bool t = k.tolerant; k.tolerant = !t; return () => { k.tolerant = t; }; });
                w += stateWorth(state, k, p, a, b, L);
            }
            double gross = pietyGross(state, k);
            w += (k.tolerant ? 1 : -1) * gross * 0.25 * L.A * L.piety;
            if (w > L.inc * 0.5) o.Add(new AiOption { id = "tolerance", label = k.tolerant ? "End the tolerance of other faiths" : "Proclaim tolerance of other faiths", worth = w, cost = 0, gold = 0, lever = true, area = "faith", quiet = false, act = _ => { var r = Faith.setTolerance(state, k, !k.tolerant); if (r.ok) Usage.aiUse(state, k, "tolerance"); return r; } });
        }
        if (Faith.canJoinLeague(state, k).ok) o.Add(new AiOption { id = "join_league", label = "Join the league of our faith", worth = L.inc * 1.5, cost = 0, gold = 0, lever = true, area = "faith", quiet = false, act = _ => { var r = Faith.joinLeague(state, k); if (r.ok) Usage.aiUse(state, k, "join_league"); return r; } });
        else if (Faith.canFoundLeague(state, k).ok && piety > cost["league"] * 1.5) o.Add(new AiOption { id = "found_league", label = "Found a league of our faith", worth = L.inc * 2 - Pp(cost["league"]), cost = 0, gold = 0, lever = true, area = "faith", quiet = false, act = _ => { var r = Faith.foundLeague(state, k); if (r.ok) Usage.aiUse(state, k, "found_league"); return r; } });
        if (Faith.headOfFaith(state, k.religion)?.id == k.id)
        {
            var t = mind.plan?.target;
            if (t != null && (mind.plan.type == "prepare" || mind.plan.type == "war") && Faith.canExcommunicate(state, k, t.Value).ok)
            {
                var T = state.kingdoms[t.Value]; int tt = t.Value;
                double w = (T.stats?.prod?["gold"] ?? 0) * 30 * 2 + L.inc * 2 - Pp(cost["excommunicate"]);
                if (w > 0) o.Add(new AiOption { id = "excommunicate", label = $"Excommunicate {T.name}", worth = w, cost = 0, gold = 0, lever = true, area = "faith", quiet = false, act = _ => { var r = Faith.excommunicate(state, k, tt); if (r.ok) Usage.aiUse(state, k, "excommunicate"); return r; } });
            }
        }
        if (mind.armyGap > 40)
        {
            var tp = k.provinces.Select(pid => state.provinces[pid]).Where(p => p.controller == k.id && p.buildings["temple"] >= 5).OrderByDescending(p => p.buildings["temple"]).ThenBy(p => p.id).FirstOrDefault();
            var HK = UNITS["holy_knight"];
            if (tp != null && HK != null)
            {
                double gross = pietyGross(state, k);
                double room = Min(Armies.holyKnightCap(state, k) - Armies.holyKnightsOf(state, k), Math.Floor((gross * 0.5 - k.holyKnightUpkeep) / ((HK.pietyUpkeep ?? 0) * 1.3)), Math.Floor((piety - cost["holyWar"]) / (HK.pietyCost ?? 0)), 160, Math.Ceiling(mind.armyGap / 3));
                double n = room; while (n >= 40 && !Armies.canRecruit(state, k, tp, "holy_knight", n).ok) n = Math.Floor(n / 2);
                if (n >= 40)
                {
                    double gold = 0; if (HK.cost != null) foreach (var kv in HK.cost) gold += kv.Key == "gold" ? kv.Value * n : 0;
                    double w = n * 3 * Or(mind.soldierWorth, 30) - Pp((HK.pietyCost ?? 0) * n);
                    double nn = n;
                    if (w > 0) o.Add(new AiOption { id = "holy_knights", label = $"Raise {Str(n)} Holy Order Knights", worth = w, cost = gold, gold = gold, area = "war", act = _ => { var r = Armies.recruit(state, k, tp, "holy_knight", nn); if (r.ok) Usage.aiUse(state, k, "holy_knights"); return r; } });
                }
            }
        }
        return o;
    }

    // ================================================================ intrigue.js
    static List<int> intrigueRivals(World state, Kingdom k, Mind mind)
    {
        var o = new List<int>();
        void add(int? t) { if (t != null && t != k.id && t >= 0 && state.K(t.Value)?.alive == true && !o.Contains(t.Value)) o.Add(t.Value); }
        foreach (var w in Wars.warsOf(state, k.id)) foreach (var e in (w.att.Contains(k.id) ? w.def : w.att)) add(e);
        var pt = mind.plan?.type;
        if (pt == "prepare" || pt == "conquest" || pt == "war" || pt == "coalition" || pt == "freedom") add(mind.plan.target);
        foreach (var c in state.claims ?? new List<Claim>()) if (c.target == k.id && c.fabricated && c.until > state.day) add(c.holder);
        return o.Take(3).ToList();
    }
    static double yieldOfK(Kingdom T) => Math.Max(30, (T.stats?.prod?["gold"] ?? 0) * 30);
    static List<AiOption> intrigueOptions(World state, Kingdom k, Mind mind, Ledger L)
    { using var __prof = Imperium.Core.Prof.S("intrigueOptions");
        var o = new List<AiOption>();
        var R = intrigueRivals(state, k, mind);
        double busy = k.spies + Networks.agentsAssigned(k) + k.spyMissions.Sum(m => m.spies);
        double want = Math.Min(Espionage.spyCapacity(state, k), R.Count > 0 ? 2 + R.Count * 3 : 1);
        double spyGold = SPY_COST["gold"];
        // 2.2.4: a deep network next to a restless region needs 3 free spies for Support separatism
        bool sepReady = Spies.on(state) && k.spies < 3 && P(mind.pers, "honour") < 1.5 && R.Any(t => Networks.netOf(k, t) >= 55 && Spies.hotRegion(state, state.kingdoms[t]) is Province hp && hp.unrest >= SEP_SCOUT);
        if (sepReady) want = Math.Min(Espionage.spyCapacity(state, k), Math.Max(want, busy + 1));
        if (busy < want && k.res["gold"] >= spyGold) o.Add(new AiOption { id = "recruit_spy", label = "Recruit a spy", worth = (mind.plan?.forge == true || sepReady) && k.spies < 3 ? L.inc * 2 : R.Count > 0 ? L.inc * 0.15 : spyGold * 1.2, cost = spyGold, gold = spyGold, area = "intrigue", act = _ => Espionage.recruitSpy(state, k) });
        double honourP(double n) => n * L.honour;
        var fab = Networks.NET_MISSIONS.TryGetValue("fabricate_claim", out var fb) ? fb : null;
        foreach (var t in R)
        {
            var T = state.kingdoms[t];
            bool atWar = Wars.warsOf(state, k.id).Any(w => w.att.Contains(t) || w.def.Contains(t));
            double stake = atWar || mind.plan?.target == t ? 1 : 0.4;
            if (!hasFreshIntel(state, k.id, t) && !k.spyMissions.Any(m => m.target == t && m.type == "scout_military") && k.spies >= 1)
                o.Add(new AiOption { id = "scout", label = $"Scout the armies of {T.name}", worth = L.inc * 0.5 * stake, cost = 0, gold = 0, lever = true, area = "intrigue", act = _ => Espionage.sendMission(state, k, t, "scout_military", 1) });
            // 2.2.4: a target with a restless region is worth a deep network (60) for Support separatism
            var hotT = Spies.on(state) ? Spies.hotRegion(state, T) : null;
            bool tooHot = Spies.on(state) && Spies.defence(state, T) - Spies.attack(state, k) >= 3; // their counter-spies would pick our agents off
            if (tooHot && Networks.agentsOn(k, t) > 0 && !atWar)
                o.Add(new AiOption { id = "recall_hot", label = $"Recall agents from {T.name}: its counter-spies are too strong", worth = L.inc * 0.5, cost = 0, gold = 0, lever = true, area = "intrigue", act = _ => { var r = Networks.assignAgents(state, k, t, 0); if (r.ok) Usage.aiUse(state, k, "spy_recall"); return r; } });
            bool sepTarget = hotT != null && hotT.unrest >= SEP_SCOUT && T.provinces.Count >= 3 && (stake >= 1 || k.rival == t) && P(mind.pers, "honour") < 1.5;
            int sepNeed = 3 - (int)k.spies;
            if (sepTarget && Networks.netOf(k, t) >= 64 && sepNeed > 0 && Networks.agentsOn(k, t) + k.spies >= 3 && !k.spyMissions.Any(x => x.type == "separatism"))
                o.Add(new AiOption { id = "agents_free_sep", label = $"Pull agents in {T.name} together to arm its separatists", worth = yieldOfK(T) * 0.8, cost = 0, gold = 0, lever = true, area = "intrigue", act = _ => { return Networks.assignAgents(state, k, t, Math.Max(0, Networks.agentsOn(k, t) - sepNeed)); } });
            if (sepTarget && !tooHot && Networks.agentsOn(k, t) < 4 && k.spies >= 1 && Networks.netOf(k, t) < 64)
                o.Add(new AiOption { id = "agents_sep", label = $"Build a network in {T.name} to arm its separatists", worth = yieldOfK(T) * 0.6, cost = 0, gold = 0, lever = true, area = "intrigue", act = _ => { var r = Networks.assignAgents(state, k, t, Math.Min(4, Networks.agentsOn(k, t) + 1)); if (r.ok) Usage.aiUse(state, k, "spy_network_separatism"); return r; } });
            if (!tooHot && Networks.agentsOn(k, t) < 2 && k.spies > 1 && stake >= 1 && !(mind.plan?.forge == true && Networks.netOf(k, t) >= (fab != null ? Or(fab.net, 30) : 30)))
                o.Add(new AiOption { id = "agents", label = $"Set agents on {T.name}", worth = L.inc * (mind.plan?.forge == true && mind.plan.target == t ? 3 : 0.3), cost = 0, gold = 0, lever = true, area = "intrigue", act = _ => { var r = Networks.assignAgents(state, k, t, Math.Min(2, Networks.agentsOn(k, t) + k.spies - 1)); if (r.ok) Usage.aiUse(state, k, "agents_assigned"); return r; } });
            void mission(string type, double effect, double honour = 0, bool vile = false)
            {
                if (!Espionage.MISSIONS.TryGetValue(type, out var m) || m == null || k.spies < m.spies) return;
                if (vile && P(mind.pers, "honour") >= 1) return;
                if (k.spyMissions.Any(x => x.target == t && x.type == type)) return;
                bool net = Networks.NET_MISSIONS.ContainsKey(type);
                if (net && !Networks.canNetMission(state, k, t, type).ok) return;
                double p = Espionage.successChance(state, k, t, type, m.spies);
                // 2.2.4: a caught spy now costs prestige, a fine and hands the victim a casus belli: no long shots
                if (Spies.on(state) && p < (atWar ? 0.25 : 0.35)) return;
                double caught = p * 0.08 + (1 - p) * 0.5;
                double mg = Networks.NET_MISSIONS.TryGetValue(type, out var nm) && nm != null ? (nm.gold ?? 0) : 0;
                double caughtCost = honourP(honour) + (atWar ? 0 : L.inc * 0.5);
                if (Spies.on(state)) caughtCost += (Spies.GRAVE.Contains(type) ? Spies.CAUGHT_PRESTIGE_GRAVE : Spies.CAUGHT_PRESTIGE) * L.inc * 0.05 + Spies.FINE_PER_SKILL * 3 + (atWar ? 0 : L.inc * 0.5);
                double w = p * effect - caught * caughtCost - mg;
                double sp = m.spies;
                if (w > 0) o.Add(new AiOption { id = "spy_" + type, label = $"Spy mission: {m.name} in {T.name}", worth = w, cost = mg, gold = mg, area = "intrigue", act = _ => Espionage.sendMission(state, k, t, type, sp) });
            }
            double Y = yieldOfK(T);
            if (mind.plan?.type == "prepare" && mind.plan.target == t && mind.plan.cb == "none" && fab != null && Networks.netOf(k, t) >= fab.net + 2 && k.spies < 2 && Networks.agentsOn(k, t) > 0 && !k.spyMissions.Any(m => m.type == "fabricate_claim"))
                o.Add(new AiOption { id = "recall_agents", label = $"Recall agents from {T.name} to forge a claim", worth = L.inc * 3, cost = 0, gold = 0, lever = true, area = "intrigue", act = _ => Networks.assignAgents(state, k, t, Math.Max(0, Networks.agentsOn(k, t) - (2 - k.spies))) });
            if (mind.plan?.type == "prepare" && mind.plan.target == t && mind.plan.cb == "none") mission("fabricate_claim", Math.Abs(HONOR["noCb"]) * L.honour + L.inc * 4, 3);
            mission("sabotage", Y * 0.6 * stake, 2);
            mission("steal_tech", L.inc * 2, 2);
            mission("incite", Y * 0.4 * stake, 3, true);
            mission("bribe_baron", Y * 0.3 * stake, 2);
            if (!Spies.on(state)) { mission("stir_feud", Y * 0.3 * stake, 2); mission("sabotage_roads", Y * 0.2 * stake, 2); }
            else
            {
                // 2.2: separatism against a target with a restless region; assassination only by low-honour rulers against the heir of a realm they plan to fight
                var hot = Spies.hotRegion(state, T);
                if (hot != null && hot.unrest >= SEP_SCOUT && (stake >= 1 || k.rival == t)) mission("separatism", Y * (hot.unrest >= Spies.SEPARATISM_UNREST ? 3 : 1.2), Math.Abs(HONOR["breakSevere"]) * 0.5, P(mind.pers, "honour") >= 1.5); // 2.2.4: only the most honourable refuse outright; the rest weigh the honour cost
                if (mind.plan?.target == t && (k.honor ?? 50) < 40 && (mind.plan.type is "prepare" or "war" or "conquest")) mission("assassinate", Y * 2, 5, true);
            }
            if (atWar) mission("poison_wells", Y * 0.8, Math.Abs(HONOR["exposedPoison"]), true);
            if (stake >= 1 && mind.plan?.type != "develop") mission("false_intel", L.inc * 1.5, 1);
            var fed = Treaties.federationOf(state, t);
            if (fed?.vault != null && fed.vault.gold > 0) mission("steal_vault", fed.vault.gold * 0.05, 4);
            if ((state.claims ?? new List<Claim>()).Any(c => c.holder == t && c.target == k.id && c.fabricated && c.until > state.day)) mission("expose_fabrication", L.inc * 3, 0);
        }
        return o;
    }
}
