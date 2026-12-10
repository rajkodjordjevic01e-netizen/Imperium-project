using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using Imperium.Sim;
using Imperium.Battle;
using Imperium.Data;

namespace Imperium.Game;

/// <summary>1.4.7 audio/battle.js: reads the tactical battle each frame and turns what happened into sound.
/// Read-only: it remembers which shots, effects and log lines it has voiced, and never changes the battle.</summary>
public sealed class BattleAudio
{
    static readonly Dictionary<string, string> SHOT = new() { ["arrow"] = "b.arrows", ["bolt"] = "b.bolt", ["shot"] = "b.gun", ["ball"] = "b.cannon", ["stone"] = "b.catapult" };
    static readonly Regex Fallen = new("general has fallen", RegexOptions.IgnoreCase), Rout = new("break and run|surrender", RegexOptions.IgnoreCase),
        Breach = new("gate is broken|breach", RegexOptions.IgnoreCase), Raid = new("camp is raided", RegexOptions.IgnoreCase);
    readonly int me; HashSet<object> seen = new(ReferenceEqualityComparer.Instance);
    int logN; double now, lastVolley = -9, clashAcc; bool started, ended;
    readonly Random rnd = new();
    public BattleAudio(int me) { this.me = me; }
    static double Pan(double x) => Math.Clamp(x / C.FW * 2 - 1, -0.8, 0.8);

    public void Frame(Tactical.Battle b, bool paused, double dt)
    {
        now += dt;
        if (paused || b.phase != "battle" || b.over)
        { Sfx.Loop("loop.melee", 0, 0.8); Sfx.Loop("loop.roar", b.phase == "deploy" ? 0.15 : 0, 1); Sfx.Loop("loop.hooves", 0, 0.5); Sfx.Loop("b.rain", 0, 1); return; }
        if (!started) { started = true; Sfx.Play("b.horn"); }
        var next = new HashSet<object>(ReferenceEqualityComparer.Instance);
        // missiles: arrows of the same moment make one volley; guns and engines each get their own report
        int arrows = 0; double arrowX = 0;
        foreach (var sh in b.shots)
        {
            next.Add(sh); if (seen.Contains(sh)) continue;
            var id = SHOT.GetValueOrDefault(sh.kind ?? "", "b.arrows");
            if (id == "b.arrows") { arrows++; arrowX += sh.x0; } else Sfx.Play(id, id == "b.gun" ? 0.7 : 1, Pan(sh.x0));
        }
        if (arrows > 0 && now - lastVolley > 0.26) { lastVolley = now; Sfx.Play("b.arrows", Math.Min(1, 0.45 + arrows * 0.12), Pan(arrowX / arrows)); }
        foreach (var f in b.fx) { next.Add(f); if (seen.Contains(f)) continue; if (f.kind == "impact") Sfx.Play("b.impact", 1, Pan(f.x)); }
        seen = next;
        // events from the battle log
        for (; logN < b.log.Count; logN++)
        {
            var txt = b.log[logN].text ?? "";
            if (Fallen.IsMatch(txt)) Sfx.Play("b.fallen");
            else if (Rout.IsMatch(txt)) Sfx.Play("b.rout", 0.8);
            else if (Breach.IsMatch(txt)) Sfx.Play("b.breach");
            else if (Raid.IsMatch(txt)) Sfx.Play("map.battle", 0.5);
        }
        // melee bed, crowd roar and hooves follow how many men are fighting and charging
        double fighting = 0, men = 0, fx = 0; int charging = 0;
        foreach (var x in b.blocks)
        {
            if (x.men <= 0 || x.state == "fled") continue; men += x.men;
            if (x.contact != null || x.state == "fighting") { fighting += x.men; fx += x.x * x.men; }
            if (x.charge > 0 || (x.state == "moving" && x.moveT > 1.2 && C.UNITS[x.type]?.cls == "cavalry")) charging++;
        }
        double melee = Math.Min(1, fighting / 1500);
        Sfx.Loop("loop.melee", melee > 0 ? 0.25 + 0.75 * melee : 0, 0.8);
        Sfx.Loop("loop.roar", Math.Min(1, 0.2 + men / 6000 + melee * 0.5), 1.5);
        Sfx.Loop("loop.hooves", charging > 0 ? Math.Min(1, 0.4 + charging * 0.2) : 0, 0.6);
        Sfx.Loop("b.rain", b.weather == "rain" ? 0.6 : 0, 2);
        // discrete sword clashes on top of the bed, panned to the fighting
        clashAcc += dt * Math.Min(9, fighting / 250);
        while (clashAcc >= 1)
        {
            clashAcc -= 1;
            if (rnd.NextDouble() < 0.7) Sfx.Play(rnd.NextDouble() < 0.75 ? "b.clash" : "b.shield", 0.4 + rnd.NextDouble() * 0.5, Pan(fighting > 0 ? fx / fighting : C.FW / 2.0) + (rnd.NextDouble() - 0.5) * 0.3);
        }
    }
    public void End(Tactical.Battle b) { if (ended) return; ended = true; Quiet(); Sfx.Play(b.winner == me ? "b.victory" : "b.defeat"); }
    public static void Quiet() { foreach (var id in new[] { "loop.melee", "loop.roar", "loop.hooves", "b.rain" }) Sfx.Loop(id, 0, 0.8); }
}

/// <summary>1.4.7 navalAudio: waves under everything, volleys, boarding fights and sinking ships.</summary>
public sealed class NavalAudio
{
    static readonly Regex Flag = new("flagship goes down", RegexOptions.IgnoreCase), Off = new("breaks off|withdraws", RegexOptions.IgnoreCase);
    HashSet<object> seen = new(ReferenceEqualityComparer.Instance);
    int logN; double now, lastVolley = -9; bool started, ended;
    static double Pan(double x) => Math.Clamp(x / 1200 * 2 - 1, -0.8, 0.8);

    public void Frame(Naval.Battle b, bool paused, double dt)
    {
        now += dt;
        Sfx.Loop("loop.waves", 0.9, 2);
        if (paused || b.over) { Sfx.Loop("loop.roar", 0, 1); return; }
        if (!started) { started = true; Sfx.Play("b.horn"); }
        int shots = 0; double sx = 0; bool board = false;
        var next = new HashSet<object>(ReferenceEqualityComparer.Instance);
        foreach (var f in b.fx)
        {
            next.Add(f); if (seen.Contains(f)) continue;
            if (f.kind == "shot") { shots++; sx += f.x; } else if (f.kind == "board") board = true; else if (f.kind == "sink") Sfx.Play("b.sink", 1, Pan(f.x));
        }
        seen = next;
        if (shots > 0 && now - lastVolley > 0.3) { lastVolley = now; Sfx.Play("b.arrows", Math.Min(1, 0.4 + shots * 0.1), Pan(sx / shots)); }
        if (board) for (int i = 0; i < 3; i++) Sfx.Play("b.clash", 0.5, 0, 1, i * 0.12);
        for (; logN < b.log.Count; logN++) { var t = b.log[logN].text ?? ""; if (Flag.IsMatch(t)) Sfx.Play("b.fallen"); else if (Off.IsMatch(t)) Sfx.Play("b.rout", 0.7); }
        Sfx.Loop("loop.roar", board ? 0.5 : 0.15, 1.5);
    }
    public void End(bool won) { if (ended) return; ended = true; Stop(); Sfx.Play(won ? "b.victory" : "b.defeat"); }
    public static void Stop() { Sfx.Loop("loop.waves", 0, 1.5); Sfx.Loop("loop.roar", 0, 1); }
}
