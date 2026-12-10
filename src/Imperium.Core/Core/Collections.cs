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
    /// <summary>Bumped when a key is added or removed (not when a value is replaced).</summary>
    public int Version;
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
            if (!d.ContainsKey(k)) { Version++; if (!(stale.Count > 0 && stale.Remove(k))) { if (keys.Count > 0 && k < keys[^1]) sorted = false; keys.Add(k); } }
            d[k] = value;
        }
    }
    public T Get(int k) => d.TryGetValue(k, out var v) ? v : default;
    public bool Remove(int k) { if (!d.Remove(k)) return false; Version++; stale.Add(k); removed++; if (removed > 32 && removed > keys.Count / 2) Compact(); return true; }
    public void Clear() { Version++; d.Clear(); keys.Clear(); stale.Clear(); removed = 0; sorted = true; }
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
    // Small maps (the common case: costs, resources, modifiers) use a linear scan over one entry array; a dictionary
    // index is built only past SMALL entries. Removed slots stay as holes (key null) until compaction.
    const int SMALL = 12;
    struct E { public string k; public T v; }
    Dictionary<string, int> idx;
    E[] es;
    int n, count, dead, compactions; bool hasIntKey;
    /// <summary>Bumped on every write; lets pure functions of a map's contents memoise safely.</summary>
    public int Version;
    public OMap() { es = System.Array.Empty<E>(); }
    public OMap(int capacity) { es = capacity > 0 ? new E[capacity] : System.Array.Empty<E>(); }
    public int Count => count;
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    int Find(string k)
    {
        if (k == null) return -1;
        if (idx != null) return idx.TryGetValue(k, out var i) ? i : -1;
        var a = es;
        for (int i = 0; i < n; i++) { var x = a[i].k; if (ReferenceEquals(x, k) || (x != null && x.Length == k.Length && string.Equals(x, k))) return i; }
        return -1;
    }
    public bool ContainsKey(string k) => Find(k) >= 0;
    public T this[string k]
    {
        [MethodImpl(MethodImplOptions.AggressiveInlining)]
        get { int i = Find(k); return i >= 0 ? es[i].v : default; }
        set
        {
            Version++;
            int i = Find(k); if (i >= 0) { es[i].v = value; return; }
            if (n == es.Length) Grow();
            es[n].k = k; es[n].v = value;
            if (idx != null) idx[k] = n; else if (count + 1 > SMALL) BuildIdx(n + 1);
            n++; count++;
            if (!hasIntKey && IsIntKey(k)) hasIntKey = true;
        }
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    void Grow()
    {
        if (es.Length == 0) { es = new E[8]; return; }
        var a = new E[es.Length * 2];
        for (int i = 0; i < n; i++) a[i] = es[i];
        es = a;
    }
    void BuildIdx(int upTo) { idx = new Dictionary<string, int>(upTo * 2); for (int i = 0; i < upTo; i++) if (es[i].k != null) idx[es[i].k] = i; }
    public bool TryGetValue(string k, out T v) { int i = Find(k); if (i >= 0) { v = es[i].v; return true; } v = default; return false; }
    public bool Remove(string k)
    {
        int i = Find(k); if (i < 0) return false;
        Version++;
        idx?.Remove(k); es[i] = default; dead++; count--;
        if (dead > 16 && dead > n / 2) Compact();
        return true;
    }
    public void Clear() { Version++; idx = null; es = System.Array.Empty<E>(); n = count = dead = 0; hasIntKey = false; }
    void Compact()
    {
        int j = 0;
        for (int i = 0; i < n; i++) if (es[i].k != null) es[j++] = es[i];
        for (int i = j; i < n; i++) es[i] = default;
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
        var ints = new List<(long, int)>();
        for (int i = 0; i < n; i++) if (es[i].k != null && IsIntKey(es[i].k)) ints.Add((long.Parse(es[i].k), i));
        ints.Sort((a, b) => a.Item1.CompareTo(b.Item1));
        foreach (var x in ints) o.Add(x.Item2);
        for (int i = 0; i < n; i++) if (es[i].k != null && !IsIntKey(es[i].k)) o.Add(i);
        return o;
    }
    public List<string> Keys() { var r = new List<string>(count); foreach (var kv in this) r.Add(kv.Key); return r; }
    public List<T> Values() { var r = new List<T>(count); foreach (var kv in this) r.Add(kv.Value); return r; }
    public Enumerator GetEnumerator() => new Enumerator(this);
    IEnumerator<KeyValuePair<string, T>> IEnumerable<KeyValuePair<string, T>>.GetEnumerator() => GetEnumerator();
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
    /// <summary>JS property order: integer-like keys ascending, then insertion order. Keys added during the loop are not visited.</summary>
    public struct Enumerator : IEnumerator<KeyValuePair<string, T>>
    {
        readonly OMap<T> m; readonly List<int> order; readonly int end, cv; int i; KeyValuePair<string, T> cur;
        internal Enumerator(OMap<T> m) { this.m = m; order = m.hasIntKey ? m.Order() : null; end = order?.Count ?? m.n; cv = m.compactions; i = -1; cur = default; }
        public bool MoveNext()
        {
            while (++i < end)
            {
                if (m.compactions != cv) throw new InvalidOperationException("OMap compacted during enumeration");
                int j = order != null ? order[i] : i;
                var e = m.es[j]; if (e.k != null) { cur = new KeyValuePair<string, T>(e.k, e.v); return true; }
            }
            return false;
        }
        public KeyValuePair<string, T> Current => cur;
        object IEnumerator.Current => cur;
        public void Reset() => i = -1;
        public void Dispose() { }
    }
    public OMap<T> Clone() { var c = new OMap<T>(count); foreach (var kv in this) c[kv.Key] = kv.Value; return c; }
}

/// <summary>Number bags ({ food: 1, gold: 3 }) with JS defaults: a missing key reads 0.</summary>
public sealed class NumMap : IEnumerable<KeyValuePair<string, double>>
{
    readonly OMap<double> m;
    public NumMap() { m = new OMap<double>(); }
    public NumMap(int capacity) { m = new OMap<double>(capacity); }
    public int Version => m.Version;
    // Memo slot for Combat.strength (a pure function of this map, the mods map and the siege flag).
    internal NumMap memoMods; internal int memoV = -1, memoModsV; internal bool memoSiege; internal double memoVal;
    public double this[string k] { get => m[k]; set => m[k] = value; }
    public bool Has(string k) => m.ContainsKey(k);
    public int Count => m.Count;
    public bool Remove(string k) => m.Remove(k);
    public void Clear() => m.Clear();
    public List<string> Keys() => m.Keys();
    public List<double> Values() => m.Values();
    public double Add(string k, double v) { double x = m[k] + v; m[k] = x; return x; }
    public NumMap Clone() { var c = new NumMap(m.Count); foreach (var kv in m) c[kv.Key] = kv.Value; return c; }
    public double Sum() { double s = 0; foreach (var kv in m) s += kv.Value; return s; }
    public OMap<double>.Enumerator GetEnumerator() => m.GetEnumerator();
    IEnumerator<KeyValuePair<string, double>> IEnumerable<KeyValuePair<string, double>>.GetEnumerator() => m.GetEnumerator();
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
    public static NumMap Of(params (string, double)[] kv) { var n = new NumMap(kv.Length); foreach (var (k, v) in kv) n[k] = v; return n; }
}

public static class NumMapExt
{
    /// <summary>JS `m?.[k] ?? d`: the value if the key exists, else d.</summary>
    public static double Get(this NumMap m, string k, double d) => m != null && m.Has(k) ? m[k] : d;
}
