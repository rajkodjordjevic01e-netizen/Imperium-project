// 1.4.2 / 1.4.7 i18n.js: English, Serbian Cyrillic and Serbian Latin.
// English text stays in the code and is the lookup key. The Serbian dictionary is written by hand in Cyrillic
// (sr147.json = the 1.4.7 dictionary, sr20.json = strings new in 2.0); Serbian Latin is transliterated from it, so the
// two scripts can never disagree. Numbers inside a string are matched by a template with {0}, {1}... placeholders, so
// "Needs 30 gold." finds "Needs {0} gold.". Names of generated people and places are never translated.
// The front end translates every text it shows through T() (Godot: a Translation resource), so switching language
// re-translates in place.
using System.Collections.Concurrent;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Imperium.Client;

public static class I18n
{
    public static readonly (string id, string name)[] LANGS = { ("en", "English"), ("sr-Cyrl", "Српски"), ("sr-Latn", "Srpski") };
    static volatile string lang = "en";
    public static string Lang { get => lang; set { if (LANGS.Any(l => l.id == value)) lang = value; } }
    public static string Next() { int i = Array.FindIndex(LANGS, l => l.id == lang); return LANGS[(i + 1) % LANGS.Length].id; }

    // ---------- Cyrillic -> Latin ----------
    static readonly Dictionary<char, string> CYR = new()
    {
        ['а'] = "a", ['б'] = "b", ['в'] = "v", ['г'] = "g", ['д'] = "d", ['ђ'] = "đ", ['е'] = "e", ['ж'] = "ž", ['з'] = "z", ['и'] = "i", ['ј'] = "j", ['к'] = "k", ['л'] = "l", ['љ'] = "lj",
        ['м'] = "m", ['н'] = "n", ['њ'] = "nj", ['о'] = "o", ['п'] = "p", ['р'] = "r", ['с'] = "s", ['т'] = "t", ['ћ'] = "ć", ['у'] = "u", ['ф'] = "f", ['х'] = "h", ['ц'] = "c", ['ч'] = "č", ['џ'] = "dž", ['ш'] = "š",
    };
    /// <summary>Serbian Cyrillic to Serbian Latin (Lj/Nj/Dž capitalised as LJ/NJ/DŽ inside all-capital words).</summary>
    public static string ToLatin(string s)
    {
        var o = new StringBuilder(s.Length + 8);
        for (int i = 0; i < s.Length; i++)
        {
            char ch = s[i], lo = char.ToLowerInvariant(ch);
            if (!CYR.TryGetValue(lo, out var m)) { o.Append(ch); continue; }
            if (ch == lo) { o.Append(m); continue; }
            bool nextUpper = i + 1 < s.Length && s[i + 1] != char.ToLowerInvariant(s[i + 1]);
            o.Append(m.Length > 1 && !nextUpper ? char.ToUpperInvariant(m[0]) + m[1..] : m.ToUpperInvariant());
        }
        return o.ToString();
    }

    // ---------- dictionary with templates ----------
    static readonly Regex NUM = new(@"-?\d[\d,.]*\d|-?\d", RegexOptions.Compiled);
    static readonly Regex PH = new(@"\{\d\}", RegexOptions.Compiled), Ascii = new("[A-Za-z]", RegexOptions.Compiled);
    static int LatinLetters(string x) { int n = 0; foreach (char c in x) if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')) n++; return n; }
    sealed class Rx { public Regex re; public string sr; public int[] order; public int len, lit; public string key; public bool generic; public List<string> lits; public List<char> opt; public bool adj; }
    static readonly Dictionary<string, string> exact = new(), templ = new(), lowerExact = new();
    static List<Rx> rx = new();
    static readonly Dictionary<string, Rx> rxByKey = new();
    public static int Count => exact.Count + templ.Count;

    static I18n()
    {
        foreach (var name in new[] { "sr147.json", "sr20.json" })
        {
            using var st = typeof(I18n).Assembly.GetManifestResourceStream("Imperium.Client.I18n." + name);
            if (st == null) continue;
            var d = JsonSerializer.Deserialize<Dictionary<string, string>>(st)!;
            foreach (var (en, sr) in d) Add(en, sr, name == "sr20.json");
        }
        rx = rx.OrderByDescending(x => x.len).ToList();   // stable, like JS sort
    }
    static string Esc(string s) => Regex.Replace(s, @"[.*+?^$()|\[\]\\{}]", m => "\\" + m.Value);
    static void Add(string en, string sr, bool v20 = false)
    {
        if (!PH.IsMatch(en)) { exact[en] = sr; lowerExact.TryAdd(en.ToLowerInvariant(), sr); return; }
        if (templ.ContainsKey(en)) { templ[en] = sr; if (rxByKey.TryGetValue(en, out var old)) old.sr = sr; return; }   // a later file overrides
        templ[en] = sr;
        if (v20 && LatinLetters(PH.Replace(en, "")) < 4) return;   // 2.0: "{0} of {1}" only for numbers, never across names
        bool generic = !Regex.IsMatch(PH.Replace(en, ""), "[A-Za-z]{2}");
        if (generic && !Regex.IsMatch(en, @"\{\d\}[^{}A-Za-z0-9_]+\{\d\}")) return;
        var pieces = Regex.Split(en, @"(\{\d\})"); var order = new List<int>(); var opt = new List<char>(); var lits = new List<string>();
        var src = new StringBuilder("^");
        for (int i = 0; i < pieces.Length; i++)
        {
            var part = pieces[i]; var m = Regex.Match(part, @"^\{(\d)\}$");
            if (!m.Success) { lits.Add(part); src.Append(Esc(part)); continue; }
            string prev = i > 0 ? pieces[i - 1] : null, next = i + 1 < pieces.Length ? pieces[i + 1] : "";
            bool afterWord = prev != null && Regex.IsMatch(prev, "[A-Za-z]$");
            bool o = afterWord || (prev == "" && i > 1) || (i == 1 && prev == "" && Regex.IsMatch(next, "^[A-Za-z]")) || (i == pieces.Length - 2 && next == "" && prev != null && Regex.IsMatch(prev, @"[^\s]$"));
            order.Add(m.Groups[1].Value[0] - '0'); opt.Add(o ? (afterWord ? 'w' : 'e') : ' ');
            src.Append(o ? (afterWord ? @"((?:\s*[^\sA-Za-z].*?)?)" : "(.*?)") : "(.+?)");
        }
        if (pieces.Length % 2 == 0 || Regex.IsMatch(pieces[^1], @"^\{\d\}$")) lits.Add("");
        var key = lits.Aggregate("", (a, b) => b.Length > a.Length ? b : a);
        rx.Add(rxByKey[en] = new Rx { re = new Regex(src + "$", RegexOptions.Singleline | RegexOptions.CultureInvariant), sr = sr, order = order.ToArray(), len = generic ? 0 : en.Length, lit = LatinLetters(PH.Replace(en, "")), key = key, generic = generic, lits = lits, opt = opt, adj = order.Count > 1 });
    }

    static readonly ConcurrentDictionary<string, string> latinCache = new(), memo = new();
    static string Out(string sr) => lang != "sr-Latn" ? sr : latinCache.GetOrAdd(sr, ToLatin);
    static string LowerFirst(string x) { for (int i = 0; i < x.Length; i++) if (char.IsUpper(x[i])) return x[..i] + char.ToLowerInvariant(x[i]) + x[(i + 1)..]; return x; }
    static bool StartsLower(string s) => s.Length > 0 && char.IsLower(s[0]);
    static readonly Regex Tail = new(@"^(.*\p{L}\)?)(:|…|\s+[^\p{L}\p{N}\s.,;:!?()]+)$", RegexOptions.None), Lv = new(@"^(\p{L}[^\d]*?) (\d+)$"),
        Sym = new(@"^([^\p{L}\p{N}""'(«]+)(\p{L}.*)$"), Par = new(@"^(.*\S) (\([^()]+\))$"), L = new(@"\p{L}");

    static string Lookup(string core, int depth = 0)
    {
        if (exact.TryGetValue(core, out var r)) return r;
        if (core.Any(char.IsDigit))
        {
            var nums = new List<string>(); var key = NUM.Replace(core, m => { nums.Add(m.Value); return "{" + (nums.Count - 1) + "}"; });
            if (templ.TryGetValue(key, out var tr)) return PH.Replace(tr, m => { int i = m.Value[1] - '0'; return i < nums.Count ? nums[i] : ""; });
        }
        // the chronicle lower-cases names it puts mid-sentence
        if (StartsLower(core) && lowerExact.TryGetValue(core.ToLowerInvariant(), out r)) return LowerFirst(r);
        // an AI decision written as a sentence: the label plus a full stop
        if (core.EndsWith('.') && !core.EndsWith("..") && exact.TryGetValue(core[..^1], out var r2)) return r2 + ".";
        // a label with its colon, or a cut-off line ending in "…"
        var tm = Tail.Match(core);
        if (tm.Success) { var r3 = exact.TryGetValue(tm.Groups[1].Value, out var e3) ? e3 : Lookup(tm.Groups[1].Value, depth + 1); if (r3 != null) return r3 + tm.Groups[2].Value; }
        // "Barracks 2": a known name followed by a level or count
        var lv = Lv.Match(core);
        if (lv.Success)
        {
            string nm = exact.TryGetValue(lv.Groups[1].Value, out var e4) ? e4 : null;
            if (nm == null && StartsLower(lv.Groups[1].Value) && lowerExact.TryGetValue(lv.Groups[1].Value.ToLowerInvariant(), out var e5)) nm = LowerFirst(e5);
            if (nm != null) return nm + " " + lv.Groups[2].Value;
        }
        // a leading symbol or icon is kept and the rest looked up
        var sym = Sym.Match(core);
        if (sym.Success) { var rest = Lookup(sym.Groups[2].Value, depth + 1); if (rest != null) return sym.Groups[1].Value + rest; }
        if (depth > 1) return null;
        // every template that matches is tried; the one covering most of the sentence wins
        string best = null; double bestScore = -1;
        void TryText(string text, string tail)
        {
            foreach (var x in rx)
            {
                if (x.len + text.Length <= bestScore) break;
                if (x.key.Length > 0 && !text.Contains(x.key)) continue;
                var m = x.re.Match(text); if (!m.Success) continue;
                string[] groups = x.adj ? BestSplit(x, text, depth) : null;
                groups ??= Enumerable.Range(1, x.order.Length).Select(j => m.Groups[j].Value).ToArray();
                var parts = new string[10]; int hits = 0; double cover = 0, sq = 0;
                for (int j = 0; j < x.order.Length; j++)
                {
                    var v = groups[j]; var tv = v.Trim(); string sub = tv.Length > 0 && L.IsMatch(tv) ? Lookup(tv, depth + 1) : null;
                    if (sub != null) { hits++; double c = Math.Max(0, LatinLetters(tv) - LatinLetters(sub)); cover += c; sq += c * c; }
                    parts[x.order[j]] = sub != null ? ReplaceFirst(v, tv, sub) : v;
                }
                if (x.generic && hits == 0) continue;
                double score = x.lit + cover + sq / 1e6;
                if (score > bestScore) { bestScore = score; best = PH.Replace(x.sr, mm => parts[mm.Value[1] - '0'] ?? "") + tail; }
            }
        }
        TryText(core, "");
        if (core.EndsWith('.') && !core.EndsWith("..")) TryText(core[..^1], ".");
        if (best != null && LatinLetters(best) == 0) return best;
        // a list: each item on its own, when the templates left more English
        foreach (var sep in new[] { "\n", " · ", "; ", ", " })
        {
            if (!core.Contains(sep)) continue;
            bool any = false;
            var items = core.Split(sep).Select(x => { var tx = x.Trim(); var r4 = tx.Length > 0 && L.IsMatch(tx) ? Lookup(tx, depth) : null; if (r4 != null) { any = true; return ReplaceFirst(x, tx, r4); } return x; }).ToArray();
            if (any) { var list = string.Join(sep, items); if (best == null || LatinLetters(list) < LatinLetters(best)) best = list; break; }
        }
        // a closing note in brackets ("Violant, 32 (head)")
        if (best == null)
        {
            var par = Par.Match(core);
            if (par.Success)
            {
                var p2 = par.Groups[2].Value;
                var note = exact.TryGetValue(p2, out var e6) ? e6 : Lookup(p2[1..^1], depth + 1);
                if (note != null) { var head = Lookup(par.Groups[1].Value, depth + 1); return (head ?? par.Groups[1].Value) + " " + (note.StartsWith('(') ? note : "(" + note + ")"); }
            }
        }
        // 2.0 fallbacks, only where 1.4.7's rules found nothing: "+3 stability", "-15% tax", "Food 17.4k"
        if (best == null && depth <= 1)
        {
            var np = NumPhrase.Match(core);
            if (np.Success) { var r5 = Lookup(np.Groups[2].Value, 1); if (r5 != null) return np.Groups[1].Value + " " + r5; }
            var pn = PhraseNum.Match(core);
            if (pn.Success) { var r6 = Lookup(pn.Groups[1].Value, 1); if (r6 != null) return r6 + " " + pn.Groups[2].Value; }
            var pp = PhraseParen.Match(core);
            if (pp.Success) { var r7 = Lookup(pp.Groups[1].Value, 1); if (r7 != null) return r7 + " " + pp.Groups[2].Value; }
        }
        return best;
    }
    static readonly Regex PhraseParen = new(@"^(\p{L}.*\S) (\([^\p{L}]*\))$");
    static readonly Regex NumPhrase = new(@"^([+\-−±]?\d[\d.,]*(?:%|×|k|M)?)\s+(\p{L}.*)$"), PhraseNum = new(@"^(\p{L}[^\d×]*?)\s+(×?[+\-−]?\d[\d.,]*(?:k|M|%)?)$");
    static string ReplaceFirst(string s, string a, string b) { int i = s.IndexOf(a, StringComparison.Ordinal); return i < 0 ? s : s[..i] + b + s[(i + a.Length)..]; }

    /// <summary>All ways to cut `core` into the template's literal pieces and placeholders (at most 200); the cut whose
    /// translated pieces cover the most letters wins. Two pieces side by side may not split a word.</summary>
    static string[] BestSplit(Rx x, string core, int depth)
    {
        var lits = x.lits; var opt = x.opt; var cuts = new List<string[]>();
        void Walk(int pos, int k, List<string> parts)
        {
            if (cuts.Count >= 200) return;
            if (k == opt.Count) { if (pos == core.Length) cuts.Add(parts.ToArray()); return; }
            string lit = k + 1 < lits.Count ? lits[k + 1] : ""; bool last = k + 1 == opt.Count;
            for (int end = opt[k] != ' ' ? pos : pos + 1; end <= core.Length; end++)
            {
                if (lit.Length > 0 && (end + lit.Length > core.Length || string.CompareOrdinal(core, end, lit, 0, lit.Length) != 0)) continue;
                if (last && end + lit.Length != core.Length) continue;
                if (lit.Length == 0 && end > pos && end < core.Length && char.IsLetter(core[end - 1]) && char.IsLetter(core[end])) continue;
                parts.Add(core[pos..end]); Walk(end + lit.Length, k + 1, parts); parts.RemoveAt(parts.Count - 1);
            }
        }
        if (!core.StartsWith(lits[0], StringComparison.Ordinal)) return null;
        Walk(lits[0].Length, 0, new List<string>());
        string[] best = null; double bestHits = -1;
        foreach (var c in cuts)
        {
            bool bad = false; for (int k = 0; k < c.Length; k++) if (opt[k] == 'w' && c[k].Length > 0 && !Regex.IsMatch(c[k], @"^\s*[^\sA-Za-z]")) { bad = true; break; }
            if (bad) continue;
            double hits = 0;
            foreach (var v in c) { var tv = v.Trim(); var sub = L.IsMatch(tv) ? Lookup(tv, depth + 1) : null; double g = sub != null ? Math.Max(0, LatinLetters(tv) - LatinLetters(sub)) : 0; hits += g + g * g / 1e6; }
            if (hits > bestHits) { best = c; bestHits = hits; }
        }
        return best != null && bestHits > 0 ? best : null;
    }

    /// <summary>Strings seen with no translation (coverage tool and tests).</summary>
    public static ConcurrentDictionary<string, int> Missing;

    /// <summary>Translate one English string (exact, or through a {0} template). Returns the input when unknown.</summary>
    public static string T(string en)
    {
        if (lang == "en" || string.IsNullOrEmpty(en)) return en;
        var core = en.Trim(); if (core.Length == 0) return en;
        if (!memo.TryGetValue(core, out var r))
        {
            if (!core.Any(char.IsLetter)) r = null;
            else { try { r = Lookup(core); } catch { r = null; } }
            if (memo.Count > 20000) memo.Clear();
            memo[core] = r;
        }
        if (r == null) { Missing?.TryAdd(core, 0); return en; }
        int a = en.IndexOf(core[0]), b = en.LastIndexOf(core[^1]);
        return en[..a] + Out(r) + en[(b + 1)..];
    }
    /// <summary>Whether a dictionary key (plain text or a {0} template) is in the dictionary.</summary>
    public static bool Known(string key) => exact.ContainsKey(key) || templ.ContainsKey(key);
    /// <summary>Whether a string has a translation (no lookup of the current language needed).</summary>
    public static bool Has(string en)
    {
        var core = en?.Trim(); if (string.IsNullOrEmpty(core) || !core.Any(char.IsLetter)) return true;
        if (!memo.TryGetValue(core, out var r)) { try { r = Lookup(core); } catch { r = null; } memo[core] = r; }
        return r != null;
    }
}
