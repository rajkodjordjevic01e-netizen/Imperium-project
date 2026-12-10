using System;
using Godot;
using Imperium.Client;
using Imperium.Sim;

namespace Imperium.Game;

/// <summary>Map text (1.4.7 map.js drawLabels), drawn in screen space: realm names in Political and Diplomacy modes
/// while zoomed out (size from the realm's area), province names once zoomed in to 9+ pixels per cell.</summary>
public partial class LabelLayer : Node2D
{
    public Func<Vector2, Vector2> ToScreen;
    public Func<float> CellPx;   // screen pixels per map cell
    public World Geo;            // static geometry: province centres and names
    public string Mode = "political";
    RealmLabel[] labels = Array.Empty<RealmLabel>();
    static readonly Color Ink = new(20 / 255f, 14 / 255f, 8 / 255f, 0.75f), Pale = new(0xf3 / 255f, 0xea / 255f, 0xd6 / 255f), Gold = new(1, 0xe7 / 255f, 0xa0 / 255f);
    Font serif;

    public void Show(RealmLabel[] l) { if (!ReferenceEquals(l, labels)) { labels = l; QueueRedraw(); } }

    Font Serif()
    {
        if (serif != null) return serif;
        var f = new SystemFont { FontNames = new[] { "Georgia", "Times New Roman", "DejaVu Serif", "Liberation Serif", "serif" } };
        return serif = f;
    }

    public override void _Draw()
    {
        if (ToScreen == null) return;
        float s = CellPx();
        var vp = GetViewportRect().Size;
        var font = Serif();
        if (s < 9 && (Mode == "political" || Mode == "diplomatic"))
            foreach (var L in labels)
            {
                float fs = Mathf.Clamp(L.Size * s * 0.16f, 9, 26);
                if (fs < 9.5f && L.Provinces < 3) continue;
                var at = ToScreen(new Vector2(L.X, L.Y));
                if (at.X < -200 || at.Y < -40 || at.X > vp.X + 200 || at.Y > vp.Y + 40) continue;
                Text(font, L.Name, at, (int)fs, L.Mine ? Gold : Pale, 3);
            }
        if (s >= 9 && Geo != null)
            foreach (var p in Geo.provinces)
            {
                var at = ToScreen(new Vector2((float)p.cx + 0.5f, (float)p.cy + 0.5f));
                if (at.X < -50 || at.Y < -20 || at.X > vp.X + 50 || at.Y > vp.Y + 20) continue;
                Text(font, p.name, at + new Vector2(0, 14), 11, Pale, 3);
            }
    }

    void Text(Font f, string t, Vector2 centre, int size, Color c, int outline)
    {
        var sz = f.GetStringSize(t, HorizontalAlignment.Left, -1, size);
        var pos = centre + new Vector2(-sz.X / 2, f.GetAscent(size) - sz.Y / 2);
        DrawStringOutline(f, pos, t, HorizontalAlignment.Left, -1, size, outline, Ink);
        DrawString(f, pos, t, HorizontalAlignment.Left, -1, size, c);
    }
}
