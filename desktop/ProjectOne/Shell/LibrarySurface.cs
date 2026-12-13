using System;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace SysOne.ProjectOne;

internal sealed class LibrarySurface : Grid
{
    public Grid Body { get; } = new() { Padding = new Thickness(32), RowSpacing = 18 };
    public Button BackButton { get; } = new() { Content = "← Back" };
    public Button ActionButton { get; } = new() { Content = "Sign in" };
    private readonly TextBlock heading = new() { Text = "Library", FontSize = 42,
        FontWeight = Microsoft.UI.Text.FontWeights.SemiBold };
    private readonly TextBlock status = new() { TextWrapping = TextWrapping.Wrap, Opacity = 0.8 };
    private readonly ListView products = new() { SelectionMode = ListViewSelectionMode.None };
    public event Action<OwnedProduct>? InstallRequested;
    private bool installing;

    public LibrarySurface()
    {
        Visibility = Visibility.Collapsed;
        Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 13, 25, 41));
        Children.Add(Body);
        var navigation = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 18 };
        navigation.Children.Add(BackButton);
        navigation.Children.Add(new TextBlock { Text = "Library", FontSize = 30,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center });
        navigation.Children.Add(ActionButton);
        var intro = new StackPanel { Spacing = 12, VerticalAlignment = VerticalAlignment.Center };
        intro.Children.Add(new TextBlock { Text = "SYSONE · LIBRARY", FontSize = 13, Opacity = 0.75 });
        intro.Children.Add(heading);
        intro.Children.Add(status);
        Grid.SetRow(intro, 1);
        Grid.SetRow(products, 2);
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        Body.Children.Add(navigation);
        Body.Children.Add(intro);
        Body.Children.Add(products);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(BackButton, "Library Back");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(products, "Owned products");
    }

    public void Loading()
    {
        heading.Text = "Library";
        status.Text = "Checking your staging account…";
        products.ItemsSource = null;
        ActionButton.IsEnabled = false;
    }

    public void Guest()
    {
        heading.Text = "Your Library";
        status.Text = "Sign in to view owned products. Public Store remains available without an account.";
        products.ItemsSource = null;
        ActionButton.Content = "Sign in";
        ActionButton.IsEnabled = true;
    }

    public void Show(string name, OwnedProduct[] owned, string[] installed, bool trustAvailable)
    {
        heading.Text = name + " · Library";
        var present = installed.ToHashSet(StringComparer.Ordinal);
        products.ItemsSource = owned.Select(product =>
        {
            var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 18 };
            row.Children.Add(new TextBlock { Text = product.Name + " · " + (product.Runtime ?? "Compatibility unknown"),
                MinWidth = 280, VerticalAlignment = VerticalAlignment.Center, TextWrapping = TextWrapping.Wrap });
            var hasPackage = present.Contains(product.Product);
            var eligible = !hasPackage && trustAvailable &&
                (product.Runtime is "windows.exe/1" or "web/1" or "native.canvas/1");
            var install = new Button { Content = hasPackage ? "Installed" : "Install",
                Tag = eligible, IsEnabled = !installing && eligible };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(install, "Install " + product.Name);
            install.Click += (_, _) => InstallRequested?.Invoke(product);
            row.Children.Add(install);
            return row;
        }).ToArray();
        status.Text = owned.Length == 0 ? "Your library is empty." : $"{owned.Length} owned products";
        if (!trustAvailable && owned.Length > 0) status.Text += " · Signed package trust unavailable on this device.";
        ActionButton.Content = "Manage Library / Redeem Code";
        ActionButton.IsEnabled = true;
    }

    public void SetInstalling(bool active, PackageProgress? progress = null)
    {
        installing = active;
        if (active)
        {
            status.Text = progress is null ? "Preparing signed package…" :
                progress.Total > 0 ? $"Installing · {progress.Done * 100 / progress.Total}% · {progress.Phase}" :
                "Installing · " + progress.Phase;
        }
        foreach (var row in products.ItemsSource?.OfType<StackPanel>() ?? Enumerable.Empty<StackPanel>())
            if (row.Children.LastOrDefault() is Button button && button.Content?.ToString() == "Install")
                button.IsEnabled = !active && button.Tag is true;
    }

    public void InstallFailed() => status.Text = "Install failed. Check your connection, disk space and package trust, then retry.";

    public void Failure()
    {
        heading.Text = "Library unavailable";
        status.Text = "Account request failed. Reopen Library to retry. Public Store remains available.";
        products.ItemsSource = null;
        ActionButton.Content = "Retry sign in";
        ActionButton.IsEnabled = true;
    }
}
