using System;
using Godot;
using Imperium.Client;
using Imperium.Sim;

namespace Imperium.Game;

/// <summary>World map: baked terrain sprite + province overlay drawn by shaders/provinces.gdshader from a province-id
/// texture and a palette (repainting = rewriting the palette). Wheel zooms toward the cursor, right/middle drag pans,
/// left click selects a province (ProvinceClicked), hover highlights.</summary>
public partial class MapView : Node2D
{
    public event System.Action<int> ProvinceClicked;
    public event System.Action<int> ProvinceDoubleClicked;   // 1.4.7 map.js: double-click opens the settlement scene
    public event System.Action<int> ArmyClicked;
    public event System.Action<int> FleetClicked;
    /// <summary>Right click without dragging: province under the cursor (-1 none), army banner under it (-1 none), screen position.</summary>
    public event System.Action<int, int, Vector2> RightClicked;
    ArmyLayer armies;
    LabelLayer labels;
    public Camera2D Cam => cam;
    /// <summary>The map cell at the centre of the view, and screen pixels per cell (1.4.7 view.s).</summary>
    public Vector2 CenterCell => cam.Position / PX;
    public float CellPx => cam.Zoom.X * PX;
    public Vector2 CellsSize => new(cellsW, cellsH);
    public ImageTexture Palette => palTex;
    public Texture2D TerrainTex => terrain.Texture;
    public Texture2D IdsTex => (Texture2D)((ShaderMaterial)overlay.Material).GetShaderParameter("ids");
    /// <summary>Centre of the view in map cells, and the visible size in map cells (minimap frame).</summary>
    public Rect2 ViewCells()
    {
        var vp = GetViewportRect().Size / cam.Zoom;
        return new Rect2((cam.Position - vp / 2) / PX, vp / PX);
    }
    public void LookAtCell(Vector2 c) { cam.Position = c * PX; }
    public World Geo => geo;
    public ArmyMark[] ArmyMarks => last?.Armies ?? Array.Empty<ArmyMark>();
    public string Mode { get => labels.Mode; set { labels.Mode = value; labels.QueueRedraw(); armies.QueueRedraw(); } }
    public int FleetAt(Vector2 screen) => armies.FleetAt(screen);
    public int SelectedFleet { get => armies.SelectedFleet; set { armies.SelectedFleet = value; armies.QueueRedraw(); } }
    /// <summary>Zoom about the centre of the screen (1.4.7 app.zoom).</summary>
    public void ZoomBy(float f) { cam.Zoom = (cam.Zoom * f).Clamp(new Vector2(0.05f, 0.05f), new Vector2(8, 8)); }
    Vector2 rpressAt;
    World geo;
    Sprite2D terrain, overlay;
    ImageTexture palTex;
    Camera2D cam;
    DayView last;
    byte[] paintedPal; int paintedSel = -2, paintedHover = -2;
    public int Selected = -1;
    int hover = -1;
    bool dragging; Vector2 dragFrom, pressAt;
    int cellsW, cellsH;
    const float PX = 8f; // world units per map cell

    public void Init(World w)
    {
        geo = w; cellsW = (int)w.map.w; cellsH = (int)w.map.h;
        var t = MapImages.BakeTerrain(w);
        terrain = new Sprite2D { Texture = ToTexture(t), Centered = false, Scale = new Vector2(PX / MapImages.CS, PX / MapImages.CS), TextureFilter = TextureFilterEnum.Linear };
        AddChild(terrain);
        var ids = MapImages.ProvinceIds(w);
        var mat = new ShaderMaterial { Shader = GD.Load<Shader>("res://shaders/provinces.gdshader") };
        mat.SetShaderParameter("ids", ToTexture(ids));
        mat.SetShaderParameter("cells", new Vector2(cellsW, cellsH));
        overlay = new Sprite2D { Texture = ToTexture(ids), Centered = false, Scale = new Vector2(PX, PX), Material = mat, TextureFilter = TextureFilterEnum.Nearest };
        AddChild(overlay);
        cam = new Camera2D(); AddChild(cam); cam.MakeCurrent();
        var layer = new CanvasLayer { Layer = 1 }; AddChild(layer);
        labels = new LabelLayer { ToScreen = c => GetViewport().GetCanvasTransform() * (c * PX), CellPx = () => cam.Zoom.X * PX, Geo = w };
        layer.AddChild(labels);
        armies = new ArmyLayer { ToScreen = c => GetViewport().GetCanvasTransform() * (c * PX), Zoom = () => cam.Zoom.X };
        armies.Mode = () => labels.Mode; armies.TextureFilter = TextureFilterEnum.LinearWithMipmaps;
        layer.AddChild(armies);
        Fit();
    }

    /// <summary>Centre the camera on a province (1.4.7 map.centerOn).</summary>
    public void CenterOn(int pid, float cellPx = 2.8f)
    {
        if (pid < 0 || pid >= geo.provinces.Count) return;
        var p = geo.provinces[pid];
        cam.Position = new Vector2((float)(p.cx + 0.5) * PX, (float)(p.cy + 0.5) * PX);
        var z = Mathf.Max(cam.Zoom.X, cellPx / PX); cam.Zoom = new Vector2(z, z);
    }

    public void Fit()
    {
        var vp = GetViewportRect().Size;
        float worldW = cellsW * PX, worldH = cellsH * PX;
        float z = Mathf.Min(vp.X / worldW, (vp.Y - 40) / worldH) * 0.98f;
        cam.Zoom = new Vector2(z, z);
        cam.Position = new Vector2(worldW / 2, worldH / 2 - 20 / z);
    }

    string riverSeason;
    readonly System.Collections.Generic.Dictionary<string, ImageTexture> riverTex = new();
    /// <summary>1.4.7: frozen rivers in cold winters, muddy in spring thaw and autumn rains (built once per season, then cached).</summary>
    void SetSeasonRivers(string season)
    {
        riverSeason = season;
        if (!riverTex.TryGetValue(season ?? "", out var tex)) { var img = MapImages.SeasonRivers(geo, season); tex = img != null ? ToTexture(img) : null; riverTex[season ?? ""] = tex; }
        var mat = (ShaderMaterial)overlay.Material;
        mat.SetShaderParameter("has_srv", tex != null);
        if (tex != null) mat.SetShaderParameter("srv", tex);
    }

    static ImageTexture ToTexture(MapImages.Rgba img) =>
        ImageTexture.CreateFromImage(Image.CreateFromData(img.W, img.H, false, Image.Format.Rgba8, img.Px));

    public int SelectedArmy { get => armies.SelectedArmy; set { armies.SelectedArmy = value; armies.QueueRedraw(); } }

    public void Show(DayView v)
    {
        if (last == null || v.Armies != last.Armies || v.Marks != last.Marks || v.Trade != last.Trade) armies.Show(v);
        last = v;
        labels.Show(v.Labels);
        if (v.Season != riverSeason) SetSeasonRivers(v.Season);
        if (v.MapPal == null || (v.MapPal == paintedPal && Selected == paintedSel && hover == paintedHover)) return;
        paintedPal = v.MapPal; paintedSel = Selected; paintedHover = hover;
        int n = v.MapPal.Length / (4 * MapModes.Rows);
        var px = (byte[])v.MapPal.Clone();
        void Hl(int p, int r, int g, int b, double a) { if (p < 0 || p >= n) return; int k = (3 * n + p) * 4; px[k] = (byte)r; px[k + 1] = (byte)g; px[k + 2] = (byte)b; px[k + 3] = (byte)Math.Round(a * 255); }
        if (Selected >= 0) Hl(Selected, 255, 233, 160, 0.45);
        if (hover >= 0 && hover != Selected) Hl(hover, 255, 255, 255, 0.18);
        var img = Image.CreateFromData(n, MapModes.Rows, false, Image.Format.Rgba8, px);
        if (palTex == null || palTex.GetWidth() != n) { palTex = ImageTexture.CreateFromImage(img); ((ShaderMaterial)overlay.Material).SetShaderParameter("pal", palTex); }
        else palTex.Update(img);
    }

    /// <summary>Province under a screen position, or -1 (water / outside the map).</summary>
    public int ProvinceAt(Vector2 world)
    {
        int x = (int)Mathf.Floor(world.X / PX), y = (int)Mathf.Floor(world.Y / PX);
        if (x < 0 || y < 0 || x >= cellsW || y >= cellsH) return -1;
        return (int)geo.map.owner[y * cellsW + x];
    }

    public override void _Process(double delta) { armies.QueueRedraw(); labels.QueueRedraw(); }   // follows camera moves exactly

    public override void _UnhandledInput(InputEvent e)
    {
        if (e is InputEventMouseButton mb)
        {
            if (mb.ButtonIndex is MouseButton.WheelUp or MouseButton.WheelDown && mb.Pressed)
            {
                var before = GetGlobalMousePosition();
                float f = mb.ButtonIndex == MouseButton.WheelUp ? 1.15f : 1 / 1.15f;
                cam.Zoom = (cam.Zoom * f).Clamp(new Vector2(0.05f, 0.05f), new Vector2(8, 8));
                cam.Position += before - GetGlobalMousePosition();
                armies.QueueRedraw();
            }
            else if (mb.ButtonIndex is MouseButton.Right or MouseButton.Middle)
            {
                dragging = mb.Pressed; dragFrom = mb.Position;
                if (mb.ButtonIndex == MouseButton.Right)
                {
                    if (mb.Pressed) rpressAt = mb.Position;
                    else if (mb.Position.DistanceTo(rpressAt) < 5) RightClicked?.Invoke(ProvinceAt(GetGlobalMousePosition()), armies.ArmyAt(mb.Position), mb.Position);
                }
            }
            else if (mb.ButtonIndex == MouseButton.Left)
            {
                if (mb.Pressed && mb.DoubleClick && armies.ArmyAt(mb.Position) is not (int and >= 0) && armies.FleetAt(mb.Position) is not (int and >= 0))
                { int dp = ProvinceAt(GetGlobalMousePosition()); if (dp >= 0) ProvinceDoubleClicked?.Invoke(dp); return; }
                if (mb.Pressed) pressAt = mb.Position;
                else if (mb.Position.DistanceTo(pressAt) < 5 && armies.ArmyAt(mb.Position) is int aid && aid >= 0) ArmyClicked?.Invoke(aid);
                else if (mb.Position.DistanceTo(pressAt) < 5 && armies.FleetAt(mb.Position) is int fid && fid >= 0) FleetClicked?.Invoke(fid);
                else if (mb.Position.DistanceTo(pressAt) < 5)
                {
                    Selected = ProvinceAt(GetGlobalMousePosition());
                    if (last != null) Show(last);
                    ProvinceClicked?.Invoke(Selected);
                }
            }
        }
        else if (e is InputEventMouseMotion mm)
        {
            if (dragging) { cam.Position -= (mm.Position - dragFrom) / cam.Zoom; dragFrom = mm.Position; armies.QueueRedraw(); }
            int h = ProvinceAt(GetGlobalMousePosition());
            if (h != hover) { hover = h; if (last != null) Show(last); }
        }
    }
}
