using System;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.UI;
using Windows.UI.ViewManagement;

namespace SysOne.ProjectOne;

// The approved local GIF plays once. Catalog and account work never wait for it.
internal sealed class BootOverlay : Grid
{
    private readonly Image mark = new() { Width = 307, Height = 307, Stretch = Stretch.Uniform };
    private readonly DispatcherTimer timer = new();
    private readonly DispatcherTimer safety = new();
    private BitmapImage? animatedSource;
    private bool fallbackAttempted;
    private bool started;
    private bool finished;
    public bool IsFinished => finished;
    public event Action? Completed;

    public BootOverlay()
    {
        Background = new SolidColorBrush(Color.FromArgb(255, 5, 10, 19));
        mark.Source = new BitmapImage(new Uri("ms-appx:///brand.png"));
        var content = new StackPanel { Spacing = 18, HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center };
        content.Children.Add(mark);
        content.Children.Add(new TextBlock { Text = "SYSONE", FontSize = 25,
            HorizontalAlignment = HorizontalAlignment.Center });
        Children.Add(content);
        var skip = new Button { Content = "Skip intro", HorizontalAlignment = HorizontalAlignment.Right,
            VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(24) };
        skip.Click += (_, _) => Stop();
        Children.Add(skip);
        timer.Tick += (_, _) => Stop();
        safety.Tick += (_, _) => Stop();
        safety.Interval = TimeSpan.FromSeconds(2.5);
        safety.Start();
        mark.ImageOpened += (_, _) =>
        {
            if (finished || !started || animatedSource is null || !ReferenceEquals(mark.Source, animatedSource)) return;
            timer.Interval = TimeSpan.FromMilliseconds(1250);
            timer.Start();
        };
        mark.ImageFailed += (_, _) =>
        {
            if (finished) return;
            if (fallbackAttempted) { Stop(); return; }
            fallbackAttempted = true;
            animatedSource = null;
            mark.Source = new BitmapImage(new Uri("ms-appx:///brand.png"));
            timer.Interval = TimeSpan.FromMilliseconds(120);
            timer.Start();
        };
    }

    public void Start(MotionMode mode)
    {
        if (started || finished) return;
        started = true;
        var animate = mode != MotionMode.Off && new UISettings().AnimationsEnabled;
        if (animate)
        {
            animatedSource = new BitmapImage(new Uri("ms-appx:///instant.gif")) { AutoPlay = true };
            mark.Source = animatedSource;
        }
        else
        {
            timer.Interval = TimeSpan.FromMilliseconds(120);
            timer.Start();
        }
    }

    public void Stop()
    {
        if (finished) return;
        finished = true;
        timer.Stop();
        safety.Stop();
        animatedSource = null;
        mark.Source = null;
        if (Parent is Panel parent) parent.Children.Remove(this);
        Completed?.Invoke();
    }
}
