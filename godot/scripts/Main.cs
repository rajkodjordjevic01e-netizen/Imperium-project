using Godot;
using Imperium.Client;
using Imperium.Sim;

namespace Imperium.Game;

/// <summary>
/// Front-end root. Loads a save, starts the SimRunner (sim a few days ahead on its own thread) and advances the shown
/// day at the chosen speed (1.4.7 speeds: 1/3/8/20 days per second; keys 1-4, Space pauses). The map and top bar only
/// read DayView frames; nothing here touches the live World.
/// </summary>
public partial class Main : Node
{
    static readonly double[] SPEEDS = { 0, 1, 3, 8, 20 };

    SimRunner<DayView> runner;
    MapView map;
    TopBar bar;
    World world0;          // read-only use on this thread: map geometry and colours, fixed after load
    DayView shown;
    int speed = 1;
    double acc;
    string autoShot;       // --shot PATH: run a few days, save a screenshot, quit (cloud checks)
    int shotDays = 30;

    public override void _Ready()
    {
        var args = OS.GetCmdlineUserArgs();
        string savePath = null, seed = null, size = "large";
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--save" && i + 1 < args.Length) savePath = args[++i];
            else if (args[i] == "--shot" && i + 1 < args.Length) autoShot = args[++i];
            else if (args[i] == "--days" && i + 1 < args.Length) shotDays = int.Parse(args[++i]);
            else if (args[i] == "--speed" && i + 1 < args.Length) speed = int.Parse(args[++i]);
            else if (args[i] == "--seed" && i + 1 < args.Length) seed = args[++i];
            else if (args[i] == "--size" && i + 1 < args.Length) size = args[++i];
        }
        World world;
        if (savePath != null)
        {
            var bytes = System.IO.File.ReadAllBytes(savePath);
            world = BinSave.IsBinary(bytes) ? BinSave.Load(bytes) : JsSave.Import(System.Text.Encoding.UTF8.GetString(bytes));
        }
        else // no setup screen yet: a fresh observer world (C# world generation, identical to 1.4.7 for the same seed)
            world = NewGame.createGame(new NewGameOptions { seed = seed ?? System.DateTime.Now.Ticks.ToString("x"), size = size, numAI = 40, observer = true });
        world.simMode ??= "normal";
        // The map needs geometry and realm colours: copied once here before the sim thread owns the world.
        world0 = BinSave.Load(BinSave.Save(world));

        map = new MapView(); AddChild(map); map.Init(world0);
        bar = new TopBar(); AddChild(bar);
        bar.SpeedChanged += s => SetSpeed(s);

        DayView prev = null;
        runner = new SimRunner<DayView>(world, w => prev = DayView.Project(w, prev, -1), lead: 3);
        shown = runner.Invoke(w => DayView.Project(w, null, -1));
        map.Show(shown); bar.Show(shown, speed);
        SetSpeed(autoShot != null ? 4 : speed);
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
            if (acc > 3) acc = 3; // never try to catch up more than a few days after a hitch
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
        var img = GetViewport().GetTexture().GetImage();
        img.SavePng(path);
        GD.Print($"shot {path} day {shown.Day} {shown.Date} stalls {runner.Stalls} slowest tick {runner.MaxTickMs:F1} ms");
        GetTree().Quit();
    }

    public override void _ExitTree() => runner?.Dispose();
}
