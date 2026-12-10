using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>1.4.7 i18n DOM layer: every Control text Godot shows goes through TranslationServer, and these two
/// translations answer from the Imperium dictionary (Imperium.Client.I18n). Switching the locale re-translates every
/// label, button and tip in place.</summary>
public partial class ImperiumTranslation : Translation
{
    public ImperiumTranslation() { }
    public ImperiumTranslation(string locale) { Locale = locale; }
    public override StringName _GetMessage(StringName srcMessage, StringName context)
    {
        string s = srcMessage; if (string.IsNullOrEmpty(s)) return srcMessage;
        var t = I18n.T(s);
        return ReferenceEquals(t, s) || t == s ? srcMessage : new StringName(t);
    }
}

public static class Lang
{
    static bool installed;
    /// <summary>Apply a language (en, sr-Cyrl, sr-Latn).</summary>
    public static void Set(string id)
    {
        if (!installed) { installed = true; TranslationServer.AddTranslation(new ImperiumTranslation("sr_Cyrl")); TranslationServer.AddTranslation(new ImperiumTranslation("sr_Latn")); }
        I18n.Lang = id ?? "en";
        TranslationServer.SetLocale(I18n.Lang == "en" ? "en" : I18n.Lang == "sr-Latn" ? "sr_Latn" : "sr_Cyrl");
    }
}
