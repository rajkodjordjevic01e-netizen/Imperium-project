namespace Imperium.Sim;
/// <summary>Parity debugging switches (env DBGK=kid dumps exchequer options, DBGW=kid:target dumps warValue parts).</summary>
static class AiDbg
{
    public static readonly string K = Environment.GetEnvironmentVariable("DBGK");
    public static readonly bool C = Environment.GetEnvironmentVariable("DBGC") != null;
    public static readonly string D = Environment.GetEnvironmentVariable("DBGD");
    public static readonly bool P = Environment.GetEnvironmentVariable("DBGP") != null;
    public static readonly string A = Environment.GetEnvironmentVariable("DBGA");
    public static readonly string W = Environment.GetEnvironmentVariable("DBGW");
}
