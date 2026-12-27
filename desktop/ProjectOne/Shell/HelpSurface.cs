using System;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace SysOne.ProjectOne;

// Local documentation works without network access; no simulated ticket submissions.
internal sealed class HelpSurface : Grid
{
    private sealed record Article(string Title, string Text)
    {
        public override string ToString() => Title;
    }
    private static readonly Article[] Guides =
    {
        new("Getting started", "Use the workspace sidebar or list to open Store, Help, Library or a product. Select a tile with the mouse or keyboard and press Enter. Escape returns to the source. F11 toggles fullscreen."),
        new("Install and open a product", NativeDeployment.Current.IsStable ? "Sign in with your SysOne account, open Library and choose an owned product. Installation and launch require valid ownership and a verified signed package." : "Sign in with a staging account, open Library and choose an owned product. Installation and launch require valid ownership and a verified signed package. If trust is unavailable, installation remains disabled."),
        new("Offline and connection", "Public cached catalog information is display-only. Use Refresh when a connection returns. Account, acquisition and launch actions may require current authorization. Never enter production credentials in staging."),
        new("Product keys", "Redeem an authorized product key in Library. Discount codes alone do not grant ownership. Real-money checkout is disabled."),
        new("Downloads and storage", "Manage queued downloads in Library. Pause or cancel from its controls. Keep the library drive connected, and use the supported storage move and repair options. Never manually delete saves or signed package files."),
        new("Motion and accessibility", "Open Settings to adjust motion, music and UI sound. Windows reduced motion takes precedence. Use F11 to switch between fullscreen and windowed mode."),
        new("Report an issue", "Record the build SHA, Windows version, exact steps, expected and actual behavior. Redact account details, tokens, product keys and private content. Share this evidence with your authorized SysOne support contact. In-app ticket submission is not available in this build.")
    };
    private readonly TextBlock heading = new() { Text = "Help", FontSize = 30,
        FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center };
    private readonly TextBox guideSearch = new() { PlaceholderText = "Search offline guides", MaxLength = 120 };
    private readonly StackPanel guides = new() { Spacing = 16, MaxWidth = 850, HorizontalAlignment = HorizontalAlignment.Left };
    private readonly StackPanel dashboard = new() { Spacing = 12, MaxWidth = 850, HorizontalAlignment = HorizontalAlignment.Stretch,
        Visibility = Visibility.Collapsed };
    private readonly ScrollViewer bodyScroll = new() { VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
    private int hubEpoch;
    public Grid Body { get; } = new() { Padding = new Thickness(24), RowSpacing = 16 };
    public Button BackButton { get; } = new() { Content = "← Back" };
    public HelpSurface()
    {
        Visibility = Visibility.Collapsed;
        Children.Add(Body);
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        var header = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 16 };
        header.Children.Add(BackButton);
        header.Children.Add(heading);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(BackButton, "Help Back");
        var search = guideSearch;
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(search, "Search help");
        var content = guides;
        var list = new ComboBox { Header = "Guides", ItemsSource = Guides, MinWidth = 220 };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(list, "Help guides");
        var article = new TextBlock { TextWrapping = TextWrapping.Wrap, FontSize = 18 };
        list.SelectionChanged += (_, _) => article.Text = list.SelectedItem is Article value ? value.Text : "No matching guides.";
        search.TextChanged += (_, _) =>
        {
            var q = search.Text.Trim();
            list.ItemsSource = Guides.Where(x => x.Title.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                x.Text.Contains(q, StringComparison.OrdinalIgnoreCase)).ToArray();
            list.SelectedIndex = list.Items.Count > 0 ? 0 : -1;
            if (list.SelectedIndex < 0) article.Text = "No matching guides.";
        };
        content.Children.Add(list);
        content.Children.Add(article);
        list.SelectedIndex = 0;
        var stack = new Grid();
        stack.Children.Add(guides); stack.Children.Add(dashboard);
        bodyScroll.Content = stack;
        Grid.SetRow(search, 1); Grid.SetRow(bodyScroll, 2);
        Body.Children.Add(header); Body.Children.Add(search); Body.Children.Add(bodyScroll);
    }

    public void ShowGuides()
    {
        hubEpoch++;
        heading.Text = "Help";
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(BackButton, "Help Back");
        guideSearch.Visibility = guides.Visibility = Visibility.Visible;
        dashboard.Visibility = Visibility.Collapsed;
        dashboard.Children.Clear();
        bodyScroll.ChangeView(null, 0, null, true);
    }

    public void ShowHub(string catalog, bool running, bool trust, string motion, Action openLibrary, Action openSettings)
    {
        var epoch = ++hubEpoch;
        heading.Text = "Smart Hub";
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(BackButton, "Smart Hub Back");
        guideSearch.Visibility = guides.Visibility = Visibility.Collapsed;
        dashboard.Visibility = Visibility.Visible;
        dashboard.Children.Clear();
        dashboard.Children.Add(new TextBlock { Text = "Device overview", FontSize = 18, Opacity = 0.85 });
        TextBlock Card(string label, string value)
        {
            var body = new StackPanel { Spacing = 6 };
            body.Children.Add(new TextBlock { Text = label, FontSize = 13, Opacity = 0.75 });
            var text = new TextBlock { Text = value, FontSize = 21, TextWrapping = TextWrapping.Wrap };
            body.Children.Add(text);
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(text, label);
            dashboard.Children.Add(new Border { Child = body, Padding = new Thickness(16), CornerRadius = new CornerRadius(12),
                BorderThickness = new Thickness(1), BorderBrush = new Microsoft.UI.Xaml.Media.SolidColorBrush(Windows.UI.Color.FromArgb(110, 105, 143, 178)) });
            return text;
        }
        Card("Public catalog", catalog);
        var drive = Card("Windows system drive", "Reading available space…");
        Card("Product session", running ? "Active session" : "No active session");
        Card("Package trust", trust ? "Trust key available" : "Unavailable in this build");
        Card("Motion", motion);
        Card("Snapshot time", DateTimeOffset.Now.ToString("g"));
        var actions = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10 };
        var library = new Button { Content = "Open Library" };
        var settings = new Button { Content = "Open Settings" };
        library.Click += (_, _) => openLibrary();
        settings.Click += (_, _) => openSettings();
        actions.Children.Add(library); actions.Children.Add(settings);
        dashboard.Children.Add(actions);
        bodyScroll.ChangeView(null, 0, null, true);
        _ = ReadDrive();
        async System.Threading.Tasks.Task ReadDrive()
        {
            var result = await System.Threading.Tasks.Task.Run(() =>
            {
                try
                {
                    var root = System.IO.Path.GetPathRoot(Environment.SystemDirectory);
                    if (string.IsNullOrWhiteSpace(root)) return "Unavailable";
                    var disk = new System.IO.DriveInfo(root);
                    if (!disk.IsReady) return "Unavailable";
                    return $"{disk.Name} · {disk.AvailableFreeSpace / 1073741824.0:F1} GiB free of {disk.TotalSize / 1073741824.0:F1} GiB";
                }
                catch (Exception e) when (e is System.IO.IOException or UnauthorizedAccessException or ArgumentException)
                { return "Unavailable"; }
            });
            if (epoch == hubEpoch && dashboard.Visibility == Visibility.Visible) drive.Text = result;
        }
    }

    public void ClearHub()
    {
        hubEpoch++;
        dashboard.Children.Clear();
    }
}
