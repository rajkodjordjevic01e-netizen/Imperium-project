using System;
using Godot;
using Imperium.Client;
using Imperium.Client.Screens;

namespace Imperium.Game;

/// <summary>An open screen (1.4.7 .screen): hub tabs along the top, header with title, extra controls and Close, and
/// a scrolling body. Covers the map between the hub bar and the right edge, under the top bar. Rebuilding keeps the
/// scroll position.</summary>
public partial class ScreenView : CanvasLayer
{
    public event Action<string> TabPicked;
    public event Action Closed;
    PanelContainer panel;
    HBoxContainer tabs, header;
    Label title;
    Control extra;
    ScrollContainer scroll;
    Control body;
    string shownKey;
    public string Id { get; private set; }
    public int Arg { get; private set; } = -1;
    public bool IsOpen => Id != null;

    public bool Busy => panel.Visible && (UiView.OpenPopups > 0 || UiView.Dragging > 0 || panel.GetViewport().GuiGetFocusOwner() is LineEdit le && panel.IsAncestorOf(le)
        || (panel.GetGlobalRect().HasPoint(panel.GetViewport().GetMousePosition()) && Input.IsMouseButtonPressed(MouseButton.Left)));

    public override void _Ready()
    {
        Layer = 4;
        panel = new PanelContainer { Theme = UiTheme.Get(), Visible = false };
        panel.AnchorLeft = 0; panel.AnchorRight = 1; panel.AnchorTop = 0; panel.AnchorBottom = 1;
        panel.OffsetLeft = HubBar.W; panel.OffsetTop = TopBar.Height; panel.OffsetRight = 0; panel.OffsetBottom = 0;
        panel.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Bg, UiTheme.Edge, 1, 0, 18, 10));
        AddChild(panel);
        var col = new VBoxContainer(); col.AddThemeConstantOverride("separation", 8); panel.AddChild(col);
        tabs = new HBoxContainer(); tabs.AddThemeConstantOverride("separation", 4); col.AddChild(tabs);
        header = new HBoxContainer(); header.AddThemeConstantOverride("separation", 14); col.AddChild(header);
        title = new Label(); title.AddThemeFontSizeOverride("font_size", UiTheme.H2); title.AddThemeColorOverride("font_color", UiTheme.Gold2);
        header.AddChild(title);
        col.AddChild(new HSeparator());
        scroll = new ScrollContainer { HorizontalScrollMode = ScrollContainer.ScrollMode.Auto, SizeFlagsVertical = Control.SizeFlags.ExpandFill };
        col.AddChild(scroll);
    }

    public void Open(string id, int arg, bool hasRealm)
    {
        Id = id; Arg = arg; panel.Visible = true;
        foreach (var c in tabs.GetChildren()) { tabs.RemoveChild(c); c.QueueFree(); }
        var hub = Hubs.HubOf(id);
        if (hub != null)
        {
            var name = new Label { Text = hub.Label + "  " }; name.AddThemeColorOverride("font_color", UiTheme.Gold); name.AddThemeFontSizeOverride("font_size", UiTheme.H4);
            tabs.AddChild(name);
            foreach (var (t, label) in Hubs.TabsFor(hub, hasRealm))
            {
                var b = new Button { Text = label, ToggleMode = true, ButtonPressed = t == id };
                if (t == id) { b.AddThemeStyleboxOverride("normal", UiTheme.ButtonStyle("active", "normal")); b.AddThemeStyleboxOverride("pressed", UiTheme.ButtonStyle("active", "normal")); }
                string tt = t; b.Pressed += () => TabPicked?.Invoke(tt); b.SetMeta("sfx", "none");
                tabs.AddChild(b);
            }
        }
        var spacer = new Control { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill }; tabs.AddChild(spacer);
        var close = new Button { Text = "✕ Close", TooltipText = "Close (Esc)" }; close.Pressed += () => Closed?.Invoke(); close.SetMeta("sfx", "none"); tabs.AddChild(close);
    }

    public void Close() { Id = null; Arg = -1; shownKey = null; panel.Visible = false; if (body != null) { body.QueueFree(); body = null; } }

    /// <summary>Show a freshly built screen; the same screen keeps its scroll position.</summary>
    public void Show(string titleText, UNode head, UNode content)
    {
        if (Id == null) return;
        string key = Id + "|" + Arg;
        float sv = key == shownKey ? scroll.ScrollVertical : 0;
        title.Text = titleText;
        if (extra != null) { header.RemoveChild(extra); extra.QueueFree(); extra = null; }
        if (head != null) { extra = UiView.Render(head); extra.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill; header.AddChild(extra); }
        if (body != null) { scroll.RemoveChild(body); body.QueueFree(); }
        body = UiView.Render(content);
        body.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
        scroll.AddChild(body);
        scroll.CallDeferred(ScrollContainer.MethodName.SetVScroll, (int)sv);
        shownKey = key;
    }
}
