using System;
using System.Collections.Generic;
using Godot;
using Imperium.Client;
using Imperium.Client.Screens;
using System.Linq;
using Imperium.Sim;

namespace Imperium.Game;

/// <summary>The running game: SimRunner (sim a few days ahead on its own thread), map, top bar. The shown day
/// advances at the chosen speed (1.4.7 speeds 1/3/8/20 days per second; keys 1-4, Space pauses). Nothing here
/// touches the live World: frames carry DayView copies, screens ask the runner with Invoke.</summary>
public partial class GameScene : Node
{
    static readonly double[] SPEEDS = { 0, 1, 3, 8, 20 };
    public static string AutoSelect, AutoTab;
    public static bool AutoArmy, AutoFleet; public static int AutoMarch;
    public static string AutoMenu, AutoSub;
    public static string AutoMode; public static float AutoZoom;   // screenshots: map mode, zoom toward the capital (pixels per cell)
    public static string AutoScreen;   // screenshots: open this screen (id or id:arg)   // screenshots: open the context menu ("cap", "foreign" or a province id), then a side menu by label   // screenshots: select the player's largest army, march it N hops   // cloud screenshots: "cap" or a province id; a province tab
    readonly World world;
    SimRunner<DayView> runner;
    MapView map;
    MapHud hud;
    TopBar bar;
    SidePanel side;
    Toasts toasts;
    MenuView menu;
    HubBar hubs;
    ScreenView screen;
    volatile string scrId; volatile int scrArg = -1; volatile bool screenDue;
    double screenAge;
    readonly System.Collections.Generic.Dictionary<string, string> lastTab = new();
    Dialogs dialogs;
    int speedBeforeDialog;
    readonly UiCtx ctx = new();
    volatile int panelPid = -1;   // province whose panel the sim thread builds with each frame
    volatile int panelFleet = -1; // selected fleet (wins over army and province)
    volatile int panelArmy = -1;  // selected army (its panel wins over the province's while it exists)
    double panelAge;
    DayView shown;
    int speed;
    double acc;
    string autoShot; int shotDays;

    public GameScene(World w, int speed, string autoShot, int shotDays) { world = w; this.speed = speed; this.autoShot = autoShot; this.shotDays = w.day + shotDays; }

    public override void _Ready()
    {
        // map geometry and realm colours: a private copy taken before the sim thread owns the world
        var geo = BinSave.Load(BinSave.Save(world));
        map = new MapView(); AddChild(map); map.Init(geo);
        hud = new MapHud(); hud.Init(map); AddChild(hud);
        hud.ModePicked += SetMapMode;
        hud.Found += (t, id) =>
        {
            if (t == "k") { ctx.MapRealm = id; id = runner.Invoke(w => w.kingdoms[id].capital); if (ctx.MapMode == "diplomatic") SetMapMode("diplomatic"); }
            map.CenterOn(id, 8); map.Selected = id; OnProvinceClick(id);
        };
        hud.Realms = () => shown?.Labels ?? System.Array.Empty<RealmLabel>();
        hud.Capital = world.playerId is int pk ? world.kingdoms[pk].capital : -1;
        bar = new TopBar(); AddChild(bar);
        bar.SpeedChanged += s => SetSpeed(s);
        side = new SidePanel(); AddChild(side);
        toasts = new Toasts(); AddChild(toasts);
        hubs = new HubBar(world.playerId != null); AddChild(hubs);
        hubs.HubPicked += OnHub; hubs.SoundToggled += () => SystemScreens.SavePrefs(ctx);
        screen = new ScreenView(); AddChild(screen);
        screen.TabPicked += t => OpenScreen(t, -1);
        screen.Closed += CloseScreen;
        menu = new MenuView(); AddChild(menu);
        dialogs = new Dialogs(); AddChild(dialogs);
        dialogs.OpenChanged += open => { Sfx.Play(open ? "ui.open" : "ui.close"); if (open) { speedBeforeDialog = speed; SetSpeed(0); } else if (speedBeforeDialog > 0) SetSpeed(speedBeforeDialog); };
        ctx.ClipboardImpl = t => ctx.Later(() => DisplayServer.ClipboardSet(t));
        ctx.ConfirmImpl = (t, x, ok, danger, f) => dialogs.Confirm(t, x, ok, danger, f);
        ctx.PromptImpl = (t, l, d, f) => dialogs.Prompt(t, l, d, f);
        ctx.OrderArmyImpl = OrderArmy;
        ctx.CenterOnImpl = pid => map.CenterOn(pid);
        ctx.OpenScreenImpl = OpenScreen;
        ctx.CloseScreenImpl = CloseScreen;
        ctx.Me = world.playerId;
        ctx.HasUi = true;
        ctx.SaveDir = ProjectSettings.GlobalizePath("user://saves");
        var lang0 = Sfx.Prefs?.lang;
        ctx.Prefs = Imperium.Client.Prefs.Load(ProjectSettings.GlobalizePath("user://prefs.json")); if (lang0 != null) ctx.Prefs.lang = lang0; Sfx.Prefs = ctx.Prefs;
        ctx.SetLangImpl = id => Lang.Set(id);
        ctx.ApplyDisplayImpl = () => Display.Apply(ctx.Prefs);
        ctx.NamesChangedImpl = () => { var names = runner.Invoke(w => w.provinces.Select(q => q.name).ToArray()); var g = map.Geo; for (int i = 0; i < names.Length && i < g.provinces.Count; i++) g.provinces[i].name = names[i]; SetMapMode(map.Mode); RebuildPanelNow(); RebuildScreenNow(); RefreshTopBar(); };
        ctx.LoadGameImpl = w => StartGameHook?.Invoke(w);
        ctx.OpenFolderImpl = dir => { System.IO.Directory.CreateDirectory(dir); OS.ShellOpen(dir); };
        ctx.DecisionDone = id => { skipPending = id; decisionOpen = false; dialogs.Close(); ShowNextDecision(); };
        ctx.ReviewImpl = () => { if (!decisionOpen && !dialogs.IsOpen) ShowNextDecision(true); };
        ctx.ActImpl = (name, f) =>
        {
            runner.Post(name, w => { var (ok, msg) = f(w); if (msg != null) ctx.Toasts.Enqueue((ok, msg)); SkipNotes(w); });
            RebuildPanelNow(); RebuildScreenNow(); RefreshTopBar();
        };
        ctx.RefreshImpl = () => { RebuildPanelNow(); RebuildScreenNow(); if (haltOpen && haltKind == 3 && battleView == null && navalView == null) { var n = runner.Invoke(w => BattlePrompts.Prisoners(w, ctx)); if (n != null) dialogs.ShowNode(n, 720); } };
        ctx.BattleChoiceImpl = OnBattleChoice;
        ctx.PlaySoundImpl = id => { if (Imperium.Client.Audio.Sounds.ALL[id].loop) Sfx.Loop(id, Sfx.LoopOn(id) ? 0 : 1, 0.5); else Sfx.Play(id); };
        ctx.OpenSettlementImpl = pid => ctx.Later(() => OpenSettlement(pid));
        ctx.PrisonersImpl = OnPrisoners;
        // may be called on the sim thread (inside an order): only set the field; _Process syncs the map
        ctx.SelectArmyImpl = id => { panelArmy = id; if (id >= 0) panelFleet = -1; if (id < 0) ctx.MoveMode = false; };
        ctx.SelectFleetImpl = id => { panelFleet = id; if (id >= 0) panelArmy = -1; if (id < 0) ctx.MoveMode = false; };
        ctx.SelectProvinceImpl = pid => { panelArmy = -1; panelFleet = -1; ctx.MoveMode = false; map.Selected = pid; SelectProvince(pid); };
        ctx.MoveModeImpl = on => { ctx.MoveMode = on; RebuildPanelNow(); };
        map.ProvinceClicked += OnProvinceClick;
        map.ArmyClicked += id => { ctx.MoveMode = false; panelArmy = id; panelFleet = -1; RebuildPanelNow(); };
        map.FleetClicked += id => { ctx.MoveMode = false; panelFleet = id; panelArmy = -1; RebuildPanelNow(); };
        map.RightClicked += OnRightClick;
        map.ProvinceDoubleClicked += OpenSettlement;
        DayView prev = null;
        SkipNotes(world);
        world.manualBattles = world.playerId != null && ctx.Prefs.askBattles;   // 1.4.7 app: the battle prompt (Settings can turn it off)
        runner = new SimRunner<DayView>(world, w =>
        {
            CollectNotes(w);
            gameAudio.Scan(w);
            var v = DayView.Project(w, prev, -1, ctx.MapMode, ctx.MapRealm); prev = v;
            v.TopBar = TopBarModel.Build(w, ctx, v.Focus);
            v.Halt = HaltOf(w);
            if (w.playerId != null && w.pending.Count > 0) { (v.PendingId, v.Decision) = Decisions.First(w, ctx, skipPending); v.PendingCount = w.pending.Count; }
            (v.Panel, v.PanelFor) = BuildPanel(w);
            if (screenDue && scrId is string sid)
            {
                int sa = scrArg; screenDue = false;
                (v.ScreenTitle, v.ScreenHead, v.ScreenBody) = BuildScreen(w, sid, sa); v.ScreenFor = sid + "|" + sa;
            }
            return v;
        }, lead: 3);
        if (AutoNaval) runner.Invoke(w => { BattlePrompts.ForgeSeaBattle(w); return 0; });
        if (AutoMode != null) ctx.MapMode = AutoMode;
        shown = runner.Invoke(w => { var v0 = DayView.Project(w, null, -1, ctx.MapMode, ctx.MapRealm); v0.TopBar = TopBarModel.Build(w, ctx, v0.Focus); return v0; });
        map.Show(shown); bar.Show(shown, speed);
        SetMapMode(ctx.MapMode);
        if (AutoZoom > 0 && hud.Capital >= 0) map.CenterOn(hud.Capital, AutoZoom);
        SetSpeed(autoShot != null && AutoSelect == null ? 4 : world.playerId != null ? 0 : speed);
        if (autoShot == null && world.playerId != null && shown.Day == 0) OpenScreen("help", -1);   // 1.4.7: a new campaign opens How to Play
        if (AutoSelect != null)
        {
            int pid = AutoSelect == "cap" ? runner.Invoke(w => w.kingdoms[w.playerId ?? 0].capital)
                : AutoSelect == "own" ? runner.Invoke(w => { var K = w.kingdoms[w.playerId ?? 0]; return K.provinces.FirstOrDefault(q => q != K.capital, K.capital); })
                : int.Parse(AutoSelect);
            if (AutoTab != null) ctx.Tabs["prov"] = AutoTab;
            map.Selected = pid; SelectProvince(pid);
            if (autoShot != null) { shotDays = 0; }
        }
        if (AutoScreen != null && AutoScreen.StartsWith("settlement"))
        {   // screenshots: --screen settlement (the player's capital) or settlement:<province id>
            var sp = AutoScreen.Split(':');
            OpenSettlement(sp.Length > 1 ? int.Parse(sp[1]) : runner.Invoke(w => w.kingdoms[w.playerId ?? 0].capital));
            if (autoShot != null) shotDays = 0;
        }
        else if (AutoScreen != null && AutoScreen != "decision")
        {
            var parts = AutoScreen.Split(':');
            int arg = parts.Length < 2 ? -1 : parts[1] == "known"   // first realm the player knows
                ? runner.Invoke(w => w.kingdoms.FirstOrDefault(k => k.alive && k.id >= 0 && k.id != w.playerId && w.K(w.playerId)?.knownKingdoms?[k.id] == true)?.id ?? -1)
                : int.Parse(parts[1]);
            OpenScreen(parts[0], arg);
        }
        if (AutoFleet)
        {   // screenshots: the largest fleet (the player's if any)
            var (fid, loc) = runner.Invoke(w =>
            {
                var f = w.fleets?.Values().OrderByDescending(x => (x.owner == w.playerId ? 1e6 : 0) + Fleets.shipCount(x)).FirstOrDefault();
                return f == null ? (-1, -1) : (f.id, f.loc);
            });
            if (fid >= 0) { panelFleet = fid; map.CenterOn(loc, 10); RebuildPanelNow(); }
        }
        if (AutoMenu != null)
        {
            int pid = runner.Invoke(w =>
            {
                var K = w.kingdoms[w.playerId ?? 0];
                if (AutoMenu == "cap") return K.capital;
                if (AutoMenu == "own") foreach (var q in K.provinces) if (q != K.capital) return q;
                if (AutoMenu == "foreign")
                    foreach (var q in K.provinces) foreach (var n in w.provinces[q].neighbors) if (w.provinces[n.id].owner is int o && o != K.id) return n.id;
                return int.Parse(AutoMenu);
            });
            menu.Open(runner.Invoke(w => ContextMenu.Build(w, ctx, pid)), new Vector2(560, 160));
            if (AutoSub != null) menu.CallDeferred(MenuView.MethodName.OpenSub, AutoSub);
        }
        if (AutoArmy)
        {
            int aid = runner.Invoke(w =>
            {
                if (w.playerId is not int me) return -1;
                var a = Armies.byOwner(w, me).OrderByDescending(x => Combat.unitCount(x.units)).FirstOrDefault();
                if (a == null) return -1;
                if (AutoMarch > 0)
                {   // a province AutoMarch hops away along the neighbour graph
                    int at = a.loc; var seen = new System.Collections.Generic.HashSet<int> { at };
                    for (int i = 0; i < AutoMarch; i++) { var nx = w.provinces[at].neighbors.Select(n => n.id).FirstOrDefault(id => !seen.Contains(id) && (w.provinces[id].owner == me || w.provinces[id].owner == null), -1); if (nx < 0) break; seen.Add(nx); at = nx; }
                    var r = Armies.orderMove(w, a, at); GD.Print($"auto march to {w.provinces[at].name}: {r.ok} {r.reason} {r.days}");
                }
                return a.id;
            });
            if (aid >= 0) { panelArmy = aid; map.SelectedArmy = aid; RebuildPanelNow(); }
        }
    }

    void SelectProvince(int pid)
    {
        panelPid = pid;
        RebuildPanelNow();
    }

    void OnProvinceClick(int pid)
    {
        if (ctx.MoveMode && panelFleet >= 0 && pid >= 0) { OrderFleet(panelFleet, pid); ctx.MoveMode = false; map.Selected = panelPid; return; }
        if (ctx.MoveMode && panelArmy >= 0 && pid >= 0) { OrderArmy(panelArmy, pid); ctx.MoveMode = false; map.Selected = panelPid; return; }
        panelArmy = -1; panelFleet = -1; ctx.MoveMode = false;
        SelectProvince(pid);
    }

    /// <summary>1.4.7 app.onMapRightClick: with one of your armies selected, march there (attacking if it isn't yours).</summary>
    /// <summary>With nothing of yours selected, the province's context menu (1.4.7 mapContextMenu).</summary>
    void OnRightClick(int pid, int army, Vector2 at)
    {
        int sel = panelArmy, fsel = panelFleet;
        if (fsel >= 0 && pid >= 0 && runner.Invoke(w => w.fleets?[fsel]?.owner == w.playerId)) { OrderFleet(fsel, pid); ctx.MoveMode = false; return; }
        if (sel >= 0 && pid >= 0 && runner.Invoke(w => w.armies[sel]?.owner == w.playerId)) { OrderArmy(sel, pid); ctx.MoveMode = false; return; }
        if (pid < 0) return;
        menu.Open(runner.Invoke(w => ContextMenu.Build(w, ctx, pid)), at); Sfx.Play("ui.tab", 0.6);
    }

    void OrderFleet(int fid, int pid) => ctx.ActMsg("sail", w =>
    {
        var f = w.fleets?[fid]; if (f == null || f.owner != w.playerId) return (false, null);
        var r = Fleets.orderSail(w, f, pid);
        return (r.ok, r.ok ? $"{f.name} sailing to {w.provinces[pid].name} ({Imperium.Core.Js.Str(((Fleets.SailRes)r).days)} days)." : r.reason);
    });

    void OrderArmy(int aid, int pid) => ctx.ActMsg("move", w =>
    {
        var a = w.armies[aid]; if (a == null || a.owner != w.playerId) return (false, null);
        var p = w.provinces[pid];
        var t = p.owner != a.owner ? new ArmiesTask { type = "attack", target = pid } : null;
        if (t != null) a.stance = "attack";
        var r = Armies.orderMove(w, a, pid, t);
        return (r.ok, r.ok ? $"{a.name} marching to {p.name} ({Imperium.Core.Js.Str(r.days)} days)." : r.reason);
    });

    /// <summary>The open panel and its key, built on the sim thread: the selected army's, else the province's.</summary>
    (Imperium.Client.UNode, long) BuildPanel(World w)
    {
        int fid = panelFleet;
        if (fid >= 0)
        {
            var n = FleetPanel.Build(w, ctx, fid);
            if (n != null) return (n, -1_000_000 - fid);
            panelFleet = -1;
        }
        int aid = panelArmy;
        if (aid >= 0)
        {
            var n = ArmyPanel.Build(w, ctx, aid);
            if (n != null) return (n, -2 - aid);
            panelArmy = -1;
        }
        int pp = panelPid;
        return pp >= 0 ? (ProvincePanel.Build(w, ctx, pp), pp) : (null, -1);
    }

    // ------------------------------------------------------------------ screens (hubs)
    (string, Imperium.Client.UNode, Imperium.Client.UNode) BuildScreen(World w, string id, int arg) =>
        (Hubs.TitleOf(w, id, arg), Hubs.BuildHeader(w, ctx, id, arg), Hubs.Build(w, ctx, id, arg));

    void OpenScreen(string id, int arg)
    {
        menu.Close();
        var hub = Hubs.HubOf(id);
        if (hub != null && hub.Tabs.Any(t => t.id == id)) lastTab[hub.Id] = id;
        if (scrId == null) Sfx.Play("ui.open", 0.8); else if (scrId != id) Sfx.Play("ui.tab");
        scrId = id; scrArg = arg;
        screen.Open(id, arg, world.playerId != null);
        hubs.Mark(hub?.Id ?? id);
        if (Hubs.Screens.TryGetValue(id, out var d) && d.OnOpen != null) d.OnOpen(ctx, arg);
        RebuildScreenNow();
    }

    /// <summary>After an order while paused: the top bar shows its effect at once.</summary>
    void RefreshTopBar()
    {
        if (speed > 0 || shown == null) return;
        var v = shown.Copy(); v.TopBar = runner.Invoke(w => TopBarModel.Build(w, ctx, v.Focus)); shown = v;
        bar.Show(shown, speed);
    }

    /// <summary>1.4.7 app.setMapMode: repaint at once (also while paused) with a palette built between days.</summary>
    void SetMapMode(string m)
    {
        ctx.MapMode = m; map.Mode = m;
        var (pal, labels, legend, trade) = runner.Invoke(w =>
        {
            using var _ro = Imperium.Core.ReadScope.Enter();
            int dm = ctx.MapRealm >= 0 && ctx.MapRealm < w.kingdoms.Count ? ctx.MapRealm : w.playerId ?? 0;
            var (p, l) = MapModes.Build(w, m, dm);
            return (p, l, MapModes.Legend(w, m), m is "economic" or "diplomatic" ? DayView.TradeLines(w) : null);
        });
        hud.SetMode(m, legend);
        var v = shown.Copy(); v.MapPal = pal; v.Labels = labels; v.MapSig = null; v.Trade = trade; shown = v;
        map.Show(shown);
    }

    void CloseScreen() { if (scrId != null) Sfx.Play("ui.close", 0.8); scrId = null; screen.Close(); hubs.Mark(null); }

    void OnHub(string hubId)
    {
        var hub = Hubs.All.FirstOrDefault(h => h.Id == hubId);
        if (hub == null) { OpenScreen(hubId, -1); return; }   // saves, settings
        if (scrId != null && Hubs.HubOf(scrId)?.Id == hubId) { CloseScreen(); return; }
        var tabs = Hubs.TabsFor(hub, world.playerId != null);
        if (tabs.Length == 0) return;
        OpenScreen(lastTab.TryGetValue(hubId, out var t) ? t : tabs[0].id, -1);
    }

    void RebuildScreenNow()
    {
        if (scrId is not string sid) return;
        int sa = scrArg;
        var (t, h, b) = runner.Invoke(w => BuildScreen(w, sid, sa));
        screen.Show(t, h, b);
        screenAge = 0;
    }

    long SelKey => panelFleet >= 0 ? -1_000_000 - panelFleet : panelArmy >= 0 ? -2 - panelArmy : panelPid;

    /// <summary>Build the open panel right away on the sim thread (selection, tab change, after an order).</summary>
    void RebuildPanelNow()
    {
        var (n, _) = runner.Invoke(BuildPanel);
        side.Show(n);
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
            if (k.CtrlPressed && k.ShiftPressed && k.Keycode == Key.D) OpenScreen("dev", map.Selected >= 0 ? map.Selected : panelPid);   // developer mode (1.4.7 devpanel)
            else if (k.ShiftPressed && k.Keycode >= Key.Key0 && k.Keycode <= Key.Key9)
            {   // map modes Shift+1-0 (1.4.7: Diplomacy is Shift+5)
                int i = ((int)(k.Keycode - Key.Key0) + 9) % 10;
                if (i < MapModes.All.Length) SetMapMode(MapModes.All[i].id);
            }
            else if (k.Keycode == Key.Space) SetSpeed(speed == 0 ? 1 : 0);
            else if (k.Keycode == Key.Escape && ctx.MoveMode) { ctx.MoveMode = false; RebuildPanelNow(); }
            else if (k.Keycode == Key.Escape && scrId != null) CloseScreen();
            else if (k.Keycode == Key.Escape && !dialogs.IsOpen && !menu.IsOpen && battleView == null && navalView == null)
            {   // 2.0.2: Esc with nothing open asks to leave for the main menu
                dialogs.Confirm("Back to main menu", "Leave this campaign and return to the main menu? Anything since your last save is lost.", "Main menu", true, () => BackToMenuHook?.Invoke());
            }
            else if (Hubs.All.FirstOrDefault(h => h.Key == k.Keycode.ToString()) is Hub hb) OnHub(hb.Id);
            else if (ScreenKeys.TryGetValue(k.Keycode, out var sk) && (world.playerId != null || sk == "help"))
            {   // 1.4.7 hotkeys: E economy, B construction, R research, T market, H help (toggle)
                if (scrId == sk) CloseScreen(); else OpenScreen(sk, -1);
            }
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
                if (f.Blocked && runner.Invoke(w => w.pendingBattle != null || w.pendingNaval != null)) { SetSpeed(0); break; }
            }
            if (any) { map.Show(shown); bar.Show(shown, speed); }
        }
        // live panel: refresh from the shown frame at most twice a second, never under a held mouse button
        panelAge += delta;
        if (map.SelectedArmy != panelArmy) { map.SelectedArmy = panelArmy; }
        if (map.SelectedFleet != panelFleet) { map.SelectedFleet = panelFleet; }
        if (shown.PanelFor == SelKey && shown.Panel != null && panelAge > 0.5 && !side.Busy) { side.Show(shown.Panel); panelAge = 0; }
        // open screen: ask the sim thread for a fresh build at most twice a second; show it when its frame arrives
        screenAge += delta;
        if (scrId != null && screenAge > 0.5 && !screen.Busy && speed > 0) { screenDue = true; screenAge = 0; }
        if (scrId != null && shown.ScreenFor == scrId + "|" + scrArg && shown.ScreenBody != null && !screen.Busy) { screen.Show(shown.ScreenTitle, shown.ScreenHead, shown.ScreenBody); shown.ScreenBody = null; }
        hud.SetRightInset(side.Open ? 400 : 0);
        while (ctx.Toasts.TryDequeue(out var t)) toasts.Show(t.msg, t.ok);
        ShowNotes(); hubs.SetSound();
        gameAudio.Tick(delta, shown.Day, speed == 0 || dialogs.IsOpen || battleView != null || navalView != null, map);
        while (ctx.UiQueue.TryDequeue(out var job)) job();
        // 1.1: a battle involving the player, a sea battle, prisoners -> pause and ask
        if (!haltOpen && battleView == null && navalView == null && shown.Halt > 0 && !dialogs.IsOpen && !decisionOpen && (autoShot == null || (AutoBattleOn && shown.Halt <= 2)))
        {
            ShowHalt();
            if (autoShot != null) { if (AutoBattle > 0) OnBattleChoice(true); TakeShot(); return; }
        }
        // 1.4.7 pending decisions: pause and ask (Settings can turn the pause off; the Diplomacy list has Review)
        if (!decisionOpen && !haltOpen && battleView == null && navalView == null && !dialogs.IsOpen && shown.PendingId >= 0 && shown.PendingId != skipPending && shown.Decision != null && ctx.Prefs.pauseOnEvents && autoShot == null)
        { decisionOpen = true; dialogs.ShowNode(shown.Decision); }
        Autosave();
        if (autoShot != null && shown.Day >= shotDays && !AutoBattleOn) TakeShot();
    }

    // ---- 1.4.7 notifications: new notes become clickable toasts when their day is shown; research done / major war pause
    int lastNote;   // sim thread only
    readonly GameAudio gameAudio = new();
    readonly System.Collections.Concurrent.ConcurrentQueue<(int day, string text, string kind, string type, int pid)> noteQ = new();
    /// <summary>The player's own action needs no toast (1.4.7 app.act).</summary>
    void SkipNotes(World w) { if (w.notes.Count > 0) lastNote = Math.Max(lastNote, w.notes[^1].id); }
    void CollectNotes(World w)
    {
        if (w.notes.Count == 0 || w.notes[^1].id <= lastNote) return;
        int i = w.notes.Count; while (i > 0 && w.notes[i - 1].id > lastNote) i--;
        if (w.playerId != null)
            for (int j = Math.Max(i, w.notes.Count - 4); j < w.notes.Count; j++)
            { var n = w.notes[j]; noteQ.Enqueue((w.day, n.text, n.kind, n.type, n.data != null && n.data.Has("pid") ? (int)n.data["pid"] : -1)); }
        if (w.playerId != null) for (int j = i; j < w.notes.Count; j++)
            { var n = w.notes[j]; if ((n.type == "research" && ctx.Prefs.pauseOnResearch) || (n.type == "war" && n.kind == "major" && ctx.Prefs.pauseOnWar)) { pauseAt = w.day; break; } }
        lastNote = w.notes[^1].id;
    }
    volatile int pauseAt = -1;
    void ShowNotes()
    {
        while (noteQ.TryPeek(out var n) && n.day <= shown.Day)
        {
            noteQ.TryDequeue(out _);
            Action click = n.type == "research" ? () => OpenScreen("research", -1) : n.pid >= 0 ? () => { map.CenterOn(n.pid); map.Selected = n.pid; SelectProvince(n.pid); } : null;
            toasts.Note(n.type == "research" ? n.text + " Click to choose the next." : n.text, n.kind, click);
        }
        if (pauseAt >= 0 && shown.Day >= pauseAt && autoShot == null) { pauseAt = -1; if (speed > 0) SetSpeed(0); }
    }

    static readonly Dictionary<Key, string> ScreenKeys = new() { [Key.E] = "economy", [Key.B] = "build", [Key.R] = "research", [Key.T] = "market", [Key.H] = "help" };

    volatile int skipPending = -1;   // answered, until the sim has removed it
    bool decisionOpen;
    void ShowNextDecision(bool withDeferred = false)
    {
        var (id, node) = runner.Invoke(w => Decisions.First(w, ctx, -1, withDeferred));
        if (id >= 0 && node != null) { decisionOpen = true; dialogs.ShowNode(node); }
    }

    // ---- 1.1 battles: the prompt, the tactical battlefield, prisoners (1.4.7 app.showBattlePrompt / battleview.js)
    static byte HaltOf(World w) => (byte)(w.pendingBattle != null ? 1 : w.pendingNaval != null ? 2 : w.pendingPrisoners != null ? 3 : 0);
    bool haltOpen; int haltKind; BattleView battleView;

    void ShowHalt()
    {
        var (kind, node) = runner.Invoke(w =>
        {
            var k = HaltOf(w);
            var n = k == 1 ? BattlePrompts.Battle(w, ctx) : k == 2 ? BattlePrompts.Naval(w, ctx) : k == 3 ? BattlePrompts.Prisoners(w, ctx) : null;
            if (n == null && k == 1) w.pendingBattle = null;   // the armies are gone: nothing to fight (1.4.7 battlePrompt)
            if (n == null && k == 2) w.pendingNaval = null;
            if (n == null && k == 3) w.pendingPrisoners = null;
            return (k, n);
        });
        if (node == null) { var v = shown.Copy(); v.Halt = 0; shown = v; return; }
        SetSpeed(0);
        haltOpen = true; haltKind = kind;
        dialogs.ShowNode(node, 720);
    }

    void OnBattleChoice(bool manual)
    {
        dialogs.Close();
        if (haltKind == 2)
        {
            var sea = manual ? runner.Invoke(w => BattlePrompts.MakeNaval(w)) : default;
            if (sea.b == null) { ResolveNaval(null); return; }
            navalView = new NavalView(sea.b, sea.me, sea.title, r => { navalView = null; ResolveNaval(r); });
            AddChild(navalView);
            if (AutoBattle > 0) navalView.Advance(AutoBattle);
            return;
        }
        if (!manual) { ResolveBattle(null); return; }
        var setup = runner.Invoke(w => BattlePrompts.MakeBattle(w));
        if (setup.b == null) { ResolveBattle(null); return; }
        battleView = new BattleView(setup.b, setup.me, setup.flags, setup.title, setup.sub, ctx.Prefs.battleColors != "flag", res => { battleView = null; ResolveBattle(res); });
        AddChild(battleView);
        if (AutoBattle > 0) battleView.Advance(AutoBattle);
    }

    NavalView navalView;
    void ResolveNaval(Fleets.NavalResult result) =>
        ResolveHalt("naval", w => { var res = ContextMenu.WithRng(w, rng => Fleets.resolvePendingNaval(w, rng, result)); AfterBattle(w, res); });

    void ResolveBattle(BattleReport result) =>
        ResolveHalt("battle", w => { var res = ContextMenu.WithRng(w, rng => Armies.resolvePendingBattle(w, rng, result)); AfterBattle(w, res); });

    void OnPrisoners(string soldiers, string general)
    {
        dialogs.Close();
        ResolveHalt("prisoners", w =>
        {
            var cur = w.pendingPrisoners; w.pendingPrisoners = null;
            if (cur != null) ContextMenu.WithRng(w, rng => { Prisoners.resolvePrisoners(w, cur, new Prisoners.Choice { soldiers = soldiers, general = general }, rng); return 0; });
        });
    }

    /// <summary>Settle the waiting battle or prisoners on the sim thread, refresh the map and panels, then ask about the next one (prisoners follow a won battle).</summary>
    void ResolveHalt(string name, Action<World> act)
    {
        runner.Post(name, w => { act(w); SkipNotes(w); });
        haltOpen = false;
        shown = runner.Invoke(w => { var v = DayView.Project(w, null, -1, ctx.MapMode, ctx.MapRealm); v.TopBar = TopBarModel.Build(w, ctx, v.Focus); v.Halt = HaltOf(w); return v; });
        SetMapMode(ctx.MapMode);
        bar.Show(shown, speed);
        RebuildPanelNow(); RebuildScreenNow();
        if (shown.Halt > 0) ShowHalt();
    }

    /// <summary>battleview.js afterBattle: a Victory/Defeat note that opens the report, and the report itself.</summary>
    void AfterBattle(World w, BattleReport res)
    {
        if (res == null) return;
        var rep = w.reports.LastOrDefault(r => r.id == res.reportId);
        bool won = (res.winner == "attacker") == (rep?.attK == w.playerId);
        string text = $"{(won ? "Victory" : "Defeat")}{(res.water != null ? " at sea." : $": {res.reason}")}";
        int? id = res.reportId;
        ctx.Later(() =>
        {
            toasts.Note(text, won ? "good" : "warning", id != null ? () => OpenScreen("report", id.Value) : null);
            if (id != null) OpenScreen("report", id.Value);
        });
    }

    /// <summary>Screenshots: open the battle prompt / battlefield (seconds of battle to run first).</summary>
    public static double AutoBattle; public static bool AutoBattleOn, AutoNaval;

    /// <summary>1.4.7 settlement.js openSettlement: the province's town as an isometric parchment drawing; hover a building to name it.</summary>
    void OpenSettlement(int pid)
    {
        menu.Close();
        var sc = runner.Invoke(w => Settlement.Build(w, pid));
        var (kname, kflag) = sc.owner is int o ? runner.Invoke(w => (w.kingdoms[o].name, w.kingdoms[o].flag)) : (null, null);
        var col = new VBoxContainer(); col.AddThemeConstantOverride("separation", 6);
        var head = new HBoxContainer(); head.AddThemeConstantOverride("separation", 10);
        var t = new Label { Text = sc.title, SizeFlagsHorizontal = Control.SizeFlags.ExpandFill }; t.AddThemeFontSizeOverride("font_size", UiTheme.H2); t.AddThemeColorOverride("font_color", UiTheme.Gold2);
        head.AddChild(t);
        if (kname != null) { head.AddChild(new TextureRect { Texture = UiView.Tex(FlagArt.Render(kflag, 27, 18)), StretchMode = TextureRect.StretchModeEnum.KeepCentered }); head.AddChild(new Label { Text = kname }); }
        else { var l = new Label { Text = sc.ownerText }; l.AddThemeColorOverride("font_color", UiTheme.Muted); head.AddChild(l); }
        var close = new Button { Text = "✕ Close", FocusMode = Control.FocusModeEnum.None }; close.Pressed += () => dialogs.Close(); head.AddChild(close);
        col.AddChild(head);
        var sub = new Label { Text = sc.sub }; sub.AddThemeFontSizeOverride("font_size", UiTheme.Small); sub.AddThemeColorOverride("font_color", UiTheme.Muted); col.AddChild(sub);
        var vp = GetViewport().GetVisibleRect().Size;
        double scale = Math.Min(1.0, Math.Min((vp.X * 0.94 - 40) / Settlement.W, (vp.Y * 0.94 - 140) / Settlement.H));
        var tex = UiView.SvgTex(sc.svg, scale);
        var pic = new TextureRect { Texture = tex, CustomMinimumSize = tex.GetSize(), MouseFilter = Control.MouseFilterEnum.Stop };
        var info = new Label { Text = "Hover a building to see what it is.", AutowrapMode = TextServer.AutowrapMode.WordSmart, CustomMinimumSize = new Vector2(tex.GetSize().X, 0) };
        info.AddThemeFontSizeOverride("font_size", UiTheme.Small); info.AddThemeColorOverride("font_color", UiTheme.Muted);
        if (sc.hidden)
        {
            var fog = new Label { Text = "Hidden by the fog of war", HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
            fog.AddThemeFontSizeOverride("font_size", 22); fog.AddThemeColorOverride("font_color", new Color("3a2a18"));
            fog.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect); pic.AddChild(fog);
        }
        pic.GuiInput += e =>
        {
            if (e is not InputEventMouseMotion mm) return;
            double x = mm.Position.X / scale, y = mm.Position.Y / scale;
            var hit = sc.hits.LastOrDefault(b => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
            info.Text = hit != null ? $"{Imperium.Data.C.BUILDINGS[hit.id].name}, level {Imperium.Core.Js.Str(hit.level)}: {Imperium.Data.C.BUILDINGS[hit.id].desc}" : "Hover a building to see what it is.";
        };
        col.AddChild(pic); col.AddChild(info);
        dialogs.ShowControl(col);
    }

    /// <summary>Set by Main: start a loaded world (replaces this scene).</summary>
    public static Action<World> StartGameHook;
    public static Action BackToMenuHook;

    int lastAutoDay = -1, monthsSeen;
    /// <summary>1.4.7 autosave: every N months (Settings) into three rotating slots.</summary>
    void Autosave()
    {
        if (shown == null || shown.Day == lastAutoDay || autoShot != null) return;
        bool first = lastAutoDay < 0; lastAutoDay = shown.Day;
        if (first || !Imperium.Core.Util.isMonthStart(shown.Day)) return;
        monthsSeen++;
        int n = ctx.Prefs.autosaveMonths;
        if (n > 0 && monthsSeen % n == 0)
            Imperium.Client.Screens.SystemScreens.SaveGame(ctx, Imperium.Client.SaveStore.NextAutosave(ctx.SaveDir), $"Autosave — {shown.Date}", quiet: true);
    }

    public static Vector2? AutoHover;
    async void TakeShot()
    {
        var path = autoShot; autoShot = null;
        SetSpeed(0);
        if (battleView != null || navalView != null) for (int i = 0; i < 4; i++) await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        if (AutoScreen == "decision") { ShowNextDecision(); await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw); }
        if (AutoHover is Vector2 hv)
        {   // screenshot of a hover tip: move the mouse there and wait for the tip delay
            Input.WarpMouse(hv);
            Input.ParseInputEvent(new InputEventMouseMotion { Position = hv, GlobalPosition = hv });
            await ToSignal(GetTree().CreateTimer(1.0), SceneTreeTimer.SignalName.Timeout);
        }
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng(path);
        if (System.Environment.GetEnvironmentVariable("IMPERIUM_I18N_MISSING") is string mp && I18n.Missing != null)
            System.IO.File.AppendAllLines(mp, I18n.Missing.Keys);
        GD.Print($"shot {path} day {shown.Day} {shown.Date} stalls {runner.Stalls} slowest tick {runner.MaxTickMs:F1} ms");
        GetTree().Quit();
    }

    public override void _ExitTree() => runner?.Dispose();
}
