using System;
using System.Linq;
using System.Collections.Generic;
using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>Renders a UNode tree (Imperium.Client.Ui) into Godot controls. Screens rebuild their tree when their data
/// changes; Render replaces the old controls.</summary>
public static class UiView
{
    public static Control Render(UNode n, bool inRow = false)
    {
        Control c = n.Kind switch
        {
            "col" => Container(new VBoxContainer(), n, 6),
            "row" => Container(n.Has("nowrap") ? new HBoxContainer() : new HFlowContainer(), n, n.Has("mix") ? 0 : 8),
            "grid" => Grid(n),
            "scroll" => Scroll(n),
            "text" => Text(n, inRow),
            "title" => Heading(n, UiTheme.H2, UiTheme.Gold2),
            "h3" => Heading(n, UiTheme.H3, UiTheme.Gold2),
            "h4" => Heading(n, UiTheme.H4, UiTheme.Gold),
            "sep" => new HSeparator(),
            "btn" => Btn(n),
            "choice" => ChoiceRow(n),
            "select" => SelectCtl(n),
            "rowbtn" => RowBtn(n),
            "table" => Table(n),
            "chart" => new ChartCtl(n),
            "range" => RangeRow(n),
            "input" => Input(n),
            "check" => Check(n),
            "bar" => BarCtl(n),
            "image" => ImageCtl(n),
            "svg" => SvgCtl(n),
            "swatch" => new ColorRect { Color = new Color(n.Color ?? "#888888"), CustomMinimumSize = new Vector2(14, 14) },
            _ => new Label { Text = $"[{n.Kind}]" },
        };
        if (n.Tip != null && n.Kind != "input") TipLayer.Attach(c, n.Tip);
        if (n.TipNode != null) { var make = n.TipNode; TipLayer.AttachNode(c, () => Render(make())); }
        if (n.Has("grow")) c.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
        if (n.MinW > 0 && n.Kind != "range") c.CustomMinimumSize = new Vector2(n.MinW, c.CustomMinimumSize.Y);
        if (n.Has("dim")) c.Modulate = new Color(1, 1, 1, 0.55f);
        if (n.Has("card") && n.Kind is "col" or "row")
        {   // 1.4.7 .card: a faint framed box
            var box = new PanelContainer { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill, Modulate = c.Modulate };
            c.Modulate = Colors.White;
            box.AddThemeStyleboxOverride("panel", UiTheme.Box(new Color(0, 0, 0, 0.16f), new Color(1, 1, 1, 0.07f), 1, 4, 8, 6));
            box.AddChild(c);
            return box;
        }
        return c;
    }

    static Control Container(Container box, UNode n, int sep)
    {
        box.AddThemeConstantOverride("separation", sep);
        if (box is HFlowContainer hf) { hf.AddThemeConstantOverride("h_separation", sep); hf.AddThemeConstantOverride("v_separation", 4); }
        bool row = n.Kind == "row";
        foreach (var k in n.Kids) box.AddChild(Render(k, row));
        if (n.Has("field")) box.AddThemeConstantOverride("separation", 3);
        if (n.Has("tight")) box.AddThemeConstantOverride("separation", -3);
        return box;
    }

    static Control Grid(UNode n)
    {
        var g = new GridContainer { Columns = Math.Max(1, n.Cols) };
        g.AddThemeConstantOverride("h_separation", 14); g.AddThemeConstantOverride("v_separation", 4);
        foreach (var k in n.Kids) g.AddChild(Render(k, true));
        return g;
    }

    static Control Scroll(UNode n)
    {
        var s = new ScrollContainer { SizeFlagsVertical = Control.SizeFlags.ExpandFill, SizeFlagsHorizontal = Control.SizeFlags.ExpandFill, HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled };
        var v = new VBoxContainer { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill };
        v.AddThemeConstantOverride("separation", 6);
        foreach (var k in n.Kids) v.AddChild(Render(k));
        s.AddChild(v);
        return s;
    }

    static Color ClassColor(UNode n, Color dflt) =>
        n.Has("muted") ? UiTheme.Muted : n.Has("good") ? UiTheme.Good : n.Has("bad") ? UiTheme.Bad : n.Has("warn") ? UiTheme.Warn : n.Has("gold") ? UiTheme.Gold2 : dflt;

    static SystemFont Mono;
    static Control Text(UNode n, bool inRow)
    {
        var l = new Label { Text = n.Text ?? "" };
        l.AddThemeColorOverride("font_color", ClassColor(n, UiTheme.Text));
        if (n.Has("small")) l.AddThemeFontSizeOverride("font_size", UiTheme.Small);
        if (n.Has("mono")) { l.AddThemeFontOverride("font", Mono ??= new SystemFont { FontNames = new[] { "Consolas", "DejaVu Sans Mono", "Liberation Mono", "monospace" } }); l.AddThemeFontSizeOverride("font_size", 12); }
        if (!inRow && !n.Has("nw")) { l.AutowrapMode = TextServer.AutowrapMode.WordSmart; l.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill; }
        if (n.Tip != null) l.MouseFilter = Control.MouseFilterEnum.Stop;
        return l;
    }

    static Control Heading(UNode n, int size, Color col)
    {
        var l = new Label { Text = n.Text ?? "" };
        l.AddThemeFontSizeOverride("font_size", size); l.AddThemeColorOverride("font_color", col);
        return l;
    }

    static void StyleBtn(Button b, string cls)
    {
        if (cls == null) return;
        foreach (var k in new[] { "primary", "danger", "active" })
            if ((" " + cls + " ").Contains(" " + k + " "))
            {
                b.AddThemeStyleboxOverride("normal", UiTheme.ButtonStyle(k, "normal"));
                b.AddThemeStyleboxOverride("hover", UiTheme.ButtonStyle(k, "hover"));
            }
        if ((" " + cls + " ").Contains(" small ")) b.AddThemeFontSizeOverride("font_size", UiTheme.Small);
    }

    static Control Btn(UNode n)
    {
        var b = new Button { Text = n.Text ?? "", Disabled = n.Disabled, MouseDefaultCursorShape = Control.CursorShape.PointingHand, SizeFlagsVertical = Control.SizeFlags.ShrinkCenter };
        StyleBtn(b, n.Cls);
        if (n.Has("primary") || n.Has("danger")) b.SetMeta("sfx", "ui.confirm");
        if (n.Has("swatchbtn") && n.Color != null)
        {   // flag editor colour: a square of the colour, a ring when chosen
            var c = new Color(n.Color); bool on = n.Has("active");
            foreach (var st in new[] { "normal", "hover", "pressed", "focus" })
                b.AddThemeStyleboxOverride(st, UiTheme.Box(c, on ? new Color("#ffe9a0") : new Color(0, 0, 0, 0.6f), on ? 2 : 1, 2, 0, 0));
            b.Text = ""; b.CustomMinimumSize = new Vector2(20, 20);
        }
        if (n.OnClick != null) b.Pressed += n.OnClick;
        return b;
    }

    static Control ChoiceRow(UNode n)
    {
        // a short choice stays on one line (a flow container inside a flowing row would stack its buttons)
        Container row = n.Options.Sum(o => o.label.Length) <= 34 ? new HBoxContainer() : new HFlowContainer();
        row.AddThemeConstantOverride("separation", 4); row.AddThemeConstantOverride("h_separation", 4); row.AddThemeConstantOverride("v_separation", 4);
        foreach (var (id, label, tip) in n.Options)
        {
            var b = new Button { Text = label, MouseDefaultCursorShape = Control.CursorShape.PointingHand };
            if (id == n.Selected) StyleBtn(b, "active");
            string pick = id;
            b.Pressed += () => n.OnPick?.Invoke(pick);
            if (!string.IsNullOrEmpty(tip)) TipLayer.Attach(b, tip);
            row.AddChild(b);
        }
        return row;
    }

    /// <summary>Open drop-downs; panels do not rebuild while one is open (it would close under the cursor).</summary>
    public static int OpenPopups;
    /// <summary>Sliders being dragged right now: panels and screens wait before rebuilding.</summary>
    public static int Dragging;

    static Control SelectCtl(UNode n)
    {
        // long labels (general lists) must not widen the panel: clip, and show the full text as a tooltip
        var o = new OptionButton { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill, ClipText = true, FitToLongestItem = false, CustomMinimumSize = new Vector2(120, 0) };
        o.ItemSelected += ix => o.TooltipText = o.GetItemText((int)ix);
        int i = 0;
        foreach (var (id, label, tip) in n.Options)
        {
            o.AddItem(label, i);
            if (tip != null && tip.StartsWith("disabled")) o.SetItemDisabled(i, true);
            if (id == n.Selected) o.Selected = i;
            i++;
        }
        if (o.Selected >= 0) o.TooltipText = o.GetItemText(o.Selected);
        var ids = n.Options.Select(x => x.id).ToArray();
        o.ItemSelected += ix => n.OnPick?.Invoke(ids[ix]);
        var pop = o.GetPopup();
        pop.AboutToPopup += () => OpenPopups++;
        pop.PopupHide += () => OpenPopups = Math.Max(0, OpenPopups - 1);
        return o;
    }

    static Control RowBtn(UNode n)
    {
        var p = new PanelContainer { MouseDefaultCursorShape = Control.CursorShape.PointingHand, MouseFilter = Control.MouseFilterEnum.Stop };
        var normal = UiTheme.Box(new Color(0, 0, 0, 0.18f), new Color(1, 1, 1, 0.08f), 1, 4, 6, 3);
        var hover = UiTheme.Box(new Color(1, 1, 1, 0.07f), UiTheme.Gold, 1, 4, 6, 3);
        p.AddThemeStyleboxOverride("panel", normal);
        p.MouseEntered += () => p.AddThemeStyleboxOverride("panel", hover);
        p.MouseExited += () => p.AddThemeStyleboxOverride("panel", normal);
        var row = new HBoxContainer { MouseFilter = Control.MouseFilterEnum.Ignore }; row.AddThemeConstantOverride("separation", 8);
        foreach (var k in n.Kids) { var c = Render(k, true); c.MouseFilter = Control.MouseFilterEnum.Ignore; row.AddChild(c); }
        p.AddChild(row);
        p.GuiInput += e => { if (e is InputEventMouseButton mb && mb.ButtonIndex == MouseButton.Left && !mb.Pressed) n.OnClick?.Invoke(); };
        return p;
    }

    /// <summary>Table: a grid so columns line up; a clickable row is made of cell panels that highlight together.</summary>
    static Control Table(UNode n)
    {
        int cols = n.Kids.Count == 0 ? 1 : n.Kids.Max(r => r.Kids.Count);
        var g = new GridContainer { Columns = Math.Max(1, cols) };
        g.AddThemeConstantOverride("h_separation", 0); g.AddThemeConstantOverride("v_separation", 0);
        var clear = UiTheme.Box(new Color(0, 0, 0, 0), new Color(0, 0, 0, 0), 0, 0, 8, 3);
        foreach (var r in n.Kids)
        {
            bool head = r.Has("head"), me = r.Has("me");
            var normal = head ? UiTheme.Box(new Color(0, 0, 0, 0.25f), new Color(0, 0, 0, 0), 0, 0, 8, 4) : me ? UiTheme.Box(new Color(0.83f, 0.66f, 0.29f, 0.13f), new Color(0, 0, 0, 0), 0, 0, 8, 3) : clear;
            var hover = UiTheme.Box(new Color(1, 1, 1, 0.08f), new Color(0, 0, 0, 0), 0, 0, 8, 3);
            var cells = new List<PanelContainer>();
            for (int i = 0; i < cols; i++)
            {
                var cell = new PanelContainer { MouseFilter = r.OnClick != null ? Control.MouseFilterEnum.Stop : Control.MouseFilterEnum.Ignore };
                cell.AddThemeStyleboxOverride("panel", normal);
                if (i < r.Kids.Count)
                {
                    var k = r.Kids[i];
                    var c = Render(k, true);
                    if (r.OnClick != null && k.Kind == "text") c.MouseFilter = Control.MouseFilterEnum.Ignore;
                    if (k.Has("right")) { c.SizeFlagsHorizontal = Control.SizeFlags.ShrinkEnd; if (c is Label l) l.HorizontalAlignment = HorizontalAlignment.Right; }
                    cell.AddChild(c);
                }
                cells.Add(cell); g.AddChild(cell);
            }
            if (r.OnClick != null)
                foreach (var cell in cells)
                {
                    cell.MouseDefaultCursorShape = Control.CursorShape.PointingHand;
                    cell.MouseEntered += () => { foreach (var x in cells) x.AddThemeStyleboxOverride("panel", hover); };
                    cell.MouseExited += () => { foreach (var x in cells) x.AddThemeStyleboxOverride("panel", normal); };
                    cell.GuiInput += e => { if (e is InputEventMouseButton mb && mb.ButtonIndex == MouseButton.Left && !mb.Pressed) r.OnClick(); };
                }
        }
        return g;
    }

    static Control RangeRow(UNode n)
    {
        var row = new HBoxContainer(); row.AddThemeConstantOverride("separation", 10);
        var s = new HSlider { MinValue = n.Min, MaxValue = n.Max, Step = n.Step, Value = n.Value, CustomMinimumSize = new Vector2(n.MinW > 0 ? n.MinW : 220, 20), SizeFlagsVertical = Control.SizeFlags.ShrinkCenter };
        if (n.MinW <= 0) s.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
        var l = new Label { Text = n.Fmt != null ? n.Fmt(n.Value) : n.Value.ToString() };
        if (n.MinW > 0) { l.AddThemeFontSizeOverride("font_size", UiTheme.Small); l.CustomMinimumSize = new Vector2(34, 0); }
        // 2.0.2: while the handle is dragged only the label follows; the value is applied when it is let go. Applying on
        // every step rebuilt the panel under the mouse and dropped the drag. Clicks on the bar and keys apply at once.
        bool dragging = false;
        s.DragStarted += () => { dragging = true; Dragging++; };
        s.DragEnded += changed => { dragging = false; Dragging = Math.Max(0, Dragging - 1); if (changed) n.OnValue?.Invoke(s.Value); };
        s.TreeExiting += () => { if (dragging) { dragging = false; Dragging = Math.Max(0, Dragging - 1); } };
        s.ValueChanged += v => { l.Text = n.Fmt != null ? n.Fmt(v) : v.ToString(); if (!dragging) n.OnValue?.Invoke(v); };
        row.AddChild(s); row.AddChild(l);
        return row;
    }

    static Control Input(UNode n)
    {
        var e = new LineEdit { Text = n.Text ?? "", PlaceholderText = n.Tip ?? "", CustomMinimumSize = new Vector2(180, 0), SizeFlagsVertical = Control.SizeFlags.ShrinkCenter };
        if (n.Has("grow")) e.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
        e.TextChanged += t => n.OnText?.Invoke(t);
        if (n.OnCommit != null) { e.TextSubmitted += _ => n.OnCommit(); e.FocusExited += () => n.OnCommit(); }
        return e;
    }

    static Control Check(UNode n)
    {
        var c = new CheckBox { Text = n.Text ?? "", ButtonPressed = n.Checked };
        c.Toggled += v => n.OnCheck?.Invoke(v);
        return c;
    }

    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Imperium.Client.MapImages.Rgba, ImageTexture> texCache = new();
    public static ImageTexture Tex(Imperium.Client.MapImages.Rgba img) =>
        texCache.GetValue(img, i => ImageTexture.CreateFromImage(Image.CreateFromData(i.W, i.H, false, Image.Format.Rgba8, i.Px)));

    static readonly Dictionary<string, ImageTexture> svgCache = new();
    /// <summary>An SVG picture (unit art) rasterised at the size shown; cached by markup and size.</summary>
    public static ImageTexture SvgTex(string svg, double scale)
    {
        string key = scale.ToString("0.###") + "|" + svg;
        if (svgCache.TryGetValue(key, out var t)) return t;
        var img = new Image(); img.LoadSvgFromString(svg, (float)scale);
        if (svgCache.Count > 400) svgCache.Clear();
        return svgCache[key] = ImageTexture.CreateFromImage(img);
    }
    static Control SvgCtl(UNode n)
    {
        var tex = SvgTex(n.Text, n.Scale);
        return new TextureRect { Texture = tex, StretchMode = TextureRect.StretchModeEnum.KeepCentered, CustomMinimumSize = tex.GetSize(), MouseFilter = n.TipNode != null ? Control.MouseFilterEnum.Pass : Control.MouseFilterEnum.Ignore };
    }

    static Control ImageCtl(UNode n)
    {
        var tex = Tex(n.Image);
        if (n.OnClick != null)
        {   // a clickable picture (flag editor options): framed, a gold frame when chosen
            var b = new Button { Icon = tex, MouseDefaultCursorShape = Control.CursorShape.PointingHand, SizeFlagsVertical = Control.SizeFlags.ShrinkCenter };
            bool on = n.Has("active");
            foreach (var st in new[] { "normal", "hover", "pressed", "focus" })
                b.AddThemeStyleboxOverride(st, UiTheme.Box(new Color(0, 0, 0, 0), on ? new Color("#ffe9a0") : st == "hover" ? new Color(1, 1, 1, 0.4f) : new Color(0, 0, 0, 0), 2, 2, 2, 2));
            b.Pressed += n.OnClick;
            return b;
        }
        return new TextureRect { Texture = tex, ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, StretchMode = TextureRect.StretchModeEnum.Scale,
            CustomMinimumSize = new Vector2((float)(n.Image.W * n.Scale), (float)(n.Image.H * n.Scale)), TextureFilter = CanvasItem.TextureFilterEnum.Nearest };
    }

    static Control BarCtl(UNode n)
    {
        var p = new ProgressBar { MinValue = 0, MaxValue = 1, Value = n.Value, ShowPercentage = false, CustomMinimumSize = new Vector2(120, 16), SizeFlagsHorizontal = Control.SizeFlags.ExpandFill };
        if (n.Color != null) p.AddThemeStyleboxOverride("fill", UiTheme.Box(new Color(n.Color), new Color(n.Color), 0, 3, 0, 0));
        if (n.Text != null)
        {
            var l = new Label { Text = n.Text, HorizontalAlignment = HorizontalAlignment.Center };
            l.AddThemeFontSizeOverride("font_size", UiTheme.Small); l.SetAnchorsPreset(Control.LayoutPreset.FullRect);
            p.AddChild(l);
        }
        return p;
    }
}
