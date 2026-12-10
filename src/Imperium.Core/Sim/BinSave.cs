using System.Buffers.Binary;
using System.IO.Compression;
using System.Linq.Expressions;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;
using Imperium.Core;

namespace Imperium.Sim;

/// <summary>
/// 2.0 save format (G6): compact binary, Brotli-compressed, sectioned by top-level World field.
/// It stores exactly the members the JSON save stores (the member list comes from System.Text.Json's own contract),
/// so a binary round trip equals a JSON round trip, except that numbers are kept bit-exact (JSON turns Infinity into null).
///
/// Layout (after the 8-byte header "IMP2" + format version): Brotli stream of
///   schema   - every class type written: full name + its members (name, member type), in write order
///   strings  - interned string table
///   sections - one per World member: name, byte length, payload (an unknown section is skipped; a missing one keeps its default)
/// Future proofing: a class whose members changed since the save was written is read by member name
/// (new members keep their defaults, removed members are read with their old type and dropped).
/// Values whose shape the codec does not know (object, JsonElement, extension data) are embedded as JSON.
/// </summary>
public static class BinSave
{
    /// <summary>Diagnostics: values written as embedded JSON, by type (count, bytes). Null = off.</summary>
    public static Dictionary<string, (int n, long bytes)> Stats;
    const uint MAGIC = 0x32504D49; // "IMP2"
    const int FORMAT = 1;

    // ------------------------------------------------------------------ public API
    /// <summary>Brotli quality 3, 4 MB window: y150 Large ~2.9 MB, ~60 ms to compress, ~25 ms to decompress.</summary>
    public const int QUALITY = 3, WINDOW = 22;
    public static byte[] Save(World w) => Compress(Encode(w));
    /// <summary>Background save: the state is encoded on the calling (sim) thread, the slow part (compression and writing) runs on a worker.</summary>
    public static Task SaveAsync(World w, string path) { var raw = Encode(w); return Task.Run(() => File.WriteAllBytes(path, Compress(raw))); }
    public static byte[] Compress(byte[] raw)
    {
        var dst = new byte[12 + BrotliEncoder.GetMaxCompressedLength(raw.Length)];
        BinaryPrimitives.WriteUInt32LittleEndian(dst, MAGIC); BinaryPrimitives.WriteInt32LittleEndian(dst.AsSpan(4), FORMAT); BinaryPrimitives.WriteInt32LittleEndian(dst.AsSpan(8), raw.Length);
        using var enc = new BrotliEncoder(QUALITY, WINDOW);
        var st = enc.Compress(raw, dst.AsSpan(12), out _, out int written, true);
        if (st != System.Buffers.OperationStatus.Done) throw new InvalidOperationException("Brotli: " + st);
        return dst.AsSpan(0, 12 + written).ToArray();
    }
    public static bool IsBinary(ReadOnlySpan<byte> data) => data.Length >= 12 && BinaryPrimitives.ReadUInt32LittleEndian(data) == MAGIC;
    public static World Load(byte[] data)
    {
        if (!IsBinary(data)) throw new InvalidDataException("not an IMPERIUM 2.0 save");
        int fmt = BinaryPrimitives.ReadInt32LittleEndian(data.AsSpan(4));
        if (fmt > FORMAT) throw new InvalidDataException($"save format {fmt} is newer than this build ({FORMAT})");
        var raw = new byte[BinaryPrimitives.ReadInt32LittleEndian(data.AsSpan(8))];
        if (!BrotliDecoder.TryDecompress(data.AsSpan(12), raw, out int got) || got != raw.Length) throw new InvalidDataException("save is damaged (decompression failed)");
        var w = Decode(raw);
        w.AfterLoad();
        return w;
    }

    /// <summary>Uncompressed payload (schema + strings + sections).</summary>
    public static byte[] Encode(World w)
    {
        // parity mode writes what 1.4.7 writes (no PEACE_STATS), exactly like the JSON export
        ProvinceStats[] keep = null;
        if (!Cadence.Normal(w)) { keep = new ProvinceStats[w.provinces.Count]; for (int i = 0; i < keep.Length; i++) { keep[i] = w.provinces[i].peaceStats; w.provinces[i].peaceStats = null; } }
        try
        {
            var body = new Wr();
            var plan = Plan.Of(typeof(World));
            body.UVar((ulong)plan.Members.Length);
            foreach (var m in plan.Members)
            {
                body.Str(m.Name);
                long __t0 = System.Diagnostics.Stopwatch.GetTimestamp();
                var sec = new Wr { strIx = body.strIx, strs = body.strs, types = body.types, typeList = body.typeList };
                m.Write(sec, w);
                body.UVar((ulong)sec.n); body.Bytes(sec.buf.AsSpan(0, sec.n));
                if (Stats != null) Stats["section " + m.Name] = ((int)(System.Diagnostics.Stopwatch.GetElapsedTime(__t0).TotalMilliseconds * 10), sec.n);
            }
            var head = new Wr();
            head.UVar((ulong)body.typeList.Count);
            foreach (var t in body.typeList)
            {
                var p = Plan.Of(t);
                head.Text(t.FullName); head.UVar((ulong)p.Members.Length);
                foreach (var m in p.Members) { head.Text(m.Name); head.Text(TypeName(m.Type)); }
            }
            head.UVar((ulong)body.strs.Count);
            foreach (var s in body.strs) head.Text(s);
            head.Bytes(body.buf.AsSpan(0, body.n));
            return head.buf.AsSpan(0, head.n).ToArray();
        }
        finally { if (keep != null) for (int i = 0; i < keep.Length; i++) w.provinces[i].peaceStats = keep[i]; }
    }
    public static World Decode(byte[] raw)
    {
        var r = new Rd(raw);
        int nt = (int)r.UVar();
        r.fileTypes = new FileType[nt];
        for (int i = 0; i < nt; i++)
        {
            var ft = new FileType { Name = r.Text() };
            int nm = (int)r.UVar(); ft.Members = new (string, string)[nm];
            for (int j = 0; j < nm; j++) ft.Members[j] = (r.Text(), r.Text());
            ft.Type = FindType(ft.Name);
            if (ft.Type != null)
            {
                var cur = Plan.Of(ft.Type);
                ft.Same = cur.Members.Length == nm && cur.Members.Select((m, j) => m.Name == ft.Members[j].Item1 && TypeName(m.Type) == ft.Members[j].Item2).All(x => x);
            }
            r.fileTypes[i] = ft;
        }
        int ns = (int)r.UVar(); r.strs = new string[ns + 1];
        for (int i = 1; i <= ns; i++) r.strs[i] = r.Text();
        var w = new World();
        var plan = Plan.Of(typeof(World));
        int nsec = (int)r.UVar();
        for (int i = 0; i < nsec; i++)
        {
            string name = r.Str(); int len = (int)r.UVar(); int end = r.p + len;
            var m = plan.ByName.GetValueOrDefault(name);
            if (m != null) m.Read(r, w);
            r.p = end; // skips an unknown section (and guards against a member reading short)
        }
        return w;
    }

    // ------------------------------------------------------------------ byte buffers
    internal sealed class Wr
    {
        public byte[] buf = new byte[1 << 16]; public int n;
        public Dictionary<string, int> strIx = new(); public List<string> strs = new();
        public Dictionary<Type, int> types = new(); public List<Type> typeList = new();
        static int nextId; public readonly int id = System.Threading.Interlocked.Increment(ref nextId); public HashSet<Type> seen;
        void Ensure(int k) { if (n + k > buf.Length) Array.Resize(ref buf, Math.Max(buf.Length * 2, n + k)); }
        public void Byte(byte b) { Ensure(1); buf[n++] = b; }
        public void Bytes(ReadOnlySpan<byte> b) { Ensure(b.Length); b.CopyTo(buf.AsSpan(n)); n += b.Length; }
        public void UVar(ulong v) { Ensure(10); while (v >= 0x80) { buf[n++] = (byte)(v | 0x80); v >>= 7; } buf[n++] = (byte)v; }
        public void SVar(long v) => UVar((ulong)((v << 1) ^ (v >> 63)));
        /// <summary>Integers (the common case) as tagged varints, everything else as raw IEEE bits.</summary>
        public void Double(double d)
        {
            if (d == Math.Floor(d) && Math.Abs(d) < 4e15 && !(d == 0 && double.IsNegative(d))) { long l = (long)d; UVar(((ulong)((l << 1) ^ (l >> 63))) << 1); }
            else { UVar(1); Ensure(8); BinaryPrimitives.WriteInt64LittleEndian(buf.AsSpan(n), BitConverter.DoubleToInt64Bits(d)); n += 8; }
        }
        public void Str(string s)
        {
            if (s == null) { UVar(0); return; }
            if (!strIx.TryGetValue(s, out var i)) { i = strs.Count + 1; strIx[s] = i; strs.Add(s); }
            UVar((ulong)i);
        }
        public void Text(string s) { int len = Encoding.UTF8.GetByteCount(s); UVar((ulong)len); Ensure(len); Encoding.UTF8.GetBytes(s, buf.AsSpan(n)); n += len; }
        public void Class(Type t) { if (!types.ContainsKey(t)) { types[t] = typeList.Count; typeList.Add(t); } }
    }
    internal sealed class Rd
    {
        public readonly byte[] buf; public int p; public string[] strs; public FileType[] fileTypes;
        Dictionary<Type, FileType> byType;
        public Rd(byte[] b) { buf = b; }
        public byte Byte() => buf[p++];
        public ulong UVar() { ulong v = 0; int sh = 0; byte b; do { b = buf[p++]; v |= (ulong)(b & 0x7f) << sh; sh += 7; } while ((b & 0x80) != 0); return v; }
        public long SVar() { ulong u = UVar(); return (long)(u >> 1) ^ -(long)(u & 1); }
        public double Double()
        {
            ulong u = UVar();
            if ((u & 1) == 0) { u >>= 1; return (long)(u >> 1) ^ -(long)(u & 1); }
            double d = BitConverter.Int64BitsToDouble(BinaryPrimitives.ReadInt64LittleEndian(buf.AsSpan(p))); p += 8; return d;
        }
        public string Str() { int i = (int)UVar(); return i == 0 ? null : strs[i]; }
        public string Text() { int len = (int)UVar(); var s = Encoding.UTF8.GetString(buf, p, len); p += len; return s; }
        public FileType FileTypeOf(Type t)
        {
            byType ??= fileTypes.Where(f => f.Type != null).ToDictionary(f => f.Type);
            return byType.GetValueOrDefault(t);
        }
    }
    internal sealed class FileType { public string Name; public (string name, string type)[] Members; public Type Type; public bool Same; }

    // ------------------------------------------------------------------ class plans (member lists from the JSON contract)
    internal sealed class Member
    {
        public string Name; public Type Type; public MemberInfo Mi; // Mi: set when the member is a plain field/property (compiled inline)
        public Action<Wr, object> Write; public Action<Rd, object> Read;
    }
    internal sealed class Plan
    {
        public Member[] Members; public Dictionary<string, Member> ByName; public Func<object> Create;
        /// <summary>All members in one compiled method (one call per object instead of one per member).</summary>
        public Action<Wr, object> WriteAll; public Action<Rd, object> ReadAll;
        static readonly Dictionary<Type, Plan> cache = new();
        public static Plan Of(Type t)
        {
            lock (cache)
            {
                if (cache.TryGetValue(t, out var p)) return p;
                p = new Plan(); cache[t] = p; // registered before members are built (recursive types)
                if (!StateJson.Options.IsReadOnly) StateJson.Options.MakeReadOnly(populateMissingResolver: true);
                var ti = StateJson.Options.GetTypeInfo(t);
                p.Create = ti.CreateObject ?? (() => Activator.CreateInstance(t, true));
                var list = new List<Member>();
                foreach (var jp in ti.Properties)
                {
                    if (jp.Get == null || jp.Set == null && !jp.IsExtensionData) continue;
                    var mi = jp.AttributeProvider as MemberInfo;
                    list.Add(MakeMember(t, jp, mi));
                }
                p.Members = list.ToArray(); p.ByName = p.Members.ToDictionary(m => m.Name);
                BuildAll(t, p);
                return p;
            }
        }
        static void BuildAll(Type t, Plan p)
        {
            var wP = Expression.Parameter(typeof(Wr)); var rP = Expression.Parameter(typeof(Rd)); var oP = Expression.Parameter(typeof(object));
            var typed = Expression.Variable(t);
            var wl = new List<Expression> { Expression.Assign(typed, Expression.Convert(oP, t)) };
            var rl = new List<Expression> { Expression.Assign(typed, Expression.Convert(oP, t)) };
            foreach (var m in p.Members)
            {
                if (m.Mi == null) { wl.Add(Expression.Invoke(Expression.Constant(m.Write), wP, oP)); rl.Add(Expression.Invoke(Expression.Constant(m.Read), rP, oP)); continue; }
                var acc = Expression.MakeMemberAccess(typed, m.Mi); var mt = m.Type;
                if (mt == typeof(double)) { wl.Add(Expression.Call(wP, typeof(Wr).GetMethod(nameof(Wr.Double)), acc)); rl.Add(Expression.Assign(acc, Expression.Call(rP, typeof(Rd).GetMethod(nameof(Rd.Double))))); }
                else if (mt == typeof(string)) { wl.Add(Expression.Call(wP, typeof(Wr).GetMethod(nameof(Wr.Str)), acc)); rl.Add(Expression.Assign(acc, Expression.Call(rP, typeof(Rd).GetMethod(nameof(Rd.Str))))); }
                else if (mt == typeof(int)) { wl.Add(Expression.Call(wP, typeof(Wr).GetMethod(nameof(Wr.SVar)), Expression.Convert(acc, typeof(long)))); rl.Add(Expression.Assign(acc, Expression.Convert(Expression.Call(rP, typeof(Rd).GetMethod(nameof(Rd.SVar))), typeof(int)))); }
                else
                {
                    var codec = typeof(Codec<>).MakeGenericType(mt);
                    wl.Add(Expression.Invoke(Expression.Field(null, codec.GetField(nameof(Codec<int>.W))), wP, acc));
                    rl.Add(Expression.Assign(acc, Expression.Invoke(Expression.Field(null, codec.GetField(nameof(Codec<int>.R))), rP)));
                }
            }
            p.WriteAll = Expression.Lambda<Action<Wr, object>>(Expression.Block(new[] { typed }, wl), wP, oP).Compile();
            p.ReadAll = Expression.Lambda<Action<Rd, object>>(Expression.Block(new[] { typed }, rl), rP, oP).Compile();
        }
        static Member MakeMember(Type owner, JsonPropertyInfo jp, MemberInfo mi)
        {
            var m = new Member { Name = jp.Name, Type = jp.PropertyType };
            bool direct = mi is FieldInfo || mi is PropertyInfo pi && pi.CanRead && pi.CanWrite && pi.GetIndexParameters().Length == 0;
            if (direct && !jp.IsExtensionData)
            {
                m.Mi = mi;
                // typed accessors: (w, o) => Codec<T>.Write(w, ((Owner)o).member)
                var wP = Expression.Parameter(typeof(Wr)); var oP = Expression.Parameter(typeof(object));
                var codec = typeof(Codec<>).MakeGenericType(m.Type);
                var acc = Expression.MakeMemberAccess(Expression.Convert(oP, owner), mi);
                var wf = Expression.Field(null, codec.GetField(nameof(Codec<int>.W)));
                m.Write = Expression.Lambda<Action<Wr, object>>(Expression.Invoke(wf, wP, acc), wP, oP).Compile();
                var rP = Expression.Parameter(typeof(Rd));
                var rf = Expression.Field(null, codec.GetField(nameof(Codec<int>.R)));
                m.Read = Expression.Lambda<Action<Rd, object>>(Expression.Assign(Expression.MakeMemberAccess(Expression.Convert(oP, owner), mi), Expression.Invoke(rf, rP)), rP, oP).Compile();
            }
            else
            {
                var get = jp.Get; var set = jp.Set; var t = m.Type;
                m.Write = (w, o) => Generic.Write(w, t, get(o));
                m.Read = (r, o) => { var v = Generic.Read(r, t); set?.Invoke(o, v); };
            }
            return m;
        }
    }

    // ------------------------------------------------------------------ codecs
    /// <summary>Per-type writer/reader, built once.</summary>
    internal static class Codec<T>
    {
        public static readonly Action<Wr, T> W;
        public static readonly Func<Rd, T> R;
        static Codec() { var (w, r) = Build.For<T>(); W = w; R = r; }
    }
    static class Generic
    {
        static readonly Dictionary<Type, (Action<Wr, object> w, Func<Rd, object> r)> cache = new();
        static (Action<Wr, object> w, Func<Rd, object> r) Get(Type t)
        {
            lock (cache)
            {
                if (cache.TryGetValue(t, out var c)) return c;
                var m = typeof(Generic).GetMethod(nameof(Make), BindingFlags.NonPublic | BindingFlags.Static).MakeGenericMethod(t);
                c = ((Action<Wr, object>, Func<Rd, object>))m.Invoke(null, null);
                cache[t] = c; return c;
            }
        }
        static (Action<Wr, object>, Func<Rd, object>) Make<T>() => ((w, o) => Codec<T>.W(w, (T)o), r => Codec<T>.R(r));
        public static void Write(Wr w, Type t, object v) => Get(t).w(w, v);
        public static object Read(Rd r, Type t) => Get(t).r(r);
    }
    static class Build
    {
        public static (Action<Wr, T>, Func<Rd, T>) For<T>()
        {
            var t = typeof(T);
            object pair = t switch
            {
                _ when t == typeof(double) => ((Action<Wr, double>)((w, v) => w.Double(v)), (Func<Rd, double>)(r => r.Double())),
                _ when t == typeof(double?) => ((Action<Wr, double?>)((w, v) => { if (v == null) w.Byte(0); else { w.Byte(1); w.Double(v.Value); } }), (Func<Rd, double?>)(r => r.Byte() == 0 ? null : r.Double())),
                _ when t == typeof(int) => ((Action<Wr, int>)((w, v) => w.SVar(v)), (Func<Rd, int>)(r => (int)r.SVar())),
                _ when t == typeof(int?) => ((Action<Wr, int?>)((w, v) => { if (v == null) w.Byte(0); else { w.Byte(1); w.SVar(v.Value); } }), (Func<Rd, int?>)(r => r.Byte() == 0 ? null : (int)r.SVar())),
                _ when t == typeof(long) => ((Action<Wr, long>)((w, v) => w.SVar(v)), (Func<Rd, long>)(r => r.SVar())),
                _ when t == typeof(uint) => ((Action<Wr, uint>)((w, v) => w.UVar(v)), (Func<Rd, uint>)(r => (uint)r.UVar())),
                _ when t == typeof(bool) => ((Action<Wr, bool>)((w, v) => w.Byte(v ? (byte)1 : (byte)0)), (Func<Rd, bool>)(r => r.Byte() != 0)),
                _ when t == typeof(bool?) => ((Action<Wr, bool?>)((w, v) => w.Byte(v == null ? (byte)0 : v.Value ? (byte)2 : (byte)1)), (Func<Rd, bool?>)(r => r.Byte() switch { 0 => null, 2 => true, _ => false })),
                _ when t == typeof(string) => ((Action<Wr, string>)((w, v) => w.Str(v)), (Func<Rd, string>)(r => r.Str())),
                _ when t == typeof(NumMap) => (NumMapW(), NumMapR()),
                _ => null,
            };
            if (pair != null) return ((Action<Wr, T>, Func<Rd, T>))pair;
            if (t.IsGenericType)
            {
                var g = t.GetGenericTypeDefinition(); var a = t.GetGenericArguments();
                string name = g == typeof(List<>) ? nameof(ListC) : g == typeof(OMap<>) ? nameof(OMapC) : g == typeof(IdMap<>) ? nameof(IdMapC)
                    : g == typeof(Dictionary<,>) && a[0] == typeof(string) && a[1] != typeof(JsonElement) && a[1] != typeof(System.Text.Json.Nodes.JsonNode) ? nameof(DictSC)
                    : g == typeof(Dictionary<,>) && a[0] == typeof(int) ? nameof(DictIC) : null;
                if (name != null && t == (g == typeof(Dictionary<,>) ? typeof(Dictionary<,>).MakeGenericType(a) : t))
                {
                    var el = g == typeof(Dictionary<,>) ? a[1] : a[0];
                    return ((Action<Wr, T>, Func<Rd, T>))typeof(Build).GetMethod(name, BindingFlags.NonPublic | BindingFlags.Static).MakeGenericMethod(el).Invoke(null, null);
                }
            }
            if (t.IsArray && t.GetArrayRank() == 1)
                return ((Action<Wr, T>, Func<Rd, T>))typeof(Build).GetMethod(nameof(ArrayC), BindingFlags.NonPublic | BindingFlags.Static).MakeGenericMethod(t.GetElementType()).Invoke(null, null);
            if (t.IsClass && t.Namespace != null && t.Namespace.StartsWith("Imperium") && t != typeof(JsObj) && !typeof(System.Collections.IEnumerable).IsAssignableFrom(t))
                return ClassC<T>();
            return JsonC<T>();
        }
        static Action<Wr, NumMap> NumMapW() => (w, m) =>
        {
            if (m == null) { w.UVar(0); return; }
            w.UVar((ulong)m.Count + 1);
            foreach (var kv in m) { w.Str(kv.Key); w.Double(kv.Value); }
        };
        static Func<Rd, NumMap> NumMapR() => r =>
        {
            int n = (int)r.UVar(); if (n == 0) return null; n--;
            var m = new NumMap(n);
            for (int i = 0; i < n; i++) { var k = r.Str(); m[k] = r.Double(); }
            return m;
        };
        static (Action<Wr, List<E>>, Func<Rd, List<E>>) ListC<E>() => ((w, l) =>
        {
            if (l == null) { w.UVar(0); return; }
            w.UVar((ulong)l.Count + 1); var we = Codec<E>.W; foreach (var e in l) we(w, e);
        }, r =>
        {
            int n = (int)r.UVar(); if (n == 0) return null; n--;
            var l = new List<E>(n); var re = Codec<E>.R; for (int i = 0; i < n; i++) l.Add(re(r)); return l;
        });
        static (Action<Wr, E[]>, Func<Rd, E[]>) ArrayC<E>() => ((w, l) =>
        {
            if (l == null) { w.UVar(0); return; }
            w.UVar((ulong)l.Length + 1); var we = Codec<E>.W; foreach (var e in l) we(w, e);
        }, r =>
        {
            int n = (int)r.UVar(); if (n == 0) return null; n--;
            var l = new E[n]; var re = Codec<E>.R; for (int i = 0; i < n; i++) l[i] = re(r); return l;
        });
        static (Action<Wr, OMap<E>>, Func<Rd, OMap<E>>) OMapC<E>() => ((w, m) =>
        {
            if (m == null) { w.UVar(0); return; }
            w.UVar((ulong)m.Count + 1); var we = Codec<E>.W; foreach (var kv in m) { w.Str(kv.Key); we(w, kv.Value); }
        }, r =>
        {
            int n = (int)r.UVar(); if (n == 0) return null; n--;
            var m = new OMap<E>(n); var re = Codec<E>.R; for (int i = 0; i < n; i++) { var k = r.Str(); m[k] = re(r); }
            return m;
        });
        static (Action<Wr, IdMap<E>>, Func<Rd, IdMap<E>>) IdMapC<E>() => ((w, m) =>
        {
            if (m == null) { w.UVar(0); return; }
            w.UVar((ulong)m.Count + 1); var we = Codec<E>.W; foreach (var kv in m) { w.SVar(kv.Key); we(w, kv.Value); }
        }, r =>
        {
            int n = (int)r.UVar(); if (n == 0) return null; n--;
            var m = new IdMap<E>(); var re = Codec<E>.R; for (int i = 0; i < n; i++) { int k = (int)r.SVar(); m[k] = re(r); }
            return m;
        });
        static (Action<Wr, Dictionary<string, E>>, Func<Rd, Dictionary<string, E>>) DictSC<E>() => ((w, m) =>
        {
            if (m == null) { w.UVar(0); return; }
            w.UVar((ulong)m.Count + 1); var we = Codec<E>.W; foreach (var kv in m) { w.Str(kv.Key); we(w, kv.Value); }
        }, r =>
        {
            int n = (int)r.UVar(); if (n == 0) return null; n--;
            var m = new Dictionary<string, E>(n); var re = Codec<E>.R; for (int i = 0; i < n; i++) { var k = r.Str(); m[k] = re(r); }
            return m;
        });
        static (Action<Wr, Dictionary<int, E>>, Func<Rd, Dictionary<int, E>>) DictIC<E>() => ((w, m) =>
        {
            if (m == null) { w.UVar(0); return; }
            w.UVar((ulong)m.Count + 1); var we = Codec<E>.W; foreach (var kv in m) { w.SVar(kv.Key); we(w, kv.Value); }
        }, r =>
        {
            int n = (int)r.UVar(); if (n == 0) return null; n--;
            var m = new Dictionary<int, E>(n); var re = Codec<E>.R; for (int i = 0; i < n; i++) { int k = (int)r.SVar(); m[k] = re(r); }
            return m;
        });
        /// <summary>Anything else: embedded JSON with the save's own options (same result as the JSON save).</summary>
        static (Action<Wr, T>, Func<Rd, T>) JsonC<T>() => ((w, v) =>
        {
            if (v == null) { w.UVar(0); return; }
            var b = JsonSerializer.SerializeToUtf8Bytes(v, typeof(T), StateJson.Options);
            w.UVar((ulong)b.Length + 1); w.Bytes(b);
            if (Stats != null) lock (Stats) { var k = TypeName(typeof(T)); var x = Stats.GetValueOrDefault(k); Stats[k] = (x.n + 1, x.bytes + b.Length); }
        }, r =>
        {
            int n = (int)r.UVar(); if (n == 0) return default; n--;
            var v = JsonSerializer.Deserialize<T>(r.buf.AsSpan(r.p, n), StateJson.Options); r.p += n; return v;
        });
        static (Action<Wr, T>, Func<Rd, T>) ClassC<T>()
        {
            var t = typeof(T); Plan plan = null; int lastW = 0;
            return ((w, v) =>
            {
                if (v == null) { w.Byte(0); return; }
                var rt = v.GetType();
                if (rt != t) throw new NotSupportedException($"BinSave: {t.Name} holds a {rt.Name}; subclasses are not supported");
                w.Byte(1);
                if (lastW != w.id) { w.Class(t); lastW = w.id; }
                plan ??= Plan.Of(t);
                plan.WriteAll(w, v);
            }, r =>
            {
                if (r.Byte() == 0) return default;
                plan ??= Plan.Of(t); var o = plan.Create();
                var ft = r.FileTypeOf(t);
                if (ft == null || ft.Same) plan.ReadAll(r, o);
                else foreach (var (name, tn) in ft.Members)
                    {
                        var m = plan.ByName.GetValueOrDefault(name);
                        if (m != null && TypeName(m.Type) == tn) m.Read(r, o);
                        else Generic.Read(r, FindType(tn) ?? throw new InvalidDataException($"save member {t.Name}.{name} has type {tn}, which this build cannot read"));
                    }
                return (T)o;
            });
        }
    }

    // ------------------------------------------------------------------ type names
    static string TypeName(Type t)
    {
        if (!t.IsGenericType) return t.FullName;
        var g = t.GetGenericTypeDefinition().FullName; g = g[..g.IndexOf('`')];
        return g + "<" + string.Join(",", t.GetGenericArguments().Select(TypeName)) + ">";
    }
    static readonly Dictionary<string, Type> typeByName = new();
    static Type FindType(string name)
    {
        lock (typeByName)
        {
            if (typeByName.TryGetValue(name, out var t)) return t;
            t = ParseType(name); typeByName[name] = t; return t;
        }
    }
    static Type ParseType(string s)
    {
        int lt = s.IndexOf('<');
        if (lt < 0) return s.EndsWith("[]") ? ParseType(s[..^2])?.MakeArrayType() : Resolve(s);
        var args = new List<string>(); int depth = 0, start = lt + 1;
        for (int i = lt + 1; i < s.Length - 1; i++)
        {
            if (s[i] == '<') depth++; else if (s[i] == '>') depth--;
            else if (s[i] == ',' && depth == 0) { args.Add(s[start..i]); start = i + 1; }
        }
        args.Add(s[start..(s.Length - 1)]);
        var def = Resolve(s[..lt] + "`" + args.Count); if (def == null) return null;
        var ts = args.Select(ParseType).ToArray(); if (ts.Any(x => x == null)) return null;
        return def.MakeGenericType(ts);
    }
    static Type Resolve(string full)
    {
        var t = Type.GetType(full);
        if (t != null) return t;
        foreach (var a in AppDomain.CurrentDomain.GetAssemblies()) { t = a.GetType(full); if (t != null) return t; }
        return null;
    }
}
