using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using Godot;
using Imperium.Client;
using Imperium.Client.Audio;
using Imperium.Sim;
using Imperium.Data;

namespace Imperium.Game;

/// <summary>1.4.7 audio/game.js Watcher: turns what happens in the campaign into sound. The scan runs on the sim
/// thread with each projected day and only reads; sounds are queued by day and played when that day is shown,
/// so fast speeds and the sim running ahead never put sound before the picture.</summary>
public sealed class GameAudio
{
    readonly ConcurrentQueue<(int day, string id, int pri, double vol, string kind)> q = new();
    // sim thread only
    int lastNote = -1; bool battle, naval, first = true;
    readonly Dictionary<int, int> armyPath = new(), fleetPath = new();
    int? recruits, builds, month; double gold;
    // camera (UI -> sim) and ambience mix (sim -> UI)
    volatile int camX = -1, camY = -1; volatile float camZoom; volatile Dictionary<string, double> mix;
    // UI thread only
    double now, lastChime = -99, lastCoins = -99, lastRecruit = -99, battleAt = -99, lastAmb = -99;

    /// <summary>Sim thread, once per projected day.</summary>
    public void Scan(World s)
    {
        int day = (int)s.day; bool quiet = first; first = false;
        mix = Spot(s, camX, camY, camZoom);   // ambience at the camera, handed to the UI thread
        // notifications since the last scan: the most important one
        if (s.notes.Count > 0 && s.notes[^1].id > lastNote)
        {
            (string id, int pri)? best = null;
            if (!quiet)
                for (int i = s.notes.Count - 1; i >= 0 && s.notes[i].id > lastNote; i--)
                { var n = s.notes[i]; var r = AudioLogic.NoteSound(n.type, n.kind, n.text); if (r != null && (best == null || r.Value.pri > best.Value.pri)) best = r; }
            lastNote = s.notes[^1].id;
            if (best != null) q.Enqueue((day, best.Value.id, best.Value.pri, best.Value.pri <= 2 ? 0.7 : 1, "note"));
        }
        // a battle waiting for the player's decision
        if ((s.pendingBattle != null) != battle) { battle = s.pendingBattle != null; if (battle && !quiet) q.Enqueue((day, s.pendingBattle.kind == "siege" ? "map.siege" : "map.battle", 9, 1, "battle")); }
        if ((s.pendingNaval != null) != naval) { naval = s.pendingNaval != null; if (naval && !quiet) q.Enqueue((day, "map.battle", 9, 1, "battle")); }
        var me = s.K(s.playerId); if (me == null) return;
        // the player's own armies and fleets setting off
        string marched = null; bool sailed = false;
        foreach (var ar in s.armies.Values())
        {
            if (ar.owner != me.id) continue;
            int dest = ar.path?.Count > 0 ? ar.path[^1] : -1;
            bool had = armyPath.TryGetValue(ar.id, out var prev);
            if (!quiet && dest >= 0 && (!had || prev != dest) && ar.embarked == null)
            {
                double cav = 0, tot = 0;
                foreach (var kv in ar.units) { tot += kv.Value; if (C.UNITS[kv.Key]?.cls == "cavalry") cav += kv.Value; }
                marched = tot > 0 && cav / tot > 0.5 ? "map.ride" : "map.march";
            }
            armyPath[ar.id] = dest;
        }
        if (s.fleets != null)
            foreach (var f in s.fleets.Values())
            {
                if (f.owner != me.id) continue;
                int dest = f.path?.Count > 0 ? f.path[^1] : -1;
                bool had = fleetPath.TryGetValue(f.id, out var prev);
                if (!quiet && dest >= 0 && (!had || prev != dest)) sailed = true;
                fleetPath[f.id] = dest;
            }
        if (marched != null) q.Enqueue((day, marched, 3, 1, "move"));
        if (sailed) q.Enqueue((day, "map.sail", 3, 1, "move"));
        // recruitment finished / construction started
        int rq = 0, bq = 0;
        foreach (var pid in me.provinces) { var p = s.provinces[pid]; rq += p.recruitQueue?.Count ?? 0; bq += p.queue?.Count ?? 0; }
        if (!quiet && recruits != null && rq < recruits) q.Enqueue((day, "ev.recruit", 3, 0.8, "recruit"));
        if (!quiet && builds != null && bq > builds) q.Enqueue((day, "ev.build", 3, 1, "build"));
        recruits = rq; builds = bq;
        // monthly income: a purse of coins (at most every 15 seconds)
        int m = day / 30; double g = me.res?["gold"] ?? 0;
        if (month != null && m != month && g > gold && !quiet) q.Enqueue((day, "ev.coins", 2, 0.8, "coins"));
        if (m != month) { month = m; gold = g; }
    }

    /// <summary>UI thread, every frame: play what the shown day has reached; ambience follows the map centre.</summary>
    public void Tick(double delta, int shownDay, bool paused, MapView map)
    {
        now += delta;
        while (q.TryPeek(out var e) && e.day <= shownDay)
        {
            q.TryDequeue(out _);
            switch (e.kind)
            {
                case "battle": battleAt = now; Sfx.Play(e.id, e.vol); break;
                case "note":
                    if (e.id == "map.battle" && now - battleAt < 8) break;
                    if (e.pri <= 2) { if (now - lastChime < 2.5) break; lastChime = now; }
                    Sfx.Play(e.id, e.vol); break;
                case "coins": if (now - lastCoins < 15) break; lastCoins = now; Sfx.Play(e.id, e.vol); break;
                case "recruit": if (now - lastRecruit < 3) break; lastRecruit = now; Sfx.Play(e.id, e.vol); break;
                default: Sfx.Play(e.id, e.vol); break;
            }
        }
        if (now - lastAmb > 0.4)
        {
            lastAmb = now;
            var center = map.CenterCell; camX = (int)center.X; camY = (int)center.Y; camZoom = map.CellPx;
            var m = mix; if (m != null) foreach (var id in AudioLogic.AMB) Sfx.Loop(id, m.GetValueOrDefault(id), 3);
            Sfx.DuckAmbience(paused ? 0 : 1);   // sound pauses with the game
        }
    }

    /// <summary>Sim thread (between days): the ambience mix at a map cell.</summary>
    static Dictionary<string, double> Spot(World s, int x, int y, double zoom)
    {
        var season = Seasons.seasonOf(s.day); var M = s.map;
        int MW = (int)(M?.w ?? 0), MH = (int)(M?.h ?? 0);
        if (M == null || x < 0 || y < 0 || x >= MW || y >= MH) return AudioLogic.AmbienceMix(season, zoom: 0);
        int i = y * MW + x; bool water = M.terr[i] <= 1; int pid = (int)M.owner[i];
        var p = pid >= 0 ? s.provinces[pid] : null;
        var near = p ?? Nearest(s, x, y);
        string climate = near?.climate ?? "temperate"; int region = x / 40 * 997 + y / 40;
        return AudioLogic.AmbienceMix(season, climate, water, p?.coastal == true, p?.terrain ?? "", AudioLogic.AmbientRain((int)s.day, region, season, climate), zoom,
            p != null && p.owner != null ? Math.Min(1, p.pop / 20000 + 0.25) : 0);
    }
    static Province Nearest(World s, int x, int y)
    {
        Province best = null; double bd = double.MaxValue;
        foreach (var p in s.provinces) { double d = (p.cx - x) * (p.cx - x) + (p.cy - y) * (p.cy - y); if (d < bd) { bd = d; best = p; } }
        return best;
    }

    /// <summary>Main menu: a soft wind only.</summary>
    public static void MenuAmbience() { foreach (var id in AudioLogic.AMB) Sfx.Loop(id, id == "amb.wind" ? 0.45 : 0, 3); Sfx.DuckAmbience(1); }
}
