using Imperium.Core;
using Imperium.Sim;
using Imperium.Data;

namespace Imperium.Client;

/// <summary>One army banner on the map (1.4.7 map.js drawMarkers/banner), copied on the sim thread.</summary>
public struct ArmyMark
{
    public int Id, Owner, Count, Slot, Slots;   // Slot/Slots: place among the armies standing in the same province
    public float X, Y;                          // map cells (province centre + 0.5, moved along the march)
    public bool Siege, Mine;
    public uint Rgb;                            // banner colour 0xRRGGBB
    public float[] Route;                       // own marching armies: x,y pairs of the planned path (map cells)
    public Imperium.Sim.Flag Flag;              // owner's flag (a copy), drawn on the banner
}

/// <summary>A province marker (1.4.7 map.js drawMarkers): crown, free city, barbarian camp, fort, siege, plague,
/// holy site, special resource; map cells.</summary>
public struct ProvMark
{
    public int Pid; public float X, Y;
    public byte Kind;          // 0 none, 1 capital, 2 own capital, 3 free city, 4 barbarian camp, 5 fortress 3+
    public bool GreatPower, Siege, Plague, Blockade, Camp, Vault;   // 2.0.4: port blockaded; an army camp stands here
    public bool HomeWater, Disputed; public float AX, AY;    // 2.0.5: the player's home waters / disputed waters, drawn at the sea anchor
    public int Fort;           // fortress level (Military mode label)
    public uint Holy;          // holy site faith colour + 1 (0 = none)
    public string Special;     // special resource icon
    public Imperium.Sim.Flag Flag;   // capital: the realm's flag on a pole
}

/// <summary>A fleet on the map (1.4.7 map.js drawFleets / ship).</summary>
public struct FleetMark
{
    public int Id, Owner, Ships, Slot, Slots; public float X, Y; public uint Rgb; public bool Mine, Cargo; public float[] Route;
}

/// <summary>What the player may see of armies (1.4.7 map.js visibleArmy) and where their banners stand.</summary>
public static class MapMarks
{
    public static bool VisibleArmy(World s, Army a)
    {
        if (a.embarked != null) return false; // aboard ship: shown as the fleet
        if (s.playerId is not int me) return true;
        if (a.owner == me) return true;
        if (Fog.fogOn(s)) return Fog.isVisible(s, me, a.loc);
        if (a.owner >= 0 && (Treaties.alliesOf(s, me).Contains(a.owner) || Treaties.overlordOf(s, a.owner) == me)) return true;
        var p = s.provinces[a.loc];
        if (p.owner == me || p.neighbors.Any(n => s.provinces[n.id].owner == me)) return true;
        var rec = s.intel?[me]?[a.owner]?["scout_military"];
        return rec != null && s.day - rec.day < 30;
    }

    public static ArmyMark[] Armies(World s)
    {
        var byLoc = new Dictionary<int, List<Army>>();
        foreach (var a in s.armies.ValuesFast())
        {
            if (!VisibleArmy(s, a)) continue;
            if (!byLoc.TryGetValue(a.loc, out var l)) byLoc[a.loc] = l = new List<Army>();
            l.Add(a);
        }
        var o = new List<ArmyMark>();
        foreach (var (pid, list) in byLoc)
        {
            var p = s.provinces[pid];
            for (int i = 0; i < list.Count; i++)
            {
                var a = list[i];
                double wx = p.cx + 0.5, wy = p.cy + 0.5;
                if (a.path.Count > 0)
                {
                    var q = s.provinces[a.path[0]];
                    var n = p.neighbors.FirstOrDefault(e => e.id == q.id);
                    double t = n != null ? Math.Min(0.95, a.progress / n.cost) : 0;
                    wx += (q.cx - p.cx) * t; wy += (q.cy - p.cy) * t;
                }
                var m = new ArmyMark { Id = a.id, Owner = a.owner, Count = (int)Combat.unitCount(a.units), Slot = i, Slots = list.Count, X = (float)wx, Y = (float)wy,
                    Siege = a.siegeOf != null, Mine = a.owner == s.playerId };
                m.Flag = a.owner >= 0 ? FlagOf(s, a.owner) : null;
                if (a.owner == Imperium.Sim.Armies.BARBARIAN || s.K(a.owner) == null) m.Rgb = 0x5a140f;
                else { var (r, g, b) = MapImages.ParseColor(s.kingdoms[a.owner].color); m.Rgb = (uint)(r << 16 | g << 8 | b); }
                if (m.Mine && a.path.Count > 0)
                {
                    m.Route = new float[a.path.Count * 2];
                    for (int k = 0; k < a.path.Count; k++) { var q = s.provinces[a.path[k]]; m.Route[2 * k] = (float)(q.cx + 0.5); m.Route[2 * k + 1] = (float)(q.cy + 0.5); }
                }
                o.Add(m);
            }
        }
        return o.ToArray();
    }

    /// <summary>A sanitized copy of a realm's flag, shared while the flag object stays the same.</summary>
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Imperium.Sim.Flag, Imperium.Sim.Flag> flagCopies = new();
    static Imperium.Sim.Flag FlagOf(World s, int kid)
    {
        var f = s.K(kid)?.flag; if (f == null) return null;
        return flagCopies.GetValue(f, x => FlagArt.Sanitize(x));
    }

    public static ProvMark[] Provinces(World s)
    {
        var o = new List<ProvMark>();
        foreach (var p in s.provinces)
        {
            bool fog = Fog.fogged(s, p.id); int? so = null;
            if (fog)
            {
                var m = s.fogSeen; if (m == null || m.owner[p.id] == -9) continue;   // never seen
                so = m.owner[p.id] < 0 ? null : (int)m.owner[p.id];
            }
            var pm = new ProvMark { Pid = p.id, X = (float)(p.cx + 0.5), Y = (float)(p.cy + 0.5) };
            bool isCap = p.owner is int ow && s.kingdoms[ow].capital == p.id && (!fog || so == ow);
            if (isCap) { pm.Kind = (byte)(p.owner == s.playerId ? 2 : 1); pm.GreatPower = Standing.isGreatPower(s, p.owner.Value); pm.Flag = FlagOf(s, p.owner.Value); }
            else if (p.type == "independent") pm.Kind = 3;
            else if (p.type == "barbarian" && p.camp != null) pm.Kind = 4;
            else if (Economy.lvl(p, "fortress") >= 3 && p.owner != null) pm.Kind = 5;
            if (!fog)
            {
                pm.Siege = p.siege != null; pm.Plague = p.plague != null && p.plague != 0;
                pm.Blockade = p.coastal && Blockade.isBlockaded(s, p); pm.Camp = p.armyCamp != null; pm.Vault = Vaults.fedAt(s, p.id) != null; // 2.2: the federation vault
                if (p.anchor != null && HomeWaters.isSea(p))
                {
                    pm.AX = (float)(p.anchor[0] + 0.5); pm.AY = (float)(p.anchor[1] + 0.5);
                    pm.Disputed = HomeWaters.disputed(s, p.id);
                    pm.HomeWater = s.playerId is int me && HomeWaters.isHome(s, me, p.id);
                }
                if (p.holySite != null) { var (r, g, b) = MapImages.ParseColor(Faith.faithColor(s, p.holySite)); pm.Holy = (uint)(r << 16 | g << 8 | b) + 1; }
                if (p.special != null) pm.Special = C.SPECIAL_RESOURCES[p.special]?.icon;
                if (p.owner != null) pm.Fort = (int)Economy.lvl(p, "fortress");
            }
            if (pm.Kind != 0 || pm.Siege || pm.Plague || pm.Blockade || pm.Camp || pm.Vault || pm.Disputed || pm.HomeWater || pm.Holy != 0 || pm.Special != null || pm.Fort > 0) o.Add(pm);
        }
        return o.ToArray();
    }

    public static bool VisibleFleet(World s, Fleet f)
    {
        if (s.playerId is not int me || f.owner == me) return true;
        if (Fog.fogOn(s)) return Fog.isVisible(s, me, f.loc);
        if (f.owner >= 0 && Treaties.alliesOf(s, me).Contains(f.owner)) return true;
        var p = s.provinces[f.loc];
        return p.owner == me || p.neighbors.Any(n => s.provinces[n.id].owner == me) || (p.seaNb ?? new()).Any(n => s.provinces[n.id].owner == me);
    }

    public static FleetMark[] Fleets(World s)
    {
        if (s.fleets == null) return Array.Empty<FleetMark>();
        var byLoc = new Dictionary<int, List<Fleet>>();
        foreach (var f in s.fleets.ValuesFast()) { if (!VisibleFleet(s, f)) continue; if (!byLoc.TryGetValue(f.loc, out var l)) byLoc[f.loc] = l = new(); l.Add(f); }
        (double, double) At(int pid) { var p = s.provinces[pid]; return p.anchor != null && p.anchor.Count >= 2 ? (p.anchor[0] + 0.5, p.anchor[1] + 0.5) : (p.cx + 0.5, p.cy + 0.5); }
        var o = new List<FleetMark>();
        foreach (var (pid, list) in byLoc)
            for (int i = 0; i < list.Count; i++)
            {
                var f = list[i]; var (wx, wy) = At(pid);
                if (f.path != null && f.path.Count > 0)
                {
                    var (qx, qy) = At(f.path[0]); var e = (s.provinces[pid].seaNb ?? new()).FirstOrDefault(x => x.id == f.path[0]);
                    double t = e != null ? Math.Min(0.95, f.progress / e.dist) : 0; wx += (qx - wx) * t; wy += (qy - wy) * t;
                }
                var m = new FleetMark { Id = f.id, Owner = f.owner, Ships = (int)Imperium.Sim.Fleets.shipCount(f), Slot = i, Slots = list.Count, X = (float)wx, Y = (float)wy, Mine = f.owner == s.playerId, Cargo = f.cargo != null && f.cargo.Count > 0 };
                if (f.owner < 0 || s.K(f.owner) == null) m.Rgb = 0x3c1e19; else { var (r, g, b) = MapImages.ParseColor(s.kingdoms[f.owner].color); m.Rgb = (uint)(r << 16 | g << 8 | b); }
                if (m.Mine && f.path != null && f.path.Count > 0)
                {
                    m.Route = new float[f.path.Count * 2];
                    for (int k = 0; k < f.path.Count; k++) { var (qx, qy) = At(f.path[k]); m.Route[2 * k] = (float)qx; m.Route[2 * k + 1] = (float)qy; }
                }
                o.Add(m);
            }
        return o.ToArray();
    }
}
