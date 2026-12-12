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
              {"product":"g","name":"Game","kind":"GAME","about":"","runtime":"windows.exe/1"},
              {"product":"s","name":"App","kind":"SOFTWARE","about":"","runtime":"external/web"},
              {"product":"u","name":"Unknown","kind":"GAME","about":"","runtime":null}
            ]}
            """u8.ToArray();
        var items = Catalog.Parse(data, default);
        if (items.Length != 3 || items[0].Compatibility != "Windows EXE" ||
            items[1].Compatibility != "Browser" || items[2].Compatibility != "Compatibility unknown")
            throw new Exception("Unexpected catalog projection");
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

        var root = Directory.CreateTempSubdirectory("sysone-catalog-");
        try
        {
            var cache = new CatalogCache(root.FullName);
            await cache.SaveAsync(items, default);
            var saved = await cache.ReadAsync(default);
            if (saved?.Items.Length != 3 || saved.Items[0] != items[0]) throw new Exception("Offline projection lost");
            var path = Directory.GetFiles(root.FullName)[0];
            await File.WriteAllTextAsync(path, JsonSerializer.Serialize(
                new CatalogSnapshot(DateTimeOffset.UtcNow.AddDays(-8), items)));
            if (await cache.ReadAsync(default) != null) throw new Exception("Expired snapshot accepted");
            await File.WriteAllTextAsync(path, "{");
            if (await cache.ReadAsync(default) != null) throw new Exception("Corrupt snapshot accepted");
        }
        finally { root.Delete(true); }
    }
}
