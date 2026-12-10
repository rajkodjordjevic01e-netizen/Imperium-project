using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Imperium.Core;

namespace Imperium.Sim;

/// <summary>A loosely typed JS object (rare, untyped corners of the state). Values are JsonNode.</summary>
public sealed class JsObj : Dictionary<string, JsonNode> { }

/// <summary>JSON options matching the 1.4.7 save body: field names as in JS, numbers as JS numbers.</summary>
public static class StateJson
{
    public static readonly JsonSerializerOptions Options = Make();
    static JsonSerializerOptions Make()
    {
        var o = new JsonSerializerOptions
        {
            IncludeFields = true,
            NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals,
            DefaultIgnoreCondition = JsonIgnoreCondition.Never,
            MaxDepth = 256,
        };
        o.Converters.Add(new NumMapConverter());
        o.Converters.Add(new IdMapConverterFactory());
        o.Converters.Add(new OMapConverterFactory());
        o.Converters.Add(new LenientDoubleConverter());
        o.Converters.Add(new LenientNullableDoubleConverter());
        o.Converters.Add(new LenientIntConverter());
        o.Converters.Add(new LenientNullableIntConverter());
        o.Converters.Add(new LenientBoolConverter());
        o.Converters.Add(new LenientUIntConverter());
        return o;
    }
}

sealed class NumMapConverter : JsonConverter<NumMap>
{
    public override NumMap Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o)
    {
        if (r.TokenType == JsonTokenType.Null) return null;
        var m = new NumMap();
        if (r.TokenType != JsonTokenType.StartObject) throw new JsonException("NumMap expects an object");
        while (r.Read() && r.TokenType != JsonTokenType.EndObject)
        {
            string k = r.GetString(); r.Read();
            m[k] = r.TokenType == JsonTokenType.Null ? double.NaN : r.TokenType == JsonTokenType.True ? 1 : r.TokenType == JsonTokenType.False ? 0 : r.GetDouble();
        }
        return m;
    }
    public override void Write(Utf8JsonWriter w, NumMap v, JsonSerializerOptions o)
    {
        w.WriteStartObject();
        foreach (var kv in v) { w.WritePropertyName(kv.Key); WriteNum(w, kv.Value); }
        w.WriteEndObject();
    }
    internal static void WriteNum(Utf8JsonWriter w, double d) { if (double.IsNaN(d) || double.IsInfinity(d)) w.WriteNullValue(); else w.WriteNumberValue(d); }
}

sealed class IdMapConverterFactory : JsonConverterFactory
{
    public override bool CanConvert(Type t) => t.IsGenericType && t.GetGenericTypeDefinition() == typeof(IdMap<>);
    public override JsonConverter CreateConverter(Type t, JsonSerializerOptions o) => (JsonConverter)Activator.CreateInstance(typeof(IdMapConverter<>).MakeGenericType(t.GetGenericArguments()[0]));
}
sealed class IdMapConverter<T> : JsonConverter<IdMap<T>>
{
    public override IdMap<T> Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o)
    {
        if (r.TokenType == JsonTokenType.Null) return null;
        var m = new IdMap<T>();
        while (r.Read() && r.TokenType != JsonTokenType.EndObject)
        {
            int k = int.Parse(r.GetString()); r.Read();
            m[k] = JsonSerializer.Deserialize<T>(ref r, o);
        }
        return m;
    }
    public override void Write(Utf8JsonWriter w, IdMap<T> v, JsonSerializerOptions o)
    {
        w.WriteStartObject();
        foreach (var kv in v) { w.WritePropertyName(kv.Key.ToString()); JsonSerializer.Serialize(w, kv.Value, o); }
        w.WriteEndObject();
    }
}
sealed class OMapConverterFactory : JsonConverterFactory
{
    public override bool CanConvert(Type t) => t.IsGenericType && t.GetGenericTypeDefinition() == typeof(OMap<>);
    public override JsonConverter CreateConverter(Type t, JsonSerializerOptions o) => (JsonConverter)Activator.CreateInstance(typeof(OMapConverter<>).MakeGenericType(t.GetGenericArguments()[0]));
}
sealed class OMapConverter<T> : JsonConverter<OMap<T>>
{
    public override OMap<T> Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o)
    {
        if (r.TokenType == JsonTokenType.Null) return null;
        var m = new OMap<T>();
        while (r.Read() && r.TokenType != JsonTokenType.EndObject)
        {
            string k = r.GetString(); r.Read();
            m[k] = JsonSerializer.Deserialize<T>(ref r, o);
        }
        return m;
    }
    public override void Write(Utf8JsonWriter w, OMap<T> v, JsonSerializerOptions o)
    {
        w.WriteStartObject();
        foreach (var kv in v) { w.WritePropertyName(kv.Key); JsonSerializer.Serialize(w, kv.Value, o); }
        w.WriteEndObject();
    }
}
/// <summary>JS numbers may be null (NaN/Infinity serialise as null in JSON.stringify).</summary>
sealed class LenientDoubleConverter : JsonConverter<double>
{
    public override double Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o) => r.TokenType switch
    {
        JsonTokenType.Null => double.NaN,
        JsonTokenType.True => 1,
        JsonTokenType.False => 0,
        JsonTokenType.String => double.TryParse(r.GetString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var d) ? d : double.NaN,
        _ => r.GetDouble(),
    };
    public override void Write(Utf8JsonWriter w, double v, JsonSerializerOptions o) => NumMapConverter.WriteNum(w, v);
}
sealed class LenientNullableDoubleConverter : JsonConverter<double?>
{
    public override bool HandleNull => true;
    public override double? Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o) => r.TokenType == JsonTokenType.Null ? null : r.TokenType == JsonTokenType.True ? 1 : r.TokenType == JsonTokenType.False ? 0 : r.GetDouble();
    public override void Write(Utf8JsonWriter w, double? v, JsonSerializerOptions o) { if (v == null) w.WriteNullValue(); else NumMapConverter.WriteNum(w, v.Value); }
}
sealed class LenientIntConverter : JsonConverter<int>
{
    public override int Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o)
    {
        if (r.TokenType == JsonTokenType.Null) return -2147483648; // JS null in an id slot that was not expected to be null
        if (r.TokenType == JsonTokenType.String) return int.Parse(r.GetString());
        double d = r.GetDouble(); return (int)d;
    }
    public override void Write(Utf8JsonWriter w, int v, JsonSerializerOptions o) { if (v == int.MinValue) w.WriteNullValue(); else w.WriteNumberValue(v); }
}
sealed class LenientNullableIntConverter : JsonConverter<int?>
{
    public override bool HandleNull => true;
    public override int? Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o) => r.TokenType == JsonTokenType.Null ? null : r.TokenType == JsonTokenType.String ? int.Parse(r.GetString()) : (int)r.GetDouble();
    public override void Write(Utf8JsonWriter w, int? v, JsonSerializerOptions o) { if (v == null) w.WriteNullValue(); else w.WriteNumberValue(v.Value); }
}
sealed class LenientUIntConverter : JsonConverter<uint>
{
    public override uint Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o) => r.TokenType == JsonTokenType.Null ? 0u : (uint)r.GetDouble();
    public override void Write(Utf8JsonWriter w, uint v, JsonSerializerOptions o) => w.WriteNumberValue(v);
}
sealed class LenientBoolConverter : JsonConverter<bool>
{
    public override bool Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o) => r.TokenType switch
    {
        JsonTokenType.True => true,
        JsonTokenType.False => false,
        JsonTokenType.Null => false,
        JsonTokenType.Number => r.GetDouble() != 0,
        JsonTokenType.String => r.GetString().Length > 0,
        _ => throw new JsonException("bool expected"),
    };
    public override void Write(Utf8JsonWriter w, bool v, JsonSerializerOptions o) => w.WriteBooleanValue(v);
}
