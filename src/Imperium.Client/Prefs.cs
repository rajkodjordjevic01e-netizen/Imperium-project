using System.Text.Json;

namespace Imperium.Client;

/// <summary>Player preferences (1.4.7 app.prefs), kept in a small JSON file next to the saves.</summary>
public sealed class Prefs
{
    public int autosaveMonths { get; set; } = 6;
    public bool pauseOnEvents { get; set; } = true;
    public bool pauseOnWar { get; set; } = true;
    public bool pauseOnResearch { get; set; } = true;
    public bool askBattles { get; set; } = true;          // 1.1: pause and ask Auto-resolve or Manual
    public string battleColors { get; set; } = "side";   // 1.4.6.1: you blue, enemy red; "flag" = flag colours
    // 1.4.6.2 sound: volumes 0..1 (squared when applied), mute
    public double soundMaster { get; set; } = 0.8;
    public double soundEffects { get; set; } = 0.8;
    public double soundAmbience { get; set; } = 0.6;
    public double soundInterface { get; set; } = 0.7;
    public bool soundMuted { get; set; }
    public string lang { get; set; } = "en";             // 1.4.2: en | sr-Cyrl | sr-Latn
    // 2.0.2 display: windowed | fullscreen (exclusive) | borderless (windowed fullscreen); interface scale on top of fit-to-screen
    public string displayMode { get; set; } = "borderless";
    public double uiScale { get; set; } = 1.0;

    static readonly JsonSerializerOptions Opt = new() { WriteIndented = true };
    public static Prefs Load(string path)
    {
        try { return File.Exists(path) ? JsonSerializer.Deserialize<Prefs>(File.ReadAllText(path)) ?? new Prefs() : new Prefs(); }
        catch { return new Prefs(); }
    }
    public void Save(string path)
    {
        try { Directory.CreateDirectory(Path.GetDirectoryName(path)!); File.WriteAllText(path, JsonSerializer.Serialize(this, Opt)); } catch { }
    }
}
