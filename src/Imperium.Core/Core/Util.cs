namespace Imperium.Core;

/// <summary>core/util.js: calendar (365-day year from 879, real month lengths), resource bag helpers, formatting.</summary>
public static class Util
{
    public const int DPY = 365, DPM = 30;
    static readonly int[] MonthDays = { 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 };
    static readonly int[] MonthStart = new int[12];
    static readonly int[] MonthOfDoy = new int[365];
    public static readonly string[] MonthNames = { "Frostmoon", "Thawmoon", "Seedmoon", "Bloommoon", "Greenmoon", "Sunmoon", "Highsun", "Harvestmoon", "Reapmoon", "Leafmoon", "Mistmoon", "Darkmoon" };
    public const int StartYear = 879;
    public static readonly string[] RES5 = { "food", "wood", "stone", "iron", "gold" };
    public static readonly string[] GOODS4 = { "food", "wood", "stone", "iron" };
    static Util()
    {
        int a = 0; for (int m = 0; m < 12; m++) { MonthStart[m] = a; for (int i = 0; i < MonthDays[m]; i++) MonthOfDoy[a + i] = m; a += MonthDays[m]; }
    }
    public static int Doy(double day) { int d = (int)(((day % DPY) + DPY) % DPY); return d; }
    public static int monthOf(double day) => MonthOfDoy[Doy(day)];
    public static bool isMonthStart(double day) { int d = Doy(day); return MonthStart[MonthOfDoy[d]] == d; }
    public static (int year, int month, int day) dateOf(double day)
    {
        int y = (int)Math.Floor(day / DPY), d0 = Doy(day), m = MonthOfDoy[d0];
        return (StartYear + y, m, d0 - MonthStart[m] + 1);
    }
    public static string fmtDate(double day) { var t = dateOf(day); return $"{t.day} {MonthNames[t.month]} {t.year}"; }
    public static string fmtNum(double n)
    {
        if (double.IsNaN(n)) return "–";
        double a = Math.Abs(n);
        if (a >= 1e6) return ToFixed(n / 1e6, a >= 1e7 ? 1 : 2) + "M";
        if (a >= 1e4) return ToFixed(n / 1e3, a >= 1e5 ? 0 : 1) + "k";
        if (a >= 100) return Str(Round(n));
        return Str(Round(n * 10) / 10);
    }
    static string ToFixed(double x, int d) => Js.ToFixed(x, d);
    static string Str(double x) => Js.Str(x);
    static double Round(double x) => Js.Round(x);
    public static bool aiControlled(Imperium.Sim.Kingdom k) => k != null && (!k.isPlayer || k.autoManage);

    public static NumMap addRes(NumMap a, NumMap b, double mult = 1) { foreach (var kv in b) a[kv.Key] = a[kv.Key] + kv.Value * mult; return a; }
    public static bool hasRes(NumMap stock, NumMap cost, double mult = 1) { foreach (var kv in cost) if (stock[kv.Key] < kv.Value * mult - 1e-9) return false; return true; }
    public static void payRes(NumMap stock, NumMap cost, double mult = 1) { foreach (var kv in cost) stock[kv.Key] = stock[kv.Key] - kv.Value * mult; }
    public static NumMap scaleRes(NumMap cost, double m) { var o = new NumMap(); foreach (var kv in cost) o[kv.Key] = Js.Round(kv.Value * m); return o; }
}
