namespace Imperium.Sim;

/// <summary>exchequer.js ledger(): the context for one month's sums.</summary>
public sealed class Ledger
{
    public double H, r, A, GA, inc, up, gp, greed, prestige, honour, piety, legit;
    public NumMap knobs;
    public Func<Province, double> revoltLoss;
}

/// <summary>model.js whatIf() result.</summary>
public sealed class WhatIfRes
{
    public ProvinceStats e; public double happy, yield, growth, unrestRate; public int band;
    public WhatIfRes WithBand(int b) { var c = (WhatIfRes)MemberwiseClone(); c.band = b; return c; }
}
public sealed class HomeFrontRow { public int pid; public double happy, P; public bool occupied; }
public sealed class HomeFrontRes { public List<HomeFrontRow> provinces; public double worst; public Province worstP; public double stability, lostYield; }

/// <summary>security.js dangerOf(): the realm's danger as a function of extra defensive power.</summary>
public sealed class Danger
{
    public sealed class Row { public int t; public double bloc, hz, loss; }
    public List<Row> rows = new(); public double mine;
    public double this[double extra] => Eval(extra);
    public double Eval(double extra = 0, int? without = null, Dictionary<int, double> hzMult = null)
    {
        double s = 0;
        foreach (var r in rows)
        {
            if (without != null && r.t == without) continue;
            double m = hzMult != null && hzMult.TryGetValue(r.t, out var x) ? x : 1;
            s += r.hz * m * Ai.odds(r.bloc / Math.Max(1, mine + extra)) * r.loss;
        }
        return s;
    }
}

/// <summary>An option the Exchequer weighs (exchequer.js and the option builders).</summary>
public sealed class AiOption
{
    public string id, label, area; public double worth, cost, gold; public bool lever; public bool? quiet;
    public Func<double, ActR> act;
    public bool priority; public double ratio;
}
/// <summary>What an option's act returns: success, and the gold really spent when it differs from the option's price.</summary>
public readonly record struct ActR(bool ok, double? spent = null)
{
    public static implicit operator ActR(Res r) => new(r != null && r.ok);
    public static implicit operator ActR(bool ok) => new(ok);
}

/// <summary>strategy.js warValue() result.</summary>
public sealed class WarVal
{
    public int t; public double value; public bool forge; public double p, R, gains, costs, lose;
    public double campaign, casualties, home, standing;
    public double months; public string cb; public bool holy; public List<int> provinces; public bool guard; public double worst, ex;
    public WarVal Copy() => (WarVal)MemberwiseClone();
}
