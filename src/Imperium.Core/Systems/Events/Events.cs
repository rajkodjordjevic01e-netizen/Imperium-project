namespace Imperium.Sim;

/// <summary>events/events.js: condition-driven realm events with options; AI picks via ai/answers.js eventChoice.</summary>
public static partial class Events
{
    public sealed class Option { public string label; public NumMap ai; public Func<World, Kingdom, QueuedEvent, NumMap> cost; public Action<World, Kingdom, QueuedEvent, Rng> effect; }
    public sealed class EventDef { public string title; public Func<World, Kingdom, bool> cond; public double weight, cooldown; public Func<World, Kingdom, QueuedEvent, string> text; public List<Option> options; }

    static void tempMod(World s, Kingdom k, string id, string name, NumMap mods, double days) { k.modifiers = k.modifiers.Where(m => m.id != id).ToList(); k.modifiers.Add(new KingdomsModifiers { id = id, name = name, mods = mods, until = s.day + days }); }
    static List<Province> provs(World s, Kingdom k) => k.provinces.Select(pid => s.provinces[pid]).ToList();
    static Province capital(World s, Kingdom k) => s.provinces[k.capital];
    static NumMap A(params (string, double)[] kv) => NumMap.Of(kv);
    static Option O(string label, NumMap ai, Action<World, Kingdom, QueuedEvent, Rng> effect, Func<World, Kingdom, QueuedEvent, NumMap> cost = null) => new Option { label = label, ai = ai, effect = effect, cost = cost };

    public static readonly OMap<EventDef> EVENTS = new()
    {
        ["famine"] = new EventDef
        {
            title = "Famine", cond = (s, k) => k.foodShortageDays > 15, weight = 6, cooldown = 360,
            text = (s, k, d) => $"Granaries in {k.name} stand empty. People are starving in the streets.",
            options = new()
            {
                O("Buy grain from abroad at any price", A(("economy", 1)), (s, k, d, r) => { if (s.genVersion >= 4) EventFix.buyGrain(s, k); else k.res["food"] += Round(k.stats.foodUse * 20); }, (s, k, d) => A(("gold", Round(300 + k.stats.pop * 0.02)))),
                O("Ration food strictly (−stability)", A(("military", 1)), (s, k, d, r) => { k.stability = Math.Max(0, k.stability - 8); foreach (var p in provs(s, k)) p.famine = Math.Max(0, p.famine - 0.3); }),
                O("Let the weak fend for themselves", A(("aggression", 1)), (s, k, d, r) => { foreach (var p in provs(s, k)) { p.pop *= 0.96; p.happiness = Math.Max(0, p.happiness - 10); } }),
            },
        },
        ["plague"] = new EventDef
        {
            title = "Plague", cond = (s, k) => k.stats.pop > 30000, weight = 0.6, cooldown = 1800,
            text = (s, k, d) => $"A deadly pestilence has broken out in {capital(s, k).name}.",
            options = new()
            {
                O("Quarantine the city (−trade, slows spread)", A(("defense", 1)), (s, k, d, r) => { var p = capital(s, k); p.plague = s.day + 60; tempMod(s, k, "quarantine", "Quarantine", A(("trade", -0.3)), 90); }),
                O("Pay physicians", A(("economy", 1)), (s, k, d, r) => { capital(s, k).plague = s.day + 40; }, (s, k, d) => A(("gold", 600))),
                O("Pray and carry on", A(("aggression", 1)), (s, k, d, r) => { var p = capital(s, k); p.plague = s.day + 120; foreach (var n in p.neighbors) { var q = s.provinces[n.id]; if (q.owner == k.id) q.plague = s.day + 90; } }),
            },
        },
        ["bountiful_harvest"] = new EventDef
        {
            title = "Bountiful Harvest", cond = (s, k) => k.stats.prod["food"] > k.stats.foodUse, weight = 2, cooldown = 720,
            text = (s, k, d) => "Fair weather blessed the fields with an exceptional harvest.",
            options = new()
            {
                O("Fill the granaries", A(("economy", 1)), (s, k, d, r) => { k.res["food"] = Math.Min(k.storage, k.res["food"] + k.stats.prod["food"] * 40); }),
                O("Hold harvest festivals (+happiness)", A(("diplomacy", 1)), (s, k, d, r) => { foreach (var p in provs(s, k)) p.happiness = Math.Min(120, p.happiness + 8); }, (s, k, d) => A(("gold", 200))),
            },
        },
        ["gold_vein"] = new EventDef
        {
            title = "Gold Discovered", cond = (s, k) => provs(s, k).Any(p => p.terrain == "mountains" || p.terrain == "hills"), weight = 0.6, cooldown = 3600,
            text = (s, k, d) => "Miners struck a vein of gold in the highlands.",
            options = new()
            {
                O("Crown monopoly (+gold for 5 years)", A(("economy", 1)), (s, k, d, r) => { if (s.genVersion >= 4) EventFix.silverVein(s, k, 1.0, r); else tempMod(s, k, "gold_rush", "Gold rush", A(("tax", 0.12)), 1800); }),
                O("Share with the miners (+happiness, smaller gain)", A(("diplomacy", 1)), (s, k, d, r) => { if (s.genVersion >= 4) { EventFix.silverVein(s, k, 0.5, r); tempMod(s, k, "gold_rush", "Gold rush", A(("happiness", 3)), 1800); } else tempMod(s, k, "gold_rush", "Gold rush", A(("tax", 0.05), ("happiness", 3)), 1800); }),
            },
        },
        ["conspiracy"] = new EventDef
        {
            title = "Noble Conspiracy", cond = (s, k) => false, weight = 0, cooldown = 0,
            text = (s, k, d) => $"{(d?.@char != null ? s.chars[d.@char.Value]?.name : null) ?? "A noble"} is plotting against the crown.",
            options = new()
            {
                O("Arrest the conspirator (−loyalty of nobles)", A(("military", 1)), (s, k, d, r) => { var c = d?.@char != null ? s.chars[d.@char.Value] : null; if (c != null && c.alive) { Kin.kinAvenge(s, c, s.chars[k.rulerId]); Lifecycle.killChar(s, c, "executed", r); } foreach (var x in Chars.courtOf(s, k)) if (x.noble) x.loyalty = Math.Max(0, x.loyalty - 8); k.stability = Math.Max(0, k.stability - 3); }),
                O("Buy his loyalty", A(("economy", 1), ("diplomacy", 1)), (s, k, d, r) => { var c = d?.@char != null ? s.chars[d.@char.Value] : null; if (c != null) c.loyalty = 60; }, (s, k, d) => A(("gold", 500))),
                O("Ignore it", A(("espionage", -1)), (s, k, d, r) => { var c = d?.@char != null ? s.chars[d.@char.Value] : null; if (c != null && c.alive && r.Chance(0.5) && k.provinces.Count >= 3) Rebellion.spawnRebellion(s, k, "succession", r, new Rebellion.SpawnOpts { leader = c }); }),
            },
        },
        ["merchant_guild"] = new EventDef
        {
            title = "Merchant Guild Petition", cond = (s, k) => Economy.lvl(capital(s, k), "market") >= 2, weight = 1.2, cooldown = 1440,
            text = (s, k, d) => "The merchant guilds ask for a royal charter and lower tolls.",
            options = new()
            {
                O("Grant the charter (+trade, −tax)", A(("trade", 1)), (s, k, d, r) => tempMod(s, k, "charter", "Guild charter", A(("trade", 0.15), ("tax", -0.04)), 3600)),
                O("Refuse", A(("military", 1)), (s, k, d, r) => { capital(s, k).happiness -= 4; }),
            },
        },
        ["heresy"] = new EventDef
        {
            title = "Heresy Spreads", cond = (s, k) => provs(s, k).Any(p => p.religion != k.religion), weight = 1, cooldown = 1080,
            text = (s, k, d) => "Preachers of a foreign faith are winning converts.",
            options = new()
            {
                O("Tolerate them (+stability, faith spreads)", A(("diplomacy", 1)), (s, k, d, r) => { var p = provs(s, k).FirstOrDefault(x => x.religion == k.religion && x.neighbors.Any(n => s.provinces[n.id].religion != k.religion)); if (p != null) { var n = p.neighbors.Select(x => s.provinces[x.id]).FirstOrDefault(x => x.religion != k.religion); if (n != null) p.religion = n.religion; } k.stability = Math.Min(100, k.stability + 3); }),
                O("Suppress them (−happiness in foreign-faith provinces)", A(("aggression", 1)), (s, k, d, r) => { foreach (var p in provs(s, k)) if (p.religion != k.religion) { p.happiness -= 10; p.unrest += 15; } }),
                O("Fund missionaries", A(("economy", 1)), (s, k, d, r) => { var p = provs(s, k).FirstOrDefault(x => x.religion != k.religion); if (p != null) p.religion = k.religion; }, (s, k, d) => A(("gold", 400))),
            },
        },
        ["debt_crisis"] = new EventDef
        {
            title = "Debt Crisis", cond = (s, k) => k.res["gold"] < -200, weight = 5, cooldown = 360,
            text = (s, k, d) => "Creditors are at the gates of the treasury.",
            options = new()
            {
                O("Debase the coinage (+gold, −stability)", A(("aggression", 1)), (s, k, d, r) => { Coin.book(s, k, 800); Coin.coinWorld(s).minted += 800; k.stability = Math.Max(0, k.stability - 12); tempMod(s, k, "debased", "Debased coinage", A(("trade", -0.15)), 720); }),
                O("Sell crown lands to nobles (+gold, −admin capacity)", A(("economy", 1)), (s, k, d, r) => { if (s.genVersion >= 4 && EventFix.sellCrownLand(s, k)) return; k.res["gold"] += 1000; tempMod(s, k, "sold_lands", "Crown lands sold", A(("adminCap", -2)), 1800); }),
                O("Raise emergency taxes", A(("military", 1)), (s, k, d, r) => { k.res["gold"] += 500; foreach (var p in provs(s, k)) p.happiness -= 10; }),
            },
        },
        ["great_fire"] = new EventDef
        {
            title = "Great Fire", cond = (s, k) => capital(s, k).pop > 12000, weight = 0.5, cooldown = 2160,
            text = (s, k, d) => $"Fire swept through {capital(s, k).name}.",
            options = new()
            {
                O("Rebuild at once (gold)", A(("economy", 1)), (s, k, d, r) => { capital(s, k).pop *= 0.98; }, (s, k, d) => A(("gold", 500), ("wood", 400))),
                O("Let the people rebuild", A(("military", 1)), (s, k, d, r) => { var p = capital(s, k); p.pop *= 0.95; if (p.buildings["houses"] > 1) p.buildings["houses"] -= 1; p.happiness -= 8; }),
            },
        },
        ["scholar"] = new EventDef
        {
            title = "A Scholar Arrives", cond = (s, k) => Economy.lvl(capital(s, k), "university") >= 1, weight = 1, cooldown = 1440,
            text = (s, k, d) => "A renowned scholar seeks the patronage of your court.",
            options = new()
            {
                O("Become a patron (+research)", A(("research", 1)), (s, k, d, r) => tempMod(s, k, "scholar", "Royal scholar", A(("civilResearch", 0.25)), 1440), (s, k, d) => A(("gold", 300))),
                O("Send him away", A(("military", 1)), (s, k, d, r) => { }),
            },
        },
        ["bandits"] = new EventDef
        {
            title = "Bandits", cond = (s, k) => provs(s, k).Any(p => p.garrison.Sum() < 50 && p.happiness < 50), weight = 2, cooldown = 360,
            text = (s, k, d) => "Bandits prey on travellers in a poorly guarded province.",
            options = new()
            {
                O("Hunt them down (gold)", A(("military", 1)), (s, k, d, r) => { if (s.genVersion >= 4) EventFix.huntBandits(s, k); }, (s, k, d) => A(("gold", 250))),
                O("Ignore them (devastation)", A(("economy", 1)), (s, k, d, r) => { var p = provs(s, k).FirstOrDefault(x => x.garrison.Sum() < 50); if (p != null) { p.devastation = Math.Min(1, p.devastation + 0.2); p.happiness -= 6; } }),
            },
        },
        ["war_weariness"] = new EventDef
        {
            title = "Anti-War Protests", cond = (s, k) => k.warExhaustion > 45 + HAPPY["warExhaustionFree"] && Wars.warsOf(s, k.id).Count > 0, weight = 4, cooldown = 360,
            text = (s, k, d) => "Crowds demand an end to the war.",
            options = new()
            {
                O("Promise peace soon (+happiness)", A(("diplomacy", 1)), (s, k, d, r) => { foreach (var p in provs(s, k)) p.happiness += 5; k.aiMemory.wantsPeace = s.day; if (s.genVersion >= 4) { k.promisedPeace = s.day; History.bump(s, "event.fix.promisePeace", 1, k); } }),
                O("Disperse them (−stability)", A(("military", 1)), (s, k, d, r) => { k.stability = Math.Max(0, k.stability - 10); }),
            },
        },
        ["comet"] = new EventDef
        {
            title = "A Comet in the Sky", cond = (s, k) => true, weight = 0.15, cooldown = 7200,
            text = (s, k, d) => "A comet blazes across the heavens. The people whisper of omens.",
            options = new()
            {
                O("Proclaim it a sign of divine favour", A(("diplomacy", 1)), (s, k, d, r) => { k.legitimacy = Math.Min(100, k.legitimacy + 8); }),
                O("Ignore the superstition", A(("research", 1)), (s, k, d, r) => { k.stability = Math.Max(0, k.stability - 3); }),
            },
        },
        ["migration"] = new EventDef
        {
            title = "Refugees at the Border", cond = (s, k) => s.wars.Any(w => w.active && !w.att.Contains(k.id) && !w.def.Contains(k.id)), weight = 0.8, cooldown = 1080,
            text = (s, k, d) => "Families fleeing war elsewhere ask to settle in our lands.",
            options = new()
            {
                O("Welcome them (+population)", A(("economy", 1)), (s, k, d, r) => { var p = capital(s, k); p.pop += 1500; p.happiness -= 2; }),
                O("Turn them away", A(("defense", 1)), (s, k, d, r) => { }),
            },
        },
    };

    public static bool canAfford(Kingdom k, NumMap cost) { if (cost == null) return true; foreach (var kv in cost) if (Or(k.res[kv.Key], 0) < kv.Value) return false; return true; }
    public sealed class ChoiceRes : Res { public string label; }
    public static ChoiceRes applyChoice(World state, Kingdom k, string evId, QueuedEvent data, int idx, Rng rng)
    {
        var ev = EVENTS[evId]; if (idx < 0 || idx >= ev.options.Count) return new ChoiceRes { ok = false }; var o = ev.options[idx];
        var cost = o.cost?.Invoke(state, k, data);
        if (!canAfford(k, cost)) return new ChoiceRes { ok = false, reason = "Cannot afford this option." };
        if (cost != null) foreach (var kv in cost) k.res[kv.Key] -= kv.Value;
        o.effect(state, k, data, rng);
        return new ChoiceRes { ok = true, label = o.label };
    }
    public static void eventsMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("eventsMonthly");
        var cd = state.events.cooldown;
        var queued = state.events.queued ?? new(); state.events.queued = new();
        foreach (var q in queued) fire(state, state.K(q.kid), q.type, q, rng);
        foreach (var k in Live(state.kingdoms))
        {
            if (!k.alive || !rng.Chance(0.18)) continue;
            var cands = EVENTS.Where(e => e.Value.weight > 0 && (cd.TryGetValue(k.id + ":" + e.Key, out var c) && c != 0 && !double.IsNaN(c) ? c : -1e9) <= state.day && safeCond(e.Value, state, k)).ToList();
            if (cands.Count == 0) continue;
            var pick = rng.Weighted(cands, e => e.Value.weight);
            fire(state, k, pick.Key, new QueuedEvent(), rng);
        }
        foreach (var k in state.kingdoms) k.modifiers = k.modifiers.Where(m => m.until == null || m.until > state.day).ToList();
        foreach (var p in state.provinces) if (p.plague != null && p.plague != 0 && p.plague <= state.day) p.plague = null;
        foreach (var p in state.provinces) if (p.plague != null && p.plague != 0 && rng.Chance(0.08))
        {
            var n = rng.Pick(p.neighbors);
            var q = state.provinces[n.id];
            if ((q.plague == null || q.plague == 0) && q.owner != null)
            {
                q.plague = state.day + 60;
                if (q.owner == state.playerId) History.notify(state, $"Plague has reached {q.name}.", "warning", "event");
            }
        }
    }
    static bool safeCond(EventDef e, World state, Kingdom k) { try { return e.cond(state, k); } catch { return false; } }
    static void fire(World state, Kingdom k, string id, QueuedEvent data, Rng rng)
    {
        if (k == null || !k.alive) return;
        var ev = EVENTS[id];
        state.events.cooldown[k.id + ":" + id] = state.day + Or(ev.cooldown, 360);
        var text = ev.text(state, k, data);
        if (k.isPlayer && !k.autoManage)
        {
            state.pending.Add(new PendingItem { id = state.nextId++, type = "event", @event = id, data = data, day = state.day, text = text, title = ev.title });
            History.notify(state, $"{ev.title}: {text}", "event", "event");
        }
        else
        {
            int i = AiAnswers.eventChoice(state, k, ev, data);
            var r = applyChoice(state, k, id, data, i, rng);
            if (r.ok) { History.activity(state, k.id, $"{ev.title}: chose \"{r.label}\".", text); History.chronicle(state, "event", $"{k.name}: {ev.title.ToLowerInvariant()} — {r.label.ToLowerInvariant()}.", new[] { k.id }, 1); }
        }
    }
}
