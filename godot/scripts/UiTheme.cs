using System;
using System.Linq;
using System.Collections.Generic;
using Godot;

namespace Imperium.Game;

/// <summary>The 1.4.7 "dark walnut and parchment" theme (ui/styles.css) as a Godot Theme.</summary>
public static class UiTheme
{
    public static readonly Color Bg = new("15120e"), Wood = new("2a221a"), Wood2 = new("362b20"), Wood3 = new("44372a"), Edge = new("6b5636"),
        Gold = new("d4a94a"), Gold2 = new("f0cf7a"), Parch = new("e8dcc0"), Text = new("eadfc8"), Muted = new("a8977a"),
        Good = new("9fd17f"), Bad = new("ef8a70"), Warn = new("f0c060");
    public const int FontSize = 14, Small = 12, H2 = 22, H3 = 17, H4 = 15;

    static Theme theme;
    public static Theme Get() => theme ??= Build();

    public static StyleBoxFlat Box(Color bg, Color border, int bw = 1, int radius = 4, int padX = 10, int padY = 5)
    {
        var s = new StyleBoxFlat { BgColor = bg, BorderColor = border, ContentMarginLeft = padX, ContentMarginRight = padX, ContentMarginTop = padY, ContentMarginBottom = padY };
        s.SetBorderWidthAll(bw); s.SetCornerRadiusAll(radius);
        return s;
    }

    static Theme Build()
    {
        var t = new Theme { DefaultFontSize = FontSize };
        t.SetColor("font_color", "Label", Text);
        foreach (var type in new[] { "Button", "CheckBox", "OptionButton" })
        {
            t.SetStylebox("normal", type, Box(new Color("4a3a28"), Edge));
            t.SetStylebox("hover", type, Box(new Color("5e4a33"), Gold));
            t.SetStylebox("pressed", type, Box(new Color("7a5f35"), Gold2));
            t.SetStylebox("hover_pressed", type, Box(new Color("7a5f35"), Gold2));
            t.SetStylebox("disabled", type, Box(new Color("3d2f20", 0.6f), new Color(Edge, 0.5f)));
            t.SetStylebox("focus", type, new StyleBoxEmpty());
            t.SetColor("font_color", type, Parch); t.SetColor("font_hover_color", type, Parch); t.SetColor("font_pressed_color", type, new Color("fff8e4"));
            t.SetColor("font_disabled_color", type, new Color(Parch, 0.45f)); t.SetColor("font_hover_pressed_color", type, new Color("fff8e4"));
            t.SetFontSize("font_size", type, 13);
        }
        t.SetStylebox("normal", "CheckBox", new StyleBoxEmpty()); t.SetStylebox("hover", "CheckBox", new StyleBoxEmpty()); t.SetStylebox("pressed", "CheckBox", new StyleBoxEmpty());
        t.SetStylebox("hover_pressed", "CheckBox", new StyleBoxEmpty());
        t.SetStylebox("normal", "LineEdit", Box(new Color("1d1813"), Edge, 1, 3, 6, 4));
        t.SetStylebox("focus", "LineEdit", Box(new Color("1d1813"), Gold, 1, 3, 6, 4));
        t.SetColor("font_color", "LineEdit", Text);
        t.SetStylebox("panel", "PanelContainer", Box(new Color(Wood, 0.97f), Edge, 2, 6, 16, 14));
        t.SetStylebox("panel", "TooltipPanel", Box(new Color("221b14", 0.97f), Edge, 1, 4, 8, 6));
        t.SetColor("font_color", "TooltipLabel", Text);
        t.SetStylebox("background", "ProgressBar", Box(new Color("1d1813"), Edge, 1, 3, 0, 0));
        t.SetStylebox("fill", "ProgressBar", Box(Gold, Gold, 0, 3, 0, 0));
        t.SetStylebox("separator", "HSeparator", new StyleBoxLine { Color = Edge, Thickness = 1 });
        t.SetConstant("separation", "HSeparator", 14);
        t.SetStylebox("grabber_area", "HSlider", Box(Gold, Gold, 0, 2, 0, 2));
        t.SetStylebox("slider", "HSlider", Box(new Color("1d1813"), Edge, 1, 2, 0, 2));
        return t;
    }

    public static StyleBoxFlat ButtonStyle(string cls, string state)
    {
        (Color a, Color b) c = cls switch
        {
            "primary" => (new Color("a8812f"), Gold),
            "danger" => (new Color("8e3a2a"), new Color("b4553f")),
            "active" => (new Color("7a5f35"), Gold2),
            _ => (new Color("4a3a28"), Edge),
        };
        var bg = state == "hover" ? c.a.Lightened(0.15f) : c.a;
        return Box(bg, state == "hover" ? Gold : c.b);
    }
}
