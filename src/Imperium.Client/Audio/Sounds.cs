// 1.4.7 audio/sounds.js: the sound library. Every sound is synthesized in code from the recipes below,
// so nothing is downloaded and there are no licences to track. No music and no voice lines, by design.
// Each recipe takes a seeded generator and returns mono samples at Dsp.SR. Same seed = same sound.
using static Imperium.Client.Audio.Dsp;

namespace Imperium.Client.Audio;

public sealed class SoundDef
{
    public int v = 1;                 // variants rendered
    public string bus = "sfx";        // ui | sfx | amb
    public double vol = 0.5, rev;     // base volume, reverb amount
    public bool loop;
    public int lim = 4;               // max at once
    public string alias;
    public Func<SRng, float[]> make;
}

public static class Sounds
{
    static double NOTE(int n) => 440 * Math.Pow(2, (n - 69) / 12.0);

    // ------------------------------------------------------------------ building blocks
    static float[] Burst(SRng r, double sec, double lo, double hi, double attack = 0.001, double decay = -1)
        => Shape(Filt(Filt(White(Len(sec), r), "hp", lo), "lp", hi), Ad(attack, decay < 0 ? sec : decay));
    static float[] Thud(SRng r, double f0 = 80, double sec = 0.35, double drop = 0.5)
    {   // membrane / body hit: falling sine + low noise
        int n = Len(sec); var s = Shape(Osc(n, t => f0 * (1 - drop * Math.Min(1, t / sec))), Ad(0.002, sec * 0.7));
        return MixAt(s, Burst(r, Math.Min(0.12, sec), 40, 700, 0.001, 0.06), 0, 0.6);
    }
    /// <summary>metal clang (sword on sword / armour). bright = 0..1</summary>
    static float[] Clang(SRng r, double f0 = 1200, double sec = 0.45, double bright = 1)
    {
        double[] ratios = { 1, 1.593, 2.135, 2.653, 3.506, 4.17, 5.24, 6.7 };
        var modes = new List<Mode>();
        for (int i = 0; i < ratios.Length; i++)
        {
            double f = f0 * ratios[i] * r.Range(0.985, 1.015);
            double a = (i == 0 ? 0.6 : 1.0 / (1 + i * 0.6)) * (i > 3 ? bright : 1) * r.Range(0.6, 1);
            double d = sec * r.Range(0.35, 1) / (1 + i * 0.25);
            modes.Add(new Mode(f, a, d, r.Next() * 6.28));
        }
        var s = Modal(Len(sec), modes, 0.0006);
        MixAt(s, Burst(r, 0.012, 2500, 12000, 0.0003, 0.006), 0, 0.9);                       // contact tick
        MixAt(s, Burst(r, 0.07, 3000, 9000, 0.002, 0.05), r.Range(0, 0.01), 0.25 * bright);   // scrape
        return s;
    }
    static float[] WoodKnock(SRng r, double f0 = 300, double sec = 0.16)
    {
        var s = Modal(Len(sec), new[] { new Mode(f0, 1, sec * 0.6), new Mode(f0 * 2.31, 0.5, sec * 0.35), new Mode(f0 * 3.89, 0.3, sec * 0.2), new Mode(f0 * 5.2, 0.15, sec * 0.12) }, 0.0005);
        return MixAt(s, Burst(r, 0.03, 400, 4000, 0.0005, 0.015), 0, 0.5);
    }
    static IEnumerable<Mode> BellModes(double f, double a = 1, double d = 4)
    {   // church-bell partials: hum, prime, tierce, quint, nominal, upper
        double[][] p = { new[] { 0.5, 0.5, 1.2 }, new[] { 1, 0.9, 1.0 }, new[] { 1.19, 0.55, 0.8 }, new[] { 1.5, 0.35, 0.6 }, new[] { 2, 0.6, 0.55 }, new[] { 2.51, 0.25, 0.35 }, new[] { 2.99, 0.2, 0.3 }, new[] { 4.08, 0.12, 0.2 } };
        return p.Select(x => new Mode(f * x[0], a * x[1], d * x[2])).ToArray();
    }
    static Mode[] Glock(double f, double a = 1, double d = 1) => new[] { new Mode(f, a, d), new Mode(f * 2.76, a * 0.35, d * 0.45), new Mode(f * 5.4, a * 0.12, d * 0.2), new Mode(f * 8.93, a * 0.05, d * 0.1) };
    /// <summary>brass horn note with swell and slight vibrato</summary>
    static float[] Horn(SRng r, Func<double, double> fn, double sec, double bright = 0.6, double vib = 0.004, double attack = 0.12, double release = 0.25)
    {
        double[][] parts = { new[] { 1, 1.0 }, new[] { 2, 0.75 * bright + 0.2 }, new[] { 3, 0.55 * bright }, new[] { 4, 0.35 * bright }, new[] { 5, 0.22 * bright }, new[] { 6, 0.13 * bright }, new[] { 7, 0.07 * bright }, new[] { 8, 0.04 * bright } };
        double vr = r.Range(4.5, 5.5);
        var s = Additive(Len(sec), t => fn(t) * (1 + vib * Math.Sin(2 * Math.PI * vr * t) * Math.Min(1, t / 0.3)), parts);
        Shape(s, t => (t < attack ? Math.Pow(t / attack, 1.5) : 1) * (t > sec - release ? Math.Max(0, (sec - t) / release) : 1));
        MixAt(s, Shape(Bp(White(Len(sec), r), fn(0) * 3, 2), Ahr(0.04, sec - 0.3, 0.2)), 0, 0.03); // breath
        return Lp(s, 3200);
    }
    static float[] Horn(SRng r, double f, double sec, double bright = 0.6, double vib = 0.004, double attack = 0.12, double release = 0.25) => Horn(r, _ => f, sec, bright, vib, attack, release);
    static float[] DrumHit(SRng r, double f0 = 95, double sec = 0.6) => MixAt(Thud(r, f0, sec, 0.45), Burst(r, 0.05, 200, 2500, 0.001, 0.03), 0, 0.3);
    static float[] Snare(SRng r, double sec = 0.12) { var s = Burst(r, sec, 900, 6000, 0.001, sec * 0.7); return MixAt(s, Shape(Osc(Len(sec), 190), Ad(0.001, 0.05)), 0, 0.4); }
    static float[] Whoosh(SRng r, double sec, double f0, double f1, double q = 4) => Shape(Bp(White(Len(sec), r), t => f0 + (f1 - f0) * (t / sec), q), t => Math.Pow(Math.Sin(Math.PI * Math.Min(1, t / sec)), 2));
    static float[] Coin(SRng r)
    {
        double f = r.Range(3600, 5600); double[] ks = { 1, 2.32, 4.25, 6.63 }; var modes = new List<Mode>();
        for (int i = 0; i < ks.Length; i++) { double ff = f * ks[i] * r.Range(0.99, 1.01) / (i > 0 ? 1.3 : 1); double a = 1.0 / (1 + i); double d = r.Range(0.12, 0.3) / (1 + i * 0.4); modes.Add(new Mode(ff, a, d)); }
        return Modal(Len(0.35), modes, 0.0003);
    }
    static float[] Step(SRng r, double crunch = 1) { var s = Burst(r, 0.07, 80, 900, 0.004, 0.05); return MixAt(s, Burst(r, 0.05, 1500, 6000, 0.002, 0.03), 0.005, 0.35 * crunch); }
    static float[] Clop(SRng r) { var s = WoodKnock(r, r.Range(220, 320), 0.09); return MixAt(s, Burst(r, 0.06, 60, 600, 0.002, 0.04), 0, 0.7); }
    static float[] Debris(SRng r, double sec, int count, double lo = 400, double hi = 3000)
    {
        var s = new float[Len(sec)];
        for (int i = 0; i < count; i++) { double t = sec * Math.Pow(r.Next(), 1.6); var k = WoodKnock(r, r.Range(lo, hi) / 3, r.Range(0.03, 0.08)); MixAt(s, k, t, r.Range(0.1, 0.5) * (1 - t / sec)); }
        return s;
    }
    static readonly double[][] VOWELS = { new double[] { 800, 1200, 2500 }, new double[] { 450, 1900, 2550 }, new double[] { 300, 2300, 3000 }, new double[] { 500, 850, 2500 }, new double[] { 350, 700, 2450 }, new double[] { 650, 1100, 2400 } };
    /// <summary>A crowd of indistinct voices (murmur or battle roar). No words: formant-filtered buzz with syllable rhythm.</summary>
    static float[] Voices(SRng r, double sec, int count, double f0a = 110, double f0b = 230, double sya = 3.5, double syb = 6, double loud = 0.5, double phrase = 0.6, double cutoff = 1800)
    {
        var outp = new float[Len(sec)];
        for (int v = 0; v < count; v++)
        {
            double bas = r.Range(f0a, f0b); var wob = Wander(r, 3, sec + 1); double sr = r.Range(sya, syb);
            var segs = new List<(double t, double d, double[] vw, double a)>(); double t = r.Range(-0.5, 0.5);
            while (t < sec)
            {
                if (r.Chance(phrase)) { int nn = 2 + (int)Math.Floor(r.Next() * 6); for (int i = 0; i < nn && t < sec; i++) { double d = r.Range(0.6, 1.4) / sr; segs.Add((t, d, r.Pick(VOWELS), r.Range(0.6, 1))); t += d; } }
                t += r.Range(0.2, 1.2);
            }
            int n = outp.Length; var seg = new int[n]; Array.Fill(seg, -1);
            for (int k = 0; k < segs.Count; k++)
            {
                var sg = segs[k]; int a0 = Math.Max(0, JR(sg.t * SR)), a1 = Math.Min(n, JR((sg.t + sg.d) * SR));
                for (int i = a0; i < a1; i++) seg[i] = k;
            }
            var src = Osc(n, tt => bas * (0.92 + 0.16 * wob(tt)) * (1 + loud * 0.25 * Math.Sin(tt * 2)), "saw", r.Next());
            Func<double, double> F(int k) => tt => { int j = seg[Math.Min(n - 1, JR(tt * SR))]; return j >= 0 ? segs[j].vw[k] * Math.Pow(bas / 160, 0.15) : VOWELS[0][k]; };
            var a = Filt((float[])src.Clone(), "bp", F(0), 5); var b2 = Filt((float[])src.Clone(), "bp", F(1), 7); var c = Filt(src, "bp", F(2), 9);
            double g = r.Range(0.4, 1) * (v < count * 0.3 ? 1 : 0.6);
            for (int i = 0; i < n; i++)
            {
                int j = seg[i]; if (j < 0) continue; var sg = segs[j];
                double u = Math.Min(1, Math.Max(0, ((double)i / SR - sg.t) / sg.d)), env = Math.Pow(Math.Sin(Math.PI * u), 0.8) * sg.a;
                outp[i] += (float)((a[i] + b2[i] * 0.6 + c[i] * 0.25) * env * g);
            }
        }
        return Lp(outp, cutoff);
    }
    static float[] Bird(SRng r, int kind)
    {
        if (kind == 0)
        {   // descending chirps
            int n = 3 + (int)Math.Floor(r.Next() * 5); double f = r.Range(3500, 6000); var s = new float[Len(0.13 * n + 0.1)];
            for (int i = 0; i < n; i++) { double d = r.Range(0.04, 0.08); int ii = i; var c = Shape(Osc(Len(d), t => f * (1 - 0.45 * t / d) * (1 - ii * 0.03)), t => Math.Sin(Math.PI * t / d)); MixAt(s, c, i * r.Range(0.1, 0.14), r.Range(0.6, 1)); }
            return s;
        }
        if (kind == 1)
        {   // trill
            double d = r.Range(0.5, 1.1), f = r.Range(3800, 5200), rate = r.Range(22, 34);
            return Shape(Osc(Len(d), t => f * (1 + 0.06 * Math.Sin(2 * Math.PI * rate * t))), t => Math.Pow(0.5 + 0.5 * Math.Sin(2 * Math.PI * rate * t), 2) * Math.Sin(Math.PI * t / d));
        }
        // two-note whistle "tee-oo"
        double f1 = r.Range(2600, 3600), f2 = f1 * r.Range(0.7, 0.85); var w = new float[Len(0.6)];
        MixAt(w, Shape(Osc(Len(0.18), t => f1 * (1 + 0.04 * t / 0.18)), t => Math.Sin(Math.PI * t / 0.18)), 0);
        MixAt(w, Shape(Osc(Len(0.26), t => f2 * (1 - 0.05 * t / 0.26)), t => Math.Sin(Math.PI * t / 0.26)), 0.24);
        return w;
    }
    static float[] PinkWash(SRng r, double sec, double lo, double hi) => Filt(Filt(Pink(Len(sec), r), "hp", lo), "lp", hi);
    static float[] Creak(SRng r, double sec)
    {
        var s = Filt(Osc(Len(sec), t => r.Range(70, 90) * (1 + 0.3 * Math.Sin(t * 9)), "saw"), "bp", 700, 4);   // 1.4.7: a new pitch every sample (rough wood)
        return Shape(s, t => Math.Sin(Math.PI * t / sec) * (0.5 + 0.5 * Math.Pow(Math.Sin(t * 37), 2)));
    }
    static float[] HoofMass(SRng r, double sec, int horses, bool envelope)
    {
        var s = new float[Len(sec + (envelope ? 0 : 1))];
        for (int h = 0; h < horses; h++)
        {
            double t = r.Range(0, 0.45), per = r.Range(0.38, 0.46), g = r.Range(0.2, 0.6);
            while (t < (double)s.Length / SR - 0.1) { foreach (var off in new[] { 0, 0.08, 0.16 }) MixAt(s, Clop(r), t + off * r.Range(0.9, 1.1), g * (off > 0 ? 0.7 : 1)); t += per; }
        }
        MixAt(s, Gain(Lp(Brown(s.Length, r), 150), 0.8));
        if (envelope) Shape(s, Ahr(0.5, sec - 1.2, 0.7));
        return Normalize(FadeEdges(s, 0.01, envelope ? 0.1 : 0.001), 0.8);
    }
    static float[] Sea(SRng r, double L)
    {
        int n = Len(L + 2); var s = Brown(n, r); double[] per = { 5.5, 7, 6.2 };
        double Swell(double t)
        {
            double acc = 0, x = t;
            foreach (var p in per) { if (x < p) { double u = x / p; return Math.Pow(Math.Sin(Math.PI * u), 2) * (0.7 + 0.3 * acc); } x -= p; acc = (acc + 0.5) % 1; }
            return 0;
        }
        Filt(s, "lp", t => 250 + 1600 * Swell(t)); Shape(s, t => 0.25 + 0.75 * Swell(t));
        var foam = Filt(Pink(n, r), "hp", 2000); Shape(foam, t => 0.25 * Math.Pow(Swell(Math.Max(0, t - 0.4)), 3)); MixAt(s, foam);
        return Normalize(Loopify(s, 2), 0.75);
    }
    static float[] Arr(double sec) => new float[Len(sec)];

    // ------------------------------------------------------------------ the library
    public static readonly Dictionary<string, SoundDef> ALL = new()
    {
        // --- interface (short, quiet)
        ["ui.click"] = new() { v = 4, bus = "ui", vol = 0.5, lim = 3, make = r => Normalize(FadeEdges(MixAt(WoodKnock(r, r.Range(900, 1150), 0.05), Burst(r, 0.015, 2000, 9000, 0.0005, 0.008), 0, 0.4)), 0.8) },
        ["ui.confirm"] = new() { v = 3, bus = "ui", vol = 0.55, lim = 2, make = r => Normalize(FadeEdges(MixAt(WoodKnock(r, r.Range(420, 480), 0.12), WoodKnock(r, r.Range(840, 960), 0.06), 0.045, 0.45)), 0.85) },
        ["ui.tab"] = new() { v = 3, bus = "ui", vol = 0.4, lim = 2, make = r => Normalize(FadeEdges(MixAt(Burst(r, 0.04, 1500, 6000, 0.001, 0.02), Modal(Len(0.05), new[] { new Mode(r.Range(2200, 2600), 0.4, 0.03) }), 0, 1)), 0.7) },
        ["ui.open"] = new() { v = 3, bus = "ui", vol = 0.45, lim = 1, make = r => Normalize(FadeEdges(MixAt(Shape(Bp(Pink(Len(0.32), r), t => 700 + 3200 * t / 0.32, 1.2), Ahr(0.06, 0.1, 0.16)), Debris(r, 0.3, 6, 3000, 9000), 0.02, 0.15)), 0.75) },
        ["ui.close"] = new() { v = 3, bus = "ui", vol = 0.4, lim = 1, make = r => Normalize(FadeEdges(Shape(Bp(Pink(Len(0.24), r), t => 3200 - 2400 * t / 0.24, 1.2), Ahr(0.03, 0.08, 0.13))), 0.7) },
        ["ui.deny"] = new() { v = 2, bus = "ui", vol = 0.5, lim = 1, make = r => { var s = Arr(0.3); MixAt(s, Thud(r, 160, 0.12, 0.2)); MixAt(s, Thud(r, 130, 0.14, 0.2), 0.1); return Normalize(FadeEdges(s), 0.8); } },
        // --- events and notifications
        ["ev.chime"] = new() { v = 2, vol = 0.42, rev = 0.35, lim = 1, make = r => { var s = Arr(1.6); MixAt(s, Modal(s.Length, Glock(NOTE(76), 1, 1.2)), 0); MixAt(s, Modal(Len(1.4), Glock(NOTE(r.Pick(new[] { 81, 83 })), 0.8, 1.2)), 0.14); return Normalize(FadeEdges(s), 0.7); } },
        ["ev.alert"] = new() { v = 2, vol = 0.5, rev = 0.3, lim = 1, make = r => { var s = Arr(1.6); foreach (var (t, n) in new[] { (0.0, 69), (0.16, 65), (0.42, 69), (0.58, 65) }) MixAt(s, Modal(Len(1), Glock(NOTE(n), 0.9, 0.9)), t, t > 0.3 ? 0.6 : 1); return Normalize(FadeEdges(s), 0.75); } },
        ["ev.war"] = new() { v = 2, vol = 0.8, rev = 0.4, lim = 1, make = r =>
        {
            var s = Arr(3); foreach (var t in new[] { 0, 0.42, 0.84, 1.05 }) MixAt(s, DrumHit(r, r.Range(70, 85), 0.7), t, t == 1.05 ? 0.7 : 1);
            MixAt(s, Horn(r, t => t < 0.9 ? NOTE(50) : NOTE(57), 2.1, bright: 0.8), 0.3, 0.55); return Normalize(FadeEdges(s, 0.002, 0.3), 0.9);
        } },
        ["ev.rebellion"] = new() { v = 2, vol = 0.7, rev = 0.3, lim = 1, make = r =>
        {
            var s = Arr(2.6); MixAt(s, Gain(Voices(r, 2.4, 14, 150, 300, 5, 8, 1, 0.9, 2600), 0.9), 0.1);
            for (int i = 0; i < 10; i++) MixAt(s, Modal(Len(0.6), BellModes(NOTE(72), 0.25, 0.5)), i * 0.22); // alarm bell
            foreach (var t in new[] { 0, 0.3, 0.6, 0.9, 1.2 }) MixAt(s, DrumHit(r, 90, 0.4), t, 0.6); return Normalize(FadeEdges(s, 0.002, 0.4), 0.9);
        } },
        ["ev.treaty"] = new() { v = 2, vol = 0.65, rev = 0.25, lim = 1, make = r => { var s = Arr(0.8); MixAt(s, Thud(r, 95, 0.25, 0.4)); MixAt(s, WoodKnock(r, 180, 0.12), 0, 0.6); MixAt(s, Shape(Bp(Pink(Len(0.3), r), 2500, 1), Ahr(0.05, 0.1, 0.15)), 0.3, 0.25); return Normalize(FadeEdges(s), 0.85); } },
        ["ev.peace"] = new() { v = 1, vol = 0.55, rev = 0.5, lim = 1, make = r => { var s = Arr(4); MixAt(s, Modal(s.Length, BellModes(NOTE(64), 1, 3.5))); MixAt(s, Modal(Len(2.4), Glock(NOTE(79), 0.25, 1.5)), 0.5); return Normalize(FadeEdges(s, 0.001, 0.5), 0.8); } },
        ["ev.build"] = new() { v = 3, vol = 0.5, rev = 0.2, lim = 1, make = r => { var s = Arr(0.9); double t = 0; for (int i = 0; i < 3; i++) { MixAt(s, WoodKnock(r, r.Range(260, 330), 0.14), t); MixAt(s, Clang(r, r.Range(1800, 2300), 0.12, 0.3), t, 0.25); t += r.Range(0.2, 0.27); } return Normalize(FadeEdges(s), 0.85); } },
        ["ev.built"] = new() { v = 2, vol = 0.55, rev = 0.35, lim = 1, make = r => { var s = Arr(1.8); MixAt(s, WoodKnock(r, 300, 0.14)); MixAt(s, WoodKnock(r, 290, 0.14), 0.22); int i = 0; foreach (var n in new[] { 72, 76, 79 }) { MixAt(s, Modal(Len(1.2), Glock(NOTE(n), 0.6, 1)), 0.45 + i * 0.09); i++; } return Normalize(FadeEdges(s), 0.8); } },
        ["ev.research"] = new() { v = 2, vol = 0.5, rev = 0.45, lim = 1, make = r => { var s = Arr(2.2); var sc = r.Chance(0.5) ? new[] { 74, 79, 81, 86 } : new[] { 72, 76, 79, 84 }; for (int i = 0; i < sc.Length; i++) MixAt(s, Modal(Len(1.5), Glock(NOTE(sc[i]), 0.7 + i * 0.1, 1.3)), i * 0.11); MixAt(s, Shape(Bp(Pink(Len(0.4), r), 3500, 1.5), Ahr(0.05, 0.15, 0.2)), 0, 0.08); return Normalize(FadeEdges(s, 0.001, 0.3), 0.75); } },
        ["ev.coins"] = new() { v = 4, vol = 0.45, rev = 0.15, lim = 1, make = r => { var s = Arr(0.7); MixAt(s, Burst(r, 0.06, 100, 900, 0.003, 0.04), 0, 0.5); int n = 5 + (int)Math.Floor(r.Next() * 5); for (int i = 0; i < n; i++) { var c = Coin(r); MixAt(s, c, r.Range(0.01, 0.32), r.Range(0.3, 0.8)); } return Normalize(FadeEdges(s), 0.7); } },
        ["ev.recruit"] = new() { v = 2, vol = 0.55, rev = 0.25, lim = 1, make = r => { var s = Arr(1.3); for (int i = 0; i < 14; i++) MixAt(s, Snare(r, 0.08), i * 0.045, 0.25 + 0.6 * i / 14); MixAt(s, DrumHit(r, 90, 0.5), 0.66); for (int i = 0; i < 9; i++) { var c = Clang(r, r.Range(2500, 4000), 0.12, 0.6); MixAt(s, c, 0.7 + r.Range(0, 0.35), 0.12); } return Normalize(FadeEdges(s, 0.002, 0.2), 0.85); } },
        ["ev.bell"] = new() { v = 1, vol = 0.7, rev = 0.5, lim = 1, make = r => { var s = Arr(6); foreach (var t in new[] { 0, 1.7, 3.4 }) MixAt(s, Modal(Len(2.6), BellModes(NOTE(55), 1, 3)), t, 1); return Normalize(FadeEdges(s, 0.001, 0.8), 0.85); } },
        ["ev.knell"] = new() { v = 1, vol = 0.55, rev = 0.5, lim = 1, make = r => Normalize(FadeEdges(Modal(Len(4), BellModes(NOTE(50), 1, 4)), 0.001, 0.6), 0.8) },
        ["ev.wedding"] = new() { v = 1, vol = 0.5, rev = 0.5, lim = 1, make = r => { var s = Arr(3); var ns = new[] { 79, 77, 76, 74, 72, 71, 69, 67 }; for (int i = 0; i < ns.Length; i++) MixAt(s, Modal(Len(1.6), BellModes(NOTE(ns[i]), 0.6, 1.4)), i * 0.2); return Normalize(FadeEdges(s, 0.001, 0.5), 0.8); } },
        ["ev.victory"] = new() { v = 1, vol = 0.7, rev = 0.45, lim = 1, make = r => { var s = Arr(3); foreach (var (t, n, d) in new[] { (0.0, 67, 0.3), (0.3, 72, 0.3), (0.6, 76, 0.3), (0.9, 79, 1.6) }) MixAt(s, Horn(r, NOTE(n - 12), d + 0.1, attack: 0.04, release: 0.12, bright: 0.9), t); foreach (var t in new[] { 0, 0.3, 0.6, 0.9 }) MixAt(s, DrumHit(r, 85, 0.5), t, 0.5); return Normalize(FadeEdges(s, 0.002, 0.4), 0.85); } },
        ["ev.defeat"] = new() { v = 1, vol = 0.6, rev = 0.5, lim = 1, make = r => { var s = Arr(3.2); foreach (var (t, n, d) in new[] { (0.0, 55, 0.7), (0.7, 53, 0.7), (1.4, 50, 1.6) }) MixAt(s, Horn(r, NOTE(n - 12), d + 0.15, bright: 0.5), t); MixAt(s, DrumHit(r, 70, 0.9), 1.4, 0.7); return Normalize(FadeEdges(s, 0.002, 0.5), 0.85); } },
        ["ev.decision"] = new() { v = 2, vol = 0.45, rev = 0.25, lim = 1, make = r => { var s = Arr(0.9); MixAt(s, Shape(Bp(Pink(Len(0.35), r), t => 900 + 2500 * t / 0.35, 1), Ahr(0.05, 0.12, 0.18)), 0, 0.6); MixAt(s, Modal(Len(0.8), Glock(NOTE(72), 0.5, 0.8)), 0.2); return Normalize(FadeEdges(s), 0.7); } },
        ["ev.launch"] = new() { v = 2, vol = 0.55, rev = 0.25, lim = 1, make = r => { var s = Arr(1.8); MixAt(s, Shape(Lp(Brown(Len(1.6), r), t => 2500 - 1800 * t / 1.6), Ahr(0.02, 0.2, 1.2)), 0, 1.2); MixAt(s, Creak(r, 0.9), 0.3, 0.5); return Normalize(FadeEdges(s, 0.002, 0.3), 0.8); } },
        // --- world map
        ["map.march"] = new() { v = 3, vol = 0.45, lim = 1, make = r =>
        {
            var s = Arr(2.4);
            for (int m = 0; m < 36; m++) { double t = r.Range(0, 0.55), per = r.Range(0.5, 0.6), g = r.Range(0.15, 0.5); while (t < 2.3) { MixAt(s, Step(r, 1), t, g); t += per * r.Range(0.95, 1.05); } }
            for (int i = 0; i < 8; i++) { var c = Clang(r, r.Range(2500, 4200), 0.1, 0.5); MixAt(s, c, r.Range(0.1, 2.1), 0.05); }
            MixAt(s, Lp(Brown(s.Length, r), 120), 0, 0.5); return Normalize(FadeEdges(Shape(s, Ahr(0.5, 1.2, 0.7)), 0.01, 0.1), 0.8);
        } },
        ["map.ride"] = new() { v = 3, vol = 0.45, lim = 1, make = r => HoofMass(r, 2.4, 10, true) },
        ["map.sail"] = new() { v = 2, vol = 0.5, lim = 1, make = r =>
        {
            var s = Arr(2.6); MixAt(s, Shape(Lp(Brown(s.Length, r), t => 500 + 700 * Math.Pow(Math.Sin(t * 2.4), 2)), t => 0.6 + 0.4 * Math.Pow(Math.Sin(t * 2.4), 2)), 0, 1.4);
            MixAt(s, Creak(r, 1.2), 0.2, 0.5); MixAt(s, Shape(Lp(White(Len(0.9), r), 2200), t => (0.5 + 0.5 * Math.Sin(2 * Math.PI * 11 * t)) * Math.Sin(Math.PI * t / 0.9)), 1.2, 0.2);
            return Normalize(FadeEdges(Shape(s, Ahr(0.3, 1.6, 0.7)), 0.01, 0.1), 0.8);
        } },
        ["map.battle"] = new() { v = 2, vol = 0.7, rev = 0.35, lim = 1, make = r =>
        {
            var s = Arr(3.2); MixAt(s, Horn(r, t => t < 0.5 ? NOTE(50) : NOTE(57), 1.4, bright: 0.9), 0, 0.6);
            MixAt(s, Gain(Voices(r, 2, 16, 130, 260, 4, 7, 1, 0.95, 2200), 0.6), 1.0);
            for (int i = 0; i < 14; i++) { var c = Clang(r, r.Range(900, 1600), 0.35); MixAt(s, c, 1.2 + r.Range(0, 1.8), r.Range(0.1, 0.35)); }
            return Normalize(FadeEdges(s, 0.002, 0.4), 0.9);
        } },
        ["map.siege"] = new() { v = 2, vol = 0.65, rev = 0.3, lim = 1, make = r => { var s = Arr(3); foreach (var t in new[] { 0, 0.9, 1.8 }) { MixAt(s, Thud(r, 55, 0.7, 0.4), t); MixAt(s, WoodKnock(r, 150, 0.25), t, 0.7); } MixAt(s, Debris(r, 1.1, 40, 300, 2400), 1.85, 0.6); return Normalize(FadeEdges(s, 0.002, 0.3), 0.9); } },
        // --- tactical and naval battles
        ["b.clash"] = new() { v = 8, vol = 0.5, lim = 6, make = r => { double f = r.Range(850, 1500), sec = r.Range(0.3, 0.55), br = r.Range(0.6, 1); return Normalize(FadeEdges(Clang(r, f, sec, br)), 0.9); } },
        ["b.shield"] = new() { v = 4, vol = 0.45, lim = 4, make = r => Normalize(FadeEdges(MixAt(WoodKnock(r, r.Range(160, 220), 0.18), Thud(r, 85, 0.15, 0.3), 0, 0.6)), 0.9) },
        ["b.arrows"] = new() { v = 4, vol = 0.55, lim = 3, make = r =>
        {
            var s = Arr(1.5);
            for (int i = 0; i < 6; i++) { var c = Shape(Bp(Osc(Len(0.12), r.Range(95, 130), "saw"), 500, 3), Ad(0.002, 0.08)); MixAt(s, c, r.Range(0, 0.12), 0.25); }
            for (int i = 0; i < 18; i++) { double d = r.Range(0.25, 0.45), f = r.Range(1600, 3200); var w = Whoosh(r, d, f, f * 0.6, 5); MixAt(s, w, r.Range(0.15, 0.75), r.Range(0.3, 0.8)); }
            for (int i = 0; i < 10; i++) { var k = WoodKnock(r, r.Range(150, 260), 0.05); MixAt(s, k, r.Range(0.9, 1.35), r.Range(0.05, 0.15)); }
            return Normalize(FadeEdges(s, 0.002, 0.15), 0.85);
        } },
        ["b.bolt"] = new() { v = 3, vol = 0.5, lim = 3, make = r => { var s = Arr(0.9); MixAt(s, Modal(Len(0.15), new[] { new Mode(1900, 1, 0.05), new Mode(3100, 0.5, 0.03) })); MixAt(s, Shape(Osc(Len(0.2), t => 110 * (1 - t)), Ad(0.001, 0.12)), 0, 0.6); for (int i = 0; i < 6; i++) { var w = Whoosh(r, 0.2, 2600, 1600, 6); MixAt(s, w, r.Range(0.05, 0.25), 0.5); } return Normalize(FadeEdges(s), 0.85); } },
        ["b.gun"] = new() { v = 4, vol = 0.6, rev = 0.3, lim = 3, make = r => { var s = Arr(1); MixAt(s, Burst(r, 0.006, 200, 12000, 0.0002, 0.003), 0, 1.4); MixAt(s, Burst(r, 0.18, 150, 3000, 0.001, 0.12), 0, 0.9); MixAt(s, Thud(r, 75, 0.3, 0.5), 0, 0.8); MixAt(s, Shape(Lp(White(Len(0.9), r), 900), Ad(0.01, 0.7)), 0.02, 0.25); return Normalize(FadeEdges(Drive(s, 2.5), 0.0005, 0.2), 0.9); } },
        ["b.cannon"] = new() { v = 3, vol = 0.8, rev = 0.4, lim = 2, make = r => { var s = Arr(2.6); MixAt(s, Burst(r, 0.01, 100, 9000, 0.0002, 0.006), 0, 1.5); MixAt(s, Thud(r, 62, 0.9, 0.55), 0, 1.4); MixAt(s, Shape(Lp(White(Len(1.4), r), 700), Ad(0.003, 1.0)), 0, 1); MixAt(s, Shape(Lp(Brown(Len(2.5), r), 260), Ad(0.05, 2.0)), 0.05, 1.3); return Normalize(FadeEdges(Drive(s, 3), 0.0005, 0.4), 0.95); } },
        ["b.catapult"] = new() { v = 3, vol = 0.55, rev = 0.3, lim = 2, make = r => { var s = Arr(1.8); MixAt(s, WoodKnock(r, 140, 0.3)); MixAt(s, Creak(r, 0.25), 0, 0.5); MixAt(s, Whoosh(r, 0.7, 500, 260, 2), 0.1, 0.5); MixAt(s, Thud(r, 60, 0.5), 1.0, 0.8); MixAt(s, Debris(r, 0.6, 12, 300, 1800), 1.02, 0.4); return Normalize(FadeEdges(s, 0.002, 0.2), 0.9); } },
        ["b.impact"] = new() { v = 3, vol = 0.75, rev = 0.25, lim = 2, make = r => { var s = Arr(1.2); MixAt(s, Thud(r, 70, 0.6, 0.5), 0, 1.2); MixAt(s, Burst(r, 0.4, 150, 3000, 0.002, 0.3), 0, 0.8); for (int i = 0; i < 5; i++) { var c = Clang(r, r.Range(800, 1500), 0.4); MixAt(s, c, r.Range(0, 0.15), 0.5); } for (int i = 0; i < 4; i++) { var k = WoodKnock(r, r.Range(150, 220), 0.15); MixAt(s, k, r.Range(0, 0.12), 0.6); } return Normalize(FadeEdges(Drive(s, 1.5), 0.0005, 0.2), 0.95); } },
        ["b.rout"] = new() { v = 2, vol = 0.45, rev = 0.5, lim = 1, make = r => Normalize(FadeEdges(Horn(r, t => NOTE(57) * Math.Pow(2, -5.0 / 12 * Math.Min(1, t / 1.2)), 1.5, bright: 0.5), 0.002, 0.3), 0.8) },
        ["b.fallen"] = new() { v = 1, vol = 0.6, rev = 0.5, lim = 1, make = r => { var s = Arr(2.8); MixAt(s, Horn(r, NOTE(45), 2.4, bright: 0.4)); MixAt(s, DrumHit(r, 65, 1), 0, 0.8); return Normalize(FadeEdges(s, 0.002, 0.4), 0.85); } },
        ["b.breach"] = new() { v = 2, vol = 0.75, rev = 0.35, lim = 1, make = r => { var s = Arr(2.4); MixAt(s, Thud(r, 50, 1, 0.5), 0, 1.3); MixAt(s, Debris(r, 2.1, 70, 250, 2200), 0.02, 1); MixAt(s, Shape(Lp(Brown(Len(2.2), r), 400), Ad(0.05, 1.8)), 0, 0.9); return Normalize(FadeEdges(s, 0.001, 0.3), 0.9); } },
        ["b.sink"] = new() { v = 2, vol = 0.6, rev = 0.3, lim = 2, make = r =>
        {
            var s = Arr(2.4);
            for (int i = 0; i < 12; i++) { var b = Burst(r, 0.05, 400, 2500, 0.001, 0.03); MixAt(s, b, r.Range(0, 0.5), r.Range(0.3, 0.7)); }
            MixAt(s, Shape(Lp(White(Len(1.6), r), t => 3000 - 2600 * t / 1.6), Ad(0.05, 1.2)), 0.35, 1);
            for (int i = 0; i < 16; i++) { double d = r.Range(0.03, 0.07), f = r.Range(300, 700); var c = Shape(Osc(Len(d), t => f * (1 + 2 * t / d)), t => Math.Sin(Math.PI * t / d)); MixAt(s, c, r.Range(0.8, 2.2), 0.2); }
            return Normalize(FadeEdges(s, 0.001, 0.3), 0.85);
        } },
        ["b.victory"] = new() { v = 1, vol = 0.6, rev = 0.45, alias = "ev.victory" },
        ["b.defeat"] = new() { v = 1, vol = 0.55, rev = 0.45, alias = "ev.defeat" },
        ["b.horn"] = new() { v = 2, vol = 0.55, rev = 0.45, lim = 1, make = r => Normalize(FadeEdges(Horn(r, t => t < 0.45 ? NOTE(50) : NOTE(57), 1.4, bright: 0.9), 0.002, 0.3), 0.85) },
        // --- loops (battle beds and ambience)
        ["loop.melee"] = new() { v = 1, vol = 0.5, loop = true, make = r =>
        {
            const double L = 8; var s = Arr(L + 1);
            for (int i = 0; i < L * 14; i++) { double f = r.Range(800, 1700), sec = r.Range(0.15, 0.4), br = r.Range(0.3, 0.9); var c = Clang(r, f, sec, br); MixAt(s, c, r.Range(0, L + 0.6), r.Range(0.05, 0.35)); }
            for (int i = 0; i < L * 7; i++) { var k = WoodKnock(r, r.Range(140, 240), 0.12); MixAt(s, k, r.Range(0, L + 0.8), r.Range(0.1, 0.35)); }
            MixAt(s, Gain(PinkWash(r, L + 1, 100, 1400), 0.4)); return Normalize(Loopify(s, 1), 0.8);
        } },
        ["loop.roar"] = new() { v = 1, vol = 0.45, loop = true, make = r => { const double L = 10; var s = Voices(r, L + 1.5, 26, 120, 280, 3, 6, 1, 0.85, 1600); MixAt(s, Gain(PinkWash(r, L + 1.5, 150, 900), 0.35)); return Normalize(Loopify(s, 1.5), 0.8); } },
        ["loop.hooves"] = new() { v = 1, vol = 0.5, loop = true, make = r => Normalize(Loopify(HoofMass(r, 5, 14, false), 1), 0.8) },
        ["loop.waves"] = new() { v = 1, vol = 0.45, loop = true, make = r => Sea(r, 14) },
        ["amb.wind"] = new() { v = 1, bus = "amb", vol = 0.4, loop = true, make = r =>
        {
            const double L = 16; int n = Len(L + 2); var w = Wander(r, 0.35, L + 3); var g = Wander(r, 0.8, L + 3);
            var s = Filt(Brown(n, r), "bp", t => 220 + 650 * w(t), 0.7); Shape(s, t => 0.35 + 0.65 * Math.Pow(g(t), 1.5));
            var wh = Filt(White(n, r), "bp", t => 800 + 900 * w(t), 14); Shape(wh, t => 0.15 * Math.Pow(g(t), 3)); MixAt(s, wh);
            return Normalize(Loopify(s, 2), 0.8);
        } },
        ["amb.rain"] = new() { v = 1, bus = "amb", vol = 0.4, loop = true, make = r =>
        {
            const double L = 12; var s = Gain(PinkWash(r, L + 1.5, 700, 6500), 0.7);
            for (int i = 0; i < L * 600; i++) { double d = r.Range(0.004, 0.01), f = r.Range(2200, 7000); var c = Shape(Osc(Len(d), f), Ad(0.0003, d)); MixAt(s, c, r.Range(0, L + 1.4), r.Range(0.02, 0.12)); }
            for (int i = 0; i < L * 25; i++) { var k = WoodKnock(r, r.Range(500, 900), 0.03); MixAt(s, k, r.Range(0, L + 1.4), r.Range(0.03, 0.12)); }
            return Normalize(Loopify(s, 1.5), 0.75);
        } },
        ["amb.birds"] = new() { v = 1, bus = "amb", vol = 0.32, loop = true, make = r =>
        {
            const double L = 18; var s = Arr(L + 1);
            for (int i = 0; i < 16; i++) { int k = (int)Math.Floor(r.Next() * 3); bool far = r.Chance(0.6); var b = Bird(r, k); if (far) b = Lp(b, 3500); MixAt(s, b, r.Range(0, L), far ? r.Range(0.08, 0.2) : r.Range(0.25, 0.5)); }
            MixAt(s, Gain(PinkWash(r, L + 1, 300, 2500), 0.03)); return Normalize(Loopify(s, 1), 0.6);
        } },
        ["amb.winter"] = new() { v = 1, bus = "amb", vol = 0.3, loop = true, make = r =>
        {
            const double L = 16; int n = Len(L + 2); var g = Wander(r, 0.4, L + 3);
            var s = Shape(Filt(Pink(n, r), "bp", t => 1800 + 1500 * g(t), 0.6), t => 0.4 + 0.6 * g(t));
            MixAt(s, Shape(Filt(Brown(n, r), "lp", 300), t => 0.5 + 0.5 * g(t)), 0, 0.6); return Normalize(Loopify(s, 2), 0.6);
        } },
        ["amb.market"] = new() { v = 1, bus = "amb", vol = 0.3, loop = true, make = r =>
        {
            const double L = 14; var s = Voices(r, L + 1.5, 20, 100, 240, 4, 6.5, 0.2, 0.55, 1500);
            for (int i = 0; i < 6; i++) { var c = Coin(r); MixAt(s, c, r.Range(0, L), 0.05); }
            for (int i = 0; i < 4; i++) { double t = r.Range(0, L - 1); for (int j = 0; j < 3; j++) MixAt(s, Clang(r, 1900, 0.2, 0.4), t + j * 0.35, 0.04); }
            for (int i = 0; i < 3; i++) { double t0 = r.Range(0, L - 2); for (int j = 0; j < 8; j++) MixAt(s, WoodKnock(r, 200, 0.08), t0 + j * 0.18, 0.06); }
            return Normalize(Loopify(s, 1.5), 0.6);
        } },
        ["b.rain"] = new() { v = 1, vol = 0.35, loop = true, alias = "amb.rain" },
        ["amb.sea"] = new() { v = 1, bus = "amb", vol = 0.35, loop = true, alias = "loop.waves" },
    };

    /// <summary>Render all variants of a sound id. Reverb (1.4.7's send) is baked in with a small room.</summary>
    public static float[][] Render(string id, bool bake = true)
    {
        var def = ALL[id];
        if (def.alias != null) return Render(def.alias, bake);
        var outp = new float[def.v][];
        for (int v = 0; v < def.v; v++)
        {
            var x = def.make(new SRng(unchecked(HashStr(id) + (uint)(v * 7919))));
            if (bake && def.rev > 0 && !def.loop) x = Normalize(Room(Tail(x, 0.6 + def.rev), def.rev * 0.6, 1.1), Peak(x));
            outp[v] = x;
        }
        return outp;
    }
    static float[] Tail(float[] x, double sec) { var o = new float[x.Length + Len(sec)]; Array.Copy(x, o, x.Length); return o; }
    static double Peak(float[] x) { double m = 0; foreach (var v in x) m = Math.Max(m, Math.Abs(v)); return m; }
}
