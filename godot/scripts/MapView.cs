using Godot;
using Imperium.Client;
using Imperium.Sim;

namespace Imperium.Game;

/// <summary>World map: baked terrain sprite + political overlay sprite (rebuilt only when ownership changes), camera
/// with mouse-wheel zoom toward the cursor and drag to pan (right or middle button), like 1.4.7.</summary>
public partial class MapView : Node2D
{
    World geo;
    Sprite2D terrain, overlay;
    Camera2D cam;
    long overlaySig = long.MinValue;
    bool dragging; Vector2 dragFrom;
    int cellsW, cellsH;
    const float PX = 8f; // world units per map cell

    public void Init(World w)
    {
        geo = w; cellsW = (int)w.map.w; cellsH = (int)w.map.h;
        var t = MapImages.BakeTerrain(w);
        terrain = new Sprite2D { Texture = ToTexture(t), Centered = false, Scale = new Vector2(PX / MapImages.CS, PX / MapImages.CS), TextureFilter = TextureFilterEnum.Linear };
        overlay = new Sprite2D { Centered = false, Scale = new Vector2(PX / MapImages.R, PX / MapImages.R), TextureFilter = TextureFilterEnum.Linear };
        AddChild(terrain); AddChild(overlay);
        cam = new Camera2D(); AddChild(cam); cam.MakeCurrent();
        Fit();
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

    public void Show(DayView v)
    {
        if (v.OwnerSig == overlaySig) return;
        overlaySig = v.OwnerSig;
        var o = MapImages.Political(geo, v);
        if (overlay.Texture is ImageTexture it && it.GetWidth() == o.W) it.Update(Image.CreateFromData(o.W, o.H, false, Image.Format.Rgba8, o.Px));
        else overlay.Texture = ToTexture(o);
    }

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
            }
            else if (mb.ButtonIndex is MouseButton.Right or MouseButton.Middle) { dragging = mb.Pressed; dragFrom = mb.Position; }
        }
        else if (e is InputEventMouseMotion mm && dragging)
        {
            cam.Position -= (mm.Position - dragFrom) / cam.Zoom;
            dragFrom = mm.Position;
        }
    }
}
