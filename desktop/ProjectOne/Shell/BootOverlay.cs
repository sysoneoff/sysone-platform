using System;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.UI;
using Windows.UI.ViewManagement;

namespace SysOne.ProjectOne;

// Local AURA crystal appears immediately. Catalog/account work never waits
// for the short introduction, and users may skip it at any time.
internal sealed class BootOverlay : Grid
{
    private readonly AuraMark mark = new(230);
    private readonly DispatcherTimer timer = new();
    private readonly DispatcherTimer safety = new();
    private bool started;
    private bool finished;
    public bool IsFinished => finished;
    public event Action? Completed;

    public BootOverlay()
    {
        Background = new SolidColorBrush(Color.FromArgb(255, 7, 13, 27));
        if (new AccessibilitySettings().HighContrast)
            Background = new SolidColorBrush(new UISettings().GetColorValue(UIColorType.Background));
        var content = new StackPanel { Spacing = 12, HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center };
        content.Children.Add(mark);
        content.Children.Add(new TextBlock { Text = "S Y S O N E", FontSize = 28,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, HorizontalAlignment = HorizontalAlignment.Center });
        content.Children.Add(new TextBlock { Text = "A U R A", FontSize = 14, Opacity = .9,
            HorizontalAlignment = HorizontalAlignment.Center });
        Children.Add(content);
        var skip = new Button { Content = "Skip intro", HorizontalAlignment = HorizontalAlignment.Right,
            VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(24) };
        skip.Click += (_, _) => Stop();
        Children.Add(skip);
        timer.Tick += (_, _) => Stop();
        safety.Tick += (_, _) => Stop();
        safety.Interval = TimeSpan.FromSeconds(2);
        safety.Start();
    }

    public void Start(MotionMode mode)
    {
        if (started || finished) return;
        started = true;
        var animate = (mode is MotionMode.Balanced or MotionMode.Max) && new UISettings().AnimationsEnabled &&
            !new AccessibilitySettings().HighContrast;
        mark.SetMotion(animate);
        timer.Interval = TimeSpan.FromMilliseconds(animate ? 1000 : 100);
        timer.Start();
    }

    public void Stop()
    {
        if (finished) return;
        finished = true;
        timer.Stop();
        safety.Stop();
        mark.Stop();
        if (Parent is Panel parent) parent.Children.Remove(this);
        Completed?.Invoke();
    }
}
