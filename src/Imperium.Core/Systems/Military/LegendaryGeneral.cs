using System.Runtime.CompilerServices;
using static Imperium.Data.C;

namespace Imperium.Sim;

/// <summary>
/// 2.2.3 Legendary General (Rajko 2026-12-11). A general who wins 5 battles in a row earns the trait "Legendary General":
/// +5% attack for his army, +10% morale for his own side at battle start (his aura) and -10% morale for the enemy at battle
/// start. ANY loss removes the title and its buff and resets the streak: he must win 5 in a row again.
/// Only worlds from map generator 2 (genVersion 4+); the trait never appears in parity worlds, so their battles are unchanged.
/// </summary>
public static class LegendaryGeneral
{
    public const string TRAIT = "legendary_general";
    public const int STREAK = 5;
    public const double ATT = 0.05, MORALE_AURA = 0.10, ENEMY_MORALE = 0.10, AI_EDGE = 1.15;

    [ModuleInitializer]
    internal static void Register()
    {
        if (!TRAITS.ContainsKey(TRAIT)) TRAITS[TRAIT] = new TRAITS_T { name = "Legendary General", general = NumMap.Of(("att", ATT)),
            desc = "Won 5 battles in a row: +5% attack, +10% morale for his army and -10% enemy morale at battle start. Lost with any defeat." };
    }
    public static bool has(Character c) => c?.traits != null && c.traits.Contains(TRAIT);
    /// <summary>Morale multiplier at battle start for a side led by `own` against a side led by `foe`.</summary>
    public static double moraleMult(Character own, Character foe) => (has(own) ? 1 + MORALE_AURA : 1) * (has(foe) ? 1 - ENEMY_MORALE : 1);
    /// <summary>How the AI rates an army led by a Legendary General (its own or an enemy's) when it weighs a battle.</summary>
    public static double edge(World s, Army a) => a?.general is int g && has(s.chars[g]) ? AI_EDGE : 1;

    /// <summary>After a battle: winners extend their streak (5 = the title), losers lose streak, title and buff.</summary>
    public static void afterBattle(World s, IEnumerable<int> winners, IEnumerable<int> losers)
    {
        if (s.genVersion < 4) return;
        foreach (var id in winners.Distinct())
        {
            var c = s.chars[id]; if (c?.alive != true) continue;
            c.winStreak++;
            if (c.winStreak >= STREAK && !has(c))
            {
                c.traits = new List<string>(c.traits ?? new()) { TRAIT }; History.bump(s, "legend.made");
                var K = s.K(c.kingdomId ?? -1);
                History.chronicle(s, "battle", $"{c.name} won {STREAK} battles in a row and is hailed a Legendary General.", K != null ? new[] { K.id } : new int[0], 2);
                if (K?.isPlayer == true) History.notify(s, $"{c.name} is now a Legendary General: +5% attack, +10% morale for his army, -10% enemy morale.", "good", "military");
            }
        }
        foreach (var id in losers.Distinct())
        {
            var c = s.chars[id]; if (c == null) continue;
            c.winStreak = 0;
            if (has(c))
            {
                c.traits = c.traits.Where(x => x != TRAIT).ToList(); History.bump(s, "legend.lost");
                var K = s.K(c.kingdomId ?? -1);
                if (c.alive && K?.isPlayer == true) History.notify(s, $"{c.name} was defeated and is no longer a Legendary General.", "bad", "military");
            }
        }
    }
}

public sealed partial class Character
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public int winStreak;
}
