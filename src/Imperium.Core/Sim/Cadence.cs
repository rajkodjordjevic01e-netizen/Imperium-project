namespace Imperium.Sim;

/// <summary>
/// When systems run, and which dice they roll.
/// Parity mode (simMode null): exactly 1.4.7 - every monthly system on the first day of the month, one shared dice stream.
/// Normal mode: each monthly system has its own day of the month and each realm its own bookkeeping day, so no day carries
/// the whole month; each system (and each realm inside it) rolls its own counter-based dice, so results do not depend on
/// the order realms are processed in (the precondition for running realms on several threads).
/// </summary>
public static class Cadence
{
    public static bool Normal(World s) => s.simMode == "normal";
    /// <summary>Experiment switches (env): IMP_STAGGER=0 keeps all monthly work on day 1; IMP_DICE=0 keeps one shared dice stream.</summary>
    static readonly HashSet<int> DiceSys = Environment.GetEnvironmentVariable("IMP_DICE_SYS") is string ds ? ds.Split(',').Select(int.Parse).ToHashSet() : null;
    static readonly Dictionary<string, int> DomOverride = Environment.GetEnvironmentVariable("IMP_DOM") is string dm ? dm.Split(',').Select(x => x.Split('=')).ToDictionary(x => x[0], x => int.Parse(x[1])) : new();
    /// <summary>A monthly system's day of the month in normal mode (IMP_DOM=name=day,... overrides, for experiments).</summary>
    public static int Dom(string system, int day) => DomOverride.TryGetValue(system, out var d) ? d : DomOverride.TryGetValue("*", out d) ? d : day;
    static readonly bool Stagger = Environment.GetEnvironmentVariable("IMP_STAGGER") != "0", OwnDice = Environment.GetEnvironmentVariable("IMP_DICE") != "0";
    public static int DayOfMonth(double day) { var (_, _, d) = Util.dateOf(day); return d - 1; }
    /// <summary>Monthly system with a fixed day of the month (0-27) in normal mode.</summary>
    public static bool Monthly(World s, int dom) => Normal(s) && Stagger ? DayOfMonth(s.day) == dom : Util.isMonthStart(s.day);
    /// <summary>The once-a-year run of a monthly system (its January run in normal mode).</summary>
    public static bool Yearly(World s, int dom) => Normal(s) && Stagger ? DayOfMonth(s.day) == dom && Util.monthOf(s.day) == 0 : s.day % DAYS_PER_YEAR == 0;
    /// <summary>A realm's own bookkeeping day of the month (upkeep, spoilage, trade, workforce) in normal mode.</summary>
    public static int RealmDay(int kid) => (kid * 11) % 28;
    public static bool RealmMonthly(World s, Kingdom k) => Normal(s) && Stagger ? DayOfMonth(s.day) == RealmDay(k.id) : Util.isMonthStart(s.day);

    // dice streams (normal mode); parity mode returns the shared stream
    public const int SYS_ECONOMY = 1, SYS_MILITARY = 2, SYS_FLEET = 3, SYS_ESPIONAGE = 4, SYS_DEATHS = 5, SYS_AITICK = 6, SYS_REVIEW = 7,
        SYS_ECON_MONTHLY = 8, SYS_LIFECYCLE = 9, SYS_NOBLES = 10, SYS_DEATHS2 = 11, SYS_REBELLION = 12, SYS_EVENTS = 13, SYS_BARBARIANS = 14,
        SYS_INDEPENDENTS = 15, SYS_DIPLOMACY = 16, SYS_CROWN = 17, SYS_OVERCAP = 18, SYS_CITYSTATES = 19, SYS_CONFED = 20;
    public static Rng Dice(World s, Rng shared, int sys, int sub = 0)
    {
        if (!Normal(s) || !OwnDice || DiceSys != null && !DiceSys.Contains(sys)) return shared;
        unchecked
        {
            ulong z = (ulong)Rng.HashString(s.seed ?? "") * 0x9E3779B97F4A7C15UL;
            z ^= (ulong)(long)s.day * 0xBF58476D1CE4E5B9UL; z = Mix(z);
            z ^= (ulong)(uint)sys * 0x94D049BB133111EBUL; z = Mix(z);
            z ^= (ulong)(uint)sub * 0x9E3779B97F4A7C15UL; z = Mix(z);
            return new Rng((uint)(z ^ (z >> 32)));
        }
    }
    static ulong Mix(ulong z) { unchecked { z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL; z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL; return z ^ (z >> 31); } }
}
