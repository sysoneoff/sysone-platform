using System;
using System.Collections.Generic;
using System.IO;
using Windows.Media.Core;
using Windows.Media.Playback;

namespace SysOne.ProjectOne;

internal enum Cue { Startup, Focus, Confirm, Back, Error, Notification }

// Local, bounded UI bus. The OS owns the output device; no capture or network access.
internal sealed class SoundEngine : IDisposable
{
    private readonly Dictionary<Cue, MediaPlayer> players = new();
    private readonly Dictionary<Cue, long> lastPlayed = new();
    private readonly AmbientMusic music = new();
    private SoundPreferences levels = new();
    private int section;
    private bool musicEnabled;
    private bool disposed;

    public void Apply(SoundPreferences? next)
    {
        levels = next ?? new SoundPreferences();
        foreach (var (cue, player) in players) player.Volume = Volume(cue);
        if (musicEnabled) music.Update(section, levels);
    }

    public void SetSection(int selected)
    {
        section = Math.Clamp(selected, 0, 2);
        if (musicEnabled) music.Update(section, levels);
    }

    public void StartMusic()
    {
        musicEnabled = true;
        music.Update(section, levels);
    }

    public void SetForeground(bool foreground) => music.SetActive(foreground);

    private double Volume(Cue cue) => levels.Muted ? 0 : Math.Clamp(levels.Master *
        (cue == Cue.Notification ? levels.Notification : levels.Ui), 0, 1);

    public void Play(Cue cue)
    {
        if (disposed || Volume(cue) <= 0) return;
        var now = Environment.TickCount64;
        var gap = cue == Cue.Focus ? 90 : 65;
        if (lastPlayed.TryGetValue(cue, out var previous) && now - previous < gap) return;
        lastPlayed[cue] = now;
        try
        {
            if (!players.TryGetValue(cue, out var player))
            {
                var name = cue switch
                {
                    Cue.Startup => "startup.ogg",
                    Cue.Focus => "focus.wav",
                    Cue.Confirm => "confirm.wav",
                    Cue.Back => "back.wav",
                    Cue.Error => "error.wav",
                    _ => "notification.wav"
                };
                var path = Path.Combine(AppContext.BaseDirectory, name);
                if (!File.Exists(path)) return;
                player = new MediaPlayer { AutoPlay = false, Volume = Volume(cue),
                    Source = MediaSource.CreateFromUri(new Uri(Path.GetFullPath(path))) };
                player.CommandManager.IsEnabled = false;
                players.Add(cue, player);
            }
            else
            {
                player.Pause();
                player.PlaybackSession.Position = TimeSpan.Zero;
            }
            player.Play();
        }
        catch (Exception)
        {
            // Audio failure is isolated from navigation and account work.
            if (players.Remove(cue, out var broken)) broken.Dispose();
        }
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        music.Dispose();
        foreach (var player in players.Values) player.Dispose();
        players.Clear();
    }
}
