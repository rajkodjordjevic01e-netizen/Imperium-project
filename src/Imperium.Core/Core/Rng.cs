namespace Imperium.Core;

/// <summary>Seeded PRNG, mulberry32, bit-identical to core/rng.js. State is one uint so saves continue the stream.</summary>
public sealed class Rng
{
    public uint s;
    public Rng(string seed) { s = HashString(seed); if (s == 0) s = 1; }
    public Rng(uint seed) { s = seed; if (s == 0) s = 1; }
    public static Rng FromState(uint st) { var r = new Rng(1u); r.s = st; return r; }

    public static uint HashString(string str)
    {
        unchecked
        {
            uint h = 1779033703u ^ (uint)str.Length;
            for (int i = 0; i < str.Length; i++)
            {
                h = (h ^ str[i]) * 3432918353u;
                h = (h << 13) | (h >> 19);
            }
            h = (h ^ (h >> 16)) * 2246822507u;
            h = (h ^ (h >> 13)) * 3266489909u;
            h ^= h >> 16;
            return h;
        }
    }

    public double Next()
    {
        unchecked
        {
            uint t = s = s + 0x6d2b79f5u;
            t = (t ^ (t >> 15)) * (t | 1u);
            t ^= t + (t ^ (t >> 7)) * (t | 61u);
            return (t ^ (t >> 14)) / 4294967296.0;
        }
    }
    public double Float(double a = 0, double b = 1) => a + (b - a) * Next();
    /// <summary>inclusive</summary>
    public int Int(double a, double b) => (int)Math.Floor(Float(a, b + 1));
    public bool Chance(double p) => Next() < p;
    public T Pick<T>(IList<T> arr) => arr.Count == 0 ? default : arr[(int)Math.Floor(Next() * arr.Count)];
    public T Weighted<T>(IList<T> items, Func<T, double> w)
    {
        double total = 0;
        foreach (var it in items) total += Math.Max(0, w(it));
        if (total <= 0) return items.Count > 0 ? items[0] : default;
        double r = Next() * total;
        foreach (var it in items) { r -= Math.Max(0, w(it)); if (r <= 0) return it; }
        return items[items.Count - 1];
    }
    public List<T> Shuffle<T>(List<T> arr)
    {
        for (int i = arr.Count - 1; i > 0; i--) { int j = (int)Math.Floor(Next() * (i + 1)); (arr[i], arr[j]) = (arr[j], arr[i]); }
        return arr;
    }
    public double Gauss(double mean = 0, double sd = 1)
    {
        double u = Math.Max(1e-9, Next()), v = Next();
        return mean + sd * Math.Sqrt(-2 * JsMath.log(u)) * JsMath.cos(2 * Math.PI * v);
    }
    public Rng Fork(string label) => new Rng(HashString(label + ":" + s));
}
