using System;
using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>A full-window menu page: walnut background, one centred panel holding a rendered UNode tree.</summary>
public partial class ScreenHost : Control
{
    readonly Func<UNode> build;
    PanelContainer panel;
    public ScreenHost(Func<UNode> build) { this.build = build; }

    public override void _Ready()
    {
        SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
        Theme = UiTheme.Get();
        var bg = new ColorRect { Color = UiTheme.Bg }; AddChild(bg); bg.SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
        var scroll = new ScrollContainer { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled };
        AddChild(scroll); scroll.SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
        var center = new CenterContainer { SizeFlagsHorizontal = SizeFlags.ExpandFill, SizeFlagsVertical = SizeFlags.ExpandFill };
        scroll.AddChild(center);
        var margin = new MarginContainer();
        foreach (var side in new[] { "margin_left", "margin_right", "margin_top", "margin_bottom" }) margin.AddThemeConstantOverride(side, 24);
        center.AddChild(margin);
        panel = new PanelContainer();
        margin.AddChild(panel);
        Refresh();
    }

    public void Refresh()
    {
        foreach (var c in panel.GetChildren()) { panel.RemoveChild(c); c.QueueFree(); }
        panel.AddChild(UiView.Render(build()));
    }
}
