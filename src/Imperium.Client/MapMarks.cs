using Imperium.Core;
using Imperium.Sim;

namespace Imperium.Client;

/// <summary>One army banner on the map (1.4.7 map.js drawMarkers/banner), copied on the sim thread.</summary>
public struct ArmyMark
{
    public int Id, Owner, Count, Slot, Slots;   // Slot/Slots: place among the armies standing in the same province
    public float X, Y;                          // map cells (province centre + 0.5, moved along the march)
    public bool Siege, Mine;
    public uint Rgb;                            // banner colour 0xRRGGBB
    public float[] Route;                       // own marching armies: x,y pairs of the planned path (map cells)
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
}
