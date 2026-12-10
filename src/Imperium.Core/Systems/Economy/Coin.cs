namespace Imperium.Sim;

/// <summary>economy/coin.js (1.4.5.3 "Money from silver"): coin is mined or paid in from abroad, then circulates.</summary>
public static class Coin
{
    public static CoinBook coinWorld(World state) => state.coin ??= new CoinBook { ready = false, start = 0, pool = 0, minted = 0, abroadIn = 0, abroadOut = 0, worn = 0, created = 0, voided = 0, year = null };
    static NumMap cx(World state, Kingdom k)
    {
        if (k.cx == null)
        {
            k.cx = NumMap.Of(("mark", k.res["gold"]), ("ex", 0));
            var w = coinWorld(state); if (w.ready) w.created += Math.Max(0, k.res["gold"]);
        }
        return k.cx;
    }
    public static void openBooks(World state, Kingdom k) => cx(state, k);
    public static void book(World state, Kingdom k, double amt)
    {
        if (k == null || !Finite(amt) || amt == 0) return;
        cx(state, k); k.res["gold"] = k.res["gold"] + amt; k.cx["ex"] = k.cx["ex"] + amt;
    }
    public static void crownTransfer(World state, Kingdom from, Kingdom to, double amt) { if (!(amt > 0)) return; book(state, from, -amt); book(state, to, amt); }
    public static void toPeople(World state, Kingdom k, double amt)
    {
        if (k == null || !Finite(amt)) return;
        k.coin ??= 0;
        if (amt < 0 && k.coin.Value + amt < 0) { coinWorld(state).created += -(k.coin.Value + amt); k.coin = 0; return; }
        k.coin += amt;
    }
    public static double silverOf(World state, Province p)
    {
        if (p.silver.HasValue) return p.silver.Value;
        uint h = Rng.HashString($"{(string.IsNullOrEmpty(state.seed) ? "imperium" : state.seed)}|silver|{p.id}");
        double u = (h % 100000) / 100000.0, v = ((h >> 7) % 100000) / 100000.0;
        double chance = COIN.silverChance.Has(p.terrain) ? COIN.silverChance[p.terrain] : 0.02;
        p.silver = u < chance ? Round((COIN.richness[0] + v * (COIN.richness[1] - COIN.richness[0])) * 100) / 100 : 0;
        return p.silver.Value;
    }
    public static double silverBase(World state, Province p, double miners)
    {
        double r = silverOf(state, p); if (r == 0) return 0;
        double C = Workforce.crowdOf(p, "iron_mine");
        return COIN.silverRate * r * C * (1 - JsMath.exp(-Math.Max(0, miners) / C)) * (1 + (p.buildings?["iron_mine"] ?? 0) * 0.08);
    }
    public static double silverMarginal(Province p, double miners)
    {
        double r = p.silver ?? 0; if (r == 0 || double.IsNaN(r)) return 0;
        return COIN.silverRate * r * JsMath.exp(-Math.Max(0, miners) / Workforce.crowdOf(p, "iron_mine")) * (1 + (p.buildings?["iron_mine"] ?? 0) * 0.08);
    }
    public static double coinFactor(Kingdom k) => k.coinFactor is double f && Finite(f) ? f : 1;
    static double coinOr0(Kingdom k) => k.coin is double c && !double.IsNaN(c) ? c : 0;

    public static void settleCoin(World state, Kingdom k)
    { using var __prof = Imperium.Core.Prof.S("settleCoin");
        var c = cx(state, k); var w = coinWorld(state);
        double d = Math.Max(0, k.res["gold"]) - Math.Max(0, c["mark"]);
        double toP = c["ex"] - d;
        if (toP > 1e-9) { toPeople(state, k, toP); k.spentHome = k.spentHome + toP; }
        else if (toP < -1e-9) { double take = Math.Min(-toP, Math.Max(0, coinOr0(k))); k.coin = coinOr0(k) - take; w.created += -toP - take; }
        c["mark"] = k.res["gold"]; c["ex"] = 0;
    }
    public static void coinDaily(World state, Kingdom k, KingdomStats s)
    { using var __prof = Imperium.Core.Prof.S("coinDaily");
        var w = coinWorld(state);
        if (k.coin == null) k.coin = w.ready ? 0 : s.value * 30 * COIN.startMonths;
        double worn = Math.Max(0, k.coin.Value) * COIN.wear / 365; k.coin -= worn; w.worn += worn;
        k.coinFactor = s.value > 0 ? Math.Max(0, k.coin.Value) * COIN.velocity / (30 * s.value) : 1;
        double money = Math.Max(0, k.coin.Value) + Math.Max(0, k.res["gold"]) * COIN.crownWeight; foreach (var pid in k.provinces) money += state.provinces[pid].purse;
        if (!(k.coinBase > 0))
        {
            if (!w.ready && s.valueBase > 0 && money > 0) { k.coinBase = money * COIN.velocity / (30 * s.valueBase); w.baseCoin += money; w.baseValue += s.valueBase; }
            else k.coinBase = w.@base > 0 ? w.@base : 1;
        }
        if (s.valueBase > 0)
        {
            double target = money * COIN.velocity / (30 * s.valueBase) / k.coinBase.Value;
            double cur = k.priceLevel is double pl && Finite(pl) ? pl : 1;
            k.priceLevel = Js.Min(COIN.priceMax, Js.Max(0.05, cur + (target - cur) * COIN.priceMove));
        }
    }
    public static double priceLevel(Kingdom k) => k?.priceLevel is double pl && Finite(pl) ? pl : 1;
    public static void collectTaxes(World state, Kingdom k, KingdomStats s)
    { using var __prof = Imperium.Core.Prof.S("collectTaxes");
        double baron = 0; foreach (var pid in k.provinces) baron += state.provinces[pid].stats?.baronGold ?? 0;
        double due = Math.Max(0, s.prod["gold"]) + baron, have = Math.Max(0, coinOr0(k));
        double f = due > have ? (due > 0 ? have / due : 0) : 1;
        if (f < 1)
        {
            s.prod["gold"] = s.prod["gold"] * f;
            foreach (var pid in k.provinces) { var e = state.provinces[pid].stats; if (e != null && e.baronGold != 0) e.baronGold *= f; }
        }
        k.coin = coinOr0(k) - due * f;
        book(state, k, s.prod["gold"]);
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.stats != null && p.stats.baronGold != 0) p.purse = p.purse + p.stats.baronGold; }
    }
    public static void mintSilver(World state, Kingdom k, KingdomStats s)
    { using var __prof = Imperium.Core.Prof.S("mintSilver");
        var w = coinWorld(state); double crown = 0, people = 0;
        foreach (var pid in k.provinces)
        {
            var e = state.provinces[pid].stats; double ag = e?.silver ?? 0; if (ag == 0) continue;
            double r = ag * COIN.royalty * (e.crownShare); crown += r; people += ag - r;
        }
        if (crown == 0 && people == 0) return;
        w.minted += crown + people; s.silver = crown + people;
        book(state, k, crown); toPeople(state, k, people);
    }
    public static void toPool(World state, double amt) { var w = coinWorld(state); if (AiDbg.C) Console.Error.WriteLine($"toPool {state.day} {Js.Str(amt)} {new System.Diagnostics.StackTrace().GetFrame(1).GetMethod().Name}"); w.pool += amt; }
    public static double merchantsCanPay(World state) { var w = coinWorld(state); return Math.Max(0, w.pool) + Math.Max(0, w.abroad ?? 0); }
    public static double fromPool(World state, double amt, bool force = false)
    {
        var w = coinWorld(state); if (!(amt > 0)) return 0;
        double own = Math.Min(amt, Math.Max(0, w.pool)); if (AiDbg.C) Console.Error.WriteLine($"fromPool {state.day} {Js.Str(amt)} {Js.Str(own)} {new System.Diagnostics.StackTrace().GetFrame(1).GetMethod().Name}"); w.pool -= own;
        double foreign = Math.Min(amt - own, Math.Max(0, w.abroad ?? 0)); if (foreign > 0) { w.abroad -= foreign; w.abroadIn += foreign; }
        w.lastForeign = own + foreign > 0 ? foreign / (own + foreign) : 0;
        double paid = own + foreign;
        if (force && paid < amt) { w.created += amt - paid; paid = amt; }
        return paid;
    }
    public static double poolDaily(World state, double drainValue, bool monthly)
    {
        var w = coinWorld(state);
        if (!w.ready) return 1;
        w.abroad ??= w.start * COIN.abroadStart;
        w.abroad += w.start * COIN.abroadIncome / 365;
        double pay = Math.Min(drainValue, Math.Max(0, w.abroad.Value));
        w.abroad -= pay; w.pool += pay; w.abroadIn += pay;
        if (AiDbg.C) Console.Error.WriteLine($"poolDaily {state.day} drain={Js.Str(drainValue)} pay={Js.Str(pay)} pool={Js.Str(w.pool)} abroad={Js.Str(w.abroad.Value)}");
        if (monthly)
        {
            double @out = Math.Max(0, w.pool) * COIN.poolLeak; w.pool -= @out; w.abroadOut += @out; w.abroad += @out;
            double back = Math.Max(0, w.pool) * COIN.poolSpend; double V = 0;
            foreach (var k in state.kingdoms) if (k.alive && k.stats?.value > 0) V += k.stats.value;
            if (back > 0 && V > 0) { foreach (var k in state.kingdoms) if (k.alive && k.stats?.value > 0) k.coin = coinOr0(k) + back * k.stats.value / V; w.pool -= back; }
        }
        return drainValue > 0 ? pay / drainValue : 1;
    }
    public static void toAbroad(World state, double amt) { var w = coinWorld(state); if (!(amt > 0)) return; w.abroadOut += amt; w.abroad = (w.abroad ?? 0) + amt; }
    public static void importsMonthly(World state, Kingdom k)
    {
        double c = coinFactor(k), H = Math.Max(0, coinOr0(k));
        if (H == 0) { k.lastImports = 0; k.lastWares = 0; return; }
        double wares = H * COIN.waresShare * Math.Min(1, c);
        k.coin -= wares; toPool(state, wares); k.lastWares = Round(wares);
        double spend = c > 1 ? (H - wares) * (1 - 1 / c) * COIN.importShare : 0;
        if (spend > 0) { k.coin -= spend; toAbroad(state, spend); }
        k.lastImports = Round(spend);
    }
    public static double exportEagerness(Kingdom k) => Math.Min(1, Math.Max(COIN.exportMin, coinFactor(k)));
    public static double moveProvinceCoin(World state, Province p, Kingdom O, Kingdom N)
    {
        if (O == null) return 0;
        double pop = Math.Max(1, O.stats?.pop ?? 0); double frac = Math.Min(1, Math.Max(0, p.pop / pop));
        double moved = Math.Max(0, coinOr0(O)) * frac;
        O.coin = coinOr0(O) - moved;
        double purse = Math.Max(0, p.purse);
        if (N != null) toPeople(state, N, moved + purse); else toPeople(state, O, moved + purse);
        return moved;
    }
    public static void dissolveCoin(World state, Kingdom K, int? by)
    {
        var w = coinWorld(state); var N = by != null ? state.kingdoms[by.Value] : null;
        var c = cx(state, K); double all = coinOr0(K) + Math.Max(0, c["mark"]) + c["ex"], pos = Math.Max(0, all);
        if (all < 0) w.created += -all;
        if (N != null && N.alive) toPeople(state, N, pos); else w.pool += pos;
        K.coin = 0; K.res["gold"] = 0; c["mark"] = 0; c["ex"] = 0;
    }
    public static void vaultDissolved(World state, Federation f)
    {
        double g = f.vault?.gold ?? 0; if (!(g > 0)) return;
        Kingdom K = null; foreach (var m in f.members) { var x = state.kingdoms[m]; if (x != null && x.alive) { K = x; break; } }
        if (K != null) book(state, K, g); else toPool(state, g);
        f.vault.gold = 0;
    }
    public static double worldCoin(World state)
    {
        double t = 0;
        foreach (var k in state.kingdoms) { if (!k.alive) continue; t += (k.cx != null ? Math.Max(0, k.cx["mark"]) + k.cx["ex"] : Math.Max(0, k.res["gold"])) + coinOr0(k); }
        foreach (var p in state.provinces) t += p.purse;
        if (state.federations != null) foreach (var f in state.federations) t += f.vault?.gold ?? 0;
        return t + (state.coin?.pool ?? 0);
    }
    public static double expectedCoin(World state) { var w = coinWorld(state); return w.start + w.minted + w.abroadIn - w.abroadOut - w.worn + w.created + w.voided; }
    public static void coinYearly(World state)
    { using var __prof = Imperium.Core.Prof.S("coinYearly");
        foreach (var k in state.kingdoms)
        {
            if (!k.alive || k.ledger == null) continue;
            var L = k.ledger; var P = k.ledgerYear ?? NumMap.Of(("income", 0), ("corruption", 0), ("spentHome", 0));
            k.lastYear = NumMap.Of(("income", L["income"] - P["income"]), ("corruption", L["corruption"] - P["corruption"]));
            k.ledgerYear = NumMap.Of(("income", L["income"]), ("corruption", L["corruption"]));
        }
    }
    public static void coinTickEnd(World state)
    { using var __prof = Imperium.Core.Prof.S("coinTickEnd");
        var w = coinWorld(state);
        if (!w.ready)
        {
            w.ready = true;
            double people = 0; foreach (var k in state.kingdoms) if (k.alive) people += Math.Max(0, coinOr0(k));
            w.pool = people * COIN.poolStart;
            w.@base = w.baseValue > 0 ? w.baseCoin * COIN.velocity / (30 * w.baseValue) : 1;
            w.start = worldCoin(state);
        }
    }
}
