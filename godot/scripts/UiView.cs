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
            "row" => Container(n.Has("nowrap") ? new HBoxContainer() : new HFlowContainer(), n, 8),
            "grid" => Grid(n),
            "scroll" => Scroll(n),
            "text" => Text(n, inRow),
            "title" => Heading(n, UiTheme.H2, UiTheme.Gold2),
            "h3" => Heading(n, UiTheme.H3, UiTheme.Gold2),
            "h4" => Heading(n, UiTheme.H4, UiTheme.Gold),
            "sep" => new HSeparator(),
            "btn" => Btn(n),
            "choice" => ChoiceRow(n),
            "range" => RangeRow(n),
            "input" => Input(n),
            "check" => Check(n),
            "bar" => BarCtl(n),
            "image" => ImageCtl(n),
            "swatch" => new ColorRect { Color = new Color(n.Color ?? "#888888"), CustomMinimumSize = new Vector2(14, 14) },
            _ => new Label { Text = $"[{n.Kind}]" },
        };
        if (n.Tip != null && n.Kind != "input") c.TooltipText = n.Tip;
        if (n.Has("grow")) c.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
        if (n.MinW > 0) c.CustomMinimumSize = new Vector2(n.MinW, c.CustomMinimumSize.Y);
        return c;
    }

    static Control Container(Container box, UNode n, int sep)
    {
        box.AddThemeConstantOverride("separation", sep);
        if (box is HFlowContainer hf) { hf.AddThemeConstantOverride("h_separation", sep); hf.AddThemeConstantOverride("v_separation", 4); }
        bool row = n.Kind == "row";
        foreach (var k in n.Kids) box.AddChild(Render(k, row));
        if (n.Has("field")) box.AddThemeConstantOverride("separation", 3);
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

    static Control Text(UNode n, bool inRow)
    {
        var l = new Label { Text = n.Text ?? "" };
        l.AddThemeColorOverride("font_color", ClassColor(n, UiTheme.Text));
        if (n.Has("small")) l.AddThemeFontSizeOverride("font_size", UiTheme.Small);
        if (!inRow) { l.AutowrapMode = TextServer.AutowrapMode.WordSmart; l.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill; }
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
        if (n.OnClick != null) b.Pressed += n.OnClick;
        return b;
    }

    static Control ChoiceRow(UNode n)
    {
        var row = new HFlowContainer(); row.AddThemeConstantOverride("h_separation", 4); row.AddThemeConstantOverride("v_separation", 4);
        foreach (var (id, label, tip) in n.Options)
        {
            var b = new Button { Text = label, TooltipText = tip ?? "", MouseDefaultCursorShape = Control.CursorShape.PointingHand };
            if (id == n.Selected) StyleBtn(b, "active");
            string pick = id;
            b.Pressed += () => n.OnPick?.Invoke(pick);
            row.AddChild(b);
        }
        return row;
    }

    static Control RangeRow(UNode n)
    {
        var row = new HBoxContainer(); row.AddThemeConstantOverride("separation", 10);
        var s = new HSlider { MinValue = n.Min, MaxValue = n.Max, Step = n.Step, Value = n.Value, CustomMinimumSize = new Vector2(220, 20), SizeFlagsVertical = Control.SizeFlags.ShrinkCenter };
        var l = new Label { Text = n.Fmt != null ? n.Fmt(n.Value) : n.Value.ToString() };
        s.ValueChanged += v => { l.Text = n.Fmt != null ? n.Fmt(v) : v.ToString(); n.OnValue?.Invoke(v); };
        row.AddChild(s); row.AddChild(l);
        return row;
    }

    static Control Input(UNode n)
    {
        var e = new LineEdit { Text = n.Text ?? "", PlaceholderText = n.Tip ?? "", CustomMinimumSize = new Vector2(180, 0) };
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

    static Control ImageCtl(UNode n)
    {
        var tex = ImageTexture.CreateFromImage(Image.CreateFromData(n.Image.W, n.Image.H, false, Image.Format.Rgba8, n.Image.Px));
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
