using System;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

internal sealed record Product(string ProductId, string Name, string Kind, string About, string Compatibility)
{
    public override string ToString() => Name;
}

internal sealed class Catalog(HttpClient client)
{
    public async Task<Product[]> LoadAsync(CancellationToken token)
    {
        using var response = await client.GetAsync("catalog", token).ConfigureAwait(false);
        response.EnsureSuccessStatusCode();
        var data = await response.Content.ReadAsByteArrayAsync(token).ConfigureAwait(false);
        return Parse(data, token);
    }

    internal static Product[] Parse(byte[] data, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        using var document = JsonDocument.Parse(data);
        if (document.RootElement.ValueKind != JsonValueKind.Object ||
            !document.RootElement.TryGetProperty("items", out var items) ||
            items.ValueKind != JsonValueKind.Array) throw new JsonException();
        var result = new System.Collections.Generic.List<Product>();
        foreach (var item in items.EnumerateArray())
        {
            token.ThrowIfCancellationRequested();
            string Field(string key) => item.ValueKind == JsonValueKind.Object &&
                item.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
                    ? value.GetString()! : throw new JsonException();
            var kind = Field("kind");
            if (kind is not ("GAME" or "SOFTWARE")) continue;
            var compatibility = item.TryGetProperty("runtime", out var runtime) &&
                runtime.ValueKind == JsonValueKind.String ? runtime.GetString() switch
                {
                    "windows.exe/1" => "Windows EXE",
                    "web/1" or "external/web" => "Browser",
                    "native.canvas/1" => "SysOne Canvas",
                    _ => "Compatibility unknown"
                } : "Compatibility unknown";
            result.Add(new(Field("product"), Field("name"), kind, Field("about"), compatibility));
        }
        return result.ToArray();
    }
}
