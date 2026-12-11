namespace Imperium.Sim;

/// <summary>
/// 2.2 The Federation Vault is a building on one tile (Rajko 2026-12-11). 2.2.1 hotfix (Rajko): it may stand in ANY province
/// of the president except a capital, and that province carries the trait "Federation Vault". The AI (and the first
/// placement for the player) picks the strongest non-capital province: highest fortress, then inland, then most people.
/// The president may move it to another of its non-capital provinces (cost: a level-1 vault, once a year; gold kept). It
/// stays there even when the presidency passes on. It is a special siege target: once enemies hold its province, the
/// vault still holds out behind its own walls (three times the strength of a fortress of the province's level, at least 4,
/// and siege damage counts half) with a small guard (150 + 30 per vault level) and the province's fortress defence bonus,
/// and supplies for 120 days. When it falls, the captor loots 50% of the gold, the rest is lost (scattered into the
/// world's coin) and the federation rebuilds it at level 1 in the president's best non-capital province. The same happens if a peace
/// hands its province to a realm outside the federation.
/// When a federation ends (2.2 split): the vault's gold and its army are divided EQUALLY among the members; soldiers go
/// home as people, spread evenly over every province of each member (noble units back to the nobility).
/// Only worlds from map generator 2 (genVersion 4+); older worlds keep the 1.4.7 vault.
/// </summary>
public static class Vaults
{
    public const double WALL_MULT = 3, MIN_FORT = 4, DAMAGE_SHARE = 0.5, GUARD_BASE = 150, GUARD_PER_LEVEL = 30, SUPPLIES = 120, LOOT = 0.5, REPAIR = 0.02, ASSAULT_RATIO = 1.2;
    public static bool on(World s) => s != null && s.genVersion >= 4;
    public static Province site(World s, Federation f) => f?.vault?.pid is int pid && pid >= 0 && pid < s.provinces.Count ? s.provinces[pid] : null;
    public static Federation fedAt(World s, int pid) { if (s.federations == null) return null; foreach (var f in s.federations) if (f.vault?.pid == pid) return f; return null; }
    public static double wallMax(World s, Province p) => WALL_MULT * Units.fortressStats(Math.Max(MIN_FORT, Economy.lvl(p, "fortress"))).wallHp;
    public static NumMap fullGuard(Federation f) { double n = GUARD_BASE + GUARD_PER_LEVEL * Math.Max(1, f.vault.level); return NumMap.Of(("spearman", Math.Round(n * 2 / 3)), ("archer", Math.Round(n / 3))); }

    public const string TRAIT = "Federation Vault";
    public const double MOVE_DAYS = 365;
    public static double moveCost => FED.cost[0];
    /// <summary>The province trait (2.2.1): "Federation Vault" where a vault stands, otherwise null.</summary>
    public static string trait(World s, Province p) => fedAt(s, p.id) != null ? TRAIT : null;
    static bool anyCapital(World s, int pid) { foreach (var k in s.kingdoms) if (k != null && k.alive && k.capital == pid) return true; return false; }
    /// <summary>A province of k where a vault may stand: owned and held by k, not a capital, no other vault there.</summary>
    public static bool fits(World s, Kingdom k, Province p, Federation f = null) => p.owner == k.id && p.controller == k.id && !anyCapital(s, p.id) && (fedAt(s, p.id) is not Federation o || o == f);
    /// <summary>The AI's pick: highest fortress, then inland (no foreign neighbour), then most people.</summary>
    public static Province bestSite(World s, Kingdom k, Federation f = null)
    {
        if (k?.alive != true) return null;
        Province best = null; double bs = double.MinValue;
        foreach (var pid in k.provinces)
        {
            var p = s.provinces[pid]; if (!fits(s, k, p, f)) continue;
            bool inland = p.neighbors.All(n => s.provinces[n.id].owner is not int o || o == k.id || (f != null && f.members.Contains(o)));
            double sc = Economy.lvl(p, "fortress") * 1e7 + (inland ? 1e6 : 0) + Math.Min(999999, p.pop);
            if (sc > bs) { bs = sc; best = p; }
        }
        return best;
    }
    static Province siteFor(World s, Federation f, int exclude = -1)
    {
        var p = f.leader != exclude ? bestSite(s, s.K(f.leader), f) : null; if (p != null) return p;
        foreach (var m in f.members) { if (m == f.leader || m == exclude) continue; p = bestSite(s, s.K(m), f); if (p != null) return p; }
        return null;
    }
    /// <summary>Places a vault that has no site yet (a new federation, one from before 2.2, or after a fall).</summary>
    public static void ensure(World s, Federation f)
    {
        if (!on(s) || f.vault == null || f.vault.pid != null) return;
        var p = siteFor(s, f); if (p == null) return;
        build(s, f, p.id);
    }
    public static Res canMove(World s, Kingdom k, Province p)
    {
        var f = Treaties.federationOf(s, k.id);
        if (!on(s) || f?.vault == null) return Res.No("You are not in a federation.");
        if (f.leader != k.id) return Res.No("Only the federation's president can place the vault.");
        if (f.vault.pid == p.id) return Res.No("The vault already stands here.");
        if (anyCapital(s, p.id)) return Res.No("The vault cannot be built in a capital.");
        if (!fits(s, k, p, f)) return Res.No("Needs a province you own and hold.");
        if (f.vault.siegeBy != null) return Res.No("The vault is under siege.");
        if (f.vault.moved is double mv && s.day - mv < MOVE_DAYS) return Res.No("The vault was moved less than a year ago.");
        double cost = FED.cost[0]; if (k.res["gold"] < cost) return Res.No($"Requires {Str(cost)} gold.");
        return Res.Ok();
    }
    /// <summary>The president moves the vault (2.2.1): pays a level-1 vault, keeps the gold and the level.</summary>
    public static Res move(World s, Kingdom k, Province p)
    {
        var r = canMove(s, k, p); if (!r.ok) return r;
        var f = Treaties.federationOf(s, k.id); double cost = FED.cost[0];
        Coin.book(s, k, -cost); Coin.toPeople(s, k, cost);
        double lvl = f.vault.level; build(s, f, p.id); f.vault.level = lvl; f.vault.moved = s.day;
        History.bump(s, "fed.vaultMoves", 1, k);
        return Res.Ok($"The vault of the {f.name} now stands in {p.name}.");
    }
    static void build(World s, Federation f, int pid)
    {
        var p = s.provinces[pid];
        f.vault.pid = pid; f.vault.wallHp = wallMax(s, p); f.vault.guard = fullGuard(f); f.vault.supplies = SUPPLIES; f.vault.siegeBy = null;
        History.chronicle(s, "federation", $"The vault of the {f.name} stands in {p.name}.", f.members, 1);
    }
    static bool hostileToFed(World s, Federation f, int kid) => kid != BARBARIAN && !f.members.Contains(kid) && f.members.Any(m => Wars.isAtWar(s, kid, m));

    /// <summary>Daily: the vault siege. Runs after the province sieges.</summary>
    public static void daily(World s, Rng rng)
    {
        if (!on(s) || s.federations == null || s.federations.Count == 0) return;
        foreach (var f in s.federations.ToList())
        {
            var p = site(s, f); if (p == null || f.vault == null) continue;
            var v = f.vault;
            var att = p.controller is int ctl && hostileToFed(s, f, ctl) ? Armies.armiesAt(s, p.id).Where(a => a.owner == ctl || (a.owner >= 0 && Wars.isAtWar(s, a.owner, p.owner ?? -1) && Treaties.alliesOf(s, ctl).Contains(a.owner))).Where(a => Combat.unitCount(a.units) > 0).ToList() : new List<Army>();
            if (att.Count == 0)
            {
                if (v.siegeBy != null) { v.siegeBy = null; v.supplies = SUPPLIES; }
                double mx = wallMax(s, p); v.wallHp = Math.Min(mx, (v.wallHp ?? mx) + mx * REPAIR);
                var full = fullGuard(f); foreach (var kv in full) v.guard[kv.Key] = Math.Min(kv.Value, v.guard.Get(kv.Key, 0) + Math.Ceiling(kv.Value * 0.05));
                continue;
            }
            int by = att[0].owner;
            if (v.siegeBy == null) { v.siegeBy = by; History.chronicle(s, "siege", $"{s.kingdoms[by].name} besieged the vault of the {f.name} in {p.name}.", new[] { by, f.leader }, 2); History.bump(s, "fed.vaultSieges", 1, s.kingdoms[by]); }
            var mods = s.kingdoms[by].mods;
            double dmg = 0; foreach (var a in att) foreach (var kv in a.units) dmg += (UNITS[kv.Key].wallDmg ?? 0) * kv.Value;
            dmg *= (1 + Or(mods.Get("siegeDmg", 0), 0)) * DAMAGE_SHARE;
            v.wallHp = Math.Max(0, (v.wallHp ?? 0) - dmg);
            v.supplies = (v.supplies ?? SUPPLIES) - 1;
            double fl = Economy.lvl(p, "fortress");
            double attStr = 0; foreach (var a in att) attStr += Combat.strength(a.units, mods);
            var defK = s.K(f.leader);
            double defStr = Combat.strength(v.guard, defK?.mods ?? new NumMap()) * Units.fortressStats(fl).defBonus * (v.wallHp > 0 ? 1.8 : 1);
            if (v.supplies <= 0 || Combat.unitCount(v.guard) <= 0) { capture(s, f, by, "starved out"); continue; }
            if (v.wallHp <= 0 && attStr > defStr * ASSAULT_RATIO)
            {
                double loss = Math.Min(0.15, 0.1 * defStr / Math.Max(1, attStr));
                foreach (var a in att) foreach (var t in a.units.Keys()) a.units[t] = Math.Floor(a.units[t] * (1 - loss));
                capture(s, f, by, "stormed");
            }
        }
    }
    /// <summary>The vault falls to `by`: 50% loot, the rest lost, rebuilt at level 1 in the president's best non-capital province.</summary>
    public static void capture(World s, Federation f, int? by, string how)
    {
        var v = f.vault; var p = site(s, f);
        double g = Math.Max(0, v.gold), loot = Math.Round(g * LOOT);
        var B = by is int b && b >= 0 ? s.K(b) : null;
        if (B != null) Coin.book(s, B, loot); else Coin.toPool(s, loot);
        Coin.toPool(s, g - loot);
        v.gold = 0; v.deposits = new IdMap<double>(); v.voluntary = new IdMap<double>(); v.looted = s.day; v.level = 1;
        History.chronicle(s, "federation", $"{(B?.name ?? "Enemies")} {how} the vault of the {f.name} in {p?.name} and carried off {Str(loot)} gold; the rest is lost.", by is int bb && bb >= 0 ? new[] { bb, f.leader } : new[] { f.leader }, 3);
        History.bump(s, "fed.vaultsTaken", 1, B);
        v.pid = null;
        var P = s.K(f.leader);
        var home = siteFor(s, f);
        if (home != null)
        {
            if (P != null) { double cost = FED.cost[0]; Coin.book(s, P, -cost); Coin.toPeople(s, P, cost); }
            build(s, f, home.id);
        }
    }
    /// <summary>A member that hosts the vault leaves in peace: the vault moves to the president's best non-capital province, gold and all.</summary>
    public static void relocate(World s, Federation f, int exclude = -1)
    {
        var p = siteFor(s, f, exclude); if (p == null) { f.vault.pid = null; return; }
        double lvl = f.vault.level; build(s, f, p.id); f.vault.level = lvl;
    }
    /// <summary>Monthly: a vault whose province a peace handed outside the federation is lost the same way.</summary>
    public static void monthly(World s, Federation f)
    {
        if (!on(s)) return;
        ensure(s, f);
        var p = site(s, f); if (p == null) { ensure(s, f); return; }
        if (p.owner is not int o || !f.members.Contains(o)) capture(s, f, p.owner, "took");
        else if (anyCapital(s, p.id) && f.vault.siegeBy == null) relocate(s, f); // 2.2.1: never in a capital (also moves 2.2 saves' vaults out)
    }

    /// <summary>2.2 split: the vault and the army are divided equally among the members.</summary>
    public static void split(World s, Federation f)
    {
        var mem = f.members.Where(m => s.K(m)?.alive == true).ToList();
        double g = Math.Max(0, f.vault?.gold ?? 0);
        if (mem.Count == 0) { Coin.toPool(s, g); if (f.vault != null) f.vault.gold = 0; }
        else
        {
            double each = Math.Floor(g / mem.Count), paid = 0;
            foreach (var m in mem) { Coin.book(s, s.kingdoms[m], each); paid += each; }
            Coin.toPool(s, g - paid); f.vault.gold = 0;
        }
        var a = Subjects.fedArmy(s, f);
        if (a != null && a.fed == f.id && mem.Count > 0)
        {
            foreach (var kv in a.units)
            {
                if (kv.Key == "bodyguard" || kv.Value <= 0) continue;
                double men = kv.Value * UNITS[kv.Key].pop / mem.Count; bool noble = Strata.isNobleUnit(kv.Key);
                foreach (var m in mem)
                {
                    var K = s.kingdoms[m]; if (K.provinces.Count == 0) continue;
                    double per = men / K.provinces.Count;
                    foreach (var pid in K.provinces) { var q = s.provinces[pid]; q.pop += per; if (noble) q.nobles = Strata.nobles(q) + per; }
                }
            }
            History.bump(s, "fed.armySplit", Combat.unitCount(a.units));
        }
        Subjects.disbandFedArmy(s, f);
    }
}

public sealed partial class Vault
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public int? pid;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public double? wallHp;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public NumMap guard;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public double? supplies;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public int? siegeBy;
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public double? moved;
}
