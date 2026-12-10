using System;
using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>Top bar (1.4.7 app.renderTop + topbar.js): realm badge and the four resource groups (built on the sim
/// thread as a UNode with each frame, re-rendered at most four times a second), then the clock with the season and
/// the speed buttons.</summary>
public partial class TopBar : CanvasLayer
{
    public const int Height = 60;
    public event System.Action<int> SpeedChanged;
    Label date, paused;
    HBoxContainer body;
    Button[] speedBtn = new Button[5];
    UNode shownNode; double age = 1; int shownDay = -1;

    public override void _Ready()
    {
        Layer = 3;
        var panel = new PanelContainer { Theme = UiTheme.Get() };
        panel.SetAnchorsPreset(Control.LayoutPreset.TopWide);
        panel.CustomMinimumSize = new Vector2(0, Height);
        var style = new StyleBoxFlat { BgColor = new Color(0.13f, 0.10f, 0.07f, 0.94f), ContentMarginLeft = 10, ContentMarginRight = 10, ContentMarginTop = 3, ContentMarginBottom = 3, BorderWidthBottom = 1, BorderColor = UiTheme.Edge };
        panel.AddThemeStyleboxOverride("panel", style);
        AddChild(panel);
        var row = new HBoxContainer(); row.AddThemeConstantOverride("separation", 14); panel.AddChild(row);
        body = new HBoxContainer { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill, ClipContents = true };
        row.AddChild(body);
        paused = new Label { Text = "PAUSED", SizeFlagsVertical = Control.SizeFlags.ShrinkCenter };
        paused.AddThemeColorOverride("font_color", UiTheme.Bad);
        row.AddChild(paused);
        date = new Label { SizeFlagsVertical = Control.SizeFlags.ShrinkCenter, MouseFilter = Control.MouseFilterEnum.Stop };
        date.AddThemeColorOverride("font_color", new Color("f3ead6"));
        row.AddChild(date);
        string[] names = { "II", "▶", "▶▶", "▶▶▶", "▶▶▶+" };
        double[] dps = { 0, 1, 3, 8, 20 };
        for (int i = 0; i < 5; i++)
        {
            int s = i;
            var b = new Button { Text = names[i], ToggleMode = true, SizeFlagsVertical = Control.SizeFlags.ShrinkCenter, FocusMode = Control.FocusModeEnum.None,
                TooltipText = s == 0 ? "Pause (Space)" : $"Speed {s}: {dps[s]} days per second (key {s})" };
            b.Pressed += () => SpeedChanged?.Invoke(s);
            row.AddChild(b); speedBtn[i] = b;
        }
    }

    public override void _Process(double delta) => age += delta;

    public void Show(DayView v, int speed)
    {
        if (date == null) return;
        date.Text = $"{v.SeasonIcon} {v.Date}";
        date.TooltipText = v.SeasonTip;
        paused.Visible = speed == 0;
        for (int i = 0; i < 5; i++) speedBtn[i].SetPressedNoSignal(i == speed);
        if (v.TopBar != null && v.TopBar != shownNode && (v.Day != shownDay || shownNode == null) && (age > 0.25 || speed == 0))
        {
            shownNode = v.TopBar; shownDay = v.Day; age = 0;
            foreach (var c in body.GetChildren()) { body.RemoveChild(c); c.QueueFree(); }
            body.AddChild(UiView.Render(v.TopBar));
        }
    }
}
