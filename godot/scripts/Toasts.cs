using System;
using Godot;

namespace Imperium.Game;

/// <summary>Short messages at the bottom of the screen (action results), fading after a few seconds.</summary>
public partial class Toasts : CanvasLayer
{
    VBoxContainer box;
    public override void _Ready()
    {
        Layer = 6;
        box = new VBoxContainer { Theme = UiTheme.Get(), Alignment = BoxContainer.AlignmentMode.End };
        box.AnchorLeft = 0.5f; box.AnchorRight = 0.5f; box.AnchorTop = 1; box.AnchorBottom = 1;
        box.OffsetLeft = -300; box.OffsetRight = 300; box.OffsetTop = -200; box.OffsetBottom = -20;
        box.MouseFilter = Control.MouseFilterEnum.Ignore;
        AddChild(box);
    }
    public void Show(string msg, bool ok)
    {
        if (string.IsNullOrEmpty(msg)) return;
        var p = new PanelContainer { MouseFilter = Control.MouseFilterEnum.Ignore };
        p.AddThemeStyleboxOverride("panel", UiTheme.Box(new Color(UiTheme.Wood, 0.95f), ok ? UiTheme.Gold : UiTheme.Bad, 1, 4, 12, 6));
        var l = new Label { Text = msg, HorizontalAlignment = HorizontalAlignment.Center, AutowrapMode = TextServer.AutowrapMode.WordSmart };
        l.AddThemeColorOverride("font_color", ok ? UiTheme.Text : UiTheme.Bad);
        p.AddChild(l); box.AddChild(p);
        var tw = p.CreateTween(); tw.TweenInterval(4); tw.TweenProperty(p, "modulate:a", 0f, 1); tw.TweenCallback(Callable.From(p.QueueFree));
    }
}
