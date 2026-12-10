using System;
using System.Linq;
using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>Small line chart (1.4.7 charts.js lineChart): axis labels at the ends, one line.</summary>
public partial class ChartCtl : Control
{
    readonly UNode n;
    readonly bool spark;
    public ChartCtl(UNode n) { this.n = n; spark = n.Has("spark"); CustomMinimumSize = spark ? new Vector2(160, 36) : new Vector2(360, 140); if (!spark) SizeFlagsHorizontal = SizeFlags.ExpandFill; }

    public override void _Draw()
    {
        var pts = n.Points; if (pts == null || pts.Count < 2) return;
        var font = ThemeDB.FallbackFont; int fs = UiTheme.Small;
        double x0 = pts.Min(p => p.x), x1 = pts.Max(p => p.x), y0 = Math.Min(0, pts.Min(p => p.y)), y1 = Math.Max(pts.Max(p => p.y), y0 + 1);
        if (spark) { y0 = pts.Min(p => p.y); y1 = Math.Max(pts.Max(p => p.y), y0 + 1e-6); }
        float L = spark ? 2 : 40, R = Size.X - (spark ? 2 : 8), T = spark ? 3 : 8, B = Size.Y - (spark ? 3 : 20);
        Vector2 P((double x, double y) p) => new((float)(L + (p.x - x0) / Math.Max(1e-9, x1 - x0) * (R - L)), (float)(B - (p.y - y0) / (y1 - y0) * (B - T)));
        if (spark) { DrawPolyline(pts.Select(P).ToArray(), new Color(n.Color ?? "#d4a94a"), 1.5f, true); return; }
        DrawLine(new Vector2(L, B), new Vector2(R, B), UiTheme.Edge, 1);
        DrawLine(new Vector2(L, T), new Vector2(L, B), UiTheme.Edge, 1);
        DrawString(font, new Vector2(2, T + fs), Imperium.Core.Util.fmtNum(y1), HorizontalAlignment.Left, -1, fs, UiTheme.Muted);
        DrawString(font, new Vector2(2, B), Imperium.Core.Util.fmtNum(y0), HorizontalAlignment.Left, -1, fs, UiTheme.Muted);
        DrawString(font, new Vector2(L, Size.Y - 4), "year " + Imperium.Core.Js.Str(x0), HorizontalAlignment.Left, -1, fs, UiTheme.Muted);
        DrawString(font, new Vector2(R - 80, Size.Y - 4), "year " + Imperium.Core.Js.Str(x1), HorizontalAlignment.Right, 80, fs, UiTheme.Muted);
        var line = pts.Select(P).ToArray();
        DrawPolyline(line, new Color(n.Color ?? "#d4a94a"), 2, true);
    }
}
