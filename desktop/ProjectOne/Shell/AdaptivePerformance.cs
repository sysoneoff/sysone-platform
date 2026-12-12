using System;
using System.Diagnostics;
using Microsoft.UI.Xaml.Media;

namespace SysOne.ProjectOne;

// Samples UI frame cadence only while a page transition is active.
internal sealed class AdaptivePerformance : IDisposable
{
    private long previous;
    private int samples, slow, slowWindows, healthyWindows;
    private bool watching;
    public bool ReduceEffects { get; private set; }
    public event Action? Changed;

    public void Begin()
    {
        Cancel();
        previous = 0;
        samples = slow = 0;
        CompositionTarget.Rendering += OnRendering;
        watching = true;
    }

    private void OnRendering(object? sender, object args)
    {
        var now = Stopwatch.GetTimestamp();
        if (previous != 0)
        {
            samples++;
            if (Stopwatch.GetElapsedTime(previous, now).TotalMilliseconds > 30) slow++;
        }
        previous = now;
    }

    public void Complete()
    {
        if (!watching) return;
        Cancel();
        if (samples < 8) return;
        if (slow >= 3 && slow * 4 >= samples)
        {
            slowWindows++;
            healthyWindows = 0;
            if (slowWindows >= 2 && !ReduceEffects)
            {
                ReduceEffects = true;
                Changed?.Invoke();
            }
        }
        else if (slow == 0)
        {
            healthyWindows++;
            slowWindows = 0;
            if (healthyWindows >= 4 && ReduceEffects)
            {
                ReduceEffects = false;
                Changed?.Invoke();
            }
        }
    }

    public void Cancel()
    {
        if (!watching) return;
        CompositionTarget.Rendering -= OnRendering;
        watching = false;
    }

    public void Dispose() => Cancel();
}
