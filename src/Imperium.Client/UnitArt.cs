using System.Text;
using System.Text.RegularExpressions;
using Imperium.Sim;

namespace Imperium.Client;

/// <summary>1.4.7 ui/unitart.js: original illustrated unit art (1.1, polished 1.4.2), flat stylised SVG figures drawn from
/// primitives so every unit type has its own silhouette; tunics take the owning realm's flag colours. Same markup as 1.4.7
/// except the rear-rank haze: 1.4.7 used an SVG flood filter, which the desktop SVG rasteriser lacks, so the rear figures'
/// own colours are mixed toward the sky by the same amount (the same picture: the flood was composited atop the figure).</summary>
public static class UnitArt
{
    const string SKIN = "#e0b48c", STEEL = "#b9c0c8", DARK = "#3a3028", WOOD = "#7a5230", LEATHER = "#6e4a2a", IRON = "#5b6168";
    const double LINE = 0.7;
    static string I(FormattableString f) => FormattableString.Invariant(f);
    static string F1(double v) => v.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture);
    static string Shadow(double x, double y, double rx) => I($"<ellipse cx=\"{x}\" cy=\"{y + 0.5}\" rx=\"{rx}\" ry=\"{F1(rx * 0.2)}\" fill=\"#1e1a12\" opacity=\".22\"/>");

    sealed class P { public string helmet = "none", armor = "none", weapon = "none", shield, legs; public P With(string w) => new() { helmet = helmet, armor = armor, weapon = w, shield = shield, legs = legs }; }
    sealed class H { public string coat, caparison; public bool barding; }
    sealed class A { public string kind, e, bg; public P p; public H h; public bool banner; }

    static string Helmet(string kind, double x, double y, string c2) => kind switch
    {
        "hood" => I($"<path d=\"M{x - 6} {y + 2} Q{x} {y - 10} {x + 6} {y + 2} L{x + 5} {y + 5} L{x - 5} {y + 5} Z\" fill=\"{LEATHER}\"/>"),
        "cap" => I($"<path d=\"M{x - 5.5} {y} Q{x} {y - 8} {x + 5.5} {y} Z\" fill=\"{IRON}\"/>"),
        "kettle" => I($"<path d=\"M{x - 5} {y} Q{x} {y - 8} {x + 5} {y} Z\" fill=\"{STEEL}\"/><rect x=\"{x - 8}\" y=\"{y - 0.5}\" width=\"16\" height=\"2\" rx=\"1\" fill=\"{STEEL}\"/>"),
        "nasal" => I($"<path d=\"M{x - 5.5} {y + 1} Q{x} {y - 9} {x + 5.5} {y + 1} Z\" fill=\"{STEEL}\"/><rect x=\"{x - 0.8}\" y=\"{y}\" width=\"1.6\" height=\"5\" fill=\"{STEEL}\"/>"),
        "great" => I($"<rect x=\"{x - 6}\" y=\"{y - 6}\" width=\"12\" height=\"13\" rx=\"2\" fill=\"{STEEL}\"/><rect x=\"{x - 4.5}\" y=\"{y - 1}\" width=\"9\" height=\"1.4\" fill=\"{DARK}\"/><path d=\"M{x} {y - 6} q4 -6 9 -4\" stroke=\"{c2}\" stroke-width=\"2.5\" fill=\"none\"/>"),
        "sallet" => I($"<path d=\"M{x - 6} {y + 3} Q{x - 6} {y - 8} {x + 2} {y - 7} Q{x + 7} {y - 6} {x + 9} {y + 2} Z\" fill=\"{STEEL}\"/><rect x=\"{x - 3}\" y=\"{y}\" width=\"7\" height=\"1.3\" fill=\"{DARK}\"/>"),
        "hat" => I($"<ellipse cx=\"{x}\" cy=\"{y - 1}\" rx=\"9\" ry=\"2.2\" fill=\"{DARK}\"/><path d=\"M{x - 5} {y - 1} Q{x} {y - 9} {x + 5} {y - 1} Z\" fill=\"{DARK}\"/><path d=\"M{x + 3} {y - 5} q6 -5 10 -2\" stroke=\"{c2}\" stroke-width=\"2.2\" fill=\"none\"/>"),
        _ => I($"<path d=\"M{x - 5} {y - 1} Q{x} {y - 6} {x + 5} {y - 1}\" fill=\"{DARK}\"/>"),
    };
    static string Weapon(string kind, double x, double y) => kind switch
    {
        "spear" => I($"<line x1=\"{x}\" y1=\"{y + 14}\" x2=\"{x}\" y2=\"{y - 34}\" stroke=\"{WOOD}\" stroke-width=\"1.8\"/><path d=\"M{x - 2.2} {y - 33} L{x} {y - 41} L{x + 2.2} {y - 33} Z\" fill=\"{STEEL}\"/>"),
        "pike" => I($"<line x1=\"{x}\" y1=\"{y + 14}\" x2=\"{x}\" y2=\"{y - 56}\" stroke=\"{WOOD}\" stroke-width=\"1.8\"/><path d=\"M{x - 1.8} {y - 55} L{x} {y - 63} L{x + 1.8} {y - 55} Z\" fill=\"{STEEL}\"/>"),
        "sword" => I($"<line x1=\"{x}\" y1=\"{y}\" x2=\"{x + 9}\" y2=\"{y - 20}\" stroke=\"{STEEL}\" stroke-width=\"2.4\"/><line x1=\"{x - 3}\" y1=\"{y - 1.5}\" x2=\"{x + 3}\" y2=\"{y + 1.5}\" stroke=\"{DARK}\" stroke-width=\"2\"/>"),
        "axe" => I($"<line x1=\"{x}\" y1=\"{y + 3}\" x2=\"{x + 3}\" y2=\"{y - 22}\" stroke=\"{WOOD}\" stroke-width=\"2.4\"/><path d=\"M{x + 2} {y - 21} Q{x + 11} {y - 24} {x + 10} {y - 13} L{x + 3} {y - 15} Z\" fill=\"{STEEL}\"/>"),
        "club" => I($"<path d=\"M{x} {y + 2} L{x + 6} {y - 18}\" stroke=\"{WOOD}\" stroke-width=\"3.5\" stroke-linecap=\"round\"/>"),
        "lance" => I($"<line x1=\"{x - 14}\" y1=\"{y + 6}\" x2=\"{x + 40}\" y2=\"{y - 10}\" stroke=\"{WOOD}\" stroke-width=\"2.6\"/><path d=\"M{x + 39} {y - 12} L{x + 47} {y - 12.5} L{x + 40} {y - 7} Z\" fill=\"{STEEL}\"/>"),
        "lance_up" => I($"<line x1=\"{x - 2}\" y1=\"{y + 10}\" x2=\"{x + 6}\" y2=\"{y - 46}\" stroke=\"{WOOD}\" stroke-width=\"2.2\"/><path d=\"M{x + 4.6} {y - 45} L{x + 7} {y - 53} L{x + 8.4} {y - 44.5} Z\" fill=\"{STEEL}\"/>"),
        "bow" => I($"<path d=\"M{x + 2} {y - 20} Q{x + 13} {y} {x + 2} {y + 18}\" stroke=\"{WOOD}\" stroke-width=\"2\" fill=\"none\"/><line x1=\"{x + 2}\" y1=\"{y - 20}\" x2=\"{x + 2}\" y2=\"{y + 18}\" stroke=\"#ddd\" stroke-width=\"0.6\"/><line x1=\"{x - 8}\" y1=\"{y}\" x2=\"{x + 9}\" y2=\"{y}\" stroke=\"{DARK}\" stroke-width=\"1\"/>"),
        "crossbow" => I($"<rect x=\"{x - 6}\" y=\"{y - 2}\" width=\"18\" height=\"3\" fill=\"{WOOD}\"/><path d=\"M{x + 10} {y - 9} Q{x + 14} {y} {x + 10} {y + 9}\" stroke=\"{IRON}\" stroke-width=\"2\" fill=\"none\"/>"),
        "gun" => I($"<rect x=\"{x - 8}\" y=\"{y - 2.5}\" width=\"10\" height=\"4\" fill=\"{WOOD}\"/><rect x=\"{x + 1}\" y=\"{y - 2}\" width=\"18\" height=\"2.6\" fill=\"{IRON}\"/><circle cx=\"{x + 20}\" cy=\"{y - 3}\" r=\"1.5\" fill=\"#f5d27a\" opacity=\".9\"/><path d=\"M{x + 20} {y - 1} q7 -4 4 -10 q6 2 6 9 q-2 5 -10 1 Z\" fill=\"#d8d2c4\" opacity=\".75\"/>"),
        "pistol" => I($"<path d=\"M{x} {y} l12 -3 l0 2.4 l-9 2.4 l-2 4 l-3 -1 Z\" fill=\"{IRON}\"/><path d=\"M{x + 13} {y - 3} q6 -4 5 -9 q5 3 4 8 q-3 4 -9 1 Z\" fill=\"#d8d2c4\" opacity=\".75\"/>"),
        _ => "",
    };
    static string Shield(string kind, double x, double y, string c1, string c2) => kind switch
    {
        "round" => I($"<circle cx=\"{x}\" cy=\"{y}\" r=\"7.5\" fill=\"{c1}\" stroke=\"{DARK}\" stroke-width=\"1\"/><circle cx=\"{x}\" cy=\"{y}\" r=\"2\" fill=\"{STEEL}\"/>"),
        "kite" => I($"<path d=\"M{x - 6} {y - 9} H{x + 6} V{y} Q{x + 6} {y + 8} {x} {y + 13} Q{x - 6} {y + 8} {x - 6} {y} Z\" fill=\"{c1}\" stroke=\"{DARK}\" stroke-width=\"1\"/><path d=\"M{x - 6} {y - 3} H{x + 6}\" stroke=\"{c2}\" stroke-width=\"3\"/>"),
        "heater" => I($"<path d=\"M{x - 6} {y - 7} H{x + 6} V{y} Q{x + 6} {y + 6} {x} {y + 9} Q{x - 6} {y + 6} {x - 6} {y} Z\" fill=\"{c1}\" stroke=\"{DARK}\" stroke-width=\"1\"/><rect x=\"{x - 1.5}\" y=\"{y - 7}\" width=\"3\" height=\"15\" fill=\"{c2}\"/>"),
        "pavise" => I($"<rect x=\"{x - 8}\" y=\"{y - 14}\" width=\"15\" height=\"30\" rx=\"2\" fill=\"{c1}\" stroke=\"{DARK}\" stroke-width=\"1\"/><rect x=\"{x - 2}\" y=\"{y - 14}\" width=\"3\" height=\"30\" fill=\"{c2}\"/>"),
        _ => "",
    };

    static string Person(double x, double y, P o, string c1, string c2)
    {
        string tunic = o.armor == "plate" ? STEEL : c1, legs = o.armor == "plate" ? STEEL : o.legs ?? DARK;
        var s = new StringBuilder();
        if (o.shield == "pavise") s.Append(Shield("pavise", x - 10, y - 18, c1, c2));
        s.Append(I($"<rect x=\"{x - 4}\" y=\"{y - 17}\" width=\"3.4\" height=\"17\" fill=\"{legs}\"/><rect x=\"{x + 0.6}\" y=\"{y - 17}\" width=\"3.4\" height=\"17\" fill=\"{legs}\"/>"));
        s.Append(I($"<path d=\"M{x - 6} {y - 34} L{x + 6} {y - 34} L{x + 7.5} {y - 15} L{x - 7.5} {y - 15} Z\" fill=\"{tunic}\" stroke=\"{DARK}\" stroke-width=\"{LINE}\"/>"));
        if (o.armor == "mail") s.Append(I($"<path d=\"M{x - 6} {y - 34} L{x + 6} {y - 34} L{x + 6.6} {y - 24} L{x - 6.6} {y - 24} Z\" fill=\"{STEEL}\" opacity=\".85\"/>"));
        if (o.armor == "plate") s.Append(I($"<path d=\"M{x - 5} {y - 32} L{x + 5} {y - 32} L{x + 6.5} {y - 22} L{x - 6.5} {y - 22} Z\" fill=\"{c1}\" opacity=\".9\"/>"));
        if (o.armor == "gambeson") s.Append(I($"<path d=\"M{x - 6} {y - 30} H{x + 6} M{x - 6.5} {y - 25} H{x + 6.5} M{x - 7} {y - 20} H{x + 7}\" stroke=\"{DARK}\" stroke-width=\".5\" opacity=\".6\"/>"));
        s.Append(I($"<rect x=\"{x - 6}\" y=\"{y - 17}\" width=\"12\" height=\"2\" fill=\"{LEATHER}\"/>"));
        s.Append(I($"<circle cx=\"{x}\" cy=\"{y - 39}\" r=\"5\" fill=\"{SKIN}\" stroke=\"{DARK}\" stroke-width=\"{LINE}\"/>"));
        s.Append(Helmet(o.helmet, x, y - 41, c2));
        double hx = x + 9, hy = y - 26;
        s.Append(I($"<path d=\"M{x + 5} {y - 32} L{hx} {hy}\" stroke=\"{tunic}\" stroke-width=\"3.4\" stroke-linecap=\"round\"/>"));
        s.Append(I($"<path d=\"M{x - 5} {y - 32} L{x - 9} {y - 24}\" stroke=\"{tunic}\" stroke-width=\"3.4\" stroke-linecap=\"round\"/>"));
        s.Append(Weapon(o.weapon, hx, hy));
        if (o.shield != null && o.shield != "pavise") s.Append(Shield(o.shield, x - 9, y - 24, c1, c2));
        return s.ToString();
    }

    static string Horse(double x, double y, H o, string c1, string c2)
    {
        string coat = o.coat ?? "#6b4a31"; var s = new StringBuilder();
        string Leg(double lx, double k) => I($"<path d=\"M{lx} {y - 16} L{lx + k} {y - 7} L{lx} {y}\" stroke=\"{coat}\" stroke-width=\"3.2\" fill=\"none\" stroke-linecap=\"round\"/>");
        s.Append(Leg(x - 13, -2)).Append(Leg(x - 8, 2)).Append(Leg(x + 9, -2)).Append(Leg(x + 14, 2));
        s.Append(I($"<ellipse cx=\"{x}\" cy=\"{y - 20}\" rx=\"18\" ry=\"8\" fill=\"{coat}\"/>"));
        s.Append(I($"<path d=\"M{x + 12} {y - 24} L{x + 20} {y - 38} L{x + 27} {y - 34} L{x + 22} {y - 20} Z\" fill=\"{coat}\"/>"));
        s.Append(I($"<path d=\"M{x + 19} {y - 39} L{x + 31} {y - 33} L{x + 29} {y - 30} L{x + 20} {y - 32} Z\" fill=\"{coat}\"/>"));
        s.Append(I($"<path d=\"M{x + 18} {y - 38} L{x + 14} {y - 26}\" stroke=\"{DARK}\" stroke-width=\"2.4\"/>"));
        s.Append(I($"<path d=\"M{x - 17} {y - 23} q-8 4 -6 14\" stroke=\"{DARK}\" stroke-width=\"2.6\" fill=\"none\"/>"));
        if (o.barding) s.Append(I($"<path d=\"M{x - 18} {y - 22} Q{x} {y - 30} {x + 18} {y - 22} L{x + 16} {y - 10} L{x - 16} {y - 10} Z\" fill=\"{o.caparison ?? c1}\" stroke=\"{DARK}\" stroke-width=\"{LINE}\"/><path d=\"M{x - 16} {y - 12} H{x + 16}\" stroke=\"{(o.caparison != null ? "#c9a54a" : c2)}\" stroke-width=\"2.2\"/>"));
        else s.Append(I($"<path d=\"M{x - 7} {y - 27} h12 l-1 8 h-10 Z\" fill=\"{c1}\"/>"));
        return s.ToString();
    }

    static string Rider(double x, double y, P o, string c1, string c2)
    {
        double sy = y - 26; string tunic = o.armor == "plate" ? STEEL : c1;
        var s = new StringBuilder(I($"<path d=\"M{x - 2} {sy} L{x + 2} {sy + 10}\" stroke=\"{(o.armor == "plate" ? STEEL : DARK)}\" stroke-width=\"3.4\"/>"));
        s.Append(I($"<path d=\"M{x - 5.5} {sy - 17} L{x + 5.5} {sy - 17} L{x + 6.5} {sy} L{x - 6.5} {sy} Z\" fill=\"{tunic}\" stroke=\"{DARK}\" stroke-width=\"{LINE}\"/>"));
        if (o.armor == "plate") s.Append(I($"<path d=\"M{x - 5} {sy - 15} H{x + 5} L{x + 6} {sy - 6} H{x - 6} Z\" fill=\"{c1}\"/>"));
        if (o.armor == "mail") s.Append(I($"<path d=\"M{x - 5.5} {sy - 17} H{x + 5.5} L{x + 6} {sy - 9} H{x - 6} Z\" fill=\"{STEEL}\" opacity=\".85\"/>"));
        s.Append(I($"<circle cx=\"{x}\" cy=\"{sy - 22}\" r=\"4.6\" fill=\"{SKIN}\" stroke=\"{DARK}\" stroke-width=\"{LINE}\"/>")).Append(Helmet(o.helmet, x, sy - 24, c2));
        s.Append(I($"<path d=\"M{x + 4} {sy - 15} L{x + 10} {sy - 9}\" stroke=\"{tunic}\" stroke-width=\"3.2\" stroke-linecap=\"round\"/>"));
        s.Append(Weapon(o.weapon, x + 10, sy - 9));
        if (o.shield != null) s.Append(Shield(o.shield, x - 7, sy - 8, c1, c2));
        return s.ToString();
    }

    static string Wheel(double x, double y, double r) => I($"<circle cx=\"{x}\" cy=\"{y}\" r=\"{r}\" fill=\"none\" stroke=\"{DARK}\" stroke-width=\"2\"/><path d=\"M{x - r} {y} H{x + r} M{x} {y - r} V{y + r}\" stroke=\"{DARK}\" stroke-width=\"1\"/>");
    static string Engine(string kind, double x, double y, string c1, string c2) => kind switch
    {
        "ram" => I($"<path d=\"M{x - 30} {y - 12} L{x} {y - 34} L{x + 30} {y - 12} Z\" fill=\"{LEATHER}\" stroke=\"{DARK}\"/><rect x=\"{x - 34}\" y=\"{y - 16}\" width=\"66\" height=\"6\" fill=\"{WOOD}\"/><path d=\"M{x + 32} {y - 18} l8 5 l-8 5 Z\" fill=\"{IRON}\"/><rect x=\"{x - 30}\" y=\"{y - 12}\" width=\"60\" height=\"4\" fill=\"{WOOD}\"/>") + Wheel(x - 20, y - 5, 5) + Wheel(x + 20, y - 5, 5) + I($"<path d=\"M{x - 8} {y - 30} h16 v-8 h-16 Z\" fill=\"{c1}\"/>"),
        "catapult" => I($"<rect x=\"{x - 26}\" y=\"{y - 12}\" width=\"52\" height=\"5\" fill=\"{WOOD}\"/>") + Wheel(x - 18, y - 5, 5) + Wheel(x + 18, y - 5, 5) + I($"<path d=\"M{x - 6} {y - 12} L{x} {y - 30} L{x + 6} {y - 12}\" stroke=\"{WOOD}\" stroke-width=\"3\" fill=\"none\"/><line x1=\"{x - 16}\" y1=\"{y - 10}\" x2=\"{x + 24}\" y2=\"{y - 40}\" stroke=\"{WOOD}\" stroke-width=\"3\"/><path d=\"M{x + 20} {y - 44} q6 -2 8 4 q-5 3 -8 -4 Z\" fill=\"{LEATHER}\"/><circle cx=\"{x + 26}\" cy=\"{y - 46}\" r=\"3.5\" fill=\"#8d8a84\"/>"),
        "trebuchet" => I($"<path d=\"M{x - 22} {y - 4} L{x} {y - 52} L{x + 22} {y - 4}\" stroke=\"{WOOD}\" stroke-width=\"3.2\" fill=\"none\"/><rect x=\"{x - 30}\" y=\"{y - 6}\" width=\"60\" height=\"5\" fill=\"{WOOD}\"/><line x1=\"{x - 30}\" y1=\"{y - 62}\" x2=\"{x + 18}\" y2=\"{y - 40}\" stroke=\"{WOOD}\" stroke-width=\"3\"/><rect x=\"{x + 12}\" y=\"{y - 40}\" width=\"13\" height=\"14\" fill=\"{IRON}\" stroke=\"{DARK}\"/><path d=\"M{x - 30} {y - 62} q-6 12 2 18\" stroke=\"{DARK}\" stroke-width=\"1\" fill=\"none\"/><circle cx=\"{x - 28}\" cy=\"{y - 44}\" r=\"3\" fill=\"#8d8a84\"/><path d=\"M{x - 4} {y - 58} h8 v-6 h-8 Z\" fill=\"{c1}\"/>"),
        "cannon" => I($"<path d=\"M{x - 30} {y - 8} L{x + 6} {y - 14} L{x + 6} {y - 6} Z\" fill=\"{WOOD}\"/><rect x=\"{x - 18}\" y=\"{y - 25}\" width=\"46\" height=\"11\" rx=\"4\" fill=\"#9c7a3c\" stroke=\"{DARK}\" transform=\"rotate(-12 {x} {y - 20})\"/><rect x=\"{x + 22}\" y=\"{y - 32}\" width=\"4\" height=\"13\" fill=\"#7e6230\" transform=\"rotate(-12 {x} {y - 20})\"/>") + Wheel(x - 2, y - 9, 9) + I($"<path d=\"M{x + 30} {y - 34} q12 -8 8 -20 q12 6 10 18 q-6 10 -18 2 Z\" fill=\"#d8d2c4\" opacity=\".8\"/><circle cx=\"{x + 31}\" cy=\"{y - 31}\" r=\"2.4\" fill=\"#f7c75a\"/><path d=\"M{x - 40} {y} q0 -6 6 -6 h6 v6 Z\" fill=\"#33302c\"/>"),
        _ => "",
    };

    static readonly Dictionary<string, A> ART = new()
    {
        ["militia"] = new() { kind = "foot", p = new() { helmet = "none", armor = "none", weapon = "club", legs = "#6b5a44" }, bg = "field" },
        ["spearman"] = new() { kind = "foot", p = new() { helmet = "cap", armor = "gambeson", weapon = "spear", shield = "round" }, bg = "field" },
        ["swordsman"] = new() { kind = "foot", p = new() { helmet = "nasal", armor = "mail", weapon = "sword", shield = "kite" }, bg = "field" },
        ["pikeman"] = new() { kind = "foot", p = new() { helmet = "kettle", armor = "gambeson", weapon = "pike" }, bg = "field" },
        ["man_at_arms"] = new() { kind = "foot", p = new() { helmet = "sallet", armor = "plate", weapon = "axe", shield = "heater" }, bg = "field" },
        ["archer"] = new() { kind = "foot", p = new() { helmet = "hood", armor = "none", weapon = "bow" }, bg = "hill" },
        ["crossbowman"] = new() { kind = "foot", p = new() { helmet = "kettle", armor = "gambeson", weapon = "crossbow", shield = "pavise" }, bg = "hill" },
        ["handgunner"] = new() { kind = "foot", p = new() { helmet = "hat", armor = "gambeson", weapon = "gun" }, bg = "smoke" },
        ["light_cavalry"] = new() { kind = "horse", p = new() { helmet = "cap", armor = "none", weapon = "spear", shield = "round" }, h = new() { coat = "#9a6b3f" }, bg = "field" },
        ["knight"] = new() { kind = "horse", p = new() { helmet = "great", armor = "plate", weapon = "lance", shield = "heater" }, h = new() { barding = true, coat = "#4a3a30" }, bg = "field" },
        ["holy_knight"] = new() { kind = "horse", p = new() { helmet = "great", armor = "plate", weapon = "lance", shield = "heater" }, h = new() { barding = true, coat = "#4a3a30", caparison = "#f2eee4" }, bg = "field", banner = true },
        ["bodyguard"] = new() { kind = "horse", p = new() { helmet = "great", armor = "plate", weapon = "sword", shield = "heater" }, h = new() { barding = true, coat = "#e8e2d6" }, bg = "field", banner = true },
        ["pistoleer"] = new() { kind = "horse", p = new() { helmet = "hat", armor = "mail", weapon = "pistol" }, h = new() { coat = "#2f2722" }, bg = "smoke" },
        ["ram"] = new() { kind = "engine", e = "ram", bg = "wall" },
        ["catapult"] = new() { kind = "engine", e = "catapult", bg = "wall" },
        ["trebuchet"] = new() { kind = "engine", e = "trebuchet", bg = "wall" },
        ["cannon"] = new() { kind = "engine", e = "cannon", bg = "wall" },
    };

    static string Backdrop(string kind, double W, double H)
    {
        string sky = kind == "smoke" ? "#b9b4a8" : "#a9c4d6";
        var s = new StringBuilder(I($"<rect width=\"{W}\" height=\"{H}\" fill=\"{sky}\"/>"));
        if (kind == "hill") s.Append(I($"<path d=\"M0 {H * 0.62} Q{W * 0.3} {H * 0.4} {W * 0.6} {H * 0.58} T{W} {H * 0.5} V{H} H0 Z\" fill=\"#8ea567\"/>"));
        else if (kind == "wall")
        {
            s.Append(I($"<rect x=\"{W * 0.62}\" y=\"{H * 0.18}\" width=\"{W * 0.38}\" height=\"{H * 0.6}\" fill=\"#9a9284\"/>"));
            for (int i = 0; i < 5; i++) s.Append(I($"<rect x=\"{W * 0.62 + i * W * 0.08}\" y=\"{H * 0.12}\" width=\"{W * 0.05}\" height=\"{H * 0.08}\" fill=\"#9a9284\"/>"));
            s.Append(I($"<path d=\"M{W * 0.62} {H * 0.4} H{W} M{W * 0.62} {H * 0.6} H{W}\" stroke=\"#7c7468\" stroke-width=\"1\"/>"));
        }
        else if (kind == "smoke") s.Append(I($"<circle cx=\"{W * 0.8}\" cy=\"{H * 0.35}\" r=\"{H * 0.25}\" fill=\"#cfcac0\"/><circle cx=\"{W * 0.9}\" cy=\"{H * 0.25}\" r=\"{H * 0.18}\" fill=\"#d8d4cb\"/>"));
        else s.Append(I($"<path d=\"M0 {H * 0.7} Q{W * 0.5} {H * 0.6} {W} {H * 0.68} V{H} H0 Z\" fill=\"#9db56f\"/>"));
        s.Append(I($"<rect y=\"{H * 0.82}\" width=\"{W}\" height=\"{H * 0.18}\" fill=\"#7c935a\"/>"));
        return s.ToString();
    }

    static readonly Regex HexColor = new("#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\\b");
    /// <summary>The rear-rank haze: every colour of the figure mixed toward the sky by o.</summary>
    static string Haze(string inner, string sky, double o)
    {
        var (sr, sg, sb) = MapImages.ParseColor(sky);
        return HexColor.Replace(inner, m =>
        {
            var h = m.Groups[1].Value; if (h.Length == 3) h = string.Concat(h.Select(ch => $"{ch}{ch}"));
            var (r, g, b) = MapImages.ParseColor("#" + h);
            int Mx(int a, int s) => (int)Math.Round(a * (1 - o) + s * o);
            return $"#{Mx(r, sr):x2}{Mx(g, sg):x2}{Mx(b, sb):x2}";
        });
    }

    static string Hex(string id) { var (r, g, b) = FlagArt.Col(id); return $"#{r:x2}{g:x2}{b:x2}"; }

    public static bool Has(string id) => id != null && ART.ContainsKey(id);

    /// <summary>SVG markup (viewBox 160 x 110) for a unit illustration; flag colours tint tunics and shields.</summary>
    public static string Svg(string id, Flag flag)
    {
        if (id == null || !ART.TryGetValue(id, out var a)) return null;
        string c1 = flag?.colors != null ? Hex(flag.colors[0]) : "#8a3a2a", c2 = flag?.colors != null && flag.colors.Count > 1 ? Hex(flag.colors[1]) : "#e2c56a";
        const double W = 160, Hh = 110, gy = Hh * 0.9;
        string sky = a.bg == "smoke" ? "#b9b4a8" : "#a9c4d6";
        var fig = new StringBuilder();
        if (a.kind == "foot")
        {
            fig.Append(I($"<g transform=\"translate(28 -6) scale(.8)\">")).Append(Shadow(110, gy + 18, 9)).Append(Haze(Person(110, gy + 18, a.p, c1, c2), sky, 0.3)).Append("</g>");
            fig.Append(I($"<g transform=\"translate(10 -3) scale(.9)\">")).Append(Shadow(40, gy + 8, 9)).Append(Haze(Person(40, gy + 8, a.p, c1, c2), sky, 0.15)).Append("</g>");
            fig.Append(Shadow(70, gy, 10)).Append(Person(70, gy, a.p, c1, c2));
        }
        else if (a.kind == "horse")
        {
            var rear = a.p.weapon == "lance" ? a.p.With("lance_up") : a.p;
            fig.Append(I($"<g transform=\"translate(38 -10) scale(.75)\">")).Append(Shadow(120, gy + 20, 22)).Append(Haze(Horse(120, gy + 20, a.h, c1, c2) + Rider(116, gy + 20, rear, c1, c2), sky, 0.28)).Append("</g>");
            fig.Append(Shadow(68, gy, 24)).Append(Horse(66, gy, a.h, c1, c2)).Append(Rider(62, gy, a.p, c1, c2));
            if (a.banner) fig.Append(I($"<line x1=\"40\" y1=\"{gy - 20}\" x2=\"40\" y2=\"{gy - 78}\" stroke=\"{WOOD}\" stroke-width=\"2\"/><path d=\"M40 {gy - 78} h22 l-6 7 l6 7 h-22 Z\" fill=\"{c1}\" stroke=\"{DARK}\" stroke-width=\"{LINE}\"/><path d=\"M40 {gy - 71} h17\" stroke=\"{c2}\" stroke-width=\"2\"/>"));
        }
        else fig.Append(Shadow(62, gy, 34)).Append(Engine(a.e, 62, gy, c1, c2)).Append(Shadow(122, gy, 8)).Append(Person(122, gy, new P { helmet = "cap", armor = "gambeson", weapon = "none" }, c1, c2));
        double k = a.kind == "engine" ? 1.15 : 1.3;
        return I($"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {W} {Hh}\" width=\"{W}\" height=\"{Hh}\">") + Backdrop(a.bg, W, Hh)
            + I($"<g transform=\"translate({80 * (1 - k)} {gy * (1 - k)}) scale({k})\">") + fig + "</g></svg>";
    }
}
