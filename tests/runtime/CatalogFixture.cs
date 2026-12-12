using System;
using System.Text.Json;
using System.Threading;
using SysOne.ProjectOne;

internal static class CatalogFixture
{
    internal static void Run()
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
    }
}
