using System.Runtime.CompilerServices;
namespace Imperium.Core;

/// <summary>
/// Bit-exact ports of V8's Math functions (src/base/ieee754.cc, fdlibm-derived; builtins/math.tq for hypot), so the
/// simulation gives the same last digit as 1.4.7 in node and the same result on every OS (.NET's Math.Pow/Exp/Log
/// come from the platform C library and differ between Linux and Windows).
/// </summary>
public static class JsMath
{
    [MethodImpl(MethodImplOptions.AggressiveInlining)] static int Hi(double d) => (int)(BitConverter.DoubleToInt64Bits(d) >> 32);
    [MethodImpl(MethodImplOptions.AggressiveInlining)] static uint Lo(double d) => (uint)BitConverter.DoubleToInt64Bits(d);
    [MethodImpl(MethodImplOptions.AggressiveInlining)] static double Make(int hi, uint lo) => BitConverter.Int64BitsToDouble(((long)hi << 32) | lo);
    [MethodImpl(MethodImplOptions.AggressiveInlining)] static double SetHi(double d, int hi) => Make(hi, Lo(d));
    [MethodImpl(MethodImplOptions.AggressiveInlining)] static double SetLo(double d, uint lo) => Make(Hi(d), lo);

    // ---------------------------------------------------------------- exp
    static readonly double[] halF = { 0.5, -0.5 }, ln2HI = { 6.93147180369123816490e-01, -6.93147180369123816490e-01 }, ln2LO = { 1.90821492927058770002e-10, -1.90821492927058770002e-10 };
    public static double exp(double x)
    {
        const double one = 1.0, o_threshold = 7.09782712893383973096e+02, u_threshold = -7.45133219101941108420e+02, invln2 = 1.44269504088896338700e+00,
            P1 = 1.66666666666666019037e-01, P2 = -2.77777777770155933842e-03, P3 = 6.61375632143793436117e-05, P4 = -1.65339022054652515390e-06, P5 = 4.13813679705723846039e-08,
            E = 2.718281828459045, huge = 1.0e+300, twom1000 = 9.33263618503218878990e-302, two1023 = 8.988465674311579539e307;
        double y, hi = 0.0, lo = 0.0, c, t, twopk;
        int k = 0, xsb; uint hx = (uint)Hi(x);
        xsb = (int)((hx >> 31) & 1); hx &= 0x7FFFFFFF;
        if (hx >= 0x40862E42)
        {
            if (hx >= 0x7FF00000) { uint lx = Lo(x); if (((hx & 0xFFFFF) | lx) != 0) return x + x; return xsb == 0 ? x : 0.0; }
            if (x > o_threshold) return huge * huge;
            if (x < u_threshold) return twom1000 * twom1000;
        }
        if (hx > 0x3FD62E42)
        {
            if (hx < 0x3FF0A2B2) { if (x == 1.0) return E; hi = x - ln2HI[xsb]; lo = ln2LO[xsb]; k = 1 - xsb - xsb; }
            else { k = (int)(invln2 * x + halF[xsb]); t = k; hi = x - t * ln2HI[0]; lo = t * ln2LO[0]; }
            x = hi - lo;
        }
        else if (hx < 0x3E300000) { if (huge + x > one) return one + x; }
        else k = 0;
        t = x * x;
        twopk = k >= -1021 ? Make(0x3FF00000 + (int)((uint)k << 20), 0) : Make(0x3FF00000 + (int)((uint)(k + 1000) << 20), 0);
        c = x - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
        if (k == 0) return one - ((x * c) / (c - 2.0) - x);
        y = one - ((lo - (x * c) / (2.0 - c)) - hi);
        if (k >= -1021) { if (k == 1024) return y * 2.0 * two1023; return y * twopk; }
        return y * twopk * twom1000;
    }

    // ---------------------------------------------------------------- log2 (ieee754.cc, FreeBSD e_log2.c + k_log.h)
    public static double log2(double x)
    {
        const double two54 = 1.80143985094819840000e+16, ivln2hi = 1.44269504072144627571e+00, ivln2lo = 1.67517131648865118353e-10,
            Lg1 = 6.666666666666735130e-01, Lg2 = 3.999999999940941908e-01, Lg3 = 2.857142874366239149e-01, Lg4 = 2.222219843214978396e-01,
            Lg5 = 1.818357216161805012e-01, Lg6 = 1.531383769920937332e-01, Lg7 = 1.479819860511658591e-01;
        int hx = Hi(x); uint lx = Lo(x); int k = 0;
        if (hx < 0x00100000)
        {
            if (((hx & 0x7fffffff) | (int)lx) == 0) return double.NegativeInfinity;
            if (hx < 0) return double.NaN;
            k -= 54; x *= two54; hx = Hi(x);
        }
        if (hx >= 0x7ff00000) return x + x;
        if (hx == 0x3ff00000 && lx == 0) return 0.0;
        k += (hx >> 20) - 1023;
        hx &= 0x000fffff;
        int i = (hx + 0x95f64) & 0x100000;
        x = SetHi(x, hx | (i ^ 0x3ff00000));
        k += i >> 20;
        double y = k;
        double f = x - 1.0, hfsq = 0.5 * f * f;
        double s = f / (2.0 + f), z = s * s, w = z * z;
        double t1 = w * (Lg2 + w * (Lg4 + w * Lg6)), t2 = z * (Lg1 + w * (Lg3 + w * (Lg5 + w * Lg7)));
        double r = s * (0.5 * f * f + (t2 + t1));
        double hi = f - hfsq; hi = SetLo(hi, 0);
        double lo = (f - hi) - hfsq + r;
        double val_hi = hi * ivln2hi, val_lo = (lo + hi) * ivln2lo + lo * ivln2hi;
        double ww = y + val_hi;
        val_lo += (y - ww) + val_hi;
        val_hi = ww;
        return val_lo + val_hi;
    }

    // ---------------------------------------------------------------- log
    public static double log(double x)
    {
        const double ln2_hi = 6.93147180369123816490e-01, ln2_lo = 1.90821492927058770002e-10, two54 = 1.80143985094819840000e+16,
            Lg1 = 6.666666666666735130e-01, Lg2 = 3.999999999940941908e-01, Lg3 = 2.857142874366239149e-01, Lg4 = 2.222219843214978396e-01,
            Lg5 = 1.818357216161805012e-01, Lg6 = 1.531383769920937332e-01, Lg7 = 1.479819860511658591e-01, zero = 0.0;
        double hfsq, f, s, z, R, w, t1, t2, dk; int k, hx, i, j; uint lx;
        hx = Hi(x); lx = Lo(x);
        k = 0;
        if (hx < 0x00100000)
        {
            if (((hx & 0x7FFFFFFF) | (int)lx) == 0) return double.NegativeInfinity;
            if (hx < 0) return double.NaN;
            k -= 54; x *= two54; hx = Hi(x);
        }
        if (hx >= 0x7FF00000) return x + x;
        k += (hx >> 20) - 1023;
        hx &= 0x000FFFFF;
        i = (hx + 0x95F64) & 0x100000;
        x = SetHi(x, hx | (i ^ 0x3FF00000));
        k += i >> 20;
        f = x - 1.0;
        if ((0x000FFFFF & (2 + hx)) < 3)
        {
            if (f == zero) { if (k == 0) return zero; dk = k; return dk * ln2_hi + dk * ln2_lo; }
            R = f * f * (0.5 - 0.33333333333333333 * f);
            if (k == 0) return f - R;
            dk = k; return dk * ln2_hi - ((R - dk * ln2_lo) - f);
        }
        s = f / (2.0 + f); dk = k; z = s * s; i = hx - 0x6147A; w = z * z; j = 0x6B851 - hx;
        t1 = w * (Lg2 + w * (Lg4 + w * Lg6));
        t2 = z * (Lg1 + w * (Lg3 + w * (Lg5 + w * Lg7)));
        i |= j; R = t2 + t1;
        if (i > 0)
        {
            hfsq = 0.5 * f * f;
            if (k == 0) return f - (hfsq - s * (hfsq + R));
            return dk * ln2_hi - ((hfsq - (s * (hfsq + R) + dk * ln2_lo)) - f);
        }
        if (k == 0) return f - s * (f - R);
        return dk * ln2_hi - ((s * (f - R) - dk * ln2_lo) - f);
    }

    // ---------------------------------------------------------------- pow
    static readonly double[] bp = { 1.0, 1.5 }, dp_h = { 0.0, 5.84962487220764160156e-01 }, dp_l = { 0.0, 1.35003920212974897128e-08 };
    public static double pow(double x, double y)
    {
        const double zero = 0.0, one = 1.0, two = 2.0, two53 = 9007199254740992.0, huge = 1.0e300, tiny = 1.0e-300,
            L1 = 5.99999999999994648725e-01, L2 = 4.28571428578550184252e-01, L3 = 3.33333329818377432918e-01, L4 = 2.72728123808534006489e-01,
            L5 = 2.30660745775561754067e-01, L6 = 2.06975017800338417784e-01,
            P1 = 1.66666666666666019037e-01, P2 = -2.77777777770155933842e-03, P3 = 6.61375632143793436117e-05, P4 = -1.65339022054652515390e-06, P5 = 4.13813679705723846039e-08,
            lg2 = 6.93147180559945286227e-01, lg2_h = 6.93147182464599609375e-01, lg2_l = -1.90465429995776804525e-09, ovt = 8.0085662595372944372e-0017,
            cp = 9.61796693925975554329e-01, cp_h = 9.61796700954437255859e-01, cp_l = -7.02846165095275826516e-09,
            ivln2 = 1.44269504088896338700e+00, ivln2_h = 1.44269502162933349609e+00, ivln2_l = 1.92596299112661746887e-08;
        double z, ax, z_h, z_l, p_h, p_l, y1, t1, t2, r, s, t, u, v, w;
        int i, j, k, yisint, n, hx, hy, ix, iy; uint lx, ly;
        hx = Hi(x); lx = Lo(x); hy = Hi(y); ly = Lo(y);
        ix = hx & 0x7fffffff; iy = hy & 0x7fffffff;
        if ((iy | (int)ly) == 0) return one;
        if (ix > 0x7ff00000 || (ix == 0x7ff00000 && lx != 0) || iy > 0x7ff00000 || (iy == 0x7ff00000 && ly != 0)) return x + y;
        yisint = 0;
        if (hx < 0)
        {
            if (iy >= 0x43400000) yisint = 2;
            else if (iy >= 0x3ff00000)
            {
                k = (iy >> 20) - 0x3ff;
                if (k > 20) { j = (int)(ly >> (52 - k)); if ((j << (52 - k)) == (int)ly) yisint = 2 - (j & 1); }
                else if (ly == 0) { j = iy >> (20 - k); if ((j << (20 - k)) == iy) yisint = 2 - (j & 1); }
            }
        }
        if (ly == 0)
        {
            if (iy == 0x7ff00000)
            {
                if (((ix - 0x3ff00000) | (int)lx) == 0) return y - y;
                if (ix >= 0x3ff00000) return hy >= 0 ? y : zero;
                return hy < 0 ? -y : zero;
            }
            if (iy == 0x3ff00000) return hy < 0 ? one / x : x;
            if (hy == 0x40000000) return x * x;
            if (hy == 0x3fe00000 && hx >= 0) return Math.Sqrt(x);
        }
        ax = Math.Abs(x);
        if (lx == 0)
        {
            if (ix == 0x7ff00000 || ix == 0 || ix == 0x3ff00000)
            {
                z = ax; if (hy < 0) z = one / z;
                if (hx < 0) { if (((ix - 0x3ff00000) | yisint) == 0) z = double.NaN; else if (yisint == 1) z = -z; }
                return z;
            }
        }
        n = (hx >> 31) + 1;
        if ((n | yisint) == 0) return double.NaN;
        s = one; if ((n | (yisint - 1)) == 0) s = -one;
        if (iy > 0x41e00000)
        {
            if (iy > 0x43f00000)
            {
                if (ix <= 0x3fefffff) return hy < 0 ? huge * huge : tiny * tiny;
                if (ix >= 0x3ff00000) return hy > 0 ? huge * huge : tiny * tiny;
            }
            if (ix < 0x3fefffff) return hy < 0 ? s * huge * huge : s * tiny * tiny;
            if (ix > 0x3ff00000) return hy > 0 ? s * huge * huge : s * tiny * tiny;
            t = ax - one;
            w = (t * t) * (0.5 - t * (0.3333333333333333333333 - t * 0.25));
            u = ivln2_h * t; v = t * ivln2_l - w * ivln2;
            t1 = u + v; t1 = SetLo(t1, 0); t2 = v - (t1 - u);
        }
        else
        {
            double ss, s2, s_h, s_l, t_h, t_l;
            n = 0;
            if (ix < 0x00100000) { ax *= two53; n -= 53; ix = Hi(ax); }
            n += (ix >> 20) - 0x3ff;
            j = ix & 0x000fffff;
            ix = j | 0x3ff00000;
            if (j <= 0x3988E) k = 0; else if (j < 0xBB67A) k = 1; else { k = 0; n += 1; ix -= 0x00100000; }
            ax = SetHi(ax, ix);
            u = ax - bp[k]; v = one / (ax + bp[k]); ss = u * v;
            s_h = SetLo(ss, 0);
            t_h = SetHi(zero, ((ix >> 1) | 0x20000000) + 0x00080000 + (k << 18));
            t_l = ax - (t_h - bp[k]);
            s_l = v * ((u - s_h * t_h) - s_h * t_l);
            s2 = ss * ss;
            r = s2 * s2 * (L1 + s2 * (L2 + s2 * (L3 + s2 * (L4 + s2 * (L5 + s2 * L6)))));
            r += s_l * (s_h + ss);
            s2 = s_h * s_h;
            t_h = 3.0 + s2 + r; t_h = SetLo(t_h, 0);
            t_l = r - ((t_h - 3.0) - s2);
            u = s_h * t_h; v = s_l * t_h + t_l * ss;
            p_h = u + v; p_h = SetLo(p_h, 0);
            p_l = v - (p_h - u);
            z_h = cp_h * p_h; z_l = cp_l * p_h + p_l * cp + dp_l[k];
            t = n;
            t1 = ((z_h + z_l) + dp_h[k]) + t; t1 = SetLo(t1, 0);
            t2 = z_l - (((t1 - t) - dp_h[k]) - z_h);
        }
        y1 = SetLo(y, 0);
        p_l = (y - y1) * t1 + y * t2;
        p_h = y1 * t1;
        z = p_l + p_h;
        j = Hi(z); i = (int)Lo(z);
        if (j >= 0x40900000)
        {
            if (((j - 0x40900000) | i) != 0) return s * huge * huge;
            if (p_l + ovt > z - p_h) return s * huge * huge;
        }
        else if ((j & 0x7fffffff) >= 0x4090cc00)
        {
            if (((j - unchecked((int)0xc090cc00)) | i) != 0) return s * tiny * tiny;
            if (p_l <= z - p_h) return s * tiny * tiny;
        }
        i = j & 0x7fffffff;
        k = (i >> 20) - 0x3ff;
        n = 0;
        if (i > 0x3fe00000)
        {
            n = j + (0x00100000 >> (k + 1));
            k = ((n & 0x7fffffff) >> 20) - 0x3ff;
            t = SetHi(zero, n & ~(0x000fffff >> k));
            n = ((n & 0x000fffff) | 0x00100000) >> (20 - k);
            if (j < 0) n = -n;
            p_h -= t;
        }
        t = p_l + p_h; t = SetLo(t, 0);
        u = t * lg2_h;
        v = (p_l - (t - p_h)) * lg2 + t * lg2_l;
        z = u + v;
        w = v - (z - u);
        t = z * z;
        t1 = z - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
        r = (z * t1) / ((t1 - two) - (w + z * w));
        z = one - (r - z);
        j = Hi(z);
        j += (int)((uint)n << 20);
        if ((j >> 20) <= 0) z = Math.ScaleB(z, n);
        else z = SetHi(z, Hi(z) + (int)((uint)n << 20));
        return s * z;
    }

    // ---------------------------------------------------------------- hypot (builtins/math.tq, two arguments)
    public static double hypot(double a, double b)
    {
        bool nan = false; double max = 0, x = 0, y = 0;
        if (double.IsNaN(a)) nan = true; else { x = Math.Abs(a); if (x > max) max = x; }
        if (double.IsNaN(b)) nan = true; else { y = Math.Abs(b); if (y > max) max = y; }
        if (max == double.PositiveInfinity) return double.PositiveInfinity;
        if (nan) return double.NaN;
        if (max == 0) return 0;
        double sum = 0, comp = 0;
        double n = x / max, summand = n * n - comp, pre = sum + summand; comp = (pre - sum) - summand; sum = pre;
        n = y / max; summand = n * n - comp; pre = sum + summand; comp = (pre - sum) - summand; sum = pre;
        return Math.Sqrt(sum) * max;
    }
    // ---------------------------------------------------------------- sin / cos (fdlibm; |x| up to 2^19*pi/2 reduced exactly)
    static double kcos(double x, double y)
    {
        const double one = 1.0, C1 = 4.16666666666666019037e-02, C2 = -1.38888888888741095749e-03, C3 = 2.48015872894767294178e-05,
            C4 = -2.75573143513906633035e-07, C5 = 2.08757232129817482790e-09, C6 = -1.13596475577881948265e-11;
        double a, iz, z, r, qx; int ix = Hi(x) & 0x7FFFFFFF;
        if (ix < 0x3E400000) { if ((int)x == 0) return one; }
        z = x * x;
        r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
        if (ix < 0x3FD33333) return one - (0.5 * z - (z * r - x * y));
        qx = ix > 0x3FE90000 ? 0.28125 : Make(ix - 0x00200000, 0);
        iz = 0.5 * z - qx; a = one - qx;
        return a - (iz - (z * r - x * y));
    }
    static double ksin(double x, double y, int iy)
    {
        const double half = 0.5, S1 = -1.66666666666666324348e-01, S2 = 8.33333333332248946124e-03, S3 = -1.98412698298579493134e-04,
            S4 = 2.75573137070700676789e-06, S5 = -2.50507602534068634195e-08, S6 = 1.58969099521155010221e-10;
        double z, r, v; int ix = Hi(x) & 0x7FFFFFFF;
        if (ix < 0x3E400000) { if ((int)x == 0) return x; }
        z = x * x; v = z * x;
        r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
        if (iy == 0) return x + v * (S1 + z * r);
        return x - ((z * (half * y - v * r) - y) - v * S1);
    }
    static readonly int[] npio2_hw = { 0x3FF921FB, 0x400921FB, 0x4012D97C, 0x401921FB, 0x401F6A7A, 0x4022D97C, 0x4025FDBB, 0x402921FB, 0x402C463A, 0x402F6A7A, 0x4031475C, 0x4032D97C,
        0x40346B9C, 0x4035FDBB, 0x40378FDB, 0x403921FB, 0x403AB41B, 0x403C463A, 0x403DD85A, 0x403F6A7A, 0x40407E4C, 0x4041475C, 0x4042106C, 0x4042D97C,
        0x4043A28C, 0x40446B9C, 0x404534AC, 0x4045FDBB, 0x4046C6CB, 0x40478FDB, 0x404858EB, 0x404921FB };
    static int remPio2(double x, out double y0, out double y1)
    {
        const double half = 0.5, invpio2 = 6.36619772367581382433e-01, pio2_1 = 1.57079632673412561417e+00, pio2_1t = 6.07710050650619224932e-11,
            pio2_2 = 6.07710050630396597660e-11, pio2_2t = 2.02226624879595063154e-21, pio2_3 = 2.02226624871116645580e-21, pio2_3t = 8.47842766036889956997e-32;
        double z, w, t, r, fn; int i, j, n, ix, hx = Hi(x);
        ix = hx & 0x7FFFFFFF;
        if (ix <= 0x3FE921FB) { y0 = x; y1 = 0; return 0; }
        if (ix < 0x4002D97C)
        {
            if (hx > 0)
            {
                z = x - pio2_1;
                if (ix != 0x3FF921FB) { y0 = z - pio2_1t; y1 = (z - y0) - pio2_1t; }
                else { z -= pio2_2; y0 = z - pio2_2t; y1 = (z - y0) - pio2_2t; }
                return 1;
            }
            z = x + pio2_1;
            if (ix != 0x3FF921FB) { y0 = z + pio2_1t; y1 = (z - y0) + pio2_1t; }
            else { z += pio2_2; y0 = z + pio2_2t; y1 = (z - y0) + pio2_2t; }
            return -1;
        }
        if (ix <= 0x413921FB)
        {
            t = Math.Abs(x);
            n = (int)(t * invpio2 + half);
            fn = n;
            r = t - fn * pio2_1;
            w = fn * pio2_1t;
            if (n < 32 && ix != npio2_hw[n - 1]) y0 = r - w;
            else
            {
                j = ix >> 20;
                y0 = r - w;
                i = j - ((Hi(y0) >> 20) & 0x7FF);
                if (i > 16)
                {
                    t = r; w = fn * pio2_2; r = t - w; w = fn * pio2_2t - ((t - r) - w); y0 = r - w;
                    i = j - ((Hi(y0) >> 20) & 0x7FF);
                    if (i > 49) { t = r; w = fn * pio2_3; r = t - w; w = fn * pio2_3t - ((t - r) - w); y0 = r - w; }
                }
            }
            y1 = (r - y0) - w;
            if (hx < 0) { y0 = -y0; y1 = -y1; return -n; }
            return n;
        }
        throw new NotSupportedException("JsMath: trig argument too large (" + x + ")"); // never in the game (angles are small)
    }
    public static double cos(double x)
    {
        int ix = Hi(x) & 0x7FFFFFFF;
        if (ix <= 0x3FE921FB) return kcos(x, 0.0);
        if (ix >= 0x7FF00000) return x - x;
        int n = remPio2(x, out var a, out var b);
        switch (n & 3) { case 0: return kcos(a, b); case 1: return -ksin(a, b, 1); case 2: return -kcos(a, b); default: return ksin(a, b, 1); }
    }
    public static double sin(double x)
    {
        int ix = Hi(x) & 0x7FFFFFFF;
        if (ix <= 0x3FE921FB) return ksin(x, 0.0, 0);
        if (ix >= 0x7FF00000) return x - x;
        int n = remPio2(x, out var a, out var b);
        switch (n & 3) { case 0: return ksin(a, b, 1); case 1: return kcos(a, b); case 2: return -ksin(a, b, 1); default: return -kcos(a, b); }
    }
}
