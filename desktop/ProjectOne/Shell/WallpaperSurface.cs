using System;
using System.Numerics;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Media;

namespace SysOne.ProjectOne;

// Two bounded image layers. No request or animation survives a superseding selection.
internal sealed class WallpaperSurface : Grid
{
    private readonly Image previous = new() { Stretch = Stretch.UniformToFill, IsHitTestVisible = false };
    private readonly Image current = new() { Stretch = Stretch.UniformToFill, IsHitTestVisible = false };
    private readonly DispatcherTimer cleanup = new();
    private MotionMode motion;
    private string? requested;
    private bool softPreview;

    public WallpaperSurface()
    {
        IsHitTestVisible = false;
        Children.Add(previous);
        Children.Add(current);
        NativeArtwork.SetReadyHandler(current, Presented);
        cleanup.Tick += (_, _) => ClearPrevious();
        Unloaded += (_, _) => ClearPrevious();
    }

    public void SetMotion(MotionMode mode)
    {
        motion = mode;
        if (motion == MotionMode.Off)
        {
            ClearPrevious();
            var visual = ElementCompositionPreview.GetElementVisual(current);
            visual.StopAnimation("Opacity");
            visual.Opacity = 1;
        }
    }

    public void Show(string? url, bool blurred = false)
    {
        if (!Catalog.ValidArtwork(url)) url = null;
        if (requested == url && softPreview == blurred) return;
        var changedMode = softPreview != blurred;
        softPreview = blurred;
        requested = url;
        cleanup.Stop();
        var old = current.Source;
        ClearPrevious();
        var front = ElementCompositionPreview.GetElementVisual(current);
        front.StopAnimation("Opacity");
        front.Opacity = 1;
        if (motion != MotionMode.Off && old != null)
        {
            previous.Source = old;
            ElementCompositionPreview.GetElementVisual(previous).Opacity = 1;
            Fade(previous, 1, 0, Duration);
            cleanup.Interval = Duration;
            cleanup.Start();
        }
        // The previous selection fades out even if the new image fails or takes time.
        // A ready image may overlap this fade, but stale artwork is never held indefinitely.
        if (changedMode) NativeArtwork.SetSoftPreview(current, blurred);
        NativeArtwork.SetUrl(current, url);
    }

    private TimeSpan Duration => TimeSpan.FromMilliseconds(motion switch
    {
        MotionMode.Performance => MotionCurve.Performance,
        MotionMode.Off => 0,
        _ => MotionCurve.Wallpaper
    });

    private void Presented()
    {
        var visual = ElementCompositionPreview.GetElementVisual(current);
        visual.StopAnimation("Opacity");
        visual.Opacity = 1;
        if (motion != MotionMode.Off) Fade(current, 0, 1, Duration);
        else ClearPrevious();
    }

    private static void Fade(Image element, float start, float end, TimeSpan duration)
    {
        var visual = ElementCompositionPreview.GetElementVisual(element);
        visual.StopAnimation("Opacity");
        visual.Opacity = end;
        var animation = visual.Compositor.CreateScalarKeyFrameAnimation();
        animation.InsertKeyFrame(0, start);
        animation.InsertKeyFrame(1, end, visual.Compositor.CreateCubicBezierEasingFunction(
            new Vector2(1f / 3, 0), new Vector2(2f / 3, 1)));
        animation.Duration = duration;
        visual.StartAnimation("Opacity", animation);
    }

    private void ClearPrevious()
    {
        cleanup.Stop();
        var visual = ElementCompositionPreview.GetElementVisual(previous);
        visual.StopAnimation("Opacity");
        visual.Opacity = 1;
        previous.Source = null;
    }

    public void Close()
    {
        ClearPrevious();
        NativeArtwork.SetReadyHandler(current, null);
        NativeArtwork.SetUrl(current, null);
        requested = null;
        current.Source = null;
        ElementCompositionPreview.GetElementVisual(current).StopAnimation("Opacity");
    }
}
