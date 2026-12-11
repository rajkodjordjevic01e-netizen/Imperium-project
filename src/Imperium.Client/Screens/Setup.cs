using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;

namespace Imperium.Client.Screens;

/// <summary>New Campaign screen (1.4.7 ui/menu.js showSetup): every setting, with a live world preview.</summary>
public sealed class SetupScreen
{
    public readonly NewGameOptions St;
    readonly Action refresh;
    readonly Action<NewGameOptions> start;
    readonly Action back;
    MapImages.Rgba preview; string previewInfo = ""; string previewKey;

    public SetupScreen(Action refresh, Action<NewGameOptions> start, Action back)
    {
        this.refresh = refresh; this.start = start; this.back = back;
        St = new NewGameOptions { seed = "realm-" + Random.Shared.Next(1_000_000), size = "medium", numAI = 40,
            playerFlag = new Flag { colors = new() { "blue", "gold" }, div = "chief", sym = "crown", symColor = "gold" },
            victory = C.VICTORIES.Select(kv => kv.Key).ToDictionary(k => k, _ => true) };
    }

    static (string, string, string) O(string id, string label, string tip = null) => (id, label, tip);

    void UpdatePreview()
    {
        string key = $"{St.seed}|{St.size}|{St.preset}|{St.continents}";
        if (key == previewKey) return;
        previewKey = key;
        try
        {
            var (map, provs, preset) = Generator.GenerateGeography(St.seed, St.size, St.preset, St.continents);
            preview = MapImages.Preview(map);
            var sz = Generator.WORLD_SIZES[St.size];
            previewInfo = $"{provs.Count} provinces · {preset.name ?? St.preset} · {preset.continents} continent{(preset.continents > 1 ? "s" : "")} · {provs.Count(p => p.island)} island provinces · {sz.w}×{sz.h}";
        }
        catch (Exception e) { preview = null; previewInfo = "Preview failed: " + e.Message; }
    }

    void Set(Action a) { a(); refresh(); }

    public UNode Build()
    {
        UpdatePreview();
        var d = C.DIFFICULTY[St.difficulty];
        var left = Col(
            Grid(2,
                Col(
                    Field("World seed", Row(Input(St.seed, v => St.seed = v.Length > 0 ? v : "imperium", null, () => { if (previewKey != $"{St.seed}|{St.size}|{St.preset}|{St.continents}") refresh(); }), Btn("Random", () => Set(() => St.seed = "realm-" + Random.Shared.Next(1_000_000)), "small"))),
                    Field("Your realm's name", Input(St.playerName ?? "", v => St.playerName = v.Trim().Length > 0 ? v.Trim() : null, "(generated)")),
                    Field("Your ruler and dynasty", Row(Input(St.rulerName ?? "", v => St.rulerName = v.Trim().Length > 0 ? v.Trim() : null, "(generated)"), Input(St.dynastyName ?? "", v => St.dynastyName = v.Trim().Length > 0 ? v.Trim() : null, "(generated)")),
                        "First name of your ruler, and the name of your house."),
                    Field("State religion", Choice(new[] { O("", "Faith of your homeland") }.Concat(C.RELIGIONS.Select(kv => O(kv.Key, kv.Value.name))), St.playerReligion ?? "", v => Set(() => St.playerReligion = v == "" ? null : v)),
                        "Your starting provinces follow the state faith."),
                    Field("Culture", Choice(new[] { O("", "Wherever you start") }.Concat(C.GROUP_IDS.Select(g => O(g, C.CULTURE_GROUPS[g].name, C.CULTURE_GROUPS[g].desc))), St.playerCultureGroup ?? "", v => Set(() => { St.playerCultureGroup = v == "" ? null : v; St.playerCulture = null; })),
                        "Cultures follow geography: your start is placed in a region of the chosen group."),
                    St.playerCultureGroup != null ? Field("Culture in the group", Choice(new[] { O("", "Any") }.Concat(C.CULTURES.Where(kv => kv.Value.group == St.playerCultureGroup).Select(kv => O(kv.Key, kv.Value.name, null))), St.playerCulture ?? "", v => Set(() => St.playerCulture = v == "" ? null : v)),
                        "Your realm's own culture: its names and titles follow it.") : null,
                    Field("Government", Choice(new[] { O("", "Feudal Monarchy (default)") }.Concat(C.STARTING_GOVS.Where(g => g != "feudal_monarchy").Select(g => O(g, C.GOVERNMENTS[g].name, C.GOVERNMENTS[g].desc))), St.playerGov ?? "", v => Set(() => St.playerGov = v == "" ? null : v)),
                        "Your starting form of rule. Its usual requirements are waived at the start."),
                    Field("World size", Choice(new[] { O("small", "Small"), O("medium", "Medium"), O("large", "Large"), O("extreme", "Extreme", "Twice the area of Large: about 1,450 provinces. Slower on long campaigns.") }, St.size, v => Set(() => St.size = v))),
                    Field("World type", Col(Choice(C.PRESETS.Select(kv => O(kv.Key, kv.Value.name, kv.Value.desc)), St.preset, v => Set(() => St.preset = v)), T(C.PRESETS[St.preset].desc, "small muted"))),
                    Field("Continents", Choice(new[] { O("0", "By world type"), O("1", "1"), O("2", "2"), O("3", "3"), O("4", "4"), O("5", "5") }, ((int)St.continents).ToString(), v => Set(() => St.continents = int.Parse(v))),
                        "Separate landmasses divided by open sea, plus scattered small islands. Crossing between continents needs a fleet.")
                ).W(430),
                Col(
                    Field("AI kingdoms", Range(10, 100, 1, St.numAI, v => St.numAI = v, v => $"{v:0} rivals"), "The specification target is 30–50; more kingdoms are slower. Up to 100 suits the Extreme world."),
                    Field("AI aggression", Range(0.3, 2, 0.1, St.aggression, v => St.aggression = Math.Round(v, 1), v => $"×{v:0.0}")),
                    Field("Difficulty", Col(Choice(C.DIFFICULTY.Select(kv => O(kv.Key, kv.Value.name, kv.Value.desc)), St.difficulty, v => Set(() => St.difficulty = v)), T($"{d.name}: {d.desc}", "small muted"))),
                    Field("Starting resources", Choice(new[] { O("low", "Scarce"), O("normal", "Normal"), O("high", "Plentiful") }, St.startingResources, v => Set(() => St.startingResources = v))),
                    Field("Starting conditions", Choice(new[] { O("balanced", "Balanced", "Weaker starts get extra resources."), O("varied", "Varied", "Random fortunes.") }, St.startingConditions, v => Set(() => St.startingConditions = v))),
                    Field("Victory conditions", Col(C.VICTORIES.Select(kv => Check(St.victory[kv.Key], b => St.victory[kv.Key] = b, kv.Value.name).Tip(kv.Value.desc)))),
                    Field("Fog of war", Check(St.fog, b => St.fog = b, "Only see land near your realm, armies, fleets, allies and spied-on realms")),
                    Field("Observer mode", Check(St.observer, b => St.observer = b, "Watch only (no player realm)"))
                ).W(430)
            ));
        var right = Col(
            H3("World preview"),
            preview != null ? Img(preview, St.size == "extreme" ? 1 : St.size == "large" ? 1.4 : St.size == "medium" ? 1.75 : 2.3) : null,
            T(previewInfo, "small muted"),
            Sep(),
            Row(Btn("Back", back), Btn("Start campaign", () => start(St), "primary")),
            Sep(),
            St.observer ? null : Field("Your flag", FlagEditor(St.playerFlag, refresh), "Shown on the map at your capital, on your army banners and everywhere your realm is named."));
        return Col(Title("New Campaign"), RowC("nowrap", left.Cl("grow"), right));
    }
}
