using Imperium.Data;
using Imperium.Sim;
using static Imperium.Battle.Field;

namespace Imperium.Battle;

/// <summary>
/// Port of 1.4.7 battle/tactical.js: the real-time tactical battle. Armies are split into blocks (150 men infantry/ranged,
/// 80 cavalry, 3 engines) that move, face, fight, shoot, charge, flank, waver and rout; a general rides with a bodyguard
/// block and the army breaks if it falls; sieges add walls that must be breached. Pure simulation, stepped by the view.
/// </summary>
public static class Tactical
{
    const int FW = Field.FW, FH = Field.FH, CELL = Field.CELL, GW = Field.GW;
    public static readonly Dictionary<string, double> BLOCK = new() { ["infantry"] = 150, ["ranged"] = 150, ["cavalry"] = 80, ["siege"] = 3 };
    public static class T { public const double speed = 14, melee = 0.06, volley = 0.55, timeLimit = 1200, rout = 15, rally = 38, auraR = 170, maxBlocks = 70; }
    public static readonly Dictionary<string, double> RANGE = new() { ["archer"] = 170, ["crossbowman"] = 150, ["handgunner"] = 102, ["pistoleer"] = 46, ["catapult"] = 420, ["trebuchet"] = 520, ["cannon"] = 470 };
    public static readonly Dictionary<string, double> RELOAD = new() { ["archer"] = 4, ["crossbowman"] = 5.5, ["handgunner"] = 12, ["pistoleer"] = 7, ["catapult"] = 7, ["trebuchet"] = 9, ["cannon"] = 6 };
    public static readonly Dictionary<string, double> AMMO = new() { ["archer"] = 24, ["crossbowman"] = 20, ["handgunner"] = 14, ["pistoleer"] = 10, ["catapult"] = 30, ["trebuchet"] = 24, ["cannon"] = 30 };
    public static class CAMP { public const double radius = 75, refill = 3, raidTime = 8; }
    static readonly HashSet<string> GUNS = new() { "handgunner", "pistoleer", "cannon" };
    public static bool Shooter(string t) => RANGE.ContainsKey(t);
    static double Clamp(double v, double a, double b) => Math.Max(a, Math.Min(b, v));
    static double Dist(Block a, Block b) => Math.Sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
    static double AngDiff(double a, double b) { double d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.Abs(d); }
    static UNITS_T U(string t) => C.UNITS[t];
    static double M(NumMap m, string k) => m != null && m.Has(k) && !double.IsNaN(m[k]) ? m[k] : 0;

    public sealed class Block
    {
        public int id, side; public string type; public double men, max; public bool general;
        public double x, y, face, morale, morale0, r;
        public string state = "idle", order; public List<(double x, double y)> path; public int? target;
        public double ammo, reload, moveT, charge, lost, engagedT, repath, campT, wallT, setup, limber, caracole;
        public int? caraFrom, wallCell; public bool rallied, hold, run, onWall, impact, facedGuns, surrendered;
        public Block contact; public List<Block> engaged; public int surround;
    }
    public sealed class Side
    {
        public int idx; public string name; public Flag flag; public NumMap mods; public NumMap gen; public Character general; public bool generalSlain, withdrew;
        public NumMap startUnits; public double morale0; public NumMap surrenderedUnits; public int kid;
    }
    public sealed class Shot { public double x0, y0, x1, y1, life; public string kind; }
    public sealed class Smoke { public double x, y, r, a; }
    public sealed class Fx { public string kind; public double x, y, life; public int side; }
    public sealed class Camp { public double x, y; public int side; public bool raided; public double raidT; }
    public sealed class LogLine { public double t; public string text; }

    public sealed class Battle
    {
        public double t; public Field field; public List<Side> sides = new(); public List<Block> blocks = new(); public List<Shot> shots = new();
        public List<(double x, double y, int side)> marks = new(); public List<LogLine> log = new(); public List<NumMap> mlog = new();
        public bool over; public int? winner; public string reason = ""; public string phase = "deploy"; public int? playerSide; public bool siege; public Rng rng;
        public double[] aiTimer = { 0, 0 }; public double wallDamage; public List<Smoke> smoke = new(); public List<Fx> fx = new(); public double[] surrendered = { 0, 0 }; public double shake;
        public string weather; public List<Camp> camps;
        public Block ById(int id) { foreach (var b in blocks) if (b.id == id) return b; return null; }
    }
    public sealed class SideIn { public NumMap units; public NumMap mods; public string formation; public Character general; public double morale = 100; public string name; public Flag flag; public int kid; }
    public sealed class Opts { public Province province; public string seed; public SiegeOpts siege; public int? playerSide; public string season; public string weather; }

    public static List<Block> MakeBlocks(NumMap units, int sideIdx, bool withGeneral)
    {
        var list = new List<Block>(); double total = 0;
        foreach (var (t, v) in units) if (v > 0 && C.UNITS.ContainsKey(t) && !U(t).noRecruit) total += Math.Ceiling(v / BLOCK[U(t).cls]);
        double scale = Math.Max(1, total / T.maxBlocks);
        foreach (var (t, v) in units)
        {
            double n = Math.Floor(v); if (n <= 0 || !C.UNITS.ContainsKey(t) || U(t).noRecruit) continue;
            double size = Math.Max(1, Math.Round(BLOCK[U(t).cls] * scale));
            for (double left = n; left > 0; left -= size) list.Add(new Block { type = t, men = Math.Min(size, left) });
        }
        if (withGeneral) list.Add(new Block { type = "bodyguard", men = C.GUARD_SIZE, general = true });
        for (int i = 0; i < list.Count; i++) { list[i].id = sideIdx * 1000 + i; list[i].side = sideIdx; }
        return list;
    }
    static double Radius(Block b) { var d = U(b.type); double m = Math.Max(1, b.men); return d.cls == "siege" ? 10 + m * 2 : d.cls == "cavalry" ? 7 + Math.Sqrt(m) * 1.35 : 6 + Math.Sqrt(m) * 1.05; }

    public static Battle Create(SideIn a, SideIn d, Opts opts)
    {
        var field = Make(new Field.Opts { province = opts.province, seed = opts.seed, siege = opts.siege, season = opts.season });
        var b = new Battle { field = field, playerSide = opts.playerSide, siege = opts.siege != null, rng = new Rng("tac:" + (opts.seed ?? "") + ":" + (opts.province?.id ?? 0)), weather = opts.weather };
        b.weather ??= Seasons.weatherRoll(opts.season, opts.province?.climate ?? "temperate", b.rng);
        var ins = new[] { a, d };
        for (int i = 0; i < 2; i++)
        {
            var s = ins[i]; var gen = Combat.generalEffects(s.general);
            var side = new Side { idx = i, name = s.name ?? (i == 1 ? "Defender" : "Attacker"), flag = s.flag, mods = s.mods ?? new NumMap(), gen = gen, general = s.general, startUnits = Clone(s.units), morale0 = s.morale, kid = s.kid };
            b.sides.Add(side);
            foreach (var blk in MakeBlocks(s.units, i, s.general != null))
            {
                var u = U(blk.type);
                double m0 = Clamp((u.morale + (side.morale0 - 100) * 0.3 + M(gen, "morale") * 0.5 + M(side.mods, "morale") * 0.5 + (u.holy ? M(side.mods, "holyOrderMorale") : 0)) * LegendaryGeneral.moraleMult(s.general, ins[1 - i].general), 20, 130);
                blk.max = blk.men; blk.face = i == 0 ? -Math.PI / 2 : Math.PI / 2; blk.morale = blk.morale0 = m0; blk.ammo = AMMO.GetValueOrDefault(blk.type, 0);
                b.blocks.Add(blk);
            }
        }
        Deploy(b);
        b.camps = new List<Camp>();
        for (int i = 0; i < 2; i++)
        {
            var c = b.field.castle;
            if (i == 1 && c != null) b.camps.Add(new Camp { x = c.cx, y = c.cy - c.rings[0].hh * 0.45, side = 1 });
            else b.camps.Add(new Camp { x = FW / 2.0, y = i == 0 ? FH - 38 : 38, side = i });
        }
        return b;
    }
    static NumMap Clone(NumMap m) { var o = new NumMap(); if (m != null) foreach (var kv in m) o[kv.Key] = kv.Value; return o; }

    static void Deploy(Battle b)
    {
        var castle = b.field.castle;
        foreach (int side in new[] { 0, 1 })
        {
            var mine = b.blocks.Where(x => x.side == side).ToList();
            var front = new List<Block>(); var back = new List<Block>(); var flanks = new List<Block>(); var rear = new List<Block>();
            foreach (var x in mine)
            {
                var c = U(x.type).cls;
                if (x.general) rear.Add(x); else if (c == "ranged") back.Add(x); else if (c == "cavalry") flanks.Add(x); else if (c == "siege") rear.Add(x); else front.Add(x);
            }
            bool top = side == 1;
            double baseY = top ? 120 : FH - 120, dir = top ? -1 : 1;
            void Place(List<Block> list, double y, double spread = 1, double x0 = FW / 2.0) { double gap = 46 * spread; for (int i = 0; i < list.Count; i++) { list[i].x = Clamp(x0 + (i - (list.Count - 1) / 2.0) * gap, 40, FW - 40); list[i].y = y; } }
            if (castle != null && top)
            {
                var inner = castle.rings[0];
                double wallY = castle.cy + inner.hh - CELL * castle.thick / 2.0;
                Place(back, wallY, Math.Min(1, (inner.hw * 2 - 40) / Math.Max(1, back.Count * 46.0)), castle.cx);
                foreach (var x in back) x.onWall = true;
                var yard = front.Concat(flanks).ToList();
                int perRow = Math.Max(1, (int)Math.Floor((inner.hw * 2 - 60) / 46));
                for (int i = 0; i < yard.Count; i++) { yard[i].x = castle.cx + ((i % perRow) - (Math.Min(perRow, yard.Count) - 1) / 2.0) * 46; yard[i].y = castle.cy + 20 - Math.Floor((double)i / perRow) * 44; }
                Place(rear, castle.cy - inner.hh + 40, 1, castle.cx);
                foreach (var x in mine) { int c = CellAt(x.x, x.y); if (c >= 0 && !x.onWall && !Passable(b.field.kind[c])) x.y -= CELL * 2; }
                continue;
            }
            Place(front, baseY - dir * 70);
            Place(back, baseY - dir * 5, back.Count > 12 ? 0.8 : 1);
            int half = (int)Math.Ceiling(flanks.Count / 2.0);
            for (int i = 0; i < half; i++) { flanks[i].x = 90 + i * 40; flanks[i].y = baseY - dir * 50; }
            for (int i = half; i < flanks.Count; i++) { flanks[i].x = FW - 90 - (i - half) * 40; flanks[i].y = baseY - dir * 50; }
            Place(rear, baseY + dir * 55);
            foreach (var x in mine)
                for (int tries = 0; tries < 20; tries++)
                {
                    int c = CellAt(x.x, x.y);
                    if (c >= 0 && Passable(b.field.kind[c])) break;
                    x.x += (tries % 2 == 1 ? 1 : -1) * CELL * (tries + 1);
                    x.x = Clamp(x.x, 30, FW - 30);
                }
        }
        foreach (var x in b.blocks) x.r = Radius(x);
    }
    public static (double y0, double y1) DeployZone(Battle b, int side) => side == 1 ? (20, b.field.castle != null ? b.field.castle.cy + b.field.castle.rings[0].hh : 260) : (FH - 260, FH - 20);
    public static void Start(Battle b) => b.phase = "battle";

    // ------------------------------------------------------------------ orders
    public sealed class Order { public string type; public double x, y; public bool run; public int target; public bool on; public int cell; }
    public static void Command(Battle b, ICollection<int> ids, Order o)
    {
        var sel = b.blocks.Where(x => ids.Contains(x.id) && x.men > 0 && x.state != "routing" && x.state != "fled").ToList();
        if (sel.Count == 0) return;
        if (o.type == "move" && b.phase == "deploy")
        {
            var z = DeployZone(b, sel[0].side); double cx = sel.Average(x => x.x), cy = sel.Average(x => x.y);
            foreach (var x in sel) { x.x = Clamp(o.x + x.x - cx, 30, FW - 30); x.y = Clamp(o.y + x.y - cy, z.y0, z.y1); }
            return;
        }
        if (o.type == "move")
        {
            double cx = sel.Average(x => x.x), cy = sel.Average(x => x.y);
            foreach (var x in sel) SetMove(b, x, Clamp(o.x + (sel.Count > 1 ? x.x - cx : 0), 20, FW - 20), Clamp(o.y + (sel.Count > 1 ? x.y - cy : 0), 20, FH - 20), o.run);
        }
        else if (o.type == "attack") { var tgt = b.ById(o.target); if (tgt == null) return; foreach (var x in sel) { x.target = tgt.id; x.order = "attack"; x.path = null; x.hold = false; } }
        else if (o.type == "halt") foreach (var x in sel) { x.order = null; x.path = null; x.target = null; x.state = x.state == "fighting" ? "fighting" : "idle"; }
        else if (o.type == "hold") foreach (var x in sel) x.hold = o.on;
        else if (o.type == "face") foreach (var x in sel) x.face = Math.Atan2(o.y - x.y, o.x - x.x);
        else if (o.type == "wall") foreach (var x in sel) { x.order = "wall"; x.wallCell = o.cell; x.target = null; x.path = null; }
    }
    static Func<byte, int, bool> PassFor(Battle b, Block x)
    {
        var castle = b.field.castle;
        return (k, i) => Passable(k) || (k == Field.K.gate && b.field.hp[i] <= 0) || (k == Field.K.wall && b.field.hp[i] <= 0) || (x.onWall && k == Field.K.wall && x.side == 1 && castle != null);
    }
    static void SetMove(Battle b, Block x, double tx, double ty, bool run = false)
    {
        x.order = "move"; x.target = null; x.run = run; x.hold = false;
        var path = b.field.FindPath(x.x, x.y, tx, ty, PassFor(b, x));
        x.path = path != null && path.Count > 0 ? path : null;
        if (x.path == null) x.order = null;
        if (x.onWall) x.onWall = false;
    }

    // ------------------------------------------------------------------ step
    public static void Step(Battle b, double dt)
    {
        if (b.over || b.phase != "battle") return;
        b.t += dt;
        var alive = b.blocks.Where(x => x.men > 0 && x.state != "fled").ToList();
        for (int s = 0; s < 2; s++) { b.aiTimer[s] -= dt; if (b.aiTimer[s] <= 0) { b.aiTimer[s] = 1; BattleAI(b, s, s != b.playerSide); } }
        foreach (var x in alive) MoveBlock(b, x, dt);
        Separate(alive);
        foreach (var x in alive) { x.contact = null; x.engaged = null; }
        for (int i = 0; i < alive.Count; i++) for (int j = i + 1; j < alive.Count; j++)
            {
                var p = alive[i]; var q = alive[j]; if (p.side == q.side) continue;
                if (Dist(p, q) < p.r + q.r + 6 && WallsAllow(b, p, q))
                {
                    if (p.contact == null || Dist(p, q) < Dist(p, p.contact)) p.contact = q;
                    if (q.contact == null || Dist(p, q) < Dist(q, q.contact)) q.contact = p;
                    (p.engaged ??= new()).Add(q); (q.engaged ??= new()).Add(p);
                }
            }
        foreach (var x in alive)
        {
            x.surround = 0; if (x.engaged == null || x.engaged.Count < 2) continue;
            var dirs = new HashSet<char>();
            foreach (var e in x.engaged)
            {
                double d = Math.Atan2(e.y - x.y, e.x - x.x) - x.face;
                while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
                dirs.Add(Math.Abs(d) < Math.PI / 4 ? 'f' : Math.Abs(d) > Math.PI * 0.75 ? 'r' : d > 0 ? 'R' : 'L');
            }
            x.surround = dirs.Count >= 3 ? 3 : dirs.Count >= 2 ? 2 : 0;
        }
        foreach (var x in alive) if (x.contact != null && x.state != "routing") MeleeHit(b, x, x.contact, dt);
        foreach (var x in alive) x.engagedT = x.contact != null ? x.engagedT + dt : 0;
        foreach (var x in alive) if (Shooter(x.type) && x.state != "routing" && x.ammo > 0 && x.contact == null && x.order != "wall") Shoot(b, x, dt, alive);
        if (b.field.castle != null) foreach (var x in alive) if (x.side == 0 && x.state != "routing") WallWork(b, x, dt);
        CampsTick(b, dt, alive);
        foreach (var m in b.smoke) { m.a -= dt * 0.05; m.r += dt * 4; m.x += dt * 3; }
        b.smoke.RemoveAll(m => m.a <= 0.04);
        foreach (var f in b.fx) f.life -= dt; b.fx.RemoveAll(f => f.life <= 0); if (b.shake > 0) b.shake = Math.Max(0, b.shake - dt * 3);
        foreach (var x in alive) MoraleTick(b, x, dt, alive);
        foreach (var s in b.shots) s.life -= dt; b.shots.RemoveAll(s => s.life <= 0);
        if (Math.Floor(b.t / 15) != Math.Floor((b.t - dt) / 15))
        {
            double Avg(int i) { var L = b.blocks.Where(x => x.side == i && x.men > 0 && x.state != "fled" && !x.general).ToList(); return L.Count > 0 ? L.Average(x => Math.Max(0, x.morale)) : 0; }
            b.mlog.Add(NumMap.Of(("r", b.mlog.Count + 1), ("a", Math.Round(Avg(0))), ("d", Math.Round(Avg(1)))));
        }
        CheckEnd(b);
    }
    static void CampsTick(Battle b, double dt, List<Block> alive)
    {
        foreach (var c in b.camps)
        {
            bool raiders = alive.Any(y => y.side != c.side && U(y.type).cls == "cavalry" && y.state != "routing" && Math.Sqrt((y.x - c.x) * (y.x - c.x) + (y.y - c.y) * (y.y - c.y)) < CAMP.radius);
            if (!c.raided)
            {
                c.raidT = raiders ? c.raidT + dt : Math.Max(0, c.raidT - dt);
                if (c.raidT >= CAMP.raidTime)
                {
                    c.raided = true;
                    b.log.Add(new LogLine { t = b.t, text = $"{b.sides[c.side].name}: the camp is raided and the baggage burned!" });
                    foreach (var x in alive) if (x.side == c.side) x.morale -= 8;
                }
            }
            if (c.raided) continue;
            foreach (var x in alive)
            {
                if (x.side != c.side || !Shooter(x.type) || x.contact != null || x.state == "routing") continue;
                if (Math.Sqrt((x.x - c.x) * (x.x - c.x) + (x.y - c.y) * (x.y - c.y)) > CAMP.radius) { x.campT = 0; continue; }
                if (x.ammo >= AMMO[x.type]) continue;
                x.campT += dt; if (x.campT >= CAMP.refill) { x.campT = 0; x.ammo += 1; }
            }
        }
    }
    static double SmokeAt(Battle b, double x, double y) { double a = 0; foreach (var m in b.smoke) { double d = Math.Sqrt((m.x - x) * (m.x - x) + (m.y - y) * (m.y - y)); if (d < m.r + 30) a += m.a; } return a; }
    static bool WallsAllow(Battle b, Block p, Block q)
    {
        if (b.field.castle == null) return true;
        for (int i = 1; i < 6; i++)
        {
            int k = CellAt(p.x + (q.x - p.x) * i / 6, p.y + (q.y - p.y) * i / 6);
            if (k >= 0 && (b.field.kind[k] == Field.K.wall || b.field.kind[k] == Field.K.gate) && b.field.hp[k] > 0 && !(p.onWall || q.onWall)) return false;
        }
        return true;
    }
    static byte TerrainAt(Battle b, Block x) { int c = CellAt(x.x, x.y); return c < 0 ? Field.K.open : b.field.kind[c]; }
    static double ElevAt(Battle b, Block x) { int c = CellAt(x.x, x.y); return c < 0 ? 0 : b.field.elev[c]; }

    static void MoveBlock(Battle b, Block x, double dt)
    {
        var u = U(x.type);
        double? tx = null, ty = null;
        if (x.type == "cannon" && x.state != "routing")
        {
            bool wantsMove = (x.path != null && x.path.Count > 0) || (x.order == "attack" && x.target != null && b.ById(x.target.Value) is Block tt && Dist(x, tt) > RANGE["cannon"] * 0.92);
            if (!wantsMove) { x.limber = 0; x.setup = Math.Min(3, x.setup + dt); }
            else if (x.setup >= 3 || x.limber > 0) { x.limber += dt; if (x.limber < 4) { x.moveT = 0; return; } x.setup = 0; }
        }
        if (x.caracole > 0 && x.state != "routing")
        {
            x.caracole -= dt;
            var t = x.caraFrom != null ? b.ById(x.caraFrom.Value) : null;
            if (t != null) { double a = Math.Atan2(x.y - t.y, x.x - t.x); tx = Clamp(x.x + Math.Cos(a) * 60, 20, FW - 20); ty = Clamp(x.y + Math.Sin(a) * 60, 20, FH - 20); }
        }
        if (x.state == "routing") { tx = x.x; ty = x.side == 0 ? FH + 60 : -60; if (b.field.castle != null && x.side == 1) { tx = b.field.castle.cx; ty = b.field.castle.cy - 40; } }
        else if (tx != null) { }
        else if (x.contact != null && u.cls != "siege") { x.face = Math.Atan2(x.contact.y - x.y, x.contact.x - x.x); x.moveT = 0; return; }
        else if (x.order == "attack")
        {
            var tgt = x.target != null ? b.ById(x.target.Value) : null;
            if (tgt == null || tgt.men <= 0 || tgt.state == "fled") { x.order = null; x.target = null; }
            else if (Shooter(x.type) && x.ammo > 0 && Dist(x, tgt) < RANGE[x.type] * 0.92) { x.face = Math.Atan2(tgt.y - x.y, tgt.x - x.x); x.moveT = 0; return; }
            else if (x.path == null || (x.repath -= dt) <= 0) { x.repath = 2 + (x.id % 7) * 0.15; x.path = b.field.FindPath(x.x, x.y, tgt.x, tgt.y, PassFor(b, x)) ?? new() { (tgt.x, tgt.y) }; }
        }
        if (tx == null && x.path != null && x.path.Count > 0)
        {
            (tx, ty) = (x.path[0].x, x.path[0].y);
            if (Math.Sqrt((tx.Value - x.x) * (tx.Value - x.x) + (ty.Value - x.y) * (ty.Value - x.y)) < 6)
            {
                x.path.RemoveAt(0);
                if (x.path.Count == 0) { x.path = null; if (x.order == "move") x.order = null; }
                return;
            }
        }
        if (tx == null) { x.moveT = 0; if (x.state != "routing") x.state = x.contact != null ? "fighting" : "idle"; return; }
        var kind = TerrainAt(b, x);
        double sp = u.bspeed * T.speed * (x.state == "routing" ? 1.25 : 1) * (x.run ? 1.15 : 1) * (b.weather == "snow" ? 0.85 : 1);
        if (kind == Field.K.forest) sp *= u.cls == "cavalry" ? 0.45 : 0.65; else if (kind == Field.K.ford) sp *= 0.45; else if (kind == Field.K.road) sp *= 1.1;
        sp *= 1 - Math.Max(0, ElevAt(b, x)) * 0.25;
        double ang = Math.Atan2(ty.Value - x.y, tx.Value - x.x);
        double turn = AngDiff(ang, x.face); x.face = ang;
        if (turn > 1) x.moveT = 0;
        double d = Math.Min(sp * dt, Math.Sqrt((tx.Value - x.x) * (tx.Value - x.x) + (ty.Value - x.y) * (ty.Value - x.y)));
        double nx = x.x + Math.Cos(ang) * d, ny = x.y + Math.Sin(ang) * d;
        int c = CellAt(nx, ny);
        if (x.state == "routing" || c < 0 || PassFor(b, x)(b.field.kind[c], c)) { x.x = nx; x.y = ny; } else x.path = null;
        x.moveT += dt; x.state = x.state == "routing" ? "routing" : "moving";
        if (x.state == "routing" && (x.y > FH + 40 || x.y < -40)) x.state = "fled";
    }
    static void Separate(List<Block> alive)
    {
        for (int i = 0; i < alive.Count; i++) for (int j = i + 1; j < alive.Count; j++)
            {
                var p = alive[i]; var q = alive[j]; if (p.side != q.side) continue;
                double d = Dist(p, q), min = (p.r + q.r) * 0.85;
                if (d > 0.01 && d < min)
                {
                    double push = (min - d) / 2, ux = (q.x - p.x) / d, uy = (q.y - p.y) / d;
                    if (p.contact == null) { p.x -= ux * push; p.y -= uy * push; }
                    if (q.contact == null) { q.x += ux * push; q.y += uy * push; }
                }
            }
    }
    static (double m, double shock) FlankMult(Block att, Block def)
    {
        double a = Math.Atan2(att.y - def.y, att.x - def.x); double d = AngDiff(a, def.face);
        return d < Math.PI / 4 ? (1, 0) : d < Math.PI * 0.75 ? (1.35, 0.6) : (1.75, 1.3);
    }
    static double ClassMult(Side side, string cls) { var m = side.mods; return cls == "infantry" ? 1 + M(m, "infAtt") : cls == "ranged" ? 1 + M(m, "rangedAtt") : cls == "cavalry" ? 1 + M(m, "cavAtt") : 1; }
    static void Hit(Battle b, Block def, double dmg)
    {
        var u = U(def.type); var S = b.sides[def.side];
        double hp = u.hp * (1 + M(S.mods, "unitHp"));
        double killed = Math.Min(def.men, dmg / hp);
        def.men -= killed; def.lost += killed;
        if (def.men < 0.5) { def.men = 0; if (def.general) GeneralFalls(b, def.side); }
        if (killed > 0.3 && b.marks.Count < 1500 && b.rng.Chance(0.25)) b.marks.Add((def.x + b.rng.Float(-def.r, def.r), def.y + b.rng.Float(-def.r * 0.6, def.r * 0.6), def.side));
    }
    static void GeneralFalls(Battle b, int side)
    {
        var S = b.sides[side]; if (S.generalSlain) return; S.generalSlain = true;
        b.log.Add(new LogLine { t = b.t, text = $"{S.name}: the general has fallen! The army breaks." });
        foreach (var x in b.blocks) if (x.side == side && x.men > 0 && x.state != "fled") { x.morale = 0; x.state = "routing"; x.order = null; x.path = null; }
    }
    static double Bonus(UNITS_T u, string cls) => u.bonus != null && u.bonus.Has(cls) ? u.bonus[cls] : 1;
    static void MeleeHit(Battle b, Block x, Block tgt, double dt)
    {
        var u = U(x.type); var v = U(tgt.type); if (u.cls == "siege") return;
        var S = b.sides[x.side];
        var fl = FlankMult(x, tgt);
        double m = u.att * Bonus(u, v.cls) * ClassMult(S, u.cls) * (1 + M(S.gen, "att")) * fl.m * (Combat.HEAVY_INF.Contains(x.type) ? 1 + M(S.mods, "heavyInf") : 1)
            * (x.type == "light_cavalry" ? 1 + M(S.mods, "lightCavAtt") : x.type == "spearman" ? 1 + M(S.mods, "spearAtt") : 1) * (u.holy ? 1 + M(S.mods, "holyOrder") : 1);
        var kx = TerrainAt(b, x); var kt = TerrainAt(b, tgt);
        if (u.cls == "cavalry" && kx == Field.K.forest) m *= 0.7;
        if (kt == Field.K.ford || kt == Field.K.river) m *= 1.2;
        if (kx == Field.K.ford) m *= 0.8;
        double de = ElevAt(b, x) - ElevAt(b, tgt); m *= 1 + Clamp(de, -0.4, 0.4) * 0.4;
        if (tgt.state == "routing") m *= 1.5;
        if (u.cls == "cavalry" && x.charge > 0)
        {
            m *= x.type == "pistoleer" ? 1.6 : 2.6;
            if (!x.impact) { x.impact = true; b.fx.Add(new Fx { kind = "impact", x = tgt.x, y = tgt.y, life = 0.6, side = x.side }); if (x.men > 60) b.shake = Math.Min(1, b.shake + 0.5); }
        }
        if (u.cls == "cavalry" && tgt.type == "cannon") m *= 4;
        double pierce = u.pierce ?? 0;
        double def = v.def * (1 - pierce * 0.5) * (tgt.onWall ? 1.4 : 1) * (tgt.surround == 3 ? 0.75 : tgt.surround == 2 ? 0.9 : 1) * (v.holy ? 1 + M(b.sides[tgt.side].mods, "holyOrder") : 1);
        if (tgt.onWall && !x.onWall) m *= 0.3;
        double front = Math.Min(x.men, 40 + x.men * 0.6);
        Hit(b, tgt, front * m * T.melee * dt / (1 + def / 22) * 22);
        tgt.morale -= fl.shock * dt;
        if (x.charge > 0) x.charge -= dt; else x.impact = false;
    }
    static void Shoot(Battle b, Block x, double dt, List<Block> alive)
    {
        x.reload -= dt; if (x.reload > 0) return;
        if (x.type == "handgunner" && (b.weather == "rain" || b.weather == "snow" || TerrainAt(b, x) == Field.K.ford)) return;
        if (x.type == "cannon" && x.setup < 3) return;
        if (x.caracole > 0) return;
        double R = RANGE[x.type] * (1 + Math.Max(0, ElevAt(b, x)) * 0.25) * (x.onWall ? 1.25 : 1);
        Block tgt = null;
        if (x.order == "attack" && x.target != null) { var t = b.ById(x.target.Value); if (t != null && t.men > 0 && Dist(x, t) <= R) tgt = t; }
        if (tgt == null && !x.hold)
        {
            double bd = double.PositiveInfinity;
            foreach (var y in alive) if (y.side != x.side && y.state != "fled")
                {
                    double d0 = Dist(x, y);
                    if (d0 <= R && d0 < bd && (x.type is "cannon" or "catapult" or "trebuchet" ? d0 > 60 : true)) { bd = d0; tgt = y; }
                }
        }
        if (tgt == null) return;
        var u = U(x.type); var v = U(tgt.type); var S = b.sides[x.side];
        x.reload = RELOAD[x.type]; x.ammo -= 1; x.face = Math.Atan2(tgt.y - x.y, tgt.x - x.x);
        double d = Dist(x, tgt);
        double acc = Clamp(1.05 - d / R * 0.55, 0.4, 1) * (1 - Math.Min(0.5, SmokeAt(b, x.x, x.y) * 0.08));
        double m = x.men * u.att * Bonus(u, v.cls) * ClassMult(S, u.cls) * acc * T.volley;
        if (u.cls == "siege") m *= 0.35;
        if (TerrainAt(b, tgt) == Field.K.forest) m *= 0.6; if (tgt.onWall) m *= 0.5; if (tgt.general) m *= 0.4;
        if (x.onWall) m *= 1.3;
        double def = v.def * (1 - (u.pierce ?? 0) * 0.5);
        bool gun = GUNS.Contains(x.type);
        if (x.type == "cannon" && d < 130)
        {
            foreach (var y in alive) if (y.side != x.side && y.state != "fled" && Dist(x, y) < 140 && AngDiff(Math.Atan2(y.y - x.y, y.x - x.x), x.face) < 0.45) { Hit(b, y, m * 1.4 / (1 + U(y.type).def / 22)); y.morale -= 6; }
        }
        else
        {
            Hit(b, tgt, m / (1 + def / 22));
            if (x.type == "cannon")
            {
                double f = 0.5, ux = (tgt.x - x.x) / Math.Max(1, d), uy = (tgt.y - x.y) / Math.Max(1, d);
                foreach (var y in alive)
                {
                    if (y == tgt || y.side == x.side || f < 0.2) continue;
                    double along = (y.x - x.x) * ux + (y.y - x.y) * uy;
                    if (along <= d || along > d + 220) continue;
                    double lat = Math.Abs((y.x - x.x) * uy - (y.y - x.y) * ux);
                    if (lat < y.r + 8) { Hit(b, y, m * f / (1 + U(y.type).def / 22)); f /= 2; }
                }
            }
        }
        double shock = gun ? 3 * (v.cls == "cavalry" ? 2 : 1) * (tgt.facedGuns ? 1 : 1.5) : ((u.pierce ?? 0) != 0 ? 1.6 : 0.8) * (u.cls == "siege" ? 2 : 1);
        tgt.morale -= shock; if (gun) tgt.facedGuns = true;
        if (gun)
        {
            if (b.smoke.Count < 160) b.smoke.Add(new Smoke { x = x.x + Math.Cos(x.face) * x.r, y = x.y + Math.Sin(x.face) * x.r, r = 14 + (x.type == "cannon" ? 10 : 0), a = x.type == "cannon" ? 1.2 : 0.8 });
            b.fx.Add(new Fx { kind = "flash", x = x.x + Math.Cos(x.face) * x.r, y = x.y + Math.Sin(x.face) * x.r, life = 0.25 });
            if (x.type == "cannon") b.shake = Math.Min(1, b.shake + 0.15);
        }
        if (x.type == "pistoleer") { x.caracole = 3; x.caraFrom = tgt.id; }
        b.shots.Add(new Shot { x0 = x.x, y0 = x.y, x1 = tgt.x + b.rng.Float(-tgt.r, tgt.r), y1 = tgt.y + b.rng.Float(-tgt.r / 2, tgt.r / 2), life = x.type == "cannon" ? 0.7 : 0.5,
            kind = u.cls == "siege" ? (x.type == "cannon" ? "ball" : "stone") : gun ? "shot" : x.type == "crossbowman" ? "bolt" : "arrow" });
    }
    static void WallWork(Battle b, Block x, double dt)
    {
        var f = b.field; var u = U(x.type);
        if (x.order != "wall" && u.cls != "siege") return;
        int? cell = x.wallCell;
        if (cell == null || f.hp[cell.Value] <= 0)
        {
            if (u.cls != "siege") { if (x.order == "wall") x.order = null; return; }
            double bd = double.PositiveInfinity; cell = null;
            for (int i = 0; i < f.kind.Length; i++) if ((f.kind[i] == Field.K.wall || f.kind[i] == Field.K.gate) && f.hp[i] > 0)
                {
                    if (x.type == "ram" && f.kind[i] != Field.K.gate) continue;
                    double cx0 = (i % GW + 0.5) * CELL, cy0 = (i / GW + 0.5) * CELL; double dd = Math.Sqrt((cx0 - x.x) * (cx0 - x.x) + (cy0 - x.y) * (cy0 - x.y)); if (dd < bd) { bd = dd; cell = i; }
                }
            x.wallCell = cell; if (cell == null) return;
        }
        int ce = cell.Value;
        double cx = (ce % GW + 0.5) * CELL, cy = (ce / GW + 0.5) * CELL; double d = Math.Sqrt((cx - x.x) * (cx - x.x) + (cy - x.y) * (cy - x.y));
        double reach = x.type == "ram" || u.cls != "siege" ? x.r + 16 : RANGE[x.type];
        if (d > reach) { if (x.path == null && x.state != "routing") x.path = f.FindPath(x.x, x.y, cx, cy + (cy < x.y ? CELL * 1.5 : -CELL * 1.5), PassFor(b, x)); return; }
        x.path = null; x.face = Math.Atan2(cy - x.y, cx - x.x);
        x.wallT -= dt; if (x.wallT > 0) return;
        double dmg;
        if (u.cls == "siege")
        {
            x.wallT = x.type == "ram" ? 2 : RELOAD[x.type];
            dmg = (u.wallDmg ?? 1) * x.men * 0.6 * (1 + M(b.sides[0].mods, "siegeDmg") + M(b.sides[0].gen, "siegeDmg"));
            if (x.type != "ram") b.shots.Add(new Shot { x0 = x.x, y0 = x.y, x1 = cx, y1 = cy, life = 0.6, kind = "stone" });
        }
        else { x.wallT = 1; dmg = x.men * 0.02 * (f.kind[ce] == Field.K.gate ? 1 : 0.4); }
        f.hp[ce] = (float)Math.Max(0, f.hp[ce] - dmg); b.wallDamage += dmg;
        if (f.hp[ce] <= 0)
        {
            b.log.Add(new LogLine { t = b.t, text = f.kind[ce] == Field.K.gate ? "The gate is broken!" : "A breach in the wall!" });
            foreach (int o in new[] { -1, 1, -GW, GW }) { int n = ce + o; if (n >= 0 && n < f.kind.Length && f.kind[n] == Field.K.wall) f.hp[n] = Math.Min(f.hp[n], f.maxHp[n] * 0.3f); }
        }
    }
    static void MoraleTick(Battle b, Block x, double dt, List<Block> alive)
    {
        if (x.men <= 0 || x.state == "fled") return;
        var u = U(x.type); var S = b.sides[x.side];
        double lossFrac = x.lost / Math.Max(1, x.max); x.lost = 0;
        x.morale -= lossFrac * 95 * (65 / u.morale) * (x.surround == 3 ? 2 : 1);
        if (x.surround == 2) x.morale -= 0.6 * dt;
        var g = alive.FirstOrDefault(y => y.side == x.side && y.general && y.men > 0);
        bool near = g != null && Dist(g, x) < T.auraR;
        bool pressed = x.contact != null || alive.Any(y => y.side != x.side && y.state != "routing" && Dist(x, y) < 90);
        if (!pressed) x.morale = Math.Min(x.morale0, x.morale + (0.35 + (near ? 0.6 : 0)) * dt);
        else if (near) x.morale += 0.12 * dt;
        if (x.state == "routing")
        {
            if (!S.generalSlain && !x.rallied && x.morale > T.rally && !pressed) { x.state = "idle"; x.rallied = true; x.order = null; x.path = null; b.log.Add(new LogLine { t = b.t, text = $"{S.name}: {u.name} rally." }); }
            return;
        }
        if (x.morale < T.rout && !x.general && x.surround == 3)
        {
            b.surrendered[x.side] += x.men; S.surrenderedUnits ??= new NumMap();
            S.surrenderedUnits[x.type] = M(S.surrenderedUnits, x.type) + x.men;
            x.men = 0; x.state = "fled"; x.surrendered = true;
            b.log.Add(new LogLine { t = b.t, text = $"{S.name}: surrounded {u.name} throw down their arms and surrender." });
            return;
        }
        if (x.morale < T.rout && !x.general)
        {
            x.state = "routing"; x.order = null; x.path = null; x.morale = Math.Max(0, x.morale);
            b.log.Add(new LogLine { t = b.t, text = $"{S.name}: {u.name} break and run!" });
            foreach (var y in alive) if (y.side == x.side && y != x && Dist(x, y) < 150) y.morale -= 6;
        }
        if (u.cls == "cavalry" && x.state == "moving" && x.moveT > 2 && alive.Any(y => y.side != x.side && y.state != "fled" && Dist(x, y) < x.r + y.r + 110)) x.charge = 1.6;
    }
    static void CheckEnd(Battle b)
    {
        for (int side = 0; side < 2; side++)
        {
            bool fighting = b.blocks.Any(x => x.side == side && x.men > 0 && x.state != "routing" && x.state != "fled" && !x.general);
            if (!fighting || b.sides[side].withdrew)
            {
                b.over = true; b.winner = 1 - side;
                b.reason = b.sides[side].withdrew ? $"{b.sides[side].name} withdrew from the field" : b.sides[side].generalSlain ? $"{b.sides[side].name}'s general fell and the army broke" : $"{b.sides[side].name} was routed";
                return;
            }
        }
        if (b.t >= T.timeLimit) { b.over = true; b.winner = 1; b.reason = "Time ran out: the attack stalled and the defenders held"; }
    }
    public static void Withdraw(Battle b, int side)
    {
        b.sides[side].withdrew = true;
        foreach (var x in b.blocks) if (x.side == side && x.men > 0 && x.state != "fled") { x.state = "routing"; x.order = null; }
        CheckEnd(b);
    }

    // ------------------------------------------------------------------ battle AI
    static void BattleAI(Battle b, int s, bool full)
    {
        var mine = b.blocks.Where(x => x.side == s && x.men > 0 && x.state != "routing" && x.state != "fled").ToList();
        var foes = b.blocks.Where(x => x.side != s && x.men > 0 && x.state != "routing" && x.state != "fled").ToList();
        if (mine.Count == 0 || foes.Count == 0) return;
        (double x, double y) Cen(List<Block> L) => (L.Average(x => x.x), L.Average(x => x.y));
        var fc = Cen(foes); var mc = Cen(mine);
        Block Nearest(Block x, List<Block> L = null) { L ??= foes; double bd = double.PositiveInfinity; Block best = null; foreach (var y in L) { double d = Dist(x, y); if (d < bd) { bd = d; best = y; } } return best; }
        foreach (var x in mine) if (x.general && (full || x.order == null))
            {
                var threat = Nearest(x);
                if (threat != null && Dist(x, threat) < 220)
                {
                    double a = Math.Atan2(x.y - threat.y, x.x - threat.x);
                    SetMove(b, x, Clamp(x.x + Math.Cos(a) * 140, 30, FW - 30), Clamp(x.y + Math.Sin(a) * 140, 30, FH - 30));
                }
                else if (full)
                {
                    double a = Math.Atan2(mc.y - fc.y, mc.x - fc.x);
                    double tx = Clamp(mc.x + Math.Cos(a) * 130, 40, FW - 40), ty = Clamp(mc.y + Math.Sin(a) * 130, 40, FH - 40);
                    if (Math.Sqrt((tx - x.x) * (tx - x.x) + (ty - x.y) * (ty - x.y)) > 60 && x.contact == null) SetMove(b, x, tx, ty);
                }
            }
        if (!full) return;
        var castle = b.field.castle;
        bool attacker = s == 0;
        if (castle != null && attacker)
        {
            var breach = FindBreach(b);
            foreach (var x in mine)
            {
                if (x.general) continue; var cls = U(x.type).cls;
                if (cls == "siege") { if (x.order != "wall") { x.order = "wall"; x.wallCell = null; } continue; }
                if (breach != null)
                {
                    var inside = foes.Where(y => !y.onWall).ToList();
                    var tgt = Nearest(x, inside.Count > 0 ? inside : foes);
                    if (tgt != null && x.target != tgt.id) { x.order = "attack"; x.target = tgt.id; x.path = null; }
                    continue;
                }
                bool hasEngines = mine.Any(y => U(y.type).cls == "siege");
                if (cls == "ranged") { var tgt = Nearest(x); if (tgt != null && Dist(x, tgt) > RANGE[x.type] * 0.85 && x.path == null) SetMove(b, x, x.x, Clamp(tgt.y + RANGE[x.type] * 0.8, 0, FH - 30)); continue; }
                if (!hasEngines && cls == "infantry")
                {
                    if (x.order != "wall" || (x.wallCell != null && b.field.hp[x.wallCell.Value] <= 0))
                    {
                        var gs = castle.gates.Where(i => b.field.hp[i] > 0).OrderByDescending(i => i).ToList();
                        if (gs.Count == 0) continue;
                        x.order = "wall"; x.wallCell = gs[0];
                    }
                    continue;
                }
                double stand = castle.cy + castle.rings[^1].hh + 170; if (x.path == null && Math.Abs(x.y - stand) > 40) SetMove(b, x, x.x, stand);
            }
            return;
        }
        if (castle != null && !attacker)
        {
            var breach = FindBreach(b);
            foreach (var x in mine)
            {
                if (x.general || x.onWall) continue;
                var intruder = foes.Where(y => InsideCastle(castle, y)).OrderBy(p => Dist(x, p)).FirstOrDefault();
                if (intruder != null) { if (x.target != intruder.id) { x.order = "attack"; x.target = intruder.id; x.path = null; } }
                else if (breach != null && x.path == null && x.contact == null) SetMove(b, x, breach.Value.x, breach.Value.y - 40);
            }
            return;
        }
        double mineStr = mine.Sum(x => x.men * U(x.type).att), foeStr = foes.Sum(x => x.men * U(x.type).att);
        double myRanged = mine.Where(x => U(x.type).cls == "ranged").Sum(x => x.men), foeRanged = foes.Where(x => U(x.type).cls == "ranged").Sum(x => x.men);
        bool advance = attacker || b.t > 150 || foeRanged > myRanged * 1.4 || mineStr > foeStr * 1.8;
        bool engaged = mine.Any(x => x.contact != null);
        foreach (var x in mine)
        {
            if (x.general || x.contact != null) continue;
            var cls = U(x.type).cls;
            if (cls == "siege") continue;
            if (cls == "ranged")
            {
                var tgt = Nearest(x); if (tgt == null) continue;
                if (Dist(x, tgt) > RANGE[x.type] * 0.9 && advance && x.path == null)
                {
                    double a = Math.Atan2(tgt.y - x.y, tgt.x - x.x);
                    SetMove(b, x, x.x + Math.Cos(a) * (Dist(x, tgt) - RANGE[x.type] * 0.8), x.y + Math.Sin(a) * (Dist(x, tgt) - RANGE[x.type] * 0.8));
                }
                if (Dist(x, tgt) < 70 && x.path == null) { double a = Math.Atan2(x.y - tgt.y, x.x - tgt.x); SetMove(b, x, x.x + Math.Cos(a) * 80, x.y + Math.Sin(a) * 80); }
                continue;
            }
            if (x.type == "pistoleer")
            {
                var prey = foes.Where(y => !y.general && y.type != "pikeman" && (U(y.type).def >= 10 || U(y.type).cls == "cavalry")).OrderBy(p => Dist(x, p)).FirstOrDefault()
                    ?? Nearest(x, foes.Where(y => !y.general && y.type != "pikeman").ToList());
                if (prey != null && (advance || Dist(x, prey) < 300) && x.target != prey.id) { x.order = "attack"; x.target = prey.id; x.path = null; }
                continue;
            }
            if (cls == "cavalry")
            {
                var soft = foes.Where(y => (U(y.type).cls == "ranged" || U(y.type).cls == "siege") && !y.general).ToList();
                var busy = foes.Where(y => y.contact != null && !y.general).ToList();
                var pick = (engaged && busy.Count > 0 ? busy : soft).OrderBy(p => Dist(x, p)).FirstOrDefault();
                if (pick != null && (advance || Dist(x, pick) < 300)) { if (x.target != pick.id) { x.order = "attack"; x.target = pick.id; x.path = null; } }
                continue;
            }
            var t2 = Nearest(x, foes.Where(y => !y.general).ToList()) ?? Nearest(x);
            if (t2 == null) continue;
            if (advance || Dist(x, t2) < 160) { if (x.target != t2.id) { x.order = "attack"; x.target = t2.id; x.path = null; } }
        }
    }
    static bool InsideCastle(Castle c, Block x) { var r = c.rings[0]; return Math.Abs(x.x - c.cx) < r.hw && Math.Abs(x.y - c.cy) < r.hh; }
    static (double x, double y)? FindBreach(Battle b)
    {
        var f = b.field; (double x, double y)? best = null;
        for (int i = 0; i < f.kind.Length; i++) if ((f.kind[i] == Field.K.wall || f.kind[i] == Field.K.gate) && f.maxHp[i] > 0 && f.hp[i] <= 0)
            {
                double x = (i % GW + 0.5) * CELL, y = (i / GW + 0.5) * CELL; var c = f.castle; var r = c.rings[0];
                if (Math.Abs(x - c.cx) <= r.hw + CELL && Math.Abs(y - c.cy) <= r.hh + CELL) { if (best == null || y > best.Value.y) best = (x, y); }
            }
        return best;
    }

    /// <summary>Run to the end with both sides on AI (tests, or "finish the battle" on request).</summary>
    public static Battle RunToEnd(Battle b, double dt = 0.25) { if (b.phase == "deploy") Start(b); var pl = b.playerSide; b.playerSide = null; while (!b.over) Step(b, dt); b.playerSide = pl; return b; }

    /// <summary>The finished battle in the campaign result shape that Armies.battle() takes (tactical.js toResult).</summary>
    public static BattleReport ToResult(Battle b)
    {
        var outs = new SideReport[2];
        for (int i = 0; i < 2; i++)
        {
            var S = b.sides[i]; var survivors = new NumMap(); var losses = new NumMap();
            bool foeCav = b.blocks.Any(x => x.side != i && x.men > 0 && U(x.type).cls == "cavalry" && x.state != "fled" && x.state != "routing");
            bool lost = b.winner != i;
            foreach (var x in b.blocks)
            {
                if (x.side != i || x.general) continue;
                double men = x.men;
                if (lost && (x.state == "routing" || x.state == "fled")) men *= 1 - (S.withdrew ? 0.05 : foeCav ? 0.16 : 0.08);
                survivors[x.type] = M(survivors, x.type) + men;
            }
            foreach (var (t, s0) in S.startUnits)
            {
                if (C.UNITS[t]?.noRecruit == true) continue;
                double sv = Math.Min(s0, Math.Round(M(survivors, t)));
                survivors[t] = sv; losses[t] = s0 - sv;
            }
            var aliveB = b.blocks.Where(x => x.side == i && x.men > 0 && !x.general).ToList();
            double morale = aliveB.Count > 0 ? aliveB.Average(x => x.morale) : 10;
            outs[i] = new SideReport { start = S.startUnits, losses = losses, survivors = survivors, morale = Math.Round(Clamp(morale + 30, 10, 100)), strength = Math.Round(Combat.strength(S.startUnits, S.mods)) };
        }
        double hpNow = 0, hpMax = 0; foreach (var v in b.field.hp) hpNow += v; foreach (var v in b.field.maxHp) hpMax += v;
        var rep = new BattleReport
        {
            winner = b.winner == 0 ? "attacker" : "defender", reason = b.reason, rounds = b.mlog.Count, log = b.mlog.TakeLast(80).ToList(), terrain = b.field.terrain, assault = b.siege,
            fort = b.field.castle != null ? NumMap.Of(("level", b.field.castle.level), ("wallRatio", Math.Round(100 * hpNow / Math.Max(1, hpMax)) / 100)) : null,
            attacker = outs[0], defender = outs[1], recovered = new NumMap(), manual = true,
            generalSlain = b.sides[0].generalSlain ? "attacker" : b.sides[1].generalSlain ? "defender" : null,
        };
        Events = b.log.TakeLast(30).Select(l => $"{Math.Floor(l.t / 60)}:{Math.Floor(l.t % 60):00} {l.text}").ToList();
        rep.extra = new Dictionary<string, System.Text.Json.JsonElement>
        {
            ["wallDamage"] = System.Text.Json.JsonSerializer.SerializeToElement(Math.Round(b.wallDamage)),
            ["wallTotal"] = System.Text.Json.JsonSerializer.SerializeToElement(Math.Round(hpMax)),
            ["weather"] = System.Text.Json.JsonSerializer.SerializeToElement(b.weather),
            ["duration"] = System.Text.Json.JsonSerializer.SerializeToElement(Math.Round(b.t)),
        };
        return rep;
    }
    /// <summary>The last battle's event lines (for the result screen).</summary>
    [ThreadStatic] public static List<string> Events;
}
