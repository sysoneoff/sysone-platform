using System;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Hosting;
using Windows.UI.ViewManagement;

namespace SysOne.ProjectOne;

internal enum MotionMode { Off, Performance, Balanced, Max }

internal sealed class Transition
{
    private readonly UISettings settings = new();

    // Composition changes opacity without scaling text or blocking navigation.
    public void Reveal(FrameworkElement surface, MotionMode mode)
    {
        var visual = ElementCompositionPreview.GetElementVisual(surface);
        visual.StopAnimation("Opacity");
        visual.Opacity = 1;
        if (mode == MotionMode.Off || !settings.AnimationsEnabled) return;
        var fade = visual.Compositor.CreateScalarKeyFrameAnimation();
        fade.InsertKeyFrame(0, 0.65f);
        fade.InsertKeyFrame(1, 1);
        fade.Duration = TimeSpan.FromMilliseconds(mode == MotionMode.Performance ? 90 : 160);
        visual.StartAnimation("Opacity", fade);
    }
}
