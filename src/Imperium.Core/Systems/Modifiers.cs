namespace Imperium.Sim;

/// <summary>core/modifiers.js: every realm-wide bonus summed into k.mods (fractions; flat keys stay plain numbers).</summary>
public static class Modifiers
{
    static readonly HashSet<string> LINEAR_KEYS = new() { "adminCap", "colonies", "vassals", "spyAtt", "spyDef", "fleeThreshold" };
    public delegate void Put(string source, string key, double v);

    public static NumMap computeMods(World state, Kingdom k, List<(string source, string key, double value)> trace = null)
    { using var __prof = Imperium.Core.Prof.S("computeMods");
        var m = new NumMap();
        void put(string source, string key, double v) { m[key] = m[key] + v; if (trace != null && v != 0) trace.Add((source, key, v)); }
        void add(NumMap src, double mult, string source) { if (src == null) return; foreach (var kv in src) put(source, kv.Key, kv.Value * mult); }
        foreach (var kv in k.techs)
        {
            double lvl = kv.Value; string t = kv.Key;
            if (lvl == 0 || double.IsNaN(lvl) || !TECHS.ContainsKey(t)) continue;
            foreach (var pk in TECHS[t].per) put($"tech {t} {lvl}", pk.Key, pk.Value * (LINEAR_KEYS.Contains(pk.Key) ? lvl : Techs.techTotal(lvl)));
        }
        Milestones.apply(k, (src, key, v) => put(src, key, v));
        var gov = GOVERNMENTS[k.government]; if (gov != null) add(gov.mods, 1, "government " + k.government);
        var specials = new List<string>();
        foreach (var pid in k.provinces) { var p = state.provinces[pid]; if (p.special != null && p.controller == k.id && !specials.Contains(p.special)) specials.Add(p.special); }
        foreach (var s in specials) add(SPECIAL_RESOURCES[s].mods, 1, "special " + s);
        var ruler = state.chars[k.rulerId];
        if (ruler != null && ruler.alive)
        {
            foreach (var t in ruler.traits) { var tr = TRAITS[t]; if (tr?.ruler != null) add(tr.ruler, 1, "ruler trait " + t); }
            put("ruler admin skill", "adminCap", Math.Floor(ruler.skills["admin"] / 5));
            put("ruler diplomacy skill", "relations", ruler.skills["diplomacy"] * 0.4);
            put("ruler martial skill", "morale", Math.Floor(ruler.skills["martial"] / 4));
            put("ruler intrigue skill", "spyAtt", Math.Floor(ruler.skills["intrigue"] / 6));
            put("ruler admin skill", "stability", Math.Floor(ruler.skills["admin"] / 6));
        }
        var grp = Cultures.groupOf(k.culture);
        var cg = grp != null ? CULTURE_GROUPS[grp] : null; if (cg != null) add(cg.mods, 1, "culture group " + grp);
        NumMap fidMods = Faith.identityMods(state, k.religion);
        if (fidMods != null) add(fidMods, 1, "faith " + k.religion);
        bool holy = false;
        foreach (var w in state.wars) if (w.active && w.holy && (w.att.Contains(k.id) || w.def.Contains(k.id))) { holy = true; break; }
        if (holy) { put("holy war", "morale", FAITH.holyWarMorale); foreach (var key in new[] { "infAtt", "rangedAtt", "cavAtt" }) put("holy war", key, FAITH.holyWarAtt); }
        if (k.excommunicated > state.day) put("excommunicated", "stability", -3);
        if (k.holyOrder != null) { put("faith bonus (Holy Order)", "holyOrder", k.holyOrder["att"]); put("holy sites (Holy Order)", "holyOrderMorale", k.holyOrder["morale"]); }
        Subjects.subjectMods(state, k, put);
        Houses.nobleMods(state, k, put);
        foreach (var mod in k.modifiers) add(mod.mods, 1, "modifier " + (mod.id ?? mod.name ?? "?"));
        if (!k.isPlayer && k.personality == "conqueror") put("AI conqueror", "recruitCost", -0.15);
        if (!k.isPlayer)
        {
            var d = DIFFICULTY[state.settings.difficulty] ?? DIFFICULTY["normal"];
            double b = Or(state.settings.aiBonus, Or(d.resourceBonus, 0));
            if (b != 0) foreach (var key in new[] { "food", "wood", "stone", "iron", "tax" }) put("AI difficulty bonus", key, b);
        }
        ApplyCap(m, "buildTime", MOD_CAPS.buildTime); ApplyCap(m, "buildCost", MOD_CAPS.buildCost); ApplyCap(m, "popGrowth", MOD_CAPS.popGrowth);
        ApplyCap(m, "mortality", MOD_CAPS.mortality); ApplyCap(m, "upkeep", MOD_CAPS.upkeep); ApplyCap(m, "tax", MOD_CAPS.tax);
        if (m.Has("adminCap")) m["adminCap"] = Round(m["adminCap"]);
        if (m.Has("morale")) m["morale"] = Round(m["morale"]);
        m["adminCapTotal"] = 4 + m["adminCap"] + palaceAndHalls(state, k);
        return m;
    }
    static void ApplyCap(NumMap m, string key, List<double> cap) { if (m.Has(key)) m[key] = Math.Min(cap[1], Math.Max(cap[0], m[key])); }
    static double palaceAndHalls(World state, Kingdom k)
    {
        double v = 0; foreach (var pid in k.provinces) { var b = state.provinces[pid].buildings; v += b["palace"] + 0.5 * b["town_hall"]; }
        return Math.Floor(v);
    }
    public static double mod(Kingdom k, string key) => k.mods[key];
}
