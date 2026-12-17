#nullable enable
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Buffers.Binary;
using System.Threading;

namespace SysOne.ProjectOne;

internal sealed record CaptureEntry(string ProductId, string ProductName, string FileName, long Bytes, DateTime SavedUtc)
{
    public bool IsVideo => FileName.EndsWith(".avi", StringComparison.Ordinal);
    public override string ToString() => $"{ProductName} · {(IsVideo ? "Video" : "Screenshot")} · {SavedUtc.ToLocalTime():g} · {Bytes / 1048576.0:F2} MiB";
}

internal static class CaptureIndex
{
    private const long MaxBytes = 32L * 1024 * 1024;
    internal static string Root(string account) => Path.Combine(NativePackages.AccountFolder(account), "Captures");

    internal static bool ValidName(string name) =>
        (name.EndsWith(".png", StringComparison.Ordinal) || name.EndsWith(".avi", StringComparison.Ordinal)) &&
        Guid.TryParseExact(name[..^4], "N", out _);

    internal static CaptureEntry[] Scan(string root, OwnedProduct[] owned, CancellationToken token)
    {
        NativePackages.NoReparse(root);
        if (!Directory.Exists(root)) return Array.Empty<CaptureEntry>();
        var entries = new List<CaptureEntry>();
        int inspected = 0;
        foreach (var product in owned.Where(p => PackageFormat.Id(p.Product))
            .GroupBy(p => p.Product, StringComparer.Ordinal).Select(g => g.First()).Take(128))
        {
            token.ThrowIfCancellationRequested();
            var folder = Path.Combine(root, product.Product);
            if (!Directory.Exists(folder)) continue;
            try
            {
                NativePackages.NoReparse(folder);
                foreach (var file in new DirectoryInfo(folder).EnumerateFiles().Take(512))
                {
                    token.ThrowIfCancellationRequested();
                    if (++inspected > 4096) break;
                    if (Inspect(folder, file.Name) is { } info)
                        entries.Add(new CaptureEntry(product.Product, product.Name, file.Name, info.Bytes, info.SavedUtc));
                }
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException) { }
            if (inspected > 4096) break;
        }
        return entries.OrderByDescending(e => e.SavedUtc).ThenBy(e => e.FileName, StringComparer.Ordinal).Take(200).ToArray();
    }

    private static (long Bytes, DateTime SavedUtc)? Inspect(string folder, string name)
    {
        if (!ValidName(name)) return null;
        try
        {
            var path = Path.Combine(folder, name);
            NativePackages.NoReparse(path);
            var info = new FileInfo(path);
            if (!info.Exists || (info.Attributes & FileAttributes.ReparsePoint) != 0 || info.Length < 24 || info.Length > MaxBytes)
                return null;
            using var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (input.Length != info.Length) return null;
            Span<byte> header = stackalloc byte[24];
            input.ReadExactly(header);
            if (name.EndsWith(".png", StringComparison.Ordinal))
            {
                if (!ValidPngHeader(header)) return null;
            }
            else if (!ValidAviHeader(header, input.Length))
                return null;
            return (input.Length, info.LastWriteTimeUtc);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { return null; }
    }

    private static bool ValidPngHeader(ReadOnlySpan<byte> header)
    {
        if (header.Length < 24 || !header[..8].SequenceEqual(new byte[] {137,80,78,71,13,10,26,10}) ||
            BinaryPrimitives.ReadUInt32BigEndian(header[8..12]) != 13 ||
            !header[12..16].SequenceEqual("IHDR"u8)) return false;
        var width = BinaryPrimitives.ReadUInt32BigEndian(header[16..20]);
        var height = BinaryPrimitives.ReadUInt32BigEndian(header[20..24]);
        return width > 0 && height > 0 && width <= 8192 && height <= 8192 && (ulong)width * height <= 8_400_000;
    }

    private static bool ValidAviHeader(ReadOnlySpan<byte> header, long length) =>
        header.Length >= 24 && header[..4].SequenceEqual("RIFF"u8) &&
        header[8..12].SequenceEqual("AVI "u8) &&
        BinaryPrimitives.ReadUInt32LittleEndian(header[4..8]) == length - 8;

    internal static byte[]? ReadScreenshot(string root, CaptureEntry entry, OwnedProduct[] owned, CancellationToken token) =>
        ReadMedia(root, entry, owned, token, false);

    internal static byte[]? ReadVideo(string root, CaptureEntry entry, OwnedProduct[] owned, CancellationToken token) =>
        ReadMedia(root, entry, owned, token, true);

    // Explicit bounded local read. Preview uses the validated bytes, not a reopened pathname.
    private static byte[]? ReadMedia(string root, CaptureEntry entry, OwnedProduct[] owned, CancellationToken token, bool video)
    {
        token.ThrowIfCancellationRequested();
        if (entry.IsVideo != video || !PackageFormat.Id(entry.ProductId) || !ValidName(entry.FileName) ||
            !owned.Any(p => p.Product == entry.ProductId) || entry.Bytes < 24 || entry.Bytes > MaxBytes)
            return null;
        try
        {
            var path = Path.Combine(root, entry.ProductId, entry.FileName);
            NativePackages.NoReparse(path);
            using var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            var info = new FileInfo(path);
            if ((info.Attributes & FileAttributes.ReparsePoint) != 0 || input.Length != entry.Bytes ||
                info.LastWriteTimeUtc != entry.SavedUtc) return null;
            Span<byte> header = stackalloc byte[24];
            input.ReadExactly(header);
            if (video ? !ValidAviHeader(header, input.Length) : !ValidPngHeader(header)) return null;
            token.ThrowIfCancellationRequested();
            var bytes = new byte[(int)entry.Bytes];
            header.CopyTo(bytes);
            input.ReadExactly(bytes.AsSpan(24));
            token.ThrowIfCancellationRequested();
            if (input.Length != entry.Bytes || File.GetLastWriteTimeUtc(path) != entry.SavedUtc) return null;
            return bytes;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { return null; }
    }

    internal static string? Resolve(string root, CaptureEntry entry, OwnedProduct[] owned)
    {
        if (!PackageFormat.Id(entry.ProductId) || !ValidName(entry.FileName) ||
            !owned.Any(p => p.Product == entry.ProductId)) return null;
        var folder = Path.Combine(root, entry.ProductId);
        var inspected = Inspect(folder, entry.FileName);
        return inspected is { } info && info.Bytes == entry.Bytes && info.SavedUtc == entry.SavedUtc
            ? Path.Combine(folder, entry.FileName) : null;
    }
}
