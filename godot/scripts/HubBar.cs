using System;
using Godot;
using Imperium.Client.Screens;

namespace Imperium.Game;

/// <summary>Left hub bar (1.4.7 hubs.js): one labelled button per hub with its key; Saves, Settings below.</summary>
public partial class HubBar : CanvasLayer
{
    public event Action<string> HubPicked;   // hub id, or "saves" / "settings"
    readonly System.Collections.Generic.Dictionary<string, Button> btns = new();
    bool hasRealm = true;
    public HubBar(bool hasRealm) { this.hasRealm = hasRealm; }

    public override void _Ready()
    {
        Layer = 3;
        var panel = new PanelContainer { Theme = UiTheme.Get() };
        panel.AnchorLeft = 0; panel.AnchorRight = 0; panel.AnchorTop = 0; panel.AnchorBottom = 1;
        panel.OffsetLeft = 0; panel.OffsetRight = 96; panel.OffsetTop = TopBar.Height; panel.OffsetBottom = 0;
        panel.AddThemeStyleboxOverride("panel", UiTheme.Box(new Color(0.13f, 0.10f, 0.07f, 0.94f), UiTheme.Edge, 1, 0, 6, 8));
        AddChild(panel);
        var col = new VBoxContainer(); col.AddThemeConstantOverride("separation", 6); panel.AddChild(col);
        foreach (var h in Hubs.All)
        {
            if (h.NeedsRealm && !hasRealm && Hubs.TabsFor(h, false).Length == 0) continue;
            var b = new Button { Text = h.Label, TooltipText = $"{h.Label} ({h.Key})", ToggleMode = true, CustomMinimumSize = new Vector2(84, 40) };
            string id = h.Id; b.Pressed += () => HubPicked?.Invoke(id);
            col.AddChild(b); btns[id] = b;
        }
        col.AddChild(new Control { SizeFlagsVertical = Control.SizeFlags.ExpandFill });
        foreach (var (id, label) in new[] { ("help", "Help"), ("saves", "Saves"), ("settings", "Settings") })
        {
            var b = new Button { Text = label, CustomMinimumSize = new Vector2(84, 32) };
            b.Pressed += () => HubPicked?.Invoke(id);
            col.AddChild(b);
        }
    }

    public void Mark(string hub) { foreach (var (id, b) in btns) b.SetPressedNoSignal(id == hub); }
}
