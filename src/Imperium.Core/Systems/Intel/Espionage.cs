namespace Imperium.Sim;

/// <summary>intel/espionage.js: spy pool, missions, intelligence reports.</summary>
public static partial class Espionage
{
    public sealed class Mission { public string name; public object days; public double @base; public double spies; public string desc; }
    public const double SPY_COST_GOLD = 120;
    static OMap<Mission> _missions;
    public static OMap<Mission> MISSIONS
    {
        get
        {
            if (_missions != null) return _missions;
            var m = new OMap<Mission>
            {
                ["scout_military"] = new Mission { name = "Scout armies", days = 8.0, @base = 0.8, spies = 1, desc = "Estimate the target's armies, garrisons and fortresses." },
                ["scout_economy"] = new Mission { name = "Scout economy", days = 8.0, @base = 0.85, spies = 1, desc = "Estimate treasury, production and population." },
                ["scout_tech"] = new Mission { name = "Scout technology", days = 12.0, @base = 0.7, spies = 1, desc = "Learn the target's technology levels." },
                ["scout_court"] = new Mission { name = "Scout court", days = 10.0, @base = 0.75, spies = 1, desc = "Learn about the ruler, heirs, loyalty and stability." },
                ["sabotage"] = new Mission { name = "Sabotage", days = 15.0, @base = 0.45, spies = 2, desc = "Destroy a construction in progress or damage a building." },
                ["incite"] = new Mission { name = "Incite unrest", days = 20.0, @base = 0.45, spies = 2, desc = "Stir up unrest in the target's least happy province." },
                ["steal_tech"] = new Mission { name = "Steal technology", days = 25.0, @base = 0.35, spies = 3, desc = "Copy research progress the target is ahead in." },
                ["assassinate"] = new Mission { name = "Assassinate heir", days = 30.0, @base = 0.2, spies = 4, desc = "Murder the target's heir. Discovery is a cause for war." },
            };
            foreach (var kv in Networks.NET_MISSIONS) m[kv.Key] = new Mission { name = kv.Value.name, days = kv.Value.days, @base = kv.Value.@base, spies = kv.Value.spies, desc = kv.Value.desc };
            return _missions = m;
        }
    }
    static double missionDays(Mission m, double seed)
    {
        if (m.days is List<double> d) return d[0] + (seed % (d[1] - d[0] + 1));
        return Convert.ToDouble(m.days);
    }
    public static double spyCapacity(World state, Kingdom k) => 3 + Economy.lvl(state.provinces[k.capital], "spy_guild") * 4;
    public static (double att, double def) spyLevels(World state, Kingdom k) => (Or(k.mods.Get("spyAtt", 0), 0), Or(k.mods.Get("spyDef", 0), 0) + Economy.lvl(state.provinces[k.capital], "spy_guild") + Math.Min(3, k.spies * 0.25));
    public static Res recruitSpy(World state, Kingdom k)
    {
        if (Spies.on(state)) return Spies.recruit(state, k);
        if (k.spies + Networks.agentsAssigned(k) + k.spyMissions.Sum(m => m.spies) >= spyCapacity(state, k)) return Res.No($"Spy capacity reached ({Str(spyCapacity(state, k))}). Build a Spy Guild.");
        if (k.res["gold"] < SPY_COST_GOLD) return Res.No($"Requires {Str(SPY_COST_GOLD)} gold.");
        k.res["gold"] -= SPY_COST_GOLD; k.spies++; return Res.Ok();
    }
    public static double successChance(World state, Kingdom k, int target, string type, double spies)
    {
        if (Spies.on(state)) return Spies.odds(state, k, target, type, spies).chance;
        var T = state.kingdoms[target]; var m = MISSIONS[type];
        double a = spyLevels(state, k).att, d = spyLevels(state, T).def;
        double bonus = Networks.isNetMission(type) ? Networks.netChanceBonus(state, k, target, type) : Networks.spymasterBonus(state, k);
        return Clamp(m.@base * (1 + 0.08 * (a - d)) * (1 + 0.1 * (spies - m.spies)) + bonus, 0.03, 0.95);
    }
    public sealed class SendRes : Res { public SpyMission mission; }
    public static Res sendMission(World state, Kingdom k, int target, string type, double spies, string dir = null)
    {
        var m = type != null ? MISSIONS[type] : null; if (m == null) return Res.No("Unknown mission.");
        spies = Math.Max(m.spies, ToInt32(spies));
        if (target == k.id || state.K(target)?.alive != true) return Res.No("Invalid target.");
        if (k.spies < spies) return Res.No($"Needs {Str(spies)} available spies (you have {Str(k.spies)}).");
        bool v4 = Spies.on(state);
        if (v4) { var c = Spies.canMission(state, k, target, type); if (!c.ok) return c; }
        else if (type == "separatism") return Res.No("Unknown mission.");
        if (Networks.isNetMission(type)) { var c = Networks.canNetMission(state, k, target, type); if (!c.ok) return c; }
        double chance = successChance(state, k, target, type, spies);
        if (Networks.isNetMission(type)) Networks.payNetMission(state, k, target, type);
        else if (v4) Networks.spendNet(k, target, Spies.netUse(type).cost);
        if (!v4) k.spies -= spies;
        var mission = new SpyMission { id = state.nextId++, owner = k.id, target = target, type = type, spies = spies };
        mission.done = state.day + missionDays(m, (double)state.nextId * 7919); mission.chance = chance; mission.dir = dir;
        if (v4) { mission.spyIds = Spies.take(state, k, mission, spies); mission.pid = Spies.targetPid(state, state.kingdoms[target], type); }
        k.spyMissions.Add(mission);
        Usage.aiUse(state, k, type == "scout_military" ? "scout" : type);
        return new SendRes { ok = true, mission = mission };
    }
    public static OMap<IntelRec> intelOf(World state, int obs, int target)
    {
        if (ReadScope.On) return state.intel?[obs]?[target];
        state.intel ??= new();
        var o = state.intel[obs]; if (o == null) state.intel[obs] = o = new IdMap<OMap<IntelRec>>();
        return o[target];
    }
    static void record(World state, int obs, int target, string kind, IntelData data, double accuracy)
    {
        state.intel ??= new();
        var o = state.intel[obs]; if (o == null) state.intel[obs] = o = new IdMap<OMap<IntelRec>>();
        var rec = o[target]; if (rec == null) o[target] = rec = new OMap<IntelRec>();
        rec[kind] = new IntelRec { day = state.day, data = data, accuracy = accuracy };
    }
    static double fuzz(double v, double acc, Rng rng) => Round(v * (1 + (rng.Next() - 0.5) * 2 * (1 - acc)));
    static IntelData observe(World state, Kingdom T, string kind, double acc, Rng rng)
    {
        if (kind == "scout_military")
        {
            double soldiers = 0; var units = new NumMap();
            foreach (var a in state.armies.ValuesFast()) if (a.owner == T.id) foreach (var t in a.units) { soldiers += t.Value; units[t.Key] = units[t.Key] + t.Value; }
            foreach (var t in units.Keys()) units[t] = fuzz(units[t], acc, rng);
            var forts = T.provinces.Select(pid => new FortIntel { pid = pid, level = Economy.lvl(state.provinces[pid], "fortress"), garrison = fuzz(state.provinces[pid].garrison.Sum(), acc, rng) }).ToList();
            double armies = 0; foreach (var a in state.armies.ValuesFast()) if (a.owner == T.id) armies++;
            return new IntelData { soldiers = fuzz(soldiers, acc, rng), units = units, forts = forts, armies = armies };
        }
        if (kind == "scout_economy") return new IntelData { gold = fuzz(T.res["gold"], acc, rng), food = fuzz(T.res["food"], acc, rng), income = fuzz(T.lastNet?.Get("gold", 0) ?? 0, acc, rng), pop = fuzz(T.stats.pop, acc, rng), foodNet = fuzz(T.lastNet?.Get("food", 0) ?? 0, acc, rng) };
        if (kind == "scout_tech") { var techs = new NumMap(); foreach (var t in T.techs) if (rng.Chance(0.5 + acc / 2)) techs[t.Key] = t.Value; return new IntelData { techs = techs, researching = T.research.civil?.id }; }
        if (kind == "scout_court")
        {
            var r = state.chars[T.rulerId];
            return new IntelData { ruler = r?.name, traits = r?.traits?.ToList(), stability = fuzz(T.stability, acc, rng), legitimacy = fuzz(T.legitimacy, acc, rng), warExhaustion = fuzz(T.warExhaustion, acc, rng), personality = acc > 0.7 ? T.personality : null };
        }
        return new IntelData();
    }
    static string replaceFirst(string s, string a, string b) { int i = s.IndexOf(a, StringComparison.Ordinal); return i < 0 ? s : s.Substring(0, i) + b + s.Substring(i + a.Length); }
    public static void espionageTick(World state, Rng rng)
    {
        foreach (var k in state.kingdoms)
        {
            if (!k.alive || k.spyMissions.Count == 0) continue;
            foreach (var m in k.spyMissions.ToList())
            {
                if (state.day < m.done) continue;
                k.spyMissions = k.spyMissions.Where(x => x != m).ToList();
                var T = state.kingdoms[m.target];
                bool v4 = Spies.on(state);
                if (!T.alive) { if (v4) Spies.finish(state, k, m, false, 0, rng); else k.spies += m.spies; continue; }
                bool success = rng.Chance(m.chance);
                bool detected = rng.Chance(success ? 0.08 : 0.5);
                double acc = Clamp(0.6 + 0.05 * (spyLevels(state, k).att - spyLevels(state, T).def) + Or(k.mods.Get("intelAccuracy", 0), 0), 0.3, 0.98);
                string text = "";
                double teamSkill = v4 ? Math.Max(1, Spies.roster(state, k).Where(x => x.mission == m.id).Select(x => x.skill).DefaultIfEmpty(1).Max()) : 1;
                if (success)
                {
                    if (v4) Spies.finish(state, k, m, true, 0, rng); else k.spies += m.spies;
                    if (m.type.StartsWith("scout"))
                    {
                        record(state, k.id, T.id, m.type, observe(state, T, m.type, acc, rng), acc);
                        k.knownKingdoms[T.id] = true;
                        text = $"Our spies returned from {T.name} with a report ({MISSIONS[m.type].name}).";
                    }
                    else if (m.type == "sabotage")
                    {
                        int fpid = T.provinces.FirstOrDefault(pid => state.provinces[pid].queue.Count > 0, -1);
                        var p = state.provinces[fpid >= 0 ? fpid : T.capital];
                        var roads = v4 && rng.Chance(0.3) ? T.provinces.Select(pid => state.provinces[pid]).Where(q => q.buildings["roads"] > 0).OrderByDescending(q => q.buildings["roads"]).ThenBy(q => q.id).FirstOrDefault() : null;
                        if (roads != null) { roads.buildings["roads"] -= 1; T.modsDirty = true; text = $"Saboteurs wrecked the roads of {roads.name} ({T.name})."; }
                        else if (p.queue.Count > 0) { p.queue.RemoveAt(0); text = $"Saboteurs destroyed a construction site in {p.name} ({T.name})."; }
                        else
                        {
                            var bs = p.buildings.Keys().Where(b => p.buildings[b] > 1).ToList();
                            if (bs.Count > 0) { var b = rng.Pick(bs); p.buildings[b] -= 1; text = $"Saboteurs damaged the {replaceFirst(b, "_", " ")} in {p.name} ({T.name})."; }
                        }
                    }
                    else if (m.type == "incite")
                    {
                        var p = T.provinces.Select(pid => state.provinces[pid]).OrderBy(x => x.happiness).First();
                        p.unrest = Math.Min(150, p.unrest + 35); p.happiness = Math.Max(0, p.happiness - 12); text = $"Agitators stirred unrest in {p.name} ({T.name}).";
                        if (v4 && rng.Chance(0.5)) { var hs = Houses.housesOf(state, T); if (hs.Count >= 2) { var ha = rng.Pick(hs); var hb = rng.Pick(hs.Where(x => x != ha).ToList()); PrivateWars.addGrudge(state, ha, hb, 20); text += $" They also turned {ha.name} against {hb.name}."; } }
                    }
                    else if (m.type == "steal_tech")
                    {
                        var ahead = T.techs.Keys().Where(t => Or(T.techs[t], 0) > Or(k.techs[t], 0)).ToList();
                        if (ahead.Count > 0) { var t = rng.Pick(ahead); k.techs[t] = k.techs[t] + 1; text = $"Our spies stole the secrets of {TECHS[t].name} from {T.name}."; }
                        else text = $"{T.name} has no secrets worth stealing.";
                    }
                    else if (m.type == "assassinate")
                    {
                        var ruler = state.chars[T.rulerId];
                        var heir = ruler?.children.Select(id => state.chars[id]).FirstOrDefault(c => c != null && c.alive && c.kingdomId == T.id);
                        if (heir != null)
                        {
                            Lifecycle.killChar(state, heir, "assassination", rng);
                            text = $"Our agents assassinated {heir.name}, heir of {T.name}.";
                            History.chronicle(state, "assassination", $"{heir.name}, heir of {T.name}, was found murdered.", new[] { T.id }, 3);
                        }
                        else text = $"{T.name} has no heir to strike at.";
                    }
                    else if (Networks.isNetMission(m.type)) text = Networks.applyNetMission(state, k, T, m, rng);
                }
                else
                {
                    double lost = Math.Ceiling(m.spies * (detected ? 0.6 : 0.2));
                    if (v4) Spies.finish(state, k, m, false, lost, rng); else k.spies += m.spies - lost;
                    text = $"Our {MISSIONS[m.type].name.ToLowerInvariant()} mission in {T.name} failed; {Str(lost)} spies lost.";
                }
                if (detected)
                {
                    if (Networks.isNetMission(m.type)) Networks.exposeNetMission(state, k, T, m, rng);
                    Relations.remember(state, T.id, k.id, m.type == "assassinate" ? "assassination" : "spy_caught");
                    if (T.isPlayer) History.notify(state, $"Counter-espionage caught spies from {k.name} attempting: {MISSIONS[m.type].name}.", "warning", "spy");
                    if (k.isPlayer) text += " They were identified as ours!";
                    if (v4) { var fine = Spies.caught(state, k, T, m.type, teamSkill, Spies.GRAVE.Contains(m.type)); if (k.isPlayer) text += fine; }
                    if (!success && m.type.StartsWith("scout") && rng.Chance(0.4))
                    {
                        record(state, k.id, T.id, m.type, observe(state, T, m.type, 0.25, rng), 0.25);
                        text += " The report they sent before capture may be planted.";
                    }
                }
                if (k.isPlayer) History.notify(state, text, success ? "info" : "warning", "spy");
                else if (text != "") History.activity(state, k.id, text.StartsWith("Our ") ? "Its " + text.Substring(4) : text, "Espionage");
            }
        }
    }
}
