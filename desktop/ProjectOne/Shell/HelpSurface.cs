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
        new("Getting started", "Use the Home carousel to open Store, Help, Library or a product. Select a tile with the mouse or keyboard and press Enter. Escape returns to the source. F11 toggles fullscreen."),
        new("Install and open a product", "Sign in with a staging account, open Library and choose an owned product. Installation and launch require valid ownership and a verified signed package. If trust is unavailable, installation remains disabled."),
        new("Offline and connection", "Public cached catalog information is display-only. Use Refresh when a connection returns. Account, acquisition and launch actions may require current authorization. Never enter production credentials in staging."),
        new("Product keys", "Redeem an authorized product key in Library. Discount codes alone do not grant ownership. Real-money checkout is disabled."),
        new("Downloads and storage", "Manage queued downloads in Library. Pause or cancel from its controls. Keep the library drive connected, and use the supported storage move and repair options. Never manually delete saves or signed package files."),
        new("Motion and accessibility", "Open Settings to adjust motion, music and UI sound. Windows reduced motion takes precedence. Use F11 to switch between fullscreen and windowed mode."),
        new("Report an issue", "Record the staging build SHA, Windows version, exact steps, expected and actual behavior. Redact account details, tokens, product keys and private content. Share this evidence with your authorized SysOne support contact. In-app ticket submission is not available in this build.")
    };
    public Grid Body { get; } = new() { Padding = new Thickness(32), RowSpacing = 16 };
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
        header.Children.Add(new TextBlock { Text = "Help", FontSize = 30, FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            VerticalAlignment = VerticalAlignment.Center });
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(BackButton, "Help Back");
        var search = new TextBox { PlaceholderText = "Search offline guides", MaxLength = 120 };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(search, "Search help");
        var content = new StackPanel { Spacing = 16, MaxWidth = 850, HorizontalAlignment = HorizontalAlignment.Left };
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
        var scroll = new ScrollViewer { Content = content, VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
        Grid.SetRow(search, 1); Grid.SetRow(scroll, 2);
        Body.Children.Add(header); Body.Children.Add(search); Body.Children.Add(scroll);
    }
}
