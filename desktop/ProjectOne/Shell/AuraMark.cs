using System;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using Windows.UI;
using Windows.UI.ViewManagement;

namespace SysOne.ProjectOne;

// Exact packaged Purple Crystal. The only animated layer is a bounded
// ambient halo; the artwork itself is never distorted or covered by old glint.
internal sealed class AuraMark : Grid
{
    private readonly Image image = new() { Stretch = Stretch.Uniform };
    private readonly Ellipse halo = new() { IsHitTestVisible = false };
    private bool useMotion;
    private bool attached;
    private bool playing;
    private bool fallbackAttempted;
    public AuraMark(double size)
    {
        Width = Height = size;
        HorizontalAlignment = HorizontalAlignment.Center;
        VerticalAlignment = VerticalAlignment.Center;
        IsHitTestVisible = false;
        var gradient = new RadialGradientBrush
        {
            GradientOrigin = new Windows.Foundation.Point(.48, .48),
            Center = new Windows.Foundation.Point(.5, .5),
            RadiusX = .5,
            RadiusY = .5
        };
        gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(83, 105, 140, 255), Offset = 0 });
        gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(65, 151, 104, 237), Offset = .55 });
        gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(0, 151, 104, 237), Offset = 1 });
        halo.Fill = gradient;
        // Small brand marks should be crisp, not surrounded by a distracting glow.
        if (size >= 100) Children.Add(halo);
        image.ImageFailed += (_, _) => { if (!fallbackAttempted) { fallbackAttempted = true; image.Source = new BitmapImage(new Uri("ms-appx:///brand.png")); } };
        image.Margin = new Thickness(size * .04);
        image.Source = new BitmapImage(new Uri("ms-appx:///aura-diamond.png")) { DecodePixelWidth = Math.Min(768, (int)Math.Ceiling(size * 2)) };
        Children.Add(image);
        Loaded += (_, _) => { attached = true; Apply(); };
        Unloaded += (_, _) => { StopAnimation(); attached = false; };
    }

    public void SetMotion(bool enabled)
    {
        useMotion = enabled;
        Apply();
    }

    private void Apply()
    {
        if (!attached || !Children.Contains(halo)) return;
        var highContrast = new AccessibilitySettings().HighContrast;
        halo.Visibility = highContrast ? Visibility.Collapsed : Visibility.Visible;
        bool animate = useMotion && !highContrast && new UISettings().AnimationsEnabled && Visibility == Visibility.Visible;
        if (animate == playing) return;
        StopAnimation();
        if (!animate) return;
        var visual = ElementCompositionPreview.GetElementVisual(halo);
        var animation = visual.Compositor.CreateScalarKeyFrameAnimation();
        animation.InsertKeyFrame(0f, .65f);
        animation.InsertKeyFrame(.5f, 1f);
        animation.InsertKeyFrame(1f, .65f);
        animation.Duration = TimeSpan.FromSeconds(7);
        animation.IterationBehavior = Microsoft.UI.Composition.AnimationIterationBehavior.Forever;
        visual.StartAnimation("Opacity", animation);
        playing = true;
    }

    private void StopAnimation()
    {
        if (!playing) return;
        var visual = ElementCompositionPreview.GetElementVisual(halo);
        visual.StopAnimation("Opacity");
        visual.Opacity = 1;
        playing = false;
    }

    public void Stop()
    {
        useMotion = false;
        StopAnimation();
    }
}
