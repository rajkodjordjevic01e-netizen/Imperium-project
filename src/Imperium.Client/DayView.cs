using Imperium.Core;
using Imperium.Sim;

namespace Imperium.Client;

/// <summary>
/// What the screen needs from one simulated day, copied on the sim thread (SimRunner projector) so the front end never
/// reads the live World. Small: per-province owner/controller plus top-bar numbers. Screens that need more ask the
/// runner with Invoke while open.
/// </summary>
public sealed class DayView
{
    public int Day;
    public string Date;
    public int[] Owner;          // per province, -1 = none
    public int[] Controller;     // per province, -1 = none
    public byte[] ProvType;      // 0 normal, 1 independent, 2 barbarian
    public long OwnerSig;        // changes when any owner/controller changes
    public int Focus;            // realm shown in the top bar (player, else largest)
    public string FocusName;
    public double Gold, Food, Wood, Stone, Iron, Pop;
    public int Provinces, AliveRealms, ActiveWars;
    public ArmyMark[] Armies = System.Array.Empty<ArmyMark>();
    public ProvMark[] Marks = System.Array.Empty<ProvMark>();
    public string Season;
    public FleetMark[] Fleets = System.Array.Empty<FleetMark>();
    /// <summary>Trade agreements as capital-to-capital lines (x1, y1, x2, y2 in cells), economic and diplomatic modes only (1.4.7 map.js).</summary>
    public float[] Trade;
    public byte Halt;            // 1 player battle, 2 sea battle, 3 prisoners waiting for the player
    public int PendingId = -1;   // first decision waiting for the player
    public int PendingCount;
    public UNode Decision;
    public UNode TopBar;         // realm badge + resource groups (TopBarModel), built when a front end asks
    public string SeasonIcon, SeasonTip;
    public string MapSig;        // map mode palette signature (1.4.7 overlaySignature)
    public byte[] MapPal;        // provinces x MapModes.Rows RGBA (see MapModes)
    public RealmLabel[] Labels = System.Array.Empty<RealmLabel>();
    public UNode Panel;          // side panel built for this day (when one is open)
    public long PanelFor = -1;   // which selection the panel shows (GameScene key)
    public string ScreenFor;     // open screen "id|arg" built with this day (only when the front end asked for it)
    public string ScreenTitle;
    public UNode ScreenHead, ScreenBody;

    public DayView Copy() => (DayView)MemberwiseClone();

    public static DayView Project(World w, DayView prev, int focus, string mapMode = "political", int mapRealm = -1)
    {
        using var _ro = ReadScope.Enter();
        int n = w.provinces.Count;
        var se = Imperium.Data.C.SEASONS[Seasons.seasonOf(w.day)];
        var v = new DayView { Season = Seasons.seasonOf(w.day), Day = w.day, Date = Util.fmtDate(w.day), SeasonIcon = se?.icon, SeasonTip = se != null ? $"{se.name}: {se.desc}" : null, Owner = new int[n], Controller = new int[n], ProvType = new byte[n] };
        long sig = 17;
        for (int i = 0; i < n; i++)
        {
            var p = w.provinces[i];
            int o = p.owner ?? -1, c = p.controller ?? -1;
            v.Owner[i] = o; v.Controller[i] = c;
            v.ProvType[i] = p.type == "independent" ? (byte)1 : p.type == "barbarian" ? (byte)2 : (byte)0;
            sig = sig * 1_000_003 + (o + 2) * 4099 + (c + 2) * 7 + v.ProvType[i];
        }
        v.OwnerSig = sig;
        // Reuse the previous arrays when nothing changed, so the renderer can skip rebuilding by reference.
        if (prev != null && prev.OwnerSig == sig) { v.Owner = prev.Owner; v.Controller = prev.Controller; v.ProvType = prev.ProvType; }
        v.Armies = MapMarks.Armies(w);
        v.Marks = MapMarks.Provinces(w);
        v.Fleets = MapMarks.Fleets(w);
        if (mapMode is "economic" or "diplomatic") v.Trade = TradeLines(w);
        int dm = mapRealm >= 0 && mapRealm < w.kingdoms.Count ? mapRealm : w.playerId ?? 0;
        v.MapSig = MapModes.Signature(w, mapMode, dm, sig);
        if (prev != null && prev.MapSig == v.MapSig && prev.MapPal != null) { v.MapPal = prev.MapPal; v.Labels = prev.Labels; }
        else (v.MapPal, v.Labels) = MapModes.Build(w, mapMode, dm);
        foreach (var k in w.kingdoms) if (k.alive) v.AliveRealms++;
        foreach (var war in w.wars) if (war.active) v.ActiveWars++;
        int f = focus >= 0 && focus < w.kingdoms.Count && w.kingdoms[focus].alive ? focus : w.playerId ?? Largest(w);
        var K = w.kingdoms[f];
        v.Focus = f; v.FocusName = K.name; v.Provinces = K.provinces.Count;
        v.Gold = Res(K, "gold"); v.Food = Res(K, "food"); v.Wood = Res(K, "wood"); v.Stone = Res(K, "stone"); v.Iron = Res(K, "iron");
        foreach (var pid in K.provinces) v.Pop += w.provinces[pid].pop;
        return v;
    }

    public static float[] TradeLines(World w)
    {
        var L = new List<float>();
        foreach (var t in w.treaties)
        {
            if (t.type != "trade") continue;
            var A = w.K(t.a); var B = w.K(t.b); if (A == null || B == null || A.capital < 0 || B.capital < 0) continue;
            var pa = w.provinces[A.capital]; var pb = w.provinces[B.capital];
            L.Add((float)(pa.cx + 0.5)); L.Add((float)(pa.cy + 0.5)); L.Add((float)(pb.cx + 0.5)); L.Add((float)(pb.cy + 0.5));
        }
        return L.ToArray();
    }

    static double Res(Kingdom k, string r) => k.res.Get(r, 0);

    public static int Largest(World w)
    {
        int best = 0, n = -1;
        foreach (var k in w.kingdoms) if (k.alive && k.provinces.Count > n) { n = k.provinces.Count; best = k.id; }
        return best;
    }
}
