using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Godot;
using Imperium.Client;
using Imperium.Client.Audio;

namespace Imperium.Game;

/// <summary>1.4.7 audio/engine.js: volume buses, voice limits, loops, and the synthesized library, rendered on a
/// background thread at start so the game never stutters. UI-only: the simulation never sees it.
/// Buses: Ui -> Effects (5 pan buses) -> Master (compressor); Ambience -> Master. Reverb is baked into the sounds.</summary>
public partial class Sfx : Node
{
    public static Sfx I;
    public static Prefs Prefs;
    public static bool Off;
    public static bool Check;        // --soundcheck: load everything, play every sound, report, quit          // screenshot runs: no rendering, no sound
    const int MAX_VOICES = 32; const double MIN_GAP = 0.035;
    static readonly string[] PRIORITY = { "ui.click", "ui.confirm", "ui.tab", "ui.open", "ui.close", "ui.deny", "ev.chime", "ev.alert", "ev.coins", "ev.build", "ev.built", "ev.research", "ev.decision", "amb.wind" };
    static readonly float[] PANS = { -0.8f, -0.4f, 0, 0.4f, 0.8f };

    readonly Dictionary<string, AudioStreamWav[]> buffers = new();
    readonly ConcurrentQueue<(string id, float[][] vars)> rendered = new();
    readonly List<AudioStreamPlayer> pool = new();
    readonly Dictionary<string, int> active = new();
    readonly Dictionary<string, double> lastPlay = new();
    readonly List<(double at, string id, float vol, float pan, float rate)> delayed = new();
    sealed class LoopW { public double level, cur; public double fade = 1.5; public AudioStreamPlayer p; }
    readonly Dictionary<string, LoopW> loops = new();
    double now, duck = 1, duckTarget = 1, duckSec = 1.2;
    int busEffects, busUi, busAmb; readonly int[] busPan = new int[5];
    readonly Random rnd = new();

    public bool Ready => buffers.Count > 0;

    public override void _Ready()
    {
        I = this;
        Prefs ??= Prefs.Load(ProjectSettings.GlobalizePath("user://prefs.json"));
        ProcessMode = ProcessModeEnum.Always;
        SetupBuses();
        if (Off) return;
        var ids = PRIORITY.Concat(Sounds.ALL.Keys.Where(k => !PRIORITY.Contains(k))).Where(id => Sounds.ALL[id].alias == null).ToList();
        Task.Run(() =>
        {
            foreach (var id in ids)
            {
                try { rendered.Enqueue((id, Sounds.Render(id))); }
                catch (Exception e) { GD.PushWarning($"sound {id}: {e.Message}"); }
            }
        });
    }

    int Bus(string name, string send)
    {
        int i = AudioServer.GetBusIndex(name);
        if (i < 0) { AudioServer.AddBus(); i = AudioServer.BusCount - 1; AudioServer.SetBusName(i, name); }
        AudioServer.SetBusSend(i, send);
        return i;
    }
    void SetupBuses()
    {
        if (AudioServer.GetBusEffectCount(0) == 0)
            AudioServer.AddBusEffect(0, new AudioEffectCompressor { Threshold = -14, Ratio = 4, AttackUs = 5000, ReleaseMs = 250 });
        busEffects = Bus("Effects", "Master");
        busUi = Bus("Interface", "Effects");
        busAmb = Bus("Ambience", "Master");
        for (int k = 0; k < PANS.Length; k++)
        {
            busPan[k] = Bus("Pan" + k, "Effects");
            if (PANS[k] != 0 && AudioServer.GetBusEffectCount(busPan[k]) == 0) AudioServer.AddBusEffect(busPan[k], new AudioEffectPanner { Pan = PANS[k] });
        }
    }

    static AudioStreamWav Wav(float[] x, bool loop)
    {
        var bytes = new byte[x.Length * 2];
        for (int i = 0; i < x.Length; i++) { short v = (short)Math.Clamp((int)Math.Round(x[i] * 32767), -32768, 32767); bytes[2 * i] = (byte)v; bytes[2 * i + 1] = (byte)(v >> 8); }
        var w = new AudioStreamWav { Format = AudioStreamWav.FormatEnum.Format16Bits, MixRate = Dsp.SR, Stereo = false, Data = bytes };
        if (loop) { w.LoopMode = AudioStreamWav.LoopModeEnum.Forward; w.LoopBegin = 0; w.LoopEnd = x.Length; }
        return w;
    }

    static float Curve(double v) => (float)Math.Pow(Math.Clamp(v, 0, 1), 2);
    static float Db(double lin) => lin <= 0.0001 ? -80f : (float)(20 * Math.Log10(lin));

    public override void _Process(double delta)
    {
        now += delta;
        // newly rendered sounds (a few per frame); aliases share the buffers
        for (int k = 0; k < 3 && rendered.TryDequeue(out var r); k++)
        {
            var def = Sounds.ALL[r.id];
            var arr = r.vars.Select(v => Wav(v, def.loop)).ToArray();
            buffers[r.id] = arr;
            foreach (var (aid, d) in Sounds.ALL) if (d.alias == r.id) buffers[aid] = d.loop == def.loop ? arr : r.vars.Select(v => Wav(v, d.loop)).ToArray();
        }
        if (Check && buffers.Count == Sounds.ALL.Count)
        {
            Check = false; int n = 0;
            foreach (var (id, d) in Sounds.ALL) { if (d.loop) Loop(id, 1, 0.2); else { lastPlay.Clear(); active.Clear(); Start(id, 1, 0.5f, 1); } n++; }
            GD.Print($"soundcheck: {n} sounds loaded in {now:F1} s, {pool.Count} voices, {loops.Count} loops, buses {AudioServer.BusCount}");
            GetTree().CreateTimer(1.0).Timeout += () => { GD.Print($"soundcheck: playing {pool.Count(x => x.Playing)} one-shots, {loops.Values.Count(w => w.p != null && w.p.Playing)} loops"); GetTree().Quit(); };
        }
        // volumes (1.4.7: slider value squared); sound stops while the window is minimized
        var p = Prefs;
        bool hidden = DisplayServer.WindowGetMode() == DisplayServer.WindowMode.Minimized;
        AudioServer.SetBusVolumeDb(0, p.soundMuted || hidden ? -80 : Db(Curve(p.soundMaster)));
        AudioServer.SetBusVolumeDb(busEffects, Db(Curve(p.soundEffects)));
        AudioServer.SetBusVolumeDb(busUi, Db(Curve(p.soundInterface)));
        duck += (duckTarget - duck) * Math.Min(1, delta / Math.Max(0.05, duckSec / 3));
        AudioServer.SetBusVolumeDb(busAmb, Db(Curve(p.soundAmbience) * duck));
        // delayed one-shots
        for (int i = delayed.Count - 1; i >= 0; i--) if (delayed[i].at <= now) { var d = delayed[i]; delayed.RemoveAt(i); Start(d.id, d.vol, d.pan, d.rate); }
        // loops ramp toward their level and stop once silent
        foreach (var (id, w) in loops.ToList())
        {
            if (w.p == null) { if (w.level > 0.001 && buffers.ContainsKey(id)) StartLoop(id, w); else if (w.level <= 0.001) loops.Remove(id); continue; }
            w.cur += (w.level - w.cur) * Math.Min(1, delta / Math.Max(0.05, w.fade / 3));
            w.p.VolumeDb = Db(w.cur * Sounds.ALL[id].vol);
            if (w.level <= 0.001 && w.cur < 0.002) { w.p.Stop(); w.p.QueueFree(); loops.Remove(id); }
        }
    }

    /// <summary>Play a one-shot. vol 0..1, pan -1..1, rate, delay (s).</summary>
    public static void Play(string id, double vol = 1, double pan = 0, double rate = 1, double delay = 0)
    {
        var s = I; if (s == null || Off || Prefs.soundMuted) return;
        if (delay > 0) { s.delayed.Add((s.now + delay, id, (float)vol, (float)pan, (float)rate)); return; }
        s.Start(id, (float)vol, (float)pan, (float)rate);
    }
    void Start(string id, float vol, float pan, float rate)
    {
        if (!Sounds.ALL.TryGetValue(id, out var def) || !buffers.TryGetValue(id, out var bufs)) return;
        int voices = pool.Count(x => x.Playing);
        if (active.GetValueOrDefault(id) >= def.lim || voices >= MAX_VOICES) return;
        if (now - lastPlay.GetValueOrDefault(id, -1) < MIN_GAP) return;
        lastPlay[id] = now;
        var pl = pool.FirstOrDefault(x => !x.Playing);
        if (pl == null) { pl = new AudioStreamPlayer(); AddChild(pl); pool.Add(pl); pl.Finished += () => Done(pl); }
        else if (pl.HasMeta("sid")) Done(pl);
        pl.Stream = bufs[rnd.Next(bufs.Length)];
        pl.PitchScale = rate * (def.loop ? 1 : 1 + (float)(rnd.NextDouble() - 0.5) * 0.07f);
        pl.VolumeDb = Db(Math.Max(0, vol) * def.vol);
        int pk = (int)Math.Round((Math.Clamp(pan, -1, 1) + 1) * 2);
        pl.Bus = def.bus == "ui" ? "Interface" : def.bus == "amb" ? "Ambience" : "Pan" + pk;
        pl.SetMeta("sid", id);
        active[id] = active.GetValueOrDefault(id) + 1;
        pl.Play();
    }
    void Done(AudioStreamPlayer pl)
    {
        if (!pl.HasMeta("sid")) return;
        var id = (string)pl.GetMeta("sid"); pl.RemoveMeta("sid");
        active[id] = Math.Max(0, active.GetValueOrDefault(id) - 1);
    }

    /// <summary>Keep a looping sound at a level (0 fades it out and stops it). Call as often as you like; it only ramps.</summary>
    public static void Loop(string id, double level, double fade = 1.5)
    {
        var s = I; if (s == null || Off) return;
        if (!s.loops.TryGetValue(id, out var w)) { if (level <= 0.001) return; w = new LoopW(); s.loops[id] = w; }
        w.level = level; w.fade = fade;
    }
    void StartLoop(string id, LoopW w)
    {
        var def = Sounds.ALL[id];
        var pl = new AudioStreamPlayer { Stream = buffers[id][0], Bus = def.bus == "amb" ? "Ambience" : "Effects", VolumeDb = -80 };
        AddChild(pl); w.p = pl; w.cur = 0;
        pl.Play((float)(rnd.NextDouble() * ((AudioStreamWav)pl.Stream).GetLength()));   // random start so repeats don't line up
    }
    public static bool LoopOn(string id) => I != null && I.loops.TryGetValue(id, out var w) && w.level > 0.001;
    public static void StopLoops(string prefix = "") { if (I == null) return; foreach (var id in I.loops.Keys.ToList()) if (id.StartsWith(prefix)) Loop(id, 0, 0.6); }
    /// <summary>0..1 multiplier on all ambience (pause fades it out).</summary>
    public static void DuckAmbience(double level, double sec = 1.2) { if (I == null) return; I.duckTarget = level; I.duckSec = sec; }

    // ---- interface clicks: every button in the tree gets a sound (meta "sfx": a sound id, or "none")
    public static void Hook(SceneTree tree) => tree.NodeAdded += n =>
    {
        if (n is not BaseButton b) return;
        b.Pressed += () =>
        {
            var sfx = b.HasMeta("sfx") ? (string)b.GetMeta("sfx") : null;
            if (sfx == "none") return;
            if (sfx != null) { Play(sfx); return; }
            Play("ui.click");
        };
        b.GuiInput += e => { if (b.Disabled && e is InputEventMouseButton mb && mb.Pressed && mb.ButtonIndex == MouseButton.Left) Play("ui.deny"); };
    };
}
