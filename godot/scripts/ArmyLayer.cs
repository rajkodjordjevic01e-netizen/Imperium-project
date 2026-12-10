using System;
using System.Collections.Generic;
using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>Army banners (1.4.7 map.js banner): drawn in screen space on top of the map so they keep their size at
/// any zoom; owner-coloured box with the troop count, gold rim for the player's, a pale rim for the selected one,
/// dashed route for the player's marching armies, crossed swords for a siege. Keeps hit circles for clicks.</summary>
public partial class ArmyLayer : Node2D
{
    public Func<Vector2, Vector2> ToScreen;   // map cells -> screen
    public Func<float> Zoom;
    public int SelectedArmy = -1;
    ArmyMark[] marks = Array.Empty<ArmyMark>();
    readonly List<(Vector2 at, float r, int id)> hits = new();

    public void Show(ArmyMark[] m) { marks = m; QueueRedraw(); }

    public int ArmyAt(Vector2 screen)
    {
        for (int i = hits.Count - 1; i >= 0; i--) if (hits[i].at.DistanceTo(screen) < hits[i].r) return hits[i].id;
        return -1;
    }

    public override void _Draw()
    {
        hits.Clear();
        if (ToScreen == null) return;
        float sc = Mathf.Clamp(Zoom() * 8 / 7f, 0.85f, 1.3f);
        var font = ThemeDB.FallbackFont;
        foreach (var a in marks)
        {
            var at = ToScreen(new Vector2(a.X, a.Y));
            at += new Vector2((a.Slot - (a.Slots - 1) / 2f) * 16 * sc, -14 * sc);
            if (a.Route != null)
            {
                var prev = at + new Vector2(0, 8);
                for (int k = 0; k + 1 < a.Route.Length; k += 2)
                {
                    var q = ToScreen(new Vector2(a.Route[k], a.Route[k + 1]));
                    DrawDashedLine(prev, q, new Color(1, 0.94f, 0.7f, 0.8f), 1.5f, 4);
                    prev = q;
                }
            }
            string label = a.Count >= 1000 ? (a.Count / 1000.0).ToString(a.Count >= 10000 ? "F0" : "F1", System.Globalization.CultureInfo.InvariantCulture) + "k" : a.Count.ToString();
            float h = 13 * sc, w = Math.Max(18, label.Length * 6 + 8) * sc;
            var col = new Color(((a.Rgb >> 16) & 255) / 255f, ((a.Rgb >> 8) & 255) / 255f, (a.Rgb & 255) / 255f);
            bool sel = a.Id == SelectedArmy;
            var rim = sel ? new Color("#fff2b0") : a.Mine ? new Color("#ffd860") : new Color("#1a120a");
            var rect = new Rect2(at.X - w / 2, at.Y - h / 2, w, h);
            DrawRect(rect, col);
            DrawRect(rect, rim, false, sel ? 2.5f : 1.4f);
            DrawLine(new Vector2(at.X - w / 2, at.Y - h / 2), new Vector2(at.X - w / 2, at.Y + h / 2 + 7 * sc), rim, sel ? 2.5f : 1.4f);
            if (a.Siege) Swords(at + new Vector2(w / 2 + 6, 0), 4);
            int fs = (int)Math.Round(10 * sc);
            var size = font.GetStringSize(label, HorizontalAlignment.Left, -1, fs);
            var pos = new Vector2(at.X - size.X / 2, at.Y + fs * 0.36f);
            DrawStringOutline(font, pos, label, HorizontalAlignment.Left, -1, fs, 3, new Color(0, 0, 0, 0.6f));
            DrawString(font, pos, label, HorizontalAlignment.Left, -1, fs, Colors.White);
            hits.Add((at, Math.Max(10 * sc, w / 2 + 2), a.Id));
        }
    }

    void Swords(Vector2 c, float r)
    {
        var col = new Color("#f2e6c8");
        DrawLine(c + new Vector2(-r, -r), c + new Vector2(r, r), col, 1.6f);
        DrawLine(c + new Vector2(r, -r), c + new Vector2(-r, r), col, 1.6f);
    }
}
