using System;
using System.Net.Http;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

internal sealed record Product(string ProductId, string Name, string Kind, string About, string Compatibility,
    int Revision = 0, bool? Free = null, long? PriceUzs = null)
{
    public string Access => Free switch
    {
        true => "Free",
        false when PriceUzs is > 0 => $"{PriceUzs:N0} UZS · Product Key",
        false => "Product Key",
        _ => "Access unknown"
    };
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

    internal static Product[] Filter(Product[] items, int section, string query, int access, int sort)
    {
        var visible = items.Where(p => (section == 2 || p.Kind == (section == 0 ? "GAME" : "SOFTWARE")) &&
            (section != 2 || access == 0 || p.Free == (access == 1)) &&
            p.Name.Contains(query.Trim(), StringComparison.CurrentCultureIgnoreCase));
        if (section == 2 && sort != 0)
        {
            static long? Amount(Product p) => p.Free == true ? 0 : p.PriceUzs;
            visible = visible.OrderBy(p => Amount(p) == null)
                .ThenBy(p => sort == 1 ? Amount(p) : -Amount(p))
                .ThenBy(p => p.Name, StringComparer.CurrentCultureIgnoreCase);
        }
        return visible.ToArray();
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
            long? Integer(string key) => item.TryGetProperty(key, out var number) &&
                number.ValueKind == JsonValueKind.Number && number.TryGetInt64(out var value) ? value : null;
            var revision = Integer("revision");
            var legacy = Integer("price");
            var amount = Integer("priceUzs");
            var about = Field("about");
            var id = Field("product");
            var name = Field("name");
            if (id.Length is < 1 or > 96 || name.Length is < 1 or > 120 || about.Length > 4000) throw new JsonException();
            result.Add(new(id, name, kind, about, compatibility,
                revision is > 0 and <= int.MaxValue ? (int)revision.Value : 0,
                legacy is >= 0 ? legacy == 0 : null,
                legacy > 0 && amount is > 0 and <= 1000000000 ? amount : null));
        }
        return result.ToArray();
    }
}
