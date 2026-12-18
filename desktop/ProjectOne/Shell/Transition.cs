using System;
using System.Diagnostics;
using System.Numerics;
using System.Runtime.CompilerServices;
using Microsoft.UI.Composition;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Hosting;
using Windows.Foundation;
using Windows.UI.ViewManagement;

namespace SysOne.ProjectOne;

internal enum MotionMode { Off, Performance, Balanced, Max }

internal sealed class Transition : IDisposable
{
    private readonly UISettings settings = new();
    private readonly AdaptivePerformance adaptive = new();
    private readonly DispatcherTimer timer = new();
    private RectangleClip? clip;
    private FrameworkElement? activePage;
    private Visual? pageVisual;
    private Visual? bodyVisual;
    private Visual? homeVisual;
    private Visual? sourceVisual;
    private Rect origin;
    private float width, height, progress, from, destination;
    private long started;
    private TimeSpan duration;
    private Action? completed;
    private bool geometric;
    private sealed record FocusState(float From, float To, long Started, double Milliseconds);
    private readonly ConditionalWeakTable<Visual, FocusState> focusing = new();

    public event Action? QualityChanged;
    public Transition()
    {
        timer.Tick += (_, _) => Finish();
        adaptive.Changed += () => QualityChanged?.Invoke();
    }
    public bool IsRunning => timer.IsEnabled;
    public string CadenceSummary => adaptive.LastMedianMs is double median && adaptive.LastP95Ms is double p95 &&
        adaptive.LastP99Ms is double p99
        ? $" · Last transition UI cadence {median:N1} ms median / {p95:N1} ms p95 / {p99:N1} ms p99 ({adaptive.LastSamples} samples)"
        : "";
    public MotionMode Effective(MotionMode requested) => !settings.AnimationsEnabled ? MotionMode.Off
        : requested == MotionMode.Max && adaptive.ReduceEffects ? MotionMode.Balanced : requested;

    private float CurrentProgress()
    {
        if (!timer.IsEnabled || duration.TotalMilliseconds <= 0) return progress;
        var fraction = Math.Clamp(Stopwatch.GetElapsedTime(started).TotalMilliseconds / duration.TotalMilliseconds, 0, 1);
        return MotionCurve.Progress(from, destination, fraction);
    }

    private static CompositionEasingFunction PageEasing(Compositor compositor) =>
        compositor.CreateCubicBezierEasingFunction(new Vector2(1f / 3, 0), new Vector2(2f / 3, 1));

    private static void Animate(CompositionObject target, string property, float start, float end, TimeSpan length)
    {
        var animation = target.Compositor.CreateScalarKeyFrameAnimation();
        animation.InsertKeyFrame(0, start);
        animation.InsertKeyFrame(1, end, PageEasing(target.Compositor));
        animation.Duration = length;
        target.StartAnimation(property, animation);
    }

    private static void Animate(CompositionObject target, string property, Vector2 start, Vector2 end, TimeSpan length)
    {
        var animation = target.Compositor.CreateVector2KeyFrameAnimation();
        animation.InsertKeyFrame(0, start);
        animation.InsertKeyFrame(1, end, PageEasing(target.Compositor));
        animation.Duration = length;
        target.StartAnimation(property, animation);
    }

    private void StopAnimations()
    {
        timer.Stop();
        adaptive.Cancel();
        if (clip != null)
            foreach (var name in new[] { "Left", "Top", "Right", "Bottom", "TopLeftRadius", "TopRightRadius", "BottomLeftRadius", "BottomRightRadius" })
                clip.StopAnimation(name);
        pageVisual?.StopAnimation("Opacity");
        bodyVisual?.StopAnimation("Opacity");
        homeVisual?.StopAnimation("Opacity");
        sourceVisual?.StopAnimation("Opacity");
    }

    private void Place(float value)
    {
        if (pageVisual == null || bodyVisual == null || homeVisual == null) return;
        progress = Math.Clamp(value, 0, 1);
        homeVisual.Opacity = 1 - 0.16f * progress;
        bodyVisual.Opacity = geometric ? 0.1f + 0.9f * progress : 1;
        pageVisual.Opacity = geometric ? 1 : progress;
        if (sourceVisual != null) sourceVisual.Opacity = 1 - progress;
        if (!geometric || clip == null) return;
        var remaining = 1 - progress;
        clip.Left = (float)origin.X * remaining;
        clip.Top = (float)origin.Y * remaining;
        clip.Right = Math.Max(0, width - (float)origin.Right) * remaining;
        clip.Bottom = Math.Max(0, height - (float)origin.Bottom) * remaining;
        var radius = new Vector2(14 * remaining);
        clip.TopLeftRadius = clip.TopRightRadius = clip.BottomLeftRadius = clip.BottomRightRadius = radius;
    }

    public void Page(FrameworkElement page, FrameworkElement body, FrameworkElement home, FrameworkElement viewport,
        Rect? source, bool opening, MotionMode mode, Action onComplete, FrameworkElement? sourceElement = null)
    {
        if (timer.IsEnabled && !ReferenceEquals(activePage, page)) Finish();
        var current = timer.IsEnabled && ReferenceEquals(activePage, page) ? CurrentProgress() : opening ? 0f : 1f;
        StopAnimations();
        var nextSource = sourceElement is null ? null : ElementCompositionPreview.GetElementVisual(sourceElement);
        if (sourceVisual != null && !ReferenceEquals(sourceVisual, nextSource)) sourceVisual.Opacity = 1;
        sourceVisual = nextSource;
        activePage = page;
        mode = Effective(mode);
        completed = onComplete;
        pageVisual = ElementCompositionPreview.GetElementVisual(page);
        bodyVisual = ElementCompositionPreview.GetElementVisual(body);
        homeVisual = ElementCompositionPreview.GetElementVisual(home);
        width = (float)viewport.ActualWidth;
        height = (float)viewport.ActualHeight;
        geometric = false;
        if (mode == MotionMode.Max && settings.AnimationsEnabled && source is Rect r &&
            double.IsFinite(r.X) && double.IsFinite(r.Y) && double.IsFinite(r.Width) && double.IsFinite(r.Height) &&
            r.Width > 0 && r.Height > 0 && width > 0 && height > 0)
        {
            var left = Math.Max(0, r.Left); var top = Math.Max(0, r.Top);
            var right = Math.Min(width, r.Right); var bottom = Math.Min(height, r.Bottom);
            if (right - left >= 2 && bottom - top >= 2)
            {
                origin = new Rect(left, top, right - left, bottom - top);
                geometric = true;
            }
        }
        if (geometric)
        {
            clip ??= pageVisual.Compositor.CreateRectangleClip();
            pageVisual.Clip = clip;
        }
        else
        {
            pageVisual.Clip = null;
            clip = null;
        }
        Place(current);
        from = progress;
        destination = opening ? 1 : 0;
        var full = mode switch
        {
            MotionMode.Off => 0,
            MotionMode.Performance => MotionCurve.Performance,
            MotionMode.Balanced => MotionCurve.Balanced,
            _ => geometric ? opening ? MotionCurve.FluidOpen : MotionCurve.FluidClose : MotionCurve.Balanced
        };
        if (!settings.AnimationsEnabled) full = 0;
        duration = TimeSpan.FromMilliseconds(full * Math.Abs(destination - from));
        if (duration.TotalMilliseconds < 1) { Finish(); return; }
        started = Stopwatch.GetTimestamp();
        if (geometric && clip != null)
        {
            var target = destination;
            Animate(clip, "Left", clip.Left, (float)origin.X * (1 - target), duration);
            Animate(clip, "Top", clip.Top, (float)origin.Y * (1 - target), duration);
            Animate(clip, "Right", clip.Right, Math.Max(0, width - (float)origin.Right) * (1 - target), duration);
            Animate(clip, "Bottom", clip.Bottom, Math.Max(0, height - (float)origin.Bottom) * (1 - target), duration);
            var corner = new Vector2(14 * (1 - target));
            foreach (var name in new[] { "TopLeftRadius", "TopRightRadius", "BottomLeftRadius", "BottomRightRadius" })
                Animate(clip, name, new Vector2(14 * (1 - from)), corner, duration);
            Animate(bodyVisual, "Opacity", bodyVisual.Opacity, 0.1f + 0.9f * target, duration);
        }
        else Animate(pageVisual, "Opacity", pageVisual.Opacity, destination, duration);
        Animate(homeVisual, "Opacity", homeVisual.Opacity, 1 - 0.16f * destination, duration);
        if (sourceVisual != null) Animate(sourceVisual, "Opacity", sourceVisual.Opacity, 1 - destination, duration);
        timer.Interval = duration;
        timer.Start();
        adaptive.Begin();
    }

    public void Finish()
    {
        if (completed == null) return;
        var action = completed;
        completed = null;
        // Finish the measured sample window before stopping the rendering subscription.
        adaptive.Complete();
        StopAnimations();
        Place(destination);
        if (pageVisual != null) pageVisual.Clip = null;
        if (sourceVisual != null) sourceVisual.Opacity = 1;
        if (homeVisual != null) homeVisual.Opacity = 1;
        clip = null;
        action();
    }

    public void Dispose()
    {
        completed = null;
        StopAnimations();
        if (sourceVisual != null) sourceVisual.Opacity = 1;
        if (homeVisual != null) homeVisual.Opacity = 1;
        if (pageVisual != null) pageVisual.Clip = null;
        if (bodyVisual != null) bodyVisual.Opacity = 1;
        clip = null;
        sourceVisual = null;
        activePage = null;
        adaptive.Dispose();
    }

    // Composition changes opacity without scaling text or blocking navigation.
    public void Reveal(FrameworkElement surface, MotionMode mode)
    {
        mode = Effective(mode);
        var visual = ElementCompositionPreview.GetElementVisual(surface);
        visual.StopAnimation("Opacity");
        visual.Opacity = 1;
        if (mode == MotionMode.Off || !settings.AnimationsEnabled) return;
        Animate(visual, "Opacity", 0.65f, 1, TimeSpan.FromMilliseconds(
            mode == MotionMode.Performance ? MotionCurve.Performance : MotionCurve.Soft));
    }

    public void GlassRise(FrameworkElement surface, MotionMode mode)
    {
        mode = Effective(mode);
        var visual = ElementCompositionPreview.GetElementVisual(surface);
        visual.StopAnimation("Opacity");
        visual.StopAnimation("Offset.Y");
        visual.Opacity = 1;
        if (mode == MotionMode.Off) return;
        var length = TimeSpan.FromMilliseconds(mode == MotionMode.Performance ? MotionCurve.Performance : mode == MotionMode.Balanced ? MotionCurve.GlassBalanced : MotionCurve.GlassMax);
        Animate(visual, "Opacity", 0.45f, 1, length);
        Animate(visual, "Offset.Y", visual.Offset.Y + (mode == MotionMode.Max ? 16 : 8), visual.Offset.Y, length);
    }

    public void Switch(FrameworkElement surface, int direction, MotionMode mode)
    {
        mode = Effective(mode);
        var visual = ElementCompositionPreview.GetElementVisual(surface);
        visual.StopAnimation("Opacity");
        visual.StopAnimation("Offset.X");
        visual.Opacity = 1;
        if (mode == MotionMode.Off) return;
        var length = TimeSpan.FromMilliseconds(mode == MotionMode.Performance ? MotionCurve.Performance : mode == MotionMode.Balanced ? MotionCurve.Balanced : MotionCurve.Profile);
        var distance = mode == MotionMode.Max ? 18 : 10;
        Animate(visual, "Opacity", 0.6f, 1, length);
        Animate(visual, "Offset.X", visual.Offset.X + direction * distance, visual.Offset.X, length);
    }

    public void Focus(FrameworkElement surface, bool selected, MotionMode mode)
    {
        mode = Effective(mode);
        var visual = ElementCompositionPreview.GetElementVisual(surface);
        // A new focus target starts at the currently estimated compositor progress,
        // not at the old target's endpoint. Recycled visuals retain no strong reference.
        var start = visual.Scale.X;
        if (focusing.TryGetValue(visual, out var previous))
            start = MotionCurve.Progress(previous.From, previous.To,
                Stopwatch.GetElapsedTime(previous.Started).TotalMilliseconds / previous.Milliseconds);
        focusing.Remove(visual);
        visual.StopAnimation("Scale");
        visual.CenterPoint = new Vector3((float)surface.ActualWidth / 2, (float)surface.ActualHeight / 2, 0);
        var target = selected && mode != MotionMode.Off
            ? mode == MotionMode.Max ? 1.136f : mode == MotionMode.Balanced ? 1.08f : 1.03f : 1f;
        visual.Scale = new Vector3(target, target, 1);
        if (mode == MotionMode.Off || Math.Abs(target - start) < .001f) return;
        var durationMs = mode == MotionMode.Performance ? MotionCurve.Performance : MotionCurve.Focus;
        var scale = visual.Compositor.CreateVector3KeyFrameAnimation();
        scale.InsertKeyFrame(0, new Vector3(start, start, 1));
        scale.InsertKeyFrame(1, new Vector3(target, target, 1), PageEasing(visual.Compositor));
        scale.Duration = TimeSpan.FromMilliseconds(durationMs);
        focusing.Add(visual, new FocusState(start, target, Stopwatch.GetTimestamp(), durationMs));
        visual.StartAnimation("Scale", scale);
    }
}
