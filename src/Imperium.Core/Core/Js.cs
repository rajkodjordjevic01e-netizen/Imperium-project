using System.Runtime.CompilerServices;

namespace Imperium.Core;

/// <summary>
/// JavaScript number semantics the 1.4.7 reference relies on. Every port of a JS formula uses these, so that
/// results match the reference bit for bit where JS and .NET differ (rounding, integer ops, modulo of negatives).
/// </summary>
public static class Js
{
    /// <summary>Math.round: halves round toward +infinity (C# Math.Round is banker's rounding).</summary>
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public static double Round(double x)
    {
        if (double.IsNaN(x) || double.IsInfinity(x)) return x;
        double f = Math.Floor(x);
        return x - f >= 0.5 ? f + 1 : f;
    }
    /// <summary>round(v, d) from core/util.js</summary>
    public static double Round(double v, int d) { double m = JsMath.pow(10, d); return Round(v * m) / m; }
    public static int RoundI(double x) => (int)Round(x);
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public static int Imul(int a, int b) => unchecked(a * b);
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public static uint Imul(uint a, uint b) => unchecked(a * b);
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public static double Clamp(double v, double a, double b) => v < a ? a : v > b ? b : v;
    /// <summary>JS % on doubles (sign of the dividend), same as C# % on doubles.</summary>
    public static double Mod(double a, double b) => a % b;
    /// <summary>x | 0 for doubles in int range</summary>
    public static int ToInt32(double x)
    {
        if (double.IsNaN(x) || double.IsInfinity(x)) return 0;
        double t = Math.Truncate(x);
        double m = t % 4294967296.0; if (m < 0) m += 4294967296.0;
        uint u = (uint)m; return unchecked((int)u);
    }
    public static double Max(params double[] xs) { double m = double.NegativeInfinity; foreach (var x in xs) { if (double.IsNaN(x)) return double.NaN; if (x > m) m = x; } return m; }
    public static double Min(params double[] xs) { double m = double.PositiveInfinity; foreach (var x in xs) { if (double.IsNaN(x)) return double.NaN; if (x < m) m = x; } return m; }
    /// <summary>Math.max(a,b) with JS NaN propagation.</summary>
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public static double Max(double a, double b) => double.IsNaN(a) || double.IsNaN(b) ? double.NaN : (a > b ? a : b);
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public static double Min(double a, double b) => double.IsNaN(a) || double.IsNaN(b) ? double.NaN : (a < b ? a : b);
    /// <summary>x || d for numbers: 0 and NaN fall back.</summary>
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public static double Or(double x, double d) => x == 0 || double.IsNaN(x) ? d : x;
    public static bool Finite(double x) => !double.IsNaN(x) && !double.IsInfinity(x);
    /// <summary>Number.prototype.toFixed for display strings.</summary>
    public static string ToFixed(double x, int d) => x.ToString("F" + d, System.Globalization.CultureInfo.InvariantCulture);
    /// <summary>String(n) for numbers as shown in text.</summary>
    /// <summary>JS Number.prototype.toString(): shortest round-trip digits, plain notation for 1e-7 &lt; |x| &lt; 1e21.</summary>
    public static string Str(double x)
    {
        if (double.IsNaN(x)) return "NaN";
        if (double.IsInfinity(x)) return x > 0 ? "Infinity" : "-Infinity";
        if (x == 0) return "0";
        if (x == Math.Floor(x) && Math.Abs(x) < 9e15) return ((long)x).ToString(System.Globalization.CultureInfo.InvariantCulture);
        string r = Math.Abs(x).ToString("R", System.Globalization.CultureInfo.InvariantCulture);
        string mant = r; int exp = 0; int ei = r.IndexOfAny(new[] { 'E', 'e' });
        if (ei >= 0) { mant = r.Substring(0, ei); exp = int.Parse(r.Substring(ei + 1), System.Globalization.CultureInfo.InvariantCulture); }
        int dot = mant.IndexOf('.'); string digits = dot >= 0 ? mant.Remove(dot, 1) : mant; int intLen = dot >= 0 ? dot : mant.Length;
        int lead = 0; while (lead < digits.Length - 1 && digits[lead] == '0') lead++;
        digits = digits.Substring(lead); intLen -= lead; digits = digits.TrimEnd('0'); if (digits.Length == 0) digits = "0";
        int k = digits.Length, n = intLen + exp; // value = 0.digits * 10^n
        string o;
        if (k <= n && n <= 21) o = digits + new string('0', n - k);
        else if (0 < n && n <= 21) o = digits.Substring(0, n) + "." + digits.Substring(n);
        else if (-6 < n && n <= 0) o = "0." + new string('0', -n) + digits;
        else { int e = n - 1; o = digits.Substring(0, 1) + (k > 1 ? "." + digits.Substring(1) : "") + "e" + (e >= 0 ? "+" : "-") + Math.Abs(e).ToString(System.Globalization.CultureInfo.InvariantCulture); }
        return x < 0 ? "-" + o : o;
    }
    public static double Hypot(double a, double b) => JsMath.hypot(a, b);
    /// <summary>JS for-of over an array: by index with the live length (sees pushes and splices made in the loop).</summary>
    public static IEnumerable<T> Live<T>(List<T> l) { for (int i = 0; i < l.Count; i++) yield return l[i]; }
    /// <summary>Array.prototype.sort with a comparator: stable; an element of the right run goes first only when cmp(right, left) &lt; 0 (as V8's TimSort).</summary>
    public static void JsSort<T>(List<T> l, Comparison<T> cmp)
    {
        if (l.Count < 2) return;
        var a = l.ToArray(); var tmp = new T[a.Length];
        for (int w = 1; w < a.Length; w *= 2)
        {
            for (int lo = 0; lo < a.Length; lo += 2 * w)
            {
                int mid = Math.Min(lo + w, a.Length), hi = Math.Min(lo + 2 * w, a.Length), i = lo, j = mid, k = lo;
                while (i < mid && j < hi) tmp[k++] = cmp(a[j], a[i]) < 0 ? a[j++] : a[i++];
                while (i < mid) tmp[k++] = a[i++];
                while (j < hi) tmp[k++] = a[j++];
            }
            (a, tmp) = (tmp, a);
        }
        for (int i = 0; i < a.Length; i++) l[i] = a[i];
    }
}
