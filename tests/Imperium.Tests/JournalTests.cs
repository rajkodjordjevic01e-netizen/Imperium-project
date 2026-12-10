using System.Text.Json.Nodes;
using Xunit;

namespace Imperium.Tests;

/// <summary>Run Journal (P8): a short headless campaign writes every journal file, every metric reads without error,
/// and the save/load check passes. (Parity with the 1.4.7 journal was checked separately: identical yearly rows,
/// events, decades and health on seed t1 in parity mode.)</summary>
public class JournalTests
{
    [Fact]
    public void ShortRunWritesACompleteJournal()
    {
        var root = Path.Combine(Path.GetTempPath(), "imp-journal-" + Guid.NewGuid().ToString("N")[..8]);
        try
        {
            Assert.Equal(0, Imperium.Headless.Cli.Run(new[] { "journal", root, "jt", "3", "small", "8", "test" }));
            var dir = Directory.GetDirectories(root).Single();
            foreach (var f in new[] { "params.json", "yearly.jsonl", "decades.json", "events.jsonl", "health.json", "summary.json", "report.md" }) Assert.True(File.Exists(Path.Combine(dir, f)), f);
            var health = JsonNode.Parse(File.ReadAllText(Path.Combine(dir, "health.json")))!;
            Assert.Empty(health["metricErrors"]!.AsObject());
            Assert.Equal("green", (string?)health["health"]!["determinism"]!["worst"]);
            Assert.Equal(3, File.ReadAllLines(Path.Combine(dir, "yearly.jsonl")).Count(l => l.Length > 0));
            Assert.Contains("**Verdict:", File.ReadAllText(Path.Combine(dir, "report.md")));
        }
        finally { try { Directory.Delete(root, true); } catch { } }
    }
}
