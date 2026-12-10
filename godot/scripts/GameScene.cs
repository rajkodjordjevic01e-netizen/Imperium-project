using System;
using Godot;
using Imperium.Client;
using Imperium.Sim;

namespace Imperium.Game;

/// <summary>The running game: SimRunner (sim a few days ahead on its own thread), map, top bar. The shown day
/// advances at the chosen speed (1.4.7 speeds 1/3/8/20 days per second; keys 1-4, Space pauses). Nothing here
/// touches the live World: frames carry DayView copies, screens ask the runner with Invoke.</summary>
public partial class GameScene : Node
{
    static readonly double[] SPEEDS = { 0, 1, 3, 8, 20 };
    readonly World world;
    SimRunner<DayView> runner;
    MapView map;
    TopBar bar;
    DayView shown;
    int speed;
    double acc;
    string autoShot; int shotDays;

    public GameScene(World w, int speed, string autoShot, int shotDays) { world = w; this.speed = speed; this.autoShot = autoShot; this.shotDays = shotDays; }

    public override void _Ready()
    {
        // map geometry and realm colours: a private copy taken before the sim thread owns the world
        var geo = BinSave.Load(BinSave.Save(world));
        map = new MapView(); AddChild(map); map.Init(geo);
        bar = new TopBar(); AddChild(bar);
        bar.SpeedChanged += s => SetSpeed(s);
        DayView prev = null;
        runner = new SimRunner<DayView>(world, w => prev = DayView.Project(w, prev, -1), lead: 3);
        shown = runner.Invoke(w => DayView.Project(w, null, -1));
        map.Show(shown); bar.Show(shown, speed);
        SetSpeed(autoShot != null ? 4 : world.playerId != null ? 0 : speed);
    }

    void SetSpeed(int s)
    {
        speed = Mathf.Clamp(s, 0, 4);
        runner.Running = speed > 0;
        bar.Show(shown, speed);
    }

    public override void _UnhandledInput(InputEvent e)
    {
        if (e is InputEventKey k && k.Pressed && !k.Echo)
        {
            if (k.Keycode == Key.Space) SetSpeed(speed == 0 ? 1 : 0);
            else if (k.Keycode >= Key.Key1 && k.Keycode <= Key.Key4) SetSpeed((int)(k.Keycode - Key.Key0));
        }
    }

    public override void _Process(double delta)
    {
        if (speed > 0)
        {
            acc += delta * SPEEDS[speed];
            if (acc > 3) acc = 3;
            bool any = false;
            while (acc >= 1 && runner.TryTakeFrame(out var f))
            {
                acc -= 1; shown = f.View; any = true;
                if (f.Blocked) { SetSpeed(0); break; }
            }
            if (any) { map.Show(shown); bar.Show(shown, speed); }
        }
        if (autoShot != null && shown.Day >= shotDays) TakeShot();
    }

    async void TakeShot()
    {
        var path = autoShot; autoShot = null;
        SetSpeed(0);
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng(path);
        GD.Print($"shot {path} day {shown.Day} {shown.Date} stalls {runner.Stalls} slowest tick {runner.MaxTickMs:F1} ms");
        GetTree().Quit();
    }

    public override void _ExitTree() => runner?.Dispose();
}
