using System;
using System.Linq;
using Godot;
using Imperium.Client;
using Imperium.Client.Screens;
using Imperium.Sim;
using static Imperium.Client.U;

namespace Imperium.Game;

/// <summary>Application root: main menu -> new campaign setup -> game. Command line (after "--"): --save PATH,
/// --seed NAME [--size S] (observer world), --shot PNG --days N (cloud screenshots), --setup (open the setup page).</summary>
public partial class Main : Node
{
    Node current;
    string autoShot; int shotDays = 30; int speed = 1;

    public override void _Ready()
    {
        AddChild(new TipLayer());
        var args = OS.GetCmdlineUserArgs();
        string lang = null;
        string savePath = null, playAs = null, seed = null, size = "large"; bool setup = false, player = false;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--save" && i + 1 < args.Length) savePath = args[++i];
            else if (args[i] == "--shot" && i + 1 < args.Length) autoShot = args[++i];
            else if (args[i] == "--days" && i + 1 < args.Length) shotDays = int.Parse(args[++i]);
            else if (args[i] == "--speed" && i + 1 < args.Length) speed = int.Parse(args[++i]);
            else if (args[i] == "--seed" && i + 1 < args.Length) seed = args[++i];
            else if (args[i] == "--size" && i + 1 < args.Length) size = args[++i];
            else if (args[i] == "--setup") setup = true;
            else if (args[i] == "--lang" && i + 1 < args.Length) lang = args[++i];
            else if (args[i] == "--soundcheck") Sfx.Check = true;
            else if (args[i] == "--player") player = true;
            else if (args[i] == "--select" && i + 1 < args.Length) GameScene.AutoSelect = args[++i];
            else if (args[i] == "--tab" && i + 1 < args.Length) GameScene.AutoTab = args[++i];
            else if (args[i] == "--army") GameScene.AutoArmy = true;
            else if (args[i] == "--fleet") GameScene.AutoFleet = true;
            else if (args[i] == "--hover" && i + 1 < args.Length) { var xy = args[++i].Split(','); GameScene.AutoHover = new Vector2(float.Parse(xy[0]), float.Parse(xy[1])); }
            else if (args[i] == "--as" && i + 1 < args.Length) playAs = args[++i];
            else if (args[i] == "--naval") GameScene.AutoNaval = true;
            else if (args[i] == "--battle" && i + 1 < args.Length) { GameScene.AutoBattleOn = true; GameScene.AutoBattle = double.Parse(args[++i], System.Globalization.CultureInfo.InvariantCulture); }
            else if (args[i] == "--menu" && i + 1 < args.Length) GameScene.AutoMenu = args[++i];
            else if (args[i] == "--screen" && i + 1 < args.Length) GameScene.AutoScreen = args[++i];
            else if (args[i] == "--mode" && i + 1 < args.Length) GameScene.AutoMode = args[++i];
            else if (args[i] == "--zoom" && i + 1 < args.Length) GameScene.AutoZoom = float.Parse(args[++i], System.Globalization.CultureInfo.InvariantCulture);
            else if (args[i] == "--sub" && i + 1 < args.Length) GameScene.AutoSub = args[++i];
            else if (args[i] == "--march" && i + 1 < args.Length) GameScene.AutoMarch = int.Parse(args[++i]);
        }
        if (lang != null) { Sfx.Prefs ??= Prefs.Load(ProjectSettings.GlobalizePath("user://prefs.json")); Sfx.Prefs.lang = lang; }
        if (System.Environment.GetEnvironmentVariable("IMPERIUM_I18N_MISSING") != null) I18n.Missing = new();
        Lang.Set((Sfx.Prefs ??= Prefs.Load(ProjectSettings.GlobalizePath("user://prefs.json"))).lang);
        if (autoShot == null || System.Environment.GetEnvironmentVariable("IMPERIUM_DISPLAY") != null) Display.Init(GetWindow(), Sfx.Prefs); else Display.InitShot(GetWindow());
        Sfx.Off = autoShot != null && System.Environment.GetEnvironmentVariable("IMPERIUM_SOUND") == null; AddChild(new Sfx()); Sfx.Hook(GetTree());
        if (savePath != null)
        {
            var bytes = System.IO.File.ReadAllBytes(savePath);
            var lw = BinSave.IsBinary(bytes) ? BinSave.Load(bytes) : JsSave.Import(System.Text.Encoding.UTF8.GetString(bytes));
            // screenshots of late saves from a realm's seat: --as fleet (the realm with the most ships) or a realm id
            if (playAs == "fleet" && lw.fleets?.Count > 0) lw.playerId = lw.fleets.Values().GroupBy(f => f.owner).Where(g => g.Key >= 0).OrderByDescending(g => g.Sum(f => Fleets.shipCount(f))).First().Key;
            else if (playAs != null && int.TryParse(playAs, out var pk)) lw.playerId = pk;
            StartGame(lw);
        }
        else if (seed != null) StartGame(NewGame.createGame(new NewGameOptions { seed = seed, size = size, numAI = 40, observer = !player }));
        else if (setup) ShowSetup();
        else ShowMenu();
        if (autoShot != null && current is ScreenHost) ShotSoon();
    }

    string page = "menu";   // 2.0.2 Esc: menu = nothing, setup/load/settings = back to the menu, game = GameScene asks
    public override void _UnhandledInput(InputEvent e)
    {
        if (e is InputEventKey k && k.Pressed && !k.Echo && k.Keycode == Key.Escape && page != "menu" && page != "game") { GetViewport().SetInputAsHandled(); ShowMenu(); }
    }

    void Switch(Node n)
    {
        if (current != null) { RemoveChild(current); current.QueueFree(); }
        current = n; AddChild(n);
    }

    void ShowMenu()
    {
        // 1.4.7 menu "Continue": the newest save (autosave or manual)
        GameAudio.MenuAmbience(); page = "menu";
        var last = Imperium.Client.SaveStore.List(ProjectSettings.GlobalizePath("user://saves")).FirstOrDefault(x => !x.Legacy);
        Switch(new ScreenHost(() => ColC("menu",
            Title("IMPERIUM"),
            T("2.0 · medieval grand strategy", "muted"),
            Sep(),
            last != null ? Btn($"Continue: {last.Realm}{(last.Date != "" ? " · " + last.Date : "")}", () => ContinueFrom(last.Path), "primary") : null,
            Btn("New Campaign", ShowSetup, last == null ? "primary" : null),
            Btn("Load Game", ShowLoad),
            Btn("Settings", ShowSettings),
            Btn(I18n.LANGS.First(l => l.id == I18n.Lang).name + " ⇄", () =>
            {   // 1.4.7 quick switch: English -> Српски -> Srpski
                Sfx.Prefs.lang = I18n.Next(); Sfx.Prefs.Save(ProjectSettings.GlobalizePath("user://prefs.json")); Lang.Set(Sfx.Prefs.lang); ShowMenu();
            }, "small"),
            Btn("Quit", () => GetTree().Quit()))));
    }

    void ContinueFrom(string path)
    {
        World w;
        try { w = Imperium.Client.SaveStore.Load(path); } catch (Exception e) { GD.PushError("Continue failed: " + e.Message); ShowLoad(); return; }
        pendingLoad = w; CallDeferred(nameof(StartPending));
    }

    void ShowSettings()
    {
        page = "settings";
        var ctx = new UiCtx { SaveDir = ProjectSettings.GlobalizePath("user://saves"), Prefs = Sfx.Prefs };
        ScreenHost host = null;
        ctx.RefreshImpl = () => host?.Refresh();
        ctx.ApplyDisplayImpl = () => Display.Apply(Sfx.Prefs);
        ctx.SetLangImpl = id => Lang.Set(id);
        ctx.PlaySoundImpl = id => { if (Imperium.Client.Audio.Sounds.ALL[id].loop) Sfx.Loop(id, Sfx.LoopOn(id) ? 0 : 1, 0.5); else Sfx.Play(id); };
        host = new ScreenHost(() => Imperium.Client.Screens.SystemScreens.MenuSettings(ctx, ShowMenu));
        Switch(host);
    }

    void ShowLoad()
    {
        page = "load";
        var ctx = new UiCtx { SaveDir = ProjectSettings.GlobalizePath("user://saves") };
        ctx.LoadGameImpl = w => { pendingLoad = w; CallDeferred(nameof(StartPending)); };
        ScreenHost host = null;
        ctx.RefreshImpl = () => host?.Refresh();
        ctx.OpenFolderImpl = dir => { System.IO.Directory.CreateDirectory(dir); OS.ShellOpen(dir); };
        host = new ScreenHost(() => ColC("menu", Title("Load Game"), Imperium.Client.Screens.SystemScreens.SlotList(ctx, false),
            Row(Btn("Open saves folder", () => ctx.OpenFolderImpl(ctx.SaveDir)), Btn("Back", ShowMenu))));
        Switch(host);
    }

    void ShowSetup()
    {
        page = "setup";
        ScreenHost host = null;
        var s = new SetupScreen(() => host?.Refresh(), o => StartGame(NewGame.createGame(o)), ShowMenu);
        host = new ScreenHost(s.Build);
        Switch(host);
    }

    World pendingLoad;
    void StartPending() { var w = pendingLoad; pendingLoad = null; if (w != null) StartGame(w); }

    void StartGame(World w)
    {
        // a save loaded from inside the game replaces this scene once the click that asked for it has finished
        GameScene.StartGameHook = w2 => { pendingLoad = w2; CallDeferred(nameof(StartPending)); };
        w.simMode ??= "normal"; page = "game";
        GameScene.BackToMenuHook = () => CallDeferred(nameof(ShowMenu));
        var g = new GameScene(w, speed, autoShot, shotDays);
        Switch(g);
    }

    async void ShotSoon()
    {
        for (int i = 0; i < 5; i++) await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng(autoShot);
        GD.Print($"shot {autoShot}");
        GetTree().Quit();
    }
}
