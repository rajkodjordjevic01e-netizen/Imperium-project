using System;
using Godot;

namespace Imperium.Game;

/// <summary>Short messages at the bottom of the screen (action results), fading after a few seconds.</summary>
public partial class Toasts : CanvasLayer
{
    VBoxContainer box, notes;
    public override void _Ready()
    {
        Layer = 6;
        box = new VBoxContainer { Theme = UiTheme.Get(), Alignment = BoxContainer.AlignmentMode.End };
        box.AnchorLeft = 0.5f; box.AnchorRight = 0.5f; box.AnchorTop = 1; box.AnchorBottom = 1;
        box.OffsetLeft = -300; box.OffsetRight = 300; box.OffsetTop = -200; box.OffsetBottom = -20;
        box.MouseFilter = Control.MouseFilterEnum.Ignore;
        AddChild(box);
        // 1.4.7 .toasts: game notifications, newest at the bottom, at most 3, click to jump to the subject
        notes = new VBoxContainer { Theme = UiTheme.Get(), Alignment = BoxContainer.AlignmentMode.End };
        notes.AnchorLeft = 0; notes.AnchorRight = 0; notes.AnchorTop = 1; notes.AnchorBottom = 1;   // 1.4.7 2.x layout: bottom left, above the legend
        notes.OffsetLeft = 108; notes.OffsetRight = 448; notes.OffsetTop = -430; notes.OffsetBottom = -40;
        notes.MouseFilter = Control.MouseFilterEnum.Ignore;
        AddChild(notes);
    }
    public void Note(string msg, string kind, Action onClick)
    {
        if (string.IsNullOrEmpty(msg)) return;
        var edge = kind switch { "major" => new Color("e06a4a"), "warning" => new Color("e0a040"), "diplomacy" => new Color("6fa3d8"), "build" or "research" => new Color("7fb069"), _ => UiTheme.Gold };
        var sb = UiTheme.Box(new Color("241d15f2"), UiTheme.Edge, 1, 4, 10, 6); sb.BorderWidthLeft = 4; sb.BorderColor = UiTheme.Edge;
        var p = new PanelContainer { MouseFilter = Control.MouseFilterEnum.Pass };
        var sbl = (StyleBoxFlat)sb.Duplicate(); sbl.BorderColor = edge; sbl.BorderWidthTop = sbl.BorderWidthRight = sbl.BorderWidthBottom = 0;
        p.AddThemeStyleboxOverride("panel", sbl);
        var l = new Label { Text = msg, AutowrapMode = TextServer.AutowrapMode.WordSmart, CustomMinimumSize = new Vector2(310, 0), MouseFilter = Control.MouseFilterEnum.Ignore };
        l.AddThemeFontSizeOverride("font_size", UiTheme.Small);
        p.AddChild(l);
        p.GuiInput += e => { if (e is InputEventMouseButton mb && mb.Pressed && mb.ButtonIndex == MouseButton.Left) { onClick?.Invoke(); p.QueueFree(); } };
        p.MouseDefaultCursorShape = Control.CursorShape.PointingHand;
        notes.AddChild(p);
        while (notes.GetChildCount() > 3) { var f = notes.GetChild(0); notes.RemoveChild(f); f.QueueFree(); }
        var tw = p.CreateTween(); tw.TweenInterval(kind == "major" ? 9 : 6); tw.TweenProperty(p, "modulate:a", 0f, 0.6); tw.TweenCallback(Callable.From(p.QueueFree));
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
