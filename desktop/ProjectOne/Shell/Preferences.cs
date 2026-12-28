using System;
using System.IO;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

// Separate, additive staging preferences. No changes to installed-client settings.
internal sealed record SoundPreferences(double Master = 0.7, double Ui = 0.55, bool Muted = false,
    double Notification = 0.5, double Music = 0.25);

internal sealed record Preferences(MotionMode Motion = MotionMode.Balanced, bool RememberCatalog = true,
    SoundPreferences? Sound = null, bool PauseDownloadsForProduct = false,
    System.Collections.Generic.Dictionary<string, string>? ProductProfiles = null, int DownloadLimitMiB = 0,
    int RetainedChunkCacheMiB = 0,
    System.Collections.Generic.Dictionary<string, SpaceLayout>? HomeSpaces = null,
    bool HideHomeWallpaper = false, bool CompactHomeTiles = false, bool LargeHomeText = false,
    bool DisableBackspaceNavigation = false, bool DockGuideSeen = false)
{
    public string ProfileFor(string accountId, string productId) =>
        ProductProfiles != null && ProductProfiles.TryGetValue(accountId + "/" + productId, out var value) &&
        SireProfile.Valid(value) ? value : PauseDownloadsForProduct ? "Custom" : "Normal";

    private static readonly string Folder = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SysOne", "ProjectOne");
    private static readonly string FileName = Path.Combine(Folder, NativeDeployment.Current.PreferencesName);

    public static async Task<Preferences> ReadAsync(CancellationToken token)
    {
        try
        {
            await using var input = new FileStream(FileName, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete,
                4096, FileOptions.Asynchronous);
            if (input.Length > 65536) return new(MotionMode.Off, false);
            var result = await JsonSerializer.DeserializeAsync<Preferences>(input, cancellationToken: token).ConfigureAwait(false);
            if (result is null || result.Motion is not (MotionMode.Off or MotionMode.Performance or MotionMode.Balanced or MotionMode.Max))
                return new(MotionMode.Off, false);
            if (result.Sound is { } sound &&
                (double.IsNaN(sound.Master) || sound.Master is < 0 or > 1 ||
                 double.IsNaN(sound.Ui) || sound.Ui is < 0 or > 1 ||
                 double.IsNaN(sound.Notification) || sound.Notification is < 0 or > 1 ||
                 double.IsNaN(sound.Music) || sound.Music is < 0 or > 1))
                return new(MotionMode.Off, false);
            if (result.ProductProfiles is { } profiles && (profiles.Count > 256 ||
                System.Linq.Enumerable.Any(profiles, pair => pair.Key.Length > 180 || !SireProfile.Valid(pair.Value))))
                return new(MotionMode.Off, false);
            if (result.HomeSpaces is { } spaces && (spaces.Count > SpaceLayout.MaxProfiles ||
                System.Linq.Enumerable.Any(spaces, pair => !SpaceLayout.ValidId(pair.Key) || !SpaceLayout.Valid(pair.Value))))
                result = result with { HomeSpaces = null };
            if (result.DownloadLimitMiB is not (0 or 1 or 4 or 16)) result = result with { DownloadLimitMiB = 0 };
            return result.RetainedChunkCacheMiB is 0 or 512 or 2048 ? result : result with { RetainedChunkCacheMiB = 0 };
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { return new(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return new(MotionMode.Off, false);
        }
    }

    public async Task SaveAsync(CancellationToken token)
    {
        Directory.CreateDirectory(Folder);
        var temporary = FileName + "." + Guid.NewGuid().ToString("N");
        try
        {
            var bytes = JsonSerializer.SerializeToUtf8Bytes(this);
            if (bytes.Length > 65536) throw new IOException("Preferences exceed the local size limit.");
            await File.WriteAllBytesAsync(temporary, bytes, token).ConfigureAwait(false);
            token.ThrowIfCancellationRequested();
            File.Move(temporary, FileName, true);
        }
        finally
        {
            try { File.Delete(temporary); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }
}

internal static class SireProfile
{
    public static readonly string[] Names = { "Normal", "Gaming", "Competitive", "Streamer", "Custom" };
    public static bool Valid(string? value) => Array.IndexOf(Names, value) >= 0;
    public static bool PauseDownloads(string profile, Preferences preferences) => profile switch
    {
        "Gaming" or "Competitive" or "Streamer" => true,
        "Custom" => preferences.PauseDownloadsForProduct,
        _ => false
    };
}
