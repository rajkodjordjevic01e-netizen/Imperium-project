// 1.4.7 audio/game.js pure parts: which sound a notification gets, the ambience mix for a spot on the map,
// and the ambience-only rain. Read-only: sound never changes the game or uses its random numbers.
using System.Text.RegularExpressions;

namespace Imperium.Client.Audio;

public static class AudioLogic
{
    static readonly Regex WarText = new("declared war|holy war", RegexOptions.IgnoreCase);

    /// <summary>Which sound a notification gets: (sound id, priority) or null.</summary>
    public static (string id, int pri)? NoteSound(string t, string k, string text)
    {
        if (t == "war" && (k == "major" || WarText.IsMatch(text ?? ""))) return ("ev.war", 9);
        if (t == "victory") return ("ev.victory", 9);
        if (t is "rebellion" or "private_war") return ("ev.rebellion", 8);
        if (t is "conquest" or "occupation" or "capital" or "annexation" or "fall") return ("ev.bell", 8);
        if (t == "peace") return ("ev.peace", 7);
        if (t == "siege") return ("map.siege", 6);
        if (t == "battle") return ("map.battle", 6);
        if (t is "death" or "succession" or "regency" or "assassination") return ("ev.knell", 6);
        if (t is "marriage" or "royal_marriage" or "title" or "crown" or "festival") return ("ev.wedding", 5);
        if (t is "treaty" or "vassal" or "federation" or "tribute" or "independence" or "coalition" or "great_power") return ("ev.treaty", 5);
        if (t == "research") return ("ev.research", 5);
        if (t == "construction") return k == "build" ? ("ev.built", 4) : ("ev.alert", 4);
        if (t == "fleet") return k == "build" ? ("ev.launch", 4) : ("ev.alert", 4);
        if (t is "proposal" or "event") return ("ev.decision", 4);
        if (k == "major") return ("ev.alert", 5);
        if (k is "warning" or "warn" or "bad") return ("ev.alert", 3);
        if (k == "world") return ("ev.chime", 1);
        return ("ev.chime", 2);
    }

    public static readonly string[] AMB = { "amb.wind", "amb.rain", "amb.birds", "amb.winter", "amb.market", "amb.sea" };

    /// <summary>Ambience mix for a spot on the map: season, climate, terrain, rain, zoom (1.4.7 map scale), town size.</summary>
    public static Dictionary<string, double> AmbienceMix(string season, string climate = "temperate", bool water = false, bool coastal = false, string terrain = "", bool raining = false, double zoom = 0, double city = 0, bool paused = false)
    {
        var m = new Dictionary<string, double> { ["amb.wind"] = 0.5, ["amb.rain"] = 0, ["amb.birds"] = 0, ["amb.winter"] = 0, ["amb.market"] = 0, ["amb.sea"] = 0 };
        climate ??= "temperate"; terrain ??= "";
        bool cold = climate is "arctic" or "cold";
        bool snowy = season == "winter" && (cold || (climate == "temperate" && raining));
        if (snowy) { m["amb.winter"] = 0.9; m["amb.wind"] = 0.35; }
        else if (raining) { m["amb.rain"] = 0.85; m["amb.wind"] = 0.45; }
        if (!snowy && !raining && !water && climate != "arctic")
        {
            double b = season switch { "spring" => 1, "summer" => 0.8, "autumn" => 0.35, "winter" => climate is "hot" or "warm" ? 0.3 : 0, _ => 0 };
            m["amb.birds"] = b * (terrain == "forest" ? 1 : terrain is "mountains" or "desert" ? 0.4 : 0.7);
        }
        if (water) { m["amb.sea"] = 0.9; m["amb.birds"] = 0; m["amb.wind"] = Math.Max(m["amb.wind"], 0.55); }
        else if (coastal) m["amb.sea"] = 0.35;
        if (terrain is "mountains" or "hills") m["amb.wind"] = Math.Min(1, m["amb.wind"] + 0.25);
        double near = Math.Max(0, Math.Min(1, (zoom - 4) / 6));   // zoomed in on a town: market murmur
        m["amb.market"] = !water && city > 0 ? near * Math.Min(1, city) * (raining || snowy ? 0.5 : 1) : 0;
        if (zoom < 3) { m["amb.birds"] *= 0.4; m["amb.sea"] *= 0.6; }   // zoomed out: distant world
        if (paused) foreach (var k in AMB) m[k] = 0;
        return m;
    }

    static readonly Dictionary<string, double> RAIN = new() { ["winter"] = 0.8, ["spring"] = 1.3, ["summer"] = 0.6, ["autumn"] = 1.5 };
    static readonly Dictionary<string, double> CLIM = new() { ["arctic"] = 0.8, ["cold"] = 1, ["temperate"] = 1, ["warm"] = 0.7, ["hot"] = 0.35 };
    /// <summary>Same-region weather for the ambience only (not the game's weather): rain comes and goes every few days.</summary>
    public static bool AmbientRain(int day, int region, string season, string climate)
    {
        double bas = 0.16 * RAIN.GetValueOrDefault(season ?? "", 1) * CLIM.GetValueOrDefault(climate ?? "", 1);
        uint h = unchecked((uint)(day / 3) * 374761393u + (uint)region * 668265263u);
        h = unchecked((h ^ (h >> 13)) * 1274126177u); h ^= h >> 16;
        return (h % 10000) / 10000.0 < bas;
    }
}
