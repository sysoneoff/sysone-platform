using System;
using System.Net.Http;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

internal sealed record Product(string ProductId, string Name, string Kind, string About, string Compatibility,
    int Revision = 0, bool? Free = null, long? PriceUzs = null, string? CoverUrl = null, string? WallpaperUrl = null, ProductMedia? Media = null)
{
    public string Access => Free switch
    {
        true => "Free",
        false when PriceUzs is > 0 => $"{PriceUzs:N0} UZS · Product Key",
        false => "Product Key",
        _ => "Access unknown"
    };
    public string? ForegroundUrl => Media?.ForegroundUrl;
    public override string ToString() => Name;
}

internal sealed record ProductMedia(string[] Screenshots, string[] Minimum, string[] Recommended, bool TrailerPublished, string? ForegroundUrl = null);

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

    // Same immutable, public GitHub media contract used by product-media.mjs.
    internal static bool ValidArtwork(string? url) => ValidMediaUrl(url, false);

    private static bool ValidMediaUrl(string? url, bool video)
    {
        if (url == null || url.Length > 512) return false;
        var match = System.Text.RegularExpressions.Regex.Match(url,
            @"\Ahttps://raw\.githubusercontent\.com/[A-Za-z0-9][A-Za-z0-9-]{0,38}/([A-Za-z0-9_][A-Za-z0-9_.-]{0,99})/[a-f0-9]{40}/(.+)\z");
        if (!match.Success || match.Groups[1].Value.EndsWith('.')) return false;
        var path = match.Groups[2].Value;
        return path.Split('/').All(part => System.Text.RegularExpressions.Regex.IsMatch(part,
            @"\A[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}\z") && !part.EndsWith('.')) &&
            System.Text.RegularExpressions.Regex.IsMatch(path, video ? @"\.(mp4|webm)\z" : @"\.(png|jpe?g|webp)\z",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    }

    private static (string? Cover, string? Wallpaper, ProductMedia? Media) Artwork(JsonElement item)
    {
        static (string?, string?, ProductMedia?) Project(JsonElement media)
        {
            if (media.ValueKind != JsonValueKind.Object) return (null, null, null);
            string? Read(string key) => media.TryGetProperty(key, out var v) &&
                v.ValueKind == JsonValueKind.String && ValidArtwork(v.GetString()) ? v.GetString() : null;
            string[] Requirements(string key)
            {
                if (!media.TryGetProperty(key, out var group) || group.ValueKind != JsonValueKind.Object)
                    return Array.Empty<string>();
                var lines = new System.Collections.Generic.List<string>();
                foreach (var field in new[] { "os", "cpu", "gpu", "ram", "disk", "notes" })
                {
                    if (!group.TryGetProperty(field, out var value)) continue;
                    if (value.ValueKind != JsonValueKind.String || value.GetString() is not string raw ||
                        raw.Length > 240 || raw.Any(char.IsControl)) return Array.Empty<string>();
                    if (raw.Trim().Length > 0)
                        lines.Add(field.ToUpperInvariant() + " · " + raw.Trim());
                }
                return lines.ToArray();
            }
            var screenshots = Array.Empty<string>();
            if (media.TryGetProperty("screenshots", out var shots) && shots.ValueKind == JsonValueKind.Array &&
                shots.GetArrayLength() <= 8)
            {
                var values = shots.EnumerateArray().Select(v => v.ValueKind == JsonValueKind.String ? v.GetString() : null).ToArray();
                if (values.All(ValidArtwork) && values.Distinct(StringComparer.Ordinal).Count() == values.Length)
                    screenshots = values.Select(v => v!).ToArray();
            }
            var trailer = media.TryGetProperty("trailer", out var clip) && clip.ValueKind == JsonValueKind.String &&
                ValidMediaUrl(clip.GetString(), true);
            return (Read("cover") ?? Read("icon"), Read("wallpaper") ?? Read("banner"),
                new ProductMedia(screenshots, Requirements("minimum"), Requirements("recommended"), trailer,
                    Read("foreground") is string front && (front.EndsWith(".png", StringComparison.OrdinalIgnoreCase) || front.EndsWith(".webp", StringComparison.OrdinalIgnoreCase)) ? front : null));
        }
        try
        {
            if (item.TryGetProperty("media_json", out var json) && json.ValueKind == JsonValueKind.String)
            {
                var value = json.GetString();
                if (value == null || value.Length > 16384) return (null, null, null);
                using var parsed = JsonDocument.Parse(value);
                return Project(parsed.RootElement);
            }
            return item.TryGetProperty("media", out var media) ? Project(media) : (null, null, null);
        }
        catch (JsonException) { return (null, null, null); }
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
            var art = Artwork(item);
            result.Add(new(id, name, kind, about, compatibility,
                revision is > 0 and <= int.MaxValue ? (int)revision.Value : 0,
                legacy is >= 0 ? legacy == 0 : null,
                legacy > 0 && amount is > 0 and <= 1000000000 ? amount : null, art.Cover, art.Wallpaper, art.Media));
        }
        return result.ToArray();
    }
}
