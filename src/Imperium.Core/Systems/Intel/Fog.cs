namespace Imperium.Sim;

/// <summary>intel/fog.js: what a realm can see (land within 2, allies, armies, fleets, fresh spy reports).</summary>
public static partial class Fog
{
    public static class FOG { public const int radius = 2, armyRadius = 1, fleetRadius = 1; public const double spyDays = 90; }
    public static bool fogOn(World state) => state.settings?.fog != false && state.playerId != null;
    public static byte[] visionOf(World state, int kid)
    { using var __prof = Imperium.Core.Prof.S("visionOf");
        var c = state._vision; if (c == null || c.day != state.day) c = state._vision = new VisionCache { day = state.day };
        if (c.m.TryGetValue(kid, out var hit)) return hit;
        var P = state.provinces; int N = P.Count; var vis = new byte[N];
        var k = state.K(kid); if (k == null) return vis;
        var dist = new sbyte[N]; Array.Fill(dist, (sbyte)-1); var q = new Queue<int>();
        void seed(int pid, int r) { if (dist[pid] < r) { dist[pid] = (sbyte)r; q.Enqueue(pid); } }
        foreach (var pid in k.provinces) seed(pid, FOG.radius);
        var friends = new List<int>(); foreach (var a in Treaties.alliesOf(state, kid)) if (!friends.Contains(a)) friends.Add(a);
        foreach (var o in state.kingdoms) if (o.alive && Treaties.overlordOf(state, o.id) == kid && !friends.Contains(o.id)) friends.Add(o.id);
        foreach (var f in friends) foreach (var pid in state.K(f)?.provinces ?? new List<int>()) seed(pid, 0);
        foreach (var a in Armies.byOwner(state, kid)) if (a.embarked == null) seed(a.loc, FOG.armyRadius);
        if (state.fleets != null) foreach (var f in state.fleets.ValuesFast()) if (f.owner == kid) { seed(f.loc, FOG.fleetRadius); foreach (var e in P[f.loc].seaNb ?? new()) seed(e.id, 0); }
        if (state.genVersion >= 4) foreach (var cp in CityStates.all(state)) if (Influence.hasEmbassy(cp, kid)) seed(cp.id, 1); // 2.2: an embassy sees the city
        var intel = state.intel?[kid];
        if (intel != null) foreach (var kv in intel)
        {
            bool fresh = false; foreach (var r in kv.Value) if (r.Value != null && state.day - r.Value.day <= FOG.spyDays) { fresh = true; break; }
            if (fresh) foreach (var pid in state.K(kv.Key)?.provinces ?? new List<int>()) seed(pid, 0);
        }
        while (q.Count > 0)
        {
            int pid = q.Dequeue(); vis[pid] = 1; int r = dist[pid]; if (r <= 0) continue;
            foreach (var n in P[pid].neighbors) if (dist[n.id] < r - 1) { dist[n.id] = (sbyte)(r - 1); q.Enqueue(n.id); }
        }
        c.m[kid] = vis;
        return vis;
    }
    public static bool isVisible(World state, int? kid, int pid) => kid == null || visionOf(state, kid.Value)[pid] != 0;
    public static bool fogged(World state, int pid) => fogOn(state) && visionOf(state, state.playerId.Value)[pid] == 0;
    public static void updateFogMemory(World state)
    {
        if (!fogOn(state)) return;
        var vis = visionOf(state, state.playerId.Value); var P = state.provinces;
        var mem = state.fogSeen ??= new FogSeen { owner = Enumerable.Repeat(-9.0, P.Count).ToList(), day = Enumerable.Repeat(-1.0, P.Count).ToList() };
        for (int i = 0; i < P.Count; i++) if (vis[i] != 0) { mem.owner[i] = P[i].owner ?? -1; mem.day[i] = state.day; }
        var k = state.K(state.playerId); if (k != null) { k.knownKingdoms ??= new(); for (int i = 0; i < P.Count; i++) if (vis[i] != 0 && P[i].owner != null) k.knownKingdoms[P[i].owner.Value] = true; }
    }
    public static bool knowsKingdom(World state, int kid)
    {
        if (!fogOn(state) || kid == state.playerId) return true;
        return state.K(state.playerId)?.knownKingdoms?[kid] == true;
    }
}
