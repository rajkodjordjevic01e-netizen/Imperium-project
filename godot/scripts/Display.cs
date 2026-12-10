using System;
using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>2.0.2 display: window mode (windowed / fullscreen / windowed fullscreen) and interface scale. The interface
/// is laid out for at least 1600 x 900 logical pixels and scaled to fit the window: larger screens get a larger
/// interface, smaller ones a smaller one, and wide screens get extra width (more map). Prefs.uiScale multiplies on top.</summary>
public static class Display
{
    public const float BaseW = 1600, BaseH = 900;
    static Window win; static Prefs prefs; static bool hooked;

    public static void Init(Window w, Prefs p)
    {
        win = w; prefs = p;
        win.ContentScaleMode = Window.ContentScaleModeEnum.CanvasItems;
        win.ContentScaleAspect = Window.ContentScaleAspectEnum.Expand;
        win.ContentScaleFactor = 1;
        if (!hooked) { win.SizeChanged += Rescale; hooked = true; }
        Apply(p);
    }

    /// <summary>Cloud screenshots: keep the old fixed 1600 x 900 layout unless IMPERIUM_DISPLAY is set.</summary>
    public static void InitShot(Window w) { w.ContentScaleMode = Window.ContentScaleModeEnum.Disabled; }

    public static void Apply(Prefs p)
    {
        prefs = p ?? prefs; if (win == null || prefs == null) return;
        var mode = prefs.displayMode switch
        {
            "windowed" => DisplayServer.WindowMode.Windowed,
            "fullscreen" => DisplayServer.WindowMode.ExclusiveFullscreen,
            _ => DisplayServer.WindowMode.Fullscreen,   // Godot's Fullscreen is borderless (windowed fullscreen)
        };
        if (DisplayServer.WindowGetMode() != mode)
        {
            DisplayServer.WindowSetMode(mode);
            if (mode == DisplayServer.WindowMode.Windowed)
            {   // a sensible window: 80% of the screen, centred
                var scr = DisplayServer.ScreenGetUsableRect(DisplayServer.WindowGetCurrentScreen());
                var size = new Vector2I((int)(scr.Size.X * 0.8f), (int)(scr.Size.Y * 0.8f));
                DisplayServer.WindowSetSize(size); DisplayServer.WindowSetPosition(scr.Position + (scr.Size - size) / 2);
            }
        }
        Rescale();
    }

    /// <summary>Logical size = window / scale, where scale fits 1600 x 900 into the window, times the player's scale.</summary>
    static void Rescale()
    {
        if (win == null) return;
        var px = win.Size; if (px.X <= 0 || px.Y <= 0) return;
        float fit = Math.Min(px.X / BaseW, px.Y / BaseH);
        float s = Math.Max(0.3f, fit * (float)Math.Clamp(prefs?.uiScale ?? 1, 0.5, 2));
        win.ContentScaleSize = new Vector2I(Math.Max(1, (int)Math.Round(px.X / s)), Math.Max(1, (int)Math.Round(px.Y / s)));
    }
}
