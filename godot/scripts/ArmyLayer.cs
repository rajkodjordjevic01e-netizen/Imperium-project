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
    public Func<string> Mode = () => "political";
    public int SelectedFleet = -1;
    ArmyMark[] marks = Array.Empty<ArmyMark>();
    ProvMark[] pmarks = Array.Empty<ProvMark>();
    FleetMark[] fleets = Array.Empty<FleetMark>();
    readonly List<(Vector2 at, float r, int id)> hits = new();
    readonly List<(Vector2 at, float r, int id)> fhits = new();
    Font emoji;

    float[] trade;
    public void Show(DayView v) { marks = v.Armies; pmarks = v.Marks; fleets = v.Fleets; trade = v.Trade; QueueRedraw(); }

    public int FleetAt(Vector2 screen)
    {
        for (int i = fhits.Count - 1; i >= 0; i--) if (fhits[i].at.DistanceTo(screen) < fhits[i].r) return fhits[i].id;
        return -1;
    }

    public int ArmyAt(Vector2 screen)
    {
        for (int i = hits.Count - 1; i >= 0; i--) if (hits[i].at.DistanceTo(screen) < hits[i].r) return hits[i].id;
        return -1;
    }

    public override void _Draw()
    {
        hits.Clear(); fhits.Clear();
        if (ToScreen == null) return;
        float sc = Mathf.Clamp(Zoom() * 8 / 7f, 0.85f, 1.3f);
        var font = ThemeDB.FallbackFont;
        if (trade != null)   // 1.4.7: dashed gold lines between the capitals of trade partners (fainter when there are many)
        {
            float alpha = trade.Length / 4 > 60 ? 0.35f : 0.8f;
            for (int i = 0; i + 3 < trade.Length; i += 4)
                DrawDashedLine(ToScreen(new Vector2(trade[i], trade[i + 1])), ToScreen(new Vector2(trade[i + 2], trade[i + 3])), new Color(1, 220 / 255f, 120 / 255f, alpha), alpha < 0.5f ? 1f : 1.4f, 5);
        }
        DrawProvinceMarks(font);
        DrawFleets(font, sc);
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
            float h = 13 * sc, fw = a.Flag != null ? Mathf.Round(h * 1.4f) : 0, w = Math.Max(18, label.Length * 6 + 8) * sc + fw;
            var col = new Color(((a.Rgb >> 16) & 255) / 255f, ((a.Rgb >> 8) & 255) / 255f, (a.Rgb & 255) / 255f);
            bool sel = a.Id == SelectedArmy;
            var rim = sel ? new Color("#fff2b0") : a.Mine ? new Color("#ffd860") : new Color("#1a120a");
            var rect = new Rect2(at.X - w / 2, at.Y - h / 2, w, h);
            DrawRect(rect, col);
            if (a.Flag != null) DrawTextureRect(FlagTex(a.Flag), new Rect2(rect.Position, new Vector2(fw, h)), false);
            DrawRect(rect, rim, false, sel ? 2.5f : 1.4f);
            DrawLine(new Vector2(at.X - w / 2, at.Y - h / 2), new Vector2(at.X - w / 2, at.Y + h / 2 + 7 * sc), rim, sel ? 2.5f : 1.4f);
            if (a.Siege) Swords(at + new Vector2(w / 2 + 6, 0), 4);
            int fs = (int)Math.Round(10 * sc);
            var size = font.GetStringSize(label, HorizontalAlignment.Left, -1, fs);
            var pos = new Vector2(at.X + fw / 2 - size.X / 2, at.Y + fs * 0.36f);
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

    static Color Rgb(uint c) => new(((c >> 16) & 255) / 255f, ((c >> 8) & 255) / 255f, (c & 255) / 255f);
    static readonly Color Ink = new("#1a140c");

    void Outlined(Font f, Vector2 centre, string t, int size, Color fill, Color edge, int ol = 3)
    {
        var sz = f.GetStringSize(t, HorizontalAlignment.Left, -1, size);
        var pos = centre + new Vector2(-sz.X / 2, f.GetAscent(size) - sz.Y / 2);
        DrawStringOutline(f, pos, t, HorizontalAlignment.Left, -1, size, ol, edge);
        DrawString(f, pos, t, HorizontalAlignment.Left, -1, size, fill);
    }

    /// <summary>1.4.7 drawMarkers: capitals (crown, Great Power mark in Diplomacy mode), free cities, barbarian camps,
    /// strong forts, sieges, plague, holy sites, special resources, fortress levels in Military mode.</summary>
    void DrawProvinceMarks(Font font)
    {
        float cellPx = Zoom() * 8;
        float sc = Mathf.Clamp(cellPx / 7, 0.65f, 1.3f);
        var vp = GetViewportRect().Size; string mode = Mode();
        foreach (var m in pmarks)
        {
            var c = ToScreen(new Vector2(m.X, m.Y));
            if (c.X < -30 || c.Y < -30 || c.X > vp.X + 30 || c.Y > vp.Y + 30) continue;
            if (m.Kind is 1 or 2)
            {
                Crown(c + new Vector2(0, -2), 7 * sc, m.Kind == 2);
                if (m.Flag != null && cellPx >= 2.2f)
                {   // the realm's flag on a pole beside the crown
                    float fw = 15 * sc, fh = 10 * sc, px = c.X + 6 * sc, py = c.Y - 20 * sc;
                    DrawLine(new Vector2(px, c.Y + 2 * sc), new Vector2(px, py), new Color("#2a1d10"), 1.4f);
                    DrawTextureRect(FlagTex(m.Flag), new Rect2(px, py, fw, fh), false);
                }
                if (mode == "diplomatic" && m.GreatPower) Outlined(font, c + new Vector2(-16 * sc, -6 * sc), "♛", (int)(13 * sc), new Color("#f3d36b"), Ink);
            }
            else if (m.Kind == 3) { var r = new Rect2(c - new Vector2(4, 4) * sc, new Vector2(8, 8) * sc); DrawRect(r, new Color("#efe6d0")); DrawRect(r, new Color("#2a2016"), false, 1.2f); }
            else if (m.Kind == 4)
            {
                float r = 6 * sc; var pts = new[] { c + new Vector2(0, -r), c + new Vector2(r, r * 0.8f), c + new Vector2(-r, r * 0.8f) };
                DrawColoredPolygon(pts, new Color("#5a1a14")); DrawPolyline(new[] { pts[0], pts[1], pts[2], pts[0] }, new Color("#e8d8c0"), 1.2f);
            }
            else if (m.Kind == 5 && cellPx > 4.5f) DrawRect(new Rect2(c - new Vector2(3, 3), new Vector2(6, 6)), new Color(40 / 255f, 30 / 255f, 20 / 255f, 0.85f));
            if (m.Siege) { var q = c + new Vector2(8, -8) * sc; float r = 6 * sc; Cross(q, r, new Color("#ffdddd"), 2); Cross(q, r, new Color("#a01010"), 1); }
            if ((m.Disputed || m.HomeWater) && cellPx > 2.5f)
            {   // 2.0.5 waters: a blue wave for the player's home waters, red for disputed ones
                var q = ToScreen(new Vector2(m.AX, m.AY)); float r = 4 * sc;
                var col = m.Disputed ? new Color("#c0392b") : new Color("#3d7cc9");
                for (int k = 0; k < 2; k++)
                {
                    var y0 = q.Y + (k - 0.5f) * 3 * sc;
                    DrawPolyline(new[] { new Vector2(q.X - r, y0), new Vector2(q.X - r / 2, y0 - 1.5f * sc), new Vector2(q.X, y0), new Vector2(q.X + r / 2, y0 - 1.5f * sc), new Vector2(q.X + r, y0) }, col, 1.3f);
                }
            }
            if (m.Camp && cellPx > 3)
            {   // 2.0.4 army camp: a small tent
                var q = c + new Vector2(-10, 6) * sc; float r = 4.5f * sc;
                var pts = new[] { q + new Vector2(0, -r), q + new Vector2(r, r * 0.7f), q + new Vector2(-r, r * 0.7f) };
                DrawColoredPolygon(pts, new Color("#d8c08a")); DrawPolyline(new[] { pts[0], pts[1], pts[2], pts[0] }, new Color("#3a2a16"), 1.1f);
                DrawLine(q + new Vector2(0, -r), q + new Vector2(0, r * 0.7f), new Color("#3a2a16"), 1f);
            }
            if (m.Vault && cellPx > 3)
            {   // 2.2 federation vault: a gold chest
                var q = c + new Vector2(10, -7) * sc; float w = 5 * sc, h = 3.6f * sc;
                DrawRect(new Rect2(q.X - w, q.Y - h / 2, 2 * w, h), new Color("#7a4e22")); DrawRect(new Rect2(q.X - w, q.Y - h / 2, 2 * w, h), new Color("#3a2a16"), false, 1f);
                DrawRect(new Rect2(q.X - w, q.Y - h / 2 - 1.2f * sc, 2 * w, 1.4f * sc), new Color("#d4af37"));
                DrawRect(new Rect2(q.X - 0.8f * sc, q.Y - 0.6f * sc, 1.6f * sc, 1.6f * sc), new Color("#d4af37"));
            }
            if (m.Blockade)
            {   // 2.0.4 blockaded port: an anchor ring in navy blue
                var q = c + new Vector2(9, 7) * sc; float r = 4 * sc;
                DrawArc(q, r, 0, Mathf.Tau, 16, new Color("#e8f0ff"), 2.4f); DrawArc(q, r, 0, Mathf.Tau, 16, new Color("#1b3c78"), 1.2f);
                DrawLine(q + new Vector2(-r, -r), q + new Vector2(r, r), new Color("#1b3c78"), 1.2f);
            }
            if (m.Plague && cellPx > 4) DrawCircle(c + new Vector2(-9, -6) * sc, 3 * sc, new Color("#7fd04f"));
            if (m.Holy != 0 && (mode == "religion" || cellPx > 6)) Outlined(font, c + new Vector2(-10 * sc, 4 * sc), "✦", (int)(12 * sc), Rgb(m.Holy - 1), Ink);
            if (m.Special != null && (mode == "resource" || cellPx > 10)) DrawString(Emoji(), c + new Vector2(6 * sc, 8 * sc), m.Special, HorizontalAlignment.Left, -1, (int)(11 * sc));
            if (mode == "military" && cellPx > 4 && m.Fort > 0) Outlined(font, c + new Vector2(0, 12 * sc), "F" + m.Fort, (int)(10 * sc), Colors.White, Colors.Black);
        }
    }

    static readonly System.Collections.Generic.Dictionary<string, Texture2D> flagTex = new();
    /// <summary>Flag texture, drawn once at 45x30 and scaled (filtered) to banner and pole sizes.</summary>
    static Texture2D FlagTex(Imperium.Sim.Flag f)
    {
        var key = FlagArt.Key(f);
        if (!flagTex.TryGetValue(key, out var t)) flagTex[key] = t = UiView.Tex(FlagArt.Render(f, 45, 30));
        return t;
    }

    Font Emoji() => emoji ??= new SystemFont { FontNames = new[] { "Segoe UI Emoji", "Noto Color Emoji", "Apple Color Emoji" } };

    void Cross(Vector2 c, float r, Color col, float w)
    {
        DrawLine(c + new Vector2(-r, -r), c + new Vector2(r, r), col, w);
        DrawLine(c + new Vector2(r, -r), c + new Vector2(-r, r), col, w);
    }

    void Crown(Vector2 c, float r, bool mine)
    {
        float x = c.X, y = c.Y;
        var pts = new[] { new Vector2(x - r, y + r * 0.6f), new Vector2(x - r, y - r * 0.4f), new Vector2(x - r * 0.5f, y + r * 0.05f), new Vector2(x, y - r * 0.8f), new Vector2(x + r * 0.5f, y + r * 0.05f), new Vector2(x + r, y - r * 0.4f), new Vector2(x + r, y + r * 0.6f) };
        DrawColoredPolygon(pts, new Color(mine ? "#ffd860" : "#e9c96a"));
        var loop = new Vector2[pts.Length + 1]; pts.CopyTo(loop, 0); loop[^1] = pts[0];
        DrawPolyline(loop, new Color("#3a2a10"), 1.2f);
    }

    /// <summary>1.4.7 drawFleets / ship: hull, mast and a sail in the owner's colour, ship count, cargo dot, route.</summary>
    void DrawFleets(Font font, float sc)
    {
        foreach (var f in fleets)
        {
            var at = ToScreen(new Vector2(f.X, f.Y)) + new Vector2((f.Slot - (f.Slots - 1) / 2f) * 18 * sc, 0);
            if (f.Route != null)
            {
                var prev = at;
                for (int k = 0; k + 1 < f.Route.Length; k += 2) { var q = ToScreen(new Vector2(f.Route[k], f.Route[k + 1])); DrawDashedLine(prev, q, new Color(190 / 255f, 230 / 255f, 1, 0.85f), 1.5f, 3); prev = q; }
            }
            float r = 10 * sc; float x = at.X, y = at.Y;
            bool sel = f.Id == SelectedFleet;
            var edge = sel ? new Color("#fff2b0") : f.Mine ? new Color("#ffd860") : new Color("#1a120a"); float lw = sel ? 2.4f : 1.3f;
            var hull = new[] { new Vector2(x - r, y + r * 0.2f), new Vector2(x + r, y + r * 0.2f), new Vector2(x + r * 0.65f, y + r * 0.75f), new Vector2(x - r * 0.65f, y + r * 0.75f) };
            DrawColoredPolygon(hull, new Color("#6b4a2a")); DrawPolyline(new[] { hull[0], hull[1], hull[2], hull[3], hull[0] }, edge, lw);
            DrawLine(new Vector2(x, y + r * 0.2f), new Vector2(x, y - r * 1.1f), edge, lw);
            var sail = new System.Collections.Generic.List<Vector2> { new(x + 1, y - r) };
            for (int i = 1; i <= 8; i++) { float t = i / 8f; var a = new Vector2(x + 1, y - r); var cp = new Vector2(x + r * 0.9f, y - r * 0.45f); var b = new Vector2(x + 1, y + r * 0.05f); sail.Add((1 - t) * (1 - t) * a + 2 * (1 - t) * t * cp + t * t * b); }
            DrawColoredPolygon(sail.ToArray(), Rgb(f.Rgb)); sail.Add(sail[0]); DrawPolyline(sail.ToArray(), edge, lw);
            Outlined(font, new Vector2(x - r * 0.45f, y - r * 0.35f), f.Ships.ToString(), (int)(9 * sc), Colors.White, new Color(0, 0, 0, 0.65f));
            if (f.Cargo) DrawCircle(new Vector2(x + r * 0.9f, y + r * 0.5f), 2.5f * sc, new Color("#ffd860"));
            fhits.Add((at, 11 * sc, f.Id));
        }
    }
}
