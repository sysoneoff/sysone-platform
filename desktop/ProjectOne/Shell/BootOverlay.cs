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
    private bool started;
    private bool finished;
    public bool IsFinished => finished;
    public event Action? Completed;

    public BootOverlay()
    {
        Background = new SolidColorBrush(Color.FromArgb(255, 5, 10, 19));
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
        timer.Interval = TimeSpan.FromSeconds(2.5);
        timer.Start();
    }

    public void Start(MotionMode mode)
    {
        if (started || finished) return;
        started = true;
        timer.Stop();
        var animate = mode != MotionMode.Off && new UISettings().AnimationsEnabled;
        mark.Source = new BitmapImage(new Uri(animate ? "ms-appx:///instant.gif" : "ms-appx:///brand.png"))
        {
            AutoPlay = animate
        };
        timer.Interval = TimeSpan.FromMilliseconds(animate ? 1250 : 120);
        timer.Start();
    }

    public void Stop()
    {
        if (finished) return;
        finished = true;
        timer.Stop();
        mark.Source = null;
        if (Parent is Panel parent) parent.Children.Remove(this);
        Completed?.Invoke();
    }
}
