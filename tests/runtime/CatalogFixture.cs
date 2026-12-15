using System;
using System.IO;
using System.Threading.Tasks;
using System.Text.Json;
using System.Threading;
using SysOne.ProjectOne;

internal static class CatalogFixture
{
    internal static async Task Run()
    {
        var data = """
            {"items":[
              {"kind":"THEME"},
              {"product":"g","name":"Game","kind":"GAME","about":"","runtime":"windows.exe/1","price":0,"revision":1},
              {"product":"s","name":"App","kind":"SOFTWARE","about":"","runtime":"external/web","price":47,"priceUzs":13000,"revision":2},
              {"product":"u","name":"Unknown","kind":"GAME","about":"","runtime":null,"price":999,"revision":3}
            ]}
            """u8.ToArray();
        var items = Catalog.Parse(data, default);
        if (items.Length != 3 || items[0].Compatibility != "Windows EXE" ||
            items[1].Compatibility != "Browser" || items[2].Compatibility != "Compatibility unknown")
            throw new Exception("Unexpected catalog projection");
        if (Catalog.Filter(items, 2, "", 1, 0).Length != 1 ||
            Catalog.Filter(items, 2, "app", 2, 0)[0].PriceUzs != 13000 ||
            Catalog.Filter(items, 2, "", 0, 2)[0].ProductId != "s" ||
            Catalog.Filter(items, 2, "", 0, 1)[2].ProductId != "u" ||
            Catalog.Filter(items, 0, "", 1, 0).Length != 2 ||
            items[2].Access != "Product Key") throw new Exception("Invalid Store sorting or key access");
        try
        {
            Catalog.Parse("""{"items":[{"kind":"GAME"}]}"""u8.ToArray(), default);
            throw new Exception("Malformed product accepted");
        }
        catch (JsonException) { }
        try
        {
            Catalog.Parse(data, new CancellationToken(true));
            throw new Exception("Cancellation ignored");
        }
        catch (OperationCanceledException) { }

        const string validArt = "https://raw.githubusercontent.com/sysoneoff/game/0123456789abcdef0123456789abcdef01234567/art/cover.png";
        if (!Catalog.ValidArtwork(validArt) ||
            Catalog.ValidArtwork(validArt.Replace("raw.githubusercontent.com", "example.test")) ||
            Catalog.ValidArtwork(validArt.Replace("0123456789abcdef0123456789abcdef01234567", "main")) ||
            Catalog.ValidArtwork(validArt.Replace("/art/", "/../")) ||
            Catalog.ValidArtwork(validArt + "?token=secret"))
            throw new Exception("Artwork URL boundary failed");
        var mediaData = JsonSerializer.SerializeToUtf8Bytes(new
        {
            items = new[] { new { product = "media", name = "Media", kind = "GAME", about = "",
                media_json = JsonSerializer.Serialize(new { cover = validArt, wallpaper = "https://example.test/private.png" }) } }
        });
        var projected = Catalog.Parse(mediaData, default)[0];
        if (projected.CoverUrl != validArt || projected.WallpaperUrl != null)
            throw new Exception("Catalog artwork validation failed");

        var rail = HomeRailTile.Build(items, "");
        if (rail.Length != items.Length + 3 || rail[0].Key != "system:store" ||
            rail[1].Key != "system:help" || rail[2].Key != "system:library" ||
            rail[0].Product != null || rail[1].Product != null || rail[2].Product != null ||
            HomeRailTile.Build(items, "App").Length != 4 ||
            HomeRailTile.Build(Array.Empty<Product>(), "missing").Length != 3 ||
            HomeRailTile.Build(items, "", 120)[0].Size != 120)
            throw new Exception("Unified Home rail contract failed");
        var root = Directory.CreateTempSubdirectory("sysone-catalog-");
        try
        {
            var cache = new CatalogCache(root.FullName);
            await cache.SaveAsync(items, default);
            await cache.SaveAsync(new[] { items[0] with { CoverUrl = validArt, WallpaperUrl = validArt }, items[1], items[2] }, default);
            var saved = await cache.ReadAsync(default);
            if (saved?.Items.Length != 3 || saved.Items[0] != items[0]) throw new Exception("Offline projection lost");
            var path = Directory.GetFiles(root.FullName)[0];
            if ((await File.ReadAllTextAsync(path)).Contains(validArt, StringComparison.Ordinal))
                throw new Exception("Artwork URL persisted in the offline catalog");
            await File.WriteAllTextAsync(path, JsonSerializer.Serialize(
                new CatalogSnapshot(DateTimeOffset.UtcNow.AddDays(-8), items)));
            if (await cache.ReadAsync(default) != null) throw new Exception("Expired snapshot accepted");
            await File.WriteAllTextAsync(path, "{");
            if (await cache.ReadAsync(default) != null) throw new Exception("Corrupt snapshot accepted");
        }
        finally { root.Delete(true); }
    }
}
