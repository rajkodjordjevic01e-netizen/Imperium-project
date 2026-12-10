using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;
using static Imperium.Data.C;

namespace Imperium.Client.Screens;

/// <summary>1.4.7 ui/unitcard.js (1.1, reworked 1.4.2): the illustrated unit card used in recruitment, the military roster
/// and battles. Every number comes from the unit catalogue; bars compare a unit with its own class and an exact zero shows
/// an empty bar; upkeep is per month (per 100 men, or per engine); base and effective (after research) values are kept apart.
/// Built from plain values only (flag, copies of modifiers and stocks), so a card can be made later as a hover tip.</summary>
public static class UnitCards
{
    static readonly string[] STATS = { "att", "def", "hp", "speed", "bspeed" };
    static Dictionary<string, Dictionary<string, double>> max;
    static Dictionary<string, Dictionary<string, double>> MAX => max ??= BuildMax();
    static Dictionary<string, Dictionary<string, double>> BuildMax()
    {
        var m = new Dictionary<string, Dictionary<string, double>>();
        foreach (var id in UNIT_IDS)
        {
            var d = UNITS[id]; if (!m.TryGetValue(d.cls, out var mm)) m[d.cls] = mm = new();
            foreach (var s in STATS) mm[s] = Math.Max(mm.GetValueOrDefault(s), Stat(d, s));
        }
        return m;
    }
    static double Stat(UNITS_T d, string s) => s switch { "att" => d.att, "def" => d.def, "hp" => d.hp, "speed" => d.speed, _ => d.bspeed };
    static readonly Dictionary<string, string> CLS = new() { ["infantry"] = "Infantry", ["ranged"] = "Ranged", ["cavalry"] = "Cavalry", ["siege"] = "Siege" };
    public static readonly Dictionary<string, string> CLS_PL = new() { ["infantry"] = "infantry", ["ranged"] = "ranged units", ["cavalry"] = "cavalry", ["siege"] = "engines" };
    static readonly string[] ROMAN = { "", "I", "II", "III", "IV" };
    static bool IsEngine(UNITS_T d) => d.cls == "siege";

    /// <summary>The unit's picture: w pixels wide (the art is 160 x 110).</summary>
    public static UNode Art(string id, Flag flag, double w, Func<UNode> tip = null) =>
        UnitArt.Has(id) ? new UNode { Kind = "svg", Text = UnitArt.Svg(id, flag), Scale = w / 160, TipNode = tip } : T(ArmyPanel.GLYPH.GetValueOrDefault(id, "?"));

    /// <summary>A small picture with the full card as its hover tip (1.4.7 unitThumb).</summary>
    public static UNode Thumb(string id, Flag flag, double w = 64) { var f = flag; return Art(id, f, w, () => Card(id, f)); }

    static UNode StatBar(string label, double v, double mx, string color, double? eff)
    {
        double frac = v > 0 && mx > 0 ? Math.Max(0.03, Math.Round(v / mx * 100) / 100) : 0;
        bool diff = eff != null && eff != v;
        return RowC("nowrap", T(label, "small muted").W(70), Bar(frac, null, color).W(110),
            T(diff ? Js.Str(eff.Value) : Js.Str(v), "small" + (diff ? " good" : ""), diff ? $"Base {Js.Str(v)}; with your research {Js.Str(eff.Value)}" : null));
    }

    public static string UpkeepText(UNITS_T d)
    {
        double per = IsEngine(d) ? 1 : 100, m = 30 * per;
        var parts = new List<string>();
        string R(double x) => Util.fmtNum(Math.Round(x * 10) / 10);
        if (d.upkeep.Get("gold", 0) != 0) parts.Add($"{R(d.upkeep["gold"] * m)} gold");
        if (d.upkeep.Get("food", 0) != 0) parts.Add($"{R(d.upkeep["food"] * m)} food");
        if (d.upkeep.Get("iron", 0) != 0) parts.Add($"{R(d.upkeep["iron"] * m)} iron");
        if (d.pietyUpkeep is double pu && pu != 0) parts.Add($"{R(pu * per)} piety");
        return $"Upkeep a month, {(IsEngine(d) ? "each" : "per 100")}: {(parts.Count > 0 ? string.Join(", ", parts) : "none")}";
    }
    public static string ReqText(UNITS_T d)
    {
        var r = new List<string>();
        if (d.req?.b != null) foreach (var (b, l) in d.req.b) r.Add($"{BUILDINGS[b]?.name ?? b} {Js.Str(l)}");
        if (d.req?.t != null) foreach (var (t, l) in d.req.t) r.Add($"{TECHS[t]?.name ?? t} {Js.Str(l)}");
        return string.Join(", ", r);
    }

    /// <summary>The full card. mods: realm modifiers (effective values); have: stocks (marks shortfalls); count: strength badge.</summary>
    public static UNode Card(string id, Flag flag, NumMap mods = null, NumMap have = null, double? count = null, string locked = null)
    {
        var d = UNITS[id]; var txt = UNIT_DESC[id] ?? new UNIT_DESC_T { role = d.desc }; var mx = MAX[d.cls];
        double? effAtt = null, effHp = null, effMor = null;
        if (mods != null)
        {
            double am = d.cls == "infantry" ? mods.Get("infAtt", 0) : d.cls == "ranged" ? mods.Get("rangedAtt", 0) : d.cls == "cavalry" ? mods.Get("cavAtt", 0) : 0;
            effAtt = Math.Round(d.att * (1 + am) * 10) / 10; effHp = Math.Round(d.hp * (1 + mods.Get("unitHp", 0)));
            if (mods.Get("morale", 0) != 0) effMor = d.morale + mods.Get("morale", 0);
        }
        var tags = RowC("wrap");
        if (d.stratum == "noble") tags.Kids.Add(T("nobility", "small warn", "Raised only from the nobility"));
        if (d.holy) tags.Kids.Add(T("holy order", "small warn", "Paid in piety; the faith bonus raises attack, toughness and morale"));
        if (d.volleys is double vo && vo > 0) tags.Kids.Add(T($"{Js.Str(vo)} volleys", "small", "Ranged volleys before the melee (auto-resolve)"));
        if (d.pierce is double pi && pi > 0) tags.Kids.Add(T(pi >= 1 ? "armour-piercing" : "partly armour-piercing", "small", $"Ignores {Js.Str(Math.Round(pi * 100))}% of armour in auto-resolved battles and {Js.Str(Math.Round(pi * 50))}% in manual battles"));
        if (d.wallDmg is double wd && wd >= 1) tags.Kids.Add(T($"walls {Js.Str(wd)}", "small", "Damage to fortress walls per siege round"));
        if (d.bonus != null) foreach (var (c, v) in d.bonus) tags.Kids.Add(T($"×{Js.Str(v)} vs {CLS_PL.GetValueOrDefault(c, c)}", "small good", $"Attack ×{Js.Str(v)} against {CLS_PL.GetValueOrDefault(c, c)}"));
        var logi = string.Join(" · ", new[] { IsEngine(d) && d.pop > 1 ? $"Crew {Js.Str(d.pop)}" : null, d.carry > 0 ? $"carries {Js.Str(d.carry)} loot" : null, d.gpSlots is double g && g > 0 ? $"{Js.Str(g)} gunpowder slots" : null, d.days > 0 ? $"trains in {Js.Str(d.days)} days" : null }.Where(x => x != null));
        string req = ReqText(d);
        var art = Art(id, flag, 200);
        return ColC("card",
            count != null ? Col(art, T(Util.fmtNum(Math.Round(count.Value)) + " men", "small warn")) : art,
            RowC("nowrap", T(d.name).Cl("grow"), T(CLS[d.cls], "small muted"), T("Tier " + ROMAN[(int)d.tier], "small", $"Technology tier {ROMAN[(int)d.tier]}: later tiers need more buildings and research. Not always better: cheap specialists stay useful.")),
            T(txt.role, "small"),
            ColC(null, StatBar("Attack", d.att, mx["att"], "#c8553d", effAtt), StatBar("Defence", d.def, mx["def"], "#4a7ab8", null), StatBar("Health", d.hp, mx["hp"], "#6aa84f", effHp),
                StatBar("Morale", d.morale, 100, "#9a6ac8", effMor), StatBar("March", d.speed, mx["speed"], "#d4a94a", null), StatBar("Battle spd", d.bspeed, mx["bspeed"], "#d4a94a", null)).Tip($"Bars compare with other {CLS_PL[d.cls]}"),
            tags.Kids.Count > 0 ? tags : null,
            txt.pros != null ? T("Strong: " + txt.pros, "small good") : null,
            txt.cons != null ? T("Weak: " + txt.cons, "small bad") : null,
            d.noRecruit ? T(txt.notes ?? "Not recruited.", "small muted") : RowC("wrap", T("Cost each:", "small"), CostList(d.cost, have), d.pietyCost is double pc && pc > 0 ? T($"+ {Js.Str(pc)} piety", "small") : null),
            d.noRecruit ? null : T(UpkeepText(d), "small muted"),
            d.noRecruit || (req == "" && txt.notes == null) ? null : T(((req != "" ? $"Needs {req}." : "") + (txt.notes != null ? " " + txt.notes : "")).Trim(), "small muted"),
            logi != "" ? T(logi, "small muted") : null,
            locked != null ? T(locked, "small bad") : null).W(250);
    }
}
