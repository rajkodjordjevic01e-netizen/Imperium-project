using System;
using System.Text.RegularExpressions;
using Godot;

namespace Imperium.Game;

/// <summary>
/// 1.4.7 .tooltip: rich hover tips for UI nodes. A multi-line tip shows its first line as a gold heading; lines ending in a
/// signed figure are coloured (green gain, red loss); width is capped so long breakdowns wrap. One layer for the whole app.
/// </summary>
public partial class TipLayer : CanvasLayer
{
    public static TipLayer Instance;
    PanelContainer box; RichTextLabel text;
    Control owner; string pending; double wait;
    static readonly Regex Signed = new(@"([+\-−]\s?[\d][\d.,]*\s?[kM%]?)\s*$");

    public override void _Ready()
    {
        Instance = this; Layer = 20;
        box = new PanelContainer { Visible = false, MouseFilter = Control.MouseFilterEnum.Ignore, Theme = UiTheme.Get() };
        box.AddThemeStyleboxOverride("panel", UiTheme.Box(new Color("1a1510", 0.96f), UiTheme.Gold, 1, 4, 9, 7));
        text = new RichTextLabel { BbcodeEnabled = true, FitContent = true, AutowrapMode = TextServer.AutowrapMode.WordSmart, CustomMinimumSize = new Vector2(320, 0), ScrollActive = false, MouseFilter = Control.MouseFilterEnum.Ignore };
        text.AddThemeFontSizeOverride("normal_font_size", UiTheme.Small);
        text.AddThemeColorOverride("default_color", UiTheme.Text);
        box.AddChild(text); AddChild(box);
    }

    /// <summary>Give a control a rich tip (falls back to the plain Godot tooltip when no layer exists).</summary>
    public static void Attach(Control c, string tip)
    {
        if (Instance == null) { c.TooltipText = tip; return; }
        if (c.MouseFilter == Control.MouseFilterEnum.Ignore) c.MouseFilter = Control.MouseFilterEnum.Pass;
        c.MouseEntered += () => Instance.Hover(c, tip);
        c.MouseExited += () => Instance.Leave(c);
        c.TreeExiting += () => Instance.Leave(c);
    }

    /// <summary>A tip that is a whole control (unit cards), made when it opens.</summary>
    public static void AttachNode(Control c, Func<Control> make)
    {
        if (Instance == null) return;
        if (c.MouseFilter == Control.MouseFilterEnum.Ignore) c.MouseFilter = Control.MouseFilterEnum.Pass;
        c.MouseEntered += () => { Instance.Hover(c, null); Instance.pendingNode = make; };
        c.MouseExited += () => Instance.Leave(c);
        c.TreeExiting += () => Instance.Leave(c);
    }
    Func<Control> pendingNode; Control nodeCtl;

    void Hover(Control c, string tip) { owner = c; pending = tip; pendingNode = null; wait = 0.35; box.Visible = false; }
    void Leave(Control c) { if (owner != c) return; owner = null; pending = null; pendingNode = null; box.Visible = false; }

    public override void _Input(InputEvent e) { if (e is InputEventMouseButton mb && mb.Pressed && box.Visible) { box.Visible = false; pending = null; } }

    public override void _Process(double delta)
    {
        if (owner != null && !GodotObject.IsInstanceValid(owner)) { owner = null; pending = null; box.Visible = false; return; }
        if (pending != null || pendingNode != null)
        {
            wait -= delta;
            if (wait <= 0)
            {
                if (pendingNode != null) FillNode(pendingNode()); else Fill(pending);
                pending = null; pendingNode = null; box.Visible = true; box.ResetSize();
            }
        }
        if (!box.Visible) return;
        if (nodeCtl != null) box.ResetSize();   // a card lays itself out a frame late: keep the box to its size
        var vp = GetViewport().GetVisibleRect().Size; var m = GetViewport().GetMousePosition(); var sz = box.Size;
        var at = m + new Vector2(14, 18);
        if (at.X + sz.X > vp.X - 4) at.X = m.X - sz.X - 10;
        if (at.Y + sz.Y > vp.Y - 4) at.Y = m.Y - sz.Y - 10;
        box.Position = new Vector2(Mathf.Max(4, at.X), Mathf.Max(4, at.Y));
    }

    void FillNode(Control c)
    {
        nodeCtl?.QueueFree(); nodeCtl = c; text.Visible = false;
        c.MouseFilter = Control.MouseFilterEnum.Ignore;
        box.AddChild(c); box.Size = Vector2.Zero;
    }

    static string Esc(string s) => s.Replace("[", "[lb]");
    void Fill(string tip)
    {
        if (nodeCtl != null) { nodeCtl.QueueFree(); nodeCtl = null; }
        text.Visible = true;
        var lines = tip.Replace("\r", "").Split('\n');
        var sb = new System.Text.StringBuilder();
        for (int i = 0; i < lines.Length; i++)
        {
            var l = lines[i];
            if (i == 0 && lines.Length > 1) { sb.Append($"[color=#f0cf7a][font_size=13]{Esc(l)}[/font_size][/color]"); continue; }
            if (i > 0) sb.Append('\n');
            var m = Signed.Match(l);
            if (m.Success && lines.Length > 1)
            {
                bool neg = m.Value.TrimStart()[0] is '-' or '−';
                sb.Append(Esc(l.Substring(0, m.Index))).Append(neg ? "[color=#ef8a70]" : "[color=#9fd17f]").Append(Esc(m.Value)).Append("[/color]");
            }
            else sb.Append(Esc(l));
        }
        text.Text = sb.ToString();
        // short tips: shrink to fit instead of a fixed 320 px column
        bool longTip = tip.Length > 48 || lines.Length > 1;
        text.AutowrapMode = longTip ? TextServer.AutowrapMode.WordSmart : TextServer.AutowrapMode.Off;
        text.CustomMinimumSize = new Vector2(longTip ? 320 : 0, 0);
        box.Size = Vector2.Zero;
    }
}
