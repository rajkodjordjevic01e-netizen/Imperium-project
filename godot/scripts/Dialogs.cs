using System;
using Godot;

namespace Imperium.Game;

/// <summary>1.4.7 confirmDialog / promptDialog: a modal box over the game (the game pauses while it is open).</summary>
public partial class Dialogs : CanvasLayer
{
    public event Action<bool> OpenChanged;
    Control open;

    public override void _Ready() { Layer = 10; }

    public void Confirm(string title, string text, string okLabel, bool danger, Action onOk) =>
        Show(title, text, null, okLabel, danger, _ => onOk());

    public void Prompt(string title, string label, string dflt, Action<string> onOk) =>
        Show(title, label, dflt ?? "", "OK", false, onOk);

    void Show(string title, string text, string input, string okLabel, bool danger, Action<string> onOk)
    {
        Close();
        var shade = new ColorRect { Color = new Color(0, 0, 0, 0.45f), MouseFilter = Control.MouseFilterEnum.Stop };
        shade.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        var center = new CenterContainer(); center.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        shade.AddChild(center);
        var panel = new PanelContainer { Theme = UiTheme.Get(), CustomMinimumSize = new Vector2(420, 0) };
        panel.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Wood, UiTheme.Gold, 1, 6, 18, 14));
        center.AddChild(panel);
        var col = new VBoxContainer(); col.AddThemeConstantOverride("separation", 10); panel.AddChild(col);
        var t = new Label { Text = title }; t.AddThemeFontSizeOverride("font_size", UiTheme.H3); t.AddThemeColorOverride("font_color", UiTheme.Gold2);
        col.AddChild(t);
        var body = new Label { Text = text, AutowrapMode = TextServer.AutowrapMode.WordSmart, CustomMinimumSize = new Vector2(400, 0) };
        col.AddChild(body);
        LineEdit edit = null;
        if (input != null) { edit = new LineEdit { Text = input }; col.AddChild(edit); }
        var row = new HBoxContainer { Alignment = BoxContainer.AlignmentMode.End }; row.AddThemeConstantOverride("separation", 8);
        var cancel = new Button { Text = "Cancel" };
        var ok = new Button { Text = okLabel };
        ok.AddThemeStyleboxOverride("normal", UiTheme.ButtonStyle(danger ? "danger" : "primary", "normal"));
        ok.AddThemeStyleboxOverride("hover", UiTheme.ButtonStyle(danger ? "danger" : "primary", "hover"));
        row.AddChild(cancel); row.AddChild(ok); col.AddChild(row);
        cancel.Pressed += Close;
        void Accept() { var v = edit?.Text; Close(); onOk(v); }
        ok.Pressed += Accept;
        if (edit != null) edit.TextSubmitted += _ => Accept();
        AddChild(shade); open = shade;
        (edit ?? (Control)ok).CallDeferred(Control.MethodName.GrabFocus);
        OpenChanged?.Invoke(true);
    }

    bool closable = true;
    /// <summary>A dialog whose content is a UI node tree (decisions); it closes only when its own buttons say so.</summary>
    public void ShowNode(Imperium.Client.UNode node, float width = 560)
    {
        Close();
        var shade = new ColorRect { Color = new Color(0, 0, 0, 0.45f), MouseFilter = Control.MouseFilterEnum.Stop };
        shade.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        var center = new CenterContainer(); center.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        shade.AddChild(center);
        var panel = new PanelContainer { Theme = UiTheme.Get(), CustomMinimumSize = new Vector2(width, 0) };
        panel.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Wood, UiTheme.Gold, 1, 6, 18, 14));
        center.AddChild(panel);
        panel.AddChild(UiView.Render(node));
        AddChild(shade); open = shade; closable = false;
        OpenChanged?.Invoke(true);
    }

    /// <summary>A dialog around a ready-made control (the settlement scene); Esc or its own buttons close it.</summary>
    public void ShowControl(Control content)
    {
        Close();
        var shade = new ColorRect { Color = new Color(0, 0, 0, 0.45f), MouseFilter = Control.MouseFilterEnum.Stop };
        shade.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        var center = new CenterContainer(); center.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        shade.AddChild(center);
        var panel = new PanelContainer { Theme = UiTheme.Get() };
        panel.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Wood, UiTheme.Gold, 1, 6, 16, 12));
        center.AddChild(panel); panel.AddChild(content);
        AddChild(shade); open = shade; closable = true;
        OpenChanged?.Invoke(true);
    }

    public bool IsOpen => open != null;

    public void Close()
    {
        if (open == null) return;
        open.QueueFree(); open = null; closable = true;
        OpenChanged?.Invoke(false);
    }

    public override void _Input(InputEvent e)
    {
        if (open != null && closable && e is InputEventKey k && k.Pressed && k.Keycode == Key.Escape) { Close(); GetViewport().SetInputAsHandled(); }
    }
}
