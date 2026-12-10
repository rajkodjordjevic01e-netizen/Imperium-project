using System.Globalization;
using System.Text;

namespace Imperium.Client;

/// <summary>A small stand-in for the browser's 2D canvas that writes SVG, so 1.4.7 canvas drawings (the settlement scene)
/// port line by line and are rasterised by the engine's SVG loader. Supports the calls those drawings use: paths with
/// moveTo/lineTo/quadraticCurveTo/arc/ellipse/closePath, fill/stroke (the path stays for a following stroke, as in a
/// canvas), fillRect/strokeRect, line width/cap/dash, rgba colours, linear and radial gradients.</summary>
public sealed class SvgCanvas
{
    public readonly double W, H;
    readonly StringBuilder body = new(), defs = new();
    readonly StringBuilder path = new();
    bool hasPoint; int gradN;
    public string fillStyle = "#000", strokeStyle = "#000", lineCap = "butt";
    public double lineWidth = 1;
    double[] dash;

    public SvgCanvas(double w, double h) { W = w; H = h; }

    static string N(double v) => Math.Round(v, 2).ToString(CultureInfo.InvariantCulture);

    /// <summary>Paint attributes for a canvas colour: #rgb, #rrggbb, #rrggbbaa, rgb(), rgba(), or a gradient id url(#..).</summary>
    static string Paint(string attr, string c)
    {
        if (c.StartsWith("url(")) return $"{attr}=\"{c}\"";
        var (hex, a) = Parse(c);
        return a >= 0.999 ? $"{attr}=\"{hex}\"" : $"{attr}=\"{hex}\" {attr}-opacity=\"{N(a)}\"";
    }
    public static (string hex, double a) Parse(string c)
    {
        c = c.Trim();
        if (c.StartsWith("#"))
        {
            var h = c.Substring(1);
            if (h.Length == 3) h = string.Concat(h.Select(ch => $"{ch}{ch}"));
            if (h.Length == 8) return ("#" + h.Substring(0, 6), Convert.ToInt32(h.Substring(6, 2), 16) / 255.0);
            return ("#" + h, 1);
        }
        if (c.StartsWith("rgb"))
        {
            var inner = c.Substring(c.IndexOf('(') + 1).TrimEnd(')').Split(',');
            int R(int i) => (int)Math.Round(Math.Clamp(double.Parse(inner[i], CultureInfo.InvariantCulture), 0, 255));
            double a = inner.Length > 3 ? double.Parse(inner[3], CultureInfo.InvariantCulture) : 1;
            return ($"#{R(0):x2}{R(1):x2}{R(2):x2}", Math.Clamp(a, 0, 1));
        }
        return (c, 1);
    }

    public void setLineDash(double[] d) => dash = d.Length > 0 ? d : null;
    public void beginPath() { path.Clear(); hasPoint = false; }
    public void moveTo(double x, double y) { path.Append($"M{N(x)} {N(y)} "); hasPoint = true; }
    public void lineTo(double x, double y) { path.Append(hasPoint ? $"L{N(x)} {N(y)} " : $"M{N(x)} {N(y)} "); hasPoint = true; }
    public void quadraticCurveTo(double cx, double cy, double x, double y) { path.Append($"Q{N(cx)} {N(cy)} {N(x)} {N(y)} "); hasPoint = true; }
    public void closePath() => path.Append("Z ");

    /// <summary>canvas arc (clockwise unless anticlockwise): a line joins the current point to the arc's start.</summary>
    public void arc(double cx, double cy, double r, double a0, double a1, bool anticlockwise = false) => ellipse(cx, cy, r, r, 0, a0, a1, anticlockwise);
    public void ellipse(double cx, double cy, double rx, double ry, double rot, double a0, double a1, bool anticlockwise = false)
    {
        double span = anticlockwise ? a0 - a1 : a1 - a0;
        if (span >= Math.PI * 2 - 1e-9) { a1 = a0 + Math.PI * 2 * (anticlockwise ? -1 : 1); span = Math.PI * 2; }
        else { span = ((span % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); a1 = anticlockwise ? a0 - span : a0 + span; }
        (double x, double y) P(double a)
        {
            double ex = rx * Math.Cos(a), ey = ry * Math.Sin(a), c = Math.Cos(rot), s = Math.Sin(rot);
            return (cx + ex * c - ey * s, cy + ex * s + ey * c);
        }
        var st = P(a0);
        if (hasPoint) lineTo(st.x, st.y); else moveTo(st.x, st.y);
        int sweep = anticlockwise ? 0 : 1; double rotDeg = rot * 180 / Math.PI;
        // split into pieces under 180 degrees so each arc command is unambiguous
        int pieces = Math.Max(1, (int)Math.Ceiling(span / (Math.PI * 0.9)));
        for (int i = 1; i <= pieces; i++)
        {
            double a = a0 + (a1 - a0) * i / pieces; var e = P(a);
            path.Append($"A{N(rx)} {N(ry)} {N(rotDeg)} 0 {sweep} {N(e.x)} {N(e.y)} ");
        }
    }

    string Dash() => dash != null ? $" stroke-dasharray=\"{string.Join(" ", dash.Select(N))}\"" : "";
    public void fill() { if (path.Length > 0) body.Append($"<path d=\"{path.ToString().Trim()}\" {Paint("fill", fillStyle)}/>"); }
    public void stroke() { if (path.Length > 0) body.Append($"<path d=\"{path.ToString().Trim()}\" fill=\"none\" {Paint("stroke", strokeStyle)} stroke-width=\"{N(lineWidth)}\" stroke-linecap=\"{lineCap}\" stroke-linejoin=\"round\"{Dash()}/>"); }
    public void fillRect(double x, double y, double w, double h) => body.Append($"<rect x=\"{N(x)}\" y=\"{N(y)}\" width=\"{N(w)}\" height=\"{N(h)}\" {Paint("fill", fillStyle)}/>");
    public void strokeRect(double x, double y, double w, double h) => body.Append($"<rect x=\"{N(x)}\" y=\"{N(y)}\" width=\"{N(w)}\" height=\"{N(h)}\" fill=\"none\" {Paint("stroke", strokeStyle)} stroke-width=\"{N(lineWidth)}\"{Dash()}/>");

    /// <summary>A gradient usable as fillStyle; stops are (offset, colour).</summary>
    public string LinearGradient(double x0, double y0, double x1, double y1, params (double o, string c)[] stops)
    {
        string id = "g" + gradN++;
        defs.Append($"<linearGradient id=\"{id}\" gradientUnits=\"userSpaceOnUse\" x1=\"{N(x0)}\" y1=\"{N(y0)}\" x2=\"{N(x1)}\" y2=\"{N(y1)}\">").Append(Stops(stops)).Append("</linearGradient>");
        return $"url(#{id})";
    }
    /// <summary>canvas createRadialGradient(x, y, r0, x, y, r1) with one centre.</summary>
    public string RadialGradient(double cx, double cy, double r0, double r1, params (double o, string c)[] stops)
    {
        string id = "g" + gradN++; double k = r1 > 0 ? r0 / r1 : 0;
        defs.Append($"<radialGradient id=\"{id}\" gradientUnits=\"userSpaceOnUse\" cx=\"{N(cx)}\" cy=\"{N(cy)}\" r=\"{N(r1)}\">")
            .Append(Stops(stops.Select(s => (k + (1 - k) * s.o, s.c)).ToArray())).Append("</radialGradient>");
        return $"url(#{id})";
    }
    static string Stops((double o, string c)[] stops)
    {
        var sb = new StringBuilder();
        foreach (var (o, c) in stops) { var (hex, a) = Parse(c); sb.Append($"<stop offset=\"{N(o)}\" stop-color=\"{hex}\" stop-opacity=\"{N(a)}\"/>"); }
        return sb.ToString();
    }

    public string ToSvg() => $"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {N(W)} {N(H)}\" width=\"{N(W)}\" height=\"{N(H)}\"><defs>{defs}</defs>{body}</svg>";
}
