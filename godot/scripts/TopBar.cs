using System;
using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>Top bar: date, focused realm and its stores, world counters, speed buttons (1.4.7 layout, simplified).</summary>
public partial class TopBar : CanvasLayer
{
    public event System.Action<int> SpeedChanged;
    Label date, realm, res, world;
    Button[] speedBtn = new Button[5];

    public override void _Ready()
    {
        Layer = 3;
        var panel = new PanelContainer();
        panel.SetAnchorsPreset(Control.LayoutPreset.TopWide);
        var style = new StyleBoxFlat { BgColor = new Color(0.13f, 0.10f, 0.07f, 0.92f), ContentMarginLeft = 10, ContentMarginRight = 10, ContentMarginTop = 6, ContentMarginBottom = 6 };
        panel.AddThemeStyleboxOverride("panel", style);
        AddChild(panel);
        var row = new HBoxContainer(); row.AddThemeConstantOverride("separation", 18); panel.AddChild(row);
        Label L() { var l = new Label(); l.AddThemeColorOverride("font_color", new Color("f3ead6")); row.AddChild(l); return l; }
        date = L(); realm = L(); res = L(); world = L();
        var spacer = new Control { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill }; row.AddChild(spacer);
        string[] names = { "II", "▶", "▶▶", "▶▶▶", "▶▶▶+" };
        for (int i = 0; i < 5; i++)
        {
            int s = i;
            var b = new Button { Text = names[i], ToggleMode = true, TooltipText = s == 0 ? "Pause (Space)" : $"Speed {s} (key {s})" };
            b.Pressed += () => SpeedChanged?.Invoke(s);
            row.AddChild(b); speedBtn[i] = b;
        }
    }

    static string N(double v) => v >= 1e6 ? $"{v / 1e6:0.0}M" : v >= 1e4 ? $"{v / 1e3:0}k" : $"{v:0}";

    public void Show(DayView v, int speed)
    {
        if (date == null) return;
        date.Text = v.Date;
        realm.Text = $"{v.FocusName} · {v.Provinces} prov · pop {N(v.Pop)}";
        res.Text = $"Gold {N(v.Gold)}  Food {N(v.Food)}  Wood {N(v.Wood)}  Stone {N(v.Stone)}  Iron {N(v.Iron)}";
        world.Text = $"{v.AliveRealms} realms · {v.ActiveWars} wars";
        for (int i = 0; i < 5; i++) speedBtn[i].ButtonPressed = i == speed;
    }
}
