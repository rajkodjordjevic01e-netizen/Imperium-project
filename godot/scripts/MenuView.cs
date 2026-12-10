using System;
using System.Collections.Generic;
using Godot;
using Imperium.Client;
using Imperium.Client.Screens;

namespace Imperium.Game;

/// <summary>The map context menu (1.4.7 .ctxmenu): a header with the province and its owner, items with a right-hand
/// hint, greyed items with their reason under them, side menus that open on hover (after a short pause so a diagonal
/// mouse move into an open side menu does not switch it) or click. Closes on a click outside, Esc or the wheel.</summary>
public partial class MenuView : CanvasLayer
{
    PanelContainer main, side;
    Button sideOwner;
    SceneTreeTimer pending;
    readonly Dictionary<Button, MenuItem> subs = new();
    public bool IsOpen => main != null;

    public override void _Ready() { Layer = 5; }

    public void Open(MenuModel m, Vector2 at)
    {
        Close();
        if (m == null) return;
        main = List(m.Title, m.Sub, m.Items, false);
        AddChild(main);
        Place(main, at);
    }

    public void Close()
    {
        side?.QueueFree(); side = null; sideOwner = null;
        main?.QueueFree(); main = null;
        subs.Clear();
    }

    void Place(Control c, Vector2 at)
    {
        var vp = GetViewport().GetVisibleRect().Size;
        c.ResetSize();
        var size = c.GetCombinedMinimumSize();
        c.Position = new Vector2(Mathf.Clamp(at.X, 4, Math.Max(4, vp.X - size.X - 6)), Mathf.Clamp(at.Y, 4, Math.Max(4, vp.Y - size.Y - 6)));
    }

    PanelContainer List(string title, string sub, List<MenuItem> items, bool isSide)
    {
        var panel = new PanelContainer { Theme = UiTheme.Get(), MouseFilter = Control.MouseFilterEnum.Stop };
        panel.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Wood, UiTheme.Edge, 1, 6, 4, 4));
        var col = new VBoxContainer(); col.AddThemeConstantOverride("separation", 1);
        panel.AddChild(col);
        var head = new VBoxContainer(); head.AddThemeConstantOverride("separation", 0);
        var t = new Label { Text = title }; t.AddThemeColorOverride("font_color", UiTheme.Gold2); t.AddThemeFontSizeOverride("font_size", UiTheme.H4);
        head.AddChild(t);
        if (!string.IsNullOrEmpty(sub)) { var s = new Label { Text = sub }; s.AddThemeColorOverride("font_color", UiTheme.Muted); s.AddThemeFontSizeOverride("font_size", UiTheme.Small); head.AddChild(s); }
        var hm = new MarginContainer(); hm.AddThemeConstantOverride("margin_left", 8); hm.AddThemeConstantOverride("margin_right", 8); hm.AddThemeConstantOverride("margin_bottom", 4);
        hm.AddChild(head); col.AddChild(hm);
        foreach (var it in items) col.AddChild(Item(it, isSide));
        return panel;
    }

    Control Item(MenuItem it, bool inSide)
    {
        switch (it.Kind)
        {
            case "sep": return new HSeparator();
            case "note":
            {
                var l = new Label { Text = it.Label, AutowrapMode = TextServer.AutowrapMode.WordSmart, CustomMinimumSize = new Vector2(260, 0) };
                l.AddThemeColorOverride("font_color", UiTheme.Muted); l.AddThemeFontSizeOverride("font_size", UiTheme.Small);
                var m = new MarginContainer(); m.AddThemeConstantOverride("margin_left", 10); m.AddThemeConstantOverride("margin_right", 10); m.AddChild(l);
                return m;
            }
            case "node":
            {
                var m = new MarginContainer(); m.AddThemeConstantOverride("margin_left", 10); m.AddThemeConstantOverride("margin_right", 10);
                m.AddChild(UiView.Render(it.Node));
                return m;
            }
        }
        var b = new Button { Flat = true, Disabled = !it.Enabled, TooltipText = it.Tip ?? "", MouseDefaultCursorShape = it.Enabled ? Control.CursorShape.PointingHand : Control.CursorShape.Arrow,
            CustomMinimumSize = new Vector2(240, it.Why != null ? 40 : 26) };
        b.AddThemeStyleboxOverride("hover", UiTheme.Box(UiTheme.Wood3, UiTheme.Wood3, 0, 3, 8, 3));
        b.AddThemeStyleboxOverride("normal", UiTheme.Box(new Color(0, 0, 0, 0), new Color(0, 0, 0, 0), 0, 3, 8, 3));
        b.AddThemeStyleboxOverride("disabled", UiTheme.Box(new Color(0, 0, 0, 0), new Color(0, 0, 0, 0), 0, 3, 8, 3));
        var v = new VBoxContainer { MouseFilter = Control.MouseFilterEnum.Ignore }; v.AddThemeConstantOverride("separation", 0);
        v.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect); v.OffsetLeft = 10; v.OffsetRight = -10; v.OffsetTop = 3;
        var row = new HBoxContainer { MouseFilter = Control.MouseFilterEnum.Ignore }; row.AddThemeConstantOverride("separation", 16);
        var lab = new Label { Text = it.Label, SizeFlagsHorizontal = Control.SizeFlags.ExpandFill, MouseFilter = Control.MouseFilterEnum.Ignore };
        lab.AddThemeColorOverride("font_color", !it.Enabled ? UiTheme.Muted : it.Cls == "primary" ? UiTheme.Gold2 : it.Cls == "danger" ? UiTheme.Bad : UiTheme.Text);
        row.AddChild(lab);
        string right = it.Kind == "sub" ? (it.Right != null ? it.Right + "  ▸" : "▸") : it.Right;
        if (right != null)
        {
            var r = new Label { Text = right, MouseFilter = Control.MouseFilterEnum.Ignore };
            r.AddThemeFontSizeOverride("font_size", UiTheme.Small);
            r.AddThemeColorOverride("font_color", it.RightCls == "good" ? UiTheme.Good : it.RightCls == "bad" ? UiTheme.Bad : it.RightCls == "warn" ? UiTheme.Warn : UiTheme.Muted);
            row.AddChild(r);
        }
        v.AddChild(row);
        if (it.Why != null)
        {
            var w = new Label { Text = it.Why, MouseFilter = Control.MouseFilterEnum.Ignore };
            w.AddThemeFontSizeOverride("font_size", 11); w.AddThemeColorOverride("font_color", UiTheme.Bad);
            v.AddChild(w);
        }
        b.AddChild(v);
        // label width decides the button width
        b.Ready += () => b.CustomMinimumSize = new Vector2(Math.Max(b.CustomMinimumSize.X, v.GetCombinedMinimumSize().X + 20), Math.Max(b.CustomMinimumSize.Y, v.GetCombinedMinimumSize().Y + 6));
        if (it.Kind == "sub")
        {
            subs[b] = it;
            b.MouseEntered += () => Later(side != null ? 0.22 : 0.06, () => ShowSide(b, it));
            b.Pressed += () => ShowSide(b, it);
        }
        else
        {
            if (!inSide) b.MouseEntered += () => Later(side != null ? 0.22 : 0.06, CloseSide);
            if (it.Run != null) b.Pressed += () => { var run = it.Run; Close(); run(); };
        }
        return b;
    }

    /// <summary>Open a side menu by its label (cloud screenshots).</summary>
    public void OpenSub(string label)
    {
        if (main == null) return;
        foreach (var b in main.FindChildren("*", "Button", true, false))
            if (b is Button btn && btn.FindChildren("*", "Label", true, false) is var ls && ls.Count > 0 && ((Label)ls[0]).Text == label)
            { if (subs.TryGetValue(btn, out var it)) ShowSide(btn, it); return; }
    }

    void Later(double s, Action f)
    {
        var t = GetTree().CreateTimer(s); pending = t;
        t.Timeout += () => { if (pending == t && main != null) f(); };
    }

    void CloseSide() { side?.QueueFree(); side = null; sideOwner = null; }

    void ShowSide(Button anchor, MenuItem it)
    {
        pending = null;
        if (sideOwner == anchor && side != null) return;
        CloseSide();
        side = List(it.Label, null, it.Sub, true); sideOwner = anchor;
        side.MouseEntered += () => pending = null;
        AddChild(side);
        var r = anchor.GetGlobalRect();
        side.ResetSize();
        float w = side.GetCombinedMinimumSize().X;
        var vp = GetViewport().GetVisibleRect().Size;
        float x = r.End.X + w + 4 > vp.X ? r.Position.X - w - 2 : r.End.X + 2;
        Place(side, new Vector2(x, r.Position.Y - 6));
    }

    public override void _Input(InputEvent e)
    {
        if (main == null) return;
        if (e is InputEventMouseButton mb && mb.Pressed)
        {
            bool inside = main.GetGlobalRect().HasPoint(mb.Position) || (side != null && side.GetGlobalRect().HasPoint(mb.Position));
            if (!inside && mb.ButtonIndex is MouseButton.Left or MouseButton.Right or MouseButton.WheelUp or MouseButton.WheelDown) Close();
        }
        else if (e is InputEventKey k && k.Pressed && k.Keycode == Key.Escape) { Close(); GetViewport().SetInputAsHandled(); }
    }
}
