using Imperium.Data;
using Imperium.Sim;

namespace Imperium.Battle;

/// <summary>1.4.7 battle/naval.js: the manual sea fight (1.1) on water shaped like the place (river channel, coastal waters
/// with a shoreline, or open ocean), with WIND. Pure simulation, testable headless.
/// Wind (approved): seeded direction and strength (calm / moderate / strong) that drifts slowly. Running before the wind
/// is faster; a sailing ship cannot point straight into it and must tack. Light (oared) ships care least, Heavy most.
/// The side upwind of its target (weather gauge) gets a small attack and boarding bonus. Strong wind spoils aim.</summary>
public static class Naval
{
    public const double SW = 1200, SH = 800;
    public static class WIND
    {
        public static readonly Dictionary<string, (double str, string name)> levels = new() { ["calm"] = (0.25, "Calm"), ["moderate"] = (0.6, "Moderate wind"), ["strong"] = (1, "Strong wind") };
        public static readonly Dictionary<string, double> sens = new() { ["light"] = 0.35, ["medium"] = 0.8, ["heavy"] = 1 };
        public const double downwindBonus = 0.45, irons = 0.18, noGo = 2.35, gauge = 0.1, strongAim = 0.25, drift = 0.02;
    }
    static readonly Dictionary<string, double> RANGE = new() { ["light"] = 150, ["medium"] = 190, ["heavy"] = 230 };
    static readonly Dictionary<string, double> BASE_SPEED = new() { ["light"] = 62, ["medium"] = 50, ["heavy"] = 40 };
    static readonly Dictionary<string, double> RADIUS = new() { ["light"] = 18, ["medium"] = 24, ["heavy"] = 31 };
    const double RELOAD = 3.2; const int MAX_TOKENS = 24;
    static readonly string[] TYPES = { "heavy", "medium", "light" };
    static double NV(string k) => C.NAVAL[k];

    public sealed class SideIn { public string name; public Flag flag; public int owner; public NumMap ships; public double morale = 100; public double admiral; public bool home; }
    public sealed class Side { public string name; public Flag flag; public int owner; public NumMap start, lost; public double morale, admiral; public bool flagshipSunk, fled, auto, home; }
    public sealed class Ship
    {
        public int id, side; public string type; public double n, n0, hp, hpMax, x, y, heading, reload, tackT; public int? target; public (double x, double y)? dest;
        public string state = "ok"; public bool flagship, board; public int tackSign = 1;
    }
    public sealed class Fx { public string kind; public double x, y, tx, ty, t; public int side; }
    public sealed class Wind { public double dir, str; public string level; }
    public sealed class Battle
    {
        public double t; public Rng rng; public string water; public int playerSide; public List<Ship> ships = new(); public List<Fx> fx = new();
        public List<Tactical.LogLine> log = new(); public bool over; public int? winner; public string reason; public Wind wind; public List<Side> sides = new();
        public double shake; public List<(double y0, double y1)> land; public double minY, maxY; public double? endT;
    }
    public sealed class Opts { public string water, seed; public int? playerSide; }

    public static Battle Create(SideIn att, SideIn def, Opts opts)
    {
        var rng = new Rng("naval:" + (string.IsNullOrEmpty(opts.seed) ? "x" : opts.seed));
        var water = opts.water ?? "coast";
        double lvlRoll = rng.Next(); string level = lvlRoll < 0.25 ? "calm" : lvlRoll < 0.75 ? "moderate" : "strong";
        var b = new Battle { rng = rng, water = water, playerSide = opts.playerSide ?? 0, wind = new Wind { dir = rng.Float(0, Math.PI * 2), level = level, str = WIND.levels[level].str } };
        b.land = water == "river" ? new() { (0, 240), (SH - 240, SH) } : water == "coast" ? new() { (SH - 130, SH) } : new();
        b.minY = water == "river" ? 250 : 20; b.maxY = water == "river" ? SH - 250 : water == "coast" ? SH - 140 : SH - 20;
        var ins = new[] { att, def };
        for (int side = 0; side < 2; side++)
        {
            var S = ins[side];
            double G(string t) => S.ships.Get(t, 0);
            double total = G("light") + G("medium") + G("heavy");
            double per = Math.Max(1, Math.Ceiling(total / MAX_TOKENS));
            var flagType = TYPES.FirstOrDefault(t => G(t) > 0);
            var st = new NumMap(); foreach (var kv in S.ships) st[kv.Key] = kv.Value;
            b.sides.Add(new Side { name = S.name, flag = S.flag, owner = S.owner, start = st, lost = NumMap.Of(("light", 0.0), ("medium", 0.0), ("heavy", 0.0)), morale = S.morale + NV("flagshipMorale"), admiral = S.admiral, auto = side != b.playerSide, home = S.home });
            var tokens = new List<(string type, double n)>();
            foreach (var t in TYPES) { double n = G(t); while (n > 0) { double k = Math.Min(per, n); tokens.Add((t, k)); n -= k; } }
            double x0 = side == 0 ? 140 : SW - 140;
            int flagIdx = tokens.FindIndex(q => q.type == flagType);
            for (int i = 0; i < tokens.Count; i++)
            {
                var tk = tokens[i]; int col = i / 6, row = i % 6;
                double y = b.minY + (b.maxY - b.minY) * ((row + 0.5) / Math.Min(6, tokens.Count));
                bool fs = tk.type == flagType && i == flagIdx;
                double hp = C.SHIPS[tk.type].hull * tk.n * (fs ? 1 + NV("flagshipHull") / tk.n : 1);
                b.ships.Add(new Ship
                {
                    id = b.ships.Count + 1, side = side, type = tk.type, n = tk.n, n0 = tk.n, hp = hp, hpMax = hp, x = x0 + (side == 0 ? -col : col) * 55, y = y, heading = side == 0 ? 0 : Math.PI,
                    reload = rng.Float(0, RELOAD), flagship = fs,
                });
            }
        }
        b.log.Add(new Tactical.LogLine { t = 0, text = $"{WIND.levels[level].name} from the {Compass(b.wind.dir + Math.PI)}." });
        return b;
    }

    public static string Compass(double a)
    {
        var d = new[] { "east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east" };
        double m = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        return d[(int)Math.Round(m / (Math.PI / 4)) % 8];
    }
    static double AngDiff(double a, double b) { double d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; }

    /// <summary>Speed factor for a heading under this wind (wind.dir = the direction the wind blows TOWARDS).</summary>
    public static double WindFactor(Battle b, string type, double heading)
    {
        double off = Math.Abs(AngDiff(heading, b.wind.dir)), f;
        if (off >= WIND.noGo) f = WIND.irons;
        else if (off <= Math.PI / 2) f = 1 + WIND.downwindBonus * b.wind.str * Math.Cos(off);
        else f = 1 - (1 - WIND.irons) * ((off - Math.PI / 2) / (WIND.noGo - Math.PI / 2)) * (0.4 + 0.6 * b.wind.str);
        return 1 + (f - 1) * WIND.sens[type];
    }
    static double Steer(Battle b, Ship s, double tx, double ty, double dt)
    {
        double want = Math.Atan2(ty - s.y, tx - s.x);
        double off = AngDiff(want, b.wind.dir + Math.PI);
        if (s.type != "light" && Math.Abs(off) < Math.PI - WIND.noGo + 0.05)
        {
            s.tackT -= dt; if (s.tackT <= 0) { s.tackSign = -s.tackSign; s.tackT = 4 + (s.id % 3); }
            return b.wind.dir + Math.PI + s.tackSign * (Math.PI - WIND.noGo + 0.08);
        }
        return want;
    }
    public static bool Alive(Ship s) => s.state != "sunk" && s.state != "fled";
    public static bool UpwindOf(Battle b, Ship a, Ship t) => (t.x - a.x) * Math.Cos(b.wind.dir) + (t.y - a.y) * Math.Sin(b.wind.dir) > 0;
    static double Dist(double ax, double ay, double bx, double by) => Math.Sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
    public static double ShipRadius(string t) => RADIUS[t];
    public static Ship ById(Battle b, int id) { foreach (var s in b.ships) if (s.id == id) return s; return null; }

    public static void Step(Battle b, double dt)
    {
        if (b.over) return;
        b.t += dt; var rng = b.rng;
        b.wind.dir += (rng.Next() - 0.5) * WIND.drift * 2 * dt;
        if (b.shake > 0) b.shake = Math.Max(0, b.shake - dt * 8);
        for (int i = 0; i < b.sides.Count; i++) if (b.sides[i].auto) AI(b, i);
        foreach (var s in b.ships)
        {
            if (!Alive(s)) continue;
            var S = b.sides[s.side];
            if (S.fled || s.state == "fleeing") { s.dest = (s.side == 0 ? -80 : SW + 80, s.y); s.target = null; }
            var tgt = s.target is int tid ? b.ships.FirstOrDefault(x => x.id == tid && Alive(x)) : null;
            if (s.target != null && tgt == null) s.target = null;
            (double x, double y)? goal = s.dest;
            if (tgt != null) { double d = Dist(tgt.x, tgt.y, s.x, s.y); goal = d > RANGE[s.type] * 0.75 || s.board ? (tgt.x, tgt.y) : null; }
            if (goal is (double gx, double gy))
            {
                double hd = Steer(b, s, gx, gy, dt);
                double turn = AngDiff(hd, s.heading); s.heading += Math.Sign(turn) * Math.Min(Math.Abs(turn), dt * (s.type == "light" ? 1.6 : s.type == "medium" ? 1.1 : 0.8));
                double v = BASE_SPEED[s.type] * WindFactor(b, s.type, s.heading) * (0.5 + 0.5 * s.hp / s.hpMax);
                s.x += Math.Cos(s.heading) * v * dt; s.y += Math.Sin(s.heading) * v * dt;
                if (s.dest is (double dx, double dy) && tgt == null && Dist(dx, dy, s.x, s.y) < 12) s.dest = null;
            }
            s.y = Math.Max(b.minY + RADIUS[s.type], Math.Min(b.maxY - RADIUS[s.type], s.y));
            if (s.x < -60 || s.x > SW + 60) { s.state = "fled"; continue; }
            s.reload -= dt;
            var shootAt = tgt != null && Dist(tgt.x, tgt.y, s.x, s.y) <= RANGE[s.type] ? tgt : Nearest(b, s, RANGE[s.type]);
            if (shootAt != null && s.reload <= 0 && s.state != "fleeing")
            {
                s.reload = RELOAD * (0.85 + rng.Next() * 0.3);
                double gauge = UpwindOf(b, s, shootAt) ? 1 + WIND.gauge : 1;
                double aim = (b.wind.level == "strong" ? 1 - WIND.strongAim : 1) * (0.75 + 0.5 * rng.Next());
                double home = Fleets.waterMult(s.type, b.water);
                double dmg = C.SHIPS[s.type].att * s.n * RELOAD * 0.5 * aim * gauge * home * (S.home ? 1 + HomeWaters.BONUS : 1) * (1 + S.admiral) * (0.6 + 0.4 * Math.Min(1.2, S.morale / 100));
                Hit(b, shootAt, dmg);
                b.fx.Add(new Fx { kind = "shot", x = s.x, y = s.y, tx = shootAt.x, ty = shootAt.y, side = s.side });
            }
            foreach (var o in b.ships)
            {
                if (o.side == s.side || !Alive(o)) continue;
                double d = Dist(o.x, o.y, s.x, s.y); if (d > RADIUS[s.type] + RADIUS[o.type]) continue;
                double gauge = UpwindOf(b, s, o) ? 1 + WIND.gauge : 1;
                Hit(b, o, C.SHIPS[s.type].att * s.n * dt * 1.4 * gauge * (b.water == "river" && s.type == "medium" ? 1 - Fleets.MEDIUM_RIVER_PENALTY : 1) * (S.home ? 1 + HomeWaters.BONUS : 1));
                if (rng.Chance(dt * 0.5)) { b.fx.Add(new Fx { kind = "board", x = (o.x + s.x) / 2, y = (o.y + s.y) / 2 }); b.shake = 1; }
                double dd = d == 0 ? 1 : d, ux = (s.x - o.x) / dd, uy = (s.y - o.y) / dd; s.x += ux * 10 * dt; s.y += uy * 10 * dt;
            }
        }
        foreach (var f in b.fx) f.t += dt;
        b.fx.RemoveAll(f => f.t >= (f.kind == "shot" ? 0.5 : f.kind == "sink" ? 3 : 0.8));
        for (int i = 0; i < 2; i++)
        {
            var S = b.sides[i]; double hpNow = 0, hpMax = 0;
            foreach (var x in b.ships) if (x.side == i) { hpMax += x.hpMax; if (Alive(x)) hpNow += x.hp; }
            double target = 100 - (1 - hpNow / Math.Max(1, hpMax)) * 90 - (S.flagshipSunk ? 35 : 0);
            S.morale = Math.Min(S.morale, target + NV("flagshipMorale"));
            if (!S.fled && (S.morale < NV("retreatMorale") || S.flagshipSunk)) { S.fled = true; b.log.Add(new Tactical.LogLine { t = b.t, text = $"{S.name} {(S.flagshipSunk ? "lost its flagship and " : "")}breaks off." }); }
        }
        var left = new int[2]; for (int i = 0; i < 2; i++) left[i] = b.ships.Count(x => x.side == i && Alive(x) && !b.sides[i].fled);
        if (left[0] == 0 || left[1] == 0 || b.t > 240)
        {
            var fled = new[] { b.sides[0].fled || left[0] == 0, b.sides[1].fled || left[1] == 0 };
            int? w = fled[0] && !fled[1] ? 1 : fled[1] && !fled[0] ? 0 : null;
            if (w == null) { double h0 = b.ships.Where(x => x.side == 0 && Alive(x)).Sum(x => x.hp), h1 = b.ships.Where(x => x.side == 1 && Alive(x)).Sum(x => x.hp); w = h0 >= h1 ? 0 : 1; }
            b.endT ??= b.t;
            if (b.t - b.endT > 3 || (left[0] == 0 && left[1] == 0)) { b.over = true; b.winner = w; b.reason = left[1 - w.Value] == 0 ? "The enemy fleet was destroyed or fled" : "Time ran out"; }
        }
    }

    static Ship Nearest(Battle b, Ship s, double range)
    {
        Ship best = null; double bd = range;
        foreach (var o in b.ships) if (o.side != s.side && Alive(o)) { double d = Dist(o.x, o.y, s.x, s.y); if (d <= bd) { bd = d; best = o; } }
        return best;
    }
    static void Hit(Battle b, Ship o, double dmg)
    {
        o.hp -= dmg;
        double per = o.hpMax / o.n0;
        while (o.n > 0 && o.hp < per * (o.n - 1) - 0.01) { o.n--; b.sides[o.side].lost[o.type] += 1; b.fx.Add(new Fx { kind = "sink", x = o.x + (b.rng.Next() - 0.5) * 10, y = o.y }); }
        if (o.hp <= 0)
        {
            if (o.n > 0) { b.sides[o.side].lost[o.type] += o.n; o.n = 0; }
            o.state = "sunk"; b.fx.Add(new Fx { kind = "sink", x = o.x, y = o.y });
            if (o.flagship) { b.sides[o.side].flagshipSunk = true; b.log.Add(new Tactical.LogLine { t = b.t, text = $"{b.sides[o.side].name}'s flagship goes down!" }); b.shake = 1.5; }
        }
    }

    /// <summary>Battle AI: keep the flagship back, close on the nearest enemy.</summary>
    public static void AI(Battle b, int side)
    {
        var S = b.sides[side]; if (S.fled) return;
        foreach (var s in b.ships)
        {
            if (s.side != side || !Alive(s)) continue;
            if (s.flagship)
            {
                var foe = Nearest(b, s, 9999);
                s.target = foe != null && Dist(foe.x, foe.y, s.x, s.y) < RANGE[s.type] ? foe.id : null;
                if (s.target == null) s.dest = (side == 0 ? 220 : SW - 220, (b.minY + b.maxY) / 2);
                continue;
            }
            if (s.target is int t && b.ships.Any(x => x.id == t && Alive(x))) continue;
            var f2 = Nearest(b, s, 9999); if (f2 == null) continue;
            s.target = f2.id; s.board = s.type != "light" && s.hp / s.hpMax > 0.6 && f2.hp / f2.hpMax < 0.5;
        }
    }

    /// <summary>Player orders: an enemy under the point is attacked, otherwise sail there.</summary>
    public static Ship Order(Battle b, ICollection<int> ids, double x, double y)
    {
        var enemy = b.ships.FirstOrDefault(o => o.side != b.playerSide && Alive(o) && Dist(o.x, o.y, x, y) < RADIUS[o.type] + 8);
        foreach (var s in b.ships) if (ids.Contains(s.id) && Alive(s) && s.side == b.playerSide)
        { if (enemy != null) { s.target = enemy.id; s.dest = null; s.board = false; } else { s.target = null; s.dest = (x, y); } }
        return enemy;
    }
    public static void Board(Battle b, ICollection<int> ids) { foreach (var s in b.ships) if (ids.Contains(s.id) && s.side == b.playerSide) s.board = true; }
    public static void Retreat(Battle b, int side) { b.sides[side].fled = true; b.log.Add(new Tactical.LogLine { t = b.t, text = $"{b.sides[side].name} withdraws." }); }

    public static Fleets.NavalResult Result(Battle b) => new()
    {
        winner = b.winner == 0 ? "attacker" : "defender", wind = new Dictionary<string, object> { ["level"] = b.wind.level, ["dir"] = b.wind.dir },
        lost = new() { b.sides[0].lost, b.sides[1].lost }, flagshipSunk = new() { b.sides[0].flagshipSunk, b.sides[1].flagshipSunk }, morale = new() { b.sides[0].morale, b.sides[1].morale },
    };
    public static Fleets.NavalResult RunToEnd(Battle b, double maxT = 300)
    {
        foreach (var S in b.sides) S.auto = true;
        while (!b.over && b.t < maxT) Step(b, 0.1);
        if (!b.over) { b.over = true; b.winner = 0; b.reason = "Time ran out"; }
        return Result(b);
    }
}
