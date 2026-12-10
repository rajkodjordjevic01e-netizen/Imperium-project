using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Imperium.Battle;
using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Battle.Tactical;

namespace Imperium.Game;

/// <summary>1.4.7 ui/battleview.js openBattleView: the real-time tactical battle, a top-down field built from the province.
/// The battle (Battle.Tactical) is its own object, stepped here on the UI thread; the campaign stays blocked on the
/// pending battle until the result is handed back (onFinish). Drawing follows the 1.1 approved battle visuals: blocks as
/// ranks of small figures that thin out, routers scatter, cavalry dust and CHARGE!, impact bursts, arrows in an arc,
/// muzzle flashes and smoke, camps, castle walls, deployment zone.</summary>
public partial class BattleView : CanvasLayer
{
    const int FW = Field.FW, FH = Field.FH, CELL = Field.CELL, GW = Field.GW, GH = Field.GH;
    readonly Tactical.Battle b;
    readonly int me;
    readonly Flag[] flags;
    readonly string title, sub;
    readonly bool sideColors;
    readonly Action<BattleReport> onFinish;
    double speed = 1; bool paused, done; readonly BattleAudio au;
    public override void _ExitTree() => BattleAudio.Quiet();
    HashSet<int> sel = new();
    Vector2? dragFrom; Vector2 dragTo; bool dragBox;
    double scale = 1; Vector2 off;
    double logAge;

    Control root, stage;
    GroundLayer ground; LiveLayer live;
    HBoxContainer topRow; VBoxContainer bottomCol; HFlowContainer cards; Label help, banner, logBox, clock;
    readonly Label[] stat = new Label[2]; readonly ColorRect[] bars = new ColorRect[2];
    string bottomSig = "";
    string flash; double flashT;

    public BattleView(Tactical.Battle battle, int playerSide, Flag[] sideFlags, string title, string sub, bool sideColors, Action<BattleReport> onFinish)
    {
        au = new BattleAudio(playerSide); b = battle; me = playerSide; flags = sideFlags; this.title = title; this.sub = sub; this.sideColors = sideColors; this.onFinish = onFinish;
        Layer = 40;
    }

    // ------------------------------------------------------------------ layout
    public override void _Ready()
    {
        root = new PanelContainer { Theme = UiTheme.Get(), MouseFilter = Control.MouseFilterEnum.Stop };
        ((PanelContainer)root).AddThemeStyleboxOverride("panel", UiTheme.Box(new Color("14100c"), new Color("14100c"), 0, 0, 0, 0));
        root.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        AddChild(root);
        var col = new VBoxContainer(); col.AddThemeConstantOverride("separation", 0); root.AddChild(col);
        var top = new PanelContainer(); top.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Wood, UiTheme.Edge, 0, 0, 12, 6));
        topRow = new HBoxContainer(); topRow.AddThemeConstantOverride("separation", 16); top.AddChild(topRow);
        col.AddChild(top);
        stage = new Control { SizeFlagsVertical = Control.SizeFlags.ExpandFill, ClipContents = true, MouseFilter = Control.MouseFilterEnum.Stop };
        stage.GuiInput += OnStageInput;
        col.AddChild(stage);
        ground = new GroundLayer(b.field) { MouseFilter = Control.MouseFilterEnum.Ignore }; stage.AddChild(ground);
        live = new LiveLayer(this) { MouseFilter = Control.MouseFilterEnum.Ignore }; stage.AddChild(live);
        banner = new Label { HorizontalAlignment = HorizontalAlignment.Center, MouseFilter = Control.MouseFilterEnum.Ignore };
        banner.AddThemeFontSizeOverride("font_size", 26); banner.AddThemeColorOverride("font_color", UiTheme.Gold2);
        banner.AddThemeColorOverride("font_outline_color", new Color(0, 0, 0, 0.8f)); banner.AddThemeConstantOverride("outline_size", 6);
        banner.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.CenterTop); banner.OffsetTop = 14; banner.OffsetLeft = -300; banner.OffsetRight = 300;
        stage.AddChild(banner);
        logBox = new Label { MouseFilter = Control.MouseFilterEnum.Ignore };
        logBox.AddThemeFontSizeOverride("font_size", UiTheme.Small); logBox.AddThemeColorOverride("font_color", UiTheme.Parch);
        logBox.AddThemeColorOverride("font_outline_color", new Color(0, 0, 0, 0.85f)); logBox.AddThemeConstantOverride("outline_size", 4);
        logBox.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.BottomLeft); logBox.OffsetLeft = 10; logBox.OffsetTop = -110; logBox.OffsetBottom = -8; logBox.OffsetRight = 560;
        logBox.VerticalAlignment = VerticalAlignment.Bottom;
        stage.AddChild(logBox);
        var bottom = new PanelContainer(); bottom.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Wood, UiTheme.Edge, 0, 0, 12, 6));
        bottomCol = new VBoxContainer(); bottom.AddChild(bottomCol);
        cards = new HFlowContainer(); cards.AddThemeConstantOverride("h_separation", 6); bottomCol.AddChild(cards);
        help = new Label { AutowrapMode = TextServer.AutowrapMode.WordSmart }; help.AddThemeFontSizeOverride("font_size", UiTheme.Small); help.AddThemeColorOverride("font_color", UiTheme.Muted);
        bottomCol.AddChild(help);
        col.AddChild(bottom);
        sel = b.blocks.Where(x => x.side == me && !x.general).Select(x => x.id).ToHashSet();
        RenderTop(); RenderBottom();
    }

    Color FlagCol(int side, int i) { var f = flags[side]; var (r, g, bl) = Imperium.Client.FlagArt.Col(f?.colors != null && f.colors.Count > i ? f.colors[i] : i == 0 ? "maroon" : "black"); return new Color(r / 255f, g / 255f, bl / 255f); }

    Control Head(int i)
    {
        var S = b.sides[i];
        var row = new HBoxContainer { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill }; row.AddThemeConstantOverride("separation", 8);
        if (i == 1) row.Alignment = BoxContainer.AlignmentMode.End;
        var flag = new TextureRect { Texture = UiView.Tex(Imperium.Client.FlagArt.Render(flags[i], 36, 24)), StretchMode = TextureRect.StretchModeEnum.KeepCentered, CustomMinimumSize = new Vector2(36, 24) };
        var v = new VBoxContainer(); v.AddThemeConstantOverride("separation", 1);
        var name = new Label { Text = S.name + (i == me ? " (you)" : "") }; name.AddThemeColorOverride("font_color", i == me ? UiTheme.Gold2 : UiTheme.Text);
        stat[i] = new Label(); stat[i].AddThemeFontSizeOverride("font_size", UiTheme.Small);
        var track = new ColorRect { Color = new Color(0, 0, 0, 0.5f), CustomMinimumSize = new Vector2(260, 5) };
        bars[i] = new ColorRect { Color = FlagCol(i, 0) }; bars[i].SetSize(new Vector2(260, 5)); track.AddChild(bars[i]);
        v.AddChild(name); v.AddChild(stat[i]); v.AddChild(track);
        row.AddChild(flag); row.AddChild(v);
        return row;
    }

    Button Btn(string text, Action a, string cls = null, string tip = null)
    {
        var bt = new Button { Text = text, TooltipText = tip ?? "", FocusMode = Control.FocusModeEnum.None };
        if (cls != null) { bt.AddThemeStyleboxOverride("normal", UiTheme.ButtonStyle(cls, "normal")); bt.AddThemeStyleboxOverride("hover", UiTheme.ButtonStyle(cls, "hover")); }
        bt.Pressed += () => a();
        return bt;
    }

    void RenderTop()
    {
        foreach (var c in topRow.GetChildren()) c.QueueFree();
        topRow.AddChild(Head(0));
        var center = new VBoxContainer { Alignment = BoxContainer.AlignmentMode.Center }; center.AddThemeConstantOverride("separation", 2);
        var t = new Label { Text = title, HorizontalAlignment = HorizontalAlignment.Center }; t.AddThemeFontSizeOverride("font_size", UiTheme.H3); t.AddThemeColorOverride("font_color", UiTheme.Gold2);
        var s = new Label { Text = sub, HorizontalAlignment = HorizontalAlignment.Center }; s.AddThemeFontSizeOverride("font_size", UiTheme.Small); s.AddThemeColorOverride("font_color", UiTheme.Muted);
        var row = new HBoxContainer { Alignment = BoxContainer.AlignmentMode.Center }; row.AddThemeConstantOverride("separation", 6);
        if (b.phase == "deploy")
        {
            row.AddChild(Btn("Begin the battle", () => { Start(b); RenderTop(); RenderBottom(); }, "primary"));
            row.AddChild(Btn("Auto-finish", FinishAuto, null, "Let both sides fight it out on their own and see the result."));
        }
        else
        {
            clock = new Label(); clock.AddThemeColorOverride("font_color", UiTheme.Parch); row.AddChild(clock);
            row.AddChild(Btn(paused ? "▶" : "❚❚", () => { paused = !paused; RenderTop(); }, paused ? "active" : null));
            foreach (var (v, l) in new[] { (1.0, "1×"), (2.0, "2×"), (4.0, "4×") })
                row.AddChild(Btn(l, () => { speed = v; paused = false; RenderTop(); }, speed == v && !paused ? "active" : null));
            row.AddChild(Btn("Auto-finish", FinishAuto, null, "Let the AI finish the battle for both sides."));
            row.AddChild(Btn("Withdraw", () => Withdraw(b, me), "danger", "Sound the retreat: you lose, but most of your army escapes."));
        }
        center.AddChild(t); center.AddChild(s); center.AddChild(row);
        topRow.AddChild(center);
        topRow.AddChild(Head(1));
        UpdateTop();
    }

    void UpdateTop()
    {
        for (int i = 0; i < 2; i++)
        {
            var S = b.sides[i];
            double men = 0, start = 0, morSum = 0; int morN = 0;
            foreach (var x in b.blocks) if (x.side == i && !x.general)
            {
                men += x.men; start += x.max;
                if (x.men > 0 && x.state != "fled") { morSum += Math.Max(0, x.morale); morN++; }
            }
            if (stat[i] == null || !IsInstanceValid(stat[i])) continue;
            stat[i].Text = $"{Fmt(men)} / {Fmt(start)} men · morale {Math.Round(morN > 0 ? morSum / morN : 0)}{(S.generalSlain ? " · GENERAL SLAIN" : S.general != null ? $" · {S.general.name}" : "")}";
            bars[i].SetSize(new Vector2((float)(260 * men / Math.Max(1, start)), 5));
        }
        if (clock != null && IsInstanceValid(clock)) clock.Text = $"{Math.Floor(b.t / 60)}:{Math.Floor(b.t % 60):00}";
    }

    static string Fmt(double v) => Imperium.Core.Util.fmtNum(Math.Round(v));

    List<Block> Mine() => b.blocks.Where(x => x.side == me && x.men > 0 && x.state != "fled").ToList();
    string Sig() => string.Join(",", Mine().Select(x => x.type + (x.state == "routing" ? "r" : "") + Math.Round(x.men / 10) + (sel.Contains(x.id) ? "s" : "")));

    void RenderBottom()
    {
        bottomSig = Sig();
        foreach (var c in cards.GetChildren()) c.QueueFree();
        foreach (var grp in Mine().GroupBy(x => x.type))
        {
            var list = grp.ToList(); string t = grp.Key;
            double men = list.Sum(x => x.men), mor = list.Sum(x => Math.Max(0, x.morale)) / list.Count;
            bool on = list.All(x => sel.Contains(x.id)), rout = list.Any(x => x.state == "routing");
            var card = new Button { CustomMinimumSize = new Vector2(132, 108), FocusMode = Control.FocusModeEnum.None, ToggleMode = false };
            card.AddThemeStyleboxOverride("normal", UiTheme.Box(on ? UiTheme.Wood3 : UiTheme.Wood2, rout ? UiTheme.Bad : on ? UiTheme.Gold : UiTheme.Edge, on ? 2 : 1, 4, 6, 4));
            card.AddThemeStyleboxOverride("hover", UiTheme.Box(UiTheme.Wood3, UiTheme.Gold, on ? 2 : 1, 4, 6, 4));
            var u = C.UNITS[t];
            card.TooltipText = $"{u?.name}: {Fmt(men)} men in {list.Count} block{(list.Count > 1 ? "s" : "")}, morale {Math.Round(mor)}";
            var v = new VBoxContainer { MouseFilter = Control.MouseFilterEnum.Ignore }; v.AddThemeConstantOverride("separation", 1);
            v.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect); v.OffsetLeft = 6; v.OffsetTop = 3; v.OffsetRight = -6;
            var l1 = new Label { Text = $"{Imperium.Client.Screens.ArmyPanel.GLYPH.GetValueOrDefault(t, "")} {u?.name} ×{list.Count}", MouseFilter = Control.MouseFilterEnum.Ignore, ClipText = true };
            l1.AddThemeFontSizeOverride("font_size", UiTheme.Small); l1.AddThemeColorOverride("font_color", UiTheme.Parch);
            var l2 = new Label { Text = $"{Fmt(men)} men", MouseFilter = Control.MouseFilterEnum.Ignore }; l2.AddThemeFontSizeOverride("font_size", UiTheme.Small);
            var track = new ColorRect { Color = new Color(0, 0, 0, 0.5f), CustomMinimumSize = new Vector2(118, 4), MouseFilter = Control.MouseFilterEnum.Ignore };
            var fill = new ColorRect { Color = mor < 30 ? new Color("c8553d") : new Color("9a6ac8"), MouseFilter = Control.MouseFilterEnum.Ignore }; fill.SetSize(new Vector2((float)(118 * Math.Min(100, mor) / 100), 4)); track.AddChild(fill);
            if (Imperium.Client.UnitArt.Has(t))
                v.AddChild(new TextureRect { Texture = UiView.SvgTex(Imperium.Client.UnitArt.Svg(t, flags[me]), 74 / 160.0), StretchMode = TextureRect.StretchModeEnum.KeepCentered, MouseFilter = Control.MouseFilterEnum.Ignore });
            v.AddChild(l1); v.AddChild(l2); v.AddChild(track);
            card.AddChild(v);
            { var fl = flags[me]; double cnt = men; card.TooltipText = ""; TipLayer.AttachNode(card, () => UiView.Render(Imperium.Client.Screens.UnitCards.Card(t, fl, count: cnt))); }
            card.Pressed += () => { if (!Input.IsKeyPressed(Key.Shift)) sel.Clear(); foreach (var x in list) sel.Add(x.id); RenderBottom(); };
            cards.AddChild(card);
        }
        help.Text = b.phase == "deploy" ? "Deployment: select your blocks and right-click inside the shaded zone to place them. Then press Begin the battle."
            : "Left-click or drag to select · right-click ground to move (Shift: run), an enemy to attack" + (b.siege && me == 0 ? ", a wall or gate to batter it" : "") + " · H halt · F hold fire · Space pause · Ctrl+A all · 1–3 speed. Keep your general (★) safe: if he falls, your whole army breaks.";
    }

    // ------------------------------------------------------------------ input
    Vector2 ToField(Vector2 p) => (p - off) / (float)scale;
    Block BlockAt(Vector2 pt, int? side = null) =>
        b.blocks.FirstOrDefault(x => x.men > 0 && x.state != "fled" && (side == null || x.side == side) && Math.Sqrt((x.x - pt.X) * (x.x - pt.X) + (x.y - pt.Y) * (x.y - pt.Y)) < x.r + 4);

    void OnStageInput(InputEvent e)
    {
        if (done) return;
        if (e is InputEventMouseButton mb)
        {
            var pt = ToField(mb.Position);
            if (mb.Pressed && mb.ButtonIndex == MouseButton.Right)
            {
                var ids = sel.ToList(); if (ids.Count == 0) return;
                var enemy = BlockAt(pt, 1 - me);
                if (enemy != null && b.phase == "battle") Command(b, ids, new Order { type = "attack", target = enemy.id });
                else
                {
                    int c = Field.CellAt(pt.X, pt.Y);
                    if (b.phase == "battle" && b.siege && me == 0 && c >= 0 && (b.field.kind[c] == Field.K.wall || b.field.kind[c] == Field.K.gate) && b.field.hp[c] > 0) Command(b, ids, new Order { type = "wall", cell = c });
                    else Command(b, ids, new Order { type = "move", x = pt.X, y = pt.Y, run = mb.ShiftPressed });
                }
            }
            else if (mb.Pressed && mb.ButtonIndex == MouseButton.Left)
            {
                var own = BlockAt(pt, me);
                if (own != null) { if (!mb.ShiftPressed) sel.Clear(); sel.Add(own.id); RenderBottom(); dragFrom = null; return; }
                dragFrom = pt; dragTo = pt; dragBox = false;
            }
            else if (!mb.Pressed && mb.ButtonIndex == MouseButton.Left && dragFrom is Vector2 d0)
            {
                if (dragBox)
                {
                    float x0 = Math.Min(d0.X, dragTo.X), x1 = Math.Max(d0.X, dragTo.X), y0 = Math.Min(d0.Y, dragTo.Y), y1 = Math.Max(d0.Y, dragTo.Y);
                    if (!mb.ShiftPressed) sel.Clear();
                    foreach (var x in b.blocks) if (x.side == me && x.men > 0 && x.x >= x0 && x.x <= x1 && x.y >= y0 && x.y <= y1) sel.Add(x.id);
                }
                else if (!mb.ShiftPressed) sel.Clear();
                dragFrom = null; RenderBottom();
            }
        }
        else if (e is InputEventMouseMotion mm && dragFrom is Vector2 df)
        {
            dragTo = ToField(mm.Position);
            dragBox = Math.Abs(dragTo.X - df.X) + Math.Abs(dragTo.Y - df.Y) > 8;
        }
    }

    public override void _Input(InputEvent e)
    {
        if (done || e is not InputEventKey k || !k.Pressed || k.Echo) return;
        if (k.Keycode == Key.Space) { paused = !paused; RenderTop(); }
        else if (k.Keycode == Key.H) Command(b, sel.ToList(), new Order { type = "halt" });
        else if (k.Keycode == Key.F)
        {
            bool on = !sel.All(id => b.ById(id)?.hold == true);
            Command(b, sel.ToList(), new Order { type = "hold", on = on }); flash = on ? "Holding fire." : "Fire at will."; flashT = 1.5;
        }
        else if (k.Keycode == Key.A && (k.CtrlPressed || k.MetaPressed)) { sel = b.blocks.Where(x => x.side == me && x.men > 0).Select(x => x.id).ToHashSet(); RenderBottom(); }
        else if (k.Keycode == Key.Escape) { sel.Clear(); RenderBottom(); }
        else if (k.Keycode is Key.Key1 or Key.Key2 or Key.Key3) { speed = new[] { 1.0, 2, 4 }[k.Keycode - Key.Key1]; paused = false; RenderTop(); }
        GetViewport().SetInputAsHandled();
    }

    // ------------------------------------------------------------------ loop
    void FinishAuto() { RunToEnd(b); End(); }

    public override void _Process(double delta)
    {
        if (stage == null) return;
        var sz = stage.Size;
        double sc = Math.Min(sz.X / FW, sz.Y / FH);
        var o = new Vector2((float)((sz.X - FW * sc) / 2), (float)((sz.Y - FH * sc) / 2));
        if (sc <= 0) return;
        if (sc != scale || o != off || ground.Scale.X != (float)sc) { scale = sc; off = o; ground.Position = off; ground.Scale = new Vector2((float)sc, (float)sc); }
        var shake = b.shake > 0 ? new Vector2((float)((Random.Shared.NextDouble() - 0.5) * b.shake * 8 * sc), (float)((Random.Shared.NextDouble() - 0.5) * b.shake * 8 * sc)) : Vector2.Zero;
        live.Position = off + shake; live.Scale = ground.Scale;
        if (done) return;
        double dt = Math.Min(0.1, delta);
        if (!paused && b.phase == "battle" && !b.over)
        {
            int n = (int)Math.Ceiling(speed * dt / 0.05);
            for (int i = 0; i < n && !b.over; i++) Step(b, speed * dt / n);
        }
        au.Frame(b, paused, dt);
        if (b.over) au.End(b);
        live.QueueRedraw();
        if (flashT > 0) flashT -= delta;
        logAge += delta;
        if (logAge > 0.4)
        {
            logAge = 0; UpdateTop();
            var lines = FoldLog(b.log.Skip(Math.Max(0, b.log.Count - 40))).TakeLast(5).Select(l => l.text + (l.n > 1 ? $" ×{l.n}" : ""));
            logBox.Text = string.Join("\n", lines);
            if (Sig() != bottomSig) RenderBottom();
        }
        banner.Text = b.phase == "deploy" ? "Deploy your army" : paused ? "Paused" : flashT > 0 ? flash : "";
        if (b.over) End();
    }

    /// <summary>1.4.6.1 foldLog: repeated lines become one line with a count.</summary>
    public static List<(string text, int n)> FoldLog(IEnumerable<LogLine> items)
    {
        var o = new List<(string text, int n)>();
        foreach (var it in items) { if (o.Count > 0 && o[^1].text == it.text) o[^1] = (it.text, o[^1].n + 1); else o.Add((it.text, 1)); }
        return o;
    }

    void End()
    {
        if (done) return; done = true;
        live.QueueRedraw(); UpdateTop();
        var result = ToResult(b);
        bool won = b.winner == me;
        var mineR = me == 0 ? result.attacker : result.defender; var theirR = me == 0 ? result.defender : result.attacker;
        static double Lost(SideReport r) => r?.losses?.Values().Sum() ?? 0;
        var shade = new ColorRect { Color = new Color(0, 0, 0, 0.35f), MouseFilter = Control.MouseFilterEnum.Stop };
        shade.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        var center = new CenterContainer(); center.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect); shade.AddChild(center);
        var panel = new PanelContainer { Theme = UiTheme.Get(), CustomMinimumSize = new Vector2(440, 0) };
        panel.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Wood, won ? UiTheme.Gold : UiTheme.Bad, 2, 6, 22, 16));
        center.AddChild(panel);
        var v = new VBoxContainer(); v.AddThemeConstantOverride("separation", 8); panel.AddChild(v);
        var h = new Label { Text = won ? "Victory!" : "Defeat", HorizontalAlignment = HorizontalAlignment.Center };
        h.AddThemeFontSizeOverride("font_size", UiTheme.H2); h.AddThemeColorOverride("font_color", won ? UiTheme.Gold2 : UiTheme.Bad);
        var r = new Label { Text = b.reason, AutowrapMode = TextServer.AutowrapMode.WordSmart, HorizontalAlignment = HorizontalAlignment.Center, CustomMinimumSize = new Vector2(400, 0) };
        var l = new Label { Text = $"Your losses: {Fmt(Lost(mineR))} men · Enemy losses: {Fmt(Lost(theirR))} men{(b.wallDamage > 0 ? $" · wall damage {Fmt(b.wallDamage)}" : "")}", HorizontalAlignment = HorizontalAlignment.Center };
        l.AddThemeFontSizeOverride("font_size", UiTheme.Small);
        var bt = Btn("Return to the campaign", () => { QueueFree(); onFinish(result); }, "primary"); bt.SizeFlagsHorizontal = Control.SizeFlags.ShrinkCenter;
        v.AddChild(h); v.AddChild(r); v.AddChild(l); v.AddChild(bt);
        root.AddChild(shade);
    }

    /// <summary>Screenshots: run the battle for some seconds of battle time.</summary>
    public void Advance(double seconds) { if (b.phase == "deploy") Start(b); var pl = b.playerSide; b.playerSide = null; for (double t = 0; t < seconds && !b.over; t += 0.05) Step(b, 0.05); b.playerSide = pl; RenderTop(); RenderBottom(); }

    // ------------------------------------------------------------------ drawing: live layer (redrawn every frame)
    static double Hash(int a, int b2) { unchecked { int h = a * 374761393 + b2 * 668265263; h = (h ^ (int)((uint)h >> 13)) * 1274126177; return (uint)(h ^ (int)((uint)h >> 16)) / 4294967296.0; } }
    static readonly Color[] MINE = { new("3d6fb8"), new("a9c9f0") }, FOE = { new("b8473a"), new("f0b0a4") };

    partial class LiveLayer : Control
    {
        readonly BattleView v;
        Font font;
        Transform2D cur = Transform2D.Identity;
        public LiveLayer(BattleView v) { this.v = v; }
        public override void _Ready() { font = ThemeDB.FallbackFont; Size = new Vector2(FW, FH); }

        void SetT(Transform2D t) { cur = t; DrawSetTransformMatrix(t); }
        void Ellipse(float x, float y, float rx, float ry, float rot, Color c)
        { DrawSetTransformMatrix(cur * new Transform2D(rot, new Vector2(rx, ry), 0, new Vector2(x, y))); DrawCircle(Vector2.Zero, 1, c); DrawSetTransformMatrix(cur); }
        void Text(string s, float x, float y, int size, Color fill, Color outline, int ow)
        {
            var w = font.GetStringSize(s, HorizontalAlignment.Left, -1, size).X;
            var p = new Vector2(x - w / 2, y + size * 0.35f);
            if (ow > 0) DrawStringOutline(font, p, s, HorizontalAlignment.Left, -1, size, ow, outline);
            DrawString(font, p, s, HorizontalAlignment.Left, -1, size, fill);
        }

        public override void _Draw()
        {
            var b = v.b; SetT(Transform2D.Identity);
            if (b.camps != null) foreach (var c in b.camps) DrawCamp(c);
            DrawWalls();
            if (b.phase == "deploy")
            {
                var (y0, y1) = DeployZone(b, v.me);
                DrawRect(new Rect2(0, (float)y0, FW, (float)(y1 - y0)), new Color(1, 0.9f, 0.55f, 0.12f));
                DrawRect(new Rect2(2, (float)y0, FW - 4, (float)(y1 - y0)), new Color(1, 0.9f, 0.55f, 0.5f), false, 1.5f);
            }
            for (int i = 0; i < b.marks.Count; i++)
            {
                var (x, y, side) = b.marks[i];
                if (i % 3 != 0) Ellipse((float)x, (float)y, 2.2f, 1.3f, i, new Color(110 / 255f, 20 / 255f, 15 / 255f, 0.45f));
                else DrawRect(new Rect2((float)x - 1.5f, (float)y - 0.6f, 3, 1.2f), side == 0 ? new Color(70 / 255f, 50 / 255f, 40 / 255f, 0.8f) : new Color(50 / 255f, 40 / 255f, 60 / 255f, 0.8f));
            }
            foreach (var x in b.blocks) if (v.sel.Contains(x.id) && x.men > 0)
            {
                if (x.path != null && x.path.Count > 0)
                {
                    var from = new Vector2((float)x.x, (float)x.y);
                    foreach (var (px, py) in x.path) { var to = new Vector2((float)px, (float)py); DrawDashedLine(from, to, new Color(1, 0.94f, 0.67f, 0.7f), 1.5f, 5); from = to; }
                }
                if (x.target is int tid && b.ById(tid) is Block t && t.men > 0) DrawLine(new Vector2((float)x.x, (float)x.y), new Vector2((float)t.x, (float)t.y), new Color(1, 0.35f, 0.27f, 0.8f), 1.5f);
            }
            foreach (var x in b.blocks) if (x.men > 0 && x.state != "fled") DrawBlock(x);
            foreach (var sh in b.shots) DrawShot(sh);
            foreach (var m in b.smoke) DrawCircle(new Vector2((float)m.x, (float)m.y), (float)m.r, new Color(225 / 255f, 222 / 255f, 214 / 255f, (float)Math.Min(0.55, m.a * 0.45)));
            foreach (var f in b.fx)
            {
                if (f.kind == "flash") DrawCircle(new Vector2((float)f.x, (float)f.y), 5, new Color(1, 0.86f, 0.47f, (float)Math.Min(1, f.life * 3.2)));
                else if (f.kind == "impact")
                {
                    float r = (float)((0.6 - f.life) * 70); var c = new Color(1, 0.94f, 0.78f, (float)Math.Min(1, f.life * 1.4)); var p = new Vector2((float)f.x, (float)f.y);
                    DrawArc(p, Math.Max(0.5f, r), 0, Mathf.Tau, 32, c, 2);
                    for (int i = 0; i < 8; i++) { float a = i * 0.785f; var d = new Vector2(Mathf.Cos(a), Mathf.Sin(a)); DrawLine(p + d * r * 0.5f, p + d * r, c, 2); }
                }
            }
            if (b.weather == "snow")
            {
                DrawRect(new Rect2(0, 0, FW, FH), new Color(235 / 255f, 240 / 255f, 250 / 255f, 0.12f));
                for (int i = 0; i < 140; i++) { double rx = ((Hash(i, 7) * FW + b.t * 18 + Math.Sin(b.t + i) * 6) % FW), ry = (Hash(i, 3) * FH + b.t * 50) % FH; DrawRect(new Rect2((float)rx, (float)ry, 2, 2), new Color(250 / 255f, 252 / 255f, 1, 0.8f)); }
            }
            if (b.weather == "rain")
                for (int i = 0; i < 160; i++) { double rx = (Hash(i, 7) * FW + b.t * 60) % FW, ry = (Hash(i, 3) * FH + b.t * 420) % FH; DrawLine(new Vector2((float)rx, (float)ry), new Vector2((float)rx - 3, (float)ry + 9), new Color(190 / 255f, 205 / 255f, 225 / 255f, 0.25f), 1); }
            if (v.dragFrom is Vector2 d0 && v.dragBox)
                DrawRect(new Rect2(new Vector2(Math.Min(d0.X, v.dragTo.X), Math.Min(d0.Y, v.dragTo.Y)), (v.dragTo - d0).Abs()), new Color("ffe9a0"), false, (float)(1 / v.scale));
        }

        void DrawShot(Shot sh)
        {
            double k = 1 - sh.life / 0.6, kk = Math.Min(1, k * 1.4), x = sh.x0 + (sh.x1 - sh.x0) * kk, y = sh.y0 + (sh.y1 - sh.y0) * kk;
            double arcH = (sh.kind == "arrow" ? 26 : sh.kind == "stone" ? 50 : 0) * Math.Sin(kk * Math.PI);
            if (sh.kind is "stone" or "ball") DrawCircle(new Vector2((float)x, (float)(y - arcH)), sh.kind == "ball" ? 2.4f : 3.2f, sh.kind == "ball" ? new Color("25221f") : new Color("4a4540"));
            else if (sh.kind == "shot")
            {
                double k0 = Math.Max(0, kk - 0.3);
                DrawLine(new Vector2((float)(sh.x0 + (sh.x1 - sh.x0) * k0), (float)(sh.y0 + (sh.y1 - sh.y0) * k0)), new Vector2((float)x, (float)y), new Color(1, 0.88f, 0.55f, 0.85f), 0.8f);
            }
            else
            {
                double len = Math.Max(1, Math.Sqrt((sh.x1 - sh.x0) * (sh.x1 - sh.x0) + (sh.y1 - sh.y0) * (sh.y1 - sh.y0)));
                double a = Math.Atan2(sh.y1 - sh.y0 - (sh.kind == "arrow" ? 26 * Math.PI * Math.Cos(kk * Math.PI) / len * 30 : 0), sh.x1 - sh.x0);
                bool bolt = sh.kind == "bolt"; double L = bolt ? 5 : 8;
                DrawLine(new Vector2((float)x, (float)(y - arcH)), new Vector2((float)(x - Math.Cos(a) * L), (float)(y - arcH - Math.Sin(a) * L)), bolt ? new Color(30 / 255f, 22 / 255f, 14 / 255f, 0.95f) : new Color(40 / 255f, 30 / 255f, 20 / 255f, 0.85f), bolt ? 1.4f : 1);
            }
        }

        void Figure(string cls, string type, float fx, float fy, Color c1, Color c2, bool front)
        {
            if (cls == "cavalry")
            {
                Ellipse(fx, fy + 1, 2.1f, 3.6f, 0, new Color("3b2a1c"));
                DrawCircle(new Vector2(fx, fy + 0.5f), 1.5f, c1);
                DrawCircle(new Vector2(fx, fy - 0.4f), 0.8f, front ? c2 : new Color("d9c7a0"));
                if (type is "knight" or "holy_knight" or "bodyguard") DrawLine(new Vector2(fx + 1.2f, fy + 1), new Vector2(fx + 1.2f, fy - 5), new Color("dddddd"), 0.5f);
                return;
            }
            DrawCircle(new Vector2(fx, fy + 0.6f), 1.35f, c1);
            DrawCircle(new Vector2(fx, fy - 0.3f), 0.75f, new Color("d9c7a0"));
            if (front) DrawRect(new Rect2(fx - 1.4f, fy - 1.9f, 2.8f, 0.9f), c2);
            var ink = new Color(30 / 255f, 25 / 255f, 20 / 255f, 0.85f);
            if (type == "pikeman") DrawLine(new Vector2(fx + 0.8f, fy + 1), new Vector2(fx + 0.8f, fy - 7), ink, 0.45f);
            else if (type is "spearman" or "militia") DrawLine(new Vector2(fx + 0.8f, fy + 1), new Vector2(fx + 0.8f, fy - 4), ink, 0.45f);
            else if (type is "archer" or "crossbowman") DrawPolyline(new[] { new Vector2(fx - 1.2f, fy - 1.6f), new Vector2(fx - 0.5f, fy - 2.3f), new Vector2(fx + 0.5f, fy - 2.3f), new Vector2(fx + 1.2f, fy - 1.6f) }, ink, 0.45f);
            else if (type == "handgunner") DrawLine(new Vector2(fx + 0.6f, fy), new Vector2(fx + 0.6f, fy - 4), ink, 0.45f);
            else DrawLine(new Vector2(fx + 0.9f, fy + 0.4f), new Vector2(fx + 0.9f, fy - 2.6f), ink, 0.45f);
        }

        void Engine(string type, float fx, float fy, Color c1)
        {
            DrawRect(new Rect2(fx - 4, fy - 3, 8, 6), new Color("6b4a2b"));
            DrawRect(new Rect2(fx - 4, fy - 3, 8, 6), new Color("3a2614"), false, 1);
            if (type == "cannon") DrawRect(new Rect2(fx - 1.2f, fy - 8, 2.4f, 9), new Color("5a5248"));
            else if (type == "ram") DrawRect(new Rect2(fx - 1, fy - 7, 2, 10), new Color("4a3a28"));
            else DrawLine(new Vector2(fx, fy), new Vector2(fx + 3, fy - 8), new Color("3a2614"), 1);
            DrawRect(new Rect2(fx - 4, fy + 3, 8, 1.4f), c1);
        }

        readonly Dictionary<int, double> routT = new();
        void DrawBlock(Block x)
        {
            var b = v.b; var u = C.UNITS[x.type]; bool mine = x.side == v.me;
            Color s1 = v.FlagCol(x.side, 0), s2 = v.FlagCol(x.side, 1);
            var (c1, c2) = v.sideColors ? (mine ? (MINE[0], MINE[1]) : (FOE[0], FOE[1])) : (s1, s2);
            bool routing = x.state == "routing";
            double rt = routing ? routT.GetValueOrDefault(x.id) + 1 / 60.0 : 0; routT[x.id] = rt;
            double frac = Math.Max(0, x.men / Math.Max(1, x.max));
            string cls = u.cls;
            int cols = cls == "cavalry" ? 6 : cls == "siege" ? Math.Max(1, (int)Math.Ceiling(x.max)) : 8;
            int rows = cls == "cavalry" ? 2 : cls == "siege" ? 1 : 4;
            int total = cols * rows, shown = cls == "siege" ? (int)Math.Ceiling(x.men) : Math.Max(1, (int)Math.Round(total * Math.Sqrt(frac) * (0.4 + 0.6 * frac)));
            float sx = (float)(cls == "cavalry" ? x.r * 2.1 / cols : cls == "siege" ? 11 : x.r * 2.3 / cols), sy = cls == "cavalry" ? 8 : 5;
            float X = (float)x.x, Y = (float)x.y;
            if (cls == "cavalry" && (x.charge > 0 || (x.state == "moving" && x.moveT > 1.2)))
            {
                double back = x.face + Math.PI;
                for (int i = 0; i < 6; i++)
                {
                    double d = x.r + 6 + i * 6, j = Hash(x.id, i + (int)Math.Floor(b.t * 6)) - 0.5;
                    DrawCircle(new Vector2((float)(x.x + Math.Cos(back) * d + j * 10), (float)(x.y + Math.Sin(back) * d + j * 8)), 5 + i * 1.6f, new Color(180 / 255f, 160 / 255f, 120 / 255f, 0.28f - i * 0.04f));
                }
                if (x.charge > 0)
                    for (int i = -1; i <= 1; i++)
                    {
                        double ox = Math.Cos(x.face + Math.PI / 2) * i * x.r * 0.6, oy = Math.Sin(x.face + Math.PI / 2) * i * x.r * 0.6;
                        DrawLine(new Vector2((float)(x.x + ox + Math.Cos(back) * x.r), (float)(x.y + oy + Math.Sin(back) * x.r)), new Vector2((float)(x.x + ox + Math.Cos(back) * (x.r + 22)), (float)(x.y + oy + Math.Sin(back) * (x.r + 22))), new Color(1, 0.96f, 0.82f, 0.55f), 1);
                    }
            }
            SetT(new Transform2D((float)(x.face + Math.PI / 2), new Vector2(X, Y)));
            var box = new Rect2(-cols * sx / 2 - 2, -rows * sy / 2 - 3, cols * sx + 4, rows * sy + 6);
            if (v.sideColors && !routing)
            {
                DrawRect(box, mine ? new Color(70 / 255f, 130 / 255f, 220 / 255f, 0.22f) : new Color(220 / 255f, 70 / 255f, 55 / 255f, 0.22f));
                DrawRect(box, mine ? new Color(150 / 255f, 195 / 255f, 250 / 255f, 0.85f) : new Color(250 / 255f, 150 / 255f, 135 / 255f, 0.85f), false, 1.1f);
            }
            bool selected = v.sel.Contains(x.id);
            if (selected || x.surround >= 2)
                DrawRect(box.Grow(1), x.surround >= 2 ? (x.surround == 3 ? new Color(1, 0.24f, 0.16f, 0.9f) : new Color(1, 0.59f, 0.24f, 0.8f)) : new Color("ffe36a"), false, 1.6f);
            int n = 0;
            for (int r = 0; r < rows && n < shown; r++)
                for (int c = 0; c < cols && n < shown; c++, n++)
                {
                    float fx = (c - (cols - 1) / 2f) * sx, fy = (r - (rows - 1) / 2f) * sy;
                    if (routing) { double a = Hash(x.id, n) * 6.283, d = Math.Min(40, rt * 18) * (0.3 + Hash(n, x.id)); fx += (float)(Math.Cos(a) * d); fy += (float)(Math.Sin(a) * d + rt * 6); }
                    else if (x.contact != null && r == 0) fy += (float)((Hash(n, (int)Math.Floor(b.t * 4)) - 0.5) * 1.5);
                    if (cls == "siege") Engine(x.type, fx, fy, c1); else Figure(cls, x.type, fx, fy, c1, c2, r == 0);
                }
            if (x.general) Text("★", 0, -rows * sy / 2 - 7, 13, new Color("ffd860"), new Color("3a2a10"), 2);
            if (!routing && !x.general)
            {
                DrawLine(new Vector2(0, rows * sy / 2 + 2), new Vector2(0, rows * sy / 2 - 7), new Color("2a1c10"), 0.7f);
                DrawRect(new Rect2(0, rows * sy / 2 - 7, 5, 3.2f), s1); DrawRect(new Rect2(0, rows * sy / 2 - 4.6f, 5, 0.9f), s2);
            }
            SetT(Transform2D.Identity);
            float by = (float)Math.Max(x.r * 0.75, rows * sy / 2 + 5) + Y;
            if (!x.general) Text(Imperium.Client.Screens.ArmyPanel.GLYPH.GetValueOrDefault(x.type, "") + Math.Round(x.men), X, by + 9, 9, mine ? new Color("fff7dc") : new Color("ffd9cc"), new Color(0, 0, 0, 0.7f), 3);
            float mw = 22, mf = (float)Math.Clamp(x.morale / 100, 0, 1);
            DrawRect(new Rect2(X - mw / 2, by, mw, 3), new Color(0, 0, 0, 0.55f));
            DrawRect(new Rect2(X - mw / 2, by, mw * mf, 3), routing ? new Color("ff6a4a") : mf < 0.3 ? new Color("e09040") : new Color("b78ae8"));
            if (AMMO.TryGetValue(x.type, out var am))
            {
                float af = (float)Math.Max(0, x.ammo / am);
                DrawRect(new Rect2(X - mw / 2, by + 3.5f, mw, 2.5f), new Color(0, 0, 0, 0.55f));
                DrawRect(new Rect2(X - mw / 2, by + 3.5f, mw * Math.Min(1, af), 2.5f), af < 0.25 ? new Color("e0a040") : new Color("d8d0a8"));
            }
            if (x.hold) Text("✋", X + mw / 2 + 6, by, 9, Colors.White, Colors.Black, 0);
            if (x.charge > 0 && !routing) Text("CHARGE!", X, (float)(Y - x.r - 12), 11, new Color("ffe9a0"), new Color(60 / 255f, 20 / 255f, 0, 0.85f), 3);
            if (x.surround == 3 && !routing) Text("SURROUNDED", X, (float)(Y - x.r - 4), 9, new Color("ff8a70"), new Color(0, 0, 0, 0.6f), 2);
        }

        void DrawCamp(Tactical.Camp c)
        {
            var b = v.b; var p = new Vector2((float)c.x, (float)c.y);
            var ring = c.raided ? new Color(60 / 255f, 30 / 255f, 20 / 255f, 0.5f) : new Color(1, 0.94f, 0.75f, 0.35f);
            for (int i = 0; i < 48; i += 2) DrawArc(p, (float)CAMP.radius, i * Mathf.Tau / 48, (i + 1) * Mathf.Tau / 48, 3, ring, 1);
            foreach (var (tx, ty) in new[] { (-26f, -6f), (0f, -12f), (26f, -6f), (-14f, 12f), (14f, 12f) })
            {
                var pts = new[] { p + new Vector2(tx - 8, ty + 6), p + new Vector2(tx, ty - 7), p + new Vector2(tx + 8, ty + 6) };
                DrawColoredPolygon(pts, c.raided ? new Color("3a2a22") : new Color("e8dcc0"));
                DrawPolyline(new[] { pts[0], pts[1], pts[2], pts[0] }, new Color("5a4630"), 0.8f);
                if (c.raided) DrawCircle(p + new Vector2(tx, ty), (float)(3 + Math.Sin(b.t * 7 + ty)), new Color(1, (float)((120 + 60 * Math.Sin(b.t * 9 + tx)) / 255), 40 / 255f, 0.7f));
            }
            DrawLine(p + new Vector2(0, -12), p + new Vector2(0, -28), new Color("2a1c10"), 1);
            DrawRect(new Rect2(p + new Vector2(0, -28), new Vector2(11, 7)), v.FlagCol(c.side, 0));
            DrawRect(new Rect2(p + new Vector2(0, -23), new Vector2(11, 2)), v.FlagCol(c.side, 1));
        }

        void DrawWalls()
        {
            var f = v.b.field; if (f.castle == null) return;
            string mat = f.castle.material;
            var bse = mat == "wood" ? new[] { 122, 88, 52 } : mat == "stone" ? new[] { 150, 144, 134 } : new[] { 112, 108, 104 };
            var line = new Color(0, 0, 0, 0.35f);
            for (int i = 0; i < f.kind.Length; i++)
            {
                byte k = f.kind[i]; if (k != Field.K.wall && k != Field.K.gate) continue;
                float x = (i % GW) * CELL, y = (i / GW) * CELL;
                if (f.hp[i] <= 0) { for (int j = 0; j < 6; j++) DrawRect(new Rect2(x + ((i * 7 + j * 5) % 17), y + ((i * 3 + j * 11) % 17), 3, 3), new Color(110 / 255f, 100 / 255f, 90 / 255f, 0.8f)); continue; }
                float r = f.hp[i] / f.maxHp[i];
                if (k == Field.K.gate) { DrawRect(new Rect2(x, y, CELL, CELL), new Color("5a3a1e")); DrawRect(new Rect2(x + 2, y + 2, CELL - 4, CELL - 4), new Color("2a1a0a"), false, 2); continue; }
                DrawRect(new Rect2(x, y, CELL, CELL), new Color(bse[0] * (0.65f + 0.35f * r) / 255f, bse[1] * (0.65f + 0.35f * r) / 255f, bse[2] * (0.65f + 0.35f * r) / 255f));
                if (mat == "wood") for (int j = 3; j < CELL; j += 5) DrawLine(new Vector2(x + j, y), new Vector2(x + j, y + CELL), line, 1);
                else
                {
                    DrawRect(new Rect2(x + 0.5f, y + 0.5f, CELL - 1, CELL - 1), line, false, 1);
                    DrawLine(new Vector2(x, y + CELL / 2), new Vector2(x + CELL, y + CELL / 2), line, 1);
                    DrawLine(new Vector2(x + CELL / 2, y), new Vector2(x + CELL / 2, y + CELL / 2), line, 1);
                }
                if (r < 0.5f) DrawPolyline(new[] { new Vector2(x + 3, y + 4), new Vector2(x + 10, y + 12), new Vector2(x + 7, y + 17) }, new Color(30 / 255f, 20 / 255f, 10 / 255f, 0.7f), 1);
            }
        }
    }

    // ------------------------------------------------------------------ drawing: static ground (drawn once)
    /// <summary>1.4.7 renderGround: smooth-shaded ground (grass/sand/snow, hills, forests, rocks, water, fords, roads), river band, trees and rocks.</summary>
    partial class GroundLayer : Control
    {
        readonly Field f; ImageTexture tex; long rs = 7, rs0;
        public GroundLayer(Field f) { this.f = f; }
        double Rnd() { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / (double)0x7fffffff; }

        public override void _Ready()
        {
            Size = new Vector2(FW, FH);
            static double[] Hex(string s) => new double[] { Convert.ToInt32(s.Substring(1, 2), 16), Convert.ToInt32(s.Substring(3, 2), 16), Convert.ToInt32(s.Substring(5, 2), 16) };
            var bse = Hex(f.ground ?? "#6d8a4a");
            float[] Fld(byte k) { var a = new float[GW * GH]; for (int i = 0; i < a.Length; i++) a[i] = f.kind[i] == k ? 1 : 0; return a; }
            var forest = Fld(Field.K.forest); var water = Fld(Field.K.water); var rock = Fld(Field.K.rock); var road = Fld(Field.K.road);
            double Bil(float[] a, double x, double y)
            {
                double fx = Math.Max(0, Math.Min(GW - 1.001, x / CELL - 0.5)), fy = Math.Max(0, Math.Min(GH - 1.001, y / CELL - 0.5));
                int x0 = (int)fx, y0 = (int)fy; double tx = fx - x0, ty = fy - y0; int i = y0 * GW + x0;
                return (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[i + GW] * (1 - tx) + a[i + GW + 1] * tx) * ty;
            }
            var px = new byte[FW * FH * 4];
            const int S = 2;
            var col = new double[3];
            for (int y = 0; y < FH; y += S)
                for (int x = 0; x < FW; x += S)
                {
                    double e = Bil(f.elev, x, y), shade = (Bil(f.elev, x - 6, y - 6) - Bil(f.elev, x + 6, y + 6)) * 1.6;
                    double fo = Bil(forest, x, y), wa = Bil(water, x, y), ro = Bil(rock, x, y), rd = Bil(road, x, y);
                    for (int j = 0; j < 3; j++) col[j] = bse[j] * (0.9 + e * 0.25 + shade);
                    if (fo > 0.15) { double k = Math.Min(1, (fo - 0.15) * 1.6); var g = new[] { 30, 60, 30 }; for (int j = 0; j < 3; j++) col[j] = col[j] * (1 - k * 0.35) + g[j] * k * 0.35; }
                    if (rd > 0.35) { col[0] = 150; col[1] = 126; col[2] = 88; }
                    if (ro > 0.4) { col[0] = 120 * (0.9 + shade); col[1] = 114 * (0.9 + shade); col[2] = 106 * (0.9 + shade); }
                    if (wa > 0.45) { double deep = Math.Min(1, (wa - 0.45) * 3); col[0] = 70 - deep * 15; col[1] = 118 - deep * 20; col[2] = 156 - deep * 15; }
                    else if (wa > 0.3) { col[0] = 196; col[1] = 182; col[2] = 140; }
                    if (f.snow && wa <= 0.45) for (int j = 0; j < 3; j++) col[j] = col[j] * 0.6 + 255 * 0.4 * (0.6 + Rnd() * 0.4);
                    double n = (Rnd() - 0.5) * 9;
                    for (int dy = 0; dy < S; dy++)
                        for (int dx = 0; dx < S; dx++)
                        {
                            int k = ((y + dy) * FW + x + dx) * 4;
                            px[k] = (byte)Math.Clamp(col[0] + n, 0, 255); px[k + 1] = (byte)Math.Clamp(col[1] + n, 0, 255); px[k + 2] = (byte)Math.Clamp(col[2] + n, 0, 255); px[k + 3] = 255;
                        }
                }
            tex = ImageTexture.CreateFromImage(Image.CreateFromData(FW, FH, false, Image.Format.Rgba8, px));
            rs0 = rs;
            QueueRedraw();
        }

        public override void _Draw()
        {
            if (tex == null) return;
            rs = rs0;   // the same trees on every redraw
            DrawTexture(tex, Vector2.Zero);
            if (f.river != null && f.river.Count > 1)
            {
                var pts = f.river.Select((ry, x) => new Vector2((x + 0.5f) * CELL, (float)((ry + 0.5) * CELL))).ToList();
                var line = new List<Vector2> { new(-10, pts[0].Y) };
                var at = line[0];
                for (int i = 1; i < pts.Count - 1; i++)
                {
                    var mid = (pts[i] + pts[i + 1]) / 2;
                    for (int s = 1; s <= 6; s++) { float t = s / 6f; line.Add((1 - t) * (1 - t) * at + 2 * (1 - t) * t * pts[i] + t * t * mid); }
                    at = mid;
                }
                line.Add(new Vector2(FW + 10, pts[^1].Y));
                var arr = line.ToArray();
                DrawPolyline(arr, new Color(120 / 255f, 110 / 255f, 70 / 255f, 0.55f), CELL * 3.4f, true);
                DrawPolyline(arr, new Color("4a7ea6"), CELL * 2.8f, true);
                DrawPolyline(arr, new Color(110 / 255f, 160 / 255f, 200 / 255f, 0.6f), CELL * 1.2f, true);
                for (int i = 0; i < f.kind.Length; i++) if (f.kind[i] == Field.K.ford) DrawRect(new Rect2((i % GW) * CELL, (i / GW) * CELL, CELL, CELL), new Color(170 / 255f, 160 / 255f, 120 / 255f, 0.55f));
            }
            for (int i = 0; i < f.kind.Length; i++)
            {
                float cx = (i % GW) * CELL, cy = (i / GW) * CELL;
                if (f.kind[i] == Field.K.forest)
                    for (int j = 0; j < 3; j++)
                    {
                        float tx = cx + (float)Rnd() * CELL, ty = cy + (float)Rnd() * CELL;
                        DrawSetTransform(new Vector2(tx + 2, ty + 3), 0, new Vector2(5, 3)); DrawCircle(Vector2.Zero, 1, new Color(0, 0, 0, 0.18f)); DrawSetTransform(Vector2.Zero);
                        if (f.terrain == "taiga" || f.snow)
                        {
                            DrawColoredPolygon(new[] { new Vector2(tx, ty - 8), new Vector2(tx + 5, ty + 3), new Vector2(tx - 5, ty + 3) }, new Color("26463a"));
                            if (f.snow) DrawColoredPolygon(new[] { new Vector2(tx, ty - 8), new Vector2(tx + 2, ty - 4), new Vector2(tx - 2, ty - 4) }, new Color(1, 1, 1, 0.7f));
                        }
                        else
                        {
                            DrawCircle(new Vector2(tx, ty), 4.5f + (float)Rnd() * 2.5f, new Color((46 + (float)Rnd() * 20) / 255f, (84 + (float)Rnd() * 20) / 255f, 40 / 255f));
                            DrawCircle(new Vector2(tx - 1.5f, ty - 1.5f), 2, new Color(1, 1, 1, 0.08f));
                        }
                    }
                else if (f.kind[i] == Field.K.rock && Rnd() < 0.7)
                {
                    DrawColoredPolygon(new[] { new Vector2(cx + 2, cy + 18), new Vector2(cx + 8 + (float)Rnd() * 4, cy + 2), new Vector2(cx + 18, cy + 18) }, new Color("6f6a63"));
                    DrawColoredPolygon(new[] { new Vector2(cx + 8, cy + 6), new Vector2(cx + 11, cy + 4), new Vector2(cx + 12, cy + 10) }, new Color(1, 1, 1, 0.18f));
                }
                else if (f.dunes && f.kind[i] == Field.K.open && i % 9 == 0)
                {
                    var a = new Vector2(cx - 8, cy + 12); var c = new Vector2(cx + 6, cy); var e = new Vector2(cx + 26, cy + 12);
                    var pts = Enumerable.Range(0, 9).Select(s => { float t = s / 8f; return (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * e; }).ToArray();
                    DrawPolyline(pts, new Color(150 / 255f, 110 / 255f, 60 / 255f, 0.3f), 1.2f);
                }
            }
        }
    }
}
