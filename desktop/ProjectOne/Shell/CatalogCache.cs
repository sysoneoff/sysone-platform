#nullable enable
using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

// Display-only projection. Never persist the response body, URLs, sessions or entitlements.
internal sealed record CatalogSnapshot(DateTimeOffset SavedUtc, Product[] Items);

internal sealed class CatalogCache(string directory)
{
    private const int MaxBytes = 4 * 1024 * 1024;
    private readonly string path = Path.Combine(directory, NativeDeployment.Current.CatalogName);

    public void Clear()
    {
        try { File.Delete(path); }
        catch (DirectoryNotFoundException) { }
    }

    public async Task<CatalogSnapshot?> ReadAsync(CancellationToken token)
    {
        try
        {
            await using var file = new FileStream(path, FileMode.Open, FileAccess.Read,
                FileShare.Read | FileShare.Delete, 16384, FileOptions.Asynchronous);
            if (file.Length is <= 0 or > MaxBytes) return null;
            var snapshot = await JsonSerializer.DeserializeAsync<CatalogSnapshot>(file,
                cancellationToken: token).ConfigureAwait(false);
            if (snapshot?.Items is null || snapshot.Items.Length > 10000) return null;
            var age = DateTimeOffset.UtcNow - snapshot.SavedUtc;
            if (age < TimeSpan.Zero || age > TimeSpan.FromDays(7)) return null;
            return snapshot.Items.All(p => p != null && p.Kind is "GAME" or "SOFTWARE"
                && p.Name is { Length: > 0 and <= 120 } && p.ProductId is { Length: > 0 and <= 96 }
                && p.About is { Length: <= 4000 } && p.Compatibility is { Length: <= 64 }
                && p.Revision >= 0 && (p.PriceUzs is null or > 0 and <= 1000000000)
                && (p.Free != true || p.PriceUzs is null)) ? snapshot with { Items = snapshot.Items.Select(WithoutArtwork).ToArray() } : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    private static Product WithoutArtwork(Product p) => p with { CoverUrl = null, WallpaperUrl = null, Media = null };

    public async Task SaveAsync(Product[] products, CancellationToken token)
    {
        var temporary = path + "." + Guid.NewGuid().ToString("N");
        try
        {
            token.ThrowIfCancellationRequested();
            var bytes = JsonSerializer.SerializeToUtf8Bytes(new CatalogSnapshot(DateTimeOffset.UtcNow, products.Select(WithoutArtwork).ToArray()));
            if (bytes.Length > MaxBytes) return;
            Directory.CreateDirectory(directory);
            await File.WriteAllBytesAsync(temporary, bytes, token).ConfigureAwait(false);
            token.ThrowIfCancellationRequested();
            File.Move(temporary, path, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // A read-only or full disk must not prevent viewing the online catalog.
        }
        finally
        {
            try { File.Delete(temporary); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }
}
