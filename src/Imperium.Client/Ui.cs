using System.Text;

namespace Imperium.Client;

/// <summary>
/// Engine-free UI description, the C# twin of 1.4.7's h() element builder. Screens are functions that build a UNode
/// tree from game data (on the sim thread, via SimRunner.Invoke) and the Godot front end renders the tree. Keeping
/// screens free of engine types means every screen can be built and checked headless (Dump gives a text view), and
/// the 1.4.7 screens port almost line for line.
/// Kinds: col, row (wraps), grid (Cols), table/tr, chart, text, title (h2), h3, h4, btn, rowbtn, choice, select, range, input, check, bar, sep, swatch,
/// tabs, scroll. Classes reuse the 1.4.7 CSS names: muted, good, bad, warn, small, primary, danger, active, grow.
/// </summary>
public sealed class UNode
{
    public string Kind, Cls, Text, Tip, Key;
    public Func<string> TipFn;
    public Func<UNode> TipNode;      // a node shown as the hover tip (unit cards); built from plain values, safe on the UI thread
    public Action OnClick;
    public bool Disabled, Checked;
    public int Cols;
    public double Min, Max, Step, Value;
    public Action<double> OnValue;
    public Action<string> OnText;
    public Action OnCommit;          // input: Enter or focus leaves (re-render safely here, not on every key)
    public Action<bool> OnCheck;
    public Func<double, string> Fmt;
    public string Color;              // swatch / bar colour (#rrggbb)
    public MapImages.Rgba Image;      // kind image
    public double Scale = 1;
    public float MinW;                // minimum width in pixels (0 = natural)
    public List<UNode> Kids = new();
    public List<(string id, string label, string tip)> Options;
    public string Selected;
    public Action<string> OnPick;
    public List<(double x, double y)> Points;   // chart

    public bool Has(string c) => Cls != null && (" " + Cls + " ").Contains(" " + c + " ");

    public string Dump()
    {
        var sb = new StringBuilder(); Dump(sb, 0); return sb.ToString();
    }
    void Dump(StringBuilder sb, int d)
    {
        sb.Append(' ', d * 2).Append(Kind);
        if (Cls != null) sb.Append('.').Append(Cls.Replace(' ', '.'));
        if (Text != null) sb.Append(" \"").Append(Text).Append('"');
        if (Disabled) sb.Append(" [disabled]");
        if (Kind is "choice" or "select") sb.Append(" [").Append(string.Join("|", Options.Select(o => o.id == Selected ? "*" + o.label : o.label))).Append(']');
        if (Kind == "range") sb.Append($" {Value} in {Min}..{Max}");
        sb.Append('\n');
        foreach (var k in Kids) k.Dump(sb, d + 1);
    }
}

public static class U
{
    static UNode N(string kind, string cls, object[] kids)
    {
        var n = new UNode { Kind = kind, Cls = cls };
        Add(n.Kids, kids);
        return n;
    }
    static void Add(List<UNode> to, object k)
    {
        switch (k)
        {
            case null: return;
            case UNode u: to.Add(u); return;
            case string s: to.Add(new UNode { Kind = "text", Text = s }); return;
            case System.Collections.IEnumerable e: foreach (var x in e) Add(to, x); return;
            default: to.Add(new UNode { Kind = "text", Text = k.ToString() }); return;
        }
    }
    public static UNode Col(params object[] kids) => N("col", null, kids);
    public static UNode ColC(string cls, params object[] kids) => N("col", cls, kids);
    public static UNode Row(params object[] kids) => N("row", null, kids);
    public static UNode RowC(string cls, params object[] kids) => N("row", cls, kids);
    public static UNode Grid(int cols, params object[] kids) { var n = N("grid", null, kids); n.Cols = cols; return n; }
    public static UNode Scroll(params object[] kids) => N("scroll", null, kids);
    public static UNode T(string text, string cls = null, string tip = null) => new() { Kind = "text", Text = text, Cls = cls, Tip = tip };
    public static UNode Title(string text) => new() { Kind = "title", Text = text };
    public static UNode H3(string text) => new() { Kind = "h3", Text = text };
    public static UNode H4(string text) => new() { Kind = "h4", Text = text };
    public static UNode Sep() => new() { Kind = "sep" };
    public static UNode Btn(string text, Action click, string cls = null, string tip = null, bool disabled = false) => new() { Kind = "btn", Text = text, OnClick = click, Cls = cls, Tip = tip, Disabled = disabled };
    public static UNode Choice(IEnumerable<(string id, string label, string tip)> opts, string selected, Action<string> pick) => new() { Kind = "choice", Options = opts.ToList(), Selected = selected, OnPick = pick };
    /// <summary>Drop-down list (1.4.7 &lt;select&gt;).</summary>
    public static UNode Select(IEnumerable<(string id, string label, string tip)> opts, string selected, Action<string> pick) => new() { Kind = "select", Options = opts.ToList(), Selected = selected, OnPick = pick };
    /// <summary>Whole-row button whose kids are laid out in a row (1.4.7 clickable .row.card.tight).</summary>
    public static UNode RowBtn(Action click, params object[] kids) { var n = N("rowbtn", null, kids); n.OnClick = click; return n; }
    /// <summary>Table (1.4.7 table.tbl): kids are Tr rows; columns line up across rows. Class "head" on a row = header.</summary>
    public static UNode Table(params object[] rows) => N("table", null, rows);
    /// <summary>Table row; click may be null. Cells are any nodes (class "right" right-aligns a text cell).</summary>
    public static UNode Tr(Action click, params object[] cells) { var n = N("tr", null, cells); n.OnClick = click; return n; }
    public static UNode Th(params object[] cells) => N("tr", "head", cells);
    /// <summary>Small line chart (1.4.7 charts.js lineChart).</summary>
    public static UNode Chart(IEnumerable<(double x, double y)> pts, string color = null) => new() { Kind = "chart", Points = pts.ToList(), Color = color };
    public static UNode Range(double min, double max, double step, double value, Action<double> change, Func<double, string> fmt = null) => new() { Kind = "range", Min = min, Max = max, Step = step, Value = value, OnValue = change, Fmt = fmt };
    public static UNode Input(string value, Action<string> change, string placeholder = null, Action commit = null) => new() { Kind = "input", Text = value, OnText = change, Tip = placeholder, OnCommit = commit };
    public static UNode Check(bool on, Action<bool> change, string label) => new() { Kind = "check", Checked = on, OnCheck = change, Text = label };
    public static UNode Bar(double frac, string text = null, string color = null) => new() { Kind = "bar", Value = Math.Clamp(frac, 0, 1), Text = text, Color = color };
    public static UNode Img(MapImages.Rgba img, double scale = 1) => new() { Kind = "image", Image = img, Scale = scale };
    public static UNode Swatch(string color, string tip = null) => new() { Kind = "swatch", Color = color, Tip = tip };
    /// <summary>A labelled setting: label above, control, optional hint (1.4.7 menu.js field()).</summary>
    public static UNode Field(string label, UNode control, string hint = null) =>
        ColC("field", T(label, "muted"), control, hint != null ? T(hint, "small muted") : null);
    public static UNode W(this UNode n, float minW) { n.MinW = minW; return n; }
    public static UNode Tip(this UNode n, string tip) { n.Tip = tip; return n; }
    public static UNode Cl(this UNode n, string cls) { n.Cls = n.Cls == null ? cls : n.Cls + " " + cls; return n; }
}
