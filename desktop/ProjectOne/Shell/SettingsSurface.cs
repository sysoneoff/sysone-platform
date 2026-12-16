using System;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace SysOne.ProjectOne;

internal sealed class SettingsSurface : Grid
{
    private static readonly MotionMode[] Modes = { MotionMode.Off, MotionMode.Performance, MotionMode.Balanced, MotionMode.Max };
    private readonly ComboBox motion = new() { Header = "Motion", ItemsSource = new[] { "Off", "Performance", "Balanced", "Max" } };
    private readonly CheckBox remember = new() { Content = "Keep a public catalog copy for seven days" };
    private static readonly int[] DownloadLimits = { 0, 1, 4, 16 };
    private readonly ComboBox downloadLimit = new() { Header = "Download speed limit for new jobs",
        ItemsSource = new[] { "Unlimited", "1 MiB/s", "4 MiB/s", "16 MiB/s" } };
    private static readonly int[] ChunkCacheLimits = { 0, 512, 2048 };
    private readonly ComboBox chunkCache = new() { Header = "Chunk cache per product after install or repair",
        ItemsSource = new[] { "Unlimited", "512 MiB", "2 GiB" } };
    private readonly CheckBox pauseDownloads = new() { Content = "Pause SysOne downloads when opening a product" };
    private readonly Slider master = Level("Master volume");
    private readonly Slider ui = Level("UI sounds");
    private readonly Slider notification = Level("Notifications");
    private readonly Slider music = Level("Ambient music");
    private readonly CheckBox mute = new() { Content = "Mute SysOne sounds" };
    public Grid Body { get; } = new() { Padding = new Thickness(32), RowSpacing = 16 };
    public Button BackButton { get; } = new() { Content = "← Back" };
    public Button SaveButton { get; } = new() { Content = "Save settings" };
    public Button UpdateButton { get; } = new() { Content = "Check signed updates", IsEnabled = NativeUpdate.Available };
    public Button CancelUpdateButton { get; } = new() { Content = "Cancel update check", Visibility = Visibility.Collapsed };
    public TextBlock UpdateStatus { get; } = new() { TextWrapping = TextWrapping.Wrap };
    public TextBlock Status { get; } = new() { TextWrapping = TextWrapping.Wrap };

    private static Slider Level(string name) => new() { Header = name, Minimum = 0, Maximum = 100, StepFrequency = 5 };

    public SettingsSurface()
    {
        Visibility = Visibility.Collapsed;
        Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 13, 25, 41));
        Children.Add(Body);
        var navigation = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 18 };
        navigation.Children.Add(BackButton);
        navigation.Children.Add(new TextBlock { Text = "Settings", FontSize = 30,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center });
        navigation.Children.Add(SaveButton);
        var form = new StackPanel { Spacing = 16, MaxWidth = 720, HorizontalAlignment = HorizontalAlignment.Left };
        form.Children.Add(new TextBlock { Text = "Motion & sound", FontSize = 24 });
        form.Children.Add(new TextBlock { Text = "Windows reduced motion takes priority. Audio is local to this device.",
            TextWrapping = TextWrapping.Wrap, Opacity = 0.78 });
        form.Children.Add(motion);
        form.Children.Add(remember);
        form.Children.Add(pauseDownloads);
        form.Children.Add(master);
        form.Children.Add(ui);
        form.Children.Add(notification);
        form.Children.Add(music);
        form.Children.Add(mute);
        form.Children.Add(new TextBlock { Text = "Downloads & updates", FontSize = 24 });
        form.Children.Add(downloadLimit);
        form.Children.Add(chunkCache);
        form.Children.Add(new TextBlock { Text = "Installed launcher " +
            typeof(SettingsSurface).Assembly.GetName().Version?.ToString(3) + " · Stable update channel" });
        form.Children.Add(UpdateButton);
        form.Children.Add(CancelUpdateButton);
        form.Children.Add(UpdateStatus);
        UpdateStatus.Text = NativeUpdate.Available ? "Check for a signed stable release."
            : "Signed updates are unavailable in this build.";
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetLiveSetting(UpdateStatus,
            Microsoft.UI.Xaml.Automation.Peers.AutomationLiveSetting.Polite);
        var scroll = new ScrollViewer { Content = form, VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
        Grid.SetRow(scroll, 1);
        Grid.SetRow(Status, 2);
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.Children.Add(navigation);
        Body.Children.Add(scroll);
        Body.Children.Add(Status);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(BackButton, "Settings Back");
    }

    public void Load(Preferences preferences)
    {
        downloadLimit.SelectedIndex = Math.Max(0, Array.IndexOf(DownloadLimits, preferences.DownloadLimitMiB));
        chunkCache.SelectedIndex = Math.Max(0, Array.IndexOf(ChunkCacheLimits, preferences.RetainedChunkCacheMiB));
        motion.SelectedIndex = Array.IndexOf(Modes, preferences.Motion);
        remember.IsChecked = preferences.RememberCatalog;
        pauseDownloads.IsChecked = preferences.PauseDownloadsForProduct;
        var sound = preferences.Sound ?? new SoundPreferences();
        master.Value = sound.Master * 100;
        ui.Value = sound.Ui * 100;
        notification.Value = sound.Notification * 100;
        music.Value = sound.Music * 100;
        mute.IsChecked = sound.Muted;
        Status.Text = "";
    }

    public Preferences Read(Preferences current) => new(Modes[Math.Clamp(motion.SelectedIndex, 0, Modes.Length - 1)],
        remember.IsChecked == true,
        new SoundPreferences(master.Value / 100, ui.Value / 100, mute.IsChecked == true,
            notification.Value / 100, music.Value / 100), pauseDownloads.IsChecked == true, current.ProductProfiles,
        DownloadLimits[Math.Max(0, downloadLimit.SelectedIndex)], ChunkCacheLimits[Math.Max(0, chunkCache.SelectedIndex)], current.HomeSpaces);
}
