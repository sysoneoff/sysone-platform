using System;
using System.Diagnostics;
using System.IO;
using Microsoft.UI.Xaml;
using Windows.Media.Core;
using Windows.Media.Playback;

namespace SysOne.ProjectOne;

// Two local loops at most. The timer exists only for the bounded crossfade.
internal sealed class AmbientMusic : IDisposable
{
    private readonly DispatcherTimer fade = new() { Interval = TimeSpan.FromMilliseconds(40) };
    private MediaPlayer? current, incoming;
    private int theme = -1;
    private long started;
    private double volume;
    private double outgoingStart;
    private SoundPreferences levels = new();
    private bool active = true;

    public AmbientMusic() => fade.Tick += (_, _) => Tick();

    public void Update(int section, SoundPreferences levels)
    {
        this.levels = levels;
        if (!active) { Stop(); theme = section; return; }
        var target = levels.Muted ? 0 : Math.Clamp(levels.Master * levels.Music, 0, 1);
        if (target <= 0)
        {
            Stop();
            theme = section;
            return;
        }
        volume = target;
        if (section == theme && (current != null || incoming != null))
        {
            if (!fade.IsEnabled && current != null) current.Volume = volume;
            return;
        }
        theme = section;
        try
        {
            var name = section switch { 0 => "ambient-gaming.wav", 1 => "ambient-programming.wav", _ => "ambient-store.wav" };
            var path = Path.Combine(AppContext.BaseDirectory, name);
            if (!File.Exists(path)) return;
            if (incoming != null)
            {
                current?.Dispose();
                current = incoming;
                incoming = null;
            }
            outgoingStart = current?.Volume ?? 0;
            incoming = new MediaPlayer { AutoPlay = false, Volume = 0, IsLoopingEnabled = true,
                Source = MediaSource.CreateFromUri(new Uri(Path.GetFullPath(path))) };
            incoming.CommandManager.IsEnabled = false;
            incoming.Play();
            started = Stopwatch.GetTimestamp();
            fade.Start();
        }
        catch (Exception)
        {
            Stop();
        }
    }

    public void SetActive(bool foreground)
    {
        if (active == foreground) return;
        active = foreground;
        if (!active) Stop();
        else Update(theme < 0 ? 0 : theme, levels);
    }

    private void Tick()
    {
        try
        {
            var progress = Math.Clamp(Stopwatch.GetElapsedTime(started).TotalMilliseconds / 400, 0, 1);
            if (current != null) current.Volume = outgoingStart * (1 - progress);
            if (incoming != null) incoming.Volume = volume * progress;
            if (progress < 1) return;
            fade.Stop();
            current?.Dispose();
            current = incoming;
            incoming = null;
        }
        catch (Exception) { Stop(); }
    }

    private void Stop()
    {
        fade.Stop();
        current?.Dispose();
        incoming?.Dispose();
        current = incoming = null;
    }

    public void Dispose() => Stop();
}
