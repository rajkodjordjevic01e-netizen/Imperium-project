using System.Collections.Concurrent;
using Imperium.Core;
using Imperium.Sim;
using static Imperium.Client.U;

namespace Imperium.Client;

/// <summary>
/// What a screen may do. Screens are built on the sim thread (they read the World); their buttons run later on the
/// UI thread and must only call these members: Act queues a change for the sim thread (result shown as a toast),
/// the rest are UI-side (selection, tabs, refresh).
/// </summary>
public sealed class UiCtx
{
    public int? Me;
    public Action<string, Func<World, (bool ok, string msg)>> ActImpl;
    public Action<int> SelectProvinceImpl, SelectArmyImpl, SelectFleetImpl;
    public Action<bool> MoveModeImpl;
    public Action<int, int> OrderArmyImpl;                       // army id, province id
    public Action<string, int> OpenScreenImpl;                   // screen name, subject id
    public Action<int> CenterOnImpl;
    public Action CloseScreenImpl;
    public Action<string, string, string, bool, Action> ConfirmImpl;    // title, text, ok label, danger, on ok
    public Action<string, string, string, Action<string>> PromptImpl;  // title, label, default, on ok
    public volatile bool MoveMode;
    /// <summary>World map mode (MapModes.All id) and the realm the Diplomacy mode is drawn for (-1 = the player).</summary>
    public volatile string MapMode = "political";
    public volatile int MapRealm = -1;   // the next map click picks the selected army's destination (1.4.7 app.moveMode)
    /// <summary>UI-side values that outlive a rebuild (typed amounts, ticked boxes, open confirmations). Read on the sim
    /// thread while building, written on the UI thread.</summary>
    public readonly ConcurrentDictionary<string, string> Vals = new();
    /// <summary>UI state that is more than a string (e.g. a peace table being drafted). Lock the object while changing it.</summary>
    public readonly ConcurrentDictionary<string, object> Objs = new();
    public Action RefreshImpl;
    public readonly ConcurrentDictionary<string, string> Tabs = new();
    public readonly ConcurrentQueue<(bool ok, string msg)> Toasts = new();
    /// <summary>Work for the UI thread, queued from the sim thread (e.g. open the war screen once a declaration went
    /// through). Drained each frame; without a UI (tests) it runs at once.</summary>
    public readonly ConcurrentQueue<Action> UiQueue = new();
    public bool HasUi;
    public void Later(Action a) { if (HasUi) UiQueue.Enqueue(a); else a(); }
    /// <summary>Folder of saved games (empty: saving unavailable) and how to start a loaded world.</summary>
    public string SaveDir;
    public Action<World> LoadGameImpl;
    public Action<string> OpenFolderImpl;
    public Prefs Prefs = new();
    /// <summary>A decision dialog was answered (pending id): the UI closes it and shows the next one.</summary>
    public Action<int> DecisionDone;
    /// <summary>Open the pending decisions now (e.g. from the Diplomacy list).</summary>
    public Action ReviewImpl;

    /// <summary>Queue a change; f runs on the sim thread before the next day. okMsg is shown if it succeeds, the
    /// reason otherwise.</summary>
    public void Act(string name, Func<World, (bool ok, string reason)> f, string okMsg) =>
        ActImpl?.Invoke(name, w => { var (ok, why) = f(w); return (ok, ok ? okMsg : why); });
    /// <summary>Queue a change that words its own message (shown when not null), e.g. "marching to X (5 days)".</summary>
    public void ActMsg(string name, Func<World, (bool ok, string msg)> f) => ActImpl?.Invoke(name, f);
    public void SelectArmy(int id) => SelectArmyImpl?.Invoke(id);
    public void SelectFleet(int id) => SelectFleetImpl?.Invoke(id);
    public void SetMoveMode(bool on) => MoveModeImpl?.Invoke(on);
    /// <summary>March an army (1.4.7 app.orderArmy: attacking when the province isn't yours).</summary>
    public void OrderArmy(int army, int pid) => OrderArmyImpl?.Invoke(army, pid);
    public void OpenScreen(string name, int id = -1) => OpenScreenImpl?.Invoke(name, id);
    public void CenterOn(int pid) => CenterOnImpl?.Invoke(pid);
    public void CloseScreen() => CloseScreenImpl?.Invoke();
    /// <summary>Ask before something that can't be undone (1.4.7 confirmDialog); onOk runs on the UI thread.</summary>
    public void Confirm(string title, string text, string okLabel, bool danger, Action onOk) { if (ConfirmImpl != null) ConfirmImpl(title, text, okLabel, danger, onOk); else onOk(); }
    public void Prompt(string title, string label, string dflt, Action<string> onOk) { if (PromptImpl != null) PromptImpl(title, label, dflt, onOk); else onOk(dflt); }
    public string Val(string key, string dflt = null) => Vals.TryGetValue(key, out var v) ? v : dflt;
    public int ValInt(string key, int dflt) => Vals.TryGetValue(key, out var v) && int.TryParse(v, out var i) ? i : dflt;
    public void SelectProvince(int pid) => SelectProvinceImpl?.Invoke(pid);
    public void Refresh() => RefreshImpl?.Invoke();
    public string Tab(string key, string dflt) => Tabs.TryGetValue(key, out var v) ? v : dflt;
    public void SetTab(string key, string v) { Tabs[key] = v; Refresh(); }
}

/// <summary>Shared pieces (1.4.7 ui/common.js): numbers, names, key/value grids, bars, realm chips, cost lists.</summary>
public static class Ui2
{
    public static string Num(double x) => Util.fmtNum(x);
    public static string Cap(string s) => string.IsNullOrEmpty(s) ? s : char.ToUpperInvariant(s[0]) + s[1..];
    public static string Nice(string id) => Cap((id ?? "").Replace('_', ' '));
    public static string Signed(double x, int d = 0) => (x >= 0 ? "+" : "") + x.ToString("F" + d, System.Globalization.CultureInfo.InvariantCulture);

    public static UNode Kv(params object[] pairs)
    {
        var g = Grid(2);
        for (int i = 0; i + 1 < pairs.Length; i += 2)
        {
            if (pairs[i] == null) continue;
            g.Kids.Add(T(pairs[i].ToString(), "muted"));
            g.Kids.Add(pairs[i + 1] is UNode n ? n : T(pairs[i + 1]?.ToString() ?? "—"));
        }
        return g;
    }

    public static UNode BarV(double v, double max = 100, string cls = "", string tip = null) =>
        Bar(max > 0 ? v / max : 0, null, cls == "red" ? "#c0503c" : cls == "green" ? "#6fa356" : null).Tip(tip);

    public static UNode KChip(World w, int? kid, bool shortName = false)
    {
        if (kid == null) return T("—", "muted");
        if (kid < 0 || kid >= w.kingdoms.Count) return T("?");
        var k = w.kingdoms[kid.Value];
        return RowC("nowrap", Swatch(HexOf(k.color)), T((shortName ? k.@short : k.name) + (k.alive ? "" : " (fallen)") + (kid == w.playerId ? " (you)" : ""), kid == w.playerId ? "gold" : null)).Tip(k.name);
    }

    public static string HexOf(string color) { var (r, g, b) = MapImages.ParseColor(color); return $"#{r:x2}{g:x2}{b:x2}"; }

    static readonly string[] RES = { "gold", "food", "wood", "stone", "iron" };
    public static UNode CostList(NumMap cost, NumMap have)
    {
        if (cost == null || cost.Count == 0) return T("free", "muted small");
        var row = RowC("nowrap");
        foreach (var r in RES)
            if (cost.Get(r, 0) > 0) row.Kids.Add(T($"{Nice(r)} {Num(cost[r])}", "small" + (have != null && have.Get(r, 0) < cost[r] ? " bad" : "")));
        return row;
    }

    public static string UnitsLine(NumMap units)
    {
        if (units == null) return "none";
        var parts = units.Where(kv => kv.Value > 0).Select(kv => $"{Num(kv.Value)} {kv.Key.Replace('_', ' ')}").ToList();
        return parts.Count > 0 ? string.Join(", ", parts) : "none";
    }

    public static UNode Card(params object[] kids) => ColC("card", kids);
    public static UNode Tabs(UiCtx c, string key, (string id, string label)[] list, string dflt = null)
    {
        string cur = c.Tab(key, dflt ?? list[0].id);
        if (!list.Any(t => t.id == cur)) cur = list[0].id;
        var n = Choice(list.Select(t => (t.id, t.label, (string)null)), cur, v => c.SetTab(key, v));
        n.Key = cur;
        return n;
    }
}
