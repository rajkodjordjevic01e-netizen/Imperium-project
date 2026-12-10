using System.Collections;
using System.Runtime.CompilerServices;

namespace Imperium.Core;

/// <summary>
/// An object used as a dictionary with integer keys (state.chars, state.armies, opinion maps...). JS iterates
/// integer-like keys in ascending order; so does this. Safe to add/remove while iterating (like for..in).
/// </summary>
public sealed class IdMap<T> : IEnumerable<KeyValuePair<int, T>>
{
    readonly Dictionary<int, T> d = new();
    readonly List<int> keys = new();
    readonly HashSet<int> stale = new(); // removed keys still listed in `keys` (lazy compaction)
    bool sorted = true; int removed;
    public int Count => d.Count;
    public bool ContainsKey(int k) => d.ContainsKey(k);
    public bool TryGetValue(int k, out T v) => d.TryGetValue(k, out v);
    /// <summary>JS obj[k]: missing gives default.</summary>
    public T this[int k]
    {
        [MethodImpl(MethodImplOptions.AggressiveInlining)]
        get => d.TryGetValue(k, out var v) ? v : default;
        set
        {
            if (!d.ContainsKey(k) && !(stale.Count > 0 && stale.Remove(k))) { if (keys.Count > 0 && k < keys[^1]) sorted = false; keys.Add(k); }
            d[k] = value;
        }
    }
    public T Get(int k) => d.TryGetValue(k, out var v) ? v : default;
    public bool Remove(int k) { if (!d.Remove(k)) return false; stale.Add(k); removed++; if (removed > 32 && removed > keys.Count / 2) Compact(); return true; }
    public void Clear() { d.Clear(); keys.Clear(); stale.Clear(); removed = 0; sorted = true; }
    void Compact() { keys.RemoveAll(k => !d.ContainsKey(k)); stale.Clear(); removed = 0; }
    void EnsureSorted() { if (!sorted) { Compact(); keys.Sort(); sorted = true; } }
    /// <summary>Keys ascending (snapshot).</summary>
    public List<int> Keys() { EnsureSorted(); var r = new List<int>(d.Count); foreach (var k in keys) if (d.ContainsKey(k)) r.Add(k); return r; }
    /// <summary>Object.values order (snapshot).</summary>
    public List<T> Values() { EnsureSorted(); var r = new List<T>(d.Count); foreach (var k in keys) if (d.TryGetValue(k, out var v)) r.Add(v); return r; }
    public IEnumerator<KeyValuePair<int, T>> GetEnumerator()
    {
        EnsureSorted();
        int n = keys.Count; var snap = keys.GetRange(0, n);
        for (int i = 0; i < n; i++) { int k = snap[i]; if (d.TryGetValue(k, out var v)) yield return new KeyValuePair<int, T>(k, v); }
    }
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
    /// <summary>Iterate values (ascending key) without allocating a snapshot list. Do not add keys during it.</summary>
    public ValueEnum ValuesFast() { EnsureSorted(); return new ValueEnum(this); }
    public struct ValueEnum
    {
        readonly IdMap<T> m; int i; T cur;
        internal ValueEnum(IdMap<T> m) { this.m = m; i = -1; cur = default; }
        public ValueEnum GetEnumerator() => this;
        public T Current => cur;
        public bool MoveNext()
        {
            while (++i < m.keys.Count) if (m.d.TryGetValue(m.keys[i], out cur)) return true;
            return false;
        }
    }
}

/// <summary>
/// An object used as a dictionary with string keys. Iteration follows JS property order: integer-like keys
/// ascending first, then the others in insertion order. Deleting and re-adding moves a key to the end, as in JS.
/// </summary>
public sealed class OMap<T> : IEnumerable<KeyValuePair<string, T>>
{
    // Small maps (the common case: costs, resources, modifiers) use a linear scan over parallel arrays; a dictionary
    // index is built only past SMALL entries. Removed slots stay as holes (live=false) until compaction.
    const int SMALL = 12;
    Dictionary<string, int> idx;
    string[] ks = System.Array.Empty<string>();
    T[] vs = System.Array.Empty<T>();
    bool[] live = System.Array.Empty<bool>();
    int n, count, dead, compactions; bool hasIntKey;
    public int Count => count;
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    int Find(string k)
    {
        if (k == null) return -1;
        if (idx != null) return idx.TryGetValue(k, out var i) ? i : -1;
        for (int i = 0; i < n; i++) if (live[i] && (ReferenceEquals(ks[i], k) || string.Equals(ks[i], k))) return i;
        return -1;
    }
    public bool ContainsKey(string k) => Find(k) >= 0;
    public T this[string k]
    {
        [MethodImpl(MethodImplOptions.AggressiveInlining)]
        get { int i = Find(k); return i >= 0 ? vs[i] : default; }
        set
        {
            int i = Find(k); if (i >= 0) { vs[i] = value; return; }
            if (n == ks.Length) Grow();
            ks[n] = k; vs[n] = value; live[n] = true;
            if (idx != null) idx[k] = n; else if (count + 1 > SMALL) BuildIdx(n + 1);
            n++; count++;
            if (!hasIntKey && IsIntKey(k)) hasIntKey = true;
        }
    }
    void Grow()
    {
        int cap = ks.Length == 0 ? 4 : ks.Length * 2;
        System.Array.Resize(ref ks, cap); System.Array.Resize(ref vs, cap); System.Array.Resize(ref live, cap);
    }
    void BuildIdx(int upTo) { idx = new Dictionary<string, int>(upTo * 2); for (int i = 0; i < upTo; i++) if (live[i]) idx[ks[i]] = i; }
    public bool TryGetValue(string k, out T v) { int i = Find(k); if (i >= 0) { v = vs[i]; return true; } v = default; return false; }
    public bool Remove(string k)
    {
        int i = Find(k); if (i < 0) return false;
        idx?.Remove(k); live[i] = false; vs[i] = default; ks[i] = null; dead++; count--;
        if (dead > 16 && dead > n / 2) Compact();
        return true;
    }
    public void Clear() { idx = null; ks = System.Array.Empty<string>(); vs = System.Array.Empty<T>(); live = System.Array.Empty<bool>(); n = count = dead = 0; hasIntKey = false; }
    void Compact()
    {
        int j = 0;
        for (int i = 0; i < n; i++) if (live[i]) { ks[j] = ks[i]; vs[j] = vs[i]; live[j] = true; j++; }
        for (int i = j; i < n; i++) { ks[i] = null; vs[i] = default; live[i] = false; }
        n = j; dead = 0; compactions++;
        if (idx != null) { if (count > SMALL) BuildIdx(n); else idx = null; }
    }
    static bool IsIntKey(string k)
    {
        if (k.Length == 0 || k.Length > 10) return false;
        if (k == "0") return true;
        if (k[0] < '1' || k[0] > '9') return false;
        foreach (var c in k) if (c < '0' || c > '9') return false;
        return long.Parse(k) < 4294967295L;
    }
    List<int> Order()
    {
        var o = new List<int>(count);
        if (hasIntKey)
        {
            var ints = new List<(long, int)>();
            for (int i = 0; i < n; i++) if (live[i] && IsIntKey(ks[i])) ints.Add((long.Parse(ks[i]), i));
            ints.Sort((a, b) => a.Item1.CompareTo(b.Item1));
            foreach (var x in ints) o.Add(x.Item2);
            for (int i = 0; i < n; i++) if (live[i] && !IsIntKey(ks[i])) o.Add(i);
        }
        else for (int i = 0; i < n; i++) if (live[i]) o.Add(i);
        return o;
    }
    public List<string> Keys() { var r = new List<string>(count); foreach (var kv in this) r.Add(kv.Key); return r; }
    public List<T> Values() { var r = new List<T>(count); foreach (var kv in this) r.Add(kv.Value); return r; }
    public IEnumerator<KeyValuePair<string, T>> GetEnumerator()
    {
        if (!hasIntKey)
        {
            // insertion order; a snapshot of the length so additions during the loop are not visited (as before)
            int end = n, cv = compactions;
            for (int i = 0; i < end; i++)
            {
                if (compactions != cv) throw new InvalidOperationException("OMap compacted during enumeration");
                if (live[i]) yield return new KeyValuePair<string, T>(ks[i], vs[i]);
            }
            yield break;
        }
        foreach (var kv in Slow()) yield return kv;
    }
    IEnumerable<KeyValuePair<string, T>> Slow() { foreach (var i in Order()) if (live[i]) yield return new KeyValuePair<string, T>(ks[i], vs[i]); }
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
    public OMap<T> Clone() { var c = new OMap<T>(); foreach (var kv in this) c[kv.Key] = kv.Value; return c; }
}

/// <summary>Number bags ({ food: 1, gold: 3 }) with JS defaults: a missing key reads 0.</summary>
public sealed class NumMap : IEnumerable<KeyValuePair<string, double>>
{
    readonly OMap<double> m = new();
    public double this[string k] { get => m[k]; set => m[k] = value; }
    public bool Has(string k) => m.ContainsKey(k);
    public int Count => m.Count;
    public bool Remove(string k) => m.Remove(k);
    public void Clear() => m.Clear();
    public List<string> Keys() => m.Keys();
    public List<double> Values() => m.Values();
    public double Add(string k, double v) { double x = m[k] + v; m[k] = x; return x; }
    public NumMap Clone() { var c = new NumMap(); foreach (var kv in m) c[kv.Key] = kv.Value; return c; }
    public double Sum() { double s = 0; foreach (var kv in m) s += kv.Value; return s; }
    public IEnumerator<KeyValuePair<string, double>> GetEnumerator() => m.GetEnumerator();
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
    public static NumMap Of(params (string, double)[] kv) { var n = new NumMap(); foreach (var (k, v) in kv) n[k] = v; return n; }
}

public static class NumMapExt
{
    /// <summary>JS `m?.[k] ?? d`: the value if the key exists, else d.</summary>
    public static double Get(this NumMap m, string k, double d) => m != null && m.Has(k) ? m[k] : d;
}
