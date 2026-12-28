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

// Native, bounded brand effect. Exact local company artwork, no remote pixels,
// background timer, network work or animation when reduced motion is selected.
internal sealed class AuraMark : Grid
{
    private readonly Image image = new() { Stretch = Stretch.Uniform };
    private readonly Image glint = new() { Stretch = Stretch.Uniform, Opacity = 0 };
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
        gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(110, 54, 137, 255), Offset = 0 });
        gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(58, 133, 90, 255), Offset = .55 });
        gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(0, 33, 95, 255), Offset = 1 });
        halo.Fill = gradient;
        Children.Add(halo);
        image.ImageFailed += (_, _) => { if (!fallbackAttempted) { fallbackAttempted = true; image.Source = new BitmapImage(new Uri("ms-appx:///brand.png")); } };
        image.Margin = new Thickness(size * .08);
        // Keep decode memory proportional to native element size.
        image.Source = new BitmapImage(new Uri("ms-appx:///aura-diamond.png")) { DecodePixelWidth = (int)Math.Ceiling(size * 2) };
        Children.Add(image);
        glint.Margin = image.Margin;
        glint.Source = new BitmapImage(new Uri("ms-appx:///aura-glint.png")) { DecodePixelWidth = (int)Math.Ceiling(size * 2) };
        Children.Add(glint);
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
        if (!attached) return;
        var highContrast = new AccessibilitySettings().HighContrast;
        halo.Visibility = highContrast ? Visibility.Collapsed : Visibility.Visible;
        var visual = ElementCompositionPreview.GetElementVisual(halo);
        var crystal = ElementCompositionPreview.GetElementVisual(glint);
        bool animate = useMotion && !highContrast && new UISettings().AnimationsEnabled;
        if (animate == playing) return;
        playing = animate;
        visual.StopAnimation("Opacity");
        visual.Opacity = 1;
        crystal.StopAnimation("Opacity");
        crystal.Opacity = 0;
        if (!animate) return;
        var animation = visual.Compositor.CreateScalarKeyFrameAnimation();
        animation.InsertKeyFrame(0f, .62f);
        animation.InsertKeyFrame(.5f, 1f);
        animation.InsertKeyFrame(1f, .62f);
        animation.Duration = TimeSpan.FromSeconds(4.8);
        animation.IterationBehavior = Microsoft.UI.Composition.AnimationIterationBehavior.Forever;
        visual.StartAnimation("Opacity", animation);
        var sparkle = crystal.Compositor.CreateScalarKeyFrameAnimation();
        sparkle.InsertKeyFrame(0f, 0f);
        sparkle.InsertKeyFrame(.45f, .85f);
        sparkle.InsertKeyFrame(1f, 0f);
        sparkle.Duration = animation.Duration;
        sparkle.IterationBehavior = Microsoft.UI.Composition.AnimationIterationBehavior.Forever;
        crystal.StartAnimation("Opacity", sparkle);
    }

    private void StopAnimation()
    {
        ElementCompositionPreview.GetElementVisual(halo).StopAnimation("Opacity");
        ElementCompositionPreview.GetElementVisual(glint).StopAnimation("Opacity");
        playing = false;
    }

    public void Stop()
    {
        useMotion = false;
        if (attached) Apply();
        else if (playing) StopAnimation();
    }
}
