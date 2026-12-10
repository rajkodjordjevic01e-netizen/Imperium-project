using System.IO.Compression;

namespace Imperium.Client;

/// <summary>Minimal PNG writer (RGBA8) for headless map snapshots and tests.</summary>
public static class Png
{
    public static byte[] Encode(int w, int h, byte[] rgba)
    {
        using var raw = new MemoryStream();
        using (var z = new ZLibStream(raw, CompressionLevel.Fastest, true))
            for (int y = 0; y < h; y++) { z.WriteByte(0); z.Write(rgba, y * w * 4, w * 4); }
        using var o = new MemoryStream();
        o.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
        var hdr = new byte[13];
        BE(hdr, 0, (uint)w); BE(hdr, 4, (uint)h); hdr[8] = 8; hdr[9] = 6;
        Chunk(o, "IHDR", hdr); Chunk(o, "IDAT", raw.ToArray()); Chunk(o, "IEND", Array.Empty<byte>());
        return o.ToArray();
    }
    static void BE(byte[] b, int i, uint v) { b[i] = (byte)(v >> 24); b[i + 1] = (byte)(v >> 16); b[i + 2] = (byte)(v >> 8); b[i + 3] = (byte)v; }
    static void Chunk(Stream o, string type, byte[] data)
    {
        var len = new byte[4]; BE(len, 0, (uint)data.Length); o.Write(len);
        var t = System.Text.Encoding.ASCII.GetBytes(type); o.Write(t); o.Write(data);
        uint crc = Crc(Crc(0xffffffff, t), data) ^ 0xffffffff;
        var c = new byte[4]; BE(c, 0, crc); o.Write(c);
    }
    static uint[] table;
    static uint Crc(uint c, byte[] d)
    {
        if (table == null) { table = new uint[256]; for (uint n = 0; n < 256; n++) { uint x = n; for (int k = 0; k < 8; k++) x = (x & 1) != 0 ? 0xedb88320 ^ (x >> 1) : x >> 1; table[n] = x; } }
        foreach (var b in d) c = table[(c ^ b) & 0xff] ^ (c >> 8);
        return c;
    }
}
