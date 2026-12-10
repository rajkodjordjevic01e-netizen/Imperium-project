// 1.4.7 audio/dsp.js: a small offline DSP toolkit for the synthesized sounds.
// Plain float arrays, no engine types, so it runs in tests too. Never touches the game state or the game's
// random numbers: each sound gets its own seeded generator.
namespace Imperium.Client.Audio;

public sealed class SRng
{
    uint a;
    public SRng(uint seed) { a = seed; }
    /// <summary>mulberry32, separate from the simulation RNG.</summary>
    public double Next()
    {
        a += 0x6D2B79F5u; uint t = a;
        t = (t ^ (t >> 15)) * (t | 1u);
        t ^= t + (t ^ (t >> 7)) * (t | 61u);
        return ((t ^ (t >> 14))) / 4294967296.0;
    }
    public double Range(double a0, double b0) => a0 + (b0 - a0) * Next();
    public T Pick<T>(T[] arr) => arr[(int)Math.Floor(Next() * arr.Length)];
    public bool Chance(double p) => Next() < p;
}

public static class Dsp
{
    public const int SR = 44100;
    /// <summary>JavaScript Math.round (halves round up; .NET rounds them to even).</summary>
    public static int JR(double x) => (int)Math.Floor(x + 0.5);
    public static int Len(double sec) => Math.Max(1, JR(sec * SR));
    public static uint HashStr(string s) { uint h = 2166136261; foreach (char ch in s) { h ^= ch; h *= 16777619; } return h; }

    // ---------------------------------------------------------------- sources
    public static float[] White(int n, SRng r) { var o = new float[n]; for (int i = 0; i < n; i++) o[i] = (float)(r.Next() * 2 - 1); return o; }
    /// <summary>pink-ish noise (Paul Kellet's economy filter)</summary>
    public static float[] Pink(int n, SRng r)
    {
        var o = new float[n]; double b0 = 0, b1 = 0, b2 = 0;
        for (int i = 0; i < n; i++) { double w = r.Next() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; o[i] = (float)((b0 + b1 + b2 + w * 0.1848) * 0.2); }
        return o;
    }
    /// <summary>brown noise (leaky integrated white)</summary>
    public static float[] Brown(int n, SRng r) { var o = new float[n]; double y = 0; for (int i = 0; i < n; i++) { y = (y + 0.02 * (r.Next() * 2 - 1)) * 0.998; o[i] = (float)(y * 3.5); } return o; }

    /// <summary>Oscillator with a frequency function f(t) in Hz; shape sine | tri | saw | square. Phase-accumulated.</summary>
    public static float[] Osc(int n, Func<double, double> freq, string shape = "sine", double phase0 = 0)
    {
        var o = new float[n]; double ph = phase0;
        for (int i = 0; i < n; i++)
        {
            double p = ph - Math.Floor(ph);
            o[i] = (float)(shape == "sine" ? Math.Sin(2 * Math.PI * p) : shape == "tri" ? 1 - 4 * Math.Abs(p - 0.5) : shape == "saw" ? 2 * p - 1 : (p < 0.5 ? 1 : -1));
            ph += freq((double)i / SR) / SR;
        }
        return o;
    }
    public static float[] Osc(int n, double freq, string shape = "sine", double phase0 = 0) => Osc(n, _ => freq, shape, phase0);

    /// <summary>Additive tone: harmonics (ratio, amp) following a pitch function.</summary>
    public static float[] Additive(int n, Func<double, double> freq, double[][] partials)
    {
        var o = new float[n]; var ph = new double[partials.Length];
        for (int i = 0; i < n; i++)
        {
            double f = freq((double)i / SR), s = 0;
            for (int k = 0; k < partials.Length; k++) { double fk = f * partials[k][0]; if (fk < SR / 2.2) s += partials[k][1] * Math.Sin(ph[k]); ph[k] += 2 * Math.PI * fk / SR; }
            o[i] = (float)s;
        }
        return o;
    }

    public struct Mode { public double f, a, d, p, t; public Mode(double f, double a, double d, double p = 0, double t = 0) { this.f = f; this.a = a; this.d = d; this.p = p; this.t = t; } }
    /// <summary>Modal synthesis: exponentially decaying sinusoids (metal, bells, coins, wood). d = seconds to -60 dB.</summary>
    public static float[] Modal(int n, IEnumerable<Mode> modes, double attack = 0.001)
    {
        var o = new float[n]; int at = Math.Max(1, JR(attack * SR));
        foreach (var m in modes)
        {
            if (m.f >= SR / 2.1) continue;
            double w = 2 * Math.PI * m.f / SR, k = Math.Exp(-6.9 / (m.d * SR)), amp = m.a;
            double c = 2 * Math.Cos(w), y1 = Math.Sin(m.p - w), y2 = Math.Sin(m.p - 2 * w);
            int start = JR(m.t * SR);
            for (int i = start; i < n; i++) { double y = c * y1 - y2; y2 = y1; y1 = y; int j = i - start; o[i] += (float)(y * amp * (j < at ? (double)j / at : 1)); amp *= k; if (amp < 1e-5) break; }
        }
        return o;
    }

    // ---------------------------------------------------------------- filters (RBJ biquads, optionally time-varying)
    static void Coeffs(string type, double f, double q, double gainDb, double[] c)
    {
        double w = 2 * Math.PI * Math.Min(Math.Max(f, 10), SR * 0.49) / SR, cw = Math.Cos(w), sw = Math.Sin(w), al = sw / (2 * q);
        double b0, b1, b2, a0, a1, a2;
        if (type == "lp") { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
        else if (type == "hp") { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
        else if (type == "bp") { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
        else { double A = Math.Pow(10, gainDb / 40); b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; }
        c[0] = b0 / a0; c[1] = b1 / a0; c[2] = b2 / a0; c[3] = a1 / a0; c[4] = a2 / a0;
    }
    /// <summary>Biquad filter in place; f (and q) may vary with time, recomputed every 64 samples.</summary>
    public static float[] Filt(float[] x, string type, Func<double, double> f, double q = 0.707, double gainDb = 0, bool varying = true)
    {
        var c = new double[5]; Coeffs(type, f(0), q, gainDb, c); double x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (int i = 0; i < x.Length; i++)
        {
            if (varying && (i & 63) == 0) Coeffs(type, f((double)i / SR), q, gainDb, c);
            double xi = x[i], y = c[0] * xi + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
            x2 = x1; x1 = xi; y2 = y1; y1 = y; x[i] = (float)y;
        }
        return x;
    }
    public static float[] Filt(float[] x, string type, double f, double q = 0.707) => Filt(x, type, _ => f, q, 0, false);
    public static float[] Lp(float[] x, double f, double q = 0.707) => Filt(x, "lp", f, q);
    public static float[] Lp(float[] x, Func<double, double> f, double q = 0.707) => Filt(x, "lp", f, q);
    public static float[] Hp(float[] x, double f, double q = 0.707) => Filt(x, "hp", f, q);
    public static float[] Bp(float[] x, double f, double q = 0.707) => Filt(x, "bp", f, q);
    public static float[] Bp(float[] x, Func<double, double> f, double q = 0.707) => Filt(x, "bp", f, q);

    // ---------------------------------------------------------------- envelopes and helpers
    public static float[] Shape(float[] x, Func<double, double> e) { for (int i = 0; i < x.Length; i++) x[i] *= (float)e((double)i / SR); return x; }
    /// <summary>attack-decay: linear attack, exponential decay to -60 dB after `decay` seconds</summary>
    public static Func<double, double> Ad(double attack, double decay) => t => t < attack ? t / attack : Math.Exp(-6.9 * (t - attack) / decay);
    /// <summary>attack-hold-release, linear segments</summary>
    public static Func<double, double> Ahr(double a, double hld, double r) => t => t < a ? t / a : t < a + hld ? 1 : Math.Max(0, 1 - (t - a - hld) / r);
    public static float[] Gain(float[] x, double g) { for (int i = 0; i < x.Length; i++) x[i] *= (float)g; return x; }
    /// <summary>add src into dst at `at` seconds, with gain</summary>
    public static float[] MixAt(float[] dst, float[] src, double at = 0, double g = 1)
    {
        int o = JR(at * SR);
        for (int i = 0; i < src.Length && o + i < dst.Length; i++) if (o + i >= 0) dst[o + i] += (float)(src[i] * g);
        return dst;
    }
    public static float[] Normalize(float[] x, double peak = 0.9) { double m = 0; foreach (var v in x) m = Math.Max(m, Math.Abs(v)); if (m > 0) Gain(x, peak / m); return x; }
    /// <summary>soft saturation (tanh) for grit</summary>
    public static float[] Drive(float[] x, double amt = 2) { double k = Math.Tanh(amt); for (int i = 0; i < x.Length; i++) x[i] = (float)(Math.Tanh(x[i] * amt) / k); return x; }
    public static float[] FadeEdges(float[] x, double inS = 0.003, double outS = 0.02)
    {
        int a = Len(inS), b = Len(outS);
        for (int i = 0; i < a && i < x.Length; i++) x[i] *= (float)i / a;
        for (int i = 0; i < b && i < x.Length; i++) x[x.Length - 1 - i] *= (float)i / b;
        return x;
    }
    /// <summary>Cheap mono room: feedback combs + allpasses (Schroeder). wet 0..1. Stands in for 1.4.7's reverb send.</summary>
    public static float[] Room(float[] x, double wet = 0.25, double size = 1)
    {
        var outp = new float[x.Length];
        foreach (int d0 in new[] { 1116, 1188, 1277, 1356 })
        {
            int d = JR(d0 * size); var buf = new float[d]; int idx = 0; double lpS = 0;
            for (int i = 0; i < x.Length; i++) { double y = buf[idx]; lpS = y * 0.7 + lpS * 0.3; buf[idx] = (float)(x[i] + lpS * 0.78); idx = (idx + 1) % d; outp[i] += (float)(y * 0.25); }
        }
        foreach (int d in new[] { 556, 441 })
        {
            var buf = new float[d]; int idx = 0;
            for (int i = 0; i < outp.Length; i++) { double bv = buf[idx]; double y = -outp[i] + bv; buf[idx] = (float)(outp[i] + bv * 0.5); idx = (idx + 1) % d; outp[i] = (float)y; }
        }
        for (int i = 0; i < x.Length; i++) x[i] = (float)(x[i] * (1 - wet * 0.5) + outp[i] * wet);
        return x;
    }
    /// <summary>Seamless loop: cross-fade the tail over the head (equal power).</summary>
    public static float[] Loopify(float[] x, double xfadeSec = 1)
    {
        int c = Len(xfadeSec), L = x.Length - c; var o = x[..L];
        for (int i = 0; i < c; i++) { double t = (double)i / c; o[i] = (float)(x[i] * Math.Sin(t * Math.PI / 2) + x[L + i] * Math.Cos(t * Math.PI / 2)); }
        return o;
    }
    /// <summary>smooth random curve in [0,1] with `rate` changes per second (cosine-interpolated value noise)</summary>
    public static Func<double, double> Wander(SRng r, double rate, double seconds)
    {
        var pts = new double[(int)Math.Ceiling(seconds * rate) + 3]; for (int i = 0; i < pts.Length; i++) pts[i] = r.Next();
        return t => { double u = t * rate; int i = (int)Math.Floor(u); double f = u - i, w = (1 - Math.Cos(f * Math.PI)) / 2; i = Math.Clamp(i, 0, pts.Length - 2); return pts[i] * (1 - w) + pts[i + 1] * w; };
    }
}
