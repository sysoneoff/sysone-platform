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
    SoundPreferences? Sound = null, bool PauseDownloadsForProduct = false)
{
    private static readonly string Folder = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SysOne", "ProjectOne");
    private static readonly string FileName = Path.Combine(Folder, "staging-preferences-v1.json");

    public static async Task<Preferences> ReadAsync(CancellationToken token)
    {
        try
        {
            await using var input = new FileStream(FileName, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete,
                4096, FileOptions.Asynchronous);
            if (input.Length > 4096) return new(MotionMode.Off, false);
            var result = await JsonSerializer.DeserializeAsync<Preferences>(input, cancellationToken: token).ConfigureAwait(false);
            if (result is null || result.Motion is not (MotionMode.Off or MotionMode.Performance or MotionMode.Balanced or MotionMode.Max))
                return new(MotionMode.Off, false);
            if (result.Sound is { } sound &&
                (double.IsNaN(sound.Master) || sound.Master is < 0 or > 1 ||
                 double.IsNaN(sound.Ui) || sound.Ui is < 0 or > 1 ||
                 double.IsNaN(sound.Notification) || sound.Notification is < 0 or > 1 ||
                 double.IsNaN(sound.Music) || sound.Music is < 0 or > 1))
                return new(MotionMode.Off, false);
            return result;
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
            await File.WriteAllBytesAsync(temporary, JsonSerializer.SerializeToUtf8Bytes(this), token).ConfigureAwait(false);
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
