namespace Imperium.Sim;

/// <summary>naval/fleets.js: sea graph, admirals, shipbuilding, sailing, embarking, naval battles (auto-resolve).</summary>
public static partial class Fleets
{
    static double NV(string k) => NAVAL[k];
    // ---------------- sea graph
    public static void buildSeaGraph(World state)
    {
        int w = (int)state.map.w, h = (int)state.map.h; var terr = state.map.terr; var owner = state.map.owner; int N = w * h; var P = state.provinces;
        var label = new int[N]; Array.Fill(label, -1); var depth = new int[N]; Array.Fill(depth, -1);
        var q = new int[N]; int qh = 0, qt = 0;
        void nb(int i, Action<int> f) { int x = i % w; if (x > 0) f(i - 1); if (x < w - 1) f(i + 1); if (i >= w) f(i - w); if (i < N - w) f(i + w); }
        for (int i = 0; i < N; i++)
        {
            if (terr[i] > 1) continue;
            int lab = -1; nb(i, j => { if (lab < 0 && terr[j] > 1 && owner[j] >= 0) lab = (int)owner[j]; });
            if (lab >= 0) { label[i] = lab; depth[i] = 1; q[qt++] = i; }
        }
        while (qh < qt) { int i = q[qh++]; nb(i, j => { if (terr[j] <= 1 && label[j] < 0) { label[j] = label[i]; depth[j] = depth[i] + 1; q[qt++] = j; } }); }
        var zoneDepth = new Dictionary<int, int>(); var edges = new Dictionary<long, (int a, int b, int len, int deep, int shallow)>(); var edgeOrder = new List<long>();
        for (int i = 0; i < N; i++)
        {
            if (label[i] < 0) continue;
            zoneDepth[label[i]] = Math.Max(zoneDepth.TryGetValue(label[i], out var zd) ? zd : 0, depth[i]);
            nb(i, j =>
            {
                if (label[j] < 0 || label[j] == label[i] || j < i) return;
                int a = Math.Min(label[i], label[j]), b = Math.Max(label[i], label[j]); long key = (long)a * 100000 + b;
                int d = Math.Max(depth[i], depth[j]);
                if (!edges.TryGetValue(key, out var e)) { edges[key] = (a, b, 1, d, d); edgeOrder.Add(key); }
                else edges[key] = (e.a, e.b, e.len + 1, Math.Max(e.deep, d), Math.Min(e.shallow, d));
            });
        }
        foreach (var p in P) { p.seaNb = new(); p.seaWater = zoneDepth.TryGetValue(p.id, out var zd) ? (zd >= NV("oceanDepth") ? "ocean" : "coast") : null; }
        var anchor = new Dictionary<int, (int x, int y, double d)>();
        for (int i = 0; i < N; i++)
        {
            int l = label[i];
            if (l < 0 || depth[i] > 3) continue;
            int x = i % w, y = i / w;
            double d = JsMath.pow(x - P[l].cx, 2) + JsMath.pow(y - P[l].cy, 2);
            if (!anchor.TryGetValue(l, out var b) || d < b.d) anchor[l] = (x, y, d);
        }
        foreach (var p in P) p.anchor = anchor.TryGetValue(p.id, out var a) ? new List<double> { a.x, a.y } : null;
        foreach (var key in edgeOrder)
        {
            var e = edges[key];
            if (e.len < 2) continue;
            var A = P[e.a]; var B = P[e.b]; double dist = Round(Hypot(A.cx - B.cx, A.cy - B.cy) * 10) / 10;
            var water = e.shallow >= NV("oceanDepth") - 2 ? "ocean" : "coast";
            A.seaNb.Add(new ProvincesSeaNb { id = B.id, dist = dist, water = water }); B.seaNb.Add(new ProvincesSeaNb { id = A.id, dist = dist, water = water });
        }
        foreach (var p in P) if (p.river) foreach (var n in p.neighbors)
        {
            var r = P[n.id]; if (n.sea || !n.river || !r.river || n.id < p.id) continue;
            if (p.seaNb.Any(x => x.id == r.id)) continue;
            p.seaNb.Add(new ProvincesSeaNb { id = r.id, dist = n.dist, water = "river" }); r.seaNb.Add(new ProvincesSeaNb { id = p.id, dist = n.dist, water = "river" });
            p.seaWater ??= "river"; r.seaWater ??= "river";
        }
    }
    public static string waterAt(Province p) => !string.IsNullOrEmpty(p.seaWater) ? p.seaWater : "coast";

    // ---------------- admirals
    public static Res assignAdmiral(World state, Fleet f, int cid)
    {
        var c = state.chars[cid]; if (c == null || !c.alive || c.kingdomId != f.owner) return Res.No("Not available.");
        if (c.post != null && c.post.type != "admiral") return Res.No($"{c.name} already holds a post.");
        if (!Chars.mayCommand(state, c, state.K(f.owner))) return Res.No($"By law, women of {state.K(f.owner)?.name ?? "this realm"} may not command fleets.");
        if (c.post?.type == "admiral" && c.post.fleet != null && state.fleets[c.post.fleet.Value] != null) state.fleets[c.post.fleet.Value].admiral = null;
        releaseAdmiral(state, f); f.admiral = cid; c.post = new Post { type = "admiral", fleet = f.id };
        History.bump(state, "naval.admirals", 1, state.K(f.owner));
        return Res.Ok();
    }
    public static void releaseAdmiral(World state, Fleet f) { var c = f.admiral != null ? state.chars[f.admiral.Value] : null; if (c?.post?.type == "admiral") c.post = null; f.admiral = null; }

    // ---------------- fleets
    public static List<Fleet> fleetsOf(World state, int kid) { var r = new List<Fleet>(); if (state.fleets != null) foreach (var f in state.fleets.ValuesFast()) if (f.owner == kid) r.Add(f); return r; }
    public static List<Fleet> fleetsAt(World state, int pid) { var r = new List<Fleet>(); if (state.fleets != null) foreach (var f in state.fleets.ValuesFast()) if (f.loc == pid) r.Add(f); return r; }
    public static double shipCount(Fleet f) { double s = 0; foreach (var t in SHIP_TYPES) s += Or(f.ships[t], 0); return s; }
    public static double capacity(Fleet f) { double s = 0; foreach (var t in SHIP_TYPES) s += Or(f.ships[t], 0) * SHIPS[t].carry; return s; }
    public static double carried(World state, Fleet f) { double s = 0; foreach (var id in f.cargo) { var a = state.armies[id]; if (a != null) s += Combat.unitCount(a.units); } return s; }
    public static string flagshipType(Fleet f) { foreach (var t in new[] { "heavy", "medium", "light" }) if (Or(f.ships[t], 0) > 0) return t; return null; }
    public static double fleetSpeed(World state, Fleet f)
    {
        double s = double.PositiveInfinity; foreach (var t in SHIP_TYPES) if (Or(f.ships[t], 0) > 0) s = Math.Min(s, SHIPS[t].speed);
        if (double.IsPositiveInfinity(s)) s = 5;
        var k = state.K(f.owner);
        return s * (1 + Or(k?.mods?.Get("navalSpeed", 0) ?? 0, 0)) * (0.7 + 0.3 * Math.Min(1, f.morale / 100)) * (Seasons.seasonOf(state.day) == "winter" ? SEASON_FX.sea["winterSpeed"] : 1);
    }
    public static double fleetPower(World state, Fleet f, string water)
    {
        var adm = f.admiral != null ? state.chars[f.admiral.Value] : null;
        double ab = adm != null && adm.alive ? adm.skills["martial"] * NV("admiralPerMartial") : 0;
        double p = 0; foreach (var t in SHIP_TYPES) p += Or(f.ships[t], 0) * SHIPS[t].att * waterMult(t, water);
        return p * (1 + ab);
    }
    /// <summary>2.0.5 (Rajko): Light and Medium ships sail rivers, Heavy ships cannot; Medium ships fight at -5% on a river.</summary>
    public const double MEDIUM_RIVER_PENALTY = 0.05;
    public static bool canSailRiver(string type) => type != "heavy";
    public static double waterMult(string type, string water) =>
        water == null ? 1 : SHIPS[type].home == water ? NV("homeWaterMult") : water == "river" && type == "medium" ? 1 - MEDIUM_RIVER_PENALTY : 1;
    public static Fleet createFleet(World state, Kingdom k, int loc, NumMap ships = null, string name = null)
    {
        state.fleets ??= new IdMap<Fleet>();
        k.fleetCounter = k.fleetCounter + 1;
        var sh = NumMap.Of(("light", 0.0), ("medium", 0.0), ("heavy", 0.0)); if (ships != null) foreach (var kv in ships) sh[kv.Key] = kv.Value;
        var f = new Fleet
        {
            id = state.nextId++, owner = k.id, name = !string.IsNullOrEmpty(name) ? name : $"{ordinal(k.fleetCounter)} Fleet", ships = sh, dmg = NumMap.Of(("light", 0.0), ("medium", 0.0), ("heavy", 0.0)),
            loc = loc, path = new(), progress = 0, admiral = null, morale = 100, cargo = new(), flagshipAfloat = true, home = loc, created = state.day,
        };
        state.fleets[f.id] = f; return f;
    }
    static string ordinal(double n) => Str(n) + (n % 10 == 1 && n % 100 != 11 ? "st" : n % 10 == 2 && n % 100 != 12 ? "nd" : n % 10 == 3 && n % 100 != 13 ? "rd" : "th");

    // ---------------- shipbuilding
    public static NumMap shipCost(string type, double count, Kingdom k = null) => scaleRes(SHIPS[type].cost, count * (1 + Or(k?.mods?.Get("fleetCost", 0) ?? 0, 0)));
    public sealed class BuildRes : Res { public NumMap cost; public double days; }
    public static Res canBuildShips(World state, Kingdom k, Province p, string type, double count = 1)
    {
        var S = type != null ? SHIPS[type] : null;
        if (S == null) return Res.No("Unknown ship type.");
        if (p.owner != k.id || p.controller != k.id) return Res.No("Ships are built in your own harbors.");
        if (!p.coastal) return Res.No("Ships are built in coastal provinces.");
        if (Economy.lvl(p, "harbor") < S.harbor) return Res.No($"{S.name} needs Harbor level {Str(S.harbor)}.");
        if (count < 1) return Res.No("Choose how many.");
        if (!hasRes(k.res, shipCost(type, count, k))) return Res.No("Not enough resources.");
        if (capsOn(state) && shipRoom(state, k) < count) { var fc = fleetCaps(state, k); return Res.No($"Your fleets are full: {Str(fc.count)} fleets of up to {Str(fc.size)} ships (room for {Str(shipRoom(state, k))} more)."); }
        return new BuildRes { ok = true, cost = shipCost(type, count, k), days = S.days };
    }
    public static Res buildShips(World state, Kingdom k, Province p, string type, double count = 1)
    {
        var c0 = canBuildShips(state, k, p, type, count); if (!c0.ok) return c0; var c = (BuildRes)c0;
        payRes(k.res, c.cost);
        p.shipQueue ??= new(); p.shipQueue.Add(new ProvincesShipQueue { type = type, count = count, left = c.days });
        return c;
    }
    public static void cancelShips(World state, Kingdom k, Province p, int i)
    {
        if (p.shipQueue == null || i < 0 || i >= p.shipQueue.Count || p.owner != k.id) return; var q = p.shipQueue[i];
        foreach (var kv in shipCost(q.type, q.count, k)) k.res[kv.Key] += Round(kv.Value * 0.75);
        p.shipQueue.RemoveAt(i);
    }
    static void shipyardTick(World state)
    {
        foreach (var p in state.provinces)
        {
            if (p.shipQueue == null || p.shipQueue.Count == 0) continue;
            var k = p.owner != null ? state.K(p.owner.Value) : null;
            if (k == null || p.controller != p.owner) continue;
            if (fleetsAt(state, p.id).Any(f => f.owner != p.owner && Wars.isAtWar(state, f.owner, p.owner.Value))) continue;
            var q = p.shipQueue[0]; q.left -= 1;
            if (q.left > 0) continue;
            p.shipQueue.RemoveAt(0);
            var f = fleetsAt(state, p.id).FirstOrDefault(x => x.owner == k.id && x.path.Count == 0) ?? createFleet(state, k, p.id);
            f.ships[q.type] = Or(f.ships[q.type], 0) + q.count;
            History.bump(state, "naval.built." + q.type, q.count, k);
            if (!f.flagshipAfloat) f.flagshipAfloat = true;
            if (k.isPlayer) History.notify(state, $"{Str(q.count)} {SHIPS[q.type].name}{(q.count > 1 ? "s" : "")} launched at {p.name} ({f.name}).", "build", "fleet", NumMap.Of(("pid", (double)p.id)));
        }
    }
    public static double fleetUpkeepDaily(World state, Kingdom k)
    {
        double g = 0; foreach (var f in fleetsOf(state, k.id)) foreach (var t in SHIP_TYPES) g += Or(f.ships[t], 0) * SHIPS[t].upkeep;
        return g / 30;
    }

    // ---------------- movement
    public static List<int> seaPath(World state, Fleet f, int to)
    {
        var P = state.provinces; if (f.loc == to) return new List<int>();
        bool riverOk = SHIP_TYPES.All(t => canSailRiver(t) || !(f.ships[t] > 0));
        int N = P.Count; var dist = new double[N]; Array.Fill(dist, double.PositiveInfinity); var prev = new int[N]; Array.Fill(prev, -1); var done = new bool[N];
        dist[f.loc] = 0; var open = new List<int> { f.loc };
        while (open.Count > 0)
        {
            int bi = 0; for (int j = 1; j < open.Count; j++) if (dist[open[j]] < dist[open[bi]]) bi = j;
            int i = open[bi]; open.RemoveAt(bi); if (done[i]) continue; done[i] = true; if (i == to) break;
            foreach (var e in P[i].seaNb ?? new())
            {
                if (e.water == "river" && !riverOk) continue;
                if (e.water == "river" && P[e.id].owner != null && !Armies.canEnter(state, f.owner, P[e.id])) continue;
                double d = dist[i] + e.dist; if (d < dist[e.id]) { dist[e.id] = d; prev[e.id] = i; open.Add(e.id); }
            }
        }
        if (double.IsPositiveInfinity(dist[to])) return null;
        var path = new List<int>(); for (int c = to; c != f.loc; c = prev[c]) path.Insert(0, c); return path;
    }
    public static ProvincesSeaNb seaEdge(World state, int a, int b) => (state.provinces[a].seaNb ?? new()).FirstOrDefault(e => e.id == b);
    public sealed class SailRes : Res { public double days; }
    public static Res orderSail(World state, Fleet f, int to, FleetTask task = null)
    {
        if (f.battleLock) return Res.No("The fleet is in battle.");
        var path = seaPath(state, f, to);
        if (path == null) return Res.No("No sea route (Heavy ships cannot sail rivers).");
        f.path = path; f.progress = 0; f.task = task;
        return new SailRes { ok = true, days = sailDays(state, f) };
    }
    public static double sailDays(World state, Fleet f)
    {
        double c = 0; int prev = f.loc; foreach (var p in f.path) { c += Or(seaEdge(state, prev, p)?.dist ?? 0, 10); prev = p; }
        return Math.Ceiling(Math.Max(0, c - f.progress) / Math.Max(1, fleetSpeed(state, f)));
    }

    // ---------------- embark / land
    public static Res canEmbark(World state, Army a, Fleet f)
    {
        if (a == null || f == null || a.owner != f.owner) return Res.No("Not your fleet.");
        if (a.embarked != null) return Res.No("Already aboard.");
        if (a.loc != f.loc) return Res.No("The army and fleet must be in the same port.");
        if (f.path.Count > 0) return Res.No("The fleet is under way.");
        if (a.siegeOf != null) return Res.No("Lift the siege first.");
        var p = state.provinces[a.loc];
        if (p.controller != a.owner && p.owner != null && p.owner != a.owner) return Res.No("Armies embark in a port you hold.");
        double free = capacity(f) - carried(state, f), n = Combat.unitCount(a.units);
        if (n > free) return Res.No($"Not enough room: {Str(n)} soldiers, {Str(free)} berths free.");
        return Res.Ok();
    }
    public static Res embark(World state, Army a, Fleet f)
    {
        var c = canEmbark(state, a, f); if (!c.ok) return c;
        a.embarked = f.id; a.path = new(); a.progress = 0; a.task = null; f.cargo.Add(a.id);
        History.bump(state, "naval.embarks", 1, state.K(a.owner));
        return c;
    }
    public static Res canLand(World state, Fleet f, Army a)
    {
        var p = state.provinces[f.loc];
        if (f.path.Count > 0) return Res.No("The fleet must be at anchor to land troops.");
        if (p.owner != null && !Armies.canEnter(state, f.owner, p)) return Res.No("Landing there needs war, alliance or military access.");
        if (a != null && a.embarked != f.id) return Res.No("That army is not aboard.");
        return Res.Ok();
    }
    public static Res land(World state, Fleet f, int? armyId = null)
    {
        var c = canLand(state, f, armyId != null ? state.armies[armyId.Value] : null); if (!c.ok) return c;
        foreach (var id in f.cargo.ToList())
        {
            if (armyId != null && id != armyId) continue;
            var a = state.armies[id]; f.cargo = f.cargo.Where(x => x != id).ToList(); if (a == null) continue;
            a.embarked = null; a.loc = f.loc; a.path = new(); a.progress = 0; a.landedDay = state.day;
            var lk = state.K(a.owner); History.bump(state, "naval.landings", 1, lk);
            if (state.provinces[f.loc].owner is int lo && lo != a.owner && Wars.isAtWar(state, a.owner, lo)) History.bump(state, "naval.invasions", 1, lk);   // landing on enemy soil
        }
        return c;
    }
    static double drown(World state, Fleet f)
    {
        if (f.cargo.Count == 0) return 0;
        double total = carried(state, f), excess = total - capacity(f); if (excess <= 0) return 0;
        double ratio = Math.Min(1, excess / Math.Max(1, total)), lost = 0;
        foreach (var id in f.cargo.ToList())
        {
            var a = state.armies[id]; if (a == null) continue;
            foreach (var t in a.units.Keys()) { double d = Math.Min(a.units[t], Math.Ceiling(a.units[t] * ratio)); a.units[t] -= d; lost += d; }
            if (Combat.unitCount(a.units) <= 0) { Armies.releaseGeneral(state, a); state.armies.Remove(id); f.cargo = f.cargo.Where(x => x != id).ToList(); }
        }
        return lost;
    }
    static void sinkFleet(World state, Fleet f)
    {
        foreach (var id in f.cargo) { var a = state.armies[id]; if (a != null) { Armies.releaseGeneral(state, a); state.armies.Remove(id); } }
        if (f.admiral != null && state.chars[f.admiral.Value] != null) { var c = state.chars[f.admiral.Value]; if (c.post?.type == "admiral") c.post = null; }
        state.fleets.Remove(f.id);
    }

    // ---------------- naval battles
    public static bool navalHostile(World state, int a, int b) => a != b && (a == Armies.BARBARIAN || b == Armies.BARBARIAN || Wars.isAtWar(state, a, b));
    sealed class NSide { public string role; public List<Fleet> fleets; public int owner; public double morale; public NumMap start, lost; public bool flagshipSunk, flagMoraleHit; public double edge; }
    public sealed class NavalResult { public string winner; public List<NumMap> lost; public List<bool> flagshipSunk; public List<double> morale; public object wind; }
    public sealed class NavalOpts { public string gauge; public NavalResult result; }
    static double avg(List<double> a) => a.Count > 0 ? a.Sum() / a.Count : 100;
    static NumMap sumShips(List<Fleet> fl) { var s = NumMap.Of(("light", 0.0), ("medium", 0.0), ("heavy", 0.0)); foreach (var f in fl) foreach (var t in SHIP_TYPES) s[t] += Or(f.ships[t], 0); return s; }
    static double totalOf(NumMap s) { double a = 0; foreach (var t in SHIP_TYPES) a += Or(s[t], 0); return a; }
    static double shipsLeft(NSide S) { double a = 0; foreach (var f in S.fleets) a += shipCount(f); return a; }
    static double fleetStrength(World state, NSide S, string water) { double s = 0; foreach (var f in S.fleets) s += fleetPower(state, f, water); return s * Math.Max(0.1, S.morale / 100); }
    public static BattleReport navalBattle(World state, int pid, List<Fleet> attFleets, List<Fleet> defFleets, Rng rng, NavalOpts opts = null)
    {
        opts ??= new NavalOpts();
        var p = state.provinces[pid]; var water = waterAt(p);
        var gauge = opts.gauge ?? (rng.Chance(0.5) ? "attacker" : "defender");
        NSide side(List<Fleet> fl, string role) => new NSide
        {
            role = role, fleets = fl, owner = fl[0].owner, morale = avg(fl.Select(f => f.morale).ToList()) + (fl.Any(f => f.flagshipAfloat && flagshipType(f) != null) ? NV("flagshipMorale") : 0),
            start = sumShips(fl), lost = NumMap.Of(("light", 0.0), ("medium", 0.0), ("heavy", 0.0)), flagshipSunk = false,
            edge = (gauge == role ? 1 + NV("windEdge") : 1) * (fl[0].owner >= 0 && HomeWaters.isHome(state, fl[0].owner, pid) ? 1 + HomeWaters.BONUS : 1), // 2.0.5: +10% in home waters
        };
        var A = side(attFleets, "attacker"); var D = side(defFleets, "defender");
        var log = new List<NumMap>(); int rounds = 0; string winner = null;
        if (opts.result != null)
        {
            var R = opts.result; winner = R.winner; int i = 0;
            foreach (var S in new[] { A, D })
            {
                foreach (var t in SHIP_TYPES)
                {
                    double n = Or(R.lost[i][t], 0);
                    foreach (var f in S.fleets) { double kk = Math.Min(Or(f.ships[t], 0), n); f.ships[t] -= kk; n -= kk; S.lost[t] += kk; f.dmg[t] = Math.Min(Or(f.dmg[t], 0), SHIPS[t].hull * 0.5); }
                }
                S.flagshipSunk = R.flagshipSunk[i]; S.morale = R.morale[i]; i++;
            }
            rounds = (int)NV("rounds");
        }
        for (; rounds < NV("rounds") && winner == null; rounds++)
        {
            foreach (var (S, O) in new[] { (A, D), (D, A) })
            {
                double pw = 0; foreach (var f in S.fleets) pw += fleetPower(state, f, water);
                pw = pw * S.edge * (0.6 + 0.4 * Math.Min(1.2, S.morale / 100)) * rng.Float(0.8, 1.2);
                dealDamage(state, O, pw * NV("dmgPerRound"), rng);
            }
            foreach (var S in new[] { A, D })
            {
                double startHull = 0; foreach (var t in SHIP_TYPES) startHull += S.start[t] * SHIPS[t].hull;
                double hurt = 0; foreach (var t in SHIP_TYPES) hurt += S.lost[t] * SHIPS[t].hull;
                foreach (var f in S.fleets) foreach (var t in SHIP_TYPES) hurt += f.ships[t] > 0 ? f.dmg[t] : 0;
                double frac = Math.Min(1, hurt / Math.Max(1, startHull));
                S.morale = Math.Min(S.morale, 100 + NV("flagshipMorale")) - frac * 14 - (S.flagshipSunk && !S.flagMoraleHit ? 30 : 0);
                if (S.flagshipSunk) S.flagMoraleHit = true;
            }
            log.Add(NumMap.Of(("r", rounds + 1), ("a", shipsLeft(A)), ("d", shipsLeft(D)), ("am", Round(A.morale)), ("dm", Round(D.morale))));
            bool aOut = shipsLeft(A) == 0 || A.morale < NV("retreatMorale") || A.flagshipSunk, dOut = shipsLeft(D) == 0 || D.morale < NV("retreatMorale") || D.flagshipSunk;
            if (aOut && dOut) winner = shipsLeft(A) >= shipsLeft(D) ? "attacker" : "defender";
            else if (aOut) winner = "defender"; else if (dOut) winner = "attacker";
        }
        winner ??= fleetStrength(state, A, water) >= fleetStrength(state, D, water) ? "attacker" : "defender";
        double drA = 0, drD = 0;
        foreach (var S in new[] { A, D }) foreach (var f in S.fleets)
        {
            double dr = drown(state, f); if (S.role == "attacker") drA += dr; else drD += dr;
            f.morale = Math.Max(5, Round(S.morale - (S.role == winner ? 0 : 15)));
            if (shipCount(f) == 0) sinkFleet(state, f);
        }
        var loser = winner == "attacker" ? D : A;
        foreach (var S in new[] { A, D }) foreach (var f in S.fleets) if (state.fleets[f.id] != null) f.lastBattle = state.day;
        foreach (var f in loser.fleets) if (state.fleets[f.id] != null) retreatFleet(state, f);
        foreach (var S in new[] { A, D }) foreach (var f in S.fleets) if (state.fleets[f.id] != null && S.flagshipSunk) f.flagshipAfloat = true;
        var res = new BattleReport
        {
            winner = winner, water = water, gauge = gauge, rounds = rounds, log = log, manual = opts.result != null, wind = opts.result?.wind,
            attacker = new SideReport { owner = A.owner, start = A.start, lost = A.lost, flagshipSunk = A.flagshipSunk, drowned = drA },
            defender = new SideReport { owner = D.owner, start = D.start, lost = D.lost, flagshipSunk = D.flagshipSunk, drowned = drD },
        };
        res.reportId = navalReport(state, p, res).id;
        return res;
    }
    static void dealDamage(World state, NSide S, double dmg, Rng rng)
    {
        double hullOf(Fleet f, string t) => Or(f.ships[t], 0) * SHIPS[t].hull * (f.flagshipAfloat && flagshipType(f) == t ? 1 + NV("flagshipHull") / Math.Max(1, f.ships[t]) : 1);
        double total = 0; foreach (var f in S.fleets) foreach (var t in SHIP_TYPES) total += hullOf(f, t); if (total <= 0) return;
        foreach (var f in S.fleets) foreach (var t in SHIP_TYPES)
        {
            if (!(f.ships[t] > 0)) continue;
            f.dmg[t] = Or(f.dmg[t], 0) + dmg * hullOf(f, t) / total;
            double hull = SHIPS[t].hull;
            while (f.ships[t] > 0 && f.dmg[t] >= hull)
            {
                bool isFlag = f.flagshipAfloat && flagshipType(f) == t;
                if (isFlag && (f.ships[t] == 1 || rng.Chance(1 / (f.ships[t] * 3))))
                {
                    if (f.ships[t] == 1 && f.dmg[t] < hull * (1 + NV("flagshipHull"))) break;
                    f.flagshipAfloat = false; S.flagshipSunk = true;
                }
                f.dmg[t] -= hull; f.ships[t] -= 1; S.lost[t] += 1;
            }
        }
    }
    public static void retreatFleet(World state, Fleet f)
    {
        f.path = new(); f.progress = 0; f.task = null;
        var P = state.provinces; int? best = null; double bd = double.PositiveInfinity;
        foreach (var pid in state.K(f.owner)?.provinces ?? new List<int>())
        {
            var q = P[pid]; if (!q.coastal || q.controller != f.owner) continue;
            if (fleetsAt(state, pid).Any(g => navalHostile(state, f.owner, g.owner))) continue;
            double d = Hypot(q.cx - P[f.loc].cx, q.cy - P[f.loc].cy); if (d < bd) { bd = d; best = pid; }
        }
        if (best != null && best != f.loc) orderSail(state, f, best.Value, new FleetTask { type = "retreat" });
    }
    static BattleReport navalReport(World state, Province p, BattleReport res)
    {
        string name(int k) => k == Armies.BARBARIAN ? "Raiders" : state.K(k)?.name ?? "?";
        var rep = res.Shallow(); rep.id = state.nextId++; rep.day = state.day; rep.kind = "naval"; rep.pid = p.id; rep.place = p.name;
        rep.attK = res.attacker.owner; rep.defK = res.defender.owner; rep.attName = name(res.attacker.owner); rep.defName = name(res.defender.owner);
        state.stats.navalBattles = state.stats.navalBattles + 1;
        state.reports.Add(rep); if (state.reports.Count > 200) state.reports.RemoveAt(0);
        double la = totalOf(res.attacker.lost), ld = totalOf(res.defender.lost);
        { var ka = state.K(res.attacker.owner); var kd = state.K(res.defender.owner); var pk = ka?.isPlayer == true ? ka : kd?.isPlayer == true ? kd : null;
          History.bump(state, "naval.battles", 1, pk); History.bump(state, "naval.sunk", la + ld, pk); History.bump(state, "naval.drowned", res.attacker.drowned + res.defender.drowned, pk);
          if (res.attacker.flagshipSunk) History.bump(state, "naval.flagshipsSunk"); if (res.defender.flagshipSunk) History.bump(state, "naval.flagshipsSunk");
          if (res.winner == "attacker") History.bump(state, "naval.attackerWon");
          if (pk != null) History.bump(state, (res.winner == "attacker") == (pk == ka) ? "naval.playerWon" : "naval.playerLost"); }
        var txt = $"Sea battle off {p.name} ({WATER_NAMES[res.water]}): {(res.winner == "attacker" ? rep.attName : rep.defName)} won ({rep.attName} lost {Str(la)} ships, {rep.defName} lost {Str(ld)})." +
            (res.attacker.drowned + res.defender.drowned > 0 ? $" {Str(res.attacker.drowned + res.defender.drowned)} soldiers drowned." : "");
        History.chronicle(state, "battle", txt, new[] { res.attacker.owner, res.defender.owner }.Where(x => x >= 0).ToList(), la + ld >= 6 ? 3 : 2, NumMap.Of(("report", (double)rep.id)));
        return rep;
    }

    // ---------------- daily tick
    public static void fleetTick(World state, Rng rng)
    {
        state.fleets ??= new IdMap<Fleet>();
        shipyardTick(state);
        foreach (var id in state.fleets.Keys())
        {
            var f = state.fleets[id]; if (f == null) continue;
            if (state.K(f.owner)?.alive != true || shipCount(f) == 0) { sinkFleet(state, f); continue; }
            f.cargo = f.cargo.Where(aid => state.armies[aid] != null).ToList();
            if (f.path.Count > 0)
            {
                f.progress += fleetSpeed(state, f);
                while (f.path.Count > 0)
                {
                    var e = seaEdge(state, f.loc, f.path[0]); double cost = Or(e?.dist ?? 0, 10);
                    if (f.progress < cost) break;
                    f.progress -= cost; f.loc = f.path[0]; f.path.RemoveAt(0);
                    if (fleetsAt(state, f.loc).Any(g => g != f && navalHostile(state, f.owner, g.owner))) { f.path = new(); break; }
                }
                if (f.path.Count == 0) { f.progress = 0; if (f.task?.type == "retreat") f.task = null; }
                if (Seasons.seasonOf(state.day) == "winter" && state.provinces[f.loc].seaWater == "ocean" && rng.Chance(SEASON_FX.sea["stormChance"]))
                {
                    foreach (var t in SHIP_TYPES) if (f.ships[t] > 0) f.dmg[t] = Or(f.dmg[t], 0) + f.ships[t] * SHIPS[t].hull * SEASON_FX.sea["stormDamage"];
                    foreach (var t in SHIP_TYPES) while (f.ships[t] > 0 && f.dmg[t] >= SHIPS[t].hull) { f.ships[t] -= 1; f.dmg[t] -= SHIPS[t].hull; }
                    f.morale = Math.Max(10, f.morale - 5);
                    if (state.K(f.owner)?.isPlayer == true) History.notify(state, $"{f.name} was caught in a winter storm off {state.provinces[f.loc].name}.", "warning", "fleet", NumMap.Of(("pid", (double)f.loc)));
                }
            }
            else
            {
                var p = state.provinces[f.loc];
                bool yard = p.controller == f.owner && Economy.lvl(p, "harbor") > 0;
                foreach (var t in SHIP_TYPES) if (f.dmg[t] > 0) f.dmg[t] = Math.Max(0, f.dmg[t] - SHIPS[t].hull * NV("repairPerDay") * (yard ? 1 : 0.15));
                f.morale = Math.Min(100, f.morale + (yard ? 3 : 0.5));
            }
            foreach (var aid in f.cargo) { var a = state.armies[aid]; if (a != null) a.loc = f.loc; }
        }
        var byLoc = new Dictionary<int, List<Fleet>>(); var locOrder = new List<int>();
        foreach (var f in state.fleets.Values()) { if (!byLoc.TryGetValue(f.loc, out var l)) { byLoc[f.loc] = l = new List<Fleet>(); locOrder.Add(f.loc); } l.Add(f); }
        foreach (var pid in locOrder)
        {
            var list = byLoc[pid];
            if (list.Count < 2) continue;
            var owners = new List<int>(); foreach (var f in list) if (!owners.Contains(f.owner)) owners.Add(f.owner);
            for (int i = 0; i < owners.Count; i++) for (int j = i + 1; j < owners.Count; j++)
            {
                if (!navalHostile(state, owners[i], owners[j])) continue;
                var A = list.Where(f => f.owner == owners[i] && state.fleets[f.id] != null).ToList(); var D = list.Where(f => f.owner == owners[j] && state.fleets[f.id] != null).ToList();
                if (A.Count == 0 || D.Count == 0) continue;
                if (A.Concat(D).Any(f => state.day - (f.lastBattle ?? -99) < NV("cooldown"))) continue;
                bool aFirst = state.provinces[pid].owner == owners[j];
                if (state.K(owners[i])?.isPlayer == true || state.K(owners[j])?.isPlayer == true)
                {
                    if (state.pendingNaval == null && state.manualBattles) { state.pendingNaval = new PendingNaval { pid = pid, att = (aFirst ? A : D).Select(f => f.id).ToList(), def = (aFirst ? D : A).Select(f => f.id).ToList() }; return; }
                }
                navalBattle(state, pid, aFirst ? A : D, aFirst ? D : A, rng);
            }
        }
    }
}
