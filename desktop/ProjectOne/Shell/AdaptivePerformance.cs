using System;
using System.Collections.Generic;
using System.Diagnostics;
using Microsoft.UI.Xaml.Media;

namespace SysOne.ProjectOne;

// Samples UI frame cadence only while a page transition is active.
internal sealed class AdaptivePerformance : IDisposable
{
    private long previous;
    private int samples, slow;
    private readonly CadencePolicy policy = new();
    private readonly List<double> intervals = new(128);
    private bool watching;
    public bool ReduceEffects => policy.Reduced;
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
        if (samples < 8) { policy.Observe(samples, slow); return; }
        intervals.Sort();
        LastMedianMs = intervals[intervals.Count / 2];
        LastP95Ms = intervals[Math.Min(intervals.Count - 1, (int)Math.Ceiling(intervals.Count * 0.95) - 1)];
        LastP99Ms = intervals[Math.Min(intervals.Count - 1, (int)Math.Ceiling(intervals.Count * 0.99) - 1)];
        if (policy.Observe(samples, slow)) Changed?.Invoke();
    }

    public void Cancel()
    {
        if (!watching) return;
        CompositionTarget.Rendering -= OnRendering;
        watching = false;
    }

    public void Dispose() => Cancel();
}
