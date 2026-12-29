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
    private readonly CheckBox hideWallpaper = new() { Content = "Hide Home artwork" };
    private readonly CheckBox compact = new() { Content = "Compact Home tiles" };
    private readonly CheckBox largeText = new() { Content = "Larger Home text" };
    private readonly CheckBox disableBackspace = new() { Content = "Disable Backspace navigation" };
    private readonly ScrollViewer sectionScroll = new() { VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
    private readonly StackPanel[] sections = new StackPanel[5];
    private readonly Button[] sectionButtons = new Button[5];
    private int selectedSection;
    public Grid Body { get; } = new() { Padding = new Thickness(24), RowSpacing = 16 };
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
        Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 13, 21, 40));
        Children.Add(Body);
        var navigation = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 18 };
        navigation.Children.Add(BackButton);
        navigation.Children.Add(new TextBlock { Text = "Settings", FontSize = 30,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center });
        navigation.Children.Add(SaveButton);
        var tabs = new StackPanel { Spacing = 5 };
        var names = new[] { "Display", "Audio", "Storage", "Input", "System" };
        for (int i = 0; i < names.Length; i++)
        {
            var index = i;
            var button = new Button { Content = names[i], MinHeight = 44, HorizontalAlignment = HorizontalAlignment.Stretch, HorizontalContentAlignment = HorizontalAlignment.Left, Padding = new Thickness(14, 8, 14, 8),
                CornerRadius = new CornerRadius(8) };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(button, "Settings " + names[i]);
            button.Click += (_, _) => SelectSection(index);
            sectionButtons[i] = button;
            tabs.Children.Add(button);
            sections[i] = new StackPanel { Spacing = 16, HorizontalAlignment = HorizontalAlignment.Stretch };
        }
        var top = new StackPanel { Spacing = 10 };
        top.Children.Add(navigation);
        var navSearch = new TextBox { PlaceholderText = "Search settings" };
        navSearch.TextChanged += (_, _) =>
        {
            for (var i = 0; i < names.Length; i++)
                sectionButtons[i].Visibility = names[i].Contains(navSearch.Text.Trim(), StringComparison.OrdinalIgnoreCase)
                    ? Visibility.Visible : Visibility.Collapsed;
        };
        var settingsNav = new StackPanel { Spacing = 10 };
        settingsNav.Children.Add(navSearch); settingsNav.Children.Add(tabs);
        var settingsColumns = new Grid { ColumnSpacing = 22 };
        settingsColumns.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(200) });
        settingsColumns.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        settingsColumns.Children.Add(new Border { Background = new SolidColorBrush(Windows.UI.Color.FromArgb(225,23,27,35)), CornerRadius = new CornerRadius(15), Padding = new Thickness(12), Child = new ScrollViewer { Content = settingsNav } });
        var settingsCard = new Border { Background = new SolidColorBrush(Windows.UI.Color.FromArgb(225,23,27,35)), CornerRadius = new CornerRadius(15), Padding = new Thickness(18), Child = sectionScroll };
        Grid.SetColumn(settingsCard, 1); settingsColumns.Children.Add(settingsCard);
        void Heading(int index, string title, string detail)
        {
            sections[index].Children.Add(new TextBlock { Text = title, FontSize = 24,
                FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, TextWrapping = TextWrapping.Wrap });
            sections[index].Children.Add(new TextBlock { Text = detail, TextWrapping = TextWrapping.Wrap, Opacity = 0.85 });
        }
        Heading(0, "Display & accessibility", "Windows reduced motion and high contrast take priority. Home display preferences apply after Save.");
        foreach (var element in new FrameworkElement[] { motion, hideWallpaper, compact, largeText })
            sections[0].Children.Add(element);
        Heading(1, "Sound", "Audio is local to this device. Change the SysOne mix without changing Windows volume.");
        foreach (var element in new FrameworkElement[] { master, ui, notification, music, mute })
            sections[1].Children.Add(element);
        Heading(2, "Storage & downloads", "Manage package resources and public catalog caching. Installed files and saves are not cleared by these settings.");
        foreach (var element in new FrameworkElement[] { remember, pauseDownloads, downloadLimit, chunkCache })
            sections[2].Children.Add(element);
        Heading(3, "Keyboard & navigation", "These shortcuts apply to the native shell, not to running games.");
        sections[3].Children.Add(new TextBlock { Text = "Up / Down   Browse workspace rows\nEnter   Open selected tile\nEsc or Alt+Left   Back\nF11   Fullscreen / windowed\nCtrl+K   Command Center\nCtrl+F   Search workspace",
            TextWrapping = TextWrapping.Wrap });
        sections[3].Children.Add(new TextBlock { Text = "Controller (Windows-supported)\nD-pad / left stick   Navigate\nA / Select   Activate\nB / Back   Return\nMenu   Control Center from Home",
            TextWrapping = TextWrapping.Wrap });
        sections[3].Children.Add(disableBackspace);
        sections[3].Children.Add(new TextBlock { Text = "Backspace always edits text inside search and password fields. Escape remains available when Backspace navigation is disabled.",
            Opacity = 0.85, TextWrapping = TextWrapping.Wrap });
        Heading(4, "System & updates", "Only verified stable updates may be installed. Unsigned staging builds do not offer production updates.");
        sections[4].Children.Add(new TextBlock { Text = "Installed launcher " +
            typeof(SettingsSurface).Assembly.GetName().Version?.ToString(3) + " · Stable update channel", TextWrapping = TextWrapping.Wrap });
        sections[4].Children.Add(UpdateButton);
        sections[4].Children.Add(CancelUpdateButton);
        sections[4].Children.Add(UpdateStatus);
        UpdateStatus.Text = NativeUpdate.Available ? "Check for a signed stable release."
            : "Signed updates are unavailable in this build.";
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetLiveSetting(UpdateStatus,
            Microsoft.UI.Xaml.Automation.Peers.AutomationLiveSetting.Polite);
        Grid.SetRow(settingsColumns, 1);
        Grid.SetRow(Status, 2);
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.Children.Add(top);
        Body.Children.Add(settingsColumns);
        SelectSection(0);
        Body.Children.Add(Status);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(BackButton, "Settings Back");
    }

    public void SelectSection(int index)
    {
        if (index < 0 || index >= sections.Length) return;
        selectedSection = index;
        sectionScroll.Content = sections[index];
        sectionScroll.ChangeView(null, 0, null, true);
        for (var i = 0; i < sectionButtons.Length; i++)
        {
            sectionButtons[i].FontWeight = i == selectedSection ? Microsoft.UI.Text.FontWeights.SemiBold : Microsoft.UI.Text.FontWeights.Normal;
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetHelpText(sectionButtons[i], i == selectedSection ? "Current section" : "Open section");
        }
    }

    public void Load(Preferences preferences)
    {
        SelectSection(0);
        hideWallpaper.IsChecked = preferences.HideHomeWallpaper;
        compact.IsChecked = preferences.CompactHomeTiles;
        largeText.IsChecked = preferences.LargeHomeText;
        disableBackspace.IsChecked = preferences.DisableBackspaceNavigation;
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
        DownloadLimits[Math.Max(0, downloadLimit.SelectedIndex)], ChunkCacheLimits[Math.Max(0, chunkCache.SelectedIndex)], current.HomeSpaces,
        hideWallpaper.IsChecked == true, compact.IsChecked == true, largeText.IsChecked == true,
        disableBackspace.IsChecked == true, current.DockGuideSeen);
}
