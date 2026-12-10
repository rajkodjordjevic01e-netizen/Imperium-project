using System;
using System.Collections.Generic;
using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>Map controls over the world map (1.4.7 app.js mapwrap): map-mode buttons (Shift+1-0) top left, the mode
/// legend bottom left, zoom / whole world / capital buttons top right, and the minimap with a province / realm search
/// bottom right. Everything moves left while the side panel is open.</summary>
public partial class MapHud : CanvasLayer
{
    public event Action<string> ModePicked;
    public event Action<string, int> Found;   // "k" realm id / "p" province id
    MapView map;
    readonly Dictionary<string, Button> modeBtns = new();
    HBoxContainer legend;
    PanelContainer legendBox;
    VBoxContainer zoomCol, mmCol, results;
    Control mmArea;
    TextureRect mmOverlay;
    ShaderMaterial mmMat;
    LineEdit search;
    float rightInset = -1;
    public Func<RealmLabel[]> Realms;   // realms the player knows (search)
    public int Capital = -1;

    public void Init(MapView m) { map = m; }

    public override void _Ready()
    {
        Layer = 2;
        var theme = UiTheme.Get();
        // map modes
        var modes = new PanelContainer { Theme = theme, Position = new Vector2(HubBar.W + 8, TopBar.Height + 8) };
        modes.AddThemeStyleboxOverride("panel", UiTheme.Box(new Color(0.14f, 0.11f, 0.08f, 0.85f), new Color(0.42f, 0.34f, 0.21f, 0.53f), 1, 5, 3, 3));
        AddChild(modes);
        var row = new HBoxContainer(); row.AddThemeConstantOverride("separation", 3); modes.AddChild(row);
        for (int i = 0; i < MapModes.All.Length; i++)
        {
            var (id, label) = MapModes.All[i];
            var b = new Button { Text = label, ToggleMode = true, TooltipText = $"{label} map (Shift+{(i + 1) % 10})", FocusMode = Control.FocusModeEnum.None };
            b.AddThemeFontSizeOverride("font_size", 12);
            string mid = id; b.Pressed += () => ModePicked?.Invoke(mid);
            row.AddChild(b); modeBtns[id] = b;
        }
        // legend
        legendBox = new PanelContainer { Theme = theme };
        legendBox.AnchorTop = 1; legendBox.AnchorBottom = 1; legendBox.OffsetLeft = HubBar.W + 8; legendBox.OffsetTop = -8; legendBox.OffsetBottom = -8; legendBox.GrowVertical = Control.GrowDirection.Begin;
        legendBox.AddThemeStyleboxOverride("panel", UiTheme.Box(new Color(0.14f, 0.11f, 0.08f, 0.85f), new Color(0.42f, 0.34f, 0.21f, 0.53f), 1, 5, 8, 4));
        AddChild(legendBox);
        legend = new HBoxContainer(); legend.AddThemeConstantOverride("separation", 6); legendBox.AddChild(legend);
        // zoom column
        zoomCol = new VBoxContainer { Theme = theme }; zoomCol.AddThemeConstantOverride("separation", 3);
        zoomCol.AnchorLeft = 1; zoomCol.AnchorRight = 1; zoomCol.OffsetTop = TopBar.Height + 8;
        AddChild(zoomCol);
        void ZB(string t, string tip, Action a) { var b = new Button { Text = t, TooltipText = tip, CustomMinimumSize = new Vector2(30, 28), FocusMode = Control.FocusModeEnum.None }; b.Pressed += a; zoomCol.AddChild(b); }
        ZB("+", "Zoom in", () => map.ZoomBy(1.4f));
        ZB("−", "Zoom out", () => map.ZoomBy(1 / 1.4f));
        ZB("⤢", "Show whole world", () => map.Fit());
        ZB("♛", "Go to your capital", () => { if (Capital >= 0) Found?.Invoke("p", Capital); });
        // minimap + search
        mmCol = new VBoxContainer { Theme = theme }; mmCol.AddThemeConstantOverride("separation", 3);
        mmCol.AnchorLeft = 1; mmCol.AnchorRight = 1; mmCol.AnchorTop = 1; mmCol.AnchorBottom = 1;
        mmCol.GrowVertical = Control.GrowDirection.Begin; mmCol.GrowHorizontal = Control.GrowDirection.Begin;
        AddChild(mmCol);
        results = new VBoxContainer(); results.AddThemeConstantOverride("separation", 1); mmCol.AddChild(results);
        search = new LineEdit { PlaceholderText = "Find province or realm…", CustomMinimumSize = new Vector2(202, 0) };
        search.TextChanged += t => Search(t);
        search.TextSubmitted += _ => { if (results.GetChildCount() > 0) ((Button)results.GetChild(0)).EmitSignal(Button.SignalName.Pressed); };
        search.GuiInput += e => { if (e is InputEventKey k && k.Pressed && k.Keycode == Key.Escape) { search.Text = ""; Search(""); search.ReleaseFocus(); search.AcceptEvent(); } };
        mmCol.AddChild(search);
        var cs = map.CellsSize; float W = 200, H = Mathf.Round(200 * cs.Y / cs.X);
        var frame = new PanelContainer { TooltipText = "Click or drag to move the view." };
        frame.AddThemeStyleboxOverride("panel", UiTheme.Box(new Color(0.106f, 0.176f, 0.22f), UiTheme.Edge, 1, 3, 1, 1));
        mmCol.AddChild(frame);
        mmArea = new Control { CustomMinimumSize = new Vector2(W, H), MouseFilter = Control.MouseFilterEnum.Stop, ClipContents = true };
        frame.AddChild(mmArea);
        var terr = new TextureRect { Texture = map.TerrainTex, ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, StretchMode = TextureRect.StretchModeEnum.Scale, Size = new Vector2(W, H), MouseFilter = Control.MouseFilterEnum.Ignore };
        mmArea.AddChild(terr);
        mmMat = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/provinces.gdshader") };
        mmMat.SetShaderParameter("ids", map.IdsTex); mmMat.SetShaderParameter("cells", cs); mmMat.SetShaderParameter("borders", false);
        mmOverlay = new TextureRect { Texture = map.IdsTex, ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize, StretchMode = TextureRect.StretchModeEnum.Scale, Size = new Vector2(W, H), Material = mmMat, MouseFilter = Control.MouseFilterEnum.Ignore, TextureFilter = CanvasItem.TextureFilterEnum.Nearest };
        mmArea.AddChild(mmOverlay);
        var marks = new MiniMarks { Map = map, Size = new Vector2(W, H), MouseFilter = Control.MouseFilterEnum.Ignore };
        mmArea.AddChild(marks);
        bool down = false;
        mmArea.GuiInput += e =>
        {
            if (e is InputEventMouseButton mb && mb.ButtonIndex == MouseButton.Left) { down = mb.Pressed; if (down) Go(mb.Position); }
            else if (e is InputEventMouseMotion mm && down) Go(mm.Position);
        };
        void Go(Vector2 at) => map.LookAtCell(at / new Vector2(W, H) * cs);
    }

    public void SetMode(string mode, List<(string sw, string text)> items)
    {
        foreach (var (id, b) in modeBtns) b.SetPressedNoSignal(id == mode);
        foreach (var c in legend.GetChildren()) { legend.RemoveChild(c); c.QueueFree(); }
        foreach (var (sw, text) in items)
        {
            if (sw != null) legend.AddChild(new ColorRect { Color = new Color(sw), CustomMinimumSize = new Vector2(12, 12), SizeFlagsVertical = Control.SizeFlags.ShrinkCenter });
            if (text != "") { var l = new Label { Text = text }; l.AddThemeFontSizeOverride("font_size", 12); l.AddThemeColorOverride("font_color", new Color("f3ead6")); legend.AddChild(l); }
        }
        legendBox.Visible = items.Count > 0;
        legendBox.ResetSize();
    }

    void Search(string q)
    {
        foreach (var c in results.GetChildren()) { results.RemoveChild(c); c.QueueFree(); }
        q = q.Trim().ToLowerInvariant(); if (q.Length < 2) return;
        var hits = new List<(string t, int id, string text)>();
        foreach (var r in Realms?.Invoke() ?? Array.Empty<RealmLabel>()) if (r.Name.ToLowerInvariant().Contains(q)) hits.Add(("k", r.Kid, "♛ " + r.Name));
        foreach (var p in map.Geo.provinces) if (p.name.ToLowerInvariant().Contains(q)) hits.Add(("p", p.id, $"{p.name} · {p.terrain}"));
        foreach (var (t, id, text) in hits.GetRange(0, Math.Min(8, hits.Count)))
        {
            var b = new Button { Text = text, Alignment = HorizontalAlignment.Left, FocusMode = Control.FocusModeEnum.None };
            b.AddThemeFontSizeOverride("font_size", 12);
            string tt = t; int iid = id;
            b.Pressed += () => { search.Text = ""; Search(""); Found?.Invoke(tt, iid); };
            results.AddChild(b);
        }
    }

    public bool Typing => search.HasFocus();

    public void SetRightInset(float px)
    {
        if (px == rightInset) return;
        rightInset = px;
        zoomCol.OffsetLeft = -px - 38; zoomCol.OffsetRight = -px - 8;
        mmCol.OffsetRight = -px - 8; mmCol.OffsetBottom = -8; mmCol.OffsetTop = -8;
        mmCol.OffsetLeft = mmCol.OffsetRight - 204;
    }

    public override void _Process(double delta)
    {
        if (map.Palette != null && mmMat.GetShaderParameter("pal").Obj != map.Palette) mmMat.SetShaderParameter("pal", map.Palette);
    }

    /// <summary>The view frame and the player's own armies on the minimap.</summary>
    partial class MiniMarks : Control
    {
        public MapView Map;
        public override void _Process(double delta) => QueueRedraw();
        public override void _Draw()
        {
            var cs = Map.CellsSize; var k = Size / cs;
            foreach (var a in Map.ArmyMarks) if (a.Mine) DrawRect(new Rect2(new Vector2(a.X - 1.3f, a.Y - 1.3f) * k, new Vector2(2.6f, 2.6f) * k.X), new Color("ffd860"));
            var v = Map.ViewCells();
            DrawRect(new Rect2(v.Position * k, v.Size * k), new Color("fff2b0"), false, 1.2f);
        }
    }
}
