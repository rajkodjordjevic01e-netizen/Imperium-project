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
    public event System.Action<int> ArmyClicked;
    /// <summary>Right click without dragging: province under the cursor (-1 none), army banner under it (-1 none), screen position.</summary>
    public event System.Action<int, int, Vector2> RightClicked;
    ArmyLayer armies;
    Vector2 rpressAt;
    World geo;
    Sprite2D terrain, overlay;
    ImageTexture palTex;
    Camera2D cam;
    DayView last;
    long paintedSig = long.MinValue; int paintedSel = -2, paintedHover = -2;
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
        armies = new ArmyLayer { ToScreen = c => GetViewport().GetCanvasTransform() * (c * PX), Zoom = () => cam.Zoom.X };
        layer.AddChild(armies);
        Fit();
    }

    /// <summary>Centre the camera on a province (1.4.7 map.centerOn).</summary>
    public void CenterOn(int pid)
    {
        if (pid < 0 || pid >= geo.provinces.Count) return;
        var p = geo.provinces[pid];
        cam.Position = new Vector2((float)(p.cx + 0.5) * PX, (float)(p.cy + 0.5) * PX);
        var z = Mathf.Max(cam.Zoom.X, 0.35f); cam.Zoom = new Vector2(z, z);
    }

    void Fit()
    {
        var vp = GetViewportRect().Size;
        float worldW = cellsW * PX, worldH = cellsH * PX;
        float z = Mathf.Min(vp.X / worldW, (vp.Y - 40) / worldH) * 0.98f;
        cam.Zoom = new Vector2(z, z);
        cam.Position = new Vector2(worldW / 2, worldH / 2 - 20 / z);
    }

    static ImageTexture ToTexture(MapImages.Rgba img) =>
        ImageTexture.CreateFromImage(Image.CreateFromData(img.W, img.H, false, Image.Format.Rgba8, img.Px));

    public int SelectedArmy { get => armies.SelectedArmy; set { armies.SelectedArmy = value; armies.QueueRedraw(); } }

    public void Show(DayView v)
    {
        if (last == null || v.Armies != last.Armies) armies.Show(v.Armies);
        last = v;
        if (v.OwnerSig == paintedSig && Selected == paintedSel && hover == paintedHover) return;
        paintedSig = v.OwnerSig; paintedSel = Selected; paintedHover = hover;
        var pal = MapImages.PoliticalPalette(geo, v, Selected, hover);
        var img = Image.CreateFromData(pal.W, pal.H, false, Image.Format.Rgba8, pal.Px);
        if (palTex == null) { palTex = ImageTexture.CreateFromImage(img); ((ShaderMaterial)overlay.Material).SetShaderParameter("pal", palTex); }
        else palTex.Update(img);
    }

    /// <summary>Province under a screen position, or -1 (water / outside the map).</summary>
    public int ProvinceAt(Vector2 world)
    {
        int x = (int)Mathf.Floor(world.X / PX), y = (int)Mathf.Floor(world.Y / PX);
        if (x < 0 || y < 0 || x >= cellsW || y >= cellsH) return -1;
        return (int)geo.map.owner[y * cellsW + x];
    }

    public override void _Process(double delta) => armies.QueueRedraw();   // follows camera moves exactly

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
                if (mb.Pressed) pressAt = mb.Position;
                else if (mb.Position.DistanceTo(pressAt) < 5 && armies.ArmyAt(mb.Position) is int aid && aid >= 0) ArmyClicked?.Invoke(aid);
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
