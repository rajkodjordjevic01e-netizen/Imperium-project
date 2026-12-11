using Imperium.Core;
using Imperium.Data;
using Imperium.Sim;
using static Imperium.Client.U;
using static Imperium.Client.Ui2;

namespace Imperium.Client;

/// <summary>
/// 1.4.7 ui/decisions.js: the player's pending items (AI proposals, calls to arms, events with choices, noble demands,
/// victories) as a dialog. Built on the sim thread like a panel; every button answers through UiCtx.ActMsg, looking the
/// item up again by id when the answer runs, and then asks the UI to close the dialog (Done).
/// </summary>
public static class Decisions
{
    static readonly OMap<string> EXTRA_NAMES = new() { ["gp_tribute"] = "Great Power tribute", ["gp_enforce_peace"] = "Great Power peace" };

    /// <summary>The first item waiting for the player, as (id, dialog); (-1, null) when there is none.</summary>
    public static (int id, UNode node) First(World s, UiCtx c, int skipId = -1, bool withDeferred = false)
    {
        if (s.playerId == null || s.pending == null) return (-1, null);
        var p = s.pending.FirstOrDefault(x => x.id != skipId && (withDeferred || !Deferred.isDeferred(s, x)));
        return p == null ? (-1, null) : (p.id, Build(s, c, p));
    }

    static UNode Opts(params UNode[] b) => RowC("nowrap", b.Where(x => x != null).ToArray());
    /// <summary>2.2.3: "Decide later" (30 days) on non-urgent items; a set-aside item shows its deadline and can be closed again.</summary>
    static UNode Later(World s, UiCtx c, PendingItem p, Action done)
    {
        int id = p.id;
        if (Deferred.isDeferred(s, p)) return Btn("Close", () => done(), null, $"Decide by {Util.fmtDate(p.deferUntil ?? 0)}; after that it is refused.");
        if (!Deferred.canDefer(p) || s.genVersion < 4) return null;
        return Btn("Decide later (30 days)", () => Answer(c, id, (w, x) => { var r = Deferred.defer(w, x.id); return (r.ok, r.ok ? r.msg : r.reason); }, done), null,
            "Set it aside: it stops popping up and waits in Diplomacy > Review. If you have not decided within 30 days, it is refused.");
    }

    /// <summary>Remove the item (by id, when the answer runs) and run f on it.</summary>
    static void Answer(UiCtx c, int id, Func<World, PendingItem, (bool ok, string msg)> f, Action done) =>
        c.ActMsg("decision", w =>
        {
            var p = w.pending.FirstOrDefault(x => x.id == id);
            if (p == null) { c.Later(done); return (false, null); }
            var r = f(w, p);
            c.Later(done);
            return r;
        });
    static void Drop(World w, PendingItem p) => w.pending.Remove(p);

    public static UNode Build(World s, UiCtx c, PendingItem p)
    {
        using var _ro = ReadScope.Enter();
        var me = s.K(s.playerId)!; int id = p.id;
        var root = Col();
        Action done = () => c.DecisionDone?.Invoke(id);
        if (Deferred.isDeferred(s, p)) root.Kids.Add(T($"Set aside · decide by {Util.fmtDate(p.deferUntil ?? 0)}, or it is refused.", "gold small"));
        var from = p.from is int f && f >= 0 && f < s.kingdoms.Count ? s.kingdoms[f] : null;
        UNode fromLine = from != null ? T($"From {from.name} · {Util.fmtDate(p.day)} · their opinion of you: {Js.Str(Math.Round(Relations.opinion(s, from.id, me.id)))}", "muted") : null;

        if (p.type == "house_demand")
        {
            var hh = Houses.houseOf(s, p.house);
            root.Kids.Add(H3("A noble house demands"));
            root.Kids.Add(T(p.text ?? ""));
            root.Kids.Add(T(hh != null ? $"Loyalty {Js.Str(Math.Round(hh.loyalty))}. Refusing adds a grievance (−15 loyalty, fading over 5 years); ignoring it until it expires counts as a refusal." : "The house is gone.", "small muted"));
            if (hh?.demand != null)
            {
                var can = Houses.canAnswerDemand(s, me, hh, true); string hid = hh.id, hname = hh.name;
                root.Kids.Add(Opts(
                    Btn("Grant it", () => Answer(c, id, (w, x) => { var h2 = Houses.houseOf(w, hid); if (h2 != null) Houses.answerDemand(w, w.K(w.playerId)!, h2, true); Drop(w, x); History.notify(w, $"You granted {hname}'s demand.", "info", "nobles"); return (true, null); }, done), "primary", can.ok ? null : can.reason, !can.ok),
                    Later(s, c, p, done),
                    Btn("Refuse", () => Answer(c, id, (w, x) => { var h2 = Houses.houseOf(w, hid); if (h2 != null) Houses.answerDemand(w, w.K(w.playerId)!, h2, false); Drop(w, x); History.notify(w, $"You refused {hname}.", "warn", "nobles"); return (true, null); }, done))));
            }
            else root.Kids.Add(Opts(Btn("Dismiss", () => Answer(c, id, (w, x) => { Drop(w, x); return (true, null); }, done))));
        }
        else if (p.type == "event")
        {
            var ev = p.@event != null ? Events.EVENTS[p.@event] : null;
            root.Kids.Add(H3(p.title ?? ev?.title ?? "Event"));
            root.Kids.Add(T(p.text ?? ""));
            var opts = Col();
            var data = p.data as QueuedEvent;
            if (ev != null)
                for (int i = 0; i < ev.options.Count; i++)
                {
                    var o = ev.options[i]; int idx = i; string evId = p.@event, title = p.title ?? ev.title;
                    NumMap cost = null; try { cost = o.cost?.Invoke(s, me, data); } catch { cost = null; }
                    bool ok = Events.canAfford(me, cost);
                    opts.Kids.Add(RowC("nowrap", Btn(o.label, () => Answer(c, id, (w, x) =>
                    {
                        var k = w.K(w.playerId)!;
                        var r = Screens.ContextMenu.WithRng(w, rng => Events.applyChoice(w, k, evId, x.data as QueuedEvent, idx, rng));
                        if (!r.ok) return (false, r.reason ?? "You cannot do that now.");
                        Drop(w, x); History.notify(w, $"{title}: {o.label}.", "info", "event"); return (true, null);
                    }, done), "primary", null, !ok), cost != null ? CostList(cost, me.res) : null));
                }
            else opts.Kids.Add(Btn("Dismiss", () => Answer(c, id, (w, x) => { Drop(w, x); return (true, null); }, done)));
            root.Kids.Add(opts);
        }
        else if (p.type == "proposal")
        {
            var a = Actions.ACTIONS[p.kind ?? ""];
            string name = a?.name ?? EXTRA_NAMES[p.kind ?? ""] ?? p.kind ?? "Proposal";
            root.Kids.Add(H3(System.Text.RegularExpressions.Regex.Replace(name, "^(Propose|Demand|Request|Invite to|Offer) ", "") + " proposed"));
            if (fromLine != null) root.Kids.Add(fromLine);
            var d = p.data as ProposalData ?? new ProposalData();
            string detail = a?.desc ?? "";
            string fn = from?.name ?? "They";
            switch (p.kind)
            {
                case "peace": { var w = s.wars.FirstOrDefault(x => x.id == d.war); detail = $"{fn} offers to end the {w?.name ?? "war"}: {(d.terms != null ? PeaceTable.describeClauses(s, d.terms) : "status quo")}."; break; }
                case "marriage": { var pair = from != null ? Actions.marriageCandidates(s, from.id, me.id) : null; if (pair is { } pr) detail = $"{pr.Item1.name} of {fn} would wed {pr.Item2.name} of your house. {a?.desc}"; break; }
                case "tribute": detail = $"{fn} demands {Num(d.gold ?? 0)} gold per month for 5 years. Refusing will anger them."; break;
                case "vassalize": detail = $"{fn} demands that you submit as their vassal: you would pay tribute and follow them to war."; break;
                case "transfer": detail = $"{fn} offers {Num(d.gold ?? 0)} gold for {(d.pid is int pid && pid >= 0 && pid < s.provinces.Count ? s.provinces[pid].name : "a province")}."; break;
                case "gp_tribute": detail = $"{fn}, a Great Power, demands {Js.Str(Math.Round((d.rate ?? 0) * 100))}% of your income for 5 years. Refusing gives them a casus belli (Retribution)."; break;
                case "gp_enforce_peace": { var w = s.wars.FirstOrDefault(x => x.id == d.war); detail = $"{fn}, a Great Power, demands that you make white peace in the {w?.name ?? "war"}. Refusing gives them a casus belli (Retribution)."; break; }
                case "coalition": detail = $"Join a coalition against {(d.target is int t && s.K(t) != null ? s.kingdoms[t].name : "?")}. Members fight together if the target attacks any of them."; break;
            }
            root.Kids.Add(T(detail));
            root.Kids.Add(Opts(
                Btn("Accept", () => Answer(c, id, (w, x) => { Screens.ContextMenu.WithRng(w, rng => Actions.answerPending(w, x.id, true, rng)); return (true, null); }, done), "primary"),
                Btn("Refuse", () => Answer(c, id, (w, x) => { Screens.ContextMenu.WithRng(w, rng => Actions.answerPending(w, x.id, false, rng)); return (true, null); }, done)), Later(s, c, p, done)));
        }
        else if (p.type == "call_to_arms")
        {
            var w = s.wars.FirstOrDefault(x => x.id == p.war);
            root.Kids.Add(H3("Call to arms"));
            if (fromLine != null) root.Kids.Add(fromLine);
            root.Kids.Add(T(w != null ? $"{from?.name} calls on you to join the {w.name} ({C.WAR_GOALS[w.goal]?.name ?? w.goal}). Refusing voids your pact with them and costs honour." : "The war has already ended."));
            if (w != null) root.Kids.Add(T($"Attackers: {string.Join(", ", w.att.Select(x => s.kingdoms[x].name))}. Defenders: {string.Join(", ", w.def.Select(x => s.kingdoms[x].name))}.", "small muted"));
            root.Kids.Add(Opts(
                Btn("Honour the alliance and join the war", () => Answer(c, id, (w2, x) => { Screens.ContextMenu.WithRng(w2, rng => Actions.answerPending(w2, x.id, true, rng)); return (true, null); }, done), "primary"),
                Btn("Refuse", () => Answer(c, id, (w2, x) => { Screens.ContextMenu.WithRng(w2, rng => Actions.answerPending(w2, x.id, false, rng)); return (true, null); }, done)), Later(s, c, p, done)));
        }
        else if (p.type == "victory")
        {
            var v = p.victory != null ? C.VICTORIES[p.victory] : null;
            root.Kids.Add(H3("⚜ " + (v?.name ?? "Victory") + " ⚜"));
            root.Kids.Add(T($"{me.name} has achieved {v?.name}: {v?.desc}"));
            root.Kids.Add(T("The chronicle will remember it. The campaign continues, and you may pursue other victories.", "muted"));
            root.Kids.Add(Opts(Btn("Continue the campaign", () => Answer(c, id, (w, x) => { Drop(w, x); return (true, null); }, done), "primary")));
        }
        else
        {
            root.Kids.Add(H3("Notice"));
            root.Kids.Add(T(p.text ?? p.title ?? p.type));
            root.Kids.Add(Opts(Btn("Dismiss", () => Answer(c, id, (w, x) => { Drop(w, x); return (true, null); }, done))));
        }
        return root;
    }
}
