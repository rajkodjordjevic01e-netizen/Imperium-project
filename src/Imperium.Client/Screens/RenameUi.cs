using Imperium.Core;
using Imperium.Sim;

namespace Imperium.Client.Screens;

/// <summary>2.0.2 renaming: one prompt, one queued action. NamesChanged lets the map pick up new province names.</summary>
public static class RenameUi
{
    static void Ask(UiCtx c, string title, string current, string act, Func<World, string, Res> f) =>
        c.Prompt(title, "New name", current ?? "", name => c.ActMsg(act, w => { var r = f(w, name); if (r.ok) c.Later(() => c.NamesChangedImpl?.Invoke()); return (r.ok, r.ok ? "Renamed." : r.reason ?? "Not possible."); }));
    static Kingdom Me(World w) => w.K(w.playerId);

    public static void Province(UiCtx c, Province p) { int pid = p.id; Ask(c, "Rename province", p.name, "renameProvince", (w, n) => Rename.province(w, Me(w), w.provinces[pid], n)); }
    public static void Realm(UiCtx c, Kingdom k) => Ask(c, "Rename realm", string.IsNullOrEmpty(k.@short) || k.nameFixed ? k.name : k.@short, "renameRealm", (w, n) => Rename.realm(w, Me(w), n));
    public static void Family(UiCtx c, Kingdom k) => Ask(c, "Rename family", k.dynasty, "renameDynasty", (w, n) => Rename.dynasty(w, Me(w), n));
    public static void Person(UiCtx c, Character ch, string title = "Rename heir") { int cid = ch.id; Ask(c, title, ch.name, "renameChar", (w, n) => Rename.character(w, Me(w), w.chars[cid], n)); }
    public static void Army(UiCtx c, Army a) { int aid = a.id; Ask(c, "Rename army", a.name, "renameArmy", (w, n) => Rename.army(w, Me(w), w.armies[aid], n)); }
}
