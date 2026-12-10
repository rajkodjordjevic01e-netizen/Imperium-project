using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Imperium.Battle;
using Imperium.Data;
using Imperium.Sim;

namespace Imperium.Game;

/// <summary>1.4.7 ui/navalview.js openNavalView: the real-time sea battle with wind (1.1). Ships tack against the wind,
/// sails fill with the wind they catch, waves drift downwind, a wind rose shows direction and strength.</summary>
public partial class NavalView : CanvasLayer
{
    const float SW = (float)Naval.SW, SH = (float)Naval.SH;
    readonly Naval.Battle b; readonly int me; readonly string title; readonly Action<Fleets.NavalResult> onFinish;
    double speed = 1; bool paused, done; readonly NavalAudio au;
    public override void _ExitTree() => NavalAudio.Stop();
    readonly HashSet<int> sel = new();
    Vector2? dragFrom; Vector2 dragTo; bool dragBox;
    double scale = 1; Vector2 off;
    Control stage; Sea sea; HBoxContainer topRow; HFlowContainer cards; Label windL, clock; readonly Label[] stat = new Label[2];
    Button autoBtn; string sig = "";

    public NavalView(Naval.Battle battle, int playerSide, string title, Action<Fleets.NavalResult> onFinish)
    { au = new NavalAudio(); b = battle; me = playerSide; this.title = title; this.onFinish = onFinish; Layer = 40; }

    Color Col(int side, int k = 0)
    {
        var f = b.sides[side].flag;
        if (f?.colors == null) return side == 1 ? new Color("7a2a20") : new Color("2a4a7a");
        var (r, g, bl) = Imperium.Client.FlagArt.Col(f.colors[k]); return new Color(r / 255f, g / 255f, bl / 255f);
    }

    public override void _Ready()
    {
        var root = new PanelContainer { Theme = UiTheme.Get(), MouseFilter = Control.MouseFilterEnum.Stop };
        root.AddThemeStyleboxOverride("panel", UiTheme.Box(new Color("0d1418"), new Color("0d1418"), 0, 0, 0, 0));
        root.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect); AddChild(root);
        var col = new VBoxContainer(); col.AddThemeConstantOverride("separation", 0); root.AddChild(col);
        var top = new PanelContainer(); top.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Wood, UiTheme.Edge, 0, 0, 12, 6));
        topRow = new HBoxContainer(); topRow.AddThemeConstantOverride("separation", 16); top.AddChild(topRow); col.AddChild(top);
        stage = new Control { SizeFlagsVertical = Control.SizeFlags.ExpandFill, ClipContents = true, MouseFilter = Control.MouseFilterEnum.Stop };
        stage.GuiInput += OnInput; col.AddChild(stage);
        sea = new Sea(this) { MouseFilter = Control.MouseFilterEnum.Ignore }; stage.AddChild(sea);
        var bottom = new PanelContainer(); bottom.AddThemeStyleboxOverride("panel", UiTheme.Box(UiTheme.Wood, UiTheme.Edge, 0, 0, 12, 6));
        var bcol = new VBoxContainer(); bottom.AddChild(bcol);
        cards = new HFlowContainer(); cards.AddThemeConstantOverride("h_separation", 6); bcol.AddChild(cards);
        var row = new HBoxContainer(); row.AddThemeConstantOverride("separation", 8);
        row.AddChild(Btn("Board!", () => Naval.Board(b, sel), null, "Selected ships close in and board instead of keeping their distance."));
        autoBtn = Btn("AI command", () => { b.sides[me].auto = !b.sides[me].auto; autoBtn.Text = b.sides[me].auto ? "Take command" : "AI command"; }, null, "The battle AI commands your ships.");
        row.AddChild(autoBtn);
        var help = new Label { Text = "Click or drag to select ships · right-click water to sail, an enemy to engage · Space pause. Sailing ships cannot point into the wind and must tack; Light galleys row. Hold the weather gauge (upwind of your target) for +10% attack. Lose the flagship (★) and your fleet breaks off.", AutowrapMode = TextServer.AutowrapMode.WordSmart, SizeFlagsHorizontal = Control.SizeFlags.ExpandFill };
        help.AddThemeFontSizeOverride("font_size", UiTheme.Small); help.AddThemeColorOverride("font_color", UiTheme.Muted);
        row.AddChild(help); bcol.AddChild(row);
        col.AddChild(bottom);
        RenderTop(); RenderBottom();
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
        Control Side(int i)
        {
            var v = new VBoxContainer { SizeFlagsHorizontal = Control.SizeFlags.ExpandFill };
            var n = new Label { Text = b.sides[i].name + (i == me ? " (you)" : ""), HorizontalAlignment = i == 1 ? HorizontalAlignment.Right : HorizontalAlignment.Left };
            n.AddThemeColorOverride("font_color", i == me ? UiTheme.Gold2 : UiTheme.Text);
            stat[i] = new Label { HorizontalAlignment = n.HorizontalAlignment }; stat[i].AddThemeFontSizeOverride("font_size", UiTheme.Small);
            v.AddChild(n); v.AddChild(stat[i]); return v;
        }
        topRow.AddChild(Side(0));
        var center = new VBoxContainer(); center.AddThemeConstantOverride("separation", 2);
        var t = new Label { Text = $"{title} · {C.WATER_NAMES[b.water]}", HorizontalAlignment = HorizontalAlignment.Center }; t.AddThemeFontSizeOverride("font_size", UiTheme.H3); t.AddThemeColorOverride("font_color", UiTheme.Gold2);
        windL = new Label { HorizontalAlignment = HorizontalAlignment.Center }; windL.AddThemeFontSizeOverride("font_size", UiTheme.Small);
        var row = new HBoxContainer { Alignment = BoxContainer.AlignmentMode.Center }; row.AddThemeConstantOverride("separation", 6);
        clock = new Label(); row.AddChild(clock);
        row.AddChild(Btn(paused ? "▶" : "❚❚", () => { paused = !paused; RenderTop(); }, paused ? "active" : null));
        foreach (var (v, l) in new[] { (1.0, "1×"), (2.0, "2×"), (4.0, "4×") }) row.AddChild(Btn(l, () => { speed = v; paused = false; RenderTop(); }, speed == v && !paused ? "active" : null));
        row.AddChild(Btn("Auto-finish", () => Naval.RunToEnd(b), null, "Let the AI finish the battle for both sides."));
        row.AddChild(Btn("Withdraw", () => Naval.Retreat(b, me), "danger", "Break off: your ships run for your edge of the map."));
        center.AddChild(t); center.AddChild(windL); center.AddChild(row);
        topRow.AddChild(center); topRow.AddChild(Side(1));
        UpdateTop();
    }

    void UpdateTop()
    {
        for (int i = 0; i < 2; i++)
        {
            var S = b.sides[i]; double n = b.ships.Where(x => x.side == i && Naval.Alive(x)).Sum(x => x.n), n0 = S.start.Values().Sum();
            stat[i].Text = $"{n} / {n0} ships · morale {Math.Max(0, Math.Round(S.morale))}{(S.flagshipSunk ? " · FLAGSHIP LOST" : "")}{(S.fled ? " · withdrawing" : "")}";
        }
        clock.Text = $"{Math.Floor(b.t / 60)}:{Math.Floor(b.t % 60):00}";
        windL.Text = $"{Naval.WIND.levels[b.wind.level].name} from the {Naval.Compass(b.wind.dir + Math.PI)}{(b.wind.level == "strong" ? " (aim suffers)" : "")}";
    }

    void RenderBottom()
    {
        foreach (var c in cards.GetChildren()) c.QueueFree();
        foreach (var x in b.ships.Where(x => x.side == me && Naval.Alive(x)))
        {
            bool on = sel.Contains(x.id); double hpf = x.hp / x.hpMax;
            var card = new Button { CustomMinimumSize = new Vector2(96, 48), FocusMode = Control.FocusModeEnum.None };
            card.AddThemeStyleboxOverride("normal", UiTheme.Box(on ? UiTheme.Wood3 : UiTheme.Wood2, on ? UiTheme.Gold : UiTheme.Edge, on ? 2 : 1, 4, 6, 4));
            card.AddThemeStyleboxOverride("hover", UiTheme.Box(UiTheme.Wood3, UiTheme.Gold, 1, 4, 6, 4));
            var v = new VBoxContainer { MouseFilter = Control.MouseFilterEnum.Ignore }; v.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect); v.OffsetLeft = 6; v.OffsetTop = 4; v.OffsetRight = -6;
            var l = new Label { Text = $"⛵ {C.SHIPS[x.type].@short}{(x.n > 1 ? $" ×{x.n}" : "")}{(x.flagship ? " ★" : "")}", MouseFilter = Control.MouseFilterEnum.Ignore };
            l.AddThemeFontSizeOverride("font_size", UiTheme.Small); l.AddThemeColorOverride("font_color", UiTheme.Parch);
            var track = new ColorRect { Color = new Color(0, 0, 0, 0.5f), CustomMinimumSize = new Vector2(82, 4), MouseFilter = Control.MouseFilterEnum.Ignore };
            var fill = new ColorRect { Color = hpf < 0.35 ? new Color("c8553d") : new Color("5a9ad0"), MouseFilter = Control.MouseFilterEnum.Ignore }; fill.SetSize(new Vector2((float)(82 * Math.Max(0, hpf)), 4)); track.AddChild(fill);
            v.AddChild(l); v.AddChild(track); card.AddChild(v);
            int id = x.id;
            card.Pressed += () => { if (!Input.IsKeyPressed(Key.Shift)) sel.Clear(); sel.Add(id); RenderBottom(); };
            cards.AddChild(card);
        }
    }

    Vector2 ToField(Vector2 p) => (p - off) / (float)scale;

    void OnInput(InputEvent e)
    {
        if (done) return;
        if (e is InputEventMouseButton mb && mb.Pressed && b.over) { Finish(); return; }
        if (e is InputEventMouseButton m)
        {
            var p = ToField(m.Position);
            if (m.Pressed && m.ButtonIndex == MouseButton.Right) { if (sel.Count > 0) Naval.Order(b, sel, p.X, p.Y); }
            else if (m.Pressed && m.ButtonIndex == MouseButton.Left) { dragFrom = p; dragTo = p; dragBox = false; }
            else if (!m.Pressed && m.ButtonIndex == MouseButton.Left && dragFrom is Vector2 d0)
            {
                dragFrom = null; if (!m.ShiftPressed) sel.Clear();
                if (dragBox)
                {
                    float x0 = Math.Min(d0.X, dragTo.X), x1 = Math.Max(d0.X, dragTo.X), y0 = Math.Min(d0.Y, dragTo.Y), y1 = Math.Max(d0.Y, dragTo.Y);
                    foreach (var x in b.ships) if (x.side == me && Naval.Alive(x) && x.x >= x0 && x.x <= x1 && x.y >= y0 && x.y <= y1) sel.Add(x.id);
                }
                else
                {
                    var x = b.ships.FirstOrDefault(s => Naval.Alive(s) && new Vector2((float)s.x, (float)s.y).DistanceTo(d0) < Naval.ShipRadius(s.type) + 6);
                    if (x != null && x.side == me) sel.Add(x.id);
                }
                RenderBottom();
            }
        }
        else if (e is InputEventMouseMotion mm && dragFrom is Vector2 df) { dragTo = ToField(mm.Position); dragBox = dragTo.DistanceTo(df) > 8; }
    }

    public override void _Input(InputEvent e)
    {
        if (done || e is not InputEventKey k || !k.Pressed || k.Echo) return;
        if (k.Keycode == Key.Space) { paused = !paused; RenderTop(); }
        else if (k.Keycode is Key.Key1 or Key.Key2 or Key.Key3) { speed = new[] { 1.0, 2, 4 }[k.Keycode - Key.Key1]; paused = false; RenderTop(); }
        GetViewport().SetInputAsHandled();
    }

    void Finish() { if (done) return; done = true; QueueFree(); onFinish(Naval.Result(b)); }

    /// <summary>Screenshots: run the fight for some seconds with the AI on both sides.</summary>
    public void Advance(double seconds) { var a = b.sides[me].auto; b.sides[me].auto = true; for (double t = 0; t < seconds && !b.over; t += 0.1) Naval.Step(b, 0.1); b.sides[me].auto = a; }

    public override void _Process(double delta)
    {
        var sz = stage.Size; double sc = Math.Min(sz.X / SW, sz.Y / SH); if (sc <= 0) return;
        scale = sc; off = new Vector2((float)((sz.X - SW * sc) / 2), (float)((sz.Y - SH * sc) / 2));
        var shake = b.shake > 0 ? new Vector2((float)((Random.Shared.NextDouble() - 0.5) * b.shake * 6 * sc), (float)((Random.Shared.NextDouble() - 0.5) * b.shake * 6 * sc)) : Vector2.Zero;
        sea.Position = off + shake; sea.Scale = new Vector2((float)sc, (float)sc);
        if (done) return;
        double dt = Math.Min(0.1, delta);
        if (!paused && !b.over) for (int i = 0; i < (int)speed; i++) Naval.Step(b, dt);
        au.Frame(b, paused, dt);
        if (b.over) au.End(b.winner == me);
        UpdateTop();
        var ns = string.Join(",", b.ships.Where(x => x.side == me && Naval.Alive(x)).Select(x => x.id + ":" + x.n + ":" + Math.Round(10 * x.hp / x.hpMax) + (sel.Contains(x.id) ? "s" : "")));
        if (ns != sig) { sig = ns; RenderBottom(); }
        sea.QueueRedraw();
    }

    partial class Sea : Control
    {
        readonly NavalView v; Font font;
        public Sea(NavalView v) { this.v = v; }
        public override void _Ready() { font = ThemeDB.FallbackFont; Size = new Vector2(SW, SH); }
        void Text(string s, float x, float y, int size, Color c) { var w = font.GetStringSize(s, HorizontalAlignment.Left, -1, size).X; DrawString(font, new Vector2(x - w / 2, y), s, HorizontalAlignment.Left, -1, size, c); }

        public override void _Draw()
        {
            var b = v.b;
            DrawRect(new Rect2(0, 0, SW, SH), new Color(b.water == "ocean" ? "1d4660" : b.water == "river" ? "3d6a72" : "2b5a70"));
            double ws = b.t * 12 * (0.4 + b.wind.str), wx = Math.Cos(b.wind.dir) * ws, wy = Math.Sin(b.wind.dir) * ws;
            for (int i = 0; i < 70; i++)
            {
                float x = (float)((((i * 173 + wx) % SW) + SW) % SW), y = (float)((((i * 97 + wy) % SH) + SH) % SH);
                DrawArc(new Vector2(x, y), 7, Mathf.Pi * 1.1f, Mathf.Pi * 1.9f, 8, new Color(220 / 255f, 240 / 255f, 1, 0.12f), 1.2f);
            }
            foreach (var (y0, y1) in b.land)
            {
                DrawRect(new Rect2(0, (float)y0, SW, (float)(y1 - y0)), new Color("7a8a55"));
                DrawRect(new Rect2(0, y0 == 0 ? (float)y1 - 10 : (float)y0, SW, 10), new Color("c9b98a"));
                for (int x = 20; x < SW; x += 46) DrawCircle(new Vector2(x, (float)((y0 + y1) / 2 + ((x * 7) % 40) - 20)), 9, new Color(40 / 255f, 60 / 255f, 30 / 255f, 0.5f));
            }
            foreach (var x in b.ships) if (v.sel.Contains(x.id) && Naval.Alive(x))
            {
                var t = x.target is int tid ? Naval.ById(b, tid) : null;
                if (t != null && Naval.Alive(t)) DrawLine(new Vector2((float)x.x, (float)x.y), new Vector2((float)t.x, (float)t.y), new Color(1, 0.35f, 0.27f, 0.8f), 1);
                else if (x.dest is (double dx, double dy)) DrawDashedLine(new Vector2((float)x.x, (float)x.y), new Vector2((float)dx, (float)dy), new Color(1, 0.94f, 0.67f, 0.7f), 1, 5);
            }
            foreach (var x in b.ships) if (Naval.Alive(x)) Ship(x);
            foreach (var f in b.fx)
            {
                if (f.kind == "shot") { double k = Math.Min(1, f.t / 0.5); DrawCircle(new Vector2((float)(f.x + (f.tx - f.x) * k), (float)(f.y + (f.ty - f.y) * k - Math.Sin(k * Math.PI) * 14)), 2, new Color("2a2420")); }
                else if (f.kind == "sink") DrawArc(new Vector2((float)f.x, (float)f.y), (float)(6 + f.t * 12), 0, Mathf.Tau, 24, new Color(230 / 255f, 240 / 255f, 1, (float)(1 - f.t / 3)), 2);
                else if (f.kind == "board") Text("BOARD!", (float)f.x, (float)(f.y - 16 - f.t * 10), 14, new Color(1, 0.86f, 0.47f, (float)(1 - f.t / 0.8)));
            }
            if (v.dragFrom is Vector2 d0 && v.dragBox) DrawRect(new Rect2(new Vector2(Math.Min(d0.X, v.dragTo.X), Math.Min(d0.Y, v.dragTo.Y)), (v.dragTo - d0).Abs()), new Color(1, 0.94f, 0.67f, 0.9f), false, 1);
            // wind rose
            float cx = SW / 2, cy = b.water == "river" ? SH - 70 : 64;
            DrawCircle(new Vector2(cx, cy), 44, new Color(240 / 255f, 230 / 255f, 200 / 255f, 0.85f));
            DrawArc(new Vector2(cx, cy), 44, 0, Mathf.Tau, 40, new Color("3a2a10"), 1.5f);
            var rot = new Transform2D((float)b.wind.dir, new Vector2(cx, cy)); float w = (float)(6 * b.wind.str);
            DrawColoredPolygon(new[] { rot * new Vector2(34, 0), rot * new Vector2(-24, -12 - w), rot * new Vector2(-14, 0), rot * new Vector2(-24, 12 + w) },
                new Color(b.wind.level == "strong" ? "a03020" : b.wind.level == "calm" ? "7a8a90" : "3a5a7a"));
            Text("WIND", cx, cy + 62, 11, new Color("3a2a10"));
            if (b.over)
            {
                DrawRect(new Rect2(0, 0, SW, SH), new Color(0, 0, 0, 0.45f));
                Text(b.winner == v.me ? "Victory at sea" : "Defeat at sea", SW / 2, SH / 2, 32, new Color("f0e0b0"));
                Text("Click to continue", SW / 2, SH / 2 + 30, 16, new Color("f0e0b0"));
            }
        }

        void Ship(Naval.Ship x)
        {
            var b = v.b; float r = (float)Naval.ShipRadius(x.type); var p = new Vector2((float)x.x, (float)x.y);
            var hd = new Vector2(Mathf.Cos((float)x.heading), Mathf.Sin((float)x.heading));
            DrawLine(p - hd * r, p - hd * r * 2.4f, new Color(235 / 255f, 245 / 255f, 1, 0.35f), 2);
            var T = new Transform2D((float)x.heading, p);
            Vector2 Q(Vector2 a, Vector2 c, Vector2 e, float t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * e;
            var hull = new List<Vector2>();
            for (int i = 0; i <= 8; i++) hull.Add(T * Q(new Vector2(r * 1.25f, 0), new Vector2(r * 0.4f, r * 0.55f), new Vector2(-r, r * 0.45f), i / 8f));
            for (int i = 0; i < 8; i++) hull.Add(T * Q(new Vector2(-r, -r * 0.45f), new Vector2(r * 0.4f, -r * 0.55f), new Vector2(r * 1.25f, 0), i / 8f));
            var arr = hull.ToArray();
            DrawColoredPolygon(arr, new Color("6b4a2a"));
            bool selected = v.sel.Contains(x.id), mine = x.side == v.me;
            DrawPolyline(arr.Append(arr[0]).ToArray(), selected ? new Color("fff2b0") : mine ? new Color("ffd860") : new Color("1a120a"), selected ? 2.5f : 1.3f);
            if (x.type == "light")
                for (int i = -2; i <= 2; i++)
                {
                    DrawLine(T * new Vector2(i * r * 0.3f, r * 0.45f), T * new Vector2(i * r * 0.3f - 3, r * 0.95f), new Color("3a2814"), 1);
                    DrawLine(T * new Vector2(i * r * 0.3f, -r * 0.45f), T * new Vector2(i * r * 0.3f - 3, -r * 0.95f), new Color("3a2814"), 1);
                }
            var masts = x.type == "heavy" ? new[] { -0.4f, 0.15f, 0.6f } : x.type == "medium" ? new[] { -0.1f, 0.45f } : new[] { 0.1f };
            float fill = (float)Math.Max(0.2, Math.Min(1, Naval.WindFactor(b, x.type, x.heading) - 0.2));
            foreach (var m in masts)
            {
                var sail = new List<Vector2>(); for (int i = 0; i <= 8; i++) sail.Add(T * Q(new Vector2(r * m, -r * 0.85f), new Vector2(r * (m + 0.35f * fill), 0), new Vector2(r * m, r * 0.85f), i / 8f));
                var sa = sail.ToArray();
                DrawColoredPolygon(sa, v.Col(x.side)); DrawPolyline(sa.Append(sa[0]).ToArray(), new Color("2a1a0a"), 1);
                DrawSetTransformMatrix(T); DrawRect(new Rect2(r * m - 1, -r * 0.25f, 3 * fill + 1, r * 0.5f), v.Col(x.side, 1)); DrawSetTransformMatrix(Transform2D.Identity);
            }
            if (x.flagship) Text("★", p.X, p.Y - r - 4, 12, new Color("ffd860"));
            if (x.n > 1) Text("×" + x.n, p.X, p.Y + r + 12, 10, Colors.White);
            DrawRect(new Rect2(p.X - r, p.Y - r - 2, r * 2, 3), new Color(0, 0, 0, 0.5f));
            DrawRect(new Rect2(p.X - r, p.Y - r - 2, (float)(r * 2 * Math.Max(0, x.hp / x.hpMax)), 3), x.hp / x.hpMax < 0.35 ? new Color("c8553d") : new Color("7ac070"));
        }
    }
}
