namespace Imperium.Data;

/// <summary>Functions exported by 1.4.7 data/*.js.</summary>
public static class Techs
{
    public static double techTotal(double L) => L <= 0 ? 0 : (1 - JsMath.pow(C.TECH_DIMINISH, L)) / (1 - C.TECH_DIMINISH);
    public static double techLevelFactor(double L) => JsMath.pow(C.TECH_DIMINISH, L - 1);
}

public static class Cultures
{
    static CULTURES_T cult(string c) => (c != null ? C.CULTURES[c] : null) ?? (c != null && C.LEGACY_CULTURE[c] != null ? C.CULTURES[C.LEGACY_CULTURE[c]] : null) ?? C.CULTURES["aurelian"];
    public static List<(double min, string title, string realm)> ranksOf(string c) => cult(c).ranks.Select(r => (Convert.ToDouble(r[0]), (string)r[1], (string)r[2])).ToList();
    public static string cultureTitle(string c, double rank = 0) { var R = cult(c).ranks; return (string)R[(int)Math.Max(0, Math.Min(R.Count - 1, rank))][1]; }
    public static string rankRealm(string c, double rank = 0) { var R = cult(c).ranks; return (string)R[(int)Math.Max(0, Math.Min(R.Count - 1, rank))][2]; }
    public static int rankBySize(string c, double provinces) { int r = 0; var R = cult(c).ranks; for (int i = 0; i < R.Count; i++) if (provinces >= Convert.ToDouble(R[i][0])) r = i; return r; }
    public static GENDER_LAW_T genderLawOf(string c) => (c != null ? C.GENDER_LAW[c] : null) ?? (c != null && C.LEGACY_CULTURE[c] != null ? C.GENDER_LAW[C.LEGACY_CULTURE[c]] : null) ?? new GENDER_LAW_T { women = "male" };
    public static string groupOf(string c)
    {
        if (c != null) { var x = C.CULTURES[c]; if (x?.group != null) return x.group; var l = C.LEGACY_CULTURE[c]; if (l != null && C.CULTURES[l]?.group != null) return C.CULTURES[l].group; }
        return "imperial";
    }
    public static CULTURES_pool_T poolOf(string c) => cult(c).pool;
}

public static class Buildings
{
    public static double levelScale(string b) { var d = b != null ? C.BUILDINGS[b] : null; return d == null ? 1 : Js.Or(d.per ?? 0, 1); }
    public static double maxLevelOf(string b, bool isCapital) => C.BUILDINGS[b].max + (isCapital ? C.CAPITAL_EXTRA : 0);
    public static double convertOldLevel(string b, double L, bool isCapital)
    {
        if (L == 0 || C.BUILDINGS[b] == null) return L;
        return Math.Min(maxLevelOf(b, isCapital), Math.Ceiling(L / levelScale(b) - 1e-9));
    }
}

public static class NoblesData
{
    public static double giftLoyalty(double g) => g >= 5000 ? 15 : g >= 2000 ? 10 : 5;
}

public static class Terrain
{
    public static string climateOf(double temp) => temp < 0.16 ? "arctic" : temp < 0.32 ? "cold" : temp < 0.66 ? "temperate" : temp < 0.82 ? "warm" : "hot";
}

public static class Units
{
    public static string trainBuildingOf(string type) => C.UNITS[type].trainAt ?? C.TRAIN_BUILDING[C.UNITS[type].cls];
    public static double gunpowderSlots(string type, double n) { var u = C.UNITS[type]; return u != null && u.gunpowder ? n * Js.Or(u.gpSlots ?? 0, 1) : 0; }
    public struct FortStats { public double wallHp, towers, garrisonCap, defBonus; }
    public static FortStats fortressStats(double level, double fortTech = 0, double terrainMod = 1)
    {
        if (level == 0) return new FortStats { wallHp = 0, towers = 0, garrisonCap = 300, defBonus = 1 };
        return new FortStats
        {
            wallHp = Js.Round(400 * JsMath.pow(1.75, level - 1) * (1 + 0.08 * fortTech) * terrainMod),
            towers = Js.Round(4 * level * level * (1 + 0.06 * fortTech)),
            garrisonCap = Js.Round(300 + 400 * level * JsMath.pow(1.3, level - 1)),
            defBonus = 1 + 0.2 * level,
        };
    }
}
