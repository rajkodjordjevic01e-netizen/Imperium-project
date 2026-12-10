using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;
using static Imperium.Data.C;

namespace Imperium.Client.Screens;

/// <summary>1.4.7 screens/world.js: Save / Load, Settings, How to Play. Saves are files (SaveStore), not browser storage.</summary>
public static class SystemScreens
{
    public static void Register(Dictionary<string, ScreenDef> d)
    {
        d["saves"] = new ScreenDef { Title = "Save / Load", Render = Saves };
        d["settings"] = new ScreenDef { Title = "Settings", Render = Settings };
        d["help"] = new ScreenDef { Title = "How to Play", Render = Help };
    }

    static UNode Section(string title, params object[] kids) => Card(H4(title), kids);

    /// <summary>Save the running game (queued for the sim thread; the file is written in the background).</summary>
    public static void SaveGame(UiCtx c, string name, string label, bool quiet = false)
    {
        string dir = c.SaveDir; if (string.IsNullOrEmpty(dir)) return;
        c.ActMsg("save", w =>
        {
            var t = SaveStore.Save(w, dir, name, label);
            t.ContinueWith(x => { if (x.IsFaulted) c.Toasts.Enqueue((false, "Save failed: " + x.Exception?.GetBaseException().Message)); else if (!quiet) c.Toasts.Enqueue((true, "Game saved.")); c.Later(c.Refresh); });
            return (true, null);
        });
    }

    public static UNode SlotList(UiCtx c, bool inGame)
    {
        var col = Col();
        if (string.IsNullOrEmpty(c.SaveDir)) { col.Kids.Add(T("Saving is not available here.", "muted")); return col; }
        var slots = SaveStore.List(c.SaveDir);
        if (slots.Count == 0) col.Kids.Add(T("No saves yet.", "muted"));
        foreach (var m in slots)
        {
            var row = RowC("nowrap", Col(T(m.Label, "gold"), T($"{m.Realm}{(m.Date != "" ? " · " + m.Date : "")} · {m.SavedAt.ToLocalTime():yyyy-MM-dd HH:mm} · {Num(Math.Round(m.Size / 1024.0))} KB", "small muted")).Cl("grow"));
            if (inGame && !m.Legacy) row.Kids.Add(Btn("Overwrite", () => SaveGame(c, m.Name, m.Label), "small"));
            row.Kids.Add(Btn(m.Legacy ? "Import" : "Load", () => c.Confirm(m.Legacy ? "Import this 1.4.7 save?" : "Load this save?", inGame ? "Unsaved progress will be lost." : "", m.Legacy ? "Import" : "Load", false, () =>
            {
                World w;
                try { w = SaveStore.Load(m.Path); }
                catch (Exception e) { c.Toasts.Enqueue((false, "Load failed: " + e.Message)); return; }
                c.LoadGameImpl?.Invoke(w);
            }), "small primary"));
            row.Kids.Add(Btn("✕", () => c.Confirm("Delete save?", $"\"{m.Label}\" will be deleted.", "Delete", true, () => { try { SaveStore.Delete(m.Path); } catch { } c.Refresh(); }), "small danger", "Delete"));
            col.Kids.Add(Card(row));
        }
        return col;
    }

    static UNode Saves(World s, UiCtx c, int _)
    {
        var me = s.K(s.playerId);
        string dflt = $"{me?.name ?? "Observer"} — {Util.fmtDate(s.day)}";
        var right = Col(
            Section("Save", Row(Btn("Save to new slot", () => c.Prompt("Save game", "Name", dflt, nm => { if (!string.IsNullOrWhiteSpace(nm)) SaveGame(c, "manual-" + DateTime.UtcNow.Ticks, nm.Trim()); }), "primary", null, string.IsNullOrEmpty(c.SaveDir))),
                T("Saves are files in the saves folder: a compressed binary format with a version number so older saves can be upgraded. Writes are atomic: a failed save never destroys the previous one.", "small muted")),
            Section("Files", Row(Btn("Open saves folder", () => c.OpenFolderImpl?.Invoke(c.SaveDir), null, null, c.OpenFolderImpl == null || string.IsNullOrEmpty(c.SaveDir))),
                T("Copy save files between computers through this folder. A 1.4.7 save exported to a file (.json) put here can be imported.", "small muted")),
            Section("Autosave", T(c.Prefs.autosaveMonths > 0 ? $"Every {c.Prefs.autosaveMonths} month{(c.Prefs.autosaveMonths > 1 ? "s" : "")} into three rotating slots." : "Disabled.", "small"), Row(Btn("Change", () => c.OpenScreen("settings"), "small"))));
        return RowC("cols", Col(H3("Saved games"), SlotList(c, true)).W(560), right.W(400));
    }

    static UNode Settings(World s, UiCtx c, int _)
    {
        var p = c.Prefs; var me = s.K(s.playerId);
        var left = Col(
            Section("Game",
                Field("Autosave", Select(new[] { 0, 1, 3, 6, 12 }.Select(m => (Js.Str(m), m > 0 ? $"Every {m} month{(m > 1 ? "s" : "")}" : "Off", (string)null)), Js.Str(p.autosaveMonths),
                    v => { p.autosaveMonths = int.Parse(v); SavePrefs(c); c.Refresh(); })),
                Check(p.pauseOnEvents, on => { p.pauseOnEvents = on; SavePrefs(c); c.Refresh(); }, "Pause and show decisions when they arrive"),
                Check(p.pauseOnWar, on => { p.pauseOnWar = on; SavePrefs(c); c.Refresh(); }, "Pause when a major war involves you"),
                Check(p.pauseOnResearch, on => { p.pauseOnResearch = on; SavePrefs(c); c.Refresh(); }, "Pause when a study completes"),
                Check(p.askBattles, on => { p.askBattles = on; SavePrefs(c); c.Act("askBattles", w => { w.manualBattles = w.playerId != null && on; return (true, null); }, null); }, "Ask before each battle: Auto-resolve or fight it yourself"),
                Check(p.battleColors != "flag", on => { p.battleColors = on ? "side" : "flag"; SavePrefs(c); c.Refresh(); }, "Battlefield colours: your troops blue, the enemy red (off: flag colours)"),
                Field("Language", Select(I18n.LANGS.Select(l => (l.id, l.name, (string)null)), p.lang ?? "en", v => { p.lang = v; SavePrefs(c); c.SetLangImpl?.Invoke(v); })),
                T("Language: English, Serbian Cyrillic or Serbian Latin. Names of people and places stay as they are.", "small muted")),
            DisplaySection(c),
            SoundSection(c),
            me != null ? Section("Delegation", Check(me.autoManage, on => c.Act("autoManage", w => { w.K(w.playerId)!.autoManage = on; return (true, null); }, on ? "Advisors now run the realm." : "You rule again."),
                "Let advisors run the realm (the AI plays your kingdom; diplomatic proposals are answered automatically)")) : null,
            Section("Controls", T("Space: pause/resume · 1–4: speed · K M D Y L: hubs · E B R T: economy, construction, research, market · H: help · Shift+1–0: map modes · Ctrl+Shift+D: developer mode · Esc: close a screen or cancel a move · drag to pan · wheel to zoom · left-click to select · right-click: move the selected army, or open the province menu when nothing is selected.", "small")));
        var st = s.settings;
        var right = Col(
            Section("This campaign", Kv("Seed", st?.seed ?? "—", "World", $"{Nice(st?.size)}, {(st?.preset != null ? PRESETS[st.preset]?.name ?? st.preset : "—")}", "Realms at start", Js.Str((st?.numAI ?? 0) + 1),
                "Difficulty", st?.difficulty != null ? DIFFICULTY[st.difficulty]?.name ?? st.difficulty : "—", "AI aggression", "×" + Js.Str(st?.aggression ?? 1), "Save format version", Js.Str(s.version))),
            Section("About", T("Imperium is an original single-player grand strategy game. 2.0 runs as a desktop program with no network connection and no accounts.", "small")));
        return RowC("cols", left.W(520), right.W(420));
    }

    /// <summary>2.0.2: window mode and interface scale.</summary>
    public static UNode DisplaySection(UiCtx c)
    {
        var p = c.Prefs;
        return Section("Display",
            Field("Window", Select(new[] { ("borderless", "Windowed fullscreen", "Fills the screen without a border; switches to other programs instantly."), ("fullscreen", "Fullscreen", "Takes over the screen."), ("windowed", "Windowed", "A window you can move and resize.") }, p.displayMode ?? "borderless",
                v => { p.displayMode = v; SavePrefs(c); c.ApplyDisplayImpl?.Invoke(); c.Refresh(); })),
            Field("Interface and HUD scale", Range(60, 160, 5, Math.Round(Math.Clamp(p.uiScale, 0.6, 1.6) * 100), v => { p.uiScale = v / 100; SavePrefs(c); c.ApplyDisplayImpl?.Invoke(); c.Refresh(); }, v => Js.Str(v) + "%")),
            Row(Btn("Fit to screen (100%)", () => { p.uiScale = 1; SavePrefs(c); c.ApplyDisplayImpl?.Invoke(); c.Refresh(); }, "small")),
            T("At 100% the interface fits the screen: it grows on large screens and shrinks on small ones, and wide screens show more of the map. Raise it for bigger text, lower it for more room.", "small muted"));
    }
    /// <summary>2.0.2: the Settings page of the main menu (display, sound, language).</summary>
    public static UNode MenuSettings(UiCtx c, Action back)
    {
        var p = c.Prefs;
        return ColC("menu", Title("Settings"),
            RowC("cols", Col(DisplaySection(c),
                Section("Language", Field("Language", Select(I18n.LANGS.Select(l => (l.id, l.name, (string)null)), p.lang ?? "en", v => { p.lang = v; SavePrefs(c); c.SetLangImpl?.Invoke(v); c.Refresh(); })))).W(520),
                Col(SoundSection(c)).W(520)),
            Row(Btn("Back", back, "primary")));
    }

    static bool soundBoard;
    static readonly (string pre, string name)[] SOUND_GROUPS = { ("ui.", "Interface"), ("ev.", "Events"), ("map.", "World map"), ("b.", "Battles"), ("loop.", "Battle loops"), ("amb.", "Ambience") };
    /// <summary>1.4.7 audio/settings.js: volumes, mute, and a sound board to hear every sound.</summary>
    static UNode SoundSection(UiCtx c)
    {
        var p = c.Prefs;
        UNode Slider(string label, double v, Action<double> set, string test) => Field(label, Range(0, 100, 1, Math.Round(v * 100), x => { set(x / 100); SavePrefs(c); if (test != null) c.PlaySoundImpl?.Invoke(test); }, x => Js.Str(x) + "%"));
        var board = new List<UNode>();
        foreach (var (pre, name) in SOUND_GROUPS)
        {
            var ids = Imperium.Client.Audio.Sounds.ALL.Keys.Where(k => k.StartsWith(pre)).ToList(); if (ids.Count == 0) continue;
            board.Add(T(name, "small gold"));
            board.Add(Row(ids.Select(id => (object)Btn(id[pre.Length..], () => c.PlaySoundImpl?.Invoke(id), "small")).ToArray()));
        }
        return Section("Sound",
            Slider("Master", p.soundMaster, v => p.soundMaster = v, null),
            Slider("Effects", p.soundEffects, v => p.soundEffects = v, null),
            Slider("Ambience", p.soundAmbience, v => p.soundAmbience = v, null),
            Slider("Interface", p.soundInterface, v => p.soundInterface = v, null),
            Check(p.soundMuted, on => { p.soundMuted = on; SavePrefs(c); c.Refresh(); }, "Mute all sound"),
            T("No music, no voices. Sound pauses with the game and when the window is minimized. Every sound is synthesized by the game itself.", "small muted"),
            Btn(soundBoard ? "Hide the sound board" : "Sound board: listen to every sound", () => { soundBoard = !soundBoard; c.Refresh(); }, "small"),
            soundBoard ? Col(board.Append(T("Loops start and stop with a second click.", "small muted")).ToArray()) : null);
    }

    public static void SavePrefs(UiCtx c) { if (!string.IsNullOrEmpty(c.SaveDir)) c.Prefs.Save(Path.Combine(Path.GetDirectoryName(c.SaveDir.TrimEnd('/', '\\'))!, "prefs.json")); }

    static UNode Help(World s, UiCtx c, int _)
    {
        UNode P(string title, string text) => Section(title, T(text, "small"));
        return RowC("cols",
            Col(P("Your goal", "Lead your realm from a handful of provinces to dominance over a continent shared with dozens of rival kingdoms. Each rival is run by an AI with its own personality, economy, armies and memory of how you treated it. Win by military supremacy, economic dominance, a diplomatic hegemony, a territorial empire, or an enduring dynasty; the campaign continues after a victory."),
                P("Time", "The game runs in days. Press Space to pause or resume, and 1–4 to change speed. The game pauses itself when a decision needs you."),
                P("Economy", "People live in provinces and work in Farms, Lumber Mills, Quarries, Iron Mines and Markets. Workers produce resources, and taxes are taken from their work. Keep food positive or the people starve. High taxes and overcrowding make people unhappy; unhappy provinces riot, stop paying and may rebel."),
                P("Construction & research", "Select one of your provinces and use the Build tab, or plan across the realm on the Construction screen. Universities make civil research points and the War Academy makes military ones."),
                P("Expansion", "Annex free cities peacefully with gold, found colonies in the wilderness (requires Colonization), conquer neighbours, or take vassals. Every province beyond your administrative capacity causes overextension, which hurts production and stability.")).W(470),
            Col(P("War", "Recruit troops in provinces with Barracks, Archery Ranges, Stables and Siege Workshops. Select an army and right-click a province to march. Declare war from a realm's page (Diplomacy). Armies with an aggressive stance besiege fortresses; siege engines break walls, and starving garrisons surrender. Occupation and battles build war score, which you trade for provinces, vassalage or tribute at the peace table."),
                P("Diplomacy", "Propose alliances, pacts, trade, marriages and more. Each realm shows how likely it is to accept and why. Rulers remember broken treaties, betrayals, gifts and help in war. When one realm grows too strong, others form coalitions against it."),
                P("Intelligence", "You only see rough public estimates of foreign armies. Send spies to scout armies, economies, technology and courts; reports are marked confirmed, estimated, outdated or unreliable. Spies can also sabotage, incite unrest, steal technology and assassinate heirs."),
                P("Dynasty", "Your ruler ages and dies. Keep an heir, marry well and watch the loyalty of ambitious nobles. Governors and generals gain experience and traits."),
                P("Saving", "The game autosaves into three rotating slots. Save manually from Save / Load.")).W(470));
    }
}
