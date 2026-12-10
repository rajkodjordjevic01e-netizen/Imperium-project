namespace Imperium.Sim;

/// <summary>sim/victory.js: rankings and victory conditions (named VictoryRules: state.victory is type Victory).</summary>
public static partial class VictoryRules
{
    public sealed class Row { public int id; public string name; public double power, income, pop, provinces, tech, prestige, vassals, score; }
    public static List<Row> rankings(World state)
    {
        var rows = state.kingdoms.Where(k => k.alive).Select(k => new Row
        {
            id = k.id, name = k.name, power = Round(Actions.militaryPower(state, k.id)), income = Round(Or(k.stats.prod?["gold"] ?? 0, 0)), pop = Round(Or(k.stats.pop, 0)),
            provinces = k.provinces.Count, tech = k.techs.Sum(), prestige = Round(k.prestige), vassals = Treaties.vassalsOf(state, k.id).Count,
        }).ToList();
        foreach (var r in rows) r.score = Round(r.power / 400 + r.income * 2 + r.pop / 2000 + r.provinces * 10 + r.tech * 3 + r.prestige + r.vassals * 15);
        return rows.OrderByDescending(r => r.score).ToList();
    }
    public static readonly OMap<(string name, string desc)> VICTORIES = new()
    {
        ["military"] = ("Military Supremacy", "Hold at least 30% of the world's military power and be the strongest realm."),
        ["economic"] = ("Economic Dominance", "Earn at least 22% of the world's gold income and hold 20,000 gold."),
        ["diplomatic"] = ("Diplomatic Hegemony", "Lead a bloc (federation members, allies, vassals) of at least 8 realms."),
        ["territorial"] = ("Territorial Empire", "Own at least 33% of all provinces held by any realm."),
        ["dynastic"] = ("Enduring Dynasty", "Keep your dynasty on the throne for 60 years and seat its members on 3 other thrones."),
    };
    public sealed class Prog { public double value, target; public bool ok; public double years, thrones; }
    public static Dictionary<string, Prog> victoryProgress(World state, int kid)
    {
        var o = new Dictionary<string, Prog>();
        var k = state.K(kid); if (k == null || !k.alive) return o;
        var alive = state.kingdoms.Where(x => x.alive).ToList();
        double totalPow = 0, strongest = double.NegativeInfinity; foreach (var x in alive) { double mp = Actions.militaryPower(state, x.id); totalPow += mp; if (mp > strongest) strongest = mp; }
        double myPow = Actions.militaryPower(state, kid);
        double totalInc = alive.Sum(x => Math.Max(0, Or(x.stats.prod?["gold"] ?? 0, 0)));
        double owned = state.provinces.Count(p => p.owner != null);
        var f = Treaties.federationOf(state, kid);
        var bloc = new HashSet<int>(Treaties.alliesOf(state, kid).Concat(Treaties.vassalsOf(state, kid)).Concat(f != null && f.leader == kid ? f.members : new List<int>())); bloc.Remove(kid);
        double dynYears = (state.day - k.dynastySince) / DAYS_PER_YEAR;
        double otherThrones = alive.Count(x => x.id != kid && x.dynasty == k.dynasty);
        double gold = Or(k.stats.prod?["gold"] ?? 0, 0);
        o["military"] = new Prog { value = myPow / Math.Max(1, totalPow), target = 0.3, ok = myPow / totalPow >= 0.3 && myPow >= strongest };
        o["economic"] = new Prog { value = gold / Math.Max(1, totalInc), target = 0.22, ok = gold / Math.Max(1, totalInc) >= 0.22 && k.res["gold"] >= 20000 };
        o["diplomatic"] = new Prog { value = bloc.Count, target = 8, ok = bloc.Count >= 8 };
        o["territorial"] = new Prog { value = k.provinces.Count / Math.Max(1, owned), target = 0.33, ok = k.provinces.Count / owned >= 0.33 };
        o["dynastic"] = new Prog { value = Math.Min(dynYears / 60, 1) * 0.5 + Math.Min(otherThrones / 3, 1) * 0.5, target = 1, ok = dynYears >= 60 && otherThrones >= 3, years = dynYears, thrones = otherThrones };
        return o;
    }
    static bool enabled(Settings s, string v) => v switch { "military" => s.victory.military, "economic" => s.victory.economic, "diplomatic" => s.victory.diplomatic, "territorial" => s.victory.territorial, _ => s.victory.dynastic };
    public static void checkVictory(World state)
    { using var __prof = Imperium.Core.Prof.S("checkVictory");
        var pid = state.playerId; if (pid == null) return;
        var k = state.kingdoms[pid.Value];
        if (k.dynastyName != k.dynasty) { k.dynastyName = k.dynasty; k.dynastySince = state.day; }
        if (!k.alive) { if (state.victory.defeated == null || state.victory.defeated == 0) { state.victory.defeated = state.day; History.notify(state, "Your realm has fallen. You may continue observing the world.", "major"); } return; }
        var prog = victoryProgress(state, pid.Value);
        foreach (var (v, def) in VICTORIES)
        {
            if (!enabled(state.settings, v) || state.victory.achieved.Any(a => a.type == v)) continue;
            if (prog.TryGetValue(v, out var pr) && pr.ok)
            {
                state.victory.achieved.Add(new VictoryAchieved { type = v, day = state.day });
                History.chronicle(state, "victory", $"{k.name} achieved {def.name}!", new[] { pid.Value }, 3);
                History.notify(state, $"Victory: {def.name}! The campaign continues.", "major", "victory");
                state.pending.Add(new PendingItem { id = state.nextId++, type = "victory", victory = v, day = state.day });
            }
        }
    }
}
