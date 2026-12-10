using System;
using Godot;
using Imperium.Client;
using Imperium.Client.Screens;
using Imperium.Sim;

namespace Imperium.Game;

/// <summary>The running game: SimRunner (sim a few days ahead on its own thread), map, top bar. The shown day
/// advances at the chosen speed (1.4.7 speeds 1/3/8/20 days per second; keys 1-4, Space pauses). Nothing here
/// touches the live World: frames carry DayView copies, screens ask the runner with Invoke.</summary>
public partial class GameScene : Node
{
    static readonly double[] SPEEDS = { 0, 1, 3, 8, 20 };
    public static string AutoSelect, AutoTab;   // cloud screenshots: "cap" or a province id; a province tab
    readonly World world;
    SimRunner<DayView> runner;
    MapView map;
    TopBar bar;
    SidePanel side;
    Toasts toasts;
    readonly UiCtx ctx = new();
    volatile int panelPid = -1;   // province whose panel the sim thread builds with each frame
    double panelAge;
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
        side = new SidePanel(); AddChild(side);
        toasts = new Toasts(); AddChild(toasts);
        ctx.Me = world.playerId;
        ctx.ActImpl = (name, f, okMsg) =>
        {
            runner.Post(name, w => { var (ok, why) = f(w); if (ok ? okMsg != null : why != null) ctx.Toasts.Enqueue((ok, ok ? okMsg : why)); });
            RebuildPanelNow();
        };
        ctx.RefreshImpl = RebuildPanelNow;
        ctx.SelectProvinceImpl = pid => { map.Selected = pid; SelectProvince(pid); };
        map.ProvinceClicked += SelectProvince;
        DayView prev = null;
        runner = new SimRunner<DayView>(world, w =>
        {
            var v = DayView.Project(w, prev, -1); prev = v;
            int pp = panelPid;
            if (pp >= 0) { v.Panel = ProvincePanel.Build(w, ctx, pp); v.PanelFor = pp; }
            return v;
        }, lead: 3);
        shown = runner.Invoke(w => DayView.Project(w, null, -1));
        map.Show(shown); bar.Show(shown, speed);
        SetSpeed(autoShot != null && AutoSelect == null ? 4 : world.playerId != null ? 0 : speed);
        if (AutoSelect != null)
        {
            int pid = AutoSelect == "cap" ? runner.Invoke(w => w.kingdoms[w.playerId ?? 0].capital) : int.Parse(AutoSelect);
            if (AutoTab != null) ctx.Tabs["prov"] = AutoTab;
            map.Selected = pid; SelectProvince(pid);
            if (autoShot != null) { shotDays = 0; }
        }
    }

    void SelectProvince(int pid)
    {
        panelPid = pid;
        RebuildPanelNow();
    }

    /// <summary>Build the open panel right away on the sim thread (selection, tab change, after an order).</summary>
    void RebuildPanelNow()
    {
        int pp = panelPid;
        if (pp < 0) { side.Show(null); return; }
        side.Show(runner.Invoke(w => ProvincePanel.Build(w, ctx, pp)));
        panelAge = 0;
    }

    void SetSpeed(int s)
    {
        speed = Mathf.Clamp(s, 0, 4);
        // days computed ahead: enough to hide a slow month start at this speed, small enough that orders apply soon
        runner.Lead = speed >= 4 ? 3 : speed == 3 ? 2 : 1;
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
        // live panel: refresh from the shown frame at most twice a second, never under a held mouse button
        panelAge += delta;
        if (panelPid >= 0 && shown.PanelFor == panelPid && shown.Panel != null && panelAge > 0.5 && !side.ButtonHeld) { side.Show(shown.Panel); panelAge = 0; }
        while (ctx.Toasts.TryDequeue(out var t)) toasts.Show(t.msg, t.ok);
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
