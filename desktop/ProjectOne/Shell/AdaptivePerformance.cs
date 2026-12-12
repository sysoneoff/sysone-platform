using System;
using System.Collections.Generic;
using System.Diagnostics;
using Microsoft.UI.Xaml.Media;

namespace SysOne.ProjectOne;

// Samples UI frame cadence only while a page transition is active.
internal sealed class AdaptivePerformance : IDisposable
{
    private long previous;
    private int samples, slow, slowWindows, healthyWindows;
    private readonly List<double> intervals = new(128);
    private bool watching;
    public bool ReduceEffects { get; private set; }
    public double? LastMedianMs { get; private set; }
    public double? LastP95Ms { get; private set; }
    public double? LastP99Ms { get; private set; }
    public int LastSamples { get; private set; }
    public event Action? Changed;

    public void Begin()
    {
        Cancel();
        previous = 0;
        samples = slow = 0;
        intervals.Clear();
        CompositionTarget.Rendering += OnRendering;
        watching = true;
    }

    private void OnRendering(object? sender, object args)
    {
        var now = Stopwatch.GetTimestamp();
        if (previous != 0)
        {
            samples++;
            var milliseconds = Stopwatch.GetElapsedTime(previous, now).TotalMilliseconds;
            if (milliseconds > 30) slow++;
            if (intervals.Count < 256) intervals.Add(milliseconds);
        }
        previous = now;
    }

    public void Complete()
    {
        if (!watching) return;
        Cancel();
        LastSamples = intervals.Count;
        LastMedianMs = LastP95Ms = LastP99Ms = null;
        if (samples < 8) return;
        intervals.Sort();
        LastMedianMs = intervals[intervals.Count / 2];
        LastP95Ms = intervals[Math.Min(intervals.Count - 1, (int)Math.Ceiling(intervals.Count * 0.95) - 1)];
        LastP99Ms = intervals[Math.Min(intervals.Count - 1, (int)Math.Ceiling(intervals.Count * 0.99) - 1)];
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
