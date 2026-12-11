using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;
using static Imperium.Data.C;

namespace Imperium.Client.Screens;

/// <summary>1.4.7 ui/battleview.js battlePrompt and prisonerPrompt: the game pauses and asks. Built on the sim thread.</summary>
public static class BattlePrompts
{
    static string SideName(World s, int? kid) => kid is int k && k >= 0 ? s.kingdoms[k].name : kid == Armies.BARBARIAN ? "Barbarians" : "The garrison";

    public static readonly Flag BarbFlag = new() { colors = new() { "maroon", "black" }, div = "saltire", sym = "none", symColor = "black" };

    public static UNode Battle(World s, UiCtx c)
    {
        using var _ro = ReadScope.Enter();
        var info = Armies.pendingBattleInfo(s); if (info == null) return null;
        var p = info.p;
        UNode Side(string label, int? kid, Armies.SideInfo side)
        {
            var g = side.general;
            var units = RowC("wrap");
            var fl = kid is int kk && kk >= 0 ? s.kingdoms[kk].flag : BarbFlag;
            foreach (var (t, n) in side.units) if (n > 0 && UNITS.ContainsKey(t)) units.Kids.Add(ColC(null, UnitCards.Art(t, fl, 46).Tip(UNITS[t].name), T(Num(n), "small")));
            return Card(H4(label), kid is int k && k >= 0 ? KChip(s, k) : T(SideName(s, kid)),
                T($"{Num(Combat.unitCount(side.units))} men · strength {Num(Combat.strength(side.units, side.mods ?? new NumMap()))}", "small"),
                T(g != null ? $"General: {g.name} (martial {Js.Str(g.skills.Get("martial", 0))})" : "No general", "small muted"), units).W(330);
        }
        return Col(
            H3(info.siege ? $"Assault on {p.name}" : $"Battle at {p.name}"),
            T($"{p.terrain}{(p.river ? ", river" : "")}{(p.coastal ? ", coast" : "")}{(p.pass ? ", mountain pass" : "")}{(info.siege ? $" · fortress level {Js.Str(info.fortLevel)}, walls at {Js.Str(Math.Round(info.wallRatio * 100))}%" : "")} · climate {p.climate ?? "temperate"}", "small muted"),
            RowC("nowrap", Side("Attacker", info.aK, info.attacker), Side("Defender", info.dK, info.defender)),
            T("The game is paused. Let the battle resolve itself, or take command on a battlefield shaped like this province.", "small"),
            RowC("nowrap", T("").Cl("grow"), Btn("Auto-resolve", () => c.BattleChoiceImpl?.Invoke(false)), Btn("Fight it yourself", () => c.BattleChoiceImpl?.Invoke(true), "primary")));
    }

    public static UNode Prisoners(World s, UiCtx c)
    {
        using var _ro = ReadScope.Enter();
        var pr = s.pendingPrisoners; if (pr == null) return null;
        var L = s.K(pr.from); var gen = pr.general != null ? s.chars[pr.general.Value] : null;
        string soldiers = c.Val("pris.s", "release"), general = gen != null ? c.Val("pris.g", "ransom") : null;
        double peasantsOnly = pr.units.Where(kv => UNITS[kv.Key]?.stratum != "noble" && UNITS[kv.Key]?.gunpowder != true).Sum(kv => kv.Value);
        UNode Opt(string key, string val, string cur, string label, string desc) => Btn(label, () => { c.Vals[key] = val; c.Refresh(); }, cur == val ? "active" : null, desc);
        var units = RowC("wrap"); foreach (var (t, n) in pr.units) units.Kids.Add(ColC(null, UnitCards.Art(t, L?.flag ?? BarbFlag, 46).Tip(UNITS[t].name), T(Num(n), "small")));
        return Col(
            H3("Prisoners of war"),
            T($"After the battle at {pr.place}, your men took {Num(pr.total)} soldiers of {L?.name ?? "the enemy"} prisoner."), units,
            H4("The soldiers"),
            RowC("wrap",
                Opt("pris.s", "release", soldiers, "Release", "Honour +3 and better relations with them. The prisoners walk home and rejoin their army in about three months."),
                Opt("pris.s", "recruit", soldiers, $"Recruit ({Num(Math.Floor(peasantsOnly * 0.2))})", "Up to 20% of the peasant soldiers join your army as their own unit type, with low morale (-10) and doubtful loyalty for a year. Nobles and gunners refuse. The rest are released."),
                Opt("pris.s", "execute", soldiers, "Execute", "They are lost to the enemy for good. Honour -15, every realm trusts you less and fears you more, kingdoms of their faith are outraged. Your victorious army gains +5 morale in its next battle.")),
            gen != null ? H4($"The captured general: {gen.name}") : null,
            gen != null ? RowC("wrap",
                Opt("pris.g", "ransom", general, "Ransom", $"Their realm pays up to {Num(400 + 120 * gen.skills.Get("martial", 0))} gold for the general's return."),
                Opt("pris.g", "hostage", general, "Keep as hostage", "Held at your court until peace: +10 war score in your wars against them; released when the war ends."),
                Opt("pris.g", "execute", general, "Execute", "A grave crime in the eyes of the world: big diplomatic penalty, honour -25, and their ruler loses 10 legitimacy.")) : null,
            RowC("nowrap", T("").Cl("grow"), Btn("Decide", () => { c.Vals.TryRemove("pris.s", out _); c.Vals.TryRemove("pris.g", out _); c.PrisonersImpl?.Invoke(soldiers, general); }, "primary")));
    }

    /// <summary>navalview.js navalPrompt: Auto-resolve or command the sea battle.</summary>
    public static UNode Naval(World s, UiCtx c)
    {
        using var _ro = ReadScope.Enter();
        var pn = s.pendingNaval; if (pn == null) return null;
        var att = pn.att.Select(id => s.fleets[id]).Where(f => f != null).ToList(); var def = pn.def.Select(id => s.fleets[id]).Where(f => f != null).ToList();
        if (att.Count == 0 || def.Count == 0) return null;
        var p = s.provinces[pn.pid];
        UNode Box(string label, List<Fleet> fl)
        {
            int o = fl[0].owner; var adm = fl.Select(f => f.admiral is int a ? s.chars[a] : null).FirstOrDefault(ch => ch?.alive == true);
            var ships = string.Join(" · ", new[] { "heavy", "medium", "light" }.Select(t => (t, n: fl.Sum(f => f.ships.Get(t, 0)))).Where(x => x.n > 0).Select(x => $"{Js.Str(x.n)} {SHIPS[x.t]?.name ?? x.t}"));
            double troops = fl.Sum(f => Fleets.carried(s, f));
            return Card(H4(label), o >= 0 ? KChip(s, o) : T("Raiders"), T(ships, "small"),
                T((adm != null ? $"Admiral {adm.name}" : "No admiral") + (troops > 0 ? $" · {Num(troops)} soldiers aboard" : ""), "small muted")).W(330);
        }
        return Col(
            H3($"Sea battle off {p.name}"),
            T("Light ships fight best on rivers, Medium ships in coastal waters, Heavy ships on the open ocean. Heavy ships cannot sail rivers and Medium ships fight 5% worse on them. Soldiers aboard sinking ships drown.", "small muted"),
            RowC("nowrap", Box("Attacker", att), Box("Defender", def)),
            T("The game is paused. Let the battle resolve itself, or take the helm yourself. Mind the wind.", "small"),
            RowC("nowrap", T("").Cl("grow"), Btn("Auto-resolve", () => c.BattleChoiceImpl?.Invoke(false)), Btn("Fight it yourself", () => c.BattleChoiceImpl?.Invoke(true), "primary")));
    }

    /// <summary>battleview.js openBattleView's createBattle call: both sides as the pending battle has them, a field shaped like the province.</summary>
    public static (Imperium.Battle.Tactical.Battle b, int me, Flag[] flags, string title, string sub) MakeBattle(World w)
    {
        var info = Armies.pendingBattleInfo(w); if (info == null) return (null, 0, null, null, null);
        string Name(int? kid) => kid == null ? "Free city" : kid < 0 ? "Barbarians" : w.kingdoms[kid.Value].name;
        Flag FlagOf(int? kid) => kid is int k && k >= 0 ? w.kingdoms[k].flag : new Flag { colors = new() { "maroon", "black" }, div = "saltire", sym = "none", symColor = "black" };
        Imperium.Battle.Tactical.SideIn In(Armies.SideInfo s, int? kid) => new() { units = s.units, mods = s.mods, formation = s.formation, general = s.general, morale = s.morale, name = Name(kid), flag = FlagOf(kid), kid = s.kid };
        string season = Seasons.seasonOf(w.day);
        var b = Imperium.Battle.Tactical.Create(In(info.attacker, info.aK), In(info.defender, info.dK), new Imperium.Battle.Tactical.Opts
        {
            province = info.p, season = season, seed = (w.seed ?? w.settings?.seed ?? "") + ":" + Js.Str(w.day), playerSide = info.playerSide,
            siege = info.siege ? new Imperium.Battle.Field.SiegeOpts { level = Math.Max(1, info.fortLevel), wallRatio = info.wallRatio } : null,
        });
        string sub = b.field.label + (b.weather == "rain" ? " · rain: wet powder, handguns cannot fire" : b.weather == "snow" ? " · snow: slow going, wet powder" : "") + $" · {SEASONS[season].name.ToLowerInvariant()}";
        return (b, info.playerSide, new[] { FlagOf(info.aK), FlagOf(info.dK) }, info.siege ? $"Assault on {info.p.name}" : $"Battle at {info.p.name}", sub);
    }


    /// <summary>navalview.js openNavalView's createNavalBattle call.</summary>
    public static (Imperium.Battle.Naval.Battle b, int me, string title) MakeNaval(World w)
    {
        var info = Fleets.pendingNavalInfo(w); if (info == null) return (null, 0, null);
        Imperium.Battle.Naval.SideIn In(Fleets.NavalSideInfo s) => new() { name = s.name, flag = s.flag, owner = s.owner, ships = s.ships, morale = s.morale, admiral = s.admiral, home = s.home };
        var b = Imperium.Battle.Naval.Create(In(info.attacker), In(info.defender), new Imperium.Battle.Naval.Opts { water = info.water, seed = (w.seed ?? w.settings?.seed ?? "") + ":sea:" + Js.Str(w.day) + ":" + info.p.id, playerSide = info.playerSide });
        return (b, info.playerSide, $"Sea battle off {info.p.name}");
    }

    /// <summary>Tests and screenshots only: the player's biggest fleet meets another realm's biggest fleet where it lies.</summary>
    public static void ForgeSeaBattle(World w)
    {
        var mine = w.fleets.Values().Where(f => f.owner == w.playerId).OrderByDescending(Fleets.shipCount).FirstOrDefault();
        var foe = w.fleets.Values().Where(f => f.owner != w.playerId && f.owner >= 0).OrderByDescending(Fleets.shipCount).FirstOrDefault();
        if (mine == null || foe == null) return;
        w.pendingNaval = new PendingNaval { pid = mine.loc, att = new() { mine.id }, def = new() { foe.id } };
    }
}
