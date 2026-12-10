namespace Imperium.Core;

/// <summary>
/// Marks code that only looks at the world (screens, map marks, tooltips). Some 1.4.7 getters fill in missing values
/// lazily (e.g. a province's nobles on first read); when a screen is the first reader that would happen on a
/// different day than in a run without screens and change the game. Getters with such side effects check On and
/// compute the value without storing it. Per thread; nests.
/// </summary>
public static class ReadScope
{
    [ThreadStatic] static int depth;
    public static bool On => depth > 0;
    public static Scope Enter() { depth++; return default; }
    public readonly struct Scope : IDisposable { public void Dispose() => depth--; }
}
