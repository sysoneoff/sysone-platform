using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace SysOne.ProjectOne;

internal sealed class LibrarySurface : Grid
{
    public Grid Body { get; } = new() { Padding = new Thickness(24), RowSpacing = 18 };
    public Button BackButton { get; } = new() { Content = "← Back" };
    public Button ActionButton { get; } = new() { Content = "Sign in" };
    public Button MoveButton { get; } = new() { Content = "Move library", Visibility = Visibility.Collapsed };
    public Button CleanupButton { get; } = new() { Content = "Review unused package files", Visibility = Visibility.Collapsed };
    public Button CancelMoveButton { get; } = new() { Content = "Cancel move", Visibility = Visibility.Collapsed };
    public Button StopButton { get; } = new() { Content = "Close product", Visibility = Visibility.Collapsed };
    public Button SwitchButton { get; } = new() { Content = "Return to product", Visibility = Visibility.Collapsed };
    public Button AchievementsButton { get; } = new() { Content = "Achievements", Visibility = Visibility.Collapsed };
    private readonly TextBlock sessionDetails = new() { Visibility = Visibility.Collapsed, TextWrapping = TextWrapping.Wrap };
    private readonly TextBlock heading = new() { Text = "Library", FontSize = 28,
        FontWeight = Microsoft.UI.Text.FontWeights.SemiBold };
    private readonly TextBlock status = new() { TextWrapping = TextWrapping.Wrap, Opacity = 0.8 };
    private readonly TextBlock storage = new() { TextWrapping = TextWrapping.Wrap };
    private readonly ListView products = new() { SelectionMode = ListViewSelectionMode.None };
    private readonly TextBox query = new() { PlaceholderText = "Search owned products", MaxLength = 120, MinWidth = 180 };
    private readonly ComboBox installFilter = new() { Header = "Installation", ItemsSource = new[] { "All owned", "Installed", "Not installed" }, SelectedIndex = 0, MinWidth = 135 };
    private readonly ComboBox sort = new() { Header = "Order", ItemsSource = new[] { "Name A–Z", "Name Z–A" }, SelectedIndex = 0, MinWidth = 120 };
    private readonly TextBlock resultCount = new() { TextWrapping = TextWrapping.Wrap, Opacity = 0.8 };
    private readonly Dictionary<string, FrameworkElement> productRows = new(StringComparer.Ordinal);
    private OwnedProduct[] currentOwned = Array.Empty<OwnedProduct>();
    private string[] currentInstalled = Array.Empty<string>();
    private string? filterAccount;
    public event Action<OwnedProduct>? InstallRequested;
    public event Action<OwnedProduct>? ScheduleRequested;
    public event Action<OwnedProduct>? VersionsRequested;
    public event Action<OwnedProduct>? UninstallRequested;
    public event Action<OwnedProduct>? OpenRequested;
    public event Action<string, string>? DownloadActionRequested;
    public event Action<string, string, string>? ProfileRequested;
    public event Action? MoveStorageRequested;
    private bool runtimeActive;
    private bool storageMoving;
    private bool storageAvailable;
    private readonly List<ComboBox> profileChoices = new();
    private readonly List<Button> versionButtons = new();
    private readonly Dictionary<string, (Button Action, Button Cancel, Button Repair, Button Schedule, Button Uninstall, TextBlock Progress, string Name, bool CanRepair, string DefaultAction, string DefaultLabel)> queueButtons = new(StringComparer.Ordinal);

    public LibrarySurface()
    {
        Visibility = Visibility.Collapsed;
        Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 13, 21, 40));
        Children.Add(Body);
        var navigation = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 18 };
        navigation.Children.Add(BackButton);
        navigation.Children.Add(new TextBlock { Text = "Library", FontSize = 30,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center });
        navigation.Children.Add(ActionButton);
        navigation.Children.Add(MoveButton);
        navigation.Children.Add(CancelMoveButton);
        navigation.Children.Add(StopButton);
        var intro = new StackPanel { Spacing = 6, VerticalAlignment = VerticalAlignment.Top };
        intro.Children.Add(new TextBlock { Text = "SYSONE AURA / LIBRARY", FontSize = 13, Opacity = 0.75 });
        intro.Children.Add(heading);
        intro.Children.Add(status);
        intro.Children.Add(sessionDetails);
        intro.Children.Add(storage);
        var actions = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        actions.Children.Add(SwitchButton);
        actions.Children.Add(AchievementsButton);
        actions.Children.Add(CleanupButton);
        intro.Children.Add(new ScrollViewer { Content = actions, HorizontalScrollMode = ScrollMode.Enabled,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Hidden, VerticalScrollMode = ScrollMode.Disabled,
            VerticalScrollBarVisibility = ScrollBarVisibility.Disabled });
        var filters = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, VerticalAlignment = VerticalAlignment.Center };
        filters.Children.Add(query);
        filters.Children.Add(installFilter);
        filters.Children.Add(sort);
        var clear = new Button { Content = "Reset filters", VerticalAlignment = VerticalAlignment.Bottom };
        clear.Click += (_, _) => { query.Text = ""; installFilter.SelectedIndex = 0; sort.SelectedIndex = 0; };
        filters.Children.Add(clear);
        intro.Children.Add(new ScrollViewer { Content = filters, HorizontalScrollMode = ScrollMode.Enabled,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollMode = ScrollMode.Disabled,
            VerticalScrollBarVisibility = ScrollBarVisibility.Disabled });
        intro.Children.Add(resultCount);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(query, "Search Library");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(installFilter, "Library installation filter");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(sort, "Library order");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(resultCount, "Library results");
        query.TextChanged += (_, _) => FilterRows();
        installFilter.SelectionChanged += (_, _) => FilterRows();
        sort.SelectionChanged += (_, _) => FilterRows();
        Grid.SetRow(intro, 1);
        Grid.SetRow(products, 2);
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Body.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        Body.Children.Add(new ScrollViewer { Content = navigation, HorizontalScrollMode = ScrollMode.Enabled,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollMode = ScrollMode.Disabled,
            VerticalScrollBarVisibility = ScrollBarVisibility.Disabled });
        Body.Children.Add(intro);
        Body.Children.Add(products);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(BackButton, "Library Back");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(products, "Owned products");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(StopButton, "Close running product");
        MoveButton.Click += (_, _) => MoveStorageRequested?.Invoke();
    }

    public new void Loading()
    {
        heading.Text = "Library";
        status.Text = NativeDeployment.Current.IsStable ? "Checking your SysOne account…" : "Checking your staging account…";
        ClearRows();
        queueButtons.Clear();
        profileChoices.Clear();
        versionButtons.Clear();
        storage.Text = "";
        ActionButton.IsEnabled = false;
        MoveButton.Visibility = Visibility.Collapsed;
        CleanupButton.Visibility = Visibility.Collapsed;
        AchievementsButton.Visibility = Visibility.Collapsed;
    }

    public void Guest()
    {
        filterAccount = null;
        query.Text = "";
        heading.Text = "Your Library";
        status.Text = "Sign in to view owned products. Public Store remains available without an account.";
        ClearRows();
        queueButtons.Clear();
        profileChoices.Clear();
        versionButtons.Clear();
        storage.Text = "";
        ActionButton.Content = "Sign in";
        ActionButton.IsEnabled = true;
        MoveButton.Visibility = Visibility.Collapsed;
        CleanupButton.Visibility = Visibility.Collapsed;
        AchievementsButton.Visibility = Visibility.Collapsed;
    }

    public void Show(string accountId, string name, OwnedProduct[] owned, string[] installed, bool trustAvailable,
        LibraryStorage? location, Preferences preferences)
    {
        heading.Text = name + " · Library";
        AchievementsButton.Visibility = Visibility.Visible;
        ShowStorage(location);
        queueButtons.Clear();
        profileChoices.Clear();
        versionButtons.Clear();
        ClearRows();
        if (filterAccount != accountId)
        {
            query.Text = "";
            installFilter.SelectedIndex = 0;
            sort.SelectedIndex = 0;
            filterAccount = accountId;
        }
        currentOwned = owned.GroupBy(p => p.Product, StringComparer.Ordinal).Select(g => g.First()).ToArray();
        currentInstalled = installed;
        var present = installed.ToHashSet(StringComparer.Ordinal);
        foreach (var product in currentOwned)
        {
            var item = new StackPanel { Spacing = 6, Margin = new Thickness(0, 4, 0, 12) };
            var card = new Border { Child = item, Padding = new Thickness(14, 8, 14, 8), CornerRadius = new CornerRadius(10),
                BorderThickness = new Thickness(1), BorderBrush = new SolidColorBrush(Windows.UI.Color.FromArgb(100, 98, 135, 172)) };
            var productStatus = new TextBlock { TextWrapping = TextWrapping.Wrap, Opacity = 0.8 };
            item.Children.Add(new TextBlock { Text = product.Name, FontSize = 18,
                FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, TextWrapping = TextWrapping.Wrap });
            item.Children.Add(new TextBlock { Text = (present.Contains(product.Product) ? "Installed" : "Not installed") +
                " · " + (product.Runtime ?? "Compatibility unknown"), FontSize = 12, Opacity = 0.8, TextWrapping = TextWrapping.Wrap });
            item.Children.Add(productStatus);
            var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12, VerticalAlignment = VerticalAlignment.Center };
            var hasPackage = present.Contains(product.Product);
            var canOpen = storageAvailable && hasPackage && product.Runtime is ("windows.exe/1" or "web/1" or "native.canvas/1");
            var canInstall = storageAvailable && !hasPackage && trustAvailable &&
                (product.Runtime is "windows.exe/1" or "web/1" or "native.canvas/1");
            var action = new Button { Content = canOpen ? "Open" : hasPackage ? "Installed" : "Install",
                Tag = canOpen ? "open" : canInstall ? "install" : "disabled",
                IsEnabled = !runtimeActive && !storageMoving && (canOpen || canInstall) };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(action,
                (canOpen ? "Open " : "Install ") + product.Name);
            action.Click += (_, _) =>
            {
                switch (action.Tag as string)
                {
                    case "open": OpenRequested?.Invoke(product); break;
                    case "install": InstallRequested?.Invoke(product); break;
                    case "pause": DownloadActionRequested?.Invoke(product.Product, "pause"); break;
                    case "resume": DownloadActionRequested?.Invoke(product.Product, "resume"); break;
                }
            };
            row.Children.Add(action);
            var profile = new ComboBox { Header = "Resource profile", ItemsSource = SireProfile.Names,
                SelectedItem = preferences.ProfileFor(accountId, product.Product), MinWidth = 135,
                IsEnabled = !runtimeActive && !storageMoving };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(profile, "Resource profile for " + product.Name);
            profile.SelectionChanged += (_, _) =>
            {
                if (profile.SelectedItem is string selected &&
                    selected != preferences.ProfileFor(accountId, product.Product))
                    ProfileRequested?.Invoke(accountId, product.Product, selected);
            };
            row.Children.Add(profile);
            profileChoices.Add(profile);
            var repair = new Button { Content = "Verify / Repair", IsEnabled = hasPackage && trustAvailable && !runtimeActive && !storageMoving,
                Visibility = hasPackage ? Visibility.Visible : Visibility.Collapsed };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(repair, "Verify or repair " + product.Name);
            repair.Click += (_, _) => InstallRequested?.Invoke(product);
            row.Children.Add(repair);
            var schedule = new Button { Content = "Schedule update", Visibility = repair.Visibility,
                IsEnabled = repair.IsEnabled };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(schedule, "Schedule update for " + product.Name);
            schedule.Click += (_, _) => ScheduleRequested?.Invoke(product);
            row.Children.Add(schedule);
            var versions = new Button { Content = "Versions", Visibility = repair.Visibility, IsEnabled = repair.IsEnabled };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(versions, "Versions for " + product.Name);
            versions.Click += (_, _) => VersionsRequested?.Invoke(product);
            versionButtons.Add(versions);
            row.Children.Add(versions);
            var uninstall = new Button { Content = "Uninstall", IsEnabled = hasPackage && !runtimeActive && !storageMoving,
                Visibility = hasPackage ? Visibility.Visible : Visibility.Collapsed };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(uninstall, "Uninstall " + product.Name);
            uninstall.Click += (_, _) => UninstallRequested?.Invoke(product);
            row.Children.Add(uninstall);
            var cancel = new Button { Content = "Cancel download", Visibility = Visibility.Collapsed };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(cancel, "Cancel " + product.Name + " download");
            cancel.Click += (_, _) => DownloadActionRequested?.Invoke(product.Product, "cancel");
            row.Children.Add(cancel);
            queueButtons[product.Product] = (action, cancel, repair, schedule, uninstall, productStatus, product.Name, trustAvailable,
                action.Tag as string ?? "disabled", action.Content.ToString()!);
            item.Children.Add(new ScrollViewer { Content = row, HorizontalScrollMode = ScrollMode.Enabled,
                HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollMode = ScrollMode.Disabled });
            productRows[product.Product] = card;
        }
        FilterRows();
        status.Text = currentOwned.Length == 0 ? "Your library is empty." : $"{currentOwned.Length} owned products";
        if (!trustAvailable && owned.Length > 0) status.Text += " · Signed package trust unavailable on this device.";
        ActionButton.Content = "Manage Library / Redeem Code";
        ActionButton.IsEnabled = true;
        MoveButton.Visibility = Visibility.Visible;
        CleanupButton.Visibility = Visibility.Visible;
        MoveButton.IsEnabled = storageAvailable && !runtimeActive && !storageMoving;
    }

    private void ClearRows()
    {
        products.ItemsSource = null;
        productRows.Clear();
        currentOwned = Array.Empty<OwnedProduct>();
        currentInstalled = Array.Empty<string>();
        resultCount.Text = "";
    }

    private void FilterRows()
    {
        if (productRows.Count == 0)
        {
            products.ItemsSource = null;
            resultCount.Text = "";
            return;
        }
        var visible = LibraryProjection.Filter(currentOwned, currentInstalled, query.Text,
            Math.Max(0, installFilter.SelectedIndex), Math.Max(0, sort.SelectedIndex));
        // Preserve existing row controls and download action state while filtering.
        products.ItemsSource = visible.Select(p => productRows[p.Product]).ToArray();
        resultCount.Text = visible.Length == 0 ? "No matching owned products." :
            $"{visible.Length} of {currentOwned.Length} owned · {currentOwned.Count(p => currentInstalled.Contains(p.Product, StringComparer.Ordinal))} installed";
    }

    public void ApplyQueue(NativeDownloadJob[] jobs)
    {
        foreach (var (_, pair) in queueButtons)
        {
            pair.Progress.Text = "";
            pair.Progress.Visibility = Visibility.Collapsed;
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(pair.Action, pair.DefaultLabel + " " + pair.Name);
            pair.Action.Tag = pair.DefaultAction;
            pair.Action.Content = pair.DefaultLabel;
            pair.Action.IsEnabled = !runtimeActive && !storageMoving && pair.DefaultAction != "disabled";
            pair.Cancel.Visibility = Visibility.Collapsed;
            pair.Repair.IsEnabled = pair.CanRepair && !runtimeActive && !storageMoving && pair.Repair.Visibility == Visibility.Visible;
            pair.Schedule.IsEnabled = pair.Repair.IsEnabled;
            pair.Uninstall.IsEnabled = !runtimeActive && !storageMoving && pair.Uninstall.Visibility == Visibility.Visible;
        }
        foreach (var job in jobs)
        {
            if (!queueButtons.TryGetValue(job.product, out var pair)) continue;
            var version = job.version == null ? "" : " " + job.version;
            pair.Progress.Text = job.state switch
            {
                "running" => job.phase switch
                {
                    "download" when job.total > 0 => $"Downloading · {job.done * 100.0 / job.total:F0}% ({Size(job.done)} / {Size(job.total)})",
                    "assembling" when job.total > 0 => $"Preparing files · {job.done * 100.0 / job.total:F0}%",
                    "installing" => "Installing" + version + "…",
                    "verifying" => "Verifying installed files…",
                    _ => "Checking authorization and local package files…"
                },
                "queued" => "Queued",
                "scheduled" => $"Update scheduled for {job.notBefore?.ToLocalTime():g}",
                "paused" => "Paused",
                "failed" => job.error ?? "Install or repair failed. Retry when ready.",
                "completed" when pair.DefaultAction == "open" => "Installed" + version,
                "cancelled" => "Download cancelled",
                _ => ""
            };
            if (job.state == "running" && job.reused > 0)
                pair.Progress.Text += " · " + Size(job.reused) + " reused";
            pair.Progress.Visibility = pair.Progress.Text.Length == 0 ? Visibility.Collapsed : Visibility.Visible;
            if (job.state is "running" or "queued" or "paused" or "failed" or "scheduled")
            {
                var pause = job.state is "running" or "queued";
                var label = pause ? "Pause" : job.state switch
                {
                    "failed" => "Retry",
                    "scheduled" => "Start now",
                    _ => "Resume"
                };
                pair.Action.Content = label;
                Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(pair.Action, label + " " + pair.Name);
                pair.Action.Tag = pause ? "pause" : "resume";
                pair.Action.IsEnabled = !runtimeActive && !storageMoving && (pause || storageAvailable && pair.CanRepair);
                pair.Cancel.Visibility = Visibility.Visible;
                pair.Cancel.IsEnabled = !runtimeActive && !storageMoving;
                pair.Repair.IsEnabled = false;
                pair.Schedule.IsEnabled = false;
                pair.Uninstall.IsEnabled = false;
            }
        }
    }

    private static string Size(long bytes) => bytes < 1024 * 1024
        ? $"{bytes / 1024.0:F1} KiB" : $"{bytes / (1024.0 * 1024):F1} MiB";

    public void ShowStorage(LibraryStorage? value)
    {
        storageAvailable = value != null;
        var drive = value?.DriveType switch
        {
            System.IO.DriveType.Fixed => " · Fixed drive",
            System.IO.DriveType.Removable => " · Removable drive",
            _ => ""
        };
        var media = value?.SeekPenalty switch
        {
            true => " · HDD-like seek behavior",
            false => " · SSD-like seek behavior",
            null => ""
        };
        storage.Text = value == null ? "Library drive unavailable. Reconnect it and reopen Library."
            : value.FreeBytes is long bytes ? $"{value.Path}{drive}{media} · {bytes / (1024.0 * 1024 * 1024):F1} GiB free"
            : value.Path + drive + media + " · Free space unavailable";
        MoveButton.IsEnabled = value != null && !runtimeActive && !storageMoving;
        CleanupButton.IsEnabled = MoveButton.IsEnabled;
    }

    public void SetRuntime(bool active, string? product = null, bool starting = false)
    {
        runtimeActive = active;
        foreach (var profile in profileChoices) profile.IsEnabled = !active && !storageMoving;
        foreach (var button in versionButtons) button.IsEnabled = !active && !storageMoving && storageAvailable;
        MoveButton.IsEnabled = storageAvailable && !active && !storageMoving;
        CleanupButton.IsEnabled = MoveButton.IsEnabled;
        StopButton.Visibility = active ? Visibility.Visible : Visibility.Collapsed;
        AchievementsButton.IsEnabled = !active;
        if (active) status.Text = starting ? "Starting " + product + "…" :
            "Running · " + product + " in a separate Windows window.";
        else ShowSession(null, false);
        foreach (var (_, pair) in queueButtons)
        {
            pair.Action.IsEnabled = !active && !storageMoving && pair.Action.Tag is not "disabled";
            pair.Cancel.IsEnabled = !active && !storageMoving;
            pair.Repair.IsEnabled = pair.CanRepair && !active && !storageMoving && pair.Repair.Visibility == Visibility.Visible;
            pair.Schedule.IsEnabled = pair.Repair.IsEnabled;
            pair.Uninstall.IsEnabled = !active && !storageMoving && pair.Uninstall.Visibility == Visibility.Visible;
        }
    }

    public void ShowSession(string? details, bool canSwitch)
    {
        sessionDetails.Text = details ?? "";
        sessionDetails.Visibility = details == null ? Visibility.Collapsed : Visibility.Visible;
        SwitchButton.Visibility = canSwitch ? Visibility.Visible : Visibility.Collapsed;
    }

    public void ReportSwitchUnavailable() =>
        status.Text = "Windows could not bring that product window forward. Use Alt+Tab or the taskbar.";

    public void RestoreProductFocus(string? product)
    {
        if (product != null && Visibility == Visibility.Visible && queueButtons.TryGetValue(product, out var row))
            row.Action.Focus(FocusState.Programmatic);
    }

    public void SetStorageMoving(bool active, string? path = null, bool allowCancel = false)
    {
        storageMoving = active;
        foreach (var profile in profileChoices) profile.IsEnabled = !active && !runtimeActive;
        foreach (var button in versionButtons) button.IsEnabled = !active && !runtimeActive && storageAvailable;
        MoveButton.IsEnabled = storageAvailable && !active && !runtimeActive;
        CleanupButton.IsEnabled = MoveButton.IsEnabled;
        CancelMoveButton.Visibility = active && allowCancel ? Visibility.Visible : Visibility.Collapsed;
        foreach (var (_, pair) in queueButtons)
        {
            pair.Action.IsEnabled = !active && !runtimeActive && pair.Action.Tag is not "disabled";
            pair.Cancel.IsEnabled = !active && !runtimeActive;
            pair.Repair.IsEnabled = pair.CanRepair && !active && !runtimeActive && pair.Repair.Visibility == Visibility.Visible;
            pair.Schedule.IsEnabled = pair.Repair.IsEnabled;
            pair.Uninstall.IsEnabled = !active && !runtimeActive && pair.Uninstall.Visibility == Visibility.Visible;
        }
        status.Text = active ? "Moving verified packages…" : path == null ? "Library move failed. Existing packages remain available." :
            "Library moved to " + path + ". The previous copy remains available for recovery.";
    }

    public void CancelStorageMove()
    {
        SetStorageMoving(false);
        status.Text = "Library move cancelled.";
    }

    public void SetRemoving(bool active, string name)
    {
        SetStorageMoving(active);
        status.Text = active ? "Uninstalling " + name + "…" : name + " was removed. Local saves were kept.";
    }

    public void RemoveFailed()
    {
        SetStorageMoving(false);
        status.Text = "Uninstall failed. The package may be open or the disk may be unavailable.";
    }

    public void InstallFailed() => status.Text = "Install failed. Check your connection, disk space and package trust, then retry.";
    public void CleanupStatus(string message) => status.Text = message;
    public void LaunchFailed() => status.Text = "Product could not start. Verify the installed package and your current license.";
    public void RuntimeExited(string? message = null) => status.Text = message ?? "Product session ended.";
    public void DownloadsBusy() => status.Text = "Pause or finish active downloads before opening a product.";
    public void UninstallBusy() => status.Text = "Finish active downloads and cancel any pending repair for this product before uninstalling.";

    public void Failure()
    {
        filterAccount = null;
        query.Text = "";
        heading.Text = "Library unavailable";
        status.Text = "Account request failed. Reopen Library to retry. Public Store remains available.";
        ClearRows();
        queueButtons.Clear();
        profileChoices.Clear();
        versionButtons.Clear();
        AchievementsButton.Visibility = Visibility.Collapsed;
        storage.Text = "";
        CleanupButton.Visibility = Visibility.Collapsed;
        ActionButton.Content = "Retry sign in";
        ActionButton.IsEnabled = true;
    }
}
