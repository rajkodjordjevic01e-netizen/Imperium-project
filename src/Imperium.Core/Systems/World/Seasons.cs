namespace Imperium.Sim;

/// <summary>world/seasons.js (1.1): harvests, marching, attrition, storms and battle weather by season and climate.</summary>
public static class Seasons
{
    public static readonly string[] SEASON_IDS = { "winter", "spring", "summer", "autumn" };
    static readonly string[] MONTH_SEASON = { "winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter" };
    public static string seasonOf(double day) => MONTH_SEASON[monthOf(day)];
    static string cl(Province p) => p?.climate ?? "temperate";
    public static double foodSeason(World state, Province p) => SEASON_FX.food[seasonOf(state.day)].Get(cl(p), 1);
    public static double moveSeason(World state, Province p) => SEASON_FX.move[seasonOf(state.day)].Get(cl(p), 1);
    public static double winterAttrition(World state, Province p, Kingdom k = null)
    {
        var s = seasonOf(state.day);
        if ((s == "winter" && (k?.mods?["noWinterAttrition"] ?? 0) != 0) || (s == "summer" && (k?.mods?["noHeatAttrition"] ?? 0) != 0)) return 0;
        var t = SEASON_FX.attrition[s]; return t == null ? 0 : Or(t[cl(p)], 0);
    }
    public static string battleWeather(World state, Province p, Rng rng) => weatherRoll(seasonOf(state.day), cl(p), rng);
    public static string weatherRoll(string s, string climate, Rng rng)
    {
        double b = climate switch { "arctic" => 0.1, "cold" => 0.2, "temperate" => 0.18, "warm" => 0.1, "hot" => 0.04, _ => 0.15 };
        if (s == "winter" && (climate == "arctic" || climate == "cold") && rng.Chance(0.55)) return "snow";
        return rng.Chance(Math.Min(0.8, b * SEASON_FX.rain.Get(s, 1))) ? "rain" : "clear";
    }
}
