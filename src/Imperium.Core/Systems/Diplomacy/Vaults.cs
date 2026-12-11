namespace Imperium.Sim;

/// <summary>
/// 2.2 The Federation Vault is a building on one tile (Rajko 2026-12-11). The first president builds it in its capital and
/// it stays there even when the presidency passes on. It is a special siege target: once enemies hold its province, the
/// vault still holds out behind its own walls (three times the strength of a fortress of the province's level, at least 4,
/// and siege damage counts half) with a small guard (150 + 30 per vault level) and the province's fortress defence bonus,
/// and supplies for 120 days. When it falls, the captor loots 50% of the gold, the rest is lost (scattered into the
/// world's coin) and the federation rebuilds it at level 1 in the current president's capital. The same happens if a peace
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

    /// <summary>Places a vault that has no site yet (a new federation, or one from before 2.2) in the president's capital.</summary>
    public static void ensure(World s, Federation f)
    {
        if (!on(s) || f.vault == null || f.vault.pid != null) return;
        var P = s.K(f.leader); if (P?.alive != true) return;
        build(s, f, P.capital);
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
    /// <summary>The vault falls to `by`: 50% loot, the rest lost, rebuilt at level 1 in the president's capital.</summary>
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
        int home = P != null && s.provinces[P.capital].controller == P.id ? P.capital : f.members.Select(m => s.K(m)).Where(k => k?.alive == true && s.provinces[k.capital].controller == k.id).Select(k => k.capital).FirstOrDefault(-1);
        if (home >= 0)
        {
            if (P != null) { double cost = FED.cost[0]; Coin.book(s, P, -cost); Coin.toPeople(s, P, cost); }
            build(s, f, home);
        }
    }
    /// <summary>A member that hosts the vault leaves in peace: the vault moves to the president's capital, gold and all.</summary>
    public static void relocate(World s, Federation f)
    {
        var P = s.K(f.leader); if (P?.alive != true) return;
        double lvl = f.vault.level; build(s, f, P.capital); f.vault.level = lvl;
    }
    /// <summary>Monthly: a vault whose province a peace handed outside the federation is lost the same way.</summary>
    public static void monthly(World s, Federation f)
    {
        if (!on(s)) return;
        ensure(s, f);
        var p = site(s, f); if (p == null) { ensure(s, f); return; }
        if (p.owner is not int o || !f.members.Contains(o)) capture(s, f, p.owner, "took");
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
}
